import type { PluginListenerHandle } from "@capacitor/core";
import { isCapacitorNative } from "@/lib/nativeGps";

export interface NativeStepStatus {
  isNative: boolean;
  granted: boolean;
  hasSensor: boolean;
  tracking: boolean;
  steps: number;
  date: string;
}

interface NativeStepCounterPlugin {
  requestPermissions(): Promise<{
    granted?: boolean;
    activity?: string;
    notifications?: string;
  }>;
  getStatus(): Promise<{
    granted?: boolean;
    notificationsGranted?: boolean;
    hasSensor?: boolean;
    tracking?: boolean;
    steps?: number;
    date?: string;
  }>;
  getTodaySteps(): Promise<{
    steps?: number;
    date?: string;
    tracking?: boolean;
    hasSensor?: boolean;
    granted?: boolean;
  }>;
  startBackgroundTracking(): Promise<{
    started?: boolean;
    steps?: number;
    date?: string;
  }>;
  stopBackgroundTracking(): Promise<{
    stopped?: boolean;
  }>;
  addListener(
    eventName: "stepsUpdated",
    listenerFunc: (data: { steps: number; date: string }) => void
  ): Promise<PluginListenerHandle>;
}

async function getNativeStepPlugin(): Promise<NativeStepCounterPlugin | null> {
  const native = await isCapacitorNative();
  if (!native) return null;
  try {
    const { registerPlugin } = await import("@capacitor/core");
    return registerPlugin<NativeStepCounterPlugin>("NativeStepCounter");
  } catch {
    return null;
  }
}

export async function getNativeStepStatus(): Promise<NativeStepStatus> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) {
    return {
      isNative: false,
      granted: false,
      hasSensor: false,
      tracking: false,
      steps: 0,
      date: "",
    };
  }
  try {
    const res = await plugin.getStatus();
    return {
      isNative: true,
      granted: Boolean(res.granted),
      hasSensor: Boolean(res.hasSensor),
      tracking: Boolean(res.tracking),
      steps: Math.max(0, Number(res.steps || 0)),
      date: String(res.date || ""),
    };
  } catch {
    return {
      isNative: true,
      granted: false,
      hasSensor: false,
      tracking: false,
      steps: 0,
      date: "",
    };
  }
}

export async function requestNativeStepPermissions(): Promise<boolean> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return false;
  try {
    const res = await plugin.requestPermissions();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function getNativeTodaySteps(): Promise<{
  steps: number;
  date: string;
} | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.getTodaySteps();
    return {
      steps: Math.max(0, Number(res.steps || 0)),
      date: String(res.date || ""),
    };
  } catch {
    return null;
  }
}

export async function startNativeBackgroundSteps(): Promise<{
  started: boolean;
  steps: number;
  date: string;
}> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return { started: false, steps: 0, date: "" };
  try {
    const res = await plugin.startBackgroundTracking();
    return {
      started: Boolean(res.started),
      steps: Math.max(0, Number(res.steps || 0)),
      date: String(res.date || ""),
    };
  } catch {
    return { started: false, steps: 0, date: "" };
  }
}

export async function stopNativeBackgroundSteps(): Promise<void> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return;
  try {
    await plugin.stopBackgroundTracking();
  } catch {
    // Ignore stop error cleanly
  }
}

export async function addNativeStepsListener(
  onUpdate: (data: { steps: number; date: string }) => void
): Promise<(() => void) | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const handle = await plugin.addListener("stepsUpdated", (data) => {
      if (data && typeof data.steps === "number") {
        onUpdate({
          steps: Math.max(0, Math.round(data.steps)),
          date: String(data.date || ""),
        });
      }
    });
    return () => {
      void handle.remove().catch(() => undefined);
    };
  } catch {
    return null;
  }
}

export async function addAppResumeListener(
  onResume: () => void
): Promise<(() => void) | null> {
  const native = await isCapacitorNative();
  if (!native) return null;
  try {
    const { App } = await import("@capacitor/app");
    const handle = await App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) {
        onResume();
      }
    });
    return () => {
      void handle.remove().catch(() => undefined);
    };
  } catch {
    return null;
  }
}

export type StepTrackingSource = "health_connect" | "hardware_sensor" | "none";

export interface HealthConnectStatus {
  available: boolean;
  authorized: boolean;
}

export interface HealthConnectTodayData {
  steps: number;
  distanceKm: number;
  activeKcal: number;
  date: string;
}

export interface HybridStepSyncResult {
  isNative: boolean;
  source: StepTrackingSource;
  healthConnectAvailable: boolean;
  healthConnectAuthorized: boolean;
  hardwareHasSensor: boolean;
  hardwareGranted: boolean;
  hardwareTracking: boolean;
  steps: number;
  distanceKm: number | null;
  activeKcal: number | null;
  date: string;
}

function getLocalTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function getHealthPlugin() {
  const native = await isCapacitorNative();
  if (!native) return null;
  try {
    const mod = await import("@capgo/capacitor-health");
    return mod.Health;
  } catch {
    return null;
  }
}

export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  const health = await getHealthPlugin();
  if (!health) return { available: false, authorized: false };
  try {
    const avail = await health.isAvailable();
    if (!avail.available) {
      return { available: false, authorized: false };
    }
    const auth = await health.checkAuthorization({
      read: ["steps", "distance", "calories"],
    });
    const authorized = Array.isArray(auth.readAuthorized)
      ? auth.readAuthorized.includes("steps")
      : false;
    return { available: true, authorized };
  } catch {
    return { available: false, authorized: false };
  }
}

export async function readTodayHealthConnectData(): Promise<HealthConnectTodayData | null> {
  const health = await getHealthPlugin();
  if (!health) return null;

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const now = new Date();
  const startDate = start.toISOString();
  const endDate = now.toISOString();
  const date = getLocalTodayIsoDate();

  try {
    const [stepsRes, distRes, calRes] = await Promise.allSettled([
      health.queryAggregated({
        dataType: "steps",
        startDate,
        endDate,
        bucket: "day",
        aggregation: "sum",
      }),
      health.queryAggregated({
        dataType: "distance",
        startDate,
        endDate,
        bucket: "day",
        aggregation: "sum",
      }),
      health.queryAggregated({
        dataType: "calories",
        startDate,
        endDate,
        bucket: "day",
        aggregation: "sum",
      }),
    ]);

    const sumSamples = (
      settled: PromiseSettledResult<{
        samples?: Array<{ value?: number }>;
      }>
    ): number => {
      if (settled.status !== "fulfilled" || !Array.isArray(settled.value?.samples)) {
        return 0;
      }
      return settled.value.samples.reduce(
        (acc, s) => acc + (Number.isFinite(Number(s?.value)) ? Number(s.value) : 0),
        0
      );
    };

    const steps = Math.max(0, Math.round(sumSamples(stepsRes)));
    const distanceMeters = Math.max(0, sumSamples(distRes));
    const activeKcal = Math.max(0, Math.round(sumSamples(calRes)));

    return {
      steps,
      distanceKm: Number((distanceMeters / 1000).toFixed(2)),
      activeKcal,
      date,
    };
  } catch {
    return null;
  }
}

export async function connectHealthConnect(): Promise<{
  authorized: boolean;
  available: boolean;
  steps: number;
  distanceKm: number;
  activeKcal: number;
  date: string;
}> {
  const health = await getHealthPlugin();
  const today = getLocalTodayIsoDate();
  if (!health) {
    return {
      authorized: false,
      available: false,
      steps: 0,
      distanceKm: 0,
      activeKcal: 0,
      date: today,
    };
  }

  try {
    const avail = await health.isAvailable();
    if (!avail.available) {
      return {
        authorized: false,
        available: false,
        steps: 0,
        distanceKm: 0,
        activeKcal: 0,
        date: today,
      };
    }

    const auth = await health.requestAuthorization({
      read: ["steps", "distance", "calories"],
    });
    const authorized = Array.isArray(auth.readAuthorized)
      ? auth.readAuthorized.includes("steps")
      : false;

    if (!authorized) {
      return {
        authorized: false,
        available: true,
        steps: 0,
        distanceKm: 0,
        activeKcal: 0,
        date: today,
      };
    }

    const data = await readTodayHealthConnectData();
    return {
      authorized: true,
      available: true,
      steps: data?.steps ?? 0,
      distanceKm: data?.distanceKm ?? 0,
      activeKcal: data?.activeKcal ?? 0,
      date: data?.date ?? today,
    };
  } catch {
    return {
      authorized: false,
      available: false,
      steps: 0,
      distanceKm: 0,
      activeKcal: 0,
      date: today,
    };
  }
}

/**
 * 2-Layer Automatic Step Engine:
 * - Layer 1 (Primary): Android Health Connect (Samsung Health, watches, OS steps)
 * - Layer 2 (Fallback): Native hardware Sensor.TYPE_STEP_COUNTER
 * Returns Math.max(healthConnectSteps, hardwareSensorSteps, savedTodaySteps) so
 * steps never reset or double-count.
 */
