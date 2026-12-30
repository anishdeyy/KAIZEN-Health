export type OutdoorActivityKind = "walk" | "run" | "cycle";

export interface GpsPoint {
  lat: number;
  lng: number;
  timestamp: number;
  accuracy?: number;
}

export interface OutdoorActivitySummary {
  kind: OutdoorActivityKind;
  title: string;
  distanceKm: number;
  durationSec: number;
  paceDisplay: string; // e.g. "6:05 /km" for walk/run or "21.4 km/h" for cycle
  speedKmh: number;
  caloriesKcal: number;
  estimatedSteps: number;
  points: GpsPoint[];
  encodedRoute: string; // compact JSON/round-5 coordinate list
}

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(a: GpsPoint, b: GpsPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function computeTotalDistanceKm(points: GpsPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const segKm = haversineDistanceKm(points[i - 1], points[i]);
    const dtSec = Math.max(
      0.5,
      (points[i].timestamp - points[i - 1].timestamp) / 1000
    );
    const speedKmh = (segKm / dtSec) * 3600;
    // Ignore tiny GPS drift (<3m) and unrealistic teleport jumps (>80 km/h)
    if (segKm >= 0.003 && speedKmh <= 80) {
      total += segKm;
    }
  }
  return Number(total.toFixed(2));
}

export function formatMovingTime(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function computeAvgPaceDisplay(
  kind: OutdoorActivityKind,
  distanceKm: number,
  durationSec: number
): { paceDisplay: string; speedKmh: number } {
  if (distanceKm < 0.02 || durationSec < 5) {
    return {
      paceDisplay: kind === "cycle" ? "0.0 km/h" : "0:00 /km",
      speedKmh: 0,
    };
  }
  const hours = durationSec / 3600;
  const speedKmh = Number((distanceKm / Math.max(0.001, hours)).toFixed(1));
  if (kind === "cycle") {
    return { paceDisplay: `${speedKmh.toFixed(1)} km/h`, speedKmh };
  }
  const secPerKm = Math.min(3599, Math.round(durationSec / distanceKm));
  const paceMin = Math.floor(secPerKm / 60);
  const paceSec = secPerKm % 60;
  return {
    paceDisplay: `${paceMin}:${String(paceSec).padStart(2, "0")} /km`,
    speedKmh,
  };
}

/**
 * Compendium MET formula: Calories = MET * weight_kg * hours
 * - Walk (~5 km/h): MET 3.8
 * - Run (~8-10 km/h): MET 9.0
 * - Cycle (~18-22 km/h): MET 7.5
 */
export function computeMetCalories(
  kind: OutdoorActivityKind,
  weightKg: number,
  durationSec: number,
  speedKmh: number
): number {
  const safeWeight = Math.max(35, Math.min(200, Number(weightKg) || 70));
  const hours = Math.max(0, durationSec) / 3600;
  let met = 3.8;
  if (kind === "walk") {
    met = speedKmh >= 6.0 ? 4.8 : 3.8;
  } else if (kind === "run") {
    met = speedKmh >= 10.5 ? 10.5 : 9.0;
  } else {
    met = speedKmh >= 22 ? 8.5 : 7.0;
  }
  return Math.max(0, Math.round(met * safeWeight * hours));
}

export function estimateStepsFromOutdoor(
  kind: OutdoorActivityKind,
  distanceKm: number,
  durationSec: number
): number {
  if (kind === "cycle") return 0;
  if (distanceKm >= 0.05) {
    // ~1,300 steps/km walk, ~1,150 steps/km run
    return Math.round(distanceKm * (kind === "run" ? 1150 : 1320));
  }
  const mins = durationSec / 60;
  return Math.round(mins * (kind === "run" ? 150 : 100));
}

export function encodeRoutePoints(points: GpsPoint[]): string {
  // Downsample up to 240 points at 5 decimal places (~1.1m accuracy)
  const step = Math.max(1, Math.ceil(points.length / 240));
  const compact: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i += step) {
    compact.push([
      Number(points[i].lat.toFixed(5)),
      Number(points[i].lng.toFixed(5)),
    ]);
  }
  if (points.length > 1) {
    const last = points[points.length - 1];
    const lastPair: [number, number] = [
      Number(last.lat.toFixed(5)),
      Number(last.lng.toFixed(5)),
    ];
    const prev = compact[compact.length - 1];
    if (!prev || prev[0] !== lastPair[0] || prev[1] !== lastPair[1]) {
      compact.push(lastPair);
    }
  }
  return JSON.stringify(compact);
}

export function getOutdoorTitle(kind: OutdoorActivityKind): string {
  if (kind === "run") return "Outdoor Run";
  if (kind === "cycle") return "Outdoor Ride";
  return "Outdoor Walk";
}
