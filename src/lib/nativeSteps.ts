import type { PluginListenerHandle } from "@capacitor/core";
import { isCapacitorNative } from "@/lib/nativeGps";

export interface NativeStepStatus {
  isNative: boolean;
  granted: boolean;
  notificationsGranted: boolean;
  batteryOptimizationIgnored: boolean;
  hasSensor: boolean;
  tracking: boolean;
  steps: number;
  date: string;
}

export interface LiveWalkNativeState {
  active: boolean;
  paused: boolean;
  startedAtMs: number;
  durationSec: number;
  steps: number;
  gpsEnabled: boolean;
  gpsLocked: boolean;
  gpsDistanceKm: number;
  distanceKm: number;
  paceStr: string;
  routePoints: Array<[number, number]>;
  locationGranted: boolean;
}

export interface PendingWalkSave {
  hasPending: boolean;
  date: string;
  todaySteps: number;
  steps: number;
  distanceKm: number;
  durationSec: number;
  paceStr: string;
  routePoints: Array<[number, number]>;
  savedAtMs: number;
}

export interface NativeStepsUpdatePayload {
  steps: number;
  date: string;
  walkActive?: boolean;
  walkPaused?: boolean;
  walkSteps?: number;
  walkGpsEnabled?: boolean;
  walkGpsLocked?: boolean;
  walkDistanceKm?: number;
  walkDurationSec?: number;
  walkPaceStr?: string;
  walkRoutePoints?: Array<[number, number]>;
  stoppedFromNotification?: boolean;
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
    locationGranted?: boolean;
    batteryOptimizationIgnored?: boolean;
    hasSensor?: boolean;
    tracking?: boolean;
    steps?: number;
    date?: string;
  }>;
  requestIgnoreBatteryOptimizations(): Promise<{
    ignored?: boolean;
  }>;
  requestLocationPermission(): Promise<{
    locationGranted?: boolean;
  }>;
  setWalkGpsEnabled(options: { enabled: boolean }): Promise<{
    active?: boolean;
    paused?: boolean;
    startedAtMs?: number;
    durationSec?: number;
    steps?: number;
    gpsEnabled?: boolean;
    gpsLocked?: boolean;
    gpsDistanceKm?: number;
    distanceKm?: number;
    paceStr?: string;
    routePoints?: string;
    locationGranted?: boolean;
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
  startLiveWalk(options?: { heightCm?: number }): Promise<{
    active?: boolean;
    paused?: boolean;
    startedAtMs?: number;
    durationSec?: number;
    steps?: number;
    gpsEnabled?: boolean;
    gpsLocked?: boolean;
    gpsDistanceKm?: number;
    distanceKm?: number;
    paceStr?: string;
    routePoints?: string;
    locationGranted?: boolean;
  }>;
  pauseLiveWalk(): Promise<{
    active?: boolean;
    paused?: boolean;
    startedAtMs?: number;
    durationSec?: number;
    steps?: number;
    gpsEnabled?: boolean;
    gpsLocked?: boolean;
    gpsDistanceKm?: number;
    distanceKm?: number;
    paceStr?: string;
    routePoints?: string;
    locationGranted?: boolean;
  }>;
  resumeLiveWalk(): Promise<{
    active?: boolean;
    paused?: boolean;
    startedAtMs?: number;
    durationSec?: number;
    steps?: number;
    gpsEnabled?: boolean;
    gpsLocked?: boolean;
    gpsDistanceKm?: number;
    distanceKm?: number;
    paceStr?: string;
    routePoints?: string;
    locationGranted?: boolean;
  }>;
  stopLiveWalk(): Promise<{
    active?: boolean;
    paused?: boolean;
    startedAtMs?: number;
    durationSec?: number;
    steps?: number;
    gpsEnabled?: boolean;
    gpsLocked?: boolean;
    gpsDistanceKm?: number;
    distanceKm?: number;
    paceStr?: string;
    routePoints?: string;
    locationGranted?: boolean;
  }>;
  getLiveWalkState(): Promise<{
    active?: boolean;
    paused?: boolean;
    startedAtMs?: number;
    durationSec?: number;
    steps?: number;
    gpsEnabled?: boolean;
    gpsLocked?: boolean;
    gpsDistanceKm?: number;
    distanceKm?: number;
    paceStr?: string;
    routePoints?: string;
    locationGranted?: boolean;
  }>;
  consumePendingWalkSave(): Promise<{
    hasPending?: boolean;
    date?: string;
    todaySteps?: number;
    steps?: number;
    distanceKm?: number;
    durationSec?: number;
    paceStr?: string;
    routePoints?: string;
    savedAtMs?: number;
  }>;
  addListener(
    eventName: "stepsUpdated",
    listenerFunc: (data: {
      steps: number;
      date: string;
      walkActive?: boolean;
      walkPaused?: boolean;
      walkSteps?: number;
      walkGpsEnabled?: boolean;
      walkGpsLocked?: boolean;
      walkDistanceKm?: number;
      walkDurationSec?: number;
      walkPaceStr?: string;
      walkRoutePoints?: string;
      stoppedFromNotification?: boolean;
    }) => void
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
      notificationsGranted: true,
      batteryOptimizationIgnored: true,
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
      notificationsGranted:
        res.notificationsGranted === undefined
          ? true
          : Boolean(res.notificationsGranted),
      batteryOptimizationIgnored:
        res.batteryOptimizationIgnored === undefined
          ? true
          : Boolean(res.batteryOptimizationIgnored),
      hasSensor: Boolean(res.hasSensor),
      tracking: Boolean(res.tracking),
      steps: Math.max(0, Number(res.steps || 0)),
      date: String(res.date || ""),
    };
  } catch {
    return {
      isNative: true,
      granted: false,
      notificationsGranted: true,
      batteryOptimizationIgnored: true,
      hasSensor: false,
      tracking: false,
      steps: 0,
      date: "",
    };
  }
}

