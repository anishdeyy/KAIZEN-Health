"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Database,
  Footprints,
  Menu,
  ShieldCheck,
  WifiOff,
  X,
} from "lucide-react";
import { ThemeToggle, useThemeMode } from "@/components/ThemeToggle";
import { KaizenLogo } from "@/components/KaizenLogo";

interface LandingPageProps {
  isAuthenticated: boolean;
}

interface SafePhotoProps {
  src: string;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
}

function SafePhoto({
  src,
  alt,
  className = "",
  loading = "lazy",
}: SafePhotoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        aria-hidden="true"
        className={`bg-[var(--bg-card)] ${className}`}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={loading}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

function RevealBlock({
  children,
  delayMs = 0,
  className = "",
}: {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (typeof IntersectionObserver === "undefined") {
      const rafId = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(rafId);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-700 ease-out ${
        visible ? "translate-y-0 opacity-100" : "translate-y-7 opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

const FEATURE_CARDS = [
  {
    id: "scan",
    darkImage: "/images/feature-scan.jpg",
    lightImage: "/images/feature-scan-light.png",
    alt: "Indian dishes arranged for macro scanning",
    tag: "AI Photo Scan",
    title: "Snap Your Thali",
    description:
      "Gemini Vision detects each dish and pairs with a 1-tap Light / Normal / Rich oil & ghee toggle.",
    icon: Camera,
  },
  {
    id: "macros",
    darkImage: "/images/feature-macros.jpg",
    lightImage: "/images/feature-macros-light.png",
    alt: "Dal tadka with rice and roti",
    tag: "Indian Macro DB",
    title: "1,500+ Indian Foods",
    description:
      "INDB & IFCT 2017 lab-measured macros in 1 katori, 1 roti, 1 piece, and gram units—cached offline.",
    icon: Database,
  },
  {
    id: "steps",
    darkImage: "/images/feature-steps.jpg",
    lightImage: "/images/feature-steps-light.png",
    alt: "Outdoor walk tracking daily steps",
    tag: "Steps & Burn",
    title: "Adaptive Step Burn",
    description:
      "Live TDEE updates from your daily steps, 1-tap Time-to-Steps picker, and private AI coach.",
    icon: Footprints,
  },
] as const;

const STATS = [
  {
    value: "1,500+",
    label: "Indian Dishes (INDB + IFCT)",
  },
  {
    value: "5-Layer",
    label: "Anti-Hallucination Guard",
  },
  {
    value: "100%",
    label: "Private Per-User RLS",
  },
  {
    value: "Offline",
    label: "First PWA Sync",
  },
] as const;

const STEPS = [
  {
    number: "01",
    title: "Set Diet & Targets",
    description:
      "Pick Vegetarian, Eggetarian, or Non-Vegetarian and compute your deterministic BMR, TDEE, and daily protein goal.",
  },
  {
    number: "02",
    title: "Snap or Search in Katoris",
    description:
      "Photograph your plate or search 1,500+ Indian home dishes offline in katoris and rotis—verified against Atwater physics.",
  },
  {
    number: "03",
    title: "Track Steps & Ask Your AI Coach",
    description:
      "Add walks in 1 tap, automatically adjust your daily calorie budget, and get diet-matched guidance from your private coach.",
  },
] as const;

export function LandingPage({ isAuthenticated }: LandingPageProps) {
  const theme = useThemeMode();
  const isLight = theme === "light";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryHref = isAuthenticated ? "/dashboard" : "/login";
  const primaryNavLabel = isAuthenticated ? "Open Dashboard" : "Sign In";
  const heroPrimaryLabel = isAuthenticated
    ? "Open Dashboard"
    : "Start Tracking Free";

  const heroImage = isLight
    ? "/images/hero-thali-light.png"
    : "/images/hero-thali.jpg";

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Baseline editorial inset framing */}
      <div className="mx-auto max-w-[1440px] p-2 sm:p-3">
        {/* Minimal Sticky Top Bar */}
        <header className="sticky top-2 z-40 mb-2 sm:top-3 sm:mb-3">
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] px-4 py-3 sm:px-6">
            <Link href="/">
              <KaizenLogo size="sm" />
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-7 text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] md:flex"
            >
              <a
                href="#features"
                className="transition-colors hover:text-[var(--text-primary)]"
              >
                Features
              </a>
              <a
                href="#indian-db"
                className="transition-colors hover:text-[var(--text-primary)]"
              >
                Indian DB
              </a>
              <a
                href="#how-it-works"
                className="transition-colors hover:text-[var(--text-primary)]"
              >
                How It Works
              </a>
            </nav>

            <div className="flex items-center gap-2 sm:gap-3">
              <ThemeToggle />
              <Link
                href={primaryHref}
                className="group dm-btn-primary hidden items-center gap-1.5 rounded-full px-4 py-2 text-xs uppercase tracking-[0.12em] sm:inline-flex"
              >
                <span>{primaryNavLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                aria-expanded={mobileMenuOpen}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-elevated)] text-[var(--text-primary)] md:hidden"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Menu className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="mt-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-4 md:hidden">
              <nav className="flex flex-col gap-3 text-sm font-medium">
                <a
                  href="#features"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2 hover:bg-[var(--bg-elevated)]"
                >
                  Features
                </a>
                <a
                  href="#indian-db"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2 hover:bg-[var(--bg-elevated)]"
                >
                  Indian DB
                </a>
                <a
                  href="#how-it-works"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2 hover:bg-[var(--bg-elevated)]"
                >
                  How It Works
                </a>
                <Link
                  href={primaryHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="dm-btn-primary mt-1 inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs uppercase tracking-[0.12em]"
                >
                  <span>{primaryNavLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </nav>
            </div>
          )}
        </header>

        <main className="space-y-3">
          {/* 1. Full-Viewport Editorial Hero */}
          <section className="relative isolate flex min-h-[calc(100svh-5.5rem)] flex-col justify-between overflow-hidden rounded-[2rem] border border-[var(--border-card)] bg-[var(--bg-card)]">
            {/* Theme-Swapped Hero Background Photo + Scrim */}
            <div className="pointer-events-none absolute inset-0 -z-10">
              <SafePhoto
                key={heroImage}
                src={heroImage}
                alt="Homemade Indian thali with rotis, dal, sabzi, and curd"
                loading="eager"
                className="h-full w-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background: isLight
                    ? "linear-gradient(to right, rgba(244,237,224,0.94) 38%, rgba(244,237,224,0.28) 100%)"
                    : "linear-gradient(to bottom, rgba(11,11,12,0.88) 0%, rgba(11,11,12,0.72) 50%, rgba(11,11,12,0.92) 100%)",
                }}
              />
            </div>

            {/* Hero Editorial Copy with Clip-Mask Slide-Up Reveal */}
            <div className="px-6 pt-10 sm:px-10 sm:pt-14">
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.2em] ${
                  isLight
                    ? "border-[#14213D]/20 bg-[#FAF6EE]/90 text-[#14213D]"
                    : "border-white/15 bg-[#141416]/90 text-white/85"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                <span>Built for Indian Kitchens</span>
              </div>

              <h1
                className={`mt-6 max-w-4xl text-4xl font-semibold uppercase leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl ${
                  isLight ? "text-[#14213D]" : "text-white"
                }`}
              >
                <span className="block overflow-hidden pb-[0.1em]">
                  <span className="block animate-[heroSlideUp_0.85s_cubic-bezier(0.16,1,0.3,1)_both]">
                    Track Indian Home Meals.
                  </span>
                </span>
                <span className="block overflow-hidden pb-[0.1em]">
                  <span className="block animate-[heroSlideUp_0.95s_cubic-bezier(0.16,1,0.3,1)_0.12s_both]">
                    Zero Guesswork.
                  </span>
                </span>
              </h1>

              <p
                className={`mt-4 max-w-2xl text-base leading-relaxed sm:text-lg ${
                  isLight ? "text-[#14213D]/90" : "text-white/85"
                }`}
              >
                Built for real Indian kitchens—katoris, rotis, Veg, Eggetarian,
                and Non-Veg diets. Offline-first calorie, protein, and step
                tracking with a private AI coach.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href={primaryHref}
                  className="group inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-6 py-3.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-fg)] transition-opacity hover:opacity-90"
                >
                  <span>{heroPrimaryLabel}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
                <a
                  href="#how-it-works"
                  className={`inline-flex items-center gap-2 rounded-full border px-6 py-3.5 text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                    isLight
                      ? "border-[#14213D]/30 bg-[#FAF6EE]/85 text-[#14213D] hover:border-[#14213D]"
                      : "border-white/25 bg-[#141416]/80 text-white hover:border-white/50 hover:bg-[#141416]"
                  }`}
                >
                  <span>See How It Works</span>
                </a>
              </div>
            </div>

            {/* Bottom Hero Cards & Live UI Macro Ring Preview */}
            <div className="mt-12 px-6 pb-6 sm:px-10 sm:pb-10">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
                  <div className="dm-card p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--text-muted)]">
                        Verified Nutrition DB
                      </span>
                      <Database className="h-4 w-4 text-[var(--accent)]" />
                    </div>
                    <p className="mt-3 text-xl font-semibold">
                      1,556+ Verified INDB &amp; IFCT Indian Dishes
                    </p>
                    <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                      Cooked dal, roti, sabzi, paneer, and regional home meals
                      in familiar katori and piece servings.
                    </p>
                  </div>

                  <div className="dm-card p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--text-muted)]">
                        Guardrail &amp; Offline
                      </span>
                      <div className="flex items-center gap-1.5 text-[var(--accent)]">
                        <ShieldCheck className="h-4 w-4" />
                        <WifiOff className="h-4 w-4" />
                      </div>
                    </div>
                    <p className="mt-3 text-xl font-semibold">
                      5-Layer AI Hallucination Guard + Offline Sync
                    </p>
                    <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                      Atwater physics checks, density bounds, and automatic
                      IndexedDB sync when network returns.
                    </p>
                  </div>
                </div>

                {/* Live Remaining Calories & Macro Rings Preview Card */}
                <div className="dm-card p-5 lg:col-span-5">
                  <div className="flex items-center gap-4">
                    <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
                      <svg
                        viewBox="0 0 80 80"
                        className="h-20 w-20 -rotate-90"
                        aria-hidden="true"
                      >
                        <circle
                          cx="40"
                          cy="40"
                          r="33"
                          fill="none"
                          stroke="var(--border-card)"
                          strokeWidth="7"
                        />
                        <circle
                          cx="40"
                          cy="40"
                          r="33"
                          fill="none"
                          stroke="var(--accent)"
                          strokeWidth="7"
                          strokeLinecap="round"
                          strokeDasharray="207.3"
                          strokeDashoffset="58"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-sm font-bold leading-none">
                          1,320
                        </span>
                        <span className="mt-0.5 text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                          kcal left
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent)]">
                        Today Preview
                      </p>
                      <p className="mt-1 text-sm font-semibold">
                        Goal 1,920 · Food 760 · Steps +160
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        2 Rotis + 1 Katori Dal Tadka + Curd
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border-card)] pt-3">
                    {[
                      { label: "Protein", val: "78 / 120g", offset: "38" },
                      { label: "Carbs", val: "92 / 195g", offset: "56" },
                      { label: "Fat", val: "24 / 53g", offset: "62" },
                    ].map((macro) => (
                      <div
                        key={macro.label}
                        className="flex items-center gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-2"
                      >
                        <svg
                          viewBox="0 0 36 36"
                          className="h-7 w-7 shrink-0 -rotate-90"
                          aria-hidden="true"
                        >
                          <circle
                            cx="18"
                            cy="18"
                            r="14"
                            fill="none"
                            stroke="var(--border-card)"
                            strokeWidth="4"
                          />
                          <circle
                            cx="18"
                            cy="18"
                            r="14"
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth="4"
                            strokeLinecap="round"
                            strokeDasharray="88"
                            strokeDashoffset={macro.offset}
                          />
                        </svg>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                            {macro.label}
                          </p>
                          <p className="truncate text-[11px] font-semibold">
                            {macro.val}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 2. #features — 3 Theme-Swapped Photo Cards */}
          <section
            id="features"
            className="dm-card px-6 py-14 sm:px-10 sm:py-20"
          >
            <RevealBlock>
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-[var(--text-muted)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    <span>Built for Indian Kitchens</span>
                  </div>
                  <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
                    Every thali, measured accurately
                  </h2>
                </div>
                <p className="max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
                  Designed around homemade Indian food—not Western barcode
                  databases—with instant offline search and verified macro
                  bounds.
                </p>
              </div>
            </RevealBlock>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              {FEATURE_CARDS.map((card, index) => {
                const Icon = card.icon;
                const cardSrc = isLight ? card.lightImage : card.darkImage;
                return (
                  <RevealBlock key={card.id} delayMs={index * 110}>
                    <article className="group relative aspect-[3/4] overflow-hidden rounded-3xl border border-[var(--border-card)] bg-[var(--bg-card)]">
                      <SafePhoto
                        key={cardSrc}
                        src={cardSrc}
                        alt={card.alt}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0"
                        style={{
                          background: isLight
                            ? "linear-gradient(to top, rgba(244,237,224,0.95) 0%, rgba(244,237,224,0.28) 45%, rgba(244,237,224,0.05) 100%)"
                            : "linear-gradient(to top, rgba(11,11,12,0.94) 0%, rgba(11,11,12,0.45) 45%, rgba(11,11,12,0.15) 100%)",
                        }}
                      />

                      <div className="absolute inset-x-4 top-4 flex items-center justify-between">
                        <span
                          className={`rounded-full border px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] ${
                            isLight
                              ? "border-[#14213D]/20 bg-[#FAF6EE]/90 text-[#14213D]"
                              : "border-white/15 bg-[#141416]/90 text-white"
                          }`}
                        >
                          {card.tag}
                        </span>
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-full border ${
                            isLight
                              ? "border-[#14213D]/20 bg-[#FAF6EE]/90 text-[#FF6B5B]"
                              : "border-white/15 bg-[#141416]/90 text-[#C6F432]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                      </div>

                      <div className="dm-card absolute inset-x-4 bottom-4 p-4">
                        <h3 className="text-lg font-semibold tracking-tight">
                          {card.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                          {card.description}
                        </p>
                      </div>
                    </article>
                  </RevealBlock>
                );
              })}
            </div>
          </section>

          {/* 3. #indian-db — Clean 4-Up Stat Strip */}
          <section
            id="indian-db"
            className="dm-card px-6 py-14 sm:px-10 sm:py-20"
          >
            <RevealBlock>
              <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-[var(--text-muted)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                <span>Indian DB &amp; Safety Architecture</span>
              </div>
              <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">
                Grounded numbers. Zero hallucinations.
              </h2>
            </RevealBlock>

            <dl className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {STATS.map((stat, index) => (
                <RevealBlock key={stat.label} delayMs={index * 90}>
                  <div className="border-t border-[var(--border-card)] pt-5">
                    <dt className="sr-only">{stat.label}</dt>
                    <dd>
                      <p className="text-4xl font-semibold tracking-tight text-[var(--accent)] sm:text-5xl">
                        {stat.value}
                      </p>
                      <p className="mt-2.5 text-sm font-medium text-[var(--text-muted)]">
                        {stat.label}
                      </p>
                    </dd>
                  </div>
                </RevealBlock>
              ))}
            </dl>
          </section>

          {/* 4. #how-it-works — 3 Numbered Editorial Steps */}
          <section
            id="how-it-works"
            className="dm-card px-6 py-14 sm:px-10 sm:py-20"
          >
            <RevealBlock>
              <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-[var(--text-muted)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                <span>How It Works</span>
              </div>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
                Three steps from plate to plan
              </h2>
            </RevealBlock>

            <ul className="mt-10 divide-y divide-[var(--border-card)] border-y border-[var(--border-card)]">
              {STEPS.map((item, index) => (
                <li key={item.number}>
                  <RevealBlock delayMs={index * 90}>
                    <Link
                      href={primaryHref}
                      className="group flex flex-col gap-4 py-7 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-8"
                    >
                      <div className="flex items-start gap-5 sm:items-center">
                        <span className="w-10 shrink-0 text-sm font-semibold tracking-wider text-[var(--accent)]">
                          {item.number}
                        </span>
                        <div>
                          <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">
                            {item.title}
                          </h3>
                          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)]">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)] transition-transform duration-200 group-hover:translate-x-1.5 group-hover:border-[var(--accent)] group-hover:text-[var(--accent)]">
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </Link>
                  </RevealBlock>
                </li>
              ))}
            </ul>
          </section>

          {/* 5. Final CTA & Footer */}
          <footer className="dm-card px-6 py-12 sm:px-10 sm:py-16">
            <div className="flex flex-col justify-between gap-6 border-b border-[var(--border-card)] pb-10 sm:flex-row sm:items-end">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-[var(--text-muted)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                  <span>Get Started</span>
                </div>
                <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
                  Track With Your Family — Free Forever
                </h2>
              </div>

              <Link
                href={primaryHref}
                className="group dm-btn-primary inline-flex shrink-0 items-center gap-2 rounded-full px-7 py-4 text-xs uppercase tracking-[0.14em]"
              >
                <span>{heroPrimaryLabel}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
            </div>

            <div className="mt-8 flex flex-col justify-between gap-4 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center">
              <div className="flex items-center gap-2.5">
                <span className="font-semibold uppercase tracking-[0.18em] text-[var(--text-primary)]">
                  KAIZEN
                </span>
                <span>·</span>
                <span>改善 · Continuous Daily Improvement</span>
              </div>

              <nav
                aria-label="Footer navigation"
                className="flex flex-wrap items-center gap-5"
              >
                <a
                  href="#features"
                  className="hover:text-[var(--text-primary)]"
                >
                  Features
                </a>
                <a
                  href="#indian-db"
                  className="hover:text-[var(--text-primary)]"
                >
                  Indian DB
                </a>
                <a
                  href="#how-it-works"
                  className="hover:text-[var(--text-primary)]"
                >
                  How It Works
                </a>
                <Link
                  href={primaryHref}
                  className="hover:text-[var(--text-primary)]"
                >
                  {primaryNavLabel}
                </Link>
              </nav>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
