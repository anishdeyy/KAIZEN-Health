import type { DietType } from "@/lib/nutrition";

export interface BanditMealArm {
  id: string;
  name: string;
  portionLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  dietType: DietType;
  mealSlot: "breakfast" | "lunch" | "dinner" | "snack";
}

export interface ArmWeights {
  A: number[][]; // d x d matrix (d = 4)
  b: number[]; // d vector
  pulls: number;
}

export type BanditStateJson = Record<string, ArmWeights>;

export interface BanditContext {
  calorieHeadroomNorm: number; // 0..1
  proteinGapNorm: number; // 0..1
  isWeekend: number; // 0 or 1
}

export interface RankedBanditMeal {
  arm: BanditMealArm;
  ucbScore: number;
  expectedReward: number;
  pulls: number;
}

const DIM = 4;
const ALPHA = 0.65;

export const BANDIT_MEAL_CATALOG: BanditMealArm[] = [
  // Vegetarian arms
  {
    id: "veg_soya_pulao",
    name: "Boiled Soya Chunks + 1 Katori Moong Dal",
    portionLabel: "100g soya + 1 katori",
    kcal: 270,
    proteinG: 27,
    carbsG: 32,
    fatG: 3.5,
    dietType: "veg",
    mealSlot: "lunch",
  },
  {
    id: "veg_paneer_bhurji_roti",
    name: "Low-Fat Paneer Bhurji + 2 Phulkas",
    portionLabel: "120g paneer + 2 rotis",
    kcal: 430,
    proteinG: 32,
    carbsG: 44,
    fatG: 14,
    dietType: "veg",
    mealSlot: "dinner",
  },
  {
    id: "veg_besan_chilla_curd",
    name: "2 Besan Chillas + Low-Fat Curd",
    portionLabel: "2 chillas + 1 katori curd",
    kcal: 375,
    proteinG: 21,
    carbsG: 43,
    fatG: 12,
    dietType: "veg",
    mealSlot: "breakfast",
  },
  {
    id: "veg_sprouts_chana_snack",
    name: "Sprouted Moong Chaat + Roasted Chana",
    portionLabel: "1 katori + 30g chana",
    kcal: 200,
    proteinG: 14,
    carbsG: 31,
    fatG: 2,
    dietType: "veg",
    mealSlot: "snack",
  },
  {
    id: "veg_palak_paneer_rice",
    name: "Palak Paneer + 1 Small Katori Rice",
    portionLabel: "1 katori + 100g rice",
    kcal: 380,
    proteinG: 17,
    carbsG: 38,
    fatG: 18,
    dietType: "veg",
    mealSlot: "lunch",
  },
  // Eggetarian arms
  {
    id: "egg_whites_poha",
    name: "4 Boiled Egg Whites + 1 Katori Kanda Poha",
    portionLabel: "4 whites + 1 katori",
    kcal: 275,
    proteinG: 19,
    carbsG: 38,
    fatG: 5,
    dietType: "egg",
    mealSlot: "breakfast",
  },
  {
    id: "egg_bhurji_roti",
    name: "3-Egg Bhurji + 2 Whole Wheat Rotis",
    portionLabel: "1 bowl + 2 rotis",
    kcal: 465,
    proteinG: 26,
    carbsG: 44,
    fatG: 20,
    dietType: "egg",
    mealSlot: "dinner",
  },
  {
    id: "egg_curry_rice",
    name: "Home-Style Egg Curry (2 Eggs) + Steamed Rice",
    portionLabel: "1 bowl + 1 katori rice",
    kcal: 495,
    proteinG: 22,
    carbsG: 54,
    fatG: 20,
    dietType: "egg",
    mealSlot: "lunch",
  },
  // Non-Vegetarian arms
  {
    id: "nonveg_tandoori_roti",
    name: "Tandoori Chicken Breast + 2 Phulkas + Salad",
    portionLabel: "150g chicken + 2 rotis",
    kcal: 455,
    proteinG: 52,
    carbsG: 40,
    fatG: 8,
    dietType: "non_veg",
    mealSlot: "dinner",
  },
  {
    id: "nonveg_chicken_curry_rice",
    name: "Home-Style Chicken Curry + 1 Katori Rice",
    portionLabel: "180g curry + 150g rice",
    kcal: 485,
    proteinG: 34,
    carbsG: 50,
    fatG: 16,
    dietType: "non_veg",
    mealSlot: "lunch",
  },
  {
    id: "nonveg_grilled_fish",
    name: "Masala Grilled Fish Fillet + Sauteed Veggies",
    portionLabel: "180g fish + veggies",
    kcal: 295,
    proteinG: 40,
    carbsG: 6,
    fatG: 11,
    dietType: "non_veg",
    mealSlot: "dinner",
  },
];

