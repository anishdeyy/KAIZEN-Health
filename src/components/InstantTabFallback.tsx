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
    const d = tabCache.dashboard as Partial<ComponentProps<typeof TodayDashboard>>;
    if (d.userId && d.profile && Array.isArray(d.initialMeals)) {
      return (
        <TodayDashboard
          {...(d as ComponentProps<typeof TodayDashboard>)}
        />
      );
    }
  }
  if (tab === "diary" && tabCache.diary) {
    const d = tabCache.diary as Partial<ComponentProps<typeof DiaryView>>;
    if (d.userId && Array.isArray(d.initialTodayMeals)) {
      return <DiaryView {...(d as ComponentProps<typeof DiaryView>)} />;
    }
  }
  if (tab === "workouts" && tabCache.workouts) {
    const d = tabCache.workouts as Partial<ComponentProps<typeof WorkoutsView>>;
    if (d.userId && Array.isArray(d.initialTodayWorkouts)) {
      return (
        <WorkoutsView
          {...(d as ComponentProps<typeof WorkoutsView>)}
        />
      );
    }
  }
  if (tab === "coach" && tabCache.coach) {
    const d = tabCache.coach as Partial<ComponentProps<typeof CoachChat>>;
    if (d.userId && Array.isArray(d.initialMessages)) {
      return <CoachChat {...(d as ComponentProps<typeof CoachChat>)} />;
    }
  }
  if (tab === "progress" && tabCache.progress) {
    const d = tabCache.progress as Partial<ComponentProps<typeof ProgressView>>;
    if (d.userId && d.profile && Array.isArray(d.dailyData)) {
      return (
        <ProgressView
          {...(d as ComponentProps<typeof ProgressView>)}
        />
      );
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] pb-28 text-[var(--text-primary)]">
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
