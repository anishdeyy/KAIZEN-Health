"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bike,
  CheckCircle2,
  Footprints,
  MapPin,
  Pause,
  Play,
  Share2,
  Square,
  Zap,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeUUID } from "@/lib/uuid";
import { saveStepsOfflineFirst, saveWorkoutOfflineFirst } from "@/lib/sync";
import { getDb, type OfflineWorkoutLog } from "@/lib/db";
import { recordCommunityMilestone } from "@/lib/communityClub";
import {
  computeAvgPaceDisplay,
  computeMetCalories,
  computeTotalDistanceKm,
  encodeRoutePoints,
  estimateStepsFromOutdoor,
  formatMovingTime,
  getOutdoorTitle,
  type GpsPoint,
  type OutdoorActivityKind,
} from "@/lib/gpsTracker";
import { RouteMap } from "@/components/RouteMap";
import { ShareCardModal, type StoryShareData } from "@/components/ShareCardModal";
import { useThemeMode } from "@/components/ThemeToggle";

interface OutdoorTrackViewProps {
  supabase: SupabaseClient;
  userId: string;
  selectedDate: string;
  weightKg: number;
  onWorkoutLogged: (saved: OfflineWorkoutLog) => void;
}

const ACTIVITIES: Array<{
  id: OutdoorActivityKind;
  label: string;
  icon: typeof Footprints;
}> = [
  { id: "walk", label: "Walk", icon: Footprints },
  { id: "run", label: "Run", icon: Zap },
  { id: "cycle", label: "Cycle", icon: Bike },
];

