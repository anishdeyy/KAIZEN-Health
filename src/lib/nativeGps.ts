import type {
  BackgroundGeolocationPlugin,
  CallbackError,
  Location,
} from "@capacitor-community/background-geolocation";
import type { GpsPoint } from "@/lib/gpsTracker";

export interface NativeGpsWatchHandle {
  mode: "native" | "web";
  stop: () => Promise<void>;
}

export interface StartGpsWatchOptions {
  onPoint: (point: GpsPoint) => void;
  onError: (message: string) => void;
}

/**
 * Checks safely whether KAIZEN is running inside a Capacitor Native shell (Android / iOS).
 */
export async function isCapacitorNative(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const { Capacitor } = await import("@capacitor/core");
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

/**
 * Hybrid Native/Web GPS tracker:
 * - On Native Android APK: dynamically attaches `@capacitor-community/background-geolocation`
 *   foreground service so routes keep recording even with the screen locked.
 * - On Web Browser: falls back to `navigator.geolocation.watchPosition` + optional `wakeLock`.
 */
export async function startHybridGpsWatch({
  onPoint,
  onError,
}: StartGpsWatchOptions): Promise<NativeGpsWatchHandle | null> {
  const native = await isCapacitorNative();

  if (native) {
    try {
      const { registerPlugin } = await import("@capacitor/core");
      const BackgroundGeolocation =
        registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

      const watcherId = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: "KAIZEN Tracking",
          backgroundMessage: "Recording your route in background",
          requestPermissions: true,
          stale: false,
          distanceFilter: 5,
        },
        (position?: Location, error?: CallbackError) => {
          if (error) {
            if (error.code === "NOT_AUTHORIZED") {
              onError(
                "Location permission denied. Enable Always / While Using App location in Android Settings to track routes."
              );
              return;
            }
            onError(
              error.message ||
                "Searching for GPS signal — step outdoors for a stronger lock."
            );
            return;
          }
          if (!position) return;
          onPoint({
            lat: position.latitude,
            lng: position.longitude,
            timestamp: position.time || Date.now(),
            accuracy: Number(position.accuracy || 0),
          });
        }
      );

      return {
        mode: "native",
        stop: async () => {
          try {
            await BackgroundGeolocation.removeWatcher({ id: watcherId });
          } catch {
            // Ignore cleanup failure when service already stopped
          }
        },
      };
    } catch {
      // Fall through cleanly to browser geolocation if native plugin unavailable
    }
  }

  if (typeof navigator === "undefined" || !navigator.geolocation) {
    onError("GPS is not supported in this browser.");
    return null;
  }

  let wakeLock: WakeLockSentinel | null = null;
  try {
    if ("wakeLock" in navigator && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
    }
  } catch {
    // Optional API; continue cleanly
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      onPoint({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        timestamp: pos.timestamp || Date.now(),
        accuracy: Number(pos.coords.accuracy || 0),
      });
    },
    (err) => {
      onError(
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

  return {
    mode: "web",
    stop: async () => {
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
      if (wakeLock) {
        await wakeLock.release().catch(() => undefined);
        wakeLock = null;
      }
    },
  };
}
