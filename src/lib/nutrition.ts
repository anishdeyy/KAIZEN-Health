export type Gender = "male" | "female";
export type DietType = "veg" | "egg" | "non_veg";
export type Goal = "deficit" | "maintain" | "gain" | "recomp";
export type TrainingEnv = "home" | "gym";

export interface NutritionProfileInput {
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  baselineSteps: number;
  goal: Goal;
  dietType?: DietType;
}

export interface NutritionTargets {
  bmr: number;
  sedentaryTdee: number;
  stepBurn: number;
  maintenanceTdee: number;
  calorieAdjustment: number;
  dailyCalorieGoal: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  bmi: number;
}

export interface UserProfileRecord {
  user_id: string;
  full_name: string | null;
  gender: Gender;
  age: number;
  height_cm: number;
  weight_kg: number;
  diet_type: DietType;
  goal: Goal;
  baseline_steps: number;
  adaptive_tdee: number;
  protein_target_g: number;
  training_env?: TrainingEnv | null;
  updated_at?: string;
}

export interface SmartGoalRecommendation {
  recommendedGoal: Goal;
  bmi: number;
  bmiCategory: "Underweight" | "Normal" | "Overweight" | "Obese";
  phaseTitle: string;
  guidance: string;
}

/**
 * Calorie deficit subtracted from maintenance TDEE per goal.
 * Positive values subtract calories; negative values add a lean surplus.
 */
export const GOAL_DEFICIT_KCAL: Record<Goal, number> = {
  deficit: 400,
  recomp: 100,
  maintain: 0,
  gain: -300,
};

/**
 * Protein grams per kg of body weight for each goal.
 */
export const PROTEIN_G_PER_KG: Record<Goal, number> = {
  deficit: 1.8,
  recomp: 2.0,
  maintain: 1.6,
  gain: 1.8,
};

export function computeBmi(weightKg: number, heightCm: number): number {
  const heightM = Math.max(0.5, heightCm / 100);
  return Number((weightKg / (heightM * heightM)).toFixed(1));
}

export function getBmiCategory(
  bmi: number
): "Underweight" | "Normal" | "Overweight" | "Obese" {
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Normal";
  if (bmi < 30) return "Overweight";
  return "Obese";
}

/**
 * Age + South Asian BMI Smart Goal Recommendation Engine.
 */
export function getSmartGoalRecommendation(
  bmi: number,
  age: number
): SmartGoalRecommendation {
  const bmiCategory = getBmiCategory(bmi);

  if (bmi < 19.5) {
    return {
      recommendedGoal: "gain",
      bmi,
      bmiCategory,
      phaseTitle: "Lean Mass Build (+300 kcal)",
      guidance:
        "Your BMI is under 19.5 — focus on a clean calorie surplus (+300 kcal) with 1.8g/kg protein and progressive strength training.",
    };
  }

  if (bmi < 25) {
    if (age < 20) {
      return {
        recommendedGoal: "recomp",
        bmi,
        bmiCategory,
        phaseTitle: "Phase 1: Teen Lean Gain / Recomp (+125 kcal)",
        guidance:
          "At your age and BMI, prioritize 3–4x/wk strength training with 1.7g/kg protein and a gentle +100 to +150 kcal lean surplus.",
      };
    }
    return {
      recommendedGoal: "recomp",
      bmi,
      bmiCategory,
      phaseTitle: "Phase 1: Adult Body Recomp (-200 kcal)",
      guidance:
        "Ideal for Skinny-Fat recomposition: mild calorie trim with 2.0g/kg protein, strength training, and 8k–10k steps to trim belly fat first before a lean bulk.",
    };
  }

  return {
    recommendedGoal: "deficit",
    bmi,
    bmiCategory,
    phaseTitle: "Fat-Loss Deficit (-400 kcal)",
    guidance:
      "Your BMI is ≥ 25.0 — a controlled -400 kcal deficit (or -200 kcal Recomp) with 1.8g/kg protein protects muscle while reducing visceral fat.",
  };
}

/**
 * Computes age- and BMI-aware calorie delta (with conservative +150 kcal cap if BMI >= 25 selects gain).
 */
export function getEffectiveDeficitKcal(
  goal: Goal,
  bmi: number,
  age: number
): number {
  if (goal === "recomp") {
    return age < 20 && bmi >= 19.5 && bmi < 25 ? -125 : 100;
  }
  if (goal === "gain" && bmi >= 25) {
    return -150;
  }
  return GOAL_DEFICIT_KCAL[goal];
}