export async function requestBatteryOptimizationExemption(): Promise<boolean> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return true;
  try {
    const res = await plugin.requestIgnoreBatteryOptimizations();
    return Boolean(res.ignored);
  } catch {
    return false;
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

export function parseNativeWalkRoute(
  raw?: string | null
): Array<[number, number]> {
  if (!raw || typeof raw !== "string") return [];
  const out: Array<[number, number]> = [];
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [latStr, lngStr] = trimmed.split(",");
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      out.push([lat, lng]);
    }
  }
  return out;
}

function mapNativeWalkPayload(raw: {
  active?: boolean;
  paused?: boolean;
  startedAtMs?: number;
  durationSec?: number;
  steps?: number;
  gpsEnabled?: boolean;
  gpsLocked?: boolean;
  gpsDistanceKm?: number;
  distanceKm?: number;
  paceStr?: string;
  routePoints?: string;
  locationGranted?: boolean;
}): LiveWalkNativeState {
  return {
    active: Boolean(raw.active),
    paused: Boolean(raw.paused),
    startedAtMs: Math.max(0, Number(raw.startedAtMs || 0)),
    durationSec: Math.max(0, Math.round(Number(raw.durationSec || 0))),
    steps: Math.max(0, Math.round(Number(raw.steps || 0))),
    gpsEnabled: raw.gpsEnabled === undefined ? true : Boolean(raw.gpsEnabled),
    gpsLocked: Boolean(raw.gpsLocked),
    gpsDistanceKm: Math.max(0, Number(raw.gpsDistanceKm || 0)),
    distanceKm: Math.max(0, Number(raw.distanceKm || 0)),
    paceStr: String(raw.paceStr || "--:--"),
    routePoints: parseNativeWalkRoute(raw.routePoints),
    locationGranted: Boolean(raw.locationGranted),
  };
}

export async function requestNativeLocationPermission(): Promise<boolean> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return false;
  try {
    const res = await plugin.requestLocationPermission();
    return Boolean(res.locationGranted);
  } catch {
    return false;
  }
}

export async function setNativeWalkGpsEnabled(
  enabled: boolean
): Promise<LiveWalkNativeState | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.setWalkGpsEnabled({ enabled });
    return mapNativeWalkPayload(res);
  } catch {
    return null;
  }
}

