"use client";

import { useEffect } from "react";
import { MapPin, Navigation, Pause, Play, Square } from "lucide-react";
import {
  formatWalkDuration,
  LATEST_GPS_ROUTE_KEY,
  useLiveWalk,
  type SavedGpsRoute,
} from "@/components/LiveWalkProvider";
import { formatShortWalkDistance } from "@/lib/nativeSteps";

export { LATEST_GPS_ROUTE_KEY, type SavedGpsRoute };

interface LiveWalkTrackerProps {
  onStopAndSave: (trackedSteps: number, syncedToToday?: boolean) => void;
  heightCm?: number | null;
}

export function LiveWalkTracker({
  onStopAndSave,
  heightCm,
}: LiveWalkTrackerProps) {
  const {
    isRunning,
    isPaused,
    usingNativeService,
    gpsEnabled,
    gpsLocked,
    elapsedSeconds,
    effectiveSteps,
    displayDistanceKm,
    paceStr,
    normalizedSvg,
    statusNote,
    setPreferredHeightCm,
    toggleGpsTracking,
    startWalk,
    pauseWalk,
    resumeWalk,
    stopWalk,
  } = useLiveWalk();

  useEffect(() => {
    setPreferredHeightCm(heightCm);
  }, [heightCm, setPreferredHeightCm]);

  const gpsStatusLabel =
    gpsEnabled && gpsLocked ? "GPS Locked" : "Indoor · Step Distance";

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="relative z-10 mt-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Navigation className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Live Walk / Run
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {isRunning && (
            <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
              {isPaused
                ? "PAUSED"
                : usingNativeService
                  ? "LOCK-SCREEN ACTIVE"
                  : "LIVE"}
            </span>
          )}
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              gpsEnabled && gpsLocked
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
            }`}
          >
            {gpsStatusLabel}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void toggleGpsTracking();
            }}
            aria-label={gpsEnabled ? "Turn GPS tracking off" : "Turn GPS tracking on"}
            title={gpsEnabled ? "GPS On (tap to pause GPS)" : "GPS Off (tap to enable GPS)"}
            className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-colors ${
              gpsEnabled && gpsLocked
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-400"
                : gpsEnabled
                  ? "border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[var(--accent)]"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!isRunning ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void startWalk(heightCm);
          }}
          className="dm-btn-primary relative z-10 mt-3 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold shadow-sm"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Start Live Walk / Run</span>
        </button>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void (isPaused ? resumeWalk() : pauseWalk());
            }}
            className="relative z-10 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-bold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
          >
            {isPaused ? (
              <>
                <Play className="h-4 w-4 fill-current text-[var(--accent)]" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-4 w-4" />
                <span>Pause</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void stopWalk((steps, synced) => onStopAndSave(steps, synced));
            }}
            className="relative z-10 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[var(--coral)] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
          >
            <Square className="h-4 w-4 fill-current" />
            <span>Stop &amp; Save</span>
          </button>
        </div>
      )}

      {isRunning && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-page)] p-3">
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Time
              </p>
              <p className="text-sm font-bold text-[var(--accent)]">
                {formatWalkDuration(elapsedSeconds)}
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
                {formatShortWalkDistance(displayDistanceKm)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Pace
              </p>
              <p className="text-sm font-bold">{paceStr}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void toggleGpsTracking();
            }}
            aria-label="Toggle GPS route tracking"
            title={
              gpsEnabled
                ? gpsLocked
                  ? "GPS Locked (tap to pause GPS)"
                  : "Searching for GPS (tap to toggle)"
                : "GPS Off (tap to enable)"
            }
            className={`flex h-12 w-16 shrink-0 cursor-pointer items-center justify-center rounded-lg border p-1 transition-colors ${
              gpsEnabled && gpsLocked
                ? "border-emerald-500/40 bg-[var(--bg-card)]"
                : "border-[var(--border-card)] bg-[var(--bg-card)] hover:border-[var(--accent)]"
            }`}
          >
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
              <MapPin
                className={`h-4 w-4 ${
                  gpsEnabled
                    ? "animate-pulse text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
                }`}
              />
            )}
          </button>
        </div>
      )}

      {statusNote && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">{statusNote}</p>
      )}
    </div>
  );
}
