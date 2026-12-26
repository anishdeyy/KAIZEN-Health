import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import {
  isZeroOilFood,
  verifyNutritionItem,
  type DbFoodCandidate,
  type RawAiDishInput,
} from "@/lib/nutritionGuard";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import { formatRealQuantityLabel, resolveUnitGrams } from "@/lib/servingUnits";
import { formatAiErrorMessage } from "@/lib/aiError";
import { checkRateLimit } from "@/lib/apiSecurity";
import { parseVoiceMealDeterministic } from "@/lib/voiceFallbackParser";

type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

const MODEL_PRIORITY = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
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

function normalizeSlot(raw: unknown, fallback: MealSlot): MealSlot {
  const s = String(raw || "").toLowerCase().trim();
  if (
    s === "breakfast" ||
    s === "lunch" ||
    s === "snack" ||
    s === "dinner"
  ) {
    return s;
  }
  return fallback;
}

interface RawVoiceItem extends RawAiDishInput {
  quantity_label?: string;
  meal_slot?: string;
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

    const rateLimited = checkRateLimit(user.id, "voice-meal", 25, 60_000);
    if (rateLimited) return rateLimited;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 500 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      transcript?: string;
      defaultSlot?: MealSlot;
    };

    const transcript = (body.transcript || "").trim();
    if (!transcript) {
      return NextResponse.json(
        { error: "No voice transcript provided." },
        { status: 400 }
      );
    }
    if (transcript.length > 500) {
      return NextResponse.json(
        { error: "Voice transcript is too long (max 500 characters)." },
        { status: 400 }
      );
    }

    const defaultSlot = normalizeSlot(body.defaultSlot, "lunch");

    const prompt = `Parse this spoken meal description (English, Hindi, or Hinglish) into structured food items with realistic household gram weights and nutrition:
Spoken text: "${transcript}"
Default meal_slot if not mentioned: "${defaultSlot}"

Rules:
- Convert spoken numbers ("one/two/five/six/ek/do/teen/chaar/paanch/chheh") to exact quantities (e.g. "five eggs" -> 5 boiled eggs, "six bread" -> 6 slices bread).
- Map Hindi/Hinglish meal cues: subah/nashta -> breakfast, dopahar/lunch -> lunch, shaam/chai/snack -> snack, raat/dinner -> dinner.
- Use clear everyday English/Hinglish dish names (e.g. "Roti / Chapati (Plain Tawa)", "Moong Dal", "Boiled Egg (Whole)", "Bread Slice", "Whey Protein").
- Provide quantity_label (e.g. "5 eggs", "6 slices", "2 rotis", "1 katori (150g)").
- Estimate realistic total grams and kcal/protein_g/carbs_g/fat_g for that exact quantity.`;

    const ai = new GoogleGenAI({ apiKey });
    let responseText = "";
    let lastError: unknown = null;

    for (const model of MODEL_PRIORITY) {
      try {
        const res = await Promise.race([
          ai.models.generateContent({
            model,
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            config: {
              ...(model !== "gemini-3.5-flash-lite"
                ? { thinkingConfig: { thinkingBudget: 0 } }
                : {}),
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        quantity_label: { type: Type.STRING },
                        meal_slot: { type: Type.STRING },
                        estimated_grams: { type: Type.NUMBER },
                        kcal: { type: Type.NUMBER },
                        protein_g: { type: Type.NUMBER },
                        carbs_g: { type: Type.NUMBER },
                        fat_g: { type: Type.NUMBER },
                      },
                      required: [
                        "name",
                        "quantity_label",
                        "meal_slot",
                        "estimated_grams",
                        "kcal",
                        "protein_g",
                        "carbs_g",
                        "fat_g",
                      ],
                    },
                  },
                },
                required: ["items"],
              },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Voice model timed out")), 10_000)
          ),
        ]);
        responseText = res.text ?? "";
        if (responseText) break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!responseText) {
      const deterministicItems = parseVoiceMealDeterministic(
        transcript,
        defaultSlot
      );
      if (deterministicItems.length > 0) {
        return NextResponse.json({
          items: deterministicItems,
          usedFallback: true,
        });
      }
      return NextResponse.json(
        {
          error: formatAiErrorMessage(
            lastError,
            "Voice meal parser is temporarily busy. Please try again."
          ),
        },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(responseText) as { items?: RawVoiceItem[] };
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    if (rawItems.length === 0) {
      const deterministicItems = parseVoiceMealDeterministic(
        transcript,
        defaultSlot
      );
      return NextResponse.json({
        items: deterministicItems,
        usedFallback: deterministicItems.length > 0,
      });
    }

    let candidates: DbFoodCandidate[] = [];
    const firstTerms = rawItems
      .map((d) => d.name.split(/\s+/)[0])
      .filter((w) => w && w.length >= 3)
      .slice(0, 6);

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

    const items = rawItems.map((raw) => {
      const rawLabel = (raw.quantity_label || "1 serving").trim();
      const qtyMatch = rawLabel.match(/^(\d+(?:\.\d+)?)\s*(.+)$/);
      const qty = qtyMatch ? Math.max(0.25, Number(qtyMatch[1]) || 1) : 1;
      const singleUnitLabel = qtyMatch ? `1 ${qtyMatch[2].trim()}` : rawLabel;
      const unitGrams = resolveUnitGrams(raw.name, singleUnitLabel);
      const totalEstimatedGrams =
        raw.estimated_grams && Number(raw.estimated_grams) > 0
          ? Number(raw.estimated_grams)
          : Math.round(unitGrams * qty);

      const verified = verifyNutritionItem(
        {
          name: raw.name,
          serving_label: rawLabel,
          estimated_grams: totalEstimatedGrams,
          kcal: raw.kcal,
          protein_g: raw.protein_g,
          carbs_g: raw.carbs_g,
          fat_g: raw.fat_g,
          oil_level: isZeroOilFood(raw.name) ? "light" : "home",
          confidence: 0.85,
        },
        candidates
      );

      const formatted = formatRealQuantityLabel(
        verified.name,
        rawLabel,
        1,
        verified.estimated_grams
      );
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
        quantity_label: formatted.quantityLabel,
        meal_slot: normalizeSlot(raw.meal_slot, defaultSlot),
        estimated_grams: verified.estimated_grams,
        calories: verified.kcal,
        protein_g: verified.protein_g,
        usable_protein_g: bv.usableProteinG,
        carbs_g: verified.carbs_g,
        fat_g: verified.fat_g,
        trust_badge: verified.trust_badge,
      };
    });

    return NextResponse.json({ items });
  } catch (err) {
    return NextResponse.json(
      {
        error: formatAiErrorMessage(
          err,
          "Unable to parse voice meal right now."
        ),
      },
      { status: 500 }
    );
  }
}
