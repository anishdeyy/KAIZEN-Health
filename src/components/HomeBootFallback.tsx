"use client";

import { useEffect, useLayoutEffect, useState, type ComponentProps } from "react";
import { TodayDashboard } from "@/components/TodayDashboard";
import { UserSessionProvider } from "@/components/UserSessionProvider";
import { HomeSkeleton } from "@/components/HomeSkeleton";
import { getDb } from "@/lib/db";
import { getLocalDateStr } from "@/lib/streaks";

const SESSION_CACHE_KEY = "kaizen-session-cache-v2";

type DashboardProps = ComponentProps<typeof TodayDashboard>;

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Renders the cached TodayDashboard immediately (0ms) when a local session snapshot
 * or Dexie cache exists so returning APK/PWA users never wait on a loading screen.
 * First-time cold launches without cache see the Instagram/YouTube-style HomeSkeleton.
 */
export function HomeBootFallback() {
  const [cachedDash, setCachedDash] = useState<DashboardProps | null>(null);

  useIsoLayoutEffect(() => {
    let active = true;
    try {
      const raw = localStorage.getItem(SESSION_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          user?: { id: string; email: string } | null;
          profile?: DashboardProps["profile"] | null;
          tabs?: { dashboard?: Partial<DashboardProps> };
        };
        const d = parsed?.tabs?.dashboard;
        if (d && d.userId && d.profile && Array.isArray(d.initialMeals)) {
          setCachedDash(d as DashboardProps);
          return;
        }
        // Fallback: hydrate from cached user + profile + Dexie today's meals/steps
        if (parsed?.user?.id && parsed?.profile) {
          const today = getLocalDateStr();
          const db = getDb();
          if (db) {
            void Promise.all([
              db.meal_logs
                .where("[user_id+log_date]")
                .equals([parsed.user.id, today])
                .filter((m) => m.deleted !== 1)
                .toArray(),
              db.step_logs
                .where("[user_id+log_date]")
                .equals([parsed.user.id, today])
                .first(),
              db.workout_logs
                .where("[user_id+log_date]")
                .equals([parsed.user.id, today])
                .filter((w) => w.deleted !== 1)
                .toArray(),
            ]).then(([localMeals, localStep, localWorkouts]) => {
              if (!active) return;
              setCachedDash({
                userId: parsed.user!.id,
                userEmail: parsed.user!.email ?? "",
                todayDate: today,
                maxDate: today,
                profile: parsed.profile!,
                initialMeals: localMeals,
                initialStepLog: localStep ?? null,
                initialWorkouts: localWorkouts,
              });
            });
          }
        }
      }
    } catch {
      // Ignore corrupt storage snapshot cleanly
    }
    return () => {
      active = false;
    };
  }, []);

  if (cachedDash) {
    return (
      <UserSessionProvider>
        <TodayDashboard {...cachedDash} />
      </UserSessionProvider>
    );
  }

  return <HomeSkeleton />;
}