/**
 * Computes realistic Indian daily water target (ml) from body weight and steps today:
 * base = max(2500, round((weight_kg * 40) / 250) * 250) + floor(stepsToday / 4000) * 250
 */
export function computeWaterTargetMl(
  weightKg: number,
  stepsToday = 0,
  hasStrengthWorkout = false
): number {
  const safeWeight = Math.max(30, weightKg || 65);
  const base = Math.max(4000, Math.round((safeWeight * 45) / 250) * 250);
  const extraSteps = Math.floor(Math.max(0, stepsToday - 8000) / 4000) * 250;
  const workoutBonus = hasStrengthWorkout ? 500 : 0;
  return base + extraSteps + workoutBonus;
}

/**
 * Computes Mifflin-St Jeor Basal Metabolic Rate (BMR) in kcal/day.
 */
export function computeBmr(
  gender: Gender,
  age: number,
  heightCm: number,
  weightKg: number
): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return Math.round(gender === "male" ? base + 5 : base - 161);
}

/**
 * Computes calories burned from daily walking steps:
 * Step Burn = 0.0005 * weight_kg * steps
 */
export function computeStepBurn(weightKg: number, steps: number): number {
  const safeSteps = Math.max(0, steps);
  return Math.round(0.0005 * weightKg * safeSteps);
}

/**
 * Computes maintenance Total Daily Energy Expenditure (TDEE):
 * TDEE = BMR * 1.2 + Step Burn
 */
export function computeMaintenanceTdee(
  bmr: number,
  weightKg: number,
  steps: number
): number {
  const stepBurn = 0.0005 * weightKg * Math.max(0, steps);
  return Math.round(bmr * 1.2 + stepBurn);
}

/**
 * Computes the daily calorie goal from maintenance TDEE, goal, BMI, and age.
 */
export function computeDailyCalorieGoal(
  maintenanceTdee: number,
  goal: Goal,
  bmi = 22,
  age = 25
): number {
  const deficit = getEffectiveDeficitKcal(goal, bmi, age);
  const rawGoal = Math.round(maintenanceTdee - deficit);
  return Math.max(1200, rawGoal);
}

/**
 * Computes daily protein target in grams based on body weight, goal, and age.
 */
export function computeProteinTargetG(
  weightKg: number,
  goal: Goal,
  age = 25
): number {
  let multiplier = PROTEIN_G_PER_KG[goal];
  if (goal === "recomp" && age < 20) {
    multiplier = 1.7;
  }
  return Math.max(40, Math.round(weightKg * multiplier));
}

/**
 * Computes the complete deterministic nutrition target set for a user profile.
 */
export function computeNutritionTargets(
  input: NutritionProfileInput
): NutritionTargets {
  const bmi = computeBmi(input.weightKg, input.heightCm);
  const bmr = computeBmr(
    input.gender,
    input.age,
    input.heightCm,
    input.weightKg
  );
  const sedentaryTdee = Math.round(bmr * 1.2);
  const stepBurn = computeStepBurn(input.weightKg, input.baselineSteps);
  const maintenanceTdee = computeMaintenanceTdee(
    bmr,
    input.weightKg,
    input.baselineSteps
  );
  const deficit = getEffectiveDeficitKcal(input.goal, bmi, input.age);
  const calorieAdjustment = -deficit;
  const dailyCalorieGoal = computeDailyCalorieGoal(
    maintenanceTdee,
    input.goal,
    bmi,
    input.age
  );
  const proteinTargetG = computeProteinTargetG(
    input.weightKg,
    input.goal,
    input.age
  );

  const minFatG = Math.round(input.weightKg * 0.6);
  const fatFromPctG = Math.round((dailyCalorieGoal * 0.25) / 9);
  const fatTargetG = Math.max(minFatG, fatFromPctG);
  const remainingKcal = Math.max(
    0,
    dailyCalorieGoal - proteinTargetG * 4 - fatTargetG * 9
  );
  const carbsTargetG = Math.round(remainingKcal / 4);

  return {
    bmr,
    sedentaryTdee,
    stepBurn,
    maintenanceTdee,
    calorieAdjustment,
    dailyCalorieGoal,
    proteinTargetG,
    carbsTargetG,
    fatTargetG,
    bmi,
  };
}
