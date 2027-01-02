"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Navigation, Play, Square } from "lucide-react";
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

export interface SavedGpsRoute {
  points: Array<[number, number]>; // Normalized [0..1, 0..1]
  distanceKm: number;
  durationSec: number;
  paceStr: string;
  steps: number;
  savedAt: string;
}

interface LatLng {
  lat: number;
  lng: number;
}

function haversineKm(a: LatLng, b: LatLng): number {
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

function formatDuration(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function normalizeRoutePoints(pts: LatLng[]): Array<[number, number]> {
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

interface LiveWalkTrackerProps {
  onStopAndSave: (trackedSteps: number, syncedToToday?: boolean) => void;
  heightCm?: number | null;
}

export function LiveWalkTracker({
  onStopAndSave,
  heightCm,
}: LiveWalkTrackerProps) {
  const [active, setActive] = useState(false);
  const [usingNativeService, setUsingNativeService] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sensorSteps, setSensorSteps] = useState(0);
  const [distanceKm, setDistanceKm] = useState(0);
  const [routePts, setRoutePts] = useState<LatLng[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const lastPointRef = useRef<LatLng | null>(null);
  const lastFixTimeRef = useRef<number>(0);
  const usingNativeWalkRef = useRef(false);
  const nativeStartMsRef = useRef<number>(0);
  const nativeCleanupRef = useRef<(() => void) | null>(null);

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
      if (!usingNativeWalkRef.current) return;
      if (typeof upd.walkSteps === "number") {
        setSensorSteps(upd.walkSteps);
      }
      if (typeof upd.walkDistanceKm === "number") {
        setDistanceKm(upd.walkDistanceKm);
      }
      if (typeof upd.walkDurationSec === "number") {
        setElapsedSec(upd.walkDurationSec);
      }
      if (Array.isArray(upd.walkRoutePoints) && upd.walkRoutePoints.length > 0) {
        setRoutePts(
          upd.walkRoutePoints.map(([lat, lng]) => ({ lat, lng }))
        );
      }
    });
    if (removeListener) {
      nativeCleanupRef.current = removeListener;
    }
  }, []);

  const hydrateFromNativeState = useCallback(
    async (snap?: LiveWalkNativeState | null) => {
      const state = snap ?? (await getNativeLiveWalkState());
      if (!state || !state.active) return;

      usingNativeWalkRef.current = true;
      setUsingNativeService(true);
      nativeStartMsRef.current = state.startedAtMs || Date.now();
      setActive(true);
      setSensorSteps(state.steps);
      setDistanceKm(state.distanceKm);
      setElapsedSec(state.durationSec);
      if (state.routePoints.length > 0) {
        setRoutePts(state.routePoints.map(([lat, lng]) => ({ lat, lng })));
      }
      await bindNativeWalkListener();
    },
    [bindNativeWalkListener]
  );

  useEffect(() => {
    let mounted = true;
    let removeResume: (() => void) | null = null;

    void isCapacitorNative().then(async (native) => {
      if (!mounted || !native) return;
      await hydrateFromNativeState();
      removeResume = await addAppResumeListener(() => {
        if (mounted) {
          void hydrateFromNativeState();
        }
      });
    });

    return () => {
      mounted = false;
      if (removeResume) removeResume();
      cleanupSensors();
    };
  }, [cleanupSensors, hydrateFromNativeState]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      if (usingNativeWalkRef.current && nativeStartMsRef.current > 0) {
        setElapsedSec(
          Math.max(
            0,
            Math.floor((Date.now() - nativeStartMsRef.current) / 1000)
          )
        );
      } else {
        setElapsedSec((prev) => prev + 1);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  // Web fallback: 4-layer anti-fake-step motion detector
  useEffect(() => {
    if (!active || usingNativeService || typeof window === "undefined") return;

    const handleMotion = createAdaptiveStepDetector((verifiedCount) => {
      if (!usingNativeWalkRef.current) {
        setSensorSteps((s) => s + verifiedCount);
      }
    });

    window.addEventListener("devicemotion", handleMotion);
    return () => {
      window.removeEventListener("devicemotion", handleMotion);
    };
  }, [active, usingNativeService]);

  const effectiveSteps = Math.max(sensorSteps, Math.round(distanceKm * 1312));
  const displayDistanceKm =
    distanceKm >= 0.01
      ? distanceKm
      : computeStepDistanceKm(effectiveSteps, heightCm);
  const paceStr = useMemo(() => {
    if (displayDistanceKm < 0.04 || elapsedSec < 10) return "--:--";
    const minsPerKm = elapsedSec / 60 / displayDistanceKm;
    const m = Math.floor(minsPerKm);
    const s = Math.round((minsPerKm - m) * 60);
    return `${m}:${String(s === 60 ? 59 : s).padStart(2, "0")}/km`;
  }, [displayDistanceKm, elapsedSec]);

  const normalizedSvg = useMemo(
    () => normalizeRoutePoints(routePts),
    [routePts]
  );

  async function handleStart() {
    setStatusNote(null);
    setElapsedSec(0);
    setSensorSteps(0);
    setDistanceKm(0);
    setRoutePts([]);
    lastPointRef.current = null;
    lastFixTimeRef.current = 0;
    usingNativeWalkRef.current = false;
    setUsingNativeService(false);
    cleanupSensors();

    // Activate HUD immediately for crisp mobile feedback
    setActive(true);

    try {
      const native = await isCapacitorNative();
      if (native) {
        const started = await startNativeLiveWalk(heightCm);
        if (started && started.active) {
          usingNativeWalkRef.current = true;
          setUsingNativeService(true);
          nativeStartMsRef.current = started.startedAtMs || Date.now();
          await bindNativeWalkListener();
          setStatusNote(
            started.locationGranted
              ? "Running in background — safe to lock screen or switch apps."
              : "Counting verified steps in background (location permission optional for indoor walks)."
          );
          return;
        }
      }

      // Web fallback: request iOS 13+ motion permission inside direct user gesture if present
      if (typeof window !== "undefined" && "DeviceMotionEvent" in window) {
        const DME = DeviceMotionEvent as unknown as {
          requestPermission?: () => Promise<"granted" | "denied">;
        };
        if (typeof DME.requestPermission === "function") {
          try {
            const res = await DME.requestPermission();
            if (res === "denied") {
              setStatusNote(
                "Motion sensor permission denied — tracking via GPS/timer."
              );
            }
          } catch {
            // Fallback to GPS distance steps cleanly
          }
        }
      }

      // Request Screen Wake Lock if supported
      if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
        try {
          const wl = await (
            navigator as unknown as {
              wakeLock: {
                request: (
                  t: "screen"
                ) => Promise<{ release: () => Promise<void> }>;
              };
            }
          ).wakeLock.request("screen");
          wakeLockRef.current = wl;
        } catch {
          // Wake lock optional
        }
      }

      // High-accuracy web GPS watch filtering coarse accuracy (>25m) & stationary drift (<0.35 m/s)
      if (typeof navigator !== "undefined" && "geolocation" in navigator) {
        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            const acc = pos.coords.accuracy;
            const speed = pos.coords.speed;
            if (!Number.isFinite(acc) || acc > 25) {
              return;
            }
            if (speed !== null && Number.isFinite(speed) && speed < 0.35) {
              return;
            }
            const pt: LatLng = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            };
            const nowMs = pos.timestamp || Date.now();
            const prev = lastPointRef.current;
            if (!prev) {
              lastPointRef.current = pt;
              lastFixTimeRef.current = nowMs;
              setRoutePts([pt]);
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
              setDistanceKm((d) => d + deltaKm);
              setRoutePts((arr) => [...arr.slice(-300), pt]);
            }
          },
          (err) => {
            if (err.code === err.PERMISSION_DENIED) {
              setStatusNote(
                "GPS permission blocked — counting verified steps while browser stays open."
              );
            } else {
              setStatusNote(
                "Searching for GPS signal — indoor distance calculated from stride length."
              );
            }
          },
          {
            enableHighAccuracy: true,
            maximumAge: 2000,
            timeout: 10000,
          }
        );
      } else {
        setStatusNote("GPS unavailable — tracking elapsed time & motion steps.");
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Could not access GPS/motion permissions.";
      setStatusNote(msg);
    }
  }

  async function handleStopAndSave() {
    const wasNative = usingNativeWalkRef.current;
    let finalSteps = effectiveSteps;
    let finalDistKm = displayDistanceKm;
    let finalDurationSec = elapsedSec;
    let finalPaceStr = paceStr;
    let finalNormalizedSvg = normalizedSvg;

    cleanupSensors();
    usingNativeWalkRef.current = false;
    setUsingNativeService(false);
    setActive(false);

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
            : computeStepDistanceKm(finalSteps, heightCm);
        finalDurationSec = stopped.durationSec;
        finalPaceStr = stopped.paceStr || finalPaceStr;
        if (stopped.routePoints.length >= 2) {
          finalNormalizedSvg = normalizeRoutePoints(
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
        // ignore storage quota errors
      }
    }

    if (finalSteps > 0) {
      onStopAndSave(finalSteps, wasNative);
      setStatusNote(
        `Saved ${finalSteps.toLocaleString("en-IN")} verified steps (${finalDistKm.toFixed(2)} km).`
      );
    } else {
      setStatusNote("Session ended (no rhythmic walking detected).");
    }
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="relative z-10 mt-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Navigation className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Live Walk / Run
          </span>
        </div>
        {active && (
          <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
            {usingNativeService ? "24/7 BACKGROUND ACTIVE" : "LIVE"}
          </span>
        )}
      </div>

      {!active ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void handleStart();
          }}
          className="dm-btn-primary relative z-10 mt-3 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold shadow-sm"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Start Live Walk / Run</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void handleStopAndSave();
          }}
          className="relative z-10 mt-3 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[var(--coral)] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
        >
          <Square className="h-4 w-4 fill-current" />
          <span>Stop &amp; Save</span>
        </button>
      )}

      {active && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-page)] p-3">
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Time
              </p>
              <p className="text-sm font-bold text-[var(--accent)]">
                {formatDuration(elapsedSec)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Steps
              </p>
              <p className="text-sm font-bold">
                {effectiveSteps.toLocaleString("en-IN")}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Distance
              </p>
              <p className="text-sm font-bold">
                {displayDistanceKm.toFixed(2)} km
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Pace
              </p>
              <p className="text-sm font-bold">{paceStr}</p>
            </div>
          </div>

          <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-[var(--border-card)] bg-[var(--bg-card)] p-1">
            {normalizedSvg.length >= 2 ? (
              <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={normalizedSvg
                    .map(([x, y]) => `${x * 86 + 7},${y * 86 + 7}`)
                    .join(" ")}
                />
              </svg>
            ) : (
              <MapPin className="h-4 w-4 animate-pulse text-[var(--accent)]" />
            )}
          </div>
        </div>
      )}

      {statusNote && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">{statusNote}</p>
      )}
    </div>
  );
}
