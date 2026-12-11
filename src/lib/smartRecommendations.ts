import type { DietType } from "@/lib/nutrition";
import { estimateCostPer10gProtein } from "@/lib/budgetProtein";

export interface SmartMealSuggestion {
  name: string;
  portionLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  tag: string;
  costPer10gProtein?: number | null;
}

export interface SmartActionPlan {
  mode: "surplus" | "deficit_or_balanced";
  fatNearLimit: boolean;
  surplusKcal: number;
  halfSurplusKcal: number;
  offsetStepsNeeded: number;
  offsetBriskMinutes: number;
  dailyThreeDayTrim: number;
  remainingKcal: number;
  remainingProteinG: number;
  remainingCarbsG: number;
  remainingFatG: number;
  suggestions: SmartMealSuggestion[];
  coachPrompt: string;
}

interface CandidateFood {
  name: string;
  diets: DietType[];
  kcal100g: number;
  protein100g: number;
  carbs100g: number;
  fat100g: number;
  isUltraLean: boolean;
  unitName?: string;
  unitGrams?: number;
  minGrams: number;
  maxGrams: number;
  stepGrams: number;
}

const FOOD_POOL: CandidateFood[] = [
  // Ultra-lean options (fat <= 4.5g/100g)
  {
    name: "Boiled Egg Whites",
    diets: ["egg", "non_veg"],
    kcal100g: 52,
    protein100g: 10.9,
    carbs100g: 0.7,
    fat100g: 0.2,
    isUltraLean: true,
    unitName: "egg white",
    unitGrams: 33,
    minGrams: 66,
    maxGrams: 231,
    stepGrams: 33,
  },
  {
    name: "Grilled Chicken Breast",
    diets: ["non_veg"],
    kcal100g: 165,
    protein100g: 31.0,
    carbs100g: 0.0,
    fat100g: 3.6,
    isUltraLean: true,
    minGrams: 75,
    maxGrams: 200,
    stepGrams: 25,
  },
  {
    name: "Boiled Soya Chunks",
    diets: ["veg", "egg", "non_veg"],
    kcal100g: 115,
    protein100g: 17.5,
    carbs100g: 10.5,
    fat100g: 0.4,
    isUltraLean: true,
    minGrams: 60,
    maxGrams: 160,
    stepGrams: 20,
  },
  {
    name: "Steamed Moong Sprouts",
    diets: ["veg", "egg", "non_veg"],
    kcal100g: 86,
    protein100g: 7.4,
    carbs100g: 13.5,
    fat100g: 0.5,
    isUltraLean: true,
    minGrams: 100,
    maxGrams: 200,
    stepGrams: 25,
  },
  {
    name: "Skim / Low-Fat Curd",
    diets: ["veg", "egg", "non_veg"],
    kcal100g: 52,
    protein100g: 4.1,
    carbs100g: 5.1,
    fat100g: 1.6,
    isUltraLean: true,
    minGrams: 150,
    maxGrams: 300,
    stepGrams: 50,
  },
  {
    name: "Whey Protein in Water",
    diets: ["veg", "egg", "non_veg"],
    kcal100g: 395,
    protein100g: 78.0,
    carbs100g: 8.0,
    fat100g: 4.0,
    isUltraLean: true,
    unitName: "scoop",
    unitGrams: 30,
    minGrams: 15,
    maxGrams: 45,
    stepGrams: 15,
  },
  // Balanced Indian protein options (used when fat budget has headroom)
  {
    name: "Low-Fat Paneer Bhurji",
    diets: ["veg", "egg", "non_veg"],
    kcal100g: 185,
    protein100g: 21.0,
    carbs100g: 3.5,
    fat100g: 9.5,
    isUltraLean: false,
    minGrams: 75,
    maxGrams: 175,
    stepGrams: 25,
  },
  {
    name: "Boiled Whole Eggs",
    diets: ["egg", "non_veg"],
    kcal100g: 155,
    protein100g: 12.6,
    carbs100g: 1.1,
    fat100g: 10.6,
    isUltraLean: false,
    unitName: "whole egg",
    unitGrams: 50,
    minGrams: 50,
    maxGrams: 150,
    stepGrams: 50,
  },
  {
    name: "Moong Dal + Roasted Chana",
    diets: ["veg", "egg", "non_veg"],
    kcal100g: 135,
    protein100g: 8.5,
    carbs100g: 19.0,
    fat100g: 2.5,
    isUltraLean: true,
    minGrams: 150,
    maxGrams: 250,
    stepGrams: 50,
  },
  {
    name: "Grilled Fish Fillet",
    diets: ["non_veg"],
    kcal100g: 145,
    protein100g: 22.0,
    carbs100g: 0.5,
    fat100g: 5.8,
    isUltraLean: false,
    minGrams: 100,
    maxGrams: 200,
    stepGrams: 25,
  },
];

