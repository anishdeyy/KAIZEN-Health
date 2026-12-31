"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { TodayDashboard } from "@/components/TodayDashboard";
import { UserSessionProvider } from "@/components/UserSessionProvider";
import { KaizenPulseLoader } from "@/components/KaizenPulseLoader";

const SESSION_CACHE_KEY = "kaizen-session-cache-v2";

type DashboardProps = ComponentProps<typeof TodayDashboard>;

/**
 * Renders the cached TodayDashboard immediately (<100ms) when a local session snapshot
 * exists so returning APK/PWA users never wait on a 3-second "Loading KAIZEN..." screen.
 * First-time cold launches without cache see a sleek #0B0B0C K emblem pulse.
 */
export function HomeBootFallback() {
  const [cachedDash, setCachedDash] = useState<DashboardProps | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(SESSION_CACHE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          tabs?: { dashboard?: Partial<DashboardProps> };
        };
        const d = parsed?.tabs?.dashboard;
        if (d && d.userId && d.profile && Array.isArray(d.initialMeals)) {
          setCachedDash(d as DashboardProps);
        }
      } catch {
        // Ignore corrupt storage snapshot cleanly
      }
    });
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

  return <KaizenPulseLoader />;
}
