import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import {
  verifyNutritionItem,
  type DbFoodCandidate,
  type RawAiDishInput,
} from "@/lib/nutritionGuard";
import { formatAiErrorMessage } from "@/lib/aiError";
import {
  checkRateLimit,
  validateBase64ImagePayload,
} from "@/lib/apiSecurity";

const MODEL_PRIORITY = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
] as const;

let cachedLocalFoods: DbFoodCandidate[] | null = null;

async function getLocalFoodsFallback(): Promise<DbFoodCandidate[]> {
  if (cachedLocalFoods) return cachedLocalFoods;
  try {
    const filePath = path.join(
      process.cwd(),
      "public",
      "data",
      "indian_foods.json"
    );
    const raw = await fs.readFile(filePath, "utf-8");
    cachedLocalFoods = JSON.parse(raw) as DbFoodCandidate[];
    return cachedLocalFoods;
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "scan-meal", 20, 60_000);
    if (rateLimited) return rateLimited;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 500 }
      );
    }

    const body = (await request.json()) as {
      imageBase64?: string;
      mimeType?: string;
      mealSlot?: string;
    };

    const imgCheck = validateBase64ImagePayload(body.imageBase64);
    if (!imgCheck.ok) return imgCheck.response;

    const base64Data = imgCheck.data;
    const mimeType =
      typeof body.mimeType === "string" && body.mimeType.startsWith("image/")
        ? body.mimeType
        : "image/jpeg";

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Analyze this meal photo (meal slot: ${
      body.mealSlot || "meal"
    }) with special care for unlabeled Indian home-cooked plates & thalis:
1. Identify EVERY visible food item separately (e.g., count rotis/chapatis individually, steamed rice katori, dal, each sabzi, curd/dahi, salad, boiled eggs, omelette, paneer, chicken, etc.).
2. Visually inspect cooking oil/ghee sheen, tadka floating oil, or creamy/rich restaurant gravy:
   - Classify each item's "oil_level" strictly as "light" (dry/steamed/boiled/raw salad/plain phulka), "home" (standard home tadka or light ghee), or "rich" (visible oil pool, buttery restaurant gravy, fried paratha/puri/pakora).
   - Factor that visible oil/ghee realistically into fat_g and kcal.
3. Provide realistic portion serving_label (e.g. "2 rotis", "1 katori", "1 plate") and total estimated_grams, kcal, protein_g, carbs_g, fat_g matching Atwater physics (4P + 4C + 9F ≈ kcal).
Return JSON matching the schema.`;

    let responseText = "";
    let lastError: unknown = null;

    for (const model of MODEL_PRIORITY) {
      try {
        const res = await Promise.race([
          ai.models.generateContent({
            model,
            contents: [
              {
                role: "user",
                parts: [
                  { inlineData: { data: base64Data, mimeType } },
                  { text: prompt },
                ],
              },
            ],
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  dishes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        serving_label: { type: Type.STRING },
                        estimated_grams: { type: Type.NUMBER },
                        kcal: { type: Type.NUMBER },
                        protein_g: { type: Type.NUMBER },
                        carbs_g: { type: Type.NUMBER },
                        fat_g: { type: Type.NUMBER },
                        oil_level: { type: Type.STRING },
                        confidence: { type: Type.NUMBER },
                      },
                      required: [
                        "name",
                        "serving_label",
                        "estimated_grams",
                        "kcal",
                        "protein_g",
                        "carbs_g",
                        "fat_g",
                        "oil_level",
                      ],
                    },
                  },
                },
                required: ["dishes"],
              },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Vision request timed out.")), 20000)
          ),
        ]);
        responseText = res.text ?? "";
        if (responseText) break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!responseText) {
      return NextResponse.json(
        {
          error: formatAiErrorMessage(
            lastError,
            "Meal vision scan is temporarily busy. Please try again."
          ),
        },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(responseText) as { dishes?: RawAiDishInput[] };
    const dishes = Array.isArray(parsed.dishes) ? parsed.dishes : [];

    // Fetch DB candidates from Supabase public.foods (fallback to local JSON seed)
    let candidates: DbFoodCandidate[] = [];
    const firstTerms = dishes
      .map((d) => d.name.split(/\s+/)[0])
      .filter((w) => w && w.length >= 3)
      .slice(0, 5);

    if (firstTerms.length > 0) {
      const orFilter = firstTerms.map((t) => `name.ilike.%${t}%`).join(",");
      const { data: dbRows } = await supabase
        .from("foods")
        .select(
          "id, name, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g"
        )
        .or(orFilter)
        .limit(80);
      if (dbRows && dbRows.length > 0) {
        candidates = dbRows as DbFoodCandidate[];
      }
    }

    if (candidates.length === 0) {
      candidates = await getLocalFoodsFallback();
    }

    const verifiedItems = dishes.map((dish) =>
      verifyNutritionItem(dish, candidates)
    );

    return NextResponse.json({ items: verifiedItems });
  } catch (err) {
    return NextResponse.json(
      {
        error: formatAiErrorMessage(
          err,
          "Unable to analyze meal photo right now."
        ),
      },
      { status: 500 }
    );
  }
}
