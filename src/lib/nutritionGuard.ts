import { getUsableProtein } from "@/lib/proteinQuality";

export type TrustBadge = "Verified DB" | "AI Grounded" | "AI Estimate";
export type OilLevel = "light" | "home" | "rich";

export const OIL_OPTIONS: Array<{
  id: OilLevel;
  label: string;
  extraKcal: number;
  extraFatG: number;
}> = [
  { id: "light", label: "Light", extraKcal: 0, extraFatG: 0 },
  { id: "home", label: "Home", extraKcal: 45, extraFatG: 5 },
  { id: "rich", label: "Rich", extraKcal: 120, extraFatG: 13.3 },
];

export interface RawAiDishInput {
  name: string;
  serving_label?: string;
  estimated_grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  oil_level?: string;
  confidence?: number;
}

export interface DbFoodCandidate {
  id: number;
  name: string;
  serving_label: string;
  serving_grams: number;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
}

export interface VerifiedNutritionItem {
  name: string;
  serving_label: string;
  estimated_grams: number;
  base_grams: number;
  kcal: number;
  protein_g: number;
  usable_protein_g: number;
  carbs_g: number;
  fat_g: number;
  ai_original_kcal: number;
  trust_badge: TrustBadge;
  atwater_corrected: boolean;
  db_matched_name: string | null;
  detected_oil_level: OilLevel;
}

function normalizeOilLevel(raw: unknown): OilLevel {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "rich" || s === "heavy") return "rich";
  if (s === "light" || s === "low") return "light";
  return "home";
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function findBestDbMatch(
  dishName: string,
  candidates: DbFoodCandidate[]
): DbFoodCandidate | null {
  const needle = dishName.toLowerCase().trim();
  if (!needle || candidates.length === 0) return null;

  const needleTokens = needle
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  let best: DbFoodCandidate | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    const hay = cand.name.toLowerCase();
    let score = 0;
    if (hay === needle) score = 100;
    else if (hay.includes(needle) || needle.includes(hay)) score = 75;
    else if (needleTokens.length > 0) {
      const hits = needleTokens.filter((tok) => hay.includes(tok)).length;
      if (hits > 0) {
        score = Math.round((hits / needleTokens.length) * 65);
      }
    }

    if (score > bestScore && score >= 45) {
      bestScore = score;
      best = cand;
    }
  }

  return best;
}

/**
 * 5-Layer Anti-Hallucination Guardrail:
 * 1) Physical mass (10g-1500g) & density bounds (20-900 kcal/100g)
 * 2) Atwater equation check (4*P + 4*C + 9*F; recompute if drift > 15%)
 * 3) Database grounding against public.foods (override if AI drifts > 30%)
 * 4) Trust badge assignment ("Verified DB" | "AI Grounded" | "AI Estimate")
 * 5) Compatible with 1-tap Oil/Ghee multiplier via applyOilAndGrams()
 */
