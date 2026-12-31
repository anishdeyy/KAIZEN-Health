import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { UserProfileRecord } from "@/lib/nutrition";
import type { OfflineWorkoutLog } from "@/lib/db";
import { InstantTabFallback } from "@/components/InstantTabFallback";
import {
  TodayDashboard,
  type MealLogRecord,
  type StepLogRecord,
} from "@/components/TodayDashboard";

import {
  computeLoggedMealStreak,
  computeStrictQuestStreak,
  computeThreeTrackStreaks,
  isAllFourQuestsCompleted,
  type StreakDayEntry,
  type StrictQuestDayEntry,
} from "@/lib/streaks";

function getTodayDateIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

function shiftISODateServer(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

async function DashboardContent({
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

  let profile: UserProfileRecord | null = null;
  const fullProfile = await supabase
    .from("profiles")
    .select(
      "user_id, full_name, gender, age, height_cm, weight_kg, diet_type, goal, baseline_steps, adaptive_tdee, protein_target_g, training_env, updated_at"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (fullProfile.error) {
    const legacyProfile = await supabase
      .from("profiles")
      .select(
        "user_id, full_name, gender, age, height_cm, weight_kg, diet_type, goal, baseline_steps, adaptive_tdee, protein_target_g, updated_at"
      )
      .eq("user_id", user.id)
      .maybeSingle();
    profile = (legacyProfile.data as UserProfileRecord | null) ?? null;
  } else {
    profile = (fullProfile.data as UserProfileRecord | null) ?? null;
  }

  if (!profile) {
    redirect("/onboarding");
  }

  const maxDate = getTodayDateIST();
  const rawDate = resolvedParams?.date;
  const isValidDate =
    typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDate);
  const selectedDate =
    isValidDate && rawDate <= maxDate ? rawDate : maxDate;

  const thirtyDaysAgo = shiftISODateServer(selectedDate, -29);

  const [mealsRes, workoutsRes, meals30Res, steps30Res, workouts30Res, extraProfileRes] =
    await Promise.all([
      supabase
        .from("meal_logs")
        .select(
          "id, user_id, log_date, meal_slot, food_name, quantity_label, kcal, protein_g, carbs_g, fat_g, trust_badge, created_at"
        )
        .eq("user_id", user.id)
        .eq("log_date", selectedDate)
        .order("created_at", { ascending: true }),
      supabase
        .from("workout_logs")
        .select(
          "id, user_id, log_date, exercise_id, exercise_name, muscle_group, equipment, sets, reps, weight_kg, estimated_kcal, created_at"
        )
        .eq("user_id", user.id)
        .eq("log_date", selectedDate)
        .order("created_at", { ascending: true }),
      supabase
        .from("meal_logs")
        .select("log_date, protein_g")
        .eq("user_id", user.id)
        .gte("log_date", thirtyDaysAgo)
        .lte("log_date", selectedDate),
      supabase
        .from("step_logs")
        .select("log_date, steps, water_ml")
        .eq("user_id", user.id)
        .gte("log_date", thirtyDaysAgo)
        .lte("log_date", selectedDate),
      supabase
        .from("workout_logs")
        .select("log_date, exercise_name, sets")
        .eq("user_id", user.id)
        .gte("log_date", thirtyDaysAgo)
        .lte("log_date", selectedDate),
      supabase
        .from("profiles")
        .select("last_freeze_week, paw_coins, league")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  let initialLastFreezeWeek: string | null = null;
  let initialPawCoins = 0;
  let initialLeague = "Bronze";
  if (!extraProfileRes.error && extraProfileRes.data) {
    initialLastFreezeWeek =
      (extraProfileRes.data.last_freeze_week as string | null) ?? null;
    initialPawCoins = Math.max(
      0,
      Math.round(Number(extraProfileRes.data.paw_coins ?? 0))
    );
    initialLeague =
      (extraProfileRes.data.league as string | null)?.trim() || "Bronze";
  } else {
    const freezeOnly = await supabase
      .from("profiles")
      .select("last_freeze_week")
      .eq("user_id", user.id)
      .maybeSingle();
    initialLastFreezeWeek =
      (freezeOnly.data?.last_freeze_week as string | null) ?? null;
  }

  const streakDayMap = new Map<string, StreakDayEntry>();
  const strictDayMap = new Map<string, StrictQuestDayEntry>();
  for (let i = 0; i < 30; i++) {
    const d = shiftISODateServer(thirtyDaysAgo, i);
    streakDayMap.set(d, {
      date: d,
      mealCount: 0,
      waterMl: 0,
      strengthSets: 0,
    });
    strictDayMap.set(d, {
      date: d,
      mealCount: 0,
      proteinG: 0,
      waterMl: 0,
      steps: 0,
      strengthSets: 0,
    });
  }
  for (const m of meals30Res.data ?? []) {
    const row = streakDayMap.get(m.log_date);
    if (row) row.mealCount += 1;
    const sRow = strictDayMap.get(m.log_date);
    if (sRow) {
      sRow.mealCount += 1;
      sRow.proteinG += Number(m.protein_g || 0);
    }
  }
  if (!steps30Res.error && steps30Res.data) {
    for (const s of steps30Res.data) {
      const row = streakDayMap.get(s.log_date);
      if (row) row.waterMl = Number(s.water_ml ?? 0);
      const sRow = strictDayMap.get(s.log_date);
      if (sRow) {
        sRow.steps = Number(s.steps ?? 0);
        sRow.waterMl = Number(s.water_ml ?? 0);
      }
    }
  }
  if (!workouts30Res.error && workouts30Res.data) {
    for (const w of workouts30Res.data) {
      if (/(stretch|mobility|warm-up|warmup)/i.test(w.exercise_name || "")) {
        continue;
      }
      const row = streakDayMap.get(w.log_date);
      if (row) row.strengthSets += Number(w.sets || 0);
      const sRow = strictDayMap.get(w.log_date);
      if (sRow) sRow.strengthSets += Number(w.sets || 0);
    }
  }
  const initialStreaks = computeThreeTrackStreaks({
    daysAsc: Array.from(streakDayMap.values()),
    todayDate: selectedDate,
    lastFreezeWeek: initialLastFreezeWeek,
  });
  const strictStreak = computeStrictQuestStreak({
    daysAsc: Array.from(strictDayMap.values()),
    todayDate: selectedDate,
    weightKg: Number(profile.weight_kg) || 70,
    proteinTargetG: profile.protein_target_g,
    lastFreezeWeek: initialLastFreezeWeek,
  });
  const mealStreak = computeLoggedMealStreak({
    daysAsc: Array.from(streakDayMap.values()),
    todayDate: selectedDate,
    lastFreezeWeek: initialLastFreezeWeek,
  });

  // 7-day Sunday-Saturday strip for the week containing selectedDate
  const [sy, sm, sd] = selectedDate.split("-").map(Number);
  const selectedDow = new Date(Date.UTC(sy, sm - 1, sd)).getUTCDay();
  const weekSunday = shiftISODateServer(selectedDate, -selectedDow);
  const weekLetters = ["S", "M", "T", "W", "T", "F", "S"] as const;
  const weekStripDays = weekLetters.map((letter, idx) => {
    const d = shiftISODateServer(weekSunday, idx);
    const sRow = strictDayMap.get(d);
    const hasLogged = Boolean(
      sRow && (sRow.mealCount > 0 || sRow.steps > 0 || sRow.strengthSets > 0)
    );
    const all4Done = sRow
      ? isAllFourQuestsCompleted({
          day: sRow,
          weightKg: Number(profile.weight_kg) || 70,
          proteinTargetG: profile.protein_target_g,
        })
      : false;
    return {
      date: d,
      letter,
      hasLogged,
      all4Done,
      isToday: d === maxDate,
      isFuture: d > maxDate,
    };
  });

  let stepLog: StepLogRecord | null = null;
  const stepQueryWithWater = await supabase
    .from("step_logs")
    .select("id, user_id, log_date, steps, weight_kg, water_ml")
    .eq("user_id", user.id)
    .eq("log_date", selectedDate)
    .maybeSingle();

  if (stepQueryWithWater.error) {
    const fallbackQuery = await supabase
      .from("step_logs")
      .select("id, user_id, log_date, steps, weight_kg")
      .eq("user_id", user.id)
      .eq("log_date", selectedDate)
      .maybeSingle();
    stepLog = (fallbackQuery.data as StepLogRecord | null) ?? null;
  } else {
    stepLog = (stepQueryWithWater.data as StepLogRecord | null) ?? null;
  }

  const initialWorkouts: OfflineWorkoutLog[] =
    !workoutsRes.error && workoutsRes.data
      ? workoutsRes.data.map((w) => ({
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
        }))
      : [];

  return (
    <TodayDashboard
      key={selectedDate}
      userId={user.id}
      userEmail={user.email ?? ""}
      todayDate={selectedDate}
      maxDate={maxDate}
      profile={profile}
      initialMeals={(mealsRes.data as MealLogRecord[] | null) ?? []}
      initialStepLog={stepLog}
      initialWorkouts={initialWorkouts}
      initialStreaks={initialStreaks}
      initialLastFreezeWeek={initialLastFreezeWeek}
      initialPriorStrictStreak={strictStreak.priorStreak}
      initialPriorMealStreak={mealStreak.priorStreak}
      initialPawCoins={initialPawCoins}
      initialLeague={initialLeague}
      weekStripDays={weekStripDays}
    />
  );
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  return (
    <Suspense fallback={<InstantTabFallback tab="dashboard" />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
