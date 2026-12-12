import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import type { UserProfileRecord } from "@/lib/nutrition";

async function OnboardingContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  let profile: UserProfileRecord | null = null;
  const fullSelect = await supabase
    .from("profiles")
    .select(
      "user_id, full_name, gender, age, height_cm, weight_kg, diet_type, goal, baseline_steps, adaptive_tdee, protein_target_g, training_env, updated_at"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (fullSelect.error) {
    const legacySelect = await supabase
      .from("profiles")
      .select(
        "user_id, full_name, gender, age, height_cm, weight_kg, diet_type, goal, baseline_steps, adaptive_tdee, protein_target_g, updated_at"
      )
      .eq("user_id", user.id)
      .maybeSingle();
    profile = (legacySelect.data as UserProfileRecord | null) ?? null;
  } else {
    profile = (fullSelect.data as UserProfileRecord | null) ?? null;
  }

  const metaFullName =
    typeof user.user_metadata?.full_name === "string" &&
    user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : typeof user.user_metadata?.name === "string" &&
          user.user_metadata.name.trim()
        ? user.user_metadata.name.trim()
        : "";

  return (
    <OnboardingWizard
      userId={user.id}
      userEmail={user.email ?? ""}
      initialProfile={profile}
      defaultFullName={metaFullName}
    />
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] text-sm text-[var(--text-muted)]">
          Loading profile setup...
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
