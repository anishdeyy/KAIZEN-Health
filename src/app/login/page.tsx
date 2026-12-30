"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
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
import { isCapacitorNative } from "@/lib/nativeGps";
import { ThemeToggle, useThemeMode } from "@/components/ThemeToggle";
import { KaizenLogo } from "@/components/KaizenLogo";

type AuthMode = "signin" | "signup" | "reset" | "update_password";

const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";

function GoogleGIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const theme = useThemeMode();
  const isLight = theme === "light";
  const turnstileRef = useRef<TurnstileInstance | undefined>(undefined);

  const [mode, setMode] = useState<AuthMode>(() => {
    const m = searchParams.get("mode");
    if (m === "signup") return "signup";
    if (m === "reset") return "reset";
    if (m === "update_password") return "update_password";
    return "signin";
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    const err = searchParams.get("error");
    return err === "auth_callback_failed"
      ? "Authentication link expired, cancelled, or invalid. Please sign in again."
      : null;
  });
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const turnstileRequired = Boolean(TURNSTILE_SITE_KEY) && mode !== "update_password";

  function resetTurnstile() {
    setCaptchaToken(null);
    try {
      turnstileRef.current?.reset();
    } catch {
      // ignore if widget is not mounted
    }
  }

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

  async function handleGoogleSignIn() {
    setErrorMessage(null);
    setInfoMessage(null);
    setOauthLoading(true);
    try {
      const native = await isCapacitorNative();

      if (native) {
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: "com.kaizen.health://auth/callback",
            skipBrowserRedirect: true,
            queryParams: {
              prompt: "select_account",
            },
          },
        });
        if (error) {
          setErrorMessage(error.message);
          setOauthLoading(false);
          return;
        }
        if (data?.url) {
          const { Browser } = await import("@capacitor/browser");
          const finishHandle = await Browser.addListener(
            "browserFinished",
            () => {
              setOauthLoading(false);
              void finishHandle.remove().catch(() => undefined);
            }
          );
          await Browser.open({ url: data.url });
          return;
        }
        setErrorMessage("Unable to open Google sign-in.");
        setOauthLoading(false);
        return;
      }

      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback`,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (error) {
        setErrorMessage(error.message);
        setOauthLoading(false);
      }
    } catch {
      setErrorMessage("Unable to connect to Google authentication.");
      setOauthLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (turnstileRequired && !captchaToken) {
      setErrorMessage("Please complete the security check first.");
      return;
    }

    const trimmedEmail = email.trim();

    if (mode === "update_password") {
      if (password.length < 6) {
        setErrorMessage("New password must be at least 6 characters.");
        return;
      }
      setLoading(true);
      try {
        const { data, error } = await supabase.auth.updateUser({ password });
        if (error) {
          setErrorMessage(error.message);
          return;
        }
        if (data.user) {
          await routeAfterAuth(data.user.id);
        } else {
          setInfoMessage("Password updated. Please sign in.");
          setMode("signin");
        }
      } catch {
        setErrorMessage("Unable to update password right now.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!trimmedEmail) {
      setErrorMessage("Please enter your email address.");
      return;
    }

    if (mode === "reset") {
      setLoading(true);
      try {
        const origin =
          typeof window !== "undefined" ? window.location.origin : "";
        const { error } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          {
            ...(origin
              ? {
                  redirectTo: `${origin}/auth/callback?next=/login?mode=update_password`,
                }
              : {}),
            ...(captchaToken ? { captchaToken } : {}),
          }
        );

        if (error) {
          setErrorMessage(error.message);
          resetTurnstile();
          return;
        }

        setInfoMessage(
          "Password reset link sent. Check your email inbox to choose a new password."
        );
        resetTurnstile();
      } catch {
        setErrorMessage("Unable to connect to authentication service.");
        resetTurnstile();
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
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
          options: captchaToken ? { captchaToken } : undefined,
        });

        if (error) {
          setErrorMessage(error.message);
          resetTurnstile();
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
          options: {
            ...(origin
              ? { emailRedirectTo: `${origin}/auth/callback?next=/onboarding` }
              : {}),
            ...(captchaToken ? { captchaToken } : {}),
          },
        });

        if (error) {
          setErrorMessage(error.message);
          resetTurnstile();
          return;
        }

        if (data.session && data.user) {
          await routeAfterAuth(data.user.id);
        } else {
          setInfoMessage(
            "Account created. Check your email inbox to confirm your address, then sign in."
          );
          setMode("signin");
          resetTurnstile();
        }
      }
    } catch {
      setErrorMessage("Unable to connect to authentication service.");
      resetTurnstile();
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
                  {mode === "signin"
                    ? "Welcome back"
                    : mode === "signup"
                      ? "Create your account"
                      : mode === "reset"
                        ? "Reset your password"
                        : "Set a new password"}
                </h1>
                <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                  {mode === "signin"
                    ? "Sign in to access your private Indian meal logs and daily targets."
                    : mode === "signup"
                      ? "Set up a private account isolated with database-level security."
                      : mode === "reset"
                        ? "Enter your account email and we will send a password reset link."
                        : "Enter a strong new password (minimum 6 characters)."}
                </p>
              </div>

              {(mode === "signin" || mode === "signup") && (
                <>
                  <div
                    role="tablist"
                    aria-label="Authentication mode"
                    className="mb-5 grid grid-cols-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "signin"}
                      onClick={() => {
                        setMode("signin");
                        setErrorMessage(null);
                        setInfoMessage(null);
                        resetTurnstile();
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
                        resetTurnstile();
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

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading || oauthLoading}
                    className={`flex w-full items-center justify-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                      isLight
                        ? "border-[#14213D]/20 bg-white text-[#14213D] shadow-sm hover:bg-[#FAF6EE]"
                        : "border-white/20 bg-white text-[#0B0B0C] hover:bg-white/90"
                    }`}
                  >
                    <GoogleGIcon />
                    <span>
                      {oauthLoading
                        ? "Redirecting to Google..."
                        : "Continue with Google"}
                    </span>
                  </button>

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-[var(--border-card)]" />
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      or continue with email
                    </span>
                    <div className="h-px flex-1 bg-[var(--border-card)]" />
                  </div>
                </>
              )}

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
                {mode !== "update_password" && (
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
                )}

                {mode !== "reset" && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="password"
                        className="block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
                      >
                        {mode === "update_password"
                          ? "New Password"
                          : "Password"}
                      </label>
                      {mode === "signin" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode("reset");
                            setErrorMessage(null);
                            setInfoMessage(null);
                            resetTurnstile();
                          }}
                          className="text-xs font-medium text-[var(--accent)] hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={
                          mode === "signin"
                            ? "current-password"
                            : "new-password"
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
                )}

                {turnstileRequired && (
                  <div className="pt-1">
                    <Turnstile
                      key={isLight ? "turnstile-light" : "turnstile-dark"}
                      ref={turnstileRef}
                      siteKey={TURNSTILE_SITE_KEY}
                      options={{
                        theme: isLight ? "light" : "dark",
                        size: "flexible",
                      }}
                      onWidgetLoad={() => setCaptchaToken(null)}
                      onSuccess={(token) => setCaptchaToken(token)}
                      onExpire={() => setCaptchaToken(null)}
                      onError={() => setCaptchaToken(null)}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    loading ||
                    oauthLoading ||
                    (turnstileRequired && !captchaToken)
                  }
                  className="dm-btn-primary mt-2 flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>
                    {loading
                      ? mode === "signin"
                        ? "Signing in..."
                        : mode === "signup"
                          ? "Creating account..."
                          : mode === "reset"
                            ? "Sending reset link..."
                            : "Updating password..."
                      : mode === "signin"
                        ? "Sign In"
                        : mode === "signup"
                          ? "Create Account"
                          : mode === "reset"
                            ? "Send Reset Link"
                            : "Update Password"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                {(mode === "reset" || mode === "update_password") && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setErrorMessage(null);
                      setInfoMessage(null);
                      resetTurnstile();
                    }}
                    className="w-full py-2 text-center text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Back to Sign In
                  </button>
                )}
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
