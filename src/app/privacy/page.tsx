import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Database, Lock, Mail, MapPin, ShieldCheck } from "lucide-react";
import { KaizenLogo } from "@/components/KaizenLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Privacy Policy — KAIZEN",
  description:
    "How KAIZEN collects, stores, and protects your account, nutrition, hydration, workout, and optional GPS activity data.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-page)] px-4 py-6 text-[var(--text-primary)] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Header Bar */}
        <header className="dm-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <Link href="/" className="shrink-0">
            <KaizenLogo size="sm" />
          </Link>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to KAIZEN</span>
            </Link>
          </div>
        </header>

        {/* Main Policy Card */}
        <main className="dm-card space-y-7 p-6 sm:p-9">
          <div className="border-b border-[var(--border-card)] pb-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Privacy Policy</span>
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              Your Health Data Stays Yours
            </h1>
            <p className="mt-2 text-xs text-[var(--text-muted)] sm:text-sm">
              Last updated: December 31, 2026 · Package:{" "}
              <span className="font-mono">com.kaizen.health</span>
            </p>
          </div>

          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-base font-bold sm:text-lg">
              <Database className="h-4 w-4 text-[var(--accent)]" />
              <span>1. Information We Collect</span>
            </h2>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-muted)]">
              <li>
                <strong className="text-[var(--text-primary)]">
                  Account Information:
                </strong>{" "}
                Your email address and display name provided when signing in via
                Google OAuth or Email authentication, plus the fitness profile
                preferences you enter during onboarding (age range, height,
                weight, diet type, and calorie/protein goals).
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Nutrition, Hydration &amp; Workout Logs:
                </strong>{" "}
                Meals, calories, macros, water intake, step counts, weight
                check-ins, and strength sets/reps you choose to log.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Optional GPS Route Data (Foreground Tracking Only):
                </strong>{" "}
                Location coordinates are collected strictly while you actively
                start and run a Walk, Run, or Cycle session in{" "}
                <em>Workouts → Outdoor Track</em> (including optional background
                tracking during that active session with a visible system
                notification). KAIZEN never tracks your location when a session
                is paused, stopped, or closed.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Optional Meal, Menu &amp; Step Photos:
                </strong>{" "}
                Photos uploaded to the AI scanner or Coach are transmitted over
                encrypted HTTPS solely to calculate nutrition estimates or step
                counts and return them to you. Photos are never sold or shared
                for advertising.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-base font-bold sm:text-lg">
              <Lock className="h-4 w-4 text-[var(--accent)]" />
              <span>2. How Your Data Is Stored &amp; Protected</span>
            </h2>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-muted)]">
              <li>
                <strong className="text-[var(--text-primary)]">
                  Per-User Cloud Isolation:
                </strong>{" "}
                Your synced logs are stored on Supabase PostgreSQL protected by
                strict Row-Level Security (
                <code className="rounded bg-[var(--bg-page)] px-1.5 py-0.5 text-xs">
                  auth.uid() = user_id
                </code>
                ), ensuring only your authenticated account can read or modify
                your private logs.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Offline-First Local Cache:
                </strong>{" "}
                For fast offline logging, recent meals, workouts, and steps are
                cached locally inside your device&apos;s IndexedDB and cleared
                automatically whenever you tap <strong>Sign Out</strong>.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">
                  Zero Third-Party Data Sales &amp; Zero Ads:
                </strong>{" "}
                KAIZEN never sells, rents, or shares your personal or health
                information with data brokers, advertisers, or analytics ad
                networks.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-base font-bold sm:text-lg">
              <MapPin className="h-4 w-4 text-[var(--accent)]" />
              <span>3. Device Permissions (Android App &amp; Web)</span>
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              Android and browser permissions are requested only at the moment
              you use an optional feature: <strong>Location</strong> (Outdoor GPS
              Walk/Run/Cycle routes), <strong>Camera / Photos</strong> (AI Meal,
              Menu &amp; Step Scanner), <strong>Microphone</strong> (Hindi,
              Hinglish &amp; English Voice Add), and{" "}
              <strong>Notifications</strong> (active GPS tracking indicator and
              optional hydration reminders). You can revoke any permission at
              any time in Android App Settings.
            </p>
          </section>

          <section className="space-y-2.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-5">
            <h2 className="flex items-center gap-2 text-base font-bold sm:text-lg">
              <Mail className="h-4 w-4 text-[var(--accent)]" />
              <span>4. Account &amp; Data Deletion</span>
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              You may request permanent deletion of your KAIZEN account and all
              associated cloud logs (profile, meal logs, workouts, steps, and
              Coach messages) at any time by emailing{" "}
              <a
                href="mailto:anishdey1104@gmail.com?subject=KAIZEN%20Account%20%26%20Data%20Deletion%20Request"
                className="font-semibold text-[var(--accent)] underline underline-offset-4"
              >
                anishdey1104@gmail.com
              </a>{" "}
              from your registered email address. All personal cloud records are
              permanently deleted within 7 days of verification.
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
