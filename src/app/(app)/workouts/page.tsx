import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  computeStepBurn,
  type Goal,
  type TrainingEnv,
} from "@/lib/nutrition";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import type { OfflineWorkoutLog } from "@/lib/db";
import { InstantTabFallback } from "@/components/InstantTabFallback";
import { WorkoutsView } from "@/components/WorkoutsView";

function getTodayDateIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays))
    .toISOString()
    .slice(0, 10);
}

async function WorkoutsContent({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  await connection();
  const [resolvedParams, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  let profileGoal: Goal = "recomp";
  let profileAge = 24;
  let trainingEnv: TrainingEnv = "home";
  let weightKg = 70;
  let calorieGoal = 2100;
  let proteinTargetG = 130;

  const fullProfile = await supabase
    .from("profiles")
    .select(
      "user_id, goal, age, training_env, weight_kg, adaptive_tdee, protein_target_g"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (fullProfile.error) {
    const legacyProfile = await supabase
      .from("profiles")
      .select("user_id, goal, age, weight_kg, adaptive_tdee, protein_target_g")
      .eq("user_id", user.id)
      .maybeSingle();
    if (!legacyProfile.data) redirect("/onboarding");
    profileGoal = (legacyProfile.data.goal as Goal) ?? "maintain";
    profileAge = legacyProfile.data.age ?? 24;
    weightKg = Number(legacyProfile.data.weight_kg) || 70;
    calorieGoal = Number(legacyProfile.data.adaptive_tdee) || 2100;
    proteinTargetG = Number(legacyProfile.data.protein_target_g) || 130;
  } else {
    if (!fullProfile.data) redirect("/onboarding");
    profileGoal = (fullProfile.data.goal as Goal) ?? "recomp";
    profileAge = fullProfile.data.age ?? 24;
    trainingEnv = (fullProfile.data.training_env as TrainingEnv) ?? "home";
    weightKg = Number(fullProfile.data.weight_kg) || 70;
    calorieGoal = Number(fullProfile.data.adaptive_tdee) || 2100;
    proteinTargetG = Number(fullProfile.data.protein_target_g) || 130;
  }

  const maxDate = getTodayDateIST();
  const rawDate = resolvedParams?.date;
  const isValidDate =
    typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDate);
  const selectedDate =
    isValidDate && rawDate <= maxDate ? rawDate : maxDate;
  const fortyEightHoursAgo = shiftDate(selectedDate, -2);
  const thirtyDaysAgo = shiftDate(selectedDate, -30);

  const [workoutsRes, mealsRes, stepRes] = await Promise.all([
    supabase
      .from("workout_logs")
      .select(
        "id, user_id, log_date, exercise_id, exercise_name, muscle_group, equipment, sets, reps, weight_kg, estimated_kcal, created_at"
      )
      .eq("user_id", user.id)
      .gte("log_date", thirtyDaysAgo)
      .lte("log_date", selectedDate)
      .order("created_at", { ascending: true }),
    supabase
      .from("meal_logs")
      .select("food_name, kcal, protein_g, carbs_g, fat_g")
      .eq("user_id", user.id)
      .eq("log_date", selectedDate),
    supabase
      .from("step_logs")
      .select("steps")
      .eq("user_id", user.id)
      .eq("log_date", selectedDate)
      .maybeSingle(),
  ]);

  let allRecentWorkouts: OfflineWorkoutLog[] = [];
  if (!workoutsRes.error && workoutsRes.data) {
    allRecentWorkouts = workoutsRes.data.map((w) => ({
      id: w.id,
      user_id: w.user_id,
      log_date: w.log_date,
      exercise_id: w.exercise_id,
      exercise_name: w.exercise_name,
      muscle_group: w.muscle_group,
      equipment: w.equipment || "body weight",
      sets: Number(w.sets || 3),
      reps: Number(w.reps || 10),
      weight_kg: Number(w.weight_kg || 0),
      estimated_kcal: Number(w.estimated_kcal || 18),
      created_at: w.created_at ?? new Date().toISOString(),
      synced: 1,
      deleted: 0,
    }));
  }

  const consumedKcal = Math.round(
    (mealsRes.data ?? []).reduce((s, m) => s + Number(m.kcal || 0), 0)
  );
  const usableProteinG = (mealsRes.data ?? []).reduce(
    (s, m) =>
      s +
      getProteinBioavailability(
        String(m.food_name || ""),
        null,
        Number(m.protein_g || 0),
        Number(m.carbs_g || 0),
        Number(m.fat_g || 0),
        Number(m.kcal || 0)
      ).usableProteinG,
    0
  );
  const consumedProteinG = Math.round(usableProteinG);
  const stepsToday = stepRes.data?.steps ?? 0;
  const effectiveBudget = Math.round(
    calorieGoal + computeStepBurn(weightKg, stepsToday)
  );
  const remainingKcal = effectiveBudget - consumedKcal;
  const remainingProteinG = Math.max(
    0,
    Math.round(proteinTargetG) - consumedProteinG
  );

  const todayWorkouts = allRecentWorkouts.filter(
    (w) => w.log_date === selectedDate
  );
  const priorLogs = allRecentWorkouts.filter(
    (w) => w.log_date < selectedDate
  );
  const recent48hLogs = allRecentWorkouts.filter(
    (w) =>
      w.log_date >= fortyEightHoursAgo &&
      w.log_date <= selectedDate &&
      !/(stretch|mobility|warm-up|warmup)/i.test(w.exercise_name)
  );
  const recent48hMuscles = Array.from(
    new Set(recent48hLogs.map((w) => w.muscle_group))
  );

  return (
    <WorkoutsView
      key={selectedDate}
      userId={user.id}
      selectedDate={selectedDate}
      maxDate={maxDate}
      trainingEnv={trainingEnv}
      goal={profileGoal}
      age={profileAge}
      weightKg={weightKg}
      initialTodayWorkouts={todayWorkouts}
      recent48hMuscles={recent48hMuscles}
      recent48hLogs={recent48hLogs}
      historyPriorLogs={priorLogs}
      nutritionSync={{
        remainingKcal,
        remainingProteinG,
        calorieGoal: effectiveBudget,
        proteinTargetG,
        todaySteps: stepsToday,
      }}
    />
  );
}

export default function WorkoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  return (
    <Suspense fallback={<InstantTabFallback tab="workouts" />}>
      <WorkoutsContent searchParams={searchParams} />
    </Suspense>
  );
}
