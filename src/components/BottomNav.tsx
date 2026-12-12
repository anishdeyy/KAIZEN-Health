"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Camera,
  Dumbbell,
  Home,
  MessageSquare,
  TrendingUp,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { OfflineMealLog } from "@/lib/db";
import { saveStepsOfflineFirst } from "@/lib/sync";
import { safeUUID } from "@/lib/uuid";
import { AiScannerModal } from "@/components/AiScannerModal";
import { useUserSession } from "@/components/UserSessionProvider";

interface BottomNavProps {
  onCameraClick?: () => void;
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
  onGlobalMealLogged,
}: BottomNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { user: sessionUser } = useUserSession();

  const [scannerOpen, setScannerOpen] = useState(false);
  const [fallbackUserId, setFallbackUserId] = useState<string | null>(null);
  const [todayDate, setTodayDate] = useState<string>("");

  const activeUserId = sessionUser?.id ?? fallbackUserId;

  async function handleCameraPress() {
    if (onCameraClick) {
      onCameraClick();
      return;
    }

    if (!activeUserId) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }
      setFallbackUserId(user.id);
    }
    setTodayDate(getTodayIST());
    setScannerOpen(true);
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

          <button
            type="button"
            onClick={() => void handleCameraPress()}
            aria-label="Scan meal photo or gallery"
            title="Scan Meal Photo (Camera / Gallery)"
            className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)] shadow-md transition-transform hover:scale-105 active:scale-95 sm:h-11 sm:w-11 sm:rounded-full"
          >
            <Camera className="h-5 w-5" />
          </button>
        </div>
      </div>

      {!onCameraClick && activeUserId && (
        <AiScannerModal
          open={scannerOpen}
          initialTab="meal"
          onClose={() => setScannerOpen(false)}
          supabase={supabase}
          userId={activeUserId}
          todayDate={todayDate}
          defaultSlot="snack"
          onMealLogged={(meal) => {
            onGlobalMealLogged?.(meal);
            router.refresh();
          }}
          onStepsScanned={(steps) => handleGlobalStepsScanned(steps)}
        />
      )}
    </>
  );
}