export async function startNativeLiveWalk(
  heightCm?: number | null
): Promise<LiveWalkNativeState | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.startLiveWalk({
      heightCm:
        heightCm && Number.isFinite(heightCm) && heightCm >= 100
          ? heightCm
          : 170,
    });
    return mapNativeWalkPayload(res);
  } catch {
    return null;
  }
}

export async function pauseNativeLiveWalk(): Promise<LiveWalkNativeState | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.pauseLiveWalk();
    return mapNativeWalkPayload(res);
  } catch {
    return null;
  }
}

export async function resumeNativeLiveWalk(): Promise<LiveWalkNativeState | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.resumeLiveWalk();
    return mapNativeWalkPayload(res);
  } catch {
    return null;
  }
}

export async function stopNativeLiveWalk(): Promise<LiveWalkNativeState | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.stopLiveWalk();
    return mapNativeWalkPayload(res);
  } catch {
    return null;
  }
}

export async function getNativeLiveWalkState(): Promise<LiveWalkNativeState | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.getLiveWalkState();
    return mapNativeWalkPayload(res);
  } catch {
    return null;
  }
}

export async function consumePendingWalkSave(): Promise<PendingWalkSave | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const res = await plugin.consumePendingWalkSave();
    if (!res.hasPending) return null;
    return {
      hasPending: true,
      date: String(res.date || getLocalTodayIsoDate()),
      todaySteps: Math.max(0, Math.round(Number(res.todaySteps || 0))),
      steps: Math.max(0, Math.round(Number(res.steps || 0))),
      distanceKm: Math.max(0, Number(res.distanceKm || 0)),
      durationSec: Math.max(0, Math.round(Number(res.durationSec || 0))),
      paceStr: String(res.paceStr || "--:--"),
      routePoints: parseNativeWalkRoute(res.routePoints),
      savedAtMs: Math.max(0, Number(res.savedAtMs || Date.now())),
    };
  } catch {
    return null;
  }
}

