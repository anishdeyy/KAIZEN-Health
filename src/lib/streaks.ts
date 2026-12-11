export interface StreakDayEntry {
  date: string; // YYYY-MM-DD
  mealCount: number;
  waterMl: number;
  strengthSets: number; // working sets (stretches excluded)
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
