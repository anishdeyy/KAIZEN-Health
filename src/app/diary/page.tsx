import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { DietType } from "@/lib/nutrition";
import type { OfflineMealLog } from "@/lib/db";
import { DiaryView } from "@/components/DiaryView";

function getISTDateOffset(daysOffset: number): string {
  const date = new Date(Date.now() + daysOffset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(date);
}

async function DiaryContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("user_id, diet_type")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/onboarding");
  }

  const todayDate = getISTDateOffset(0);
  const yesterdayDate = getISTDateOffset(-1);

  const [{ data: todayRows }, { data: yesterdayRows }] = await Promise.all([
    supabase
      .from("meal_logs")
      .select(
        "id, user_id, log_date, meal_slot, food_name, quantity_label, kcal, protein_g, carbs_g, fat_g, trust_badge, created_at"
      )
      .eq("user_id", user.id)
      .eq("log_date", todayDate)
      .order("created_at", { ascending: true }),
    supabase
      .from("meal_logs")
      .select(
        "id, user_id, log_date, meal_slot, food_name, quantity_label, kcal, protein_g, carbs_g, fat_g, trust_badge, created_at"
      )
      .eq("user_id", user.id)
      .eq("log_date", yesterdayDate)
      .order("created_at", { ascending: true }),
  ]);

  const mapRows = (rows: typeof todayRows): OfflineMealLog[] =>
    (rows ?? []).map((r) => ({
      id: r.id,
      user_id: r.user_id,
      log_date: r.log_date,
      meal_slot: r.meal_slot,
      food_name: r.food_name,
      quantity_label: r.quantity_label,
      kcal: Number(r.kcal),
      protein_g: Number(r.protein_g),
      carbs_g: Number(r.carbs_g),
      fat_g: Number(r.fat_g),
      trust_badge: r.trust_badge,
      created_at: r.created_at ?? new Date().toISOString(),
      synced: 1,
      deleted: 0,
    }));

  return (
    <DiaryView
      userId={user.id}
      todayDate={todayDate}
      yesterdayDate={yesterdayDate}
      userDietType={(profile.diet_type as DietType) ?? "veg"}
      initialTodayMeals={mapRows(todayRows)}
      initialYesterdayMeals={mapRows(yesterdayRows)}
    />
  );
}

export default function DiaryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] text-sm text-[var(--text-muted)]">
          Loading Food Diary...
        </div>
      }
    >
      <DiaryContent />
    </Suspense>
  );
}