export function verifyNutritionItem(
  raw: RawAiDishInput,
  dbCandidates: DbFoodCandidate[] = []
): VerifiedNutritionItem {
  const cleanName = (raw.name || "Indian Dish").trim();
  const servingLabel = (raw.serving_label || "1 serving").trim();
  const confidence = raw.confidence ?? 0.85;

  // Layer 1: Mass & macro conservation bounds
  const grams = Math.round(clamp(Number(raw.estimated_grams) || 150, 10, 1500));
  let protein = Math.max(0, Number(raw.protein_g) || 0);
  let carbs = Math.max(0, Number(raw.carbs_g) || 0);
  let fat = Math.max(0, Number(raw.fat_g) || 0);

  const totalMacroMass = protein + carbs + fat;
  if (totalMacroMass > grams) {
    const scale = grams / totalMacroMass;
    protein *= scale;
    carbs *= scale;
    fat *= scale;
  }

  const aiOriginalKcal = Math.max(0, Math.round(Number(raw.kcal) || 0));
  let kcal = aiOriginalKcal;

  // Layer 2: Atwater physics check (>15% drift -> recompute from macros)
  const expectedAtwater = 4 * protein + 4 * carbs + 9 * fat;
  let atwaterCorrected = false;

  if (expectedAtwater > 0) {
    const drift = Math.abs(kcal - expectedAtwater) / expectedAtwater;
    if (drift > 0.15 || kcal === 0) {
      kcal = Math.round(expectedAtwater);
      atwaterCorrected = true;
    }
  }

  // Layer 1b: Energy density bounds (20 - 900 kcal / 100g)
  const minKcalForMass = Math.round((20 * grams) / 100);
  const maxKcalForMass = Math.round((900 * grams) / 100);
  kcal = Math.round(clamp(kcal, minKcalForMass, maxKcalForMass));

  // Layer 3: Database grounding override (>30% drift -> override with INDB macros)
  const dbMatch = findBestDbMatch(cleanName, dbCandidates);
  let trustBadge: TrustBadge =
    !atwaterCorrected && confidence >= 0.75 ? "AI Grounded" : "AI Estimate";
  let dbMatchedName: string | null = null;

  if (dbMatch && dbMatch.kcal_100g > 0) {
    dbMatchedName = dbMatch.name;
    const factor = grams / 100;
    const dbKcal = Math.round(dbMatch.kcal_100g * factor);
    const dbDrift =
      Math.max(Math.abs(aiOriginalKcal - dbKcal), Math.abs(kcal - dbKcal)) /
      Math.max(1, dbKcal);

    if (dbDrift > 0.3) {
      kcal = Math.round(clamp(dbKcal, minKcalForMass, maxKcalForMass));
      protein = dbMatch.protein_100g * factor;
      carbs = dbMatch.carbs_100g * factor;
      fat = dbMatch.fat_100g * factor;
      atwaterCorrected = false;
    }
    trustBadge = "Verified DB";
  }

  return {
    name: cleanName,
    serving_label: servingLabel,
    estimated_grams: grams,
    base_grams: grams,
    kcal,
    protein_g: Number(protein.toFixed(1)),
    usable_protein_g: getUsableProtein(cleanName, Number(protein.toFixed(1))),
    carbs_g: Number(carbs.toFixed(1)),
    fat_g: Number(fat.toFixed(1)),
    ai_original_kcal: aiOriginalKcal,
    trust_badge: trustBadge,
    atwater_corrected: atwaterCorrected,
    db_matched_name: dbMatchedName,
    detected_oil_level: normalizeOilLevel(raw.oil_level),
  };
}

/**
 * Layer 5 helper: Scales verified item to edited grams and applies Light/Home/Rich oil toggle.
 */
export function applyOilAndGrams(
  item: VerifiedNutritionItem,
  editedGrams: number,
  oilLevel: OilLevel,
  editedName?: string
): {
  grams: number;
  kcal: number;
  protein_g: number;
  usable_protein_g: number;
  carbs_g: number;
  fat_g: number;
} {
  const safeGrams = Math.round(clamp(editedGrams, 10, 1500));
  const scale = safeGrams / Math.max(1, item.base_grams);
  const selectedOil = OIL_OPTIONS.find((o) => o.id === oilLevel) ?? OIL_OPTIONS[1];
  const baseOil =
    OIL_OPTIONS.find((o) => o.id === (item.detected_oil_level ?? "light")) ??
    OIL_OPTIONS[0];
  const deltaKcal = (selectedOil.extraKcal - baseOil.extraKcal) * scale;
  const deltaFat = (selectedOil.extraFatG - baseOil.extraFatG) * scale;

  const proteinG = Number((item.protein_g * scale).toFixed(1));
  const fatG = Number(Math.max(0, item.fat_g * scale + deltaFat).toFixed(1));
  const kcal = Math.max(0, Math.round(item.kcal * scale + deltaKcal));

  return {
    grams: safeGrams,
    kcal,
    protein_g: proteinG,
    usable_protein_g: getUsableProtein(editedName || item.name, proteinG),
    carbs_g: Number((item.carbs_g * scale).toFixed(1)),
    fat_g: fatG,
  };
}
