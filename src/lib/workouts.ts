import type { Goal, TrainingEnv } from "@/lib/nutrition";
import type { OfflineWorkoutLog } from "@/lib/db";

export interface ExerciseItem {
  id: string;
  name: string;
  muscle_group: string;
  target: string;
  equipment: string;
  level?: string;
  secondary_muscles: string[];
  instructions_en: string[];
  instructions_hi?: string[];
  images?: string[];
}

export interface RecommendedSplit {
  splitName: string;
  focusMuscles: string[];
  recommendedSearchFilter: string;
  sampleMoves: string[];
  rationale: string;
}

export function estimateWorkoutKcal(sets: number, equipment: string): number {
  const safeSets = Math.max(1, Math.round(sets));
  const perSet =
    equipment.includes("barbell") || equipment.includes("cardio") ? 7 : 6;
  return safeSets * perSet;
}

export function isStretchOrMobility(name: string): boolean {
  return /(stretch|mobility|warm-up|warmup)/i.test(name || "");
}

export function computeSessionVolumeKg(
  logs: Array<
    Pick<OfflineWorkoutLog, "sets" | "reps" | "weight_kg"> & {
      exercise_name?: string;
    }
  >
): number {
  return Math.round(
    logs.reduce((sum, l) => {
      if (l.exercise_name && isStretchOrMobility(l.exercise_name)) return sum;
      const wt = Number(l.weight_kg || 0);
      if (wt <= 0) return sum;
      return sum + Number(l.sets || 0) * Number(l.reps || 0) * wt;
    }, 0)
  );
}

export function computeBodyweightReps(
  logs: Array<
    Pick<OfflineWorkoutLog, "sets" | "reps" | "weight_kg"> & {
      exercise_name?: string;
    }
  >
): number {
  return Math.round(
    logs.reduce((sum, l) => {
      if (l.exercise_name && isStretchOrMobility(l.exercise_name)) return sum;
      const wt = Number(l.weight_kg || 0);
      if (wt > 0) return sum;
      return sum + Number(l.sets || 0) * Number(l.reps || 0);
    }, 0)
  );
}

/**
 * Recommends today's strength split dynamically from training_env, goal, age,
 * and muscle groups trained in the last 48 hours.
 */
export function getRecommendedSplit(params: {
  trainingEnv: TrainingEnv;
  goal: Goal;
  age: number;
  recentMuscles48h: string[];
}): RecommendedSplit {
  const { trainingEnv, goal, age, recentMuscles48h } = params;
  const recentSet = new Set(recentMuscles48h.map((m) => m.toLowerCase()));

  const trainedPush = recentSet.has("chest") || recentSet.has("shoulders");
  const trainedPull = recentSet.has("back");
  const trainedLegs =
    recentSet.has("legs") ||
    recentSet.has("upper legs") ||
    recentSet.has("lower legs");

  let splitKey: "push" | "pull" | "legs" = "push";
  if (trainedPush && !trainedPull) {
    splitKey = "pull";
  } else if (trainedPull && !trainedLegs) {
    splitKey = "legs";
  } else if (trainedLegs && !trainedPush) {
    splitKey = "push";
  }

  const ageNote =
    age < 20
      ? "Focus on crisp form & 8–12 controlled reps."
      : goal === "deficit" || goal === "recomp"
        ? "Preserves lean muscle & boosts daily calorie burn."
        : "Progressive overload drives lean muscle growth.";

  if (trainingEnv === "home") {
    if (splitKey === "push") {
      return {
        splitName: "Home Push & Core",
        focusMuscles: ["chest", "shoulders", "core"],
        recommendedSearchFilter: "chest",
        sampleMoves: ["Pushups", "Pike Push", "Plank"],
        rationale: `Fresh upper-body push session (${ageNote})`,
      };
    }
    if (splitKey === "pull") {
      return {
        splitName: "Home Pull & Posture",
        focusMuscles: ["back", "arms"],
        recommendedSearchFilter: "back",
        sampleMoves: ["Inverted Row", "Superman", "Chin-Up"],
        rationale: `Rotated away from recent push work (${ageNote})`,
      };
    }
    return {
      splitName: "Home Legs & Conditioning",
      focusMuscles: ["legs", "cardio"],
      recommendedSearchFilter: "legs",
      sampleMoves: ["Bodyweight Squat", "Lunge", "Glute Bridge"],
      rationale: `High-output lower-body session (${ageNote})`,
    };
  }

  if (splitKey === "push") {
    return {
      splitName: "Gym Push (Chest / Shoulders / Triceps)",
      focusMuscles: ["chest", "shoulders", "arms"],
      recommendedSearchFilter: "chest",
      sampleMoves: ["Bench Press", "Shoulder Press", "Triceps Pushdown"],
      rationale: `Fresh push muscles ready to load (${ageNote})`,
    };
  }
  if (splitKey === "pull") {
    return {
      splitName: "Gym Pull (Back & Biceps)",
      focusMuscles: ["back", "arms"],
      recommendedSearchFilter: "back",
      sampleMoves: ["Lat Pulldown", "Seated Cable Row", "Dumbbell Bicep Curl"],
      rationale: `Rotated away from recent chest/shoulder load (${ageNote})`,
    };
  }
  return {
    splitName: "Gym Legs & Core",
    focusMuscles: ["legs", "core"],
    recommendedSearchFilter: "legs",
    sampleMoves: ["Barbell Squat", "Romanian Deadlift", "Leg Press"],
    rationale: `Lower-body strength anchor (${ageNote})`,
  };
}

/**
 * Compares an exercise log (or draft) against historical sessions prior to `selectedDate`.
 */
export function getProgressiveOverloadLabel(
  exerciseId: string,
  sets: number,
  reps: number,
  weightKg: number,
  historyPriorLogs: OfflineWorkoutLog[]
): string | null {
  const prevForExercise = historyPriorLogs.filter(
    (l) => l.exercise_id === exerciseId
  );
  if (prevForExercise.length === 0) {
    return null;
  }

  const prevMaxWeight = Math.max(
    ...prevForExercise.map((l) => Number(l.weight_kg || 0))
  );
  const prevBestVol = Math.max(
    ...prevForExercise.map(
      (l) =>
        Number(l.sets || 0) *
        Number(l.reps || 0) *
        Math.max(1, Number(l.weight_kg || 0))
    )
  );
  const latestPrev = prevForExercise[prevForExercise.length - 1];
  const currentVol = sets * reps * Math.max(1, weightKg);

  if (weightKg > 0 && weightKg > prevMaxWeight) {
    const diff = Number((weightKg - Number(latestPrev.weight_kg || 0)).toFixed(1));
    return diff > 0 ? `+${diff} kg PR` : "New Weight PR";
  }

  if (currentVol > prevBestVol) {
    return "New Volume PR";
  }

  if (weightKg > 0 && weightKg > Number(latestPrev.weight_kg || 0)) {
    const diff = Number((weightKg - Number(latestPrev.weight_kg || 0)).toFixed(1));
    return `+${diff} kg vs last session`;
  }

  return `Last: ${latestPrev.sets}x${latestPrev.reps}${
    Number(latestPrev.weight_kg) > 0 ? ` @ ${latestPrev.weight_kg}kg` : ""
  }`;
}
