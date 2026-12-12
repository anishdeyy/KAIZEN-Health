"use client";

import type { ComponentProps } from "react";
import { useUserSession } from "@/components/UserSessionProvider";
import { TodayDashboard } from "@/components/TodayDashboard";
import { DiaryView } from "@/components/DiaryView";
import { WorkoutsView } from "@/components/WorkoutsView";
import { CoachChat } from "@/components/CoachChat";
import { ProgressView } from "@/components/ProgressView";
import { BottomNav } from "@/components/BottomNav";

export type AppTabKey = "dashboard" | "diary" | "workouts" | "coach" | "progress";

export function InstantTabFallback({ tab }: { tab: AppTabKey }) {
  const { tabCache } = useUserSession();

  if (tab === "dashboard" && tabCache.dashboard) {
    return (
      <TodayDashboard
        {...(tabCache.dashboard as ComponentProps<typeof TodayDashboard>)}
      />
    );
  }
  if (tab === "diary" && tabCache.diary) {
    return (
      <DiaryView {...(tabCache.diary as ComponentProps<typeof DiaryView>)} />
    );
  }
  if (tab === "workouts" && tabCache.workouts) {
    return (
      <WorkoutsView
        {...(tabCache.workouts as ComponentProps<typeof WorkoutsView>)}
      />
    );
  }
  if (tab === "coach" && tabCache.coach) {
    return (
      <CoachChat {...(tabCache.coach as ComponentProps<typeof CoachChat>)} />
    );
  }
  if (tab === "progress" && tabCache.progress) {
    return (
      <ProgressView
        {...(tabCache.progress as ComponentProps<typeof ProgressView>)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] pb-32 text-[var(--text-primary)]">
      <div className="mx-auto max-w-6xl space-y-5 px-3 pt-4 sm:px-6 sm:pt-6">
        <div className="dm-card h-36 animate-pulse p-6" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="dm-card h-72 animate-pulse lg:col-span-7" />
          <div className="dm-card h-72 animate-pulse lg:col-span-5" />
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
