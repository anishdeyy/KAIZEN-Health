"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Dumbbell,
  Home,
  MessageSquare,
  Plus,
  TrendingUp,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getDb, type OfflineMealLog } from "@/lib/db";
import { saveStepsOfflineFirst } from "@/lib/sync";
import { awardWeeklyXpAndPostMilestone } from "@/lib/communityClub";
import { computeWaterTargetMl } from "@/lib/nutrition";
import { safeUUID } from "@/lib/uuid";
import { AiScannerModal } from "@/components/AiScannerModal";
import { FoodSearchModal } from "@/components/FoodSearchModal";
import { VoiceMealControl } from "@/components/VoiceMealControl";
import { QuickAddSheet } from "@/components/QuickAddSheet";
import { useUserSession } from "@/components/UserSessionProvider";

interface BottomNavProps {
  onCameraClick?: () => void;
  onSearchFoodClick?: () => void;
  onAddWaterClick?: () => Promise<void> | void;
  onAddStepsClick?: () => void;
  onWeightLogged?: (weightKg: number) => void;
  onGlobalMealLogged?: (meal: OfflineMealLog) => void;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/diary", label: "Diary", icon: BookOpen },
  { href: "/workouts", label: "Workouts", icon: Dumbbell },
  { href: "/coach", label: "Coach", icon: MessageSquare },
  { href: "/progress", label: "Progress", icon: TrendingUp },
] as const;

function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