export async function syncBestAvailableSteps(
  savedTodaySteps = 0
): Promise<HybridStepSyncResult> {
  const today = getLocalTodayIsoDate();
  const native = await isCapacitorNative();
  if (!native) {
    return {
      isNative: false,
      source: "none",
      healthConnectAvailable: false,
      healthConnectAuthorized: false,
      hardwareHasSensor: false,
      hardwareGranted: false,
      hardwareTracking: false,
      steps: Math.max(0, Math.round(savedTodaySteps)),
      distanceKm: null,
      activeKcal: null,
      date: today,
    };
  }

  const [hcStatus, hwStatus] = await Promise.all([
    getHealthConnectStatus(),
    getNativeStepStatus(),
  ]);

  let hcData: HealthConnectTodayData | null = null;
  if (hcStatus.available && hcStatus.authorized) {
    hcData = await readTodayHealthConnectData();
  }

  let hwTracking = hwStatus.tracking;
  let hwSteps = hwStatus.date === today ? hwStatus.steps : 0;
  if (hwStatus.hasSensor && hwStatus.granted && !hwStatus.tracking) {
    const started = await startNativeBackgroundSteps();
    hwTracking = started.started || hwStatus.tracking;
    if (started.date === today) {
      hwSteps = Math.max(hwSteps, started.steps);
    }
  }

  const hcSteps = hcData?.date === today ? hcData.steps : 0;
  const bestSteps = Math.max(
    hcSteps,
    hwSteps,
    Math.max(0, Math.round(savedTodaySteps))
  );

  let source: StepTrackingSource = "none";
  if (hcStatus.available && hcStatus.authorized) {
    source = "health_connect";
  } else if (hwStatus.hasSensor && hwStatus.granted) {
    source = "hardware_sensor";
  }

  return {
    isNative: true,
    source,
    healthConnectAvailable: hcStatus.available,
    healthConnectAuthorized: hcStatus.authorized,
    hardwareHasSensor: hwStatus.hasSensor,
    hardwareGranted: hwStatus.granted,
    hardwareTracking: hwTracking,
    steps: bestSteps,
    distanceKm:
      hcStatus.authorized && hcData && hcData.distanceKm > 0
        ? hcData.distanceKm
        : null,
    activeKcal:
      hcStatus.authorized && hcData && hcData.activeKcal > 0
        ? hcData.activeKcal
        : null,
    date: today,
  };
}

/**
 * Computes walking distance (km) from step count and height:
 *   strideMeters = (userHeightCm || 170) * 0.00415
 * Ensures indoor step counts (e.g. 266 steps -> 0.19 km) never render as 0.00 km.
 */
export function computeStepDistanceKm(
  steps: number,
  userHeightCm?: number | null
): number {
  const safeSteps = Math.max(0, Number(steps) || 0);
  const safeHeight =
    userHeightCm && Number.isFinite(userHeightCm) && userHeightCm >= 100
      ? userHeightCm
      : 170;
  const strideMeters = safeHeight * 0.00415;
  return (safeSteps * strideMeters) / 1000;
}

/**
 * Adaptive low-pass filtered DeviceMotion step detector calibrated for slow 30cm indoor walkers:
 * - Exponential gravity baseline removes pocket/hand tilt
 * - Low-pass linear delta smoothing filters high-frequency noise
 * - Dynamic peak threshold (~0.75-1.0 m/s^2 above rolling baseline) + hysteresis reset
 * - 260ms-1400ms step cadence window
 */
export function createAdaptiveStepDetector(onStep: () => void) {
  let gravityMag = 9.81;
  let smoothedDelta = 0;
  let rollingNoise = 0.12;
  let armed = true;
  let lastStepMs = 0;
  let initialized = false;

  return function processSample(e: DeviceMotionEvent) {
    const acc = e.accelerationIncludingGravity || e.acceleration;
    if (!acc) return;

    const x = Number(acc.x || 0);
    const y = Number(acc.y || 0);
    const z = Number(acc.z || 0);
    const rawMag = Math.sqrt(x * x + y * y + z * z);
    if (!Number.isFinite(rawMag)) return;

    if (!initialized) {
      gravityMag = rawMag > 0.5 ? rawMag : 9.81;
      initialized = true;
      return;
    }

    // Slow gravity baseline + smoothed linear impulse
    const usingLinearOnly = !e.accelerationIncludingGravity && Boolean(e.acceleration);
    if (usingLinearOnly) {
      smoothedDelta = smoothedDelta * 0.58 + rawMag * 0.42;
    } else {
      gravityMag = gravityMag * 0.92 + rawMag * 0.08;
      const linearDelta = Math.abs(rawMag - gravityMag);
      smoothedDelta = smoothedDelta * 0.6 + linearDelta * 0.4;
    }

    // Update rolling noise baseline while not at peak impulse
    if (smoothedDelta < 0.75) {
      rollingNoise = rollingNoise * 0.94 + smoothedDelta * 0.06;
    }

    const threshold = Math.max(0.75, Math.min(1.0, 0.75 + rollingNoise * 0.45));
    const resetLevel = threshold * 0.55;

    if (!armed) {
      if (smoothedDelta <= resetLevel) {
        armed = true;
      }
      return;
    }

    const now = Date.now();
    const dt = now - lastStepMs;
    if (smoothedDelta >= threshold && dt >= 260) {
      // Cadence window: 260ms-1400ms continuous stride, or fresh resumed step after >1400ms pause
      if (dt <= 1400 || lastStepMs === 0 || dt > 1400) {
        lastStepMs = now;
        armed = false;
        onStep();
      }
    }
  };
}
