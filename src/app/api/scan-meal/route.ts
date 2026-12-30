import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import {
  isBakedLowOilFood,
  isZeroOilFood,
  verifyNutritionItem,
  type DbFoodCandidate,
  type OilLevel,
} from "@/lib/nutritionGuard";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import { resolveUnitGrams } from "@/lib/servingUnits";
import {
  checkRateLimit,
  extractUploadedImagePayload,
} from "@/lib/apiSecurity";
import type { DietType } from "@/lib/nutrition";

export const maxDuration = 60;

interface RawScannedDish {
  name: string;
  quantity?: number;
  serving_label?: string;
  serving_grams?: number;
  estimated_grams?: number;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  diet_type?: string;
  oil_level?: string;
  confidence?: string;
}

export interface ScanMealItemResponse {
  name: string;
  quantity: number;
  serving_label: string;
  serving_grams: number;
  estimated_grams: number;
  base_grams: number;
  kcal: number;
  protein_g: number;
  usable_protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  diet_type: DietType;
  detected_oil_level: OilLevel;
  confidence_label: "high" | "medium";
  trust_badge: "Verified DB" | "AI Grounded" | "AI Estimate";
  ai_original_kcal: number;
  atwater_corrected: boolean;
  db_matched_name: string | null;
}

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

function normalizeDiet(raw: string | undefined, name: string): DietType {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "non_veg" || s === "non-veg") return "non_veg";
  if (s === "egg") return "egg";
  if (
    /\b(chicken|mutton|lamb|goat|fish|prawn|prawns|shrimp|crab|bhetki|rohu|katla|keema|meat|beef|pork|tuna|salmon|biryani)\b/i.test(
      name
    ) &&
    !/\b(veg|paneer|soya|mushroom|egg)\b/i.test(name)
  ) {
    return "non_veg";
  }
  if (/\b(egg|eggs|anda|omelette|omlet|bhurji)\b/i.test(name)) {
    return "egg";
  }
  return "veg";
}

function extractCleanBase64(raw: string): string {
  return raw
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, "")
    .replace(/\s+/g, "")
    .trim();
}

