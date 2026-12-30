import { getProteinBioavailability } from "@/lib/proteinQuality";
import { resolveUnitGrams } from "@/lib/servingUnits";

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

const ZERO_OIL_INCLUDE_REGEX =
  /\b(steamed\s*rice|plain\s*rice|white\s*rice|brown\s*rice|chawal|bhaat|bhat|boiled\s*egg|ubla\s*anda|egg\s*white|egg\s*whites|curd|dahi|greek\s*yogurt|yogurt|milk|whey|apple|banana|orange|mango|papaya|guava|watermelon|berries|fruit|fruits|raw\s*salad|cucumber\s*salad|green\s*salad|salad|idli|idly|plain\s*phulka|phulka|plain\s*roti|tawa\s*roti|roti|chapati|chapathi|roasted\s*chana|sattu|plain\s*oats|oats|overnight\s*oats|boiled\s*potato|buttermilk|chaas|lassi)\b/i;

const COOKED_WITH_OIL_EXCLUSION_REGEX =
  /\b(fried|tadka|jeera\s*rice|pulao|pulav|biryani|biriyani|butter|ghee|paratha|parantha|parotta|puri|poori|luchi|bhature|bhatura|bhurji|omelette|omlet|curry|masala|pakora|pakoda|samosa|kachori|frankie|roll|korma|makhani|tawa\s*fry|roast|roasted\s*papad|aloo\s*tikki|chaat|fries|noodles|chowmein|pasta|cutlet|chips|halwa|cadbury|dairy\s*milk|chocolate|cake|pastry|mithai|ice\s*cream|kulfi|biscuit|cookie|dal|rajma|chole|kadhi|sabji|sabzi|khichdi|milkshake|shake)\b/i;

/**
 * Returns true when a food is naturally prepared without added cooking oil
 * (steamed rice, boiled egg, curd/dahi, milk, whey, fruits, raw salad, idli,
 * plain phulka/roti, roasted chana, sattu, plain oats).
 */
export function isZeroOilFood(name: string): boolean {
  const clean = (name || "").trim();
  if (!clean) return false;
  if (COOKED_WITH_OIL_EXCLUSION_REGEX.test(clean)) return false;
  return ZERO_OIL_INCLUDE_REGEX.test(clean);
}

export const BAKED_LOW_OIL_FOODS = [
  "dinner roll",
  "bread roll",
  "breadstick",
  "breadsticks",
  "bun",
  "pav",
  "slice bread",
  "white bread",
  "brown bread",
  "wheat bread",
  "multigrain bread",
  "milk bread",
  "garlic bread",
  "toast",
  "bagel",
] as const;

const BAKED_PLAIN_BREAD_REGEX =
  /\b(bread\s*rolls?|dinner\s*rolls?|breadsticks?|bread\s*sticks?|buns?|pav|lamba\s*pav|laadi\s*pav|slice\s*bread|bread\s*slices?|white\s*bread|brown\s*bread|wheat\s*bread|multigrain\s*bread|milk\s*bread|garlic\s*bread|toasts?|bagels?)\b/i;

const FRIED_STUFFED_BREAD_EXCLUSION_REGEX =
  /\b(stuffed|aloo\s*bread\s*roll|fried\s*bread\s*roll|bread\s*pakora|bread\s*pakoda|pav\s*bhaji)\b/i;

/**
 * True for baked breads, dinner rolls, breadsticks, buns, pav, garlic bread, toast, and bagels.
 * Always defaults to 0g added oil (`light`) instead of `rich` oil, and avoids matching deep-fried stuffed bread rolls.
 */
export function isBakedLowOilFood(name: string): boolean {
  const clean = (name || "").trim();
  if (!clean) return false;
  if (FRIED_STUFFED_BREAD_EXCLUSION_REGEX.test(clean)) return false;
  return BAKED_PLAIN_BREAD_REGEX.test(clean);
}

export function isBakedPlainBread(name: string): boolean {
  return isBakedLowOilFood(name);
}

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
  zero_oil_locked?: boolean;
}

