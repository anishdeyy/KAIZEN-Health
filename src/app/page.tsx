import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LandingPage } from "@/components/LandingPage";
import { HomeBootFallback } from "@/components/HomeBootFallback";

async function HomeContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    redirect(profile ? "/dashboard" : "/onboarding");
  }

  return <LandingPage isAuthenticated={false} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeBootFallback />}>
      <HomeContent />
    </Suspense>
  );
}
