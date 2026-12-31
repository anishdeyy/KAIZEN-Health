"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Check,
  Download,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Menu,
  MessageSquare,
  Mic,
  Share2,
  Smartphone,
  Timer,
  X,
} from "lucide-react";
import { isCapacitorNative } from "@/lib/nativeGps";
import { ThemeToggle, useThemeMode } from "@/components/ThemeToggle";
import { KaizenLogo } from "@/components/KaizenLogo";
import { PawCoinIcon } from "@/components/PawCoinIcon";
import { LandingInteractiveDemo } from "@/components/LandingInteractiveDemo";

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
        visible ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

const LIFESTYLE_PHOTO_CARDS = [
  {
    id: "snap-plate",
    darkImage: "/images/lifestyle-thali-scan.webp",
    lightImage: "/images/lifestyle-thali-scan.webp",
    alt: "Camera scanning an Indian thali with rotis, dal, and sabzi",
    pill: "AI PHOTO & VOICE",
    title: "Snap Your Plate",
    description:
      "Snap your thali, speak in Hindi or English, or search 30,000+ Indian & global foods in katoris and rotis.",
    icon: Camera,
  },
  {
    id: "strength-workouts",
    darkImage: "/images/lifestyle-workout.webp",
    lightImage: "/images/lifestyle-workout.webp",
    alt: "Strength training with weights and exercise tracking",
    pill: "873 EXERCISES",
    title: "Home & Gym Strength",
    description:
      "Follow smart Push/Pull/Legs splits, track live walks & steps, and use the built-in rest timer & muscle recovery tracker.",
    icon: Dumbbell,
  },
  {
    id: "hydration-streaks",
    darkImage: "/images/lifestyle-hydration.webp",
    lightImage: "/images/lifestyle-hydration.webp",
    alt: "Daily 4L hydration bottle and habit streak",
    pill: "DAILY HABITS",
    title: "4L Daily Hydration & Streaks",
    description:
      "Hit 4L water with 2-hour reminders, complete 4 daily quests, and build your 🔥 streak & 🐾 Paw Coins.",
    icon: Droplets,
  },
] as const;

const STATS = [
  {
    value: "30,000+",
    label: "Indian, Regional & Global Foods",
  },
  {
    value: "873",
    label: "Guided Home & Gym Exercises",
  },
  {
    value: "3 sec",
    label: "Photo, Voice & Menu Scanning",
  },
  {
    value: "₹0",
    label: "Forever Free, Zero Ads",
  },
] as const;

const COMPARISON_ROWS = [
  {
    feature: "Indian home meals in katoris & rotis",
    kaizen: "Included",
    kaizenCheck: true,
    paid: "Limited",
  },
  {
    feature: "AI Photo Scan, Voice & Menu Scanner",
    kaizen: "Free Forever",
    kaizenCheck: true,
    paid: "₹6,000+/yr Paywall",
  },
  {
    feature: "Ads & Popups",
    kaizen: "Zero Ads",
    kaizenCheck: false,
    paid: "Constant Banners",
  },
  {
    feature: "Private & Offline-First PWA",
    kaizen: "Works Anywhere",
    kaizenCheck: true,
    paid: "Online Only",
  },
] as const;

const JOURNEY_STEPS = [
  {
    number: "01",
    title: "Build your plan in 60 seconds",
    description:
      "Pick Veg, Eggetarian, or Non-Veg, choose Home or Gym workouts, and get a daily calorie, protein, and hydration target built around you.",
  },
  {
    number: "02",
    title: "Snap, speak, or tap to add meals",
    description:
      "Photograph your thali, speak naturally in Hindi or English, or scan packaged snacks—even when you have zero mobile signal.",
  },
  {
    number: "03",
    title: "Finish 4 quests & keep your streak alive",
    description:
      "Check off your meal, 4L water, daily movement, and protein quests to earn Paw Coins, ask your private coach, and share Story cards.",
  },
] as const;

