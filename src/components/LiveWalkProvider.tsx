"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isCapacitorNative } from "@/lib/nativeGps";
import {
  addAppResumeListener,
  addNativeStepsListener,
  computeStepDistanceKm,
  createAdaptiveStepDetector,
  getNativeLiveWalkState,
  startNativeLiveWalk,
  stopNativeLiveWalk,
  type LiveWalkNativeState,
} from "@/lib/nativeSteps";

export const LATEST_GPS_ROUTE_KEY = "kaizen-latest-gps-route";
const ACTIVE_LIVE_WALK_STORAGE_KEY = "kaizen-active-live-walk-v1";

export interface SavedGpsRoute {
  points: Array<[number, number]>; // Normalized [0..1, 0..1]
  distanceKm: number;
  durationSec: number;
  paceStr: string;
  steps: number;
  savedAt: string;
}

export interface WalkLatLng {
  lat: number;
  lng: number;
}

interface PersistedWebWalk {
  isRunning: boolean;
  startTimeMs: number;
  sessionSteps: number;
  gpsDistanceKm: number;
  routePts: WalkLatLng[];
  heightCm: number;
  date: string;
}

export function formatWalkDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function normalizeWalkRoutePoints(
  pts: WalkLatLng[]
): Array<[number, number]> {
  if (pts.length < 2) return [];
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const spanLat = Math.max(0.00015, maxLat - minLat);
  const spanLng = Math.max(0.00015, maxLng - minLng);

  return pts.map((p) => [
    Number(((p.lng - minLng) / spanLng).toFixed(4)),
    Number((1 - (p.lat - minLat) / spanLat).toFixed(4)),
  ]);
}

