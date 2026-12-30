import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { getProteinBioavailability, type BioavailabilityTierLabel, type CompactBvLabel } from "@/lib/proteinQuality";
import {
  isBakedLowOilFood,
  isZeroOilFood,
  verifyNutritionItem,
  type DbFoodCandidate,
} from "@/lib/nutritionGuard";

export interface VerifyFoodInput {
  name: string;
  serving_g?: number;
  serving_grams?: number;
  serving_label?: string;
  kcal?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  category?: string;
}

export interface VerifyFoodResult {
  name: string;
  serving_label: string;
  serving_g: number;
  kcal: number;
  protein_g: number;
  usable_protein_g: number;
  bv_score: number;
  bv_tier: BioavailabilityTierLabel;
  short_tier: CompactBvLabel;
  carbs_g: number;
  fat_g: number;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  zero_oil_locked: boolean;
  atwater_corrected: boolean;
  ai_corrected: boolean;
  flagged_reasons: string[];
}

function sanitizeText(raw: unknown, maxLen = 100): string {
  return String(raw || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function detectCategoryBoundViolations(
  name: string,
  servingG: number,
  kcal: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
  category?: string
): string[] {
  const reasons: string[] = [];
  const scale = 100 / Math.max(5, servingG);
  const kcal100 = kcal * scale;
  const p100 = proteinG * scale;
  const f100 = fatG * scale;
  const c100 = carbsG * scale;
  const lower = name.toLowerCase();
  const isSupplement = (category || "").toLowerCase() === "supplement";

  if (isBakedLowOilFood(name) && (f100 > 10 || kcal100 > 345)) {
    reasons.push("baked_bread_fat_or_kcal_cap_exceeded");
  }

  if (!isSupplement && p100 + c100 + f100 > 102) {
    reasons.push("macro_mass_overflow");
  }

  const atwater = 4 * proteinG + 4 * carbsG + 9 * fatG;
  if (isBakedLowOilFood(name) && (f100 > 10 || kcal100 > 345)) {
    reasons.push("baked_bread_fat_or_kcal_cap_exceeded");
  }

  if (atwater > 10 || kcal > 15) {
    const drift = Math.abs(kcal - atwater) / Math.max(atwater, 1);
    if (drift > 0.15) {
      reasons.push("atwater_drift_gt_15pct");
    }
  }

  if (kcal100 > 910) {
    reasons.push("impossible_kcal_density");
  }

  if (
    isZeroOilFood(name) &&
    /\b(steamed\s*rice|plain\s*rice|white\s*rice|sada\s*chawal)\b(?!\s*flour)/i.test(lower)
  ) {
    if (kcal100 > 155 || f100 > 2.5) {
      reasons.push("steamed_rice_oil_anomaly");
    }
  }

  if (
    /\b(candy|chocolate|cadbury|dairy\s*milk|cold\s*drink|soda|cola|pepsi|coke|sprite|jalebi|gulab\s*jamun|rasgulla|ladoo|laddu|biscuit|rusk|chips|kurkure)\b/i.test(
      lower
    ) &&
    !/\b(whey|protein\s*bar|protein\s*shake)\b/i.test(lower) &&
    p100 > 18
  ) {
    reasons.push("impossible_protein_in_junk_food");
  }

  return reasons;
}

/**
 * 2-Layer Automated Food Verification Engine:
 *   Layer 1: Deterministic Atwater physics + Zero-Oil lock + category bounds + Bioavailability
 *   Layer 2: Fast Gemini 3.5 Flash Lite auto-correction if Layer 1 flags >15% Atwater drift or category anomaly
 */
export async function verifyFoodServer(
  input: VerifyFoodInput,
  dbCandidates: DbFoodCandidate[] = []
): Promise<VerifyFoodResult> {
  const cleanName = sanitizeText(input.name, 100) || "Indian Food";
  const servingLabel =
    sanitizeText(input.serving_label || "1 serving", 60) || "1 serving";
  const servingG = Math.max(
    5,
    Math.min(2000, Math.round(Number(input.serving_g ?? input.serving_grams) || 100))
  );

  let kcal = Math.max(0, Number(input.kcal) || 0);
  let proteinG = Math.max(0, Number(input.protein_g) || 0);
  let carbsG = Math.max(0, Number(input.carbs_g) || 0);
  let fatG = Math.max(0, Number(input.fat_g) || 0);

  const reasons = detectCategoryBoundViolations(
    cleanName,
    servingG,
    kcal,
    proteinG,
    carbsG,
    fatG,
    input.category
  );

  let aiCorrected = false;
  const apiKey = process.env.GEMINI_API_KEY;

  if (reasons.length > 0 && apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Correct the nutrition facts for "${cleanName}" (${servingLabel}, ${servingG}g total weight).
Current suspicious numbers: ${kcal} kcal, ${proteinG}g protein, ${carbsG}g carbs, ${fatG}g fat (issues: ${reasons.join(", ")}).
Return realistic nutrition strictly for ${servingG}g total so 4*protein + 4*carbs + 9*fat matches kcal closely.`;

      const res = await Promise.race([
        ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                kcal: { type: Type.NUMBER },
                protein_g: { type: Type.NUMBER },
                carbs_g: { type: Type.NUMBER },
                fat_g: { type: Type.NUMBER },
              },
              required: ["kcal", "protein_g", "carbs_g", "fat_g"],
            },
            temperature: 0.1,
            maxOutputTokens: 256,
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("verify-food AI timeout")), 6000)
        ),
      ]);

      const text = res.text?.trim() || "";
      if (text) {
        const parsed = JSON.parse(text) as {
          kcal?: number;
          protein_g?: number;
          carbs_g?: number;
          fat_g?: number;
        };
        if (
          Number.isFinite(parsed.kcal) &&
          Number.isFinite(parsed.protein_g) &&
          Number.isFinite(parsed.carbs_g) &&
          Number.isFinite(parsed.fat_g)
        ) {
          kcal = Math.max(0, Number(parsed.kcal));
          proteinG = Math.max(0, Number(parsed.protein_g));
          carbsG = Math.max(0, Number(parsed.carbs_g));
          fatG = Math.max(0, Number(parsed.fat_g));
          aiCorrected = true;
        }
      }
    } catch {
      // Deterministic Layer 1 fallback handles correction silently
    }
  }

  // Final deterministic Layer 1 guard & bioavailability re-score
  const guarded = verifyNutritionItem(
    {
      name: cleanName,
      serving_label: servingLabel,
      estimated_grams: servingG,
      kcal,
      protein_g: proteinG,
      carbs_g: carbsG,
      fat_g: fatG,
    },
    dbCandidates
  );

  const finalGrams = Math.max(5, guarded.estimated_grams);
  const bv = getProteinBioavailability(
    guarded.name,
    input.category ?? null,
    guarded.protein_g,
    guarded.carbs_g,
    guarded.fat_g,
    guarded.kcal
  );

  const scale100 = 100 / finalGrams;
  let p100 = Math.round(guarded.protein_g * scale100 * 10) / 10;
  let c100 = Math.round(guarded.carbs_g * scale100 * 10) / 10;
  let f100 = Math.round(guarded.fat_g * scale100 * 10) / 10;
  if (p100 + c100 + f100 > 100) {
    const norm = 100 / (p100 + c100 + f100);
    p100 = Math.round(p100 * norm * 10) / 10;
    c100 = Math.round(c100 * norm * 10) / 10;
    f100 = Math.round(f100 * norm * 10) / 10;
  }

  return {
    name: guarded.name,
    serving_label: guarded.serving_label,
    serving_g: finalGrams,
    kcal: guarded.kcal,
    protein_g: guarded.protein_g,
    usable_protein_g: bv.usableProteinG,
    bv_score: bv.bvScore,
    bv_tier: bv.tierLabel,
    short_tier: bv.shortTier,
    carbs_g: guarded.carbs_g,
    fat_g: guarded.fat_g,
    kcal_100g: Math.min(900, Math.round(guarded.kcal * scale100 * 10) / 10),
    protein_100g: p100,
    carbs_100g: c100,
    fat_100g: f100,
    zero_oil_locked: Boolean(guarded.zero_oil_locked),
    atwater_corrected: guarded.atwater_corrected,
    ai_corrected: aiCorrected,
    flagged_reasons: reasons,
  };
}