function formatPortion(cand: CandidateFood, grams: number): string {
  if (cand.unitName && cand.unitGrams) {
    const count = Number((grams / cand.unitGrams).toFixed(1));
    const plural = count === 1 ? cand.unitName : `${cand.unitName}s`;
    return `${count} ${plural} (${grams}g)`;
  }
  return `${grams}g`;
}

function sizeCandidateToBudget(
  cand: CandidateFood,
  remainingKcal: number,
  remainingProteinG: number,
  remainingFatG: number,
  fatNearLimit: boolean
): SmartMealSuggestion | null {
  const safeKcal = Math.max(80, remainingKcal);
  const safeProtein = Math.max(8, remainingProteinG);

  // Target grams to supply remaining protein cleanly
  let targetGrams = (safeProtein / cand.protein100g) * 100;

  // Cap by remaining calories (never overshoot remaining kcal)
  const maxByKcal = (safeKcal / cand.kcal100g) * 100;
  targetGrams = Math.min(targetGrams, maxByKcal);

  // Cap by remaining fat when fat budget is tight
  if (cand.fat100g > 0.8) {
    const allowedFat = fatNearLimit
      ? Math.max(1.5, remainingFatG)
      : Math.max(4, remainingFatG);
    const maxByFat = (allowedFat / cand.fat100g) * 100;
    targetGrams = Math.min(targetGrams, maxByFat);
  }

  targetGrams = Math.min(cand.maxGrams, targetGrams);
  const snapped =
    Math.floor(targetGrams / cand.stepGrams) * cand.stepGrams;
  const finalGrams = Math.max(cand.minGrams, snapped);

  const factor = finalGrams / 100;
  const kcal = Math.round(cand.kcal100g * factor);
  const proteinG = Math.round(cand.protein100g * factor);
  const carbsG = Math.round(cand.carbs100g * factor);
  const fatG = Number((cand.fat100g * factor).toFixed(1));

  // Reject if snapped minimum still bursts remaining calories by >25%
  if (kcal > safeKcal * 1.25) {
    return null;
  }

  return {
    name: cand.name,
    portionLabel: formatPortion(cand, finalGrams),
    kcal,
    proteinG,
    carbsG,
    fatG,
    tag: cand.isUltraLean ? "Ultra-Lean" : "High Protein",
    costPer10gProtein: estimateCostPer10gProtein(cand.name),
  };
}