export function BottomNav({
  onCameraClick,
  onSearchFoodClick,
  onAddWaterClick,
  onAddStepsClick,
  onWeightLogged,
  onGlobalMealLogged,
}: BottomNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { user: sessionUser, profile } = useUserSession();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [foodSearchOpen, setFoodSearchOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);

  const [fallbackUserId, setFallbackUserId] = useState<string | null>(null);
  const [todayDate, setTodayDate] = useState<string>("");
  const [showWalkthrough, setShowWalkthrough] = useState(false);

  const activeUserId = sessionUser?.id ?? fallbackUserId;

  useEffect(() => {
    if (pathname !== "/dashboard") return;
    let cancelled = false;
    const timer = setTimeout(() => {
      try {
        if (!cancelled && !localStorage.getItem("kaizen_walkthrough_done")) {
          setShowWalkthrough(true);
        }
      } catch {
        // ignore storage errors
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pathname]);

  function dismissWalkthrough() {
    setShowWalkthrough(false);
    try {
      localStorage.setItem("kaizen_walkthrough_done", "1");
    } catch {
      // ignore storage errors
    }
  }

  async function ensureSignedInUser(): Promise<string | null> {
    if (activeUserId) return activeUserId;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return null;
    }
    setFallbackUserId(user.id);
    return user.id;
  }

  async function handleQuickAddPress() {
    if (showWalkthrough) {
      dismissWalkthrough();
    }
    const uid = await ensureSignedInUser();
    if (!uid) return;
    setTodayDate(getTodayIST());
    setSheetOpen(true);
  }

  async function handleGlobalStepsScanned(newSteps: number) {
    if (!activeUserId) return;
    await saveStepsOfflineFirst(supabase, {
      id: safeUUID(),
      user_id: activeUserId,
      log_date: todayDate || getTodayIST(),
      steps: Math.max(0, Math.round(newSteps)),
      weight_kg: null,
    });
    router.refresh();
  }

  async function handleGlobalWater250() {
    if (onAddWaterClick) {
      await onAddWaterClick();
      return;
    }
    const uid = await ensureSignedInUser();
    if (!uid) return;
    const dateStr = todayDate || getTodayIST();

    let existingId = safeUUID();
    let existingSteps = 0;
    let existingWeight: number | null = null;
    let existingWater = 0;

    const db = getDb();
    if (db) {
      const localStep = await db.step_logs
        .where("[user_id+log_date]")
        .equals([uid, dateStr])
        .first();
      if (localStep) {
        existingId = localStep.id;
        existingSteps = Number(localStep.steps || 0);
        existingWeight = localStep.weight_kg ?? null;
        existingWater = Number(localStep.water_ml || 0);
      }
    }

    if (existingWater === 0) {
      const { data: remote } = await supabase
        .from("step_logs")
        .select("id, steps, weight_kg, water_ml")
        .eq("user_id", uid)
        .eq("log_date", dateStr)
        .maybeSingle();
      if (remote) {
        existingId = remote.id;
        existingSteps = Number(remote.steps || 0);
        existingWeight =
          remote.weight_kg !== null && remote.weight_kg !== undefined
            ? Number(remote.weight_kg)
            : null;
        existingWater = Number(remote.water_ml || 0);
      }
    }

    const nextWaterMl = Math.min(10000, existingWater + 250);
    await saveStepsOfflineFirst(supabase, {
      id: existingId,
      user_id: uid,
      log_date: dateStr,
      steps: existingSteps,
      weight_kg: existingWeight,
      water_ml: nextWaterMl,
    });
    const waterTarget = computeWaterTargetMl(
      Number(profile?.weight_kg) || 70,
      existingSteps,
      false
    );
    if (nextWaterMl >= waterTarget) {
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId: uid,
        dateStr,
        displayName: profile?.full_name,
        activityType: "water",
        title: "Hit 4L+ Hydration Goal",
        subtitle: `+15 XP · ${(nextWaterMl / 1000).toFixed(1)}L water completed`,
        xpEarned: 15,
      });
    }
    router.refresh();
  }

  async function handleGlobalSaveWeight(
    weightKg: number,
    confirmed = false
  ): Promise<{
    ok: boolean;
    requiresConfirmation?: boolean;
    warning?: string;
    error?: string;
  }> {
    const dateStr = todayDate || getTodayIST();
    const res = await fetch("/api/weight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        weightKg,
        logDate: dateStr,
        confirmed,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      requiresConfirmation?: boolean;
      warning?: string;
      error?: string;
    };
    if (res.status === 422 && data.requiresConfirmation) {
      return {
        ok: false,
        requiresConfirmation: true,
        warning: data.warning,
      };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || "Could not save weight." };
    }
    onWeightLogged?.(weightKg);
    router.refresh();
    return { ok: true };
  }

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-center px-2 pb-2 sm:bottom-3 sm:px-4 sm:pb-0">
        <div className="pointer-events-auto flex w-full max-w-2xl items-center gap-1.5 rounded-3xl border border-[var(--border-card)] bg-[var(--bg-card)]/95 px-2 py-1 shadow-xl backdrop-blur-md sm:w-auto sm:gap-2 sm:rounded-full sm:px-2.5 sm:py-1.5">
          <nav
            aria-label="App navigation"
            className="grid flex-1 grid-cols-5 items-center gap-0.5 sm:flex sm:gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl px-1.5 py-1.5 text-[10px] font-semibold transition-colors sm:min-h-[48px] sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-3.5 sm:text-xs ${
                    active
                      ? "border border-[var(--border-card)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="leading-none">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="relative shrink-0">
            {showWalkthrough && pathname === "/dashboard" && (
              <div
                role="dialog"
                aria-label="Quick Add walkthrough"
                className="pointer-events-auto absolute bottom-full right-0 mb-3 w-64 rounded-2xl border-2 border-[var(--accent)] bg-[var(--bg-card)] p-3.5 text-left shadow-2xl sm:w-72"
              >
                <p className="text-xs font-medium leading-relaxed text-[var(--text-primary)]">
                  Tap <strong className="text-[var(--accent)]">+</strong>{" "}
                  anytime to add a meal, scan a food photo, or log water
                </p>
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={dismissWalkthrough}
                    className="dm-btn-primary rounded-full px-3.5 py-1 text-xs font-bold"
                  >
                    Got it
                  </button>
                </div>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-2 right-4 h-3.5 w-3.5 rotate-45 border-b-2 border-r-2 border-[var(--accent)] bg-[var(--bg-card)]"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleQuickAddPress()}
              aria-label="Open Quick Add menu"
              title="Quick Add"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)] shadow-md transition-transform hover:scale-105 active:scale-95 sm:h-11 sm:w-11 sm:rounded-full"
            >
              <Plus className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>

      <QuickAddSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        defaultWeightKg={Number(profile?.weight_kg) || 70}
        onSearchFood={() => {
          if (onSearchFoodClick) {
            onSearchFoodClick();
          } else {
            setFoodSearchOpen(true);
          }
        }}
        onAiPhotoScan={() => {
          if (onCameraClick) {
            onCameraClick();
          } else {
            setScannerOpen(true);
          }
        }}
        onVoiceAdd={() => setVoiceOpen(true)}
        onOpenDiary={() => router.push("/diary")}
        onAddWater250={handleGlobalWater250}
        onSaveWeight={handleGlobalSaveWeight}
        onAddSteps={() => {
          if (onAddStepsClick) {
            onAddStepsClick();
          } else {
            router.push("/dashboard?habit=steps#daily-habits");
          }
        }}
      />

      {!onCameraClick && activeUserId && (
        <AiScannerModal
          open={scannerOpen}
          initialTab="meal"
          onClose={() => {
            setScannerOpen(false);
            router.refresh();
          }}
          supabase={supabase}
          userId={activeUserId}
          todayDate={todayDate || getTodayIST()}
          defaultSlot="snack"
          onMealLogged={(meal) => {
            onGlobalMealLogged?.(meal);
          }}
          onStepsScanned={(steps) => handleGlobalStepsScanned(steps)}
        />
      )}

      {!onSearchFoodClick && activeUserId && (
        <FoodSearchModal
          open={foodSearchOpen}
          onClose={() => setFoodSearchOpen(false)}
          supabase={supabase}
          userId={activeUserId}
          todayDate={todayDate || getTodayIST()}
          defaultSlot="snack"
          userDietType={profile?.diet_type ?? "veg"}
          onMealLogged={(meal) => {
            onGlobalMealLogged?.(meal);
            router.refresh();
          }}
        />
      )}

      {activeUserId && (
        <VoiceMealControl
          supabase={supabase}
          userId={activeUserId}
          logDate={todayDate || getTodayIST()}
          defaultSlot="snack"
          hideTrigger={true}
          externalOpen={voiceOpen}
          onExternalClose={() => setVoiceOpen(false)}
          onMealsAdded={(added) => {
            added.forEach((m) => onGlobalMealLogged?.(m));
            router.refresh();
          }}
        />
      )}
    </>
  );
}
