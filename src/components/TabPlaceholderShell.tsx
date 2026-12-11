import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BottomNav } from "@/components/BottomNav";

interface TabPlaceholderShellProps {
  title: string;
  eyebrow: string;
  description: string;
}

export async function TabPlaceholderShell({
  title,
  eyebrow,
  description,
}: TabPlaceholderShellProps) {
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
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/onboarding");
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] pb-28 text-[var(--text-primary)]">
      <div className="mx-auto max-w-2xl px-4 pt-6 sm:px-6">
        <header className="flex items-center justify-between">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Today</span>
          </Link>
          <ThemeToggle />
        </header>

        <main className="mt-6">
          <section className="dm-card p-6 sm:p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span>{eyebrow}</span>
            </span>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
              {description}
            </p>
            <Link
              href="/dashboard"
              className="dm-btn-primary mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs uppercase tracking-wider"
            >
              Return to Today Dashboard
            </Link>
          </section>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}

export function TabFallback({ label }: { label: string }) {
  return (
    <Suspense>
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] text-sm text-[var(--text-muted)]">
        Loading {label}...
      </div>
    </Suspense>
  );
}
