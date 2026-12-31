"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import type { UserProfileRecord } from "@/lib/nutrition";
import { clearPrivateLocalCache } from "@/lib/db";

const SESSION_CACHE_KEY = "kaizen-session-cache-v2";

export interface CachedUserInfo {
  id: string;
  email: string;
}

export interface TabCachePayload {
  dashboard?: unknown;
  diary?: unknown;
  workouts?: unknown;
  coach?: unknown;
  progress?: unknown;
}

interface StoredSessionSnapshot {
  user: CachedUserInfo | null;
  profile: UserProfileRecord | null;
  tabs: TabCachePayload;
  updatedAt: number;
}

interface UserSessionContextValue {
  user: CachedUserInfo | null;
  profile: UserProfileRecord | null;
  ready: boolean;
  tabCache: TabCachePayload;
  setTabCache: <K extends keyof TabCachePayload>(
    key: K,
    data: TabCachePayload[K]
  ) => void;
  refreshSession: () => Promise<void>;
}

const UserSessionContext = createContext<UserSessionContextValue>({
  user: null,
  profile: null,
  ready: false,
  tabCache: {},
  setTabCache: () => {},
  refreshSession: async () => {},
});

function readStoredSnapshot(): StoredSessionSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSessionSnapshot;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSnapshot(snap: StoredSessionSnapshot) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(snap));
  } catch {
    // ignore quota errors
  }
}

export function UserSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = useMemo(() => createClient(), []);

  const [user, setUser] = useState<CachedUserInfo | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [tabCache, setTabCacheState] = useState<TabCachePayload>({});
  const [ready, setReady] = useState(false);

  const refreshSession = useCallback(async () => {
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser) {
      setUser(null);
      setProfile(null);
      setTabCacheState({});
      setReady(true);
      try {
        localStorage.removeItem(SESSION_CACHE_KEY);
      } catch {
        // ignore
      }
      return;
    }

    const nextUser: CachedUserInfo = {
      id: authUser.id,
      email: authUser.email ?? "",
    };

    const existing = readStoredSnapshot();
    const isDifferentUser = existing?.user && existing.user.id !== nextUser.id;
    if (isDifferentUser) {
      await clearPrivateLocalCache();
      setTabCacheState({});
    }

    const { data: prof } = await supabase
      .from("profiles")
      .select(
        "user_id, full_name, gender, age, height_cm, weight_kg, diet_type, goal, baseline_steps, adaptive_tdee, protein_target_g, training_env, updated_at"
      )
      .eq("user_id", authUser.id)
      .maybeSingle();

    const nextProfile = (prof as UserProfileRecord | null) ?? null;

    setUser(nextUser);
    setProfile(nextProfile);
    setReady(true);

    writeStoredSnapshot({
      user: nextUser,
      profile: nextProfile,
      tabs: isDifferentUser ? {} : existing?.tabs ?? {},
      updatedAt: Date.now(),
    });
  }, [supabase]);

  const useIsoLayoutEffect =
    typeof window !== "undefined" ? useLayoutEffect : useEffect;

  useIsoLayoutEffect(() => {
    // Hydrate synchronously before paint from localStorage (0ms) so skeletons never flash on cached sessions
    const cached = readStoredSnapshot();
    if (cached?.user) {
      setUser(cached.user);
      setProfile(cached.profile ?? null);
      setTabCacheState(cached.tabs ?? {});
      setReady(true);
    }
  }, []);

  useEffect(() => {
    const refreshTimer = setTimeout(() => {
      void refreshSession();
    }, 0);

    // Register lightweight service worker for reliable Android Chrome notifications
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // ignore registration failures on unsupported dev setups
      });
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setUser(null);
        setProfile(null);
        setTabCacheState({});
        try {
          localStorage.removeItem(SESSION_CACHE_KEY);
        } catch {
          // ignore
        }
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        void refreshSession();
      }
    });

    return () => {
      clearTimeout(refreshTimer);
      subscription.unsubscribe();
    };
  }, [supabase, refreshSession]);

  const setTabCache = useCallback(
    <K extends keyof TabCachePayload>(key: K, data: TabCachePayload[K]) => {
      setTabCacheState((prev) => {
        const nextTabs = { ...prev, [key]: data };
        const existing = readStoredSnapshot();
        writeStoredSnapshot({
          user: existing?.user ?? user,
          profile: existing?.profile ?? profile,
          tabs: nextTabs,
          updatedAt: Date.now(),
        });
        return nextTabs;
      });
    },
    [user, profile]
  );

  const value = useMemo(
    () => ({
      user,
      profile,
      ready,
      tabCache,
      setTabCache,
      refreshSession,
    }),
    [user, profile, ready, tabCache, setTabCache, refreshSession]
  );

  return (
    <UserSessionContext.Provider value={value}>
      {children}
    </UserSessionContext.Provider>
  );
}

export function useUserSession() {
  return useContext(UserSessionContext);
}
