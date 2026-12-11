export type RiskLevel = "Low" | "Moderate" | "High";

export interface DeficitRiskInput {
  consumedKcal: number;
  dailyGoal: number;
  stepBurn: number;
  hourOfDayIST: number; // 0-23
  adherenceRate7d: number; // 0-1
  weightKg: number;
}

export interface DeficitRiskResult {
  riskPct: number;
  level: RiskLevel;
  factors: string[];
  mitigationTip: string;
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

/**
 * Computes tonight's Evening Deficit-Breach Risk (0-100%) from:
 * - Current % of calorie budget used
 * - Current hour of day (IST)
 * - 7-day adherence rate
 * - Today's step burn offset
 */
export function computeDeficitBreachRisk(
  input: DeficitRiskInput
): DeficitRiskResult {
  const effectiveBudget = Math.max(1, input.dailyGoal + input.stepBurn);
  const budgetRatio = input.consumedKcal / effectiveBudget;
  const hourNorm = Math.min(1, Math.max(0, input.hourOfDayIST / 22));
  const stepOffsetRatio = input.stepBurn / Math.max(1, input.dailyGoal);

  // Transparent linear-logistic scoring:
  // High early calorie usage relative to hour of day increases risk;
  // strong 7-day adherence and extra step burn reduce risk.
  const paceExcess = budgetRatio - Math.max(0.25, hourNorm * 0.85);
  const z =
    -0.55 +
    3.1 * budgetRatio +
    1.8 * Math.max(-0.4, paceExcess) -
    1.5 * input.adherenceRate7d -
    2.4 * stepOffsetRatio -
    1.3;

  let riskPct = Math.round(sigmoid(z) * 100);
  if (budgetRatio >= 1.0) {
    riskPct = Math.max(88, Math.min(99, riskPct));
  } else if (input.consumedKcal === 0 && input.hourOfDayIST < 12) {
    riskPct = Math.min(riskPct, 22);
  }
  riskPct = Math.max(5, Math.min(99, riskPct));

  const level: RiskLevel =
    riskPct >= 65 ? "High" : riskPct >= 35 ? "Moderate" : "Low";

  const factors: string[] = [
    `${Math.round(budgetRatio * 100)}% of today's ${effectiveBudget} kcal budget used`,
    `7-day adherence rate: ${Math.round(input.adherenceRate7d * 100)}%`,
    `Step offset today: +${input.stepBurn} kcal`,
  ];

  const remainingKcal = Math.max(0, effectiveBudget - input.consumedKcal);
  const extraSteps = Math.round(150 / Math.max(0.01, 0.0005 * input.weightKg));
  const briskMins = Math.max(10, Math.round(extraSteps / 120));

  let mitigationTip =
    "Keep dinner light and protein-first (dal, paneer/soya, or lean protein) to lock in today's target.";
  if (level === "High") {
    mitigationTip =
      budgetRatio >= 1
        ? `Take a ~${briskMins}-min brisk walk (${extraSteps.toLocaleString("en-IN")} steps) tonight and keep snacks to tea/water.`
        : `Only ${remainingKcal} kcal left before dinner—pair a ~${briskMins}-min walk with a high-protein low-oil dinner.`;
  } else if (level === "Moderate") {
    mitigationTip = `Pre-log dinner now (${remainingKcal} kcal budget left) and add a short 15-min post-dinner walk.`;
  }

  return {
    riskPct,
    level,
    factors,
    mitigationTip,
  };
}