export function OutdoorTrackView({
  supabase,
  userId,
  selectedDate,
  weightKg,
  onWorkoutLogged,
}: OutdoorTrackViewProps) {
  const theme = useThemeMode();
  const isLight = theme === "light";

  const [kind, setKind] = useState<OutdoorActivityKind>("run");
  const [status, setStatus] = useState<"idle" | "recording" | "paused">("idle");
  const [points, setPoints] = useState<GpsPoint[]>([]);
  const [movingSec, setMovingSec] = useState(0);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [storyOpen, setStoryOpen] = useState(false);
  const [completedStory, setCompletedStory] = useState<StoryShareData | null>(
    null
  );

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const stopGpsAndWakeLock = useCallback(() => {
    if (
      typeof navigator !== "undefined" &&
      navigator.geolocation &&
      watchIdRef.current !== null
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopGpsAndWakeLock();
  }, [stopGpsAndWakeLock]);

  // Moving timer tick while recording
  useEffect(() => {
    if (status !== "recording") return;
    const interval = setInterval(() => {
      setMovingSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [status]);

  const startTracking = async () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("GPS is not supported in this browser.");
      return;
    }
    setGpsError(null);
    setSavedNotice(null);
    setCompletedStory(null);

    if (status === "idle") {
      setPoints([]);
      setMovingSec(0);
    }
    statusRef.current = "recording";
    setStatus("recording");

    // Request Screen Wake Lock so phone stays awake on handle-bars / arm
    try {
      if ("wakeLock" in navigator && navigator.wakeLock) {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      }
    } catch {
      // Optional API; continue cleanly
    }

    if (watchIdRef.current === null) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = Number(pos.coords.accuracy || 0);
          setAccuracyMeters(Math.round(acc));
          // Filter noisy GPS jumps (>50m accuracy)
          if (acc > 50) return;
          if (statusRef.current !== "recording") return;

          const nextPoint: GpsPoint = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            timestamp: pos.timestamp || Date.now(),
            accuracy: acc,
          };

          setPoints((prev) => {
            if (prev.length === 0) return [nextPoint];
            const last = prev[prev.length - 1];
            // Deduplicate identical consecutive coords
            if (
              Math.abs(last.lat - nextPoint.lat) < 0.00001 &&
              Math.abs(last.lng - nextPoint.lng) < 0.00001
            ) {
              return prev;
            }
            return [...prev, nextPoint];
          });
        },
        (err) => {
          setGpsError(
            err.code === 1
              ? "Location permission denied. Allow GPS access to record your route."
              : "Searching for GPS signal — step outdoors for a stronger lock."
          );
        },
        {
          enableHighAccuracy: true,
          maximumAge: 2000,
          timeout: 15000,
        }
      );
    }
  };

  const pauseTracking = () => {
    statusRef.current = "paused";
    setStatus("paused");
  };

  const resumeTracking = () => {
    void startTracking();
  };

  const distanceKm = useMemo(() => computeTotalDistanceKm(points), [points]);
  const { paceDisplay, speedKmh } = useMemo(
    () => computeAvgPaceDisplay(kind, distanceKm, movingSec),
    [kind, distanceKm, movingSec]
  );
  const caloriesKcal = useMemo(
    () => computeMetCalories(kind, weightKg, movingSec, speedKmh),
    [kind, weightKg, movingSec, speedKmh]
  );
  const estimatedSteps = useMemo(
    () => estimateStepsFromOutdoor(kind, distanceKm, movingSec),
    [kind, distanceKm, movingSec]
  );
  const durationDisplay = useMemo(
    () => formatMovingTime(movingSec),
    [movingSec]
  );

  async function handleFinishAndSave() {
    if (saving) return;
    stopGpsAndWakeLock();
    statusRef.current = "idle";
    setStatus("idle");

    if (movingSec < 5 && points.length < 2) {
      setGpsError("Track at least a few seconds before saving.");
      return;
    }

    setSaving(true);
    setGpsError(null);
    const title = getOutdoorTitle(kind);
    const encodedRoute = encodeRoutePoints(points);

    try {
      const savedWorkout = await saveWorkoutOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: selectedDate,
        exercise_id: `gps_${kind}:${encodedRoute}`.slice(0, 2000),
        exercise_name: `${title} · ${distanceKm.toFixed(2)} km (${paceDisplay})`,
        muscle_group: "Cardio",
        equipment: kind,
        sets: 1,
        reps: Math.max(1, Math.round(movingSec / 60)),
        weight_kg: Number(distanceKm.toFixed(2)),
        estimated_kcal: Math.max(5, caloriesKcal),
        created_at: new Date().toISOString(),
      });
      onWorkoutLogged(savedWorkout);

      // Add estimated steps into today's step_logs when walk/run
      if (estimatedSteps > 0) {
        const db = getDb();
        let currentStepRow:
          | {
              id: string;
              steps: number;
              weight_kg: number | null;
              water_ml?: number;
            }
          | undefined;
        if (db) {
          currentStepRow = await db.step_logs
            .where("[user_id+log_date]")
            .equals([userId, selectedDate])
            .first();
        }
        const nextSteps = (currentStepRow?.steps ?? 0) + estimatedSteps;
        await saveStepsOfflineFirst(supabase, {
          id: currentStepRow?.id ?? safeUUID(),
          user_id: userId,
          log_date: selectedDate,
          steps: nextSteps,
          weight_kg: currentStepRow?.weight_kg ?? weightKg,
          water_ml: currentStepRow?.water_ml ?? 0,
        });
      }

      // Publish milestone (+25 XP) to community_activities if share_activity = true
      void recordCommunityMilestone({
        supabase,
        userId,
        dateStr: selectedDate,
        activityType: "workout",
        title: `${title} · ${distanceKm.toFixed(2)} km`,
        subtitle: `+25 XP · ${paceDisplay} · ${caloriesKcal} kcal`,
        xpEarned: 25,
      });

      const storyPayload: StoryShareData = {
        mode: "gps",
        title,
        subtitle: selectedDate,
        distanceKm,
        paceDisplay,
        durationDisplay,
        caloriesKcal,
        routePoints: points.map((p) => ({ lat: p.lat, lng: p.lng })),
      };
      setCompletedStory(storyPayload);
      setSavedNotice(
        `Saved ${title}: ${distanceKm.toFixed(2)} km · ${caloriesKcal} kcal${
          estimatedSteps > 0 ? ` · +${estimatedSteps.toLocaleString("en-IN")} steps` : ""
        }`
      );
      setStoryOpen(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-5 space-y-5">
      {/* Activity Selector + GPS Lock Status */}
      <div className="dm-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1">
          {ACTIVITIES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={status !== "idle"}
              onClick={() => setKind(id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                kind === id
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span>
            {status === "recording"
              ? accuracyMeters !== null
                ? `GPS Locked (±${accuracyMeters}m)`
                : "Acquiring GPS..."
              : status === "paused"
                ? "Tracking Paused"
                : "Ready for Outdoor Track"}
          </span>
        </div>
      </div>

      {gpsError && (
        <div className="rounded-2xl border border-[var(--coral)]/50 bg-[var(--bg-card)] px-4 py-2.5 text-xs text-[var(--coral)]">
          {gpsError}
        </div>
      )}

      {savedNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--accent)]/50 bg-[var(--bg-card)] px-4 py-3 text-xs font-medium text-[var(--accent)]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {savedNotice}
          </span>
          {completedStory && (
            <button
              type="button"
              onClick={() => setStoryOpen(true)}
              className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share Story Card</span>
            </button>
          )}
        </div>
      )}

      {/* MapLibre Live Vector Map + Strava-Style HUD */}
      <div className="dm-card space-y-5 p-5">
        <RouteMap points={points} isLightTheme={isLight} />

        {/* Live 4-Metric Strava HUD */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Distance
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-[var(--accent)]">
              {distanceKm.toFixed(2)}{" "}
              <span className="text-xs font-semibold">km</span>
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Moving Time
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">
              {durationDisplay}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {kind === "cycle" ? "Avg Speed" : "Avg Pace"}
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">
              {paceDisplay}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Calories Burned
            </p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-[var(--accent)]">
              {caloriesKcal}{" "}
              <span className="text-xs font-semibold">kcal</span>
            </p>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {status === "idle" ? (
            <button
              type="button"
              onClick={() => void startTracking()}
              className="dm-btn-primary inline-flex min-w-[180px] items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-bold"
            >
              <Play className="h-4 w-4" />
              <span>Start {getOutdoorTitle(kind)}</span>
            </button>
          ) : (
            <>
              {status === "recording" ? (
                <button
                  type="button"
                  onClick={pauseTracking}
                  className="inline-flex min-w-[140px] items-center justify-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-5 py-3.5 text-sm font-semibold hover:border-[var(--accent)]"
                >
                  <Pause className="h-4 w-4 text-[var(--accent)]" />
                  <span>Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resumeTracking}
                  className="inline-flex min-w-[140px] items-center justify-center gap-2 rounded-full border border-[var(--accent)] bg-[var(--bg-page)] px-5 py-3.5 text-sm font-semibold text-[var(--accent)]"
                >
                  <Play className="h-4 w-4" />
                  <span>Resume</span>
                </button>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinishAndSave()}
                className="dm-btn-primary inline-flex min-w-[170px] items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-bold"
              >
                <Square className="h-4 w-4" />
                <span>{saving ? "Saving..." : "Finish & Save"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {completedStory && (
        <ShareCardModal
          open={storyOpen}
          onClose={() => setStoryOpen(false)}
          data={completedStory}
          isLightTheme={isLight}
        />
      )}
    </div>
  );
}