const SCAN_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    dishes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          serving_label: { type: Type.STRING },
          serving_grams: { type: Type.NUMBER },
          kcal: { type: Type.NUMBER },
          protein: { type: Type.NUMBER },
          carbs: { type: Type.NUMBER },
          fat: { type: Type.NUMBER },
          fiber: { type: Type.NUMBER },
          diet_type: { type: Type.STRING },
          oil_level: { type: Type.STRING },
          confidence: { type: Type.STRING },
        },
        required: [
          "name",
          "quantity",
          "serving_label",
          "serving_grams",
          "kcal",
          "protein",
          "carbs",
          "fat",
          "diet_type",
          "oil_level",
          "confidence",
        ],
      },
    },
  },
  required: ["dishes"],
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        {
          error: "Please sign in to scan your meal.",
          code: "UNAUTHORIZED",
        },
        { status: 401 }
      );
    }

    const rateLimited = checkRateLimit(user.id, "scan-meal", 25, 60_000);
    if (rateLimited) return rateLimited;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error: "GEMINI_API_KEY is not configured on the server.",
          code: "MISSING_API_KEY",
        },
        { status: 500 }
      );
    }

    const imgRes = await extractUploadedImagePayload(request);
    if (!imgRes.ok) return imgRes.response;

    const cleanBase64 = extractCleanBase64(imgRes.base64Data);
    const mimeType = imgRes.mimeType;
    const mealSlot = imgRes.fields.mealSlot || "meal";

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Identify EVERY distinct visible food item on this Indian or mixed plate/thali (meal slot: ${mealSlot}).
Rules for 85-90% Indian plate accuracy:
1. List each item separately (example: "Chicken Biryani", "Boiled Egg", "Roasted Papad", "Onion Raita"; or "Tawa Roti", "Dal Tadka", "Aloo Gobi", "Steamed Rice", "Plain Curd").
2. Use clear Hinglish/Indian dish names.
3. Set realistic "quantity" (e.g., 1, 2, 7, 0.5) and SINGLE-UNIT "serving_label" ("1 plate", "1 katori", "1 piece", "1 egg", "1 roti", "1 roll").
4. IMPORTANT: Return "serving_grams", "kcal", "protein", "carbs", "fat", "fiber" for ONE single unit ("1×") of that dish so quantity multiplication is exact. NEVER default serving_grams to 150 for countables: 1 puri=28g, 1 roti=35g, 1 egg=50g, 1 idli=40g, 1 frankie/roll=220g, 1 katori=150g.
5. Zero-Oil Lock: For steamed rice, plain rice, boiled egg, curd/dahi, milk, whey, fruits, raw salad, idli, plain phulka/roti, roasted chana, sattu, plain oats, and plain baked breads (dinner roll, breadstick, bun, pav, slice bread, garlic bread, toast, bagel), ALWAYS set "oil_level": "light" with zero added oil calories (e.g. 150g steamed rice ~195 kcal; 100g baked bread/dinner roll ~265-300 kcal with <=8g fat).
6. For cooked gravies/fried snacks, inspect oil/ghee sheen and set "oil_level" to "light", "home", or "rich".
7. Set "diet_type" ("veg" | "egg" | "non_veg") and "confidence" ("high" | "medium").
Return strict JSON only.`;

    const contents = [
      {
        role: "user" as const,
        parts: [
          { inlineData: { mimeType, data: cleanBase64 } },
          { text: prompt },
        ],
      },
    ];

    const attempts: Array<{
      model: string;
      thinkingLevel: ThinkingLevel;
      timeoutMs: number;
    }> = [
      {
        model: "gemini-3.5-flash-lite",
        thinkingLevel: ThinkingLevel.MINIMAL,
        timeoutMs: 12_000,
      },
      {
        model: "gemini-helium",
        thinkingLevel: ThinkingLevel.MINIMAL,
        timeoutMs: 12_000,
      },
    ];

    // Run lightweight Supabase catalog lookup in parallel with strict 1500ms cap so DB never blocks scanning
    const supabaseLookupPromise: Promise<DbFoodCandidate[]> = Promise.race([
      supabase
        .from("foods")
        .select(
          "id, name, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g"
        )
        .eq("is_core_offline", true)
        .limit(200)
        .then(({ data }) => (Array.isArray(data) ? (data as DbFoodCandidate[]) : [])),
      new Promise<DbFoodCandidate[]>((resolve) =>
        setTimeout(() => resolve([]), 1500)
      ),
    ]).catch(() => []);

    const visionPromise = (async () => {
      let responseText = "";
      let lastErrorMsg = "Unable to reach meal vision service.";
      let lastErrorCode = "VISION_UNAVAILABLE";

      for (const attempt of attempts) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), attempt.timeoutMs);
        try {
          const res = await Promise.race([
            ai.models.generateContent({
              model: attempt.model,
              contents,
              config: {
                thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
                responseMimeType: "application/json",
                responseSchema: SCAN_RESPONSE_SCHEMA,
                temperature: 0.2,
                maxOutputTokens: 700,
                abortSignal: controller.signal,
              },
            }),
            new Promise<never>((_, reject) =>
              setTimeout(
                () =>
                  reject(
                    new Error(`Model ${attempt.model} timed out after ${attempt.timeoutMs}ms`)
                  ),
                attempt.timeoutMs
              )
            ),
          ]);
          clearTimeout(timer);
          responseText = res.text ?? "";
          if (responseText) break;
        } catch (err) {
          clearTimeout(timer);
          lastErrorMsg = err instanceof Error ? err.message : String(err);
          if (lastErrorMsg.includes("429") || /quota|rate/i.test(lastErrorMsg)) {
            lastErrorCode = "RATE_LIMITED";
          } else if (lastErrorMsg.includes("404")) {
            lastErrorCode = "MODEL_NOT_FOUND";
          } else if (/timed out|abort/i.test(lastErrorMsg)) {
            lastErrorCode = "MODEL_TIMEOUT";
          } else {
            lastErrorCode = "VISION_ERROR";
          }
          console.warn(`[scan-meal] ${attempt.model} failed:`, lastErrorMsg);
        }
      }

      return { responseText, lastErrorMsg, lastErrorCode };
    })();

    const [supabaseCandidates, visionResult] = await Promise.all([
      supabaseLookupPromise,
      visionPromise,
    ]);
    const { responseText, lastErrorMsg, lastErrorCode } = visionResult;

    if (!responseText) {
      return NextResponse.json(
        {
          error:
            lastErrorCode === "RATE_LIMITED"
              ? "AI scanner is busy right now. Wait a few seconds and tap Retry Scan."
              : "Could not analyze this plate photo right now. Please tap Retry Scan.",
          code: lastErrorCode,
          detail: lastErrorMsg.slice(0, 240),
        },
        { status: 502 }
      );
    }

    let parsed: { dishes?: RawScannedDish[] } = {};
    try {
      const cleanedJson = responseText
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();
      parsed = JSON.parse(cleanedJson) as { dishes?: RawScannedDish[] };
    } catch (parseErr) {
      return NextResponse.json(
        {
          error: "Could not read structured dishes from scan output. Tap Retry Scan.",
          code: "INVALID_JSON",
          detail: parseErr instanceof Error ? parseErr.message : "JSON parse failed",
        },
        { status: 502 }
      );
    }

    const dishes = Array.isArray(parsed.dishes) ? parsed.dishes.slice(0, 12) : [];
    const localCandidates =
      supabaseCandidates.length > 0
        ? supabaseCandidates
        : await getLocalFoodsFallback();

    const verifiedItems: ScanMealItemResponse[] = dishes.map((raw) => {
      const dishName = (raw.name || "Indian Dish").trim();
      let qty = Math.max(
        0.5,
        Math.min(20, Math.round((Number(raw.quantity) || 1) * 10) / 10)
      );
      let rawServingLabel = (raw.serving_label || "1 serving")
        .replace(/\([^)]*\)/g, "")
        .trim();

      const embeddedCountMatch = rawServingLabel.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
      if (qty === 1 && embeddedCountMatch) {
        const count = Number(embeddedCountMatch[1]);
        if (Number.isFinite(count) && count > 1 && count <= 20) {
          qty = count;
          rawServingLabel = `1 ${embeddedCountMatch[2].trim()}`;
        }
      }

      const unitGrams = resolveUnitGrams(
        dishName,
        rawServingLabel,
        raw.serving_grams ?? raw.estimated_grams ?? 150
      );

      const verified = verifyNutritionItem(
        {
          name: dishName,
          serving_label: rawServingLabel,
          estimated_grams: unitGrams,
          kcal: Number(raw.kcal ?? 0),
          protein_g: Number(raw.protein ?? 0),
          carbs_g: Number(raw.carbs ?? 0),
          fat_g: Number(raw.fat ?? 0),
          oil_level:
            isZeroOilFood(dishName) || isBakedLowOilFood(dishName)
              ? "light"
              : raw.oil_level,
          confidence: raw.confidence === "high" ? 0.9 : 0.78,
        },
        localCandidates
      );

      const dietType = normalizeDiet(raw.diet_type, verified.name);
      const bv = getProteinBioavailability(
        verified.name,
        null,
        verified.protein_g,
        verified.carbs_g,
        verified.fat_g,
        verified.kcal
      );

      return {
        name: verified.name,
        quantity: qty,
        serving_label: verified.serving_label,
        serving_grams: verified.estimated_grams,
        estimated_grams: verified.estimated_grams,
        base_grams: verified.base_grams,
        kcal: verified.kcal,
        protein_g: verified.protein_g,
        usable_protein_g: bv.usableProteinG,
        carbs_g: verified.carbs_g,
        fat_g: verified.fat_g,
        fiber_g: Math.max(0, Math.round((Number(raw.fiber) || 0) * 10) / 10),
        diet_type: dietType,
        detected_oil_level: verified.detected_oil_level,
        confidence_label: raw.confidence === "high" ? "high" : "medium",
        trust_badge: verified.trust_badge,
        ai_original_kcal: verified.ai_original_kcal,
        atwater_corrected: verified.atwater_corrected,
        db_matched_name: verified.db_matched_name,
      };
    });

    return NextResponse.json({ items: verifiedItems });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Unknown scan error";
    console.error("[scan-meal] fatal error:", detail);
    return NextResponse.json(
      {
        error: "Unable to analyze meal photo right now.",
        code: "INTERNAL_ERROR",
        detail: detail.slice(0, 240),
      },
      { status: 500 }
    );
  }
}
