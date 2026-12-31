import { computeWaterTargetMl } from "@/lib/nutrition";

/**
 * Formats a Date into YYYY-MM-DD in the user's local timezone
 * (never UTC `toISOString().split('T')[0]`, which drifts around midnight in +05:30).
 */
export function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftLocalDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export interface LoggedMealStreakResult {
  currentStreak: number;
  priorStreak: number;
  bestStreak: number;
  todayLogged: boolean;
}

/**
 * Counts consecutive calendar days with >= 1 logged meal ending today
 * (or ending yesterday if today hasn't been logged yet).
 */
export function computeLoggedMealStreak(params: {
  daysAsc: Array<{ date: string; mealCount: number }>;
  todayDate: string;
  lastFreezeWeek?: string | null;
}): LoggedMealStreakResult {
  const { daysAsc, todayDate, lastFreezeWeek } = params;
  const currentIsoWeek = getIsoWeekKey(todayDate);
  const isProtectedByFreeze = lastFreezeWeek === currentIsoWeek;

  const sortedAsc = [...daysAsc]
    .filter((d) => d.date <= todayDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  const mealMap = new Map<string, boolean>();
  for (const row of sortedAsc) {
    mealMap.set(row.date, row.mealCount > 0);
  }

  const todayLogged = mealMap.get(todayDate) ?? false;

  const priorDesc = [...sortedAsc]
    .filter((d) => d.date < todayDate)
    .sort((a, b) => b.date.localeCompare(a.date));

  let priorStreak = 0;
  let freezeUsed = false;
  for (const row of priorDesc) {
    if (mealMap.get(row.date)) {
      priorStreak++;
    } else if (isProtectedByFreeze && !freezeUsed && priorStreak > 0) {
      freezeUsed = true;
      continue;
    } else {
      break;
    }
  }

  const currentStreak = priorStreak + (todayLogged ? 1 : 0);

  let bestStreak = 0;
  let running = 0;
  for (const row of sortedAsc) {
    if (mealMap.get(row.date)) {
      running++;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  return {
    currentStreak,
    priorStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    todayLogged,
  };
}

export interface StreakDayEntry {
  date: string; // YYYY-MM-DD
  mealCount: number;
  waterMl: number;
  strengthSets: number; // working sets (stretches excluded)
}

export interface StrictQuestDayEntry {
  date: string; // YYYY-MM-DD
  mealCount: number;
  proteinG: number;
  waterMl: number;
  steps: number;
  strengthSets: number;
}

export interface StrictQuestStreakResult {
  /** Consecutive days with all 4 quests completed (ending today if today is 4/4, else ending yesterday). */
  currentStreak: number;
  /** Consecutive 4/4 days ending yesterday (used by client so finishing 4/4 today adds +1 live). */
  priorStreak: number;
  bestStreak: number;
  todayAll4Done: boolean;
}

export function isAllFourQuestsCompleted(params: {
  day: StrictQuestDayEntry;
  weightKg: number;
  proteinTargetG: number;
}): boolean {
  const { day, weightKg, proteinTargetG } = params;
  const questMeal = day.mealCount >= 1;
  const waterTargetMl = computeWaterTargetMl(
    weightKg,
    day.steps,
    day.strengthSets > 0
  );
  const questWater = day.waterMl >= waterTargetMl;
  const questMove = day.steps >= 6000 || day.strengthSets > 0;
  const questProtein = day.proteinG >= proteinTargetG * 0.85;
  return questMeal && questWater && questMove && questProtein;
}

/**
 * Strict 4-Quest Streak:
 * - New users start at 0.
 * - A day only counts toward the streak once ALL 4 Daily Quests are completed (4/4).
 */
export function computeStrictQuestStreak(params: {
  daysAsc: StrictQuestDayEntry[];
  todayDate: string;
  weightKg: number;
  proteinTargetG: number;
  lastFreezeWeek?: string | null;
}): StrictQuestStreakResult {
  const { daysAsc, todayDate, weightKg, proteinTargetG, lastFreezeWeek } =
    params;
  const currentIsoWeek = getIsoWeekKey(todayDate);
  const isProtectedByFreeze = lastFreezeWeek === currentIsoWeek;

  const sortedAsc = [...daysAsc]
    .filter((d) => d.date <= todayDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  const doneMap = new Map<string, boolean>();
  for (const day of sortedAsc) {
    doneMap.set(
      day.date,
      isAllFourQuestsCompleted({ day, weightKg, proteinTargetG })
    );
  }

  const todayAll4Done = doneMap.get(todayDate) ?? false;

  // Count consecutive 4/4 days ending yesterday (prior to today)
  const priorDesc = [...sortedAsc]
    .filter((d) => d.date < todayDate)
    .sort((a, b) => b.date.localeCompare(a.date));

  let priorStreak = 0;
  let freezeUsed = false;
  for (const row of priorDesc) {
    if (doneMap.get(row.date)) {
      priorStreak++;
    } else if (isProtectedByFreeze && !freezeUsed && priorStreak > 0) {
      freezeUsed = true;
      continue;
    } else {
      break;
    }
  }

  const currentStreak = priorStreak + (todayAll4Done ? 1 : 0);

  let bestStreak = 0;
  let running = 0;
  for (const row of sortedAsc) {
    if (doneMap.get(row.date)) {
      running++;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  return {
    currentStreak,
    priorStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    todayAll4Done,
  };
}

export interface ThreeTrackStreaks {
  mealStreakDays: number;
  waterStreakDays: number;
  workoutStreakWeeks: number;
  todayMealDone: boolean;
  todayWaterDone: boolean;
  canUseFreeze: boolean;
  isProtectedByFreeze: boolean;
  currentIsoWeek: string;
  missedYesterdayMeal: boolean;
}

export function getIsoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function computeThreeTrackStreaks(params: {
  daysAsc: StreakDayEntry[]; // chronological up to todayDate
  todayDate: string;
  lastFreezeWeek?: string | null;
}): ThreeTrackStreaks {
  const { daysAsc, todayDate, lastFreezeWeek } = params;
  const currentIsoWeek = getIsoWeekKey(todayDate);
  const isProtectedByFreeze = lastFreezeWeek === currentIsoWeek;

  const byDate = new Map<string, StreakDayEntry>(
    daysAsc.map((d) => [d.date, d])
  );
  const todayRow = byDate.get(todayDate);
  const todayMealDone = (todayRow?.mealCount ?? 0) > 0;
  const todayWaterDone = (todayRow?.waterMl ?? 0) >= 4000;

  // 1) Meal Logging Streak (consecutive days with >= 1 meal; allows 1 missed day if frozen this week)
  let mealStreakDays = 0;
  let freezeUsedInCalc = false;
  const sortedDesc = [...daysAsc].sort((a, b) => b.date.localeCompare(a.date));

  for (let i = 0; i < sortedDesc.length; i++) {
    const row = sortedDesc[i];
    if (row.date > todayDate) continue;
    const isToday = row.date === todayDate;
    if (row.mealCount > 0) {
      mealStreakDays++;
    } else if (isToday) {
      // Today isn't over yet
      continue;
    } else if (isProtectedByFreeze && !freezeUsedInCalc) {
      freezeUsedInCalc = true;
      continue;
    } else {
      break;
    }
  }

  // Check if user missed exactly 1 day recently (e.g. yesterday) and has a freeze available
  const yesterdayRow = sortedDesc.find((r) => r.date < todayDate);
  const missedYesterdayMeal = Boolean(
    yesterdayRow && yesterdayRow.mealCount === 0
  );
  const canUseFreeze =
    !isProtectedByFreeze && missedYesterdayMeal && sortedDesc.length >= 2;

  // 2) 4L Water Streak (consecutive days with water_ml >= 4000)
  let waterStreakDays = 0;
  for (let i = 0; i < sortedDesc.length; i++) {
    const row = sortedDesc[i];
    if (row.date > todayDate) continue;
    if (row.waterMl >= 4000) {
      waterStreakDays++;
    } else if (row.date === todayDate) {
      continue;
    } else {
      break;
    }
  }

  // 3) Weekly Workout Streak (consecutive ISO weeks with >= 3 strength sessions)
  const sessionsByWeek = new Map<string, number>();
  for (const row of sortedDesc) {
    if (row.strengthSets > 0) {
      const wk = getIsoWeekKey(row.date);
      sessionsByWeek.set(wk, (sessionsByWeek.get(wk) ?? 0) + 1);
    }
  }
  const weeksOrdered = Array.from(
    new Set(sortedDesc.map((r) => getIsoWeekKey(r.date)))
  );
  let workoutStreakWeeks = 0;
  for (const wk of weeksOrdered) {
    const count = sessionsByWeek.get(wk) ?? 0;
    if (count >= 3) {
      workoutStreakWeeks++;
    } else if (wk === currentIsoWeek) {
      // Current week is still in progress
      continue;
    } else {
      break;
    }
  }

  return {
    mealStreakDays,
    waterStreakDays,
    workoutStreakWeeks,
    todayMealDone,
    todayWaterDone,
    canUseFreeze,
    isProtectedByFreeze,
    currentIsoWeek,
    missedYesterdayMeal,
  };
}
