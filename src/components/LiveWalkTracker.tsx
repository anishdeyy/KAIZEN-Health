"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Navigation, Play, Square } from "lucide-react";
import {
  addNativeStepsListener,
  computeStepDistanceKm,
  createAdaptiveStepDetector,
  getNativeTodaySteps,
  requestNativeStepPermissions,
  startNativeBackgroundSteps,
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
  onStopAndSave: (trackedSteps: number) => void;
  heightCm?: number | null;
}

export function LiveWalkTracker({
  onStopAndSave,
  heightCm,
}: LiveWalkTrackerProps) {
  const [active, setActive] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sensorSteps, setSensorSteps] = useState(0);
  const [distanceKm, setDistanceKm] = useState(0);
  const [routePts, setRoutePts] = useState<LatLng[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const lastPointRef = useRef<LatLng | null>(null);
  const nativeStartStepsRef = useRef<number | null>(null);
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

  useEffect(() => {
    return () => {
      cleanupSensors();
    };
  }, [cleanupSensors]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  useEffect(() => {
    if (!active || typeof window === "undefined") return;

    const handleMotion = createAdaptiveStepDetector(() => {
      if (nativeStartStepsRef.current === null) {
        setSensorSteps((s) => s + 1);
      }
    });

    window.addEventListener("devicemotion", handleMotion);
    return () => {
      window.removeEventListener("devicemotion", handleMotion);
    };
  }, [active]);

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
    nativeStartStepsRef.current = null;
    cleanupSensors();

    // Activate HUD immediately so the button responds instantaneously on mobile tap
    setActive(true);

    try {
      // Request iOS 13+ motion permission inside direct user gesture if present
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

      // Prefer Android hardware Sensor.TYPE_STEP_COUNTER delta when running in APK
      try {
        let nativeSnapshot = await getNativeTodaySteps();
        if (nativeSnapshot) {
          const started = await startNativeBackgroundSteps();
          if (!started.started) {
            const granted = await requestNativeStepPermissions();
            if (granted) {
              await startNativeBackgroundSteps();
              nativeSnapshot = (await getNativeTodaySteps()) ?? nativeSnapshot;
            }
          }
          nativeStartStepsRef.current = nativeSnapshot.steps;
          const removeListener = await addNativeStepsListener((upd) => {
            if (nativeStartStepsRef.current !== null) {
              setSensorSteps(
                Math.max(0, upd.steps - nativeStartStepsRef.current)
              );
            }
          });
          if (removeListener) {
            nativeCleanupRef.current = removeListener;
          }
        }
      } catch {
        // Fallback to DeviceMotion adaptive detector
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

      // Start high-accuracy GPS watch
      if (typeof navigator !== "undefined" && "geolocation" in navigator) {
        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            const pt: LatLng = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            };
            const prev = lastPointRef.current;
            if (!prev) {
              lastPointRef.current = pt;
              setRoutePts([pt]);
              return;
            }
            const deltaKm = haversineKm(prev, pt);
            // Filter GPS jitter (<3m) and unrealistic jumps (>250m per tick)
            if (deltaKm >= 0.003 && deltaKm <= 0.25) {
              lastPointRef.current = pt;
              setDistanceKm((d) => d + deltaKm);
              setRoutePts((arr) => [...arr.slice(-300), pt]);
            }
          },
          (err) => {
            if (err.code === err.PERMISSION_DENIED) {
              setStatusNote(
                "GPS permission blocked — counting steps using motion sensors while open."
              );
            } else {
              setStatusNote(
                "Searching for GPS signal — counting steps automatically."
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

  function handleStopAndSave() {
    cleanupSensors();
    setActive(false);

    if (normalizedSvg.length >= 2) {
      const payload: SavedGpsRoute = {
        points: normalizedSvg,
        distanceKm: Number(displayDistanceKm.toFixed(2)),
        durationSec: elapsedSec,
        paceStr,
        steps: effectiveSteps,
        savedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(LATEST_GPS_ROUTE_KEY, JSON.stringify(payload));
      } catch {
        // ignore storage quota errors
      }
    }

    if (effectiveSteps > 0) {
      onStopAndSave(effectiveSteps);
      setStatusNote(
        `Saved +${effectiveSteps.toLocaleString("en-IN")} tracked steps (${displayDistanceKm.toFixed(2)} km).`
      );
    } else {
      setStatusNote("Session ended (no movement detected).");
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
            LIVE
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
            handleStopAndSave();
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