function haversineKm(a: WalkLatLng, b: WalkLatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function getLocalTodayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

interface LiveWalkContextValue {
  isRunning: boolean;
  usingNativeService: boolean;
  startTimeMs: number;
  elapsedSeconds: number;
  sessionSteps: number;
  effectiveSteps: number;
  gpsDistanceKm: number;
  displayDistanceKm: number;
  paceStr: string;
  routePts: WalkLatLng[];
  normalizedSvg: Array<[number, number]>;
  statusNote: string | null;
  setPreferredHeightCm: (heightCm?: number | null) => void;
  startWalk: (heightCm?: number | null) => Promise<void>;
  stopWalk: (
    onComplete?: (trackedSteps: number, syncedToToday: boolean) => void
  ) => Promise<void>;
}

const LiveWalkContext = createContext<LiveWalkContextValue>({
  isRunning: false,
  usingNativeService: false,
  startTimeMs: 0,
  elapsedSeconds: 0,
  sessionSteps: 0,
  effectiveSteps: 0,
  gpsDistanceKm: 0,
  displayDistanceKm: 0,
  paceStr: "--:--",
  routePts: [],
  normalizedSvg: [],
  statusNote: null,
  setPreferredHeightCm: () => {},
  startWalk: async () => {},
  stopWalk: async () => {},
});

export function LiveWalkProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isRunning, setIsRunning] = useState(false);
  const [usingNativeService, setUsingNativeService] = useState(false);
  const [startTimeMs, setStartTimeMs] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sessionSteps, setSessionSteps] = useState(0);
  const [gpsDistanceKm, setGpsDistanceKm] = useState(0);
  const [routePts, setRoutePts] = useState<WalkLatLng[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [heightCm, setHeightCm] = useState<number>(170);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const lastPointRef = useRef<WalkLatLng | null>(null);
  const lastFixTimeRef = useRef<number>(0);
  const usingNativeRef = useRef(false);
  const startTimeRef = useRef(0);
  const nativeCleanupRef = useRef<(() => void) | null>(null);
  const heightRef = useRef(170);

  const setPreferredHeightCm = useCallback((h?: number | null) => {
    const safe =
      h && Number.isFinite(h) && h >= 100 && h <= 250 ? Number(h) : 170;
    heightRef.current = safe;
    setHeightCm((prev) => (prev === safe ? prev : safe));
  }, []);

  const cleanupSensors = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation?.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
    if (nativeCleanupRef.current) {
      nativeCleanupRef.current();
      nativeCleanupRef.current = null;
    }
  }, []);

  const bindNativeWalkListener = useCallback(async () => {
    if (nativeCleanupRef.current) {
      nativeCleanupRef.current();
      nativeCleanupRef.current = null;
    }
    const removeListener = await addNativeStepsListener((upd) => {
      if (!usingNativeRef.current) return;
      if (typeof upd.walkSteps === "number") {
        setSessionSteps(upd.walkSteps);
      }
      if (typeof upd.walkDistanceKm === "number") {
        setGpsDistanceKm(upd.walkDistanceKm);
      }
      if (typeof upd.walkDurationSec === "number") {
        setElapsedSeconds(upd.walkDurationSec);
      }
      if (Array.isArray(upd.walkRoutePoints) && upd.walkRoutePoints.length > 0) {
        setRoutePts(upd.walkRoutePoints.map(([lat, lng]) => ({ lat, lng })));
      }
    });
    if (removeListener) {
      nativeCleanupRef.current = removeListener;
    }
  }, []);

  const startWebGpsAndWakeLock = useCallback(() => {
    if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
      try {
        void (
          navigator as unknown as {
            wakeLock: {
              request: (
                t: "screen"
              ) => Promise<{ release: () => Promise<void> }>;
            };
          }
        ).wakeLock
          .request("screen")
          .then((wl) => {
            wakeLockRef.current = wl;
          })
          .catch(() => {});
      } catch {
        // optional
      }
    }

    if (
      watchIdRef.current === null &&
      typeof navigator !== "undefined" &&
      "geolocation" in navigator
    ) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = pos.coords.accuracy;
          const speed = pos.coords.speed;
          if (!Number.isFinite(acc) || acc > 25) return;
          if (speed !== null && Number.isFinite(speed) && speed < 0.35) return;
          const pt: WalkLatLng = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          const nowMs = pos.timestamp || Date.now();
          const prev = lastPointRef.current;
          if (!prev) {
            lastPointRef.current = pt;
            lastFixTimeRef.current = nowMs;
            setRoutePts((arr) => (arr.length > 0 ? arr : [pt]));
            return;
          }
          const deltaKm = haversineKm(prev, pt);
          const dtSec = Math.max(
            0.5,
            (nowMs - (lastFixTimeRef.current || nowMs)) / 1000
          );
          const impliedMps = (deltaKm * 1000) / dtSec;
          if (deltaKm >= 0.003 && deltaKm <= 0.25 && impliedMps >= 0.35) {
            lastPointRef.current = pt;
            lastFixTimeRef.current = nowMs;
            setGpsDistanceKm((d) => d + deltaKm);
            setRoutePts((arr) => [...arr.slice(-300), pt]);
          }
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setStatusNote(
              "GPS blocked — counting verified steps while browser stays open."
            );
          } else {
            setStatusNote(
              "Searching for GPS signal — indoor distance calculated from steps."
            );
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 2000,
          timeout: 10000,
        }
      );
    }
  }, []);

  const hydrateWalk = useCallback(
    async (nativeSnap?: LiveWalkNativeState | null) => {
      const native = await isCapacitorNative();
      if (native) {
        const state = nativeSnap ?? (await getNativeLiveWalkState());
        if (state && state.active) {
          usingNativeRef.current = true;
          setUsingNativeService(true);
          const startedAt = state.startedAtMs || Date.now();
          startTimeRef.current = startedAt;
          setStartTimeMs(startedAt);
          setIsRunning(true);
          setSessionSteps(state.steps);
          setGpsDistanceKm(state.distanceKm);
          setElapsedSeconds(state.durationSec);
          if (state.routePoints.length > 0) {
            setRoutePts(
              state.routePoints.map(([lat, lng]) => ({ lat, lng }))
            );
          }
          await bindNativeWalkListener();
          return;
        }
      }

      // Restore web session if still running today (survives navigation or accidental refresh)
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem(ACTIVE_LIVE_WALK_STORAGE_KEY);
          if (raw) {
            const saved = JSON.parse(raw) as PersistedWebWalk;
            if (
              saved &&
              saved.isRunning &&
              saved.date === getLocalTodayStr() &&
              saved.startTimeMs > 0
            ) {
              usingNativeRef.current = false;
              setUsingNativeService(false);
              startTimeRef.current = saved.startTimeMs;
              setStartTimeMs(saved.startTimeMs);
              setElapsedSeconds(
                Math.max(0, Math.floor((Date.now() - saved.startTimeMs) / 1000))
              );
              setSessionSteps(Math.max(0, saved.sessionSteps || 0));
              setGpsDistanceKm(Math.max(0, saved.gpsDistanceKm || 0));
              if (Array.isArray(saved.routePts) && saved.routePts.length > 0) {
                setRoutePts(saved.routePts);
                lastPointRef.current =
                  saved.routePts[saved.routePts.length - 1] ?? null;
              }
              if (saved.heightCm >= 100) {
                heightRef.current = saved.heightCm;
                setHeightCm(saved.heightCm);
              }
              setIsRunning(true);
              startWebGpsAndWakeLock();
            }
          }
        } catch {
          // ignore corrupted storage
        }
      }
    },
    [bindNativeWalkListener, startWebGpsAndWakeLock]
  );

  useEffect(() => {
    let mounted = true;
    let removeResume: (() => void) | null = null;

    const timer = setTimeout(() => {
      if (!mounted) return;
      void hydrateWalk().then(async () => {
        if (!mounted) return;
        removeResume = await addAppResumeListener(() => {
          if (mounted) void hydrateWalk();
        });
      });
    }, 0);

    return () => {
      mounted = false;
      clearTimeout(timer);
      if (removeResume) removeResume();
      cleanupSensors();
    };
  }, [cleanupSensors, hydrateWalk]);

  // Persist active web session so nothing ever resets
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isRunning || usingNativeService) return;
    try {
      const payload: PersistedWebWalk = {
        isRunning: true,
        startTimeMs: startTimeMs || Date.now(),
        sessionSteps,
        gpsDistanceKm,
        routePts: routePts.slice(-300),
        heightCm,
        date: getLocalTodayStr(),
      };
      localStorage.setItem(
        ACTIVE_LIVE_WALK_STORAGE_KEY,
        JSON.stringify(payload)
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    isRunning,
    usingNativeService,
    startTimeMs,
    sessionSteps,
    gpsDistanceKm,
    routePts,
    heightCm,
  ]);

  // Elapsed timer anchored cleanly to startTimeMs
  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => {
      if (startTimeRef.current > 0) {
        setElapsedSeconds(
          Math.max(0, Math.floor((Date.now() - startTimeRef.current) / 1000))
        );
      } else {
        setElapsedSeconds((prev) => prev + 1);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [isRunning]);

  // Web fallback 3-step anti-fake-step motion detector (runs continuously whenever web session is active)
  useEffect(() => {
    if (!isRunning || usingNativeService || typeof window === "undefined") {
      return;
    }
    const handleMotion = createAdaptiveStepDetector((verifiedCount) => {
      if (!usingNativeRef.current) {
        setSessionSteps((s) => s + verifiedCount);
      }
    });
    window.addEventListener("devicemotion", handleMotion);
    return () => {
      window.removeEventListener("devicemotion", handleMotion);
    };
  }, [isRunning, usingNativeService]);

  const effectiveSteps = Math.max(
    sessionSteps,
    Math.round(gpsDistanceKm * 1312)
  );
  const displayDistanceKm =
    gpsDistanceKm >= 0.01
      ? gpsDistanceKm
      : computeStepDistanceKm(effectiveSteps, heightCm);

  const paceStr = useMemo(() => {
    if (displayDistanceKm < 0.04 || elapsedSeconds < 10) return "--:--";
    const minsPerKm = elapsedSeconds / 60 / displayDistanceKm;
    const m = Math.floor(minsPerKm);
    const s = Math.round((minsPerKm - m) * 60);
    return `${m}:${String(s === 60 ? 59 : s).padStart(2, "0")}/km`;
  }, [displayDistanceKm, elapsedSeconds]);

  const normalizedSvg = useMemo(
    () => normalizeWalkRoutePoints(routePts),
    [routePts]
  );

  const startWalk = useCallback(
    async (explicitHeightCm?: number | null) => {
      const targetHeight =
        explicitHeightCm && Number.isFinite(explicitHeightCm)
          ? Number(explicitHeightCm)
          : heightRef.current;
      heightRef.current = targetHeight;
      setHeightCm(targetHeight);

      setStatusNote(null);
      const now = Date.now();
      startTimeRef.current = now;
      setStartTimeMs(now);
      setElapsedSeconds(0);
      setSessionSteps(0);
      setGpsDistanceKm(0);
      setRoutePts([]);
      lastPointRef.current = null;
      lastFixTimeRef.current = 0;
      usingNativeRef.current = false;
      setUsingNativeService(false);
      cleanupSensors();
      setIsRunning(true);

      try {
        const native = await isCapacitorNative();
        if (native) {
          const started = await startNativeLiveWalk(targetHeight);
          if (started && started.active) {
            usingNativeRef.current = true;
            setUsingNativeService(true);
            const nativeStart = started.startedAtMs || now;
            startTimeRef.current = nativeStart;
            setStartTimeMs(nativeStart);
            await bindNativeWalkListener();
            setStatusNote(
              started.locationGranted
                ? "Running in background — safe to lock screen or switch tabs."
                : "Counting verified steps in background."
            );
            return;
          }
        }

        if (typeof window !== "undefined" && "DeviceMotionEvent" in window) {
          const DME = DeviceMotionEvent as unknown as {
            requestPermission?: () => Promise<"granted" | "denied">;
          };
          if (typeof DME.requestPermission === "function") {
            try {
              const perm = await DME.requestPermission();
              if (perm === "denied") {
                setStatusNote(
                  "Motion permission denied — tracking via GPS & timer."
                );
              }
            } catch {
              // ignore
            }
          }
        }

        startWebGpsAndWakeLock();
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Could not access GPS/motion permissions.";
        setStatusNote(msg);
      }
    },
    [bindNativeWalkListener, cleanupSensors, startWebGpsAndWakeLock]
  );

  const stopWalk = useCallback(
    async (
      onComplete?: (trackedSteps: number, syncedToToday: boolean) => void
    ) => {
      const wasNative = usingNativeRef.current;
      let finalSteps = effectiveSteps;
      let finalDistKm = displayDistanceKm;
      let finalDurationSec = elapsedSeconds;
      let finalPaceStr = paceStr;
      let finalNormalizedSvg = normalizedSvg;

      cleanupSensors();
      usingNativeRef.current = false;
      setUsingNativeService(false);
      setIsRunning(false);
      startTimeRef.current = 0;

      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem(ACTIVE_LIVE_WALK_STORAGE_KEY);
        } catch {
          // ignore
        }
      }

      if (wasNative) {
        const stopped = await stopNativeLiveWalk();
        if (stopped) {
          finalSteps = Math.max(
            stopped.steps,
            Math.round(stopped.distanceKm * 1312)
          );
          finalDistKm =
            stopped.distanceKm >= 0.01
              ? stopped.distanceKm
              : computeStepDistanceKm(finalSteps, heightRef.current);
          finalDurationSec = stopped.durationSec;
          finalPaceStr = stopped.paceStr || finalPaceStr;
          if (stopped.routePoints.length >= 2) {
            finalNormalizedSvg = normalizeWalkRoutePoints(
              stopped.routePoints.map(([lat, lng]) => ({ lat, lng }))
            );
          }
        }
      }

      if (finalNormalizedSvg.length >= 2) {
        const payload: SavedGpsRoute = {
          points: finalNormalizedSvg,
          distanceKm: Number(finalDistKm.toFixed(2)),
          durationSec: finalDurationSec,
          paceStr: finalPaceStr,
          steps: finalSteps,
          savedAt: new Date().toISOString(),
        };
        try {
          localStorage.setItem(LATEST_GPS_ROUTE_KEY, JSON.stringify(payload));
        } catch {
          // ignore
        }
      }

      if (finalSteps > 0) {
        onComplete?.(finalSteps, wasNative);
        setStatusNote(
          `Saved ${finalSteps.toLocaleString("en-IN")} verified steps (${finalDistKm.toFixed(2)} km).`
        );
      } else {
        setStatusNote("Session ended (no rhythmic walking detected).");
      }
    },
    [
      cleanupSensors,
      displayDistanceKm,
      effectiveSteps,
      elapsedSeconds,
      normalizedSvg,
      paceStr,
    ]
  );

  const value = useMemo<LiveWalkContextValue>(
    () => ({
      isRunning,
      usingNativeService,
      startTimeMs,
      elapsedSeconds,
      sessionSteps,
      effectiveSteps,
      gpsDistanceKm,
      displayDistanceKm,
      paceStr,
      routePts,
      normalizedSvg,
      statusNote,
      setPreferredHeightCm,
      startWalk,
      stopWalk,
    }),
    [
      isRunning,
      usingNativeService,
      startTimeMs,
      elapsedSeconds,
      sessionSteps,
      effectiveSteps,
      gpsDistanceKm,
      displayDistanceKm,
      paceStr,
      routePts,
      normalizedSvg,
      statusNote,
      setPreferredHeightCm,
      startWalk,
      stopWalk,
    ]
  );

  return (
    <LiveWalkContext.Provider value={value}>
      {children}
    </LiveWalkContext.Provider>
  );
}

export function useLiveWalk() {
  return useContext(LiveWalkContext);
}