function identityMatrix(d: number): number[][] {
  return Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (_, j) => (i === j ? 1 : 0))
  );
}

function defaultArmWeights(): ArmWeights {
  return {
    A: identityMatrix(DIM),
    b: Array(DIM).fill(0),
    pulls: 0,
  };
}

function toFeatureVector(ctx: BanditContext): number[] {
  return [
    1,
    Math.min(1, Math.max(0, ctx.calorieHeadroomNorm)),
    Math.min(1, Math.max(0, ctx.proteinGapNorm)),
    ctx.isWeekend ? 1 : 0,
  ];
}

function invertMatrix(matrix: number[][]): number[][] {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) {
        pivotRow = r;
      }
    }
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];

    const pivot = aug[col][col] || 1e-6;
    for (let j = 0; j < 2 * n; j++) {
      aug[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

function matVec(mat: number[][], vec: number[]): number[] {
  return mat.map((row) =>
    row.reduce((sum, val, idx) => sum + val * vec[idx], 0)
  );
}

function dot(a: number[], b: number[]): number {
  return a.reduce((sum, val, idx) => sum + val * b[idx], 0);
}

function isDietCompatible(armDiet: DietType, userDiet: DietType): boolean {
  if (userDiet === "veg") return armDiet === "veg";
  if (userDiet === "egg") return armDiet === "veg" || armDiet === "egg";
  return true;
}

/**
 * Ranks high-protein Indian meals for tomorrow using LinUCB Contextual Bandit,
 * strictly filtered by the user's diet_type.
 */
export function rankBanditMeals(
  weightsJson: BanditStateJson | null | undefined,
  userDiet: DietType,
  context: BanditContext,
  topK = 3
): RankedBanditMeal[] {
  const state = weightsJson ?? {};
  const x = toFeatureVector(context);

  const compatible = BANDIT_MEAL_CATALOG.filter((arm) =>
    isDietCompatible(arm.dietType, userDiet)
  );

  const ranked = compatible.map((arm) => {
    const w = state[arm.id] ?? defaultArmWeights();
    const A = w.A?.length === DIM ? w.A : identityMatrix(DIM);
    const b = w.b?.length === DIM ? w.b : Array(DIM).fill(0);

    const Ainv = invertMatrix(A);
    const theta = matVec(Ainv, b);
    const expectedReward = dot(theta, x);
    const AinvX = matVec(Ainv, x);
    const exploration = ALPHA * Math.sqrt(Math.max(0, dot(x, AinvX)));

    // Slight prior bonus for meals matching the user's exact diet tier
    const tierMatchBonus = arm.dietType === userDiet ? 0.08 : 0;

    return {
      arm,
      ucbScore: Number((expectedReward + exploration + tierMatchBonus).toFixed(3)),
      expectedReward: Number(expectedReward.toFixed(3)),
      pulls: w.pulls ?? 0,
    };
  });

  ranked.sort((a, b) => b.ucbScore - a.ucbScore);
  return ranked.slice(0, topK);
}

/**
 * Updates the LinUCB ridge parameters (A += x x^T, b += reward * x) for an arm.
 * Reward: +1 for Like, -0.5 for Skip.
 */
export function updateBanditState(
  weightsJson: BanditStateJson | null | undefined,
  armId: string,
  context: BanditContext,
  reward: number
): BanditStateJson {
  const nextState: BanditStateJson = { ...(weightsJson ?? {}) };
  const prev = nextState[armId] ?? defaultArmWeights();
  const x = toFeatureVector(context);

  const nextA = prev.A.map((row, i) =>
    row.map((val, j) => Number((val + x[i] * x[j]).toFixed(4)))
  );
  const nextB = prev.b.map((val, i) =>
    Number((val + reward * x[i]).toFixed(4))
  );

  nextState[armId] = {
    A: nextA,
    b: nextB,
    pulls: (prev.pulls ?? 0) + 1,
  };

  return nextState;
}