function normalizeOilLevel(raw: unknown, foodName: string): OilLevel {
  if (isZeroOilFood(foodName) || isBakedLowOilFood(foodName)) return "light";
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

  const bakedBread = isBakedPlainBread(needle);
  const needleTokens = needle
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  let best: DbFoodCandidate | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    // Never let deep-fried Indian stuffed bread roll (40g fat/100g) match baked rolls/buns/pav
    if (bakedBread && Number(cand.fat_100g || 0) > 15) {
      continue;
    }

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
 * 1) Physical mass (10g-1500g) & realistic unit gram resolution + density bounds
 * 2) Atwater equation check (4*P + 4*C + 9*F; recompute if drift > 15%)
 * 3) Database grounding against public.foods (tighter 15% threshold for Zero-Oil staples)
 * 4) Zero-Oil Lock on steamed/boiled/raw/dairy staples
 * 5) Compatible with 1-tap Oil/Ghee multiplier via applyOilAndGrams()
 */
export function verifyNutritionItem(
  raw: RawAiDishInput,
  dbCandidates: DbFoodCandidate[] = []
): VerifiedNutritionItem {
  const cleanName = (raw.name || "Indian Dish").trim();
  const servingLabel = (raw.serving_label || "1 serving").trim();
  const confidence = raw.confidence ?? 0.85;
  const zeroOil = isZeroOilFood(cleanName);

  // Layer 1: Resolve unit weight instead of blindly accepting static 150g defaults
  const resolvedUnit = resolveUnitGrams(
    cleanName,
    servingLabel,
    raw.estimated_grams
  );
  const grams = Math.round(clamp(resolvedUnit || Number(raw.estimated_grams) || 150, 10, 1500));

  let protein = Math.max(0, Number(raw.protein_g) || 0);
  let carbs = Math.max(0, Number(raw.carbs_g) || 0);
  let fat = Math.max(0, Number(raw.fat_g) || 0);

  if (zeroOil && /\b(steamed\s*rice|plain\s*rice|white\s*rice|chawal|bhaat)\b/i.test(cleanName)) {
    fat = Math.min(fat, Number(((1.0 * grams) / 100).toFixed(1)));
  }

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

  // Layer 3: Database grounding override (>15% for zero-oil staples, >30% otherwise)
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

    const driftLimit = zeroOil ? 0.15 : 0.3;
    if (dbDrift > driftLimit && !(isBakedPlainBread(cleanName) && dbMatch.fat_100g > 12)) {
      kcal = Math.round(clamp(dbKcal, minKcalForMass, maxKcalForMass));
      protein = dbMatch.protein_100g * factor;
      carbs = dbMatch.carbs_100g * factor;
      fat = dbMatch.fat_100g * factor;
      atwaterCorrected = false;
    }
    trustBadge = "Verified DB";
  } else if (
    zeroOil &&
    /\b(steamed\s*rice|plain\s*rice|white\s*rice|chawal|bhaat)\b/i.test(cleanName)
  ) {
    // Hard ceiling for plain steamed rice when no DB match is loaded
    const maxRiceKcal = Math.round((145 * grams) / 100);
    if (kcal > maxRiceKcal) {
      kcal = Math.round((130 * grams) / 100);
      protein = (2.7 * grams) / 100;
      carbs = (28.2 * grams) / 100;
      fat = (0.3 * grams) / 100;
      atwaterCorrected = true;
    }
  }

  // Hard category sanity cap: plain baked bread/rolls/breadsticks/toast/bagel cannot exceed 10g fat per 100g (~250-340 kcal/100g)
  if (isBakedLowOilFood(cleanName)) {
    const maxBreadFat = Number(((10 * grams) / 100).toFixed(1));
    const maxBreadKcal = Math.round((340 * grams) / 100);
    const minBreadKcal = Math.round((250 * grams) / 100);
    if (fat > maxBreadFat || kcal > maxBreadKcal || kcal < minBreadKcal) {
      fat = Math.min(fat, maxBreadFat);
      // Guard against inflated carbs/protein inflating baked bread above 340 kcal/100g
      const maxNonFatKcal = maxBreadKcal - fat * 9;
      if (4 * protein + 4 * carbs > maxNonFatKcal && maxNonFatKcal > 0) {
        const carbScale = maxNonFatKcal / Math.max(1, 4 * protein + 4 * carbs);
        protein = Number((protein * carbScale).toFixed(1));
        carbs = Number((carbs * carbScale).toFixed(1));
      }
      const recomputed = Math.round(4 * protein + 4 * carbs + 9 * fat);
      kcal = Math.round(clamp(recomputed, minBreadKcal, maxBreadKcal));
      atwaterCorrected = true;
    }
  }

  const finalP = Number(protein.toFixed(1));
  const finalC = Number(carbs.toFixed(1));
  const finalF = Number(fat.toFixed(1));
  const bv = getProteinBioavailability(
    cleanName,
    null,
    finalP,
    finalC,
    finalF,
    kcal
  );

  return {
    name: cleanName,
    serving_label: servingLabel,
    estimated_grams: grams,
    base_grams: grams,
    kcal,
    protein_g: finalP,
    usable_protein_g: bv.usableProteinG,
    carbs_g: finalC,
    fat_g: finalF,
    ai_original_kcal: aiOriginalKcal,
    trust_badge: trustBadge,
    atwater_corrected: atwaterCorrected,
    db_matched_name: dbMatchedName,
    detected_oil_level: normalizeOilLevel(raw.oil_level, cleanName),
    zero_oil_locked: zeroOil || isBakedLowOilFood(cleanName),
  };
}