export function computeSmartActionPlan(params: {
  dietType: DietType;
  weightKg: number;
  effectiveBudget: number;
  consumedKcal: number;
  proteinTargetG: number;
  consumedProteinG: number;
  carbsTargetG: number;
  consumedCarbsG: number;
  fatTargetG: number;
  consumedFatG: number;
  budgetMode?: boolean;
}): SmartActionPlan {
  const {
    dietType,
    weightKg,
    effectiveBudget,
    consumedKcal,
    proteinTargetG,
    consumedProteinG,
    carbsTargetG,
    consumedCarbsG,
    fatTargetG,
    consumedFatG,
    budgetMode = false,
  } = params;

  const remainingKcal = Math.round(effectiveBudget - consumedKcal);
  const surplusKcal = Math.max(0, consumedKcal - effectiveBudget);
  const remainingProteinG = Math.max(
    0,
    Math.round(proteinTargetG - consumedProteinG)
  );
  const remainingCarbsG = Math.max(
    0,
    Math.round(carbsTargetG - consumedCarbsG)
  );
  const remainingFatG = Math.max(0, Math.round(fatTargetG - consumedFatG));
  const fatNearLimit =
    consumedFatG >= fatTargetG * 0.9 || remainingFatG <= 5;

  if (surplusKcal > 0) {
    const halfSurplusKcal = Math.round(surplusKcal / 2);
    const offsetStepsNeeded = Math.round(
      halfSurplusKcal / Math.max(0.01, 0.0005 * weightKg)
    );
    const offsetBriskMinutes = Math.max(5, Math.round(offsetStepsNeeded / 120));
    const dailyThreeDayTrim = Math.max(50, Math.round(surplusKcal / 3));

    return {
      mode: "surplus",
      fatNearLimit,
      surplusKcal,
      halfSurplusKcal,
      offsetStepsNeeded,
      offsetBriskMinutes,
      dailyThreeDayTrim,
      remainingKcal: 0,
      remainingProteinG,
      remainingCarbsG,
      remainingFatG,
      suggestions: [],
      coachPrompt: `I am ${surplusKcal} kcal over my calorie budget today (with ${remainingProteinG}g protein left). Give me a realistic Indian recovery plan for tonight and tomorrow.`,
    };
  }

  // Filter pool by dietType and exclude non-lean items whenever fat >= 90% of daily limit
  const eligible = FOOD_POOL.filter((item) => {
    if (!item.diets.includes(dietType)) return false;
    if (fatNearLimit && !item.isUltraLean) return false;
    return true;
  });

  // Sort by cheapest ₹/10g Protein when budgetMode is active, else ultra-lean/protein density
  const sorted = [...eligible].sort((a, b) => {
    if (budgetMode) {
      const aCost = estimateCostPer10gProtein(a.name) ?? 99;
      const bCost = estimateCostPer10gProtein(b.name) ?? 99;
      if (aCost !== bCost) return aCost - bCost;
    }
    if (fatNearLimit && a.isUltraLean !== b.isUltraLean) {
      return a.isUltraLean ? -1 : 1;
    }
    const aDensity = a.protein100g / Math.max(1, a.kcal100g);
    const bDensity = b.protein100g / Math.max(1, b.kcal100g);
    return bDensity - aDensity;
  });

  const suggestions: SmartMealSuggestion[] = [];
  for (const cand of sorted) {
    const sized = sizeCandidateToBudget(
      cand,
      remainingKcal,
      remainingProteinG,
      remainingFatG,
      fatNearLimit
    );
    if (sized) {
      suggestions.push(sized);
    }
    if (suggestions.length >= 3) break;
  }

  const fatNote = fatNearLimit
    ? ` My fat budget is nearly full (${Math.round(consumedFatG)}g / ${fatTargetG}g), so keep it ultra-lean.`
    : "";

  const coachPrompt =
    remainingProteinG > 0
      ? `I have ${remainingKcal} kcal, ${remainingProteinG}g protein, ${remainingCarbsG}g carbs, and ${remainingFatG}g fat left today.${fatNote} What Indian meal should I eat next?`
      : `I hit my protein target and have ${remainingKcal} kcal left today. Suggest a light Indian meal or snack that fits cleanly.`;

  return {
    mode: "deficit_or_balanced",
    fatNearLimit,
    surplusKcal: 0,
    halfSurplusKcal: 0,
    offsetStepsNeeded: 0,
    offsetBriskMinutes: 0,
    dailyThreeDayTrim: 0,
    remainingKcal,
    remainingProteinG,
    remainingCarbsG,
    remainingFatG,
    suggestions,
    coachPrompt,
  };
}