export async function addNativeStepsListener(
  onUpdate: (data: NativeStepsUpdatePayload) => void
): Promise<(() => void) | null> {
  const plugin = await getNativeStepPlugin();
  if (!plugin) return null;
  try {
    const handle = await plugin.addListener("stepsUpdated", (data) => {
      if (data && typeof data.steps === "number") {
        onUpdate({
          steps: Math.max(0, Math.round(data.steps)),
          date: String(data.date || ""),
          walkActive: Boolean(data.walkActive),
          walkPaused: Boolean(data.walkPaused),
          walkSteps:
            typeof data.walkSteps === "number"
              ? Math.max(0, Math.round(data.walkSteps))
              : undefined,
          walkGpsEnabled:
            typeof data.walkGpsEnabled === "boolean"
              ? data.walkGpsEnabled
              : undefined,
          walkGpsLocked:
            typeof data.walkGpsLocked === "boolean"
              ? data.walkGpsLocked
              : undefined,
          walkDistanceKm:
            typeof data.walkDistanceKm === "number"
              ? Math.max(0, Number(data.walkDistanceKm))
              : undefined,
          walkDurationSec:
            typeof data.walkDurationSec === "number"
              ? Math.max(0, Math.round(data.walkDurationSec))
              : undefined,
          walkPaceStr: data.walkPaceStr ? String(data.walkPaceStr) : undefined,
          walkRoutePoints: data.walkRoutePoints
            ? parseNativeWalkRoute(data.walkRoutePoints)
            : undefined,
          stoppedFromNotification: Boolean(data.stoppedFromNotification),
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
  notificationsGranted: boolean;
  hardwareTracking: boolean;
  batteryOptimizationIgnored: boolean;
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
      notificationsGranted: true,
      hardwareTracking: false,
      batteryOptimizationIgnored: true,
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
    notificationsGranted: hwStatus.notificationsGranted,
    hardwareTracking: hwTracking,
    batteryOptimizationIgnored: hwStatus.batteryOptimizationIgnored,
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
 * Adaptive step length from cadence (spm) scaled by user height:
 * slow (<95 spm) = 0.58m, normal (95-120 spm) = 0.69m, brisk (>120 spm) = 0.80m.
 */
export function computeStepDistanceKm(
  steps: number,
  userHeightCm?: number | null,
  cadenceSpm?: number | null
): number {
  const safeSteps = Math.max(0, Number(steps) || 0);
  const safeHeight =
    userHeightCm && Number.isFinite(userHeightCm) && userHeightCm >= 100
      ? userHeightCm
      : 170;
  let baseMeters = 0.69;
  if (cadenceSpm !== undefined && cadenceSpm !== null && Number.isFinite(cadenceSpm) && cadenceSpm > 0) {
    if (cadenceSpm > 120) baseMeters = 0.8;
    else if (cadenceSpm >= 95) baseMeters = 0.69;
    else baseMeters = 0.58;
  } else {
    baseMeters = (safeHeight * 0.00415);
    return (safeSteps * baseMeters) / 1000;
  }
  const strideMeters = baseMeters * (safeHeight / 170);
  return (safeSteps * strideMeters) / 1000;
}

/**
 * Formats short indoor distances cleanly in meters (< 100 m -> "18 m") and km thereafter ("0.15 km").
 */
export function formatShortWalkDistance(km: number): string {
  const safeKm = Math.max(0, Number(km) || 0);
  const meters = Math.round(safeKm * 1000);
  if (meters < 100) {
    return `${meters} m`;
  }
  return `${safeKm.toFixed(2)} km`;
}

/**
 * Fast 3-Step Anti-Fake-Step DeviceMotion detector with 1.5s adaptive slow-walk threshold:
 * a) 3-step Rhythm Gate (0.25s-1.6s cadence) flushes all 3 steps once confirmed,
 *    then emits 1-by-1 in real time until >2.5s of stillness resets the gate.
 * b) Smoothed Vertical Gravity-Axis Filter with 1.5s rolling baseline (floor ~0.45 m/s^2)
 *    for soft barefoot indoor steps.
 * c) Gyroscope Spin Veto rejects sustained yaw rotation (> 1.8 rad/s).
 * d) High-Frequency Shake Veto rejects > 240 cycles/min hand shaking.
 * e) 220ms refractory deduplication window prevents double-counting.
 */
export function createAdaptiveStepDetector(
  onVerifiedSteps: (count: number) => void
) {
  let gx = 0;
  let gy = 9.81;
  let gz = 0;
  let smoothedVert = 0;
  let rollingNoise = 0.08;
  let rollingWindowStartMs = 0;
  let rollingQuietSum = 0;
  let rollingQuietCount = 0;
  let armed = true;
  let initialized = false;

  // Layer (a): fast 3-step rhythm gate & 220ms refractory deduplication
  let pendingSteps = 0;
  let rhythmConfirmed = false;
  let lastCandidateMs = 0;
  let lastTriggerMs = 0;

  // Layer (c) & (d): sustained yaw spin & high-frequency shake vetoes
  let yawHighSinceMs = 0;
  let spinVetoUntilMs = 0;
  let shakeVetoUntilMs = 0;
  let prevSign = 0;
  const zeroCrossings: number[] = [];

  function resetRhythm() {
    pendingSteps = 0;
    rhythmConfirmed = false;
    lastCandidateMs = 0;
  }

  return function processSample(e: DeviceMotionEvent) {
    const now = Date.now();

    const accG = e.accelerationIncludingGravity;
    const accLin = e.acceleration;
    if (!accG && !accLin) return;

    let signedVertical = 0;
    let gMag = 9.81;
    if (accG) {
      const x = Number(accG.x || 0);
      const y = Number(accG.y || 0);
      const z = Number(accG.z || 0);
      if (!Number.isFinite(x + y + z)) return;

      if (!initialized) {
        gx = x;
        gy = y;
        gz = z;
        initialized = true;
        return;
      }

      // Smooth 3D gravity vector (Layer b)
      gx = gx * 0.92 + x * 0.08;
      gy = gy * 0.92 + y * 0.08;
      gz = gz * 0.92 + z * 0.08;
      gMag = Math.sqrt(gx * gx + gy * gy + gz * gz);

      if (gMag > 1.0) {
        const lx = x - gx;
        const ly = y - gy;
        const lz = z - gz;
        signedVertical = (lx * gx + ly * gy + lz * gz) / gMag;
      }
    } else if (accLin) {
      const x = Number(accLin.x || 0);
      const y = Number(accLin.y || 0);
      const z = Number(accLin.z || 0);
      signedVertical = Math.sqrt(x * x + y * y + z * z);
    }

    // Layer (c): Sustained yaw gyroscope spin veto (> 1.8 rad/s)
    const rot = e.rotationRate;
    if (rot) {
      const degToRad = Math.PI / 180;
      const rx = Number(rot.alpha || 0) * degToRad;
      const ry = Number(rot.beta || 0) * degToRad;
      const rz = Number(rot.gamma || 0) * degToRad;
      const yawRate =
        gMag > 1.0
          ? Math.abs((rx * gx + ry * gy + rz * gz) / gMag)
          : Math.sqrt(rx * rx + ry * ry + rz * rz);
      const omega = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (
        (Number.isFinite(yawRate) && yawRate > 1.8) ||
        (Number.isFinite(omega) && omega > 2.4)
      ) {
        if (yawHighSinceMs === 0) {
          yawHighSinceMs = now;
        } else if (now - yawHighSinceMs >= 180) {
          spinVetoUntilMs = now + 900;
          resetRhythm();
        }
      } else {
        yawHighSinceMs = 0;
      }
    }

    const absVert = Math.abs(signedVertical);
    smoothedVert = smoothedVert * 0.58 + absVert * 0.42;

    // Layer (d): High-frequency shake veto (> 240 cycles/min = >= 8 zero-crossings / sec)
    if (absVert >= 0.6) {
      const sign = signedVertical >= 0 ? 1 : -1;
      if (prevSign !== 0 && sign !== prevSign) {
        zeroCrossings.push(now);
        while (zeroCrossings.length > 0 && zeroCrossings[0] < now - 1000) {
          zeroCrossings.shift();
        }
        if (zeroCrossings.length >= 8) {
          shakeVetoUntilMs = now + 1200;
          resetRhythm();
        }
      }
      prevSign = sign;
    }

    if (now < spinVetoUntilMs || now < shakeVetoUntilMs) {
      armed = true;
      return;
    }

    if (smoothedVert < 0.72) {
      if (rollingWindowStartMs === 0) rollingWindowStartMs = now;
      rollingQuietSum += smoothedVert;
      rollingQuietCount += 1;
      if (now - rollingWindowStartMs >= 1500) {
        if (rollingQuietCount > 0) {
          rollingNoise = rollingQuietSum / rollingQuietCount;
        }
        rollingWindowStartMs = now;
        rollingQuietSum = 0;
        rollingQuietCount = 0;
      }
    }

    const threshold = Math.max(0.45, Math.min(0.85, rollingNoise * 2.0 + 0.28));
    const resetLevel = threshold * 0.55;

    if (!armed) {
      if (smoothedVert <= resetLevel) {
        armed = true;
      }
      return;
    }

    if (smoothedVert < threshold) return;

    // 220ms refractory deduplication window
    armed = false;
    if (lastTriggerMs > 0 && now - lastTriggerMs < 220) {
      return;
    }
    lastTriggerMs = now;

    // Layer (a): Fast 3-step rhythm gate (0.25s - 1.6s cadence; >2.5s stillness resets)
    const dt = lastCandidateMs === 0 ? 0 : now - lastCandidateMs;
    if (lastCandidateMs === 0 || dt > 2500) {
      pendingSteps = 1;
      rhythmConfirmed = false;
      lastCandidateMs = now;
      return;
    }

    if (dt < 250) {
      if (!rhythmConfirmed) {
        resetRhythm();
      }
      return;
    }

    if (!rhythmConfirmed && dt > 1600) {
      pendingSteps = 1;
      lastCandidateMs = now;
      return;
    }

    lastCandidateMs = now;
    if (!rhythmConfirmed) {
      pendingSteps += 1;
      if (pendingSteps >= 3) {
        rhythmConfirmed = true;
        const burst = pendingSteps;
        pendingSteps = 0;
        onVerifiedSteps(burst);
      }
    } else {
      onVerifiedSteps(1);
    }
  };
}