/**
 * Layer 5 helper: Scales verified item to edited grams and applies Light/Home/Rich oil toggle.
 * Never adds oil calories/fat to ZERO_OIL_FOODS or BAKED_LOW_OIL_FOODS unless allowExplicitOilOverride is true.
 */
export function applyOilAndGrams(
  item: VerifiedNutritionItem,
  editedGrams: number,
  oilLevel: OilLevel,
  editedName?: string,
  allowExplicitOilOverride = false
): {
  grams: number;
  kcal: number;
  protein_g: number;
  usable_protein_g: number;
  carbs_g: number;
  fat_g: number;
  effectiveOil: OilLevel;
} {
  const effectiveName = editedName || item.name;
  const zeroOil = isZeroOilFood(effectiveName) || isBakedLowOilFood(effectiveName);
  const safeGrams = Math.round(clamp(editedGrams, 10, 1500));
  const scale = safeGrams / Math.max(1, item.base_grams);

  const effectiveOil: OilLevel =
    zeroOil && !allowExplicitOilOverride ? "light" : oilLevel;

  const selectedOil =
    OIL_OPTIONS.find((o) => o.id === effectiveOil) ?? OIL_OPTIONS[0];
  const baseOil =
    OIL_OPTIONS.find((o) => o.id === (item.detected_oil_level ?? "light")) ??
    OIL_OPTIONS[0];
  const deltaKcal = (selectedOil.extraKcal - baseOil.extraKcal) * scale;
  const deltaFat = (selectedOil.extraFatG - baseOil.extraFatG) * scale;

  const proteinG = Number((item.protein_g * scale).toFixed(1));
  const carbsG = Number((item.carbs_g * scale).toFixed(1));
  const fatG = Number(Math.max(0, item.fat_g * scale + deltaFat).toFixed(1));
  const kcal = Math.max(0, Math.round(item.kcal * scale + deltaKcal));

  const bv = getProteinBioavailability(
    effectiveName,
    null,
    proteinG,
    carbsG,
    fatG,
    kcal
  );

  return {
    grams: safeGrams,
    kcal,
    protein_g: proteinG,
    usable_protein_g: bv.usableProteinG,
    carbs_g: carbsG,
    fat_g: fatG,
    effectiveOil,
  };
}