export function LandingPage({ isAuthenticated }: LandingPageProps) {
  const theme = useThemeMode();
  const isLight = theme === "light";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);

  useEffect(() => {
    let active = true;
    void isCapacitorNative().then((native) => {
      if (active && native) setIsNativeApp(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const primaryHref = isAuthenticated ? "/dashboard" : "/login";
  const primaryNavLabel = isAuthenticated ? "Open Dashboard" : "Sign In";
  const heroPrimaryLabel = isAuthenticated
    ? "Open Dashboard"
    : "Start Free Today";

  const heroImage = isLight
    ? "/images/hero-thali-light.png"
    : "/images/hero-thali.jpg";

  const scanPhoto = isLight
    ? "/images/feature-scan-light.png"
    : "/images/feature-scan.jpg";

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-[1440px] p-2 sm:p-3">
        {/* Sticky Top Navigation */}
        <header className="sticky top-2 z-40 mb-2 sm:top-3 sm:mb-3">
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/95 px-4 py-3 backdrop-blur-md sm:px-6">
            <Link href="/" className="shrink-0">
              <KaizenLogo size="sm" />
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-7 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)] md:flex"
            >
              <a
                href="#try-live"
                className="transition-colors hover:text-[var(--text-primary)]"
              >
                Try Live
              </a>
              <a
                href="#features"
                className="transition-colors hover:text-[var(--text-primary)]"
              >
                Lifestyle
              </a>
              <a
                href="#compare"
                className="transition-colors hover:text-[var(--text-primary)]"
              >
                Why KAIZEN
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
                className="group dm-btn-primary hidden items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] sm:inline-flex"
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

          {mobileMenuOpen && (
            <div className="mt-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-4 md:hidden">
              <nav className="flex flex-col gap-2.5 text-sm font-medium">
                <a
                  href="#try-live"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2 hover:bg-[var(--bg-elevated)]"
                >
                  Try Live Demo
                </a>
                <a
                  href="#features"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2 hover:bg-[var(--bg-elevated)]"
                >
                  Daily Lifestyle
                </a>
                <a
                  href="#compare"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2 hover:bg-[var(--bg-elevated)]"
                >
                  Why KAIZEN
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
                  className="dm-btn-primary mt-1 inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em]"
                >
                  <span>{primaryNavLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </nav>
            </div>
          )}
        </header>

        <main className="space-y-3">
          {/* 1. HERO + INTERACTIVE LIVE DEMO */}
          <section className="relative isolate flex min-h-[calc(100svh-5.5rem)] flex-col justify-between overflow-hidden rounded-[2rem] border border-[var(--border-card)] bg-[var(--bg-card)]">
            <div className="pointer-events-none absolute inset-0 -z-10">
              <SafePhoto
                key={heroImage}
                src={heroImage}
                alt="Fresh homemade Indian thali with rotis, dal, sabzi, and curd"
                loading="eager"
                className="h-full w-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background: isLight
                    ? "linear-gradient(105deg, rgba(244,237,224,0.96) 42%, rgba(244,237,224,0.58) 100%)"
                    : "linear-gradient(to bottom, rgba(11,11,12,0.88) 0%, rgba(11,11,12,0.74) 50%, rgba(11,11,12,0.94) 100%)",
                }}
              />
            </div>

            <div className="grid grid-cols-1 gap-8 px-6 pb-8 pt-10 sm:px-10 sm:pb-10 sm:pt-14 lg:grid-cols-12 lg:items-center">
              {/* Left 6 cols: Headline & CTA */}
              <div className="lg:col-span-6">
                <div
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] ${
                    isLight
                      ? "border-[#14213D]/20 bg-[#FAF6EE]/92 text-[#14213D]"
                      : "border-white/15 bg-[#141416]/90 text-white/90"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                  <span>100% FREE FOREVER · ZERO ADS · WORKS OFFLINE</span>
                </div>

                <h1
                  className={`mt-6 text-4xl font-bold leading-[1.02] tracking-tight sm:text-5xl lg:text-6xl ${
                    isLight ? "text-[#14213D]" : "text-white"
                  }`}
                >
                  <span className="block overflow-hidden pb-[0.08em]">
                    <span className="block animate-[heroSlideUp_0.8s_cubic-bezier(0.16,1,0.3,1)_both]">
                      Eat what you love.
                    </span>
                  </span>
                  <span className="block overflow-hidden pb-[0.08em]">
                    <span className="block text-[var(--accent)] animate-[heroSlideUp_0.9s_cubic-bezier(0.16,1,0.3,1)_0.1s_both]">
                      Hit your goals effortlessly.
                    </span>
                  </span>
                </h1>

                <p
                  className={`mt-5 max-w-xl text-base leading-relaxed sm:text-lg ${
                    isLight ? "text-[#14213D]/90" : "text-white/85"
                  }`}
                >
                  Snap a photo of your plate, speak in Hindi or English, or scan
                  a restaurant menu. Track Indian &amp; global meals, 4L
                  hydration, workouts, and daily streaks—100% free with zero ads.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href={primaryHref}
                    className="group inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-7 py-3.5 text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-fg)] transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <span>{heroPrimaryLabel}</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </Link>
                  {!isNativeApp && (
                    <a
                      href="https://github.com/anishdeyy/KAIZEN-Health/releases/latest/download/KAIZEN-Android.apk"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-2 rounded-full border px-5 py-3.5 text-xs font-bold uppercase tracking-[0.14em] transition-colors ${
                        isLight
                          ? "border-[#14213D]/30 bg-[#FAF6EE]/88 text-[#14213D] hover:border-[#14213D]"
                          : "border-white/25 bg-[#141416]/85 text-white hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      }`}
                    >
                      <Download className="h-4 w-4 text-[var(--accent)]" />
                      <span>Download Android App</span>
                    </a>
                  )}
                  <a
                    href="#features"
                    className={`inline-flex items-center gap-2 rounded-full border px-6 py-3.5 text-xs font-bold uppercase tracking-[0.14em] transition-colors ${
                      isLight
                        ? "border-[#14213D]/30 bg-[#FAF6EE]/85 text-[#14213D] hover:border-[#14213D]"
                        : "border-white/25 bg-[#141416]/80 text-white hover:border-white/55"
                    }`}
                  >
                    <span>See What&apos;s Inside</span>
                  </a>
                </div>
              </div>

              {/* Right 6 cols: Interactive No-Login Live Meal Demo */}
              <div id="try-live" className="lg:col-span-6">
                <LandingInteractiveDemo />
              </div>
            </div>

            {/* 4-Up Real Numbers Strip */}
            <div className="border-t border-[var(--border-card)] bg-[var(--bg-card)]/90 px-6 py-6 backdrop-blur-md sm:px-10">
              <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
                {STATS.map((stat) => (
                  <div key={stat.label}>
                    <dt className="sr-only">{stat.label}</dt>
                    <dd>
                      <p className="text-3xl font-extrabold tracking-tight text-[var(--accent)] sm:text-4xl">
                        {stat.value}
                      </p>
                      <p className="mt-1 text-xs font-medium text-[var(--text-muted)] sm:text-sm">
                        {stat.label}
                      </p>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* 2. 6-CARD VISUAL LIFESTYLE GRID */}
          <section
            id="features"
            className="dm-card px-6 py-14 sm:px-10 sm:py-20"
          >
            <RevealBlock>
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                    <span>Built For Everyday Life</span>
                  </div>
                  <h2 className="mt-2.5 text-3xl font-bold tracking-tight sm:text-5xl">
                    Built for real daily life, not spreadsheets
                  </h2>
                </div>
                <p className="max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
                  From hot rotis and evening walks to strength sets and 4L
                  hydration—everything works together cleanly in seconds.
                </p>
              </div>
            </RevealBlock>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {LIFESTYLE_PHOTO_CARDS.map((card, index) => {
                const Icon = card.icon;
                const cardSrc = isLight ? card.lightImage : card.darkImage;
                return (
                  <RevealBlock key={card.id} delayMs={index * 70}>
                    <article className="group relative aspect-[3/4] overflow-hidden rounded-3xl border border-[var(--border-card)] bg-[var(--bg-card)] shadow-sm">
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
                            ? "linear-gradient(to top, rgba(244,237,224,0.95) 0%, rgba(244,237,224,0.22) 48%, rgba(244,237,224,0.08) 100%)"
                            : "linear-gradient(to top, rgba(11,11,12,0.94) 0%, rgba(11,11,12,0.42) 48%, rgba(11,11,12,0.16) 100%)",
                        }}
                      />

                      <div className="absolute inset-x-4 top-4 flex items-center justify-between">
                        <span
                          className={`rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] backdrop-blur-sm ${
                            isLight
                              ? "border-[#14213D]/20 bg-[#FAF6EE]/92 text-[#14213D]"
                              : "border-white/15 bg-[#141416]/90 text-white"
                          }`}
                        >
                          {card.pill}
                        </span>
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-sm ${
                            isLight
                              ? "border-[#14213D]/20 bg-[#FAF6EE]/92 text-[#FF6B5B]"
                              : "border-white/15 bg-[#141416]/90 text-[#C6F432]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                      </div>

                      <div
                        className={`absolute inset-x-4 bottom-4 rounded-2xl border p-4 backdrop-blur-md ${
                          isLight
                            ? "border-[#14213D]/15 bg-[#FAF6EE]/92 text-[#14213D]"
                            : "border-white/15 bg-[#141416]/90 text-white"
                        }`}
                      >
                        <h3 className="text-lg font-bold tracking-tight">
                          {card.title}
                        </h3>
                        <p
                          className={`mt-1.5 text-xs leading-relaxed ${
                            isLight ? "text-[#14213D]/80" : "text-white/75"
                          }`}
                        >
                          {card.description}
                        </p>
                      </div>
                    </article>
                  </RevealBlock>
                );
              })}
            </div>
          </section>

          {/* 3. ADDICTIVE DAILY LIFESTYLE UI SHOWCASE (4 EXCITING CARDS) */}
          <section className="dm-card px-6 py-14 sm:px-10 sm:py-20">
            <RevealBlock>
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                    <span>Inside The App</span>
                  </div>
                  <h2 className="mt-2.5 text-3xl font-bold tracking-tight sm:text-5xl">
                    Four ways KAIZEN keeps you hooked
                  </h2>
                </div>
                <p className="max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
                  No tedious weighing scales or confusing charts—just fast
                  daily tools that fit right into busy Indian mornings and late
                  workouts.
                </p>
              </div>
            </RevealBlock>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Card 1: Snap, Speak, or Scan */}
              <RevealBlock delayMs={50}>
                <article className="group flex h-full flex-col justify-between overflow-hidden rounded-3xl border border-[var(--border-card)] bg-[var(--bg-page)] p-6 transition-transform duration-300 hover:-translate-y-1">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        3-Second Food Logging
                      </span>
                      <Camera className="h-4 w-4 text-[var(--accent)]" />
                    </div>
                    <h3 className="mt-4 text-2xl font-bold tracking-tight">
                      Snap, Speak, or Scan
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                      Log any meal in seconds—whether it&apos;s home-cooked dal
                      roti, restaurant thali, or a protein bar.
                    </p>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="relative h-40 overflow-hidden rounded-2xl border border-[var(--border-card)] sm:col-span-5">
                      <SafePhoto
                        key={scanPhoto}
                        src={scanPhoto}
                        alt="Indian home plate ready to snap"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-col justify-between gap-2 sm:col-span-7">
                      <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3.5 py-2.5">
                        <Camera className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold">Photo Scan</p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            Detects thali items &amp; ghee/oil level
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3.5 py-2.5">
                        <Mic className="h-4 w-4 shrink-0 text-[#22D3EE]" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold">
                            Hindi, Hinglish &amp; English Voice
                          </p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            &ldquo;2 roti aur 1 katori dal add karo&rdquo;
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3.5 py-2.5">
                        <Camera className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold">Menu Photo Scanner</p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            Snap any menu to save dishes fast
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </RevealBlock>

              {/* Card 2: Daily Quests, Fire Streaks & Paw Coins */}
              <RevealBlock delayMs={120}>
                <article className="flex h-full flex-col justify-between rounded-3xl border border-[var(--border-card)] bg-[var(--bg-page)] p-6 transition-transform duration-300 hover:-translate-y-1">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        Habit Game
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2.5 py-0.5 text-xs font-bold">
                          🔥 7
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-bold text-amber-400">
                          <PawCoinIcon size={14} /> 140
                        </span>
                      </div>
                    </div>
                    <h3 className="mt-4 text-2xl font-bold tracking-tight">
                      Daily Quests, Streaks &amp; Paw Coins
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                      Small daily wins beat extreme diets. Finish 4 simple
                      habits to earn golden Paw Coins and keep your fire streak
                      alive.
                    </p>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-2.5">
                    {[
                      {
                        title: "First Meal",
                        sub: "Added breakfast",
                        done: true,
                      },
                      {
                        title: "4L Water",
                        sub: "4.0 / 4.0L",
                        done: true,
                      },
                      {
                        title: "Move / Lift",
                        sub: "7,200 steps",
                        done: true,
                      },
                      {
                        title: "Hit Protein",
                        sub: "98 / 120g",
                        done: false,
                      },
                    ].map((quest) => (
                      <div
                        key={quest.title}
                        className={`rounded-2xl border p-3 ${
                          quest.done
                            ? "border-[var(--accent)]/50 bg-[var(--bg-card)]"
                            : "border-[var(--border-card)] bg-[var(--bg-card)]/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">
                            {quest.title}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              quest.done
                                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                                : "border border-[var(--border-card)] text-amber-400"
                            }`}
                          >
                            {quest.done ? (
                              <>
                                <Check className="h-2.5 w-2.5" strokeWidth={3} />
                                +10
                              </>
                            ) : (
                              <>
                                +10 <PawCoinIcon size={11} />
                              </>
                            )}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {quest.sub}
                        </p>
                      </div>
                    ))}
                  </div>
                </article>
              </RevealBlock>

              {/* Card 3: Strava-Style Story Share Cards */}
              <RevealBlock delayMs={180}>
                <article className="flex h-full flex-col justify-between rounded-3xl border border-[var(--border-card)] bg-[var(--bg-page)] p-6 transition-transform duration-300 hover:-translate-y-1">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        Story Studio · 1080×1350
                      </span>
                      <Share2 className="h-4 w-4 text-[var(--accent)]" />
                    </div>
                    <h3 className="mt-4 text-2xl font-bold tracking-tight">
                      Strava-Style Story Share Cards
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                      Turn your daily steps, protein, and streaks into crisp
                      photo overlays or transparent PNG stickers for Instagram &amp;
                      WhatsApp Stories.
                    </p>
                  </div>

                  {/* Clean Monochrome Dark Story Preview */}
                  <div className="relative mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0B0B0C] p-5 text-white">
                    <SafePhoto
                      src="/images/bg-progress.jpg"
                      alt="Mountain summit backdrop for KAIZEN Story card"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/35"
                    />
                    <div className="relative z-10 flex flex-col justify-between gap-5">
                      <div className="flex items-center justify-between text-[11px] font-bold tracking-wider text-white/75">
                        <span>TODAY&apos;S FLEX</span>
                        <span className="rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 text-[#C6F432]">
                          🔥 7d Streak
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
                            Steps
                          </p>
                          <p className="text-xl font-extrabold tracking-tight text-[#C6F432] sm:text-2xl">
                            12,705
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
                            Calories
                          </p>
                          <p className="text-xl font-extrabold tracking-tight sm:text-2xl">
                            1,393
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
                            Protein
                          </p>
                          <p className="text-xl font-extrabold tracking-tight sm:text-2xl">
                            84g
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-white/15 pt-2.5 text-xs font-extrabold tracking-[0.2em]">
                        <span>KAIZEN 改善</span>
                        <span className="text-[10px] font-medium tracking-normal text-white/70">
                          Photo Overlay · Transparent PNG
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              </RevealBlock>

              {/* Card 4: Private AI Coach + 873 Workouts */}
              <RevealBlock delayMs={240}>
                <article className="flex h-full flex-col justify-between rounded-3xl border border-[var(--border-card)] bg-[var(--bg-page)] p-6 transition-transform duration-300 hover:-translate-y-1">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        Personal Coach &amp; Training
                      </span>
                      <Dumbbell className="h-4 w-4 text-[var(--accent)]" />
                    </div>
                    <h3 className="mt-4 text-2xl font-bold tracking-tight">
                      Your Private Coach + 873 Workouts
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                      Ask what to eat for dinner, add meals directly in chat,
                      follow animated exercise form guides, and track walks with
                      live GPS.
                    </p>
                  </div>

                  <div className="mt-5 space-y-3">
                    {/* Minimal Chat Preview */}
                    <div className="space-y-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-3.5">
                      <div className="flex justify-end">
                        <span className="rounded-2xl bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium">
                          &ldquo;What should I eat for 35g protein
                          tonight?&rdquo;
                        </span>
                      </div>
                      <div className="flex items-start gap-2 text-xs text-[var(--text-muted)]">
                        <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                        <p className="leading-relaxed">
                          <strong className="text-[var(--text-primary)]">
                            KAIZEN Coach:
                          </strong>{" "}
                          Try 150g Boiled Soya Bhurji + 1 Katori Dahi (36g
                          protein, 295 kcal) and wrap up with 500ml water.
                        </p>
                      </div>
                    </div>

                    {/* Workout + Timer + Walk Pills */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent)] text-[10px] font-extrabold tabular-nums">
                          01:30
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 text-xs font-bold">
                            <Timer className="h-3 w-3 text-[var(--accent)]" />
                            <span>Rest Timer</span>
                          </p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            873 form guides
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#22D3EE]/15 text-[#22D3EE]">
                          <Footprints className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold">Live Walk / Run</p>
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            GPS steps &amp; pace
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </RevealBlock>
            </div>
          </section>

          {/* 3. WHY KAIZEN VS. PAID APPS COMPARISON STRIP */}
          <section
            id="compare"
            className="dm-card px-6 py-14 sm:px-10 sm:py-16"
          >
            <RevealBlock>
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                    <span>Why KAIZEN</span>
                  </div>
                  <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                    Everything locked behind paywalls—free
                  </h2>
                </div>
                <p className="text-sm text-[var(--text-muted)]">
                  Compare what you get from Day 1 with no subscription traps.
                </p>
              </div>
            </RevealBlock>

            <div className="mt-8 overflow-hidden rounded-3xl border border-[var(--border-card)] bg-[var(--bg-page)]">
              <div className="grid grid-cols-12 border-b border-[var(--border-card)] bg-[var(--bg-card)] px-4 py-3 text-[11px] font-bold uppercase tracking-wider sm:px-6">
                <div className="col-span-6 text-[var(--text-muted)]">
                  What Matters Daily
                </div>
                <div className="col-span-3 text-center text-[var(--accent)]">
                  KAIZEN
                </div>
                <div className="col-span-3 text-center text-[var(--text-muted)]">
                  Paid Trackers
                </div>
              </div>

              <div className="divide-y divide-[var(--border-card)]">
                {COMPARISON_ROWS.map((row) => (
                  <div
                    key={row.feature}
                    className="grid grid-cols-12 items-center px-4 py-4 text-xs sm:px-6 sm:text-sm"
                  >
                    <div className="col-span-6 pr-2 font-medium text-[var(--text-primary)]">
                      {row.feature}
                    </div>
                    <div className="col-span-3 flex items-center justify-center gap-1 font-bold text-[var(--accent)]">
                      {row.kaizenCheck && (
                        <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
                      )}
                      <span>{row.kaizen}</span>
                    </div>
                    <div className="col-span-3 text-center text-[var(--text-muted)]">
                      {row.paid}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 4. HOW IT WORKS — 3 SIMPLE STEPS */}
          <section
            id="how-it-works"
            className="dm-card px-6 py-14 sm:px-10 sm:py-16"
          >
            <RevealBlock>
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                <span>How It Works</span>
              </div>
              <h2 className="mt-2.5 text-3xl font-bold tracking-tight sm:text-4xl">
                Three steps from first meal to daily habit
              </h2>
            </RevealBlock>

            <ul className="mt-8 divide-y divide-[var(--border-card)] border-y border-[var(--border-card)]">
              {JOURNEY_STEPS.map((item, index) => (
                <li key={item.number}>
                  <RevealBlock delayMs={index * 80}>
                    <Link
                      href={primaryHref}
                      className="group flex flex-col gap-4 py-6 transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-8"
                    >
                      <div className="flex items-start gap-5 sm:items-center">
                        <span className="w-10 shrink-0 text-sm font-bold tracking-wider text-[var(--accent)]">
                          {item.number}
                        </span>
                        <div>
                          <h3 className="text-lg font-bold tracking-tight sm:text-xl">
                            {item.title}
                          </h3>
                          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)]">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)] transition-transform duration-200 group-hover:translate-x-1.5 group-hover:border-[var(--accent)] group-hover:text-[var(--accent)]">
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </Link>
                  </RevealBlock>
                </li>
              ))}
            </ul>
          </section>

          {/* 5. FINAL CTA & FOOTER */}
          <footer className="dm-card px-6 py-12 sm:px-10 sm:py-16">
            <div className="flex flex-col justify-between gap-6 border-b border-[var(--border-card)] pb-10 lg:flex-row lg:items-end">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
                  <Flame className="h-3.5 w-3.5" />
                  <span>Ready When You Are</span>
                </div>
                <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">
                  Start your Day 1 streak today.
                </h2>
                <p className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-[var(--text-muted)] sm:text-sm">
                  <Smartphone className="h-4 w-4 text-[var(--accent)]" />
                  <span>
                    Add to Home Screen on iOS &amp; Android — no App Store
                    needed
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!isNativeApp && (
                  <a
                    href="https://github.com/anishdeyy/KAIZEN-Health/releases/latest/download/KAIZEN-Android.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-6 py-4 text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <Download className="h-4 w-4 text-[var(--accent)]" />
                    <span>Download Android App</span>
                  </a>
                )}
                <Link
                  href={primaryHref}
                  className="group dm-btn-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-7 py-4 text-xs font-bold uppercase tracking-[0.14em] transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <span>
                    {isAuthenticated
                      ? "Open Dashboard"
                      : "Start Free with Google or Email"}
                  </span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>
            </div>

            <div className="mt-8 flex flex-col justify-between gap-4 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center">
              <div className="flex items-center gap-2.5">
                <span className="font-bold uppercase tracking-[0.18em] text-[var(--text-primary)]">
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
                  href="#try-live"
                  className="hover:text-[var(--text-primary)]"
                >
                  Try Live
                </a>
                <a
                  href="#features"
                  className="hover:text-[var(--text-primary)]"
                >
                  Lifestyle
                </a>
                <a
                  href="#compare"
                  className="hover:text-[var(--text-primary)]"
                >
                  Why KAIZEN
                </a>
                <Link
                  href="/privacy"
                  className="hover:text-[var(--text-primary)]"
                >
                  Privacy Policy
                </Link>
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
