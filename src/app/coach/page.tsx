import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { computeStepBurn, type DietType } from "@/lib/nutrition";
import { CoachChat, type CoachChatMessage } from "@/components/CoachChat";

function getTodayDateIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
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
      "user_id, diet_type, weight_kg, adaptive_tdee, protein_target_g"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/onboarding");
  }

  let initialBudgetMode = false;
  const budgetRes = await supabase
    .from("profiles")
    .select("budget_mode")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!budgetRes.error && budgetRes.data) {
    initialBudgetMode = Boolean(budgetRes.data.budget_mode);
  }

  const todayDate = getTodayDateIST();

  const [mealsRes, stepRes] = await Promise.all([
    supabase
      .from("meal_logs")
      .select("kcal, protein_g")
      .eq("user_id", user.id)
      .eq("log_date", todayDate),
    supabase
      .from("step_logs")
      .select("steps")
      .eq("user_id", user.id)
      .eq("log_date", todayDate)
      .maybeSingle(),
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
  const consumedProtein = Math.round(
    (mealsRes.data ?? []).reduce((sum, m) => sum + Number(m.protein_g || 0), 0)
  );
  const steps = stepRes.data?.steps ?? 0;
  const weightKg = Number(profile.weight_kg) || 70;
  const effectiveBudget =
    profile.adaptive_tdee + computeStepBurn(weightKg, steps);
  const remainingKcal = effectiveBudget - consumedKcal;
  const remainingProteinG = Math.max(
    0,
    profile.protein_target_g - consumedProtein
  );

  return (
    <CoachChat
      userId={user.id}
      todayDate={todayDate}
      dietType={(profile.diet_type as DietType) ?? "veg"}
      initialBudgetMode={initialBudgetMode}
      todayStatus={{
        consumedKcal,
        effectiveBudget,
        remainingKcal,
        remainingProteinG,
        steps,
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
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] text-sm text-[var(--text-muted)]">
          Loading AI Nutrition Coach...
        </div>
      }
    >
      <CoachContent searchParams={searchParams} />
    </Suspense>
  );
}
