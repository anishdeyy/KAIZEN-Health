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

  const [scannerOpen, setScannerOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [todayDate] = useState<string>(() => getTodayIST());

  async function handleCameraPress() {
    if (onCameraClick) {
      onCameraClick();
      return;
    }

    if (!userId) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }
      setUserId(user.id);
    }
    setScannerOpen(true);
  }

  async function handleGlobalStepsScanned(newSteps: number) {
    if (!userId) return;
    await saveStepsOfflineFirst(supabase, {
      id: safeUUID(),
      user_id: userId,
      log_date: todayDate,
      steps: Math.max(0, Math.round(newSteps)),
      weight_kg: null,
    });
    router.refresh();
  }

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex items-center justify-center gap-2 px-2 sm:bottom-4 sm:gap-3 sm:px-4">
        <nav
          aria-label="App navigation"
          className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/95 p-1 shadow-lg backdrop-blur-md sm:gap-1 sm:p-1.5"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-2 text-[11px] font-semibold transition-colors sm:px-3.5 sm:text-xs ${
                  active
                    ? "border border-[var(--border-card)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden md:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => void handleCameraPress()}
          aria-label="Scan meal photo or gallery"
          title="Scan Meal Photo (Camera / Gallery)"
          className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-lg transition-transform hover:scale-105 active:scale-95 sm:h-12 sm:w-12"
        >
          <Camera className="h-5 w-5" />
        </button>
      </div>

      {!onCameraClick && userId && (
        <AiScannerModal
          open={scannerOpen}
          initialTab="meal"
          onClose={() => setScannerOpen(false)}
          supabase={supabase}
          userId={userId}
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
