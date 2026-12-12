import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  computeStepBurn,
  computeWaterTargetMl,
  type DietType,
  type Goal,
  type TrainingEnv,
} from "@/lib/nutrition";
import { getRecommendedSplit } from "@/lib/workouts";
import { InstantTabFallback } from "@/components/InstantTabFallback";
import { CoachChat, type CoachChatMessage } from "@/components/CoachChat";

function getTodayDateIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

function getCurrentHourIST(): number {
  const h = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(new Date())
  );
  return Number.isFinite(h) ? h % 24 : 12;
}

function shiftISODate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays))
    .toISOString()
    .slice(0, 10);
}

async function CoachContent({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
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

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "user_id, full_name, diet_type, goal, age, training_env, weight_kg, adaptive_tdee, protein_target_g"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/onboarding");
  }

  const todayDate = getTodayDateIST();
  const currentHour = getCurrentHourIST();
  const twoDaysAgo = shiftISODate(todayDate, -2);

  const [mealsRes, stepRes, workoutsRes] = await Promise.all([
    supabase
      .from("meal_logs")
      .select("kcal, protein_g")
      .eq("user_id", user.id)
      .eq("log_date", todayDate),
    supabase
      .from("step_logs")
      .select("steps, water_ml")
      .eq("user_id", user.id)
      .eq("log_date", todayDate)
      .maybeSingle(),
    supabase
      .from("workout_logs")
      .select("log_date, muscle_group, estimated_kcal")
      .eq("user_id", user.id)
      .gte("log_date", twoDaysAgo)
      .lte("log_date", todayDate),
  ]);

  let chatMessages: CoachChatMessage[] = [];
  const chatWithArchive = await supabase
    .from("chat_messages")
    .select("id, role, content, created_at")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: true })
    .limit(40);

  if (chatWithArchive.error) {
    const fallbackChat = await supabase
      .from("chat_messages")
      .select("id, role, content, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(40);
    chatMessages = (fallbackChat.data as CoachChatMessage[] | null) ?? [];
  } else {
    chatMessages = (chatWithArchive.data as CoachChatMessage[] | null) ?? [];
  }

  const consumedKcal = Math.round(
    (mealsRes.data ?? []).reduce((sum, m) => sum + Number(m.kcal || 0), 0)
  );
  const consumedProteinG = Math.round(
    (mealsRes.data ?? []).reduce((sum, m) => sum + Number(m.protein_g || 0), 0)
  );
  const steps = Number(stepRes.data?.steps ?? 0);
  const waterMl = Number(stepRes.data?.water_ml ?? 0);
  const weightKg = Number(profile.weight_kg) || 70;
  const allWorkouts = workoutsRes.data ?? [];
  const todayWorkoutRows = allWorkouts.filter((w) => w.log_date === todayDate);
  const workoutsToday = todayWorkoutRows.length;
  const workoutBurn = todayWorkoutRows.reduce(
    (s, w) => s + Number(w.estimated_kcal || 0),
    0
  );
  const recentMuscles = Array.from(
    new Set(allWorkouts.map((w) => String(w.muscle_group || "")))
  ).filter(Boolean);

  const split = getRecommendedSplit({
    trainingEnv: (profile.training_env as TrainingEnv) ?? "home",
    goal: (profile.goal as Goal) ?? "recomp",
    age: Number(profile.age) || 25,
    recentMuscles48h: recentMuscles,
  });

  const effectiveBudget =
    profile.adaptive_tdee + computeStepBurn(weightKg, steps) + workoutBurn;
  const remainingKcal = effectiveBudget - consumedKcal;
  const remainingProteinG = Math.max(
    0,
    profile.protein_target_g - consumedProteinG
  );
  const waterTargetMl = computeWaterTargetMl(
    weightKg,
    steps,
    workoutsToday > 0
  );

  const firstName = (
    profile.full_name?.trim() ||
    user.email?.split("@")[0] ||
    "there"
  )
    .trim()
    .split(/\s+/)[0];

  return (
    <CoachChat
      userId={user.id}
      firstName={firstName}
      todayDate={todayDate}
      currentHour={currentHour}
      dietType={(profile.diet_type as DietType) ?? "veg"}
      todayStatus={{
        consumedKcal,
        effectiveBudget,
        remainingKcal,
        remainingProteinG,
        proteinTargetG: profile.protein_target_g,
        consumedProteinG,
        steps,
        waterMl,
        waterTargetMl,
        workoutsToday,
        recommendedSplit: split.splitName,
      }}
      initialMessages={chatMessages}
      initialPrompt={
        typeof resolvedParams?.prompt === "string" ? resolvedParams.prompt : ""
      }
    />
  );
}

export default function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  return (
    <Suspense fallback={<InstantTabFallback tab="coach" />}>
      <CoachContent searchParams={searchParams} />
    </Suspense>
  );
}
