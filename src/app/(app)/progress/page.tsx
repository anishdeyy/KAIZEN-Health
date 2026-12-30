import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { UserProfileRecord } from "@/lib/nutrition";
import type { BanditStateJson } from "@/lib/bandit";
import type { OfflineWorkoutLog } from "@/lib/db";
import { InstantTabFallback } from "@/components/InstantTabFallback";
import { ProgressView, type DailyAggregate } from "@/components/ProgressView";

function getISTParts() {
  const now = new Date();
  const todayDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(now);
  const hourStr = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(now);
  const hourOfDayIST = Number(hourStr) % 24;

  const [y, m, d] = todayDate.split("-").map(Number);
  const tomorrowUTC = new Date(Date.UTC(y, m - 1, d + 1));
  const tomorrowDay = tomorrowUTC.getUTCDay();
  const isWeekendTomorrow = tomorrowDay === 0 || tomorrowDay === 6;

  const thirtyDaysAgoDate = new Date(Date.UTC(y, m - 1, d - 29))
    .toISOString()
    .slice(0, 10);
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  const fetchFrom =
    monthStart < thirtyDaysAgoDate ? monthStart : thirtyDaysAgoDate;

  return {
    todayDate,
    hourOfDayIST,
    isWeekendTomorrow,
    fetchFrom,
  };
}

async function ProgressContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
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

  const { todayDate, hourOfDayIST, isWeekendTomorrow, fetchFrom } =
    getISTParts();

  const [mealsRes, banditRes, workoutsRes, clubProfileRes] = await Promise.all([
    supabase
      .from("meal_logs")
      .select("log_date, kcal, protein_g, carbs_g, fat_g")
      .eq("user_id", user.id)
      .gte("log_date", fetchFrom)
      .lte("log_date", todayDate),
    supabase
      .from("user_bandit_state")
      .select("weights_json")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("workout_logs")
      .select(
        "id, user_id, log_date, exercise_id, exercise_name, muscle_group, equipment, sets, reps, weight_kg, estimated_kcal, created_at"
      )
      .eq("user_id", user.id)
      .gte("log_date", fetchFrom)
      .lte("log_date", todayDate)
      .order("log_date", { ascending: true }),
    supabase
      .from("profiles")
      .select("league, weekly_xp, lifestyle_plan, share_activity")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  let stepRows: Array<{
    id: string;
    log_date: string;
    steps: number;
    weight_kg: number | null;
    water_ml?: number | null;
  }> = [];

  const stepsWithWater = await supabase
    .from("step_logs")
    .select("id, log_date, steps, weight_kg, water_ml")
    .eq("user_id", user.id)
    .gte("log_date", fetchFrom)
    .lte("log_date", todayDate);

  if (stepsWithWater.error) {
    const stepsFallback = await supabase
      .from("step_logs")
      .select("id, log_date, steps, weight_kg")
      .eq("user_id", user.id)
      .gte("log_date", fetchFrom)
      .lte("log_date", todayDate);
    stepRows = stepsFallback.data ?? [];
  } else {
    stepRows = stepsWithWater.data ?? [];
  }

  const map = new Map<string, DailyAggregate>();
  const [sy, sm, sd] = fetchFrom.split("-").map(Number);
  let cursor = new Date(Date.UTC(sy, sm - 1, sd));
  while (true) {
    const ds = cursor.toISOString().slice(0, 10);
    if (ds > todayDate) break;
    map.set(ds, {
      date: ds,
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      steps: 0,
      waterMl: 0,
      weightKg: null,
      workoutSets: 0,
      workoutVolumeKg: 0,
      workoutBurnKcal: 0,
    });
    cursor = new Date(cursor.getTime() + 86_400_000);
  }

  for (const m of mealsRes.data ?? []) {
    const row = map.get(m.log_date);
    if (!row) continue;
    row.kcal += Number(m.kcal || 0);
    row.protein += Number(m.protein_g || 0);
    row.carbs += Number(m.carbs_g || 0);
    row.fat += Number(m.fat_g || 0);
  }

  let todayStepLogId: string | null = null;
  for (const s of stepRows) {
    if (s.log_date === todayDate) {
      todayStepLogId = s.id;
    }
    const row = map.get(s.log_date);
    if (!row) continue;
    row.steps = s.steps ?? 0;
    row.waterMl = Number(s.water_ml ?? 0);
    row.weightKg =
      s.weight_kg !== null && s.weight_kg !== undefined
        ? Number(s.weight_kg)
        : null;
  }

  const workoutLogs: OfflineWorkoutLog[] =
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

  for (const w of workoutLogs) {
    const row = map.get(w.log_date);
    if (!row) continue;
    const isStretch = /(stretch|mobility|warm-up|warmup)/i.test(
      w.exercise_name || ""
    );
    const wt = Number(w.weight_kg || 0);
    row.workoutSets += Number(w.sets || 0);
    if (!isStretch && wt > 0) {
      row.workoutVolumeKg += Number(w.sets || 0) * Number(w.reps || 0) * wt;
    }
    row.workoutBurnKcal += Number(w.estimated_kcal || 0);
  }

  const dailyData = Array.from(map.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const clubData = !clubProfileRes.error ? clubProfileRes.data : null;

  return (
    <ProgressView
      userId={user.id}
      todayDate={todayDate}
      hourOfDayIST={hourOfDayIST}
      isWeekendTomorrow={isWeekendTomorrow}
      profile={profile}
      dailyData={dailyData}
      workoutLogs={workoutLogs}
      todayStepLogId={todayStepLogId}
      initialBanditState={
        (banditRes.data?.weights_json as BanditStateJson | null) ?? {}
      }
      initialMainHub={resolvedParams?.tab === "club" ? "club" : "progress"}
      initialLeague={(clubData?.league as string | undefined) ?? "Bronze"}
      initialWeeklyXp={Number(clubData?.weekly_xp ?? 0)}
      initialLifestylePlan={
        (clubData?.lifestyle_plan as string | undefined) ?? "general"
      }
      initialShareActivity={clubData?.share_activity !== false}
    />
  );
}

export default function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense fallback={<InstantTabFallback tab="progress" />}>
      <ProgressContent searchParams={searchParams} />
    </Suspense>
  );
}
