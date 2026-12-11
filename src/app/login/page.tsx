"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ThemeToggle, useThemeMode } from "@/components/ThemeToggle";
import { KaizenLogo } from "@/components/KaizenLogo";

type AuthMode = "signin" | "signup";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const theme = useThemeMode();
  const isLight = theme === "light";

  const [mode, setMode] = useState<AuthMode>(() =>
    searchParams.get("mode") === "signup" ? "signup" : "signin"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    const err = searchParams.get("error");
    return err === "auth_callback_failed"
      ? "Email confirmation link expired or is invalid. Please sign in again."
      : null;
  });
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function routeAfterAuth(userId: string) {
    const nextParam = searchParams.get("next");
    const { data: profile } = await supabase
      .from("profiles")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (!profile) {
      router.replace("/onboarding");
      router.refresh();
      return;
    }

    const safeNext =
      nextParam &&
      nextParam.startsWith("/") &&
      !nextParam.startsWith("//") &&
      nextParam !== "/login"
        ? nextParam
        : "/dashboard";

    router.replace(safeNext);
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Please enter both email and password.");
      return;
    }

    if (mode === "signup" && password.length < 6) {
      setErrorMessage("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        if (data.user) {
          await routeAfterAuth(data.user.id);
        }
      } else {
        const origin =
          typeof window !== "undefined" ? window.location.origin : "";
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: origin
            ? { emailRedirectTo: `${origin}/auth/callback?next=/onboarding` }
            : undefined,
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        if (data.session && data.user) {
          await routeAfterAuth(data.user.id);
        } else {
          setInfoMessage(
            "Account created. Check your email inbox to confirm your address, then sign in."
          );
          setMode("signin");
        }
      }
    } catch {
      setErrorMessage("Unable to connect to authentication service.");
    } finally {
      setLoading(false);
    }
  }

  const panelImage = isLight
    ? "/images/hero-thali-light.png"
    : "/images/hero-thali.jpg";

  return (
    <div className="min-h-screen bg-[var(--bg-page)] p-2 text-[var(--text-primary)] sm:p-4">
      <div className="mx-auto flex min-h-[calc(100svh-1rem)] max-w-6xl flex-col justify-between sm:min-h-[calc(100svh-2rem)]">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3 px-2 py-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Home</span>
          </Link>

          <ThemeToggle />
        </header>

        {/* 2-Column Editorial Split */}
        <main className="my-4 grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Panel: Editorial Visual Card */}
          <section className="relative isolate flex min-h-[280px] flex-col justify-between overflow-hidden rounded-[2rem] border border-[var(--border-card)] bg-[var(--bg-card)] p-6 sm:p-8 lg:col-span-6">
            <div className="pointer-events-none absolute inset-0 -z-10">
              {!imgFailed && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={panelImage}
                  src={panelImage}
                  alt="Homemade Indian thali"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover object-center"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background: isLight
                    ? "linear-gradient(to right, rgba(244,237,224,0.95) 45%, rgba(244,237,224,0.45) 100%)"
                    : "linear-gradient(to bottom, rgba(11,11,12,0.86) 0%, rgba(11,11,12,0.72) 55%, rgba(11,11,12,0.94) 100%)",
                }}
              />
            </div>

            <KaizenLogo size="md" />

            <div className="mt-10">
              <h2 className="text-3xl font-semibold uppercase leading-[0.98] tracking-tight sm:text-4xl">
                Track Indian Home Meals. Zero Guesswork.
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
                Private per-user calorie, protein, and step tracking calibrated
                for Indian kitchens.
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {[
                  "1,500+ INDB Dishes",
                  "Katori & Roti Units",
                  "Offline-First PWA",
                ].map((pill) => (
                  <span
                    key={pill}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                      isLight
                        ? "border-[#14213D]/20 bg-[#FAF6EE]/90 text-[#14213D]"
                        : "border-white/15 bg-[#141416]/90 text-white"
                    }`}
                  >
                    {pill}
                  </span>
                ))}
              </div>
            </div>
          </section>

          {/* Right Panel: Sign In / Sign Up Card */}
          <section className="dm-card flex flex-col justify-center p-6 sm:p-10 lg:col-span-6">
            <div className="mx-auto w-full max-w-md">
              <div className="mb-6">
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  {mode === "signin" ? "Welcome back" : "Create your account"}
                </h1>
                <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                  {mode === "signin"
                    ? "Sign in to access your private Indian meal logs and daily targets."
                    : "Set up a private account isolated with database-level security."}
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Authentication mode"
                className="mb-6 grid grid-cols-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "signin"}
                  onClick={() => {
                    setMode("signin");
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  className={`rounded-xl py-2 text-sm font-medium transition-colors ${
                    mode === "signin"
                      ? "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "signup"}
                  onClick={() => {
                    setMode("signup");
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  className={`rounded-xl py-2 text-sm font-medium transition-colors ${
                    mode === "signup"
                      ? "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Sign Up
                </button>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mb-5 rounded-2xl border border-[var(--coral)] bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--coral)]"
                >
                  {errorMessage}
                </div>
              )}

              {infoMessage && (
                <div
                  role="status"
                  className="mb-5 rounded-2xl border border-[var(--accent)] bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--text-primary)]"
                >
                  {infoMessage}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] py-3 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        mode === "signin" ? "current-password" : "new-password"
                      }
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === "signin"
                          ? "Enter your password"
                          : "Minimum 6 characters"
                      }
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] py-3 pl-10 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="dm-btn-primary mt-2 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm"
                >
                  <span>
                    {loading
                      ? mode === "signin"
                        ? "Signing in..."
                        : "Creating account..."
                      : mode === "signin"
                        ? "Sign In"
                        : "Create Account"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-6 flex items-center gap-2.5 border-t border-[var(--border-card)] pt-4 text-xs text-[var(--text-muted)]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <span>
                  Row Level Security isolates your meals, steps, and profile per
                  account.
                </span>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] text-sm text-[var(--text-muted)]">
          Loading...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
