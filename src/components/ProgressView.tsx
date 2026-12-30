"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Plus,
  RefreshCw,
  Scale,
  Share2,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
  Trophy,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { createClient } from "@/lib/supabase/client";
import {
  computeNutritionTargets,
  computeStepBurn,
  computeWaterTargetMl,
  type DietType,
  type UserProfileRecord,
} from "@/lib/nutrition";
import { computeDeficitBreachRisk } from "@/lib/deficitRisk";
import {
  predictDeficitRiskWithOnnx,
  type OnnxDeficitRiskOutput,
} from "@/lib/deficitRiskOnnx";
import {
  rankBanditMeals,
  updateBanditState,
  type BanditContext,
  type BanditStateJson,
} from "@/lib/bandit";
import { saveMealOfflineFirst } from "@/lib/sync";
import { safeUUID } from "@/lib/uuid";
import { getDb, type OfflineWorkoutLog } from "@/lib/db";
import type { AiMealPick } from "@/app/api/ai-picks/route";
import { formatAiErrorMessage } from "@/lib/aiError";
import { validateWeightInput } from "@/lib/weightValidation";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { HealthyTipLoader } from "@/components/HealthyTipLoader";
import { PageHeroBanner } from "@/components/PageHeroBanner";
import { DynamicQuoteFooter } from "@/components/DynamicQuoteFooter";
import { WeeklyShareCardModal } from "@/components/WeeklyShareCardModal";
import {
  computeStrictQuestStreak,
  computeThreeTrackStreaks,
} from "@/lib/streaks";
import { computeBodyweightReps } from "@/lib/workouts";
import { InfoTooltip } from "@/components/InfoTooltip";
import { ThemeToggle, useThemeMode } from "@/components/ThemeToggle";
import { BottomNav } from "@/components/BottomNav";
import { useUserSession } from "@/components/UserSessionProvider";
import { ClubHub } from "@/components/ClubHub";

export interface DailyAggregate {
  date: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  steps: number;
  waterMl: number;
  weightKg: number | null;
  workoutSets: number;
  workoutVolumeKg: number;
  workoutBurnKcal: number;
}

interface ProgressViewProps {
  userId: string;
  todayDate: string;
  hourOfDayIST: number;
  isWeekendTomorrow: boolean;
  profile: UserProfileRecord;
  dailyData: DailyAggregate[];
  workoutLogs: OfflineWorkoutLog[];
  todayStepLogId: string | null;
  initialBanditState: BanditStateJson;
  initialMainHub?: "progress" | "club";
  initialLeague?: string;
  initialWeeklyXp?: number;
  initialLifestylePlan?: string;
  initialShareActivity?: boolean;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function getSouthAsianBmiCategory(bmi: number): {
  label: string;
  tone: "good" | "warn" | "alert";
} {
  if (bmi < 18.5) return { label: "Underweight", tone: "warn" };
  if (bmi < 23) return { label: "Healthy (South Asian)", tone: "good" };
  if (bmi < 25) return { label: "Overweight", tone: "warn" };
  return { label: "Obese", tone: "alert" };
}

function estimateDeurenbergBodyFatPct(
  bmi: number,
  age: number,
  gender: string
): number {
  const sexFactor = gender.toLowerCase() === "male" ? 1 : 0;
  const raw = 1.2 * bmi + 0.23 * age - 10.8 * sexFactor - 5.4;
  return Number(Math.min(60, Math.max(4, raw)).toFixed(1));
}

function formatShortDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function getMonthGrid(
  year: number,
  month: number
): {
  monthTitle: string;
  leadingEmpty: number;
  days: string[];
} {
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leadingEmpty = (firstDay.getUTCDay() + 6) % 7;

  const days: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(month).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    days.push(`${year}-${mm}-${dd}`);
  }

  const monthTitle = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(firstDay);

  return { monthTitle, leadingEmpty, days };
}

export function ProgressView({
  userId,
  todayDate,
  hourOfDayIST,
  isWeekendTomorrow,
  profile,
  dailyData = [],
  workoutLogs = [],
  todayStepLogId,
  initialBanditState = {},
  initialMainHub = "progress",
  initialLeague = "Bronze",
  initialWeeklyXp = 0,
  initialLifestylePlan = "general",
  initialShareActivity = true,
}: ProgressViewProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { setTabCache } = useUserSession();
  const theme = useThemeMode();
  const isLight = theme === "light";

  const [mainHub, setMainHub] = useState<"progress" | "club">(initialMainHub);

  const [todayYear, todayMonth] = useMemo(
    () => todayDate.split("-").map(Number),
    [todayDate]
  );

  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [progressTab, setProgressTab] = useState<
    "overview" | "nutrition" | "activity"
  >("overview");
  const [dataRows, setDataRows] = useState<DailyAggregate[]>(() =>
    Array.isArray(dailyData) ? dailyData : []
  );
  const [allWorkouts, setAllWorkouts] = useState<OfflineWorkoutLog[]>(() =>
    Array.isArray(workoutLogs) ? workoutLogs : []
  );
  const [stepId, setStepId] = useState<string>(
    () => todayStepLogId ?? safeUUID()
  );
  const [weightInput, setWeightInput] = useState<string>(() => {
    const safeDaily = Array.isArray(dailyData) ? dailyData : [];
    const todayWeight = safeDaily.find((d) => d.date === todayDate)?.weightKg;
    return String(todayWeight ?? profile.weight_kg ?? 70);
  });
  const [bodyFatInput, setBodyFatInput] = useState<string>("");
  const [bodyFatMap, setBodyFatMap] = useState<Record<string, number>>({});
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightSavedMsg, setWeightSavedMsg] = useState<string | null>(null);
  const [weightWarning, setWeightWarning] = useState<string | null>(null);

  // Historical Month & Year Calendar State
  const [calYear, setCalYear] = useState<number>(todayYear);
  const [calMonth, setCalMonth] = useState<number>(todayMonth);
  const [historicalDayMap, setHistoricalDayMap] = useState<
    Map<string, DailyAggregate>
  >(() => new Map());
  const [loadingCalMonth, setLoadingCalMonth] = useState(false);

  useEffect(() => {
    let active = true;
    async function mergeLocalWorkouts() {
      const db = getDb();
      if (!db || !userId) return;
      const localLogs = await db.workout_logs
        .where("user_id")
        .equals(userId)
        .filter((w) => w.deleted !== 1)
        .toArray();
      if (!active || localLogs.length === 0) return;

      const byId = new Map<string, OfflineWorkoutLog>();
      for (const w of workoutLogs) byId.set(w.id, w);
      for (const w of localLogs) byId.set(w.id, w);
      const merged = Array.from(byId.values()).sort((a, b) =>
        a.log_date.localeCompare(b.log_date)
      );
      setAllWorkouts(merged);

      const perDay = new Map<
        string,
        { sets: number; volume: number; burn: number }
      >();
      for (const w of merged) {
        const cur = perDay.get(w.log_date) ?? { sets: 0, volume: 0, burn: 0 };
        const sets = Number(w.sets || 0);
        const reps = Number(w.reps || 0);
        const wt = Number(w.weight_kg || 0);
        const isStretch = /(stretch|mobility|warm-up|warmup)/i.test(
          w.exercise_name || ""
        );
        cur.sets += sets;
        if (!isStretch && wt > 0) {
          cur.volume += sets * reps * wt;
        }
        cur.burn += Number(w.estimated_kcal || 0);
        perDay.set(w.log_date, cur);
      }

      setDataRows((prev) =>
        prev.map((row) => {
          const stats = perDay.get(row.date);
          if (!stats) return row;
          return {
            ...row,
            workoutSets: Math.max(row.workoutSets, stats.sets),
            workoutVolumeKg: Math.max(row.workoutVolumeKg, stats.volume),
            workoutBurnKcal: Math.max(row.workoutBurnKcal, stats.burn),
          };
        })
      );
    }
    void mergeLocalWorkouts();
    return () => {
      active = false;
    };
  }, [userId, workoutLogs]);

  const [hoveredCalDay, setHoveredCalDay] = useState<DailyAggregate | null>(
    null
  );
  const [hoveredChartDay, setHoveredChartDay] = useState<DailyAggregate | null>(
    null
  );

  // LinUCB Bandit + Refresh with AI state
  const [banditState, setBanditState] =
    useState<BanditStateJson>(initialBanditState);
  const [banditFeedbackMsg, setBanditFeedbackMsg] = useState<string | null>(
    null
  );
  const [aiRefreshedPicks, setAiRefreshedPicks] = useState<AiMealPick[] | null>(
    null
  );
  const [excludedAiDishes, setExcludedAiDishes] = useState<string[]>([]);
  const [loadingAiPicks, setLoadingAiPicks] = useState(false);
  const [loggingPickName, setLoggingPickName] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const firstName = (profile.full_name?.trim() || "Champion").split(/\s+/)[0];
  const weightKg = Number(profile.weight_kg) || 70;
  const heightCm = Number(profile.height_cm) || 170;
  const rangeLabel = range === "7d" ? "7D" : "30D";

  useEffect(() => {
    setTabCache("progress", {
      userId,
      todayDate,
      hourOfDayIST,
      isWeekendTomorrow,
      profile,
      dailyData: dataRows,
      workoutLogs: allWorkouts,
      todayStepLogId: stepId,
      initialBanditState: banditState,
    });
  }, [
    userId,
    todayDate,
    hourOfDayIST,
    isWeekendTomorrow,
    profile,
    dataRows,
    allWorkouts,
    stepId,
    banditState,
    setTabCache,
  ]);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem(`kaizen-bodyfat-v1:${userId}`);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, number>;
          if (parsed && typeof parsed === "object") {
            setBodyFatMap(parsed);
            if (typeof parsed[todayDate] === "number") {
              setBodyFatInput(String(parsed[todayDate]));
            }
          }
        }
      } catch {
        // ignore storage read errors
      }
    });
  }, [userId, todayDate]);

  useEffect(() => {
    const monthStart = `${calYear}-${String(calMonth).padStart(2, "0")}-01`;
    const lastDayNum = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    const monthEnd = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(
      lastDayNum
    ).padStart(2, "0")}`;
    const earliestLoaded = dataRows[0]?.date ?? todayDate;
    if (monthStart >= earliestLoaded) return;

    let cancelled = false;
    async function loadHistoricalMonth() {
      setLoadingCalMonth(true);
      try {
        const [mRes, sRes, wRes] = await Promise.all([
          supabase
            .from("meal_logs")
            .select("log_date, kcal, protein_g, carbs_g, fat_g")
            .eq("user_id", userId)
            .gte("log_date", monthStart)
            .lte("log_date", monthEnd),
          supabase
            .from("step_logs")
            .select("log_date, steps, weight_kg, water_ml")
            .eq("user_id", userId)
            .gte("log_date", monthStart)
            .lte("log_date", monthEnd),
          supabase
            .from("workout_logs")
            .select("log_date, exercise_name, sets, reps, weight_kg, estimated_kcal")
            .eq("user_id", userId)
            .gte("log_date", monthStart)
            .lte("log_date", monthEnd),
        ]);
        if (cancelled) return;

        const nextMap = new Map<string, DailyAggregate>();
        for (let d = 1; d <= lastDayNum; d++) {
          const ds = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(
            d
          ).padStart(2, "0")}`;
          nextMap.set(ds, {
            date: ds,
            kcal: 0,
            protein: 0,
            carbs: 0,
            fat: 0,
            steps: 0,
            waterMl: 0,
            weightKg: null,
            workoutSets: 0,
            workoutVolumeKg: 0,
            workoutBurnKcal: 0,
          });
        }
        for (const m of mRes.data ?? []) {
          const r = nextMap.get(m.log_date);
          if (r) {
            r.kcal += Number(m.kcal || 0);
            r.protein += Number(m.protein_g || 0);
            r.carbs += Number(m.carbs_g || 0);
            r.fat += Number(m.fat_g || 0);
          }
        }
        for (const s of sRes.data ?? []) {
          const r = nextMap.get(s.log_date);
          if (r) {
            r.steps = Number(s.steps || 0);
            r.weightKg = s.weight_kg !== null ? Number(s.weight_kg) : null;
            r.waterMl = Number(s.water_ml ?? 0);
          }
        }
        for (const w of wRes.data ?? []) {
          const r = nextMap.get(w.log_date);
          if (r) {
            r.workoutSets += Number(w.sets || 0);
            r.workoutBurnKcal += Number(w.estimated_kcal || 0);
          }
        }
        setHistoricalDayMap((prev) => {
          const merged = new Map(prev);
          for (const [k, v] of nextMap.entries()) {
            merged.set(k, v);
          }
          return merged;
        });
      } finally {
        if (!cancelled) setLoadingCalMonth(false);
      }
    }

    void loadHistoricalMonth();
    return () => {
      cancelled = true;
    };
  }, [calYear, calMonth, dataRows, todayDate, supabase, userId]);
  const targets = useMemo(
    () =>
      computeNutritionTargets({
        gender: profile.gender,
        age: profile.age,
        heightCm: Number(profile.height_cm),
        weightKg,
        baselineSteps: profile.baseline_steps,
        goal: profile.goal,
        dietType: profile.diet_type,
      }),
    [profile, weightKg]
  );

  const dayMap = useMemo(() => {
    const merged = new Map(historicalDayMap);
    for (const r of dataRows) {
      merged.set(r.date, r);
    }
    return merged;
  }, [historicalDayMap, dataRows]);

  const last7Days = useMemo(() => dataRows.slice(-7), [dataRows]);
  const windowDays = useMemo(
    () => (range === "7d" ? dataRows.slice(-7) : dataRows.slice(-30)),
    [dataRows, range]
  );

  // Summary KPIs dynamically scaled to the active 7D / 30D window
  const kpis = useMemo(() => {
    const mealLoggedWin = windowDays.filter((d) => d.kcal > 0);
    const activeLoggedWin = windowDays.filter(
      (d) => d.kcal > 0 || d.steps > 0 || d.workoutSets > 0
    );
    const mealDiv = Math.max(1, mealLoggedWin.length);
    const stepDiv = Math.max(1, activeLoggedWin.length);

    const avgKcal =
      mealLoggedWin.length > 0
        ? Math.round(mealLoggedWin.reduce((s, d) => s + d.kcal, 0) / mealDiv)
        : 0;
    const avgProtein =
      mealLoggedWin.length > 0
        ? Math.round(
            mealLoggedWin.reduce((s, d) => s + d.protein, 0) / mealDiv
          )
        : 0;
    const avgCarbs =
      mealLoggedWin.length > 0
        ? Math.round(mealLoggedWin.reduce((s, d) => s + d.carbs, 0) / mealDiv)
        : 0;
    const avgFat =
      mealLoggedWin.length > 0
        ? Math.round(mealLoggedWin.reduce((s, d) => s + d.fat, 0) / mealDiv)
        : 0;
    const avgSteps =
      activeLoggedWin.length > 0
        ? Math.round(
            activeLoggedWin.reduce((s, d) => s + d.steps, 0) / stepDiv
          )
        : 0;

    const adherentWin = mealLoggedWin.filter((d) => {
      const budget =
        profile.adaptive_tdee +
        computeStepBurn(weightKg, d.steps) +
        d.workoutBurnKcal;
      return d.kcal <= budget * 1.05;
    }).length;
    const adherencePct =
      mealLoggedWin.length > 0
        ? Math.round((adherentWin / mealLoggedWin.length) * 100)
        : 0;
    const adherenceRate =
      mealLoggedWin.length > 0 ? adherentWin / mealLoggedWin.length : 0;

    // 7d adherence strictly for Today's Calorie Pace ONNX feature
    const mealLogged7 = last7Days.filter((d) => d.kcal > 0);
    const adherent7 = mealLogged7.filter((d) => {
      const budget =
        profile.adaptive_tdee +
        computeStepBurn(weightKg, d.steps) +
        d.workoutBurnKcal;
      return d.kcal <= budget * 1.05;
    }).length;
    const adherenceRate7d =
      mealLogged7.length > 0 ? adherent7 / mealLogged7.length : 0;

    // Strict 4-Quest Daily Streak (only counts days with all 4 daily quests complete)
    const strictStreakResult = computeStrictQuestStreak({
      daysAsc: dataRows.map((d) => ({
        date: d.date,
        mealCount: d.kcal > 0 ? 1 : 0,
        proteinG: d.protein,
        waterMl: d.waterMl,
        steps: d.steps,
        strengthSets: d.workoutSets,
      })),
      todayDate,
      weightKg,
      proteinTargetG: targets.proteinTargetG,
    });
    const currentStreak = strictStreakResult.currentStreak;
    const bestStreak = strictStreakResult.bestStreak;

    // Hydration & Protein consistency over active window
    const hasRecentStrength = windowDays.some((d) => d.workoutSets > 0);
    const waterTarget = computeWaterTargetMl(
      weightKg,
      avgSteps,
      hasRecentStrength
    );
    const windowDaysDiv = Math.max(1, windowDays.length);
    const avgWaterMl = Math.round(
      windowDays.reduce((s, d) => s + d.waterMl, 0) / windowDaysDiv
    );
    const proteinHitDays = mealLoggedWin.filter(
      (d) => d.protein >= targets.proteinTargetG * 0.85
    ).length;
    const proteinAvgCompletionPct =
      mealLoggedWin.length > 0
        ? Math.round(
            mealLoggedWin.reduce(
              (s, d) =>
                s +
                Math.min(
                  100,
                  (d.protein / Math.max(1, targets.proteinTargetG)) * 100
                ),
              0
            ) / mealLoggedWin.length
          )
        : 0;
    const proteinThresholdG = Math.round(targets.proteinTargetG * 0.85);

    const workoutDays = windowDays.filter((d) => d.workoutSets > 0);
    const workoutsCompleted = workoutDays.length;
    const totalVolumeLifted = Math.round(
      windowDays.reduce((s, d) => s + d.workoutVolumeKg, 0)
    );

    return {
      avgKcal,
      avgProtein,
      avgCarbs,
      avgFat,
      avgSteps,
      mealLoggedCount: mealLoggedWin.length,
      mealLoggedCount7d: mealLogged7.length,
      adherencePct,
      adherenceRate,
      adherenceRate7d,
      currentStreak,
      bestStreak,
      waterTarget,
      avgWaterMl,
      proteinHitDays,
      proteinAvgCompletionPct,
      proteinThresholdG,
      workoutsCompleted,
      totalVolumeLifted,
    };
  }, [
    last7Days,
    windowDays,
    dataRows,
    todayDate,
    profile.adaptive_tdee,
    weightKg,
    targets,
  ]);

  const todayStats = useMemo(
    () =>
      dayMap.get(todayDate) ?? {
        date: todayDate,
        kcal: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        steps: 0,
        waterMl: 0,
        weightKg: null,
        workoutSets: 0,
        workoutVolumeKg: 0,
        workoutBurnKcal: 0,
      },
    [dayMap, todayDate]
  );
  const todayStepBurn = computeStepBurn(weightKg, todayStats.steps);
  const todayEffectiveBudget =
    profile.adaptive_tdee + todayStepBurn + todayStats.workoutBurnKcal;

  // Evening Deficit-Breach Risk
  const [onnxRisk, setOnnxRisk] = useState<OnnxDeficitRiskOutput | null>(null);

  const deficitRiskBaseline = useMemo(
    () =>
      computeDeficitBreachRisk({
        consumedKcal: todayStats.kcal,
        dailyGoal: profile.adaptive_tdee,
        stepBurn: todayStepBurn + todayStats.workoutBurnKcal,
        hourOfDayIST,
        adherenceRate7d:
          kpis.mealLoggedCount7d > 0 ? kpis.adherenceRate7d : 0.7,
        weightKg,
      }),
    [
      todayStats.kcal,
      todayStats.workoutBurnKcal,
      profile.adaptive_tdee,
      todayStepBurn,
      hourOfDayIST,
      kpis.adherenceRate7d,
      kpis.mealLoggedCount7d,
      weightKg,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    const calRatio = Math.min(
      2,
      todayStats.kcal / Math.max(1, todayEffectiveBudget)
    );
    const protRatio = Math.min(
      2,
      todayStats.protein / Math.max(1, targets.proteinTargetG)
    );
    const fatRatio = Math.min(
      2,
      todayStats.fat / Math.max(1, targets.fatTargetG)
    );
    const hourNorm = Math.min(1, Math.max(0, hourOfDayIST / 23));
    const rollingAdh = kpis.mealLoggedCount7d > 0 ? kpis.adherenceRate7d : 0.7;
    const dayOfWeek = new Date(`${todayDate}T12:00:00Z`).getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6 ? 1 : 0;

    void predictDeficitRiskWithOnnx([
      calRatio,
      protRatio,
      fatRatio,
      hourNorm,
      rollingAdh,
      isWeekend,
    ]).then((res) => {
      if (!cancelled && res) {
        setOnnxRisk(res);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    todayStats.kcal,
    todayStats.protein,
    todayStats.fat,
    todayEffectiveBudget,
    targets.proteinTargetG,
    targets.fatTargetG,
    hourOfDayIST,
    kpis.mealLoggedCount7d,
    kpis.adherenceRate7d,
    todayDate,
  ]);

  const deficitRisk = useMemo(
    () =>
      onnxRisk
        ? {
            ...deficitRiskBaseline,
            riskPct: onnxRisk.riskPct,
            level: onnxRisk.level,
          }
        : deficitRiskBaseline,
    [deficitRiskBaseline, onnxRisk]
  );

  // LinUCB Context & Top 3 Meal Picks for Tomorrow
  const banditContext: BanditContext = useMemo(() => {
    const remainingKcal = Math.max(
      0,
      todayEffectiveBudget - todayStats.kcal
    );
    const remainingProtein = Math.max(
      0,
      targets.proteinTargetG - todayStats.protein
    );
    return {
      calorieHeadroomNorm: Math.min(
        1,
        remainingKcal / Math.max(1, todayEffectiveBudget)
      ),
      proteinGapNorm: Math.min(
        1,
        remainingProtein / Math.max(1, targets.proteinTargetG)
      ),
      isWeekend: isWeekendTomorrow ? 1 : 0,
    };
  }, [
    todayEffectiveBudget,
    todayStats.kcal,
    todayStats.protein,
    targets.proteinTargetG,
    isWeekendTomorrow,
  ]);

  const banditRecommendations = useMemo(
    () =>
      rankBanditMeals(
        banditState,
        profile.diet_type as DietType,
        banditContext,
        3
      ),
    [banditState, profile.diet_type, banditContext]
  );

  async function handleBanditFeedback(
    armId: string,
    armName: string,
    reward: number
  ) {
    const nextState = updateBanditState(
      banditState,
      armId,
      banditContext,
      reward
    );
    setBanditState(nextState);
    setBanditFeedbackMsg(
      reward > 0
        ? `Boosted "${armName}" for tomorrow's picks (+1).`
        : `Downranked "${armName}" (-0.5).`
    );

    await supabase.from("user_bandit_state").upsert(
      {
        user_id: userId,
        weights_json: nextState,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
  }

  async function handleRefreshAiPicks() {
    setLoadingAiPicks(true);
    setBanditFeedbackMsg(null);
    const currentNames =
      aiRefreshedPicks && aiRefreshedPicks.length > 0
        ? aiRefreshedPicks.map((p) => p.name)
        : banditRecommendations.map((p) => p.arm.name);
    const excludeDishes = Array.from(
      new Set([...excludedAiDishes, ...currentNames])
    ).slice(-12);

    try {
      const remKcal = Math.max(0, todayEffectiveBudget - todayStats.kcal);
      const remProtein = Math.max(
        0,
        targets.proteinTargetG - todayStats.protein
      );
      const remCarbs = Math.max(0, targets.carbsTargetG - todayStats.carbs);
      const remFat = Math.max(0, targets.fatTargetG - todayStats.fat);

      const res = await fetch("/api/ai-picks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remainingKcal: remKcal,
          remainingProteinG: remProtein,
          remainingCarbsG: remCarbs,
          remainingFatG: remFat,
          isTrainingDay: todayStats.workoutSets > 0,
          contextHint: "Tomorrow's personalized Indian high-protein picks",
          excludeDishes,
          refreshNonce: Date.now(),
        }),
      });
      const data = (await res.json()) as {
        picks?: AiMealPick[];
        error?: string;
      };
      if (res.ok && data.picks) {
        setAiRefreshedPicks(data.picks);
        setExcludedAiDishes(
          Array.from(
            new Set([...excludeDishes, ...data.picks.map((p) => p.name)])
          ).slice(-12)
        );
      } else {
        setBanditFeedbackMsg(
          formatAiErrorMessage(
            new Error(data.error || ""),
            "Unable to refresh AI picks right now."
          )
        );
      }
    } catch {
      setBanditFeedbackMsg("Network error refreshing AI picks.");
    } finally {
      setLoadingAiPicks(false);
    }
  }

  async function handleQuickLogPick(pick: {
    name: string;
    portionLabel: string;
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    mealSlot: "breakfast" | "lunch" | "snack" | "dinner";
  }) {
    setLoggingPickName(pick.name);
    try {
      await saveMealOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: todayDate,
        meal_slot: pick.mealSlot,
        food_name: pick.name,
        quantity_label: pick.portionLabel,
        kcal: pick.kcal,
        protein_g: pick.proteinG,
        carbs_g: pick.carbsG,
        fat_g: pick.fatG,
        trust_badge: "ai_estimate",
        created_at: new Date().toISOString(),
      });
      setBanditFeedbackMsg(`Added "${pick.name}" to today's ${pick.mealSlot}.`);
    } finally {
      setLoggingPickName(null);
    }
  }

  async function saveWeight(confirmed: boolean) {
    const parsed = Number(weightInput);
    const roundedWeight = Number(parsed.toFixed(1));

    const prevLogged = [...dataRows]
      .reverse()
      .find((r) => r.date < todayDate && r.weightKg !== null);
    const lastWeight = prevLogged?.weightKg ?? Number(profile.weight_kg) ?? null;
    const daysSince = prevLogged
      ? Math.max(
          1,
          Math.round(
            (new Date(`${todayDate}T00:00:00Z`).getTime() -
              new Date(`${prevLogged.date}T00:00:00Z`).getTime()) /
              (1000 * 60 * 60 * 24)
          )
        )
      : 1;

    const check = validateWeightInput({
      newWeightKg: roundedWeight,
      lastWeightKg: lastWeight,
      daysSinceLastLog: daysSince,
    });
    if (!check.validBounds) {
      setWeightWarning(null);
      setWeightSavedMsg(check.error || "Enter a weight between 30 and 250 kg.");
      return;
    }
    if (check.requiresConfirmation && !confirmed) {
      setWeightSavedMsg(null);
      setWeightWarning(check.warning || "Unusual weight change detected.");
      return;
    }

    setSavingWeight(true);
    setWeightSavedMsg(null);
    setWeightWarning(null);

    try {
      const res = await fetch("/api/weight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weightKg: roundedWeight,
          logDate: todayDate,
          steps: todayStats.steps,
          stepLogId: stepId,
          confirmed,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        id?: string;
        requiresConfirmation?: boolean;
        warning?: string;
        error?: string;
      };

      if (res.status === 422 && data.requiresConfirmation) {
        setWeightWarning(data.warning || "Unusual weight change detected.");
        return;
      }
      if (!res.ok) {
        setWeightSavedMsg(data.error || "Could not save weight.");
        return;
      }
      if (data.id) setStepId(data.id);

      const parsedBf = Number(bodyFatInput);
      const hasValidBf =
        bodyFatInput.trim() !== "" &&
        Number.isFinite(parsedBf) &&
        parsedBf >= 4 &&
        parsedBf <= 60;
      if (hasValidBf) {
        const roundedBf = Number(parsedBf.toFixed(1));
        setBodyFatMap((prev) => {
          const next = { ...prev, [todayDate]: roundedBf };
          try {
            localStorage.setItem(
              `kaizen-bodyfat-v1:${userId}`,
              JSON.stringify(next)
            );
          } catch {
            // ignore
          }
          return next;
        });
      }

      setDataRows((prev) =>
        prev.map((row) =>
          row.date === todayDate ? { ...row, weightKg: roundedWeight } : row
        )
      );
      setWeightSavedMsg(
        hasValidBf
          ? `Saved ${roundedWeight} kg · ${Number(parsedBf.toFixed(1))}% BF`
          : `Saved ${roundedWeight} kg for today.`
      );
    } finally {
      setSavingWeight(false);
    }
  }

  async function handleSaveWeight(e: React.FormEvent) {
    e.preventDefault();
    await saveWeight(false);
  }

  const maxCalInWindow = Math.max(
    profile.adaptive_tdee * 1.15,
    ...windowDays.map((d) => d.kcal),
    1000
  );

  const proteinStepsChartData = useMemo(
    () =>
      windowDays.map((d) => ({
        day: d.date.slice(8),
        fullDate: formatShortDay(d.date),
        proteinG: Math.round(d.protein),
        steps: d.steps,
      })),
    [windowDays]
  );

  const weightPoints = useMemo(
    () =>
      windowDays
        .map((d, idx) =>
          d.weightKg !== null ? { idx, date: d.date, weight: d.weightKg } : null
        )
        .filter((p): p is { idx: number; date: string; weight: number } =>
          Boolean(p)
        ),
    [windowDays]
  );

  const workoutChartData = useMemo(
    () =>
      windowDays.map((d) => ({
        day: d.date.slice(8),
        fullDate: formatShortDay(d.date),
        volumeKg: Math.round(d.workoutVolumeKg),
        sets: d.workoutSets,
        burnKcal: d.workoutBurnKcal,
      })),
    [windowDays]
  );

  const monthGrid = useMemo(
    () => getMonthGrid(calYear, calMonth),
    [calYear, calMonth]
  );

  const isViewingCurrentMonth =
    calYear === todayYear && calMonth === todayMonth;

  function shiftCalendarMonth(delta: number) {
    let nextM = calMonth + delta;
    let nextY = calYear;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    if (nextY > todayYear || (nextY === todayYear && nextM > todayMonth)) {
      return;
    }
    setCalYear(nextY);
    setCalMonth(nextM);
  }

  const bodyComp = useMemo(() => {
    const allWeights = dataRows.filter((d) => d.weightKg !== null);
    const latestW =
      allWeights.length > 0
        ? (allWeights[allWeights.length - 1].weightKg as number)
        : weightKg;
    const startW =
      weightPoints.length > 0 ? weightPoints[0].weight : latestW;
    const endW =
      weightPoints.length > 0
        ? weightPoints[weightPoints.length - 1].weight
        : latestW;
    const weightDelta = Number((endW - startW).toFixed(1));

    const hMeters = Math.max(1.2, heightCm / 100);
    const bmi = Number((latestW / (hMeters * hMeters)).toFixed(1));
    const bmiCategory = getSouthAsianBmiCategory(bmi);

    const bfForDate = (dateStr: string, w: number) => {
      if (typeof bodyFatMap[dateStr] === "number") return bodyFatMap[dateStr];
      const b = w / (hMeters * hMeters);
      return estimateDeurenbergBodyFatPct(b, profile.age, profile.gender);
    };

    const startBf = bfForDate(
      weightPoints[0]?.date ?? todayDate,
      startW
    );
    const endBf = bfForDate(
      weightPoints[weightPoints.length - 1]?.date ?? todayDate,
      endW
    );
    const bfDelta = Number((endBf - startBf).toFixed(1));

    const goalLower = (profile.goal || "").toLowerCase();
    const weightGoodDir =
      goalLower === "gain" ? weightDelta >= 0 : weightDelta <= 0;
    const bfGoodDir = goalLower === "gain" ? bfDelta >= 0 : bfDelta <= 0;

    return {
      latestW,
      startW,
      endW,
      weightDelta,
      weightGoodDir,
      bmi,
      bmiCategory,
      startBf,
      endBf,
      bfDelta,
      bfGoodDir,
      isManualBf: typeof bodyFatMap[todayDate] === "number",
    };
  }, [
    dataRows,
    weightPoints,
    weightKg,
    heightCm,
    bodyFatMap,
    profile.age,
    profile.gender,
    profile.goal,
    todayDate,
  ]);

  const threeTrackStreaks = useMemo(
    () =>
      computeThreeTrackStreaks({
        daysAsc: dataRows.map((d) => ({
          date: d.date,
          mealCount: d.kcal > 0 ? 1 : 0,
          waterMl: d.waterMl,
          strengthSets: d.workoutSets,
        })),
        todayDate,
      }),
    [dataRows, todayDate]
  );

  const shareStats = useMemo(() => {
    const firstName = (profile.full_name?.trim() || "Champion").split(/\s+/)[0];
    const startDay = last7Days[0]?.date ?? todayDate;
    const endDay = last7Days[last7Days.length - 1]?.date ?? todayDate;
    const windowDateSet = new Set(windowDays.map((d) => d.date));
    const windowWorkouts = allWorkouts.filter((w) =>
      windowDateSet.has(w.log_date)
    );
    const todayOnlyWorkouts = allWorkouts.filter(
      (w) => w.log_date === todayDate
    );
    return {
      firstName,
      dateRangeLabel: `${formatShortDay(startDay)} – ${formatShortDay(endDay)}`,
      mealStreakDays: kpis.currentStreak,
      waterStreakDays: threeTrackStreaks.waterStreakDays,
      avgKcal: kpis.avgKcal,
      calorieGoal: profile.adaptive_tdee,
      avgProtein: kpis.avgProtein,
      proteinGoal: targets.proteinTargetG,
      avgWaterLiters: (kpis.avgWaterMl / 1000).toFixed(1),
      workoutsCompleted: kpis.workoutsCompleted,
      totalVolumeKg: kpis.totalVolumeLifted,
      bodyweightReps: computeBodyweightReps(windowWorkouts),
      todayDateLabel: formatShortDay(todayDate),
      todayKcal: Math.round(todayStats.kcal),
      todayProtein: Math.round(todayStats.protein),
      todaySteps: todayStats.steps,
      todayWaterLiters: (todayStats.waterMl / 1000)
        .toFixed(2)
        .replace(/\.?0+$/, ""),
      todayVolumeKg: Math.round(todayStats.workoutVolumeKg),
      todayBodyweightReps: computeBodyweightReps(todayOnlyWorkouts),
      weeklyTotalSteps: last7Days.reduce((s, d) => s + d.steps, 0),
      weeklyAvgSteps: kpis.avgSteps,
    };
  }, [
    profile.full_name,
    profile.adaptive_tdee,
    last7Days,
    windowDays,
    allWorkouts,
    todayDate,
    todayStats,
    threeTrackStreaks,
    kpis,
    targets.proteinTargetG,
  ]);

  const riskBadgeClass =
    deficitRisk.level === "High"
      ? "border-[var(--coral)] text-[var(--coral)]"
      : deficitRisk.level === "Moderate"
        ? isLight
          ? "border-amber-400 text-amber-700"
          : "border-amber-500/40 text-amber-400"
        : "border-[var(--accent)] text-[var(--accent)]";

  return (
    <div className="relative min-h-screen pb-28 text-[var(--text-primary)]">
      <AmbientBackdrop
        darkImage="/images/bg-progress.jpg"
        lightImage="/images/bg-progress.jpg"
      />

      <div className="relative z-10 mx-auto max-w-6xl px-3 pt-4 sm:px-6 sm:pt-6">
        <PageHeroBanner
          eyebrow="My Progress"
          title={
            <>
              <span className="text-[var(--accent)]">{firstName}&apos;s</span>{" "}
              Progress
            </>
          }
          subtitle="Track your calories, protein, body composition, and daily streak."
          darkImage="/images/bg-progress.jpg"
          lightImage="/images/bg-progress.jpg"
          objectPosition="center"
          topLeftSlot={
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Today</span>
            </Link>
          }
          topRightSlot={
            <>
              <div
                role="group"
                aria-label="Chart range"
                className="inline-flex rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 p-1 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setRange("7d")}
                  className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                    range === "7d"
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  7 Days
                </button>
                <button
                  type="button"
                  onClick={() => setRange("30d")}
                  className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                    range === "30d"
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  30 Days
                </button>
              </div>
              <ThemeToggle />
            </>
          }
          rightSlot={
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share Weekly Card</span>
            </button>
          }
        />

        {/* Top Switch: My Progress | Club & Leagues */}
        <div className="mt-5 flex justify-center sm:justify-start">
          <div
            role="tablist"
            aria-label="Progress or Club hub"
            className="inline-grid grid-cols-2 gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 p-1 backdrop-blur-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mainHub === "progress"}
              onClick={() => setMainHub("progress")}
              className={`rounded-full px-5 py-2 text-xs font-semibold transition-colors ${
                mainHub === "progress"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              My Progress
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainHub === "club"}
              onClick={() => setMainHub("club")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold transition-colors ${
                mainHub === "club"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Club &amp; Leagues</span>
            </button>
          </div>
        </div>

        {mainHub === "club" ? (
          <ClubHub
            supabase={supabase}
            userId={userId}
            todayDate={todayDate}
            initialLeague={initialLeague}
            initialWeeklyXp={initialWeeklyXp}
            initialLifestylePlan={initialLifestylePlan}
            initialShareActivity={initialShareActivity}
            recapStats={{
              streakDays: kpis.currentStreak,
              proteinG: todayStats?.protein ?? kpis.avgProtein,
              proteinGoalG: targets.proteinTargetG,
              caloriesKcal: todayStats?.kcal ?? kpis.avgKcal,
            }}
          />
        ) : (
          <>
            {/* Prominent Streak Banner */}
        <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border-2 border-[var(--accent)]/55 bg-[var(--bg-card)]/95 p-4 shadow-md backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-orange-500/40 bg-orange-500/15 text-lg">
              <span aria-hidden="true">🔥</span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-extrabold tabular-nums">
                  🔥 {kpis.currentStreak}{" "}
                  {kpis.currentStreak === 1 ? "Day" : "Days"} Streak
                </span>
                <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                  Best: 🔥 {kpis.bestStreak}d
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Complete all 4 daily quests each day to grow your 🔥 streak.
              </p>
            </div>
          </div>

          <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
            {kpis.mealLoggedCount > 0
              ? `${kpis.adherencePct}% ${rangeLabel} On-Target`
              : "Add a meal today"}
          </span>
        </section>

        {/* Summary KPI Strip (4 Clean Dynamic Cards) */}
        <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {rangeLabel} Avg Calories
            </p>
            <p className="mt-1.5 text-2xl font-bold">{kpis.avgKcal}</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              goal {profile.adaptive_tdee} kcal
            </p>
          </div>

          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {rangeLabel} Avg Protein
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--accent)]">
              {kpis.avgProtein}g
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              target {targets.proteinTargetG}g
            </p>
          </div>

          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Workouts ({rangeLabel})
            </p>
            <p className="mt-1.5 text-2xl font-bold">
              {kpis.workoutsCompleted}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              sessions completed
            </p>
          </div>

          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {rangeLabel} Avg Steps
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[#22D3EE]">
              {kpis.avgSteps.toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              daily step pace
            </p>
          </div>
        </section>

        {/* 3-Tab Segmented Switcher */}
        <div
          role="tablist"
          aria-label="Progress sections"
          className="mt-5 grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/90 p-1.5 backdrop-blur-md sm:inline-grid sm:w-auto"
        >
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "nutrition", label: "Nutrition" },
              { id: "activity", label: "Activity" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={progressTab === tab.id}
              onClick={() => setProgressTab(tab.id)}
              className={`rounded-xl px-5 py-2 text-xs font-semibold transition-colors ${
                progressTab === tab.id
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: OVERVIEW (Weight / BMI / Body Fat + Calorie Pace + Calendar) */}
        {progressTab === "overview" && (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              {/* Weight, BMI & Body Fat % Card + Log Form */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="text-base font-semibold">
                      Weight, BMI &amp; Body Fat %
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-[var(--accent)]">
                    Latest: {bodyComp.latestW} kg
                  </span>
                </div>

                {/* Inline Weight & Body Fat % Update Form */}
                <form
                  onSubmit={handleSaveWeight}
                  className="mt-3.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5"
                >
                  <label
                    htmlFor="today-weight-kg"
                    className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    <Scale className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Update Today&apos;s Weight (kg) &amp; Body Fat %</span>
                  </label>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="today-weight-kg"
                      type="number"
                      step="0.1"
                      min={30}
                      max={250}
                      value={weightInput}
                      onChange={(e) => setWeightInput(e.target.value)}
                      aria-label="Weight in kg"
                      className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <input
                      id="today-bodyfat"
                      type="number"
                      step="0.1"
                      min={4}
                      max={60}
                      value={bodyFatInput}
                      onChange={(e) => setBodyFatInput(e.target.value)}
                      placeholder={`${bodyComp.endBf}%`}
                      aria-label="Optional Body Fat percentage"
                      title="Optional Body Fat %"
                      className="w-24 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingWeight}
                      aria-label="Save weight and body fat"
                      className="dm-btn-primary inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-3.5 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                  {weightSavedMsg && (
                    <p className="mt-1.5 text-[11px] font-medium text-[var(--accent)]">
                      {weightSavedMsg}
                    </p>
                  )}
                </form>

                {weightWarning && (
                  <div
                    role="alert"
                    className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-xs text-[var(--text-primary)]"
                  >
                    <p className="font-medium text-amber-400">{weightWarning}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setWeightWarning(null);
                          setWeightInput(
                            String(todayStats.weightKg ?? profile.weight_kg ?? 70)
                          );
                        }}
                        className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--accent)]"
                      >
                        Cancel / Fix
                      </button>
                      <button
                        type="button"
                        disabled={savingWeight}
                        onClick={() => void saveWeight(true)}
                        className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
                      >
                        Confirm Anyway
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      BMI (South Asian)
                    </p>
                    <p className="mt-0.5 text-lg font-bold">{bodyComp.bmi}</p>
                    <span
                      className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        bodyComp.bmiCategory.tone === "good"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : bodyComp.bmiCategory.tone === "alert"
                            ? "bg-[var(--coral)]/15 text-[var(--coral)]"
                            : "bg-amber-500/15 text-amber-400"
                      }`}
                    >
                      {bodyComp.bmiCategory.label}
                    </span>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Weight Trend ({rangeLabel})
                    </p>
                    <p className="mt-0.5 text-sm font-bold">
                      {bodyComp.startW} → {bodyComp.endW} kg
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        bodyComp.weightDelta === 0
                          ? "text-[var(--text-muted)]"
                          : bodyComp.weightGoodDir
                            ? "text-emerald-400"
                            : "text-[var(--coral)]"
                      }`}
                    >
                      {bodyComp.weightDelta > 0
                        ? `↑ +${bodyComp.weightDelta} kg`
                        : bodyComp.weightDelta < 0
                          ? `↓ ${bodyComp.weightDelta} kg`
                          : "Stable (0 kg)"}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Body Fat % {bodyComp.isManualBf ? "(Manual)" : "(Est.)"}
                    </p>
                    <p className="mt-0.5 text-sm font-bold">
                      {bodyComp.startBf}% → {bodyComp.endBf}%
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        bodyComp.bfDelta === 0
                          ? "text-[var(--text-muted)]"
                          : bodyComp.bfGoodDir
                            ? "text-emerald-400"
                            : "text-[var(--coral)]"
                      }`}
                    >
                      {bodyComp.bfDelta > 0
                        ? `↑ +${bodyComp.bfDelta}%`
                        : bodyComp.bfDelta < 0
                          ? `↓ ${bodyComp.bfDelta}%`
                          : "Stable (0%)"}
                    </p>
                  </div>
                </div>

                {weightPoints.length === 0 ? (
                  <p className="mt-4 text-xs text-[var(--text-muted)]">
                    No weight entries in this period yet. Enter today&apos;s
                    weight above to start plotting your trend.
                  </p>
                ) : (
                  <div className="mt-4">
                    <svg
                      viewBox="0 0 600 130"
                      className="h-32 w-full overflow-visible"
                      role="img"
                      aria-label="Weight trend line chart"
                    >
                      {(() => {
                        const vals = weightPoints.map((p) => p.weight);
                        const minW = Math.min(...vals) - 1;
                        const maxW = Math.max(...vals) + 1;
                        const span = Math.max(1, maxW - minW);
                        const n = Math.max(1, weightPoints.length);

                        const pts = weightPoints
                          .map((p, i) => {
                            const x =
                              n === 1 ? 300 : (i / (n - 1)) * 560 + 20;
                            const y = 105 - ((p.weight - minW) / span) * 85;
                            return `${x},${y}`;
                          })
                          .join(" ");

                        return (
                          <>
                            {weightPoints.length > 1 && (
                              <polyline
                                fill="none"
                                stroke="var(--accent)"
                                strokeWidth="3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={pts}
                              />
                            )}
                            {weightPoints.map((p, i) => {
                              const x =
                                n === 1 ? 300 : (i / (n - 1)) * 560 + 20;
                              const y = 105 - ((p.weight - minW) / span) * 85;
                              return (
                                <g key={p.date}>
                                  <circle
                                    cx={x}
                                    cy={y}
                                    r="4.5"
                                    fill="var(--accent)"
                                  >
                                    <title>{`${formatShortDay(p.date)}: ${
                                      p.weight
                                    } kg`}</title>
                                  </circle>
                                  <text
                                    x={x}
                                    y="124"
                                    textAnchor="middle"
                                    fontSize="10"
                                    fill="var(--text-muted)"
                                  >
                                    {p.weight}kg
                                  </text>
                                </g>
                              );
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                )}
              </section>

              {/* Today's Calorie Pace */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="flex items-center gap-1.5 text-base font-semibold">
                      <span>Today&apos;s Calorie Pace</span>
                      <InfoTooltip text="Checks your eating speed and daily steps to help keep dinner comfortable and within your goal." />
                    </h2>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${riskBadgeClass}`}
                  >
                    {deficitRisk.level === "Low"
                      ? "On Track"
                      : deficitRisk.level === "Moderate"
                        ? "Watch Dinner"
                        : "Tight Margin"}
                  </span>
                </div>

                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--border-card)]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      deficitRisk.level === "High"
                        ? "bg-[#FF6B5B]"
                        : deficitRisk.level === "Moderate"
                          ? "bg-amber-400"
                          : "bg-[#C6F432]"
                    }`}
                    style={{ width: `${deficitRisk.riskPct}%` }}
                  />
                </div>

                <ul className="mt-3 space-y-1 text-xs text-[var(--text-muted)]">
                  <li>
                    • {Math.round(todayStats.kcal)} of {todayEffectiveBudget}{" "}
                    kcal daily budget used today
                  </li>
                  <li>
                    • Extra burn from steps &amp; training: +
                    {todayStepBurn + todayStats.workoutBurnKcal} kcal
                  </li>
                </ul>

                <div className="mt-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3 text-xs leading-relaxed">
                  <strong className="text-[var(--accent)]">Next Step: </strong>
                  {deficitRisk.mitigationTip}
                </div>
              </section>
            </div>

            <div className="lg:col-span-5">
              {/* Monthly Progress Calendar Heatmap */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="text-base font-semibold">
                      {monthGrid.monthTitle}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => shiftCalendarMonth(-1)}
                      aria-label="Previous month"
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>

                    <select
                      aria-label="Select month"
                      value={calMonth}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        if (calYear === todayYear && m > todayMonth) return;
                        setCalMonth(m);
                      }}
                      className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-page)] px-1.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    >
                      {MONTH_NAMES.map((name, idx) => {
                        const mVal = idx + 1;
                        const disabled =
                          calYear === todayYear && mVal > todayMonth;
                        return (
                          <option key={name} value={mVal} disabled={disabled}>
                            {name.slice(0, 3)}
                          </option>
                        );
                      })}
                    </select>

                    <select
                      aria-label="Select year"
                      value={calYear}
                      onChange={(e) => {
                        const y = Number(e.target.value);
                        setCalYear(y);
                        if (y === todayYear && calMonth > todayMonth) {
                          setCalMonth(todayMonth);
                        }
                      }}
                      className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-page)] px-1.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    >
                      {Array.from(
                        { length: Math.max(3, todayYear - 2023) },
                        (_, i) => todayYear - i
                      ).map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isViewingCurrentMonth}
                      onClick={() => shiftCalendarMonth(1)}
                      aria-label="Next month"
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {loadingCalMonth
                    ? "Syncing month history..."
                    : "Tap any day to view or edit meals & workouts"}
                </p>

                <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                    (wd) => (
                      <span key={wd}>{wd}</span>
                    )
                  )}
                </div>

                <div className="mt-2 grid grid-cols-7 gap-1.5">
                  {Array.from({ length: monthGrid.leadingEmpty }).map(
                    (_, i) => (
                      <div key={`empty-${i}`} />
                    )
                  )}

                  {monthGrid.days.map((dateStr) => {
                    const row = dayMap.get(dateStr) ?? {
                      date: dateStr,
                      kcal: 0,
                      protein: 0,
                      carbs: 0,
                      fat: 0,
                      steps: 0,
                      waterMl: 0,
                      weightKg: null,
                      workoutSets: 0,
                      workoutVolumeKg: 0,
                      workoutBurnKcal: 0,
                    };
                    const isFuture = dateStr > todayDate;
                    const budget =
                      profile.adaptive_tdee +
                      computeStepBurn(weightKg, row.steps) +
                      row.workoutBurnKcal;
                    const hasLog = row.kcal > 0;
                    const isOver = hasLog && row.kcal > budget;
                    const hasWorkout = row.workoutSets > 0;

                    const onTargetDotClass = isLight
                      ? "bg-emerald-600"
                      : "bg-[#C6F432]";
                    const liftedIconClass = isLight
                      ? "text-[#14213D]"
                      : "text-sky-400";

                    const dotClass = !hasLog
                      ? "bg-[var(--border-card)]"
                      : isOver
                        ? "bg-[#FF6B5B]"
                        : onTargetDotClass;

                    const isToday = dateStr === todayDate;

                    return (
                      <button
                        key={dateStr}
                        type="button"
                        disabled={isFuture}
                        title={`${formatShortDay(dateStr)}: ${Math.round(
                          row.kcal
                        )} kcal · ${Math.round(
                          row.protein
                        )}g Protein · ${row.steps.toLocaleString("en-IN")} steps${
                          hasWorkout ? ` · ${row.workoutSets} workout sets` : ""
                        }`}
                        onMouseEnter={() => setHoveredCalDay(row)}
                        onFocus={() => setHoveredCalDay(row)}
                        onClick={() =>
                          router.push(`/dashboard?date=${dateStr}`)
                        }
                        className={`relative flex flex-col items-center justify-center rounded-xl border py-2 text-xs transition-colors ${
                          isToday
                            ? "border-[var(--accent)] bg-[var(--bg-elevated)] font-bold"
                            : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--accent)]"
                        } disabled:cursor-not-allowed disabled:opacity-35`}
                      >
                        <span>{Number(dateStr.slice(8))}</span>
                        <div className="mt-1 flex items-center gap-1">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${dotClass}`}
                          />
                          {hasWorkout && (
                            <Dumbbell
                              className={`h-2.5 w-2.5 ${liftedIconClass}`}
                              strokeWidth={isLight ? 2.5 : 2.4}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-card)] pt-3 text-[11px] text-[var(--text-muted)]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isLight ? "bg-emerald-600" : "bg-[#C6F432]"
                        }`}
                      />
                      On Target
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#FF6B5B]" />
                      Over
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Dumbbell
                        className={`h-2.5 w-2.5 ${
                          isLight ? "text-[#14213D]" : "text-sky-400"
                        }`}
                        strokeWidth={isLight ? 2.5 : 2.4}
                      />
                      Lifted
                    </span>
                  </div>
                  {hoveredCalDay && (
                    <span className="font-medium text-[var(--text-primary)]">
                      {formatShortDay(hoveredCalDay.date)}:{" "}
                      {Math.round(hoveredCalDay.kcal)} kcal ·{" "}
                      {Math.round(hoveredCalDay.protein)}g Protein ·{" "}
                      {hoveredCalDay.steps.toLocaleString("en-IN")} steps
                      {hoveredCalDay.workoutSets > 0
                        ? ` · ${hoveredCalDay.workoutSets} sets`
                        : ""}
                    </span>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: NUTRITION (Calories Chart + Nutrients Table + Macro % Split + AI Meal Picks) */}
        {progressTab === "nutrition" && (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              {/* Calories vs. Daily Goal Bar Chart */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="text-base font-semibold">
                      Calories vs. Daily Goal ({range === "7d" ? "7D" : "30D"})
                    </h2>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    {hoveredChartDay
                      ? `${formatShortDay(hoveredChartDay.date)}: ${Math.round(
                          hoveredChartDay.kcal
                        )} kcal`
                      : `Goal: ${profile.adaptive_tdee} kcal`}
                  </span>
                </div>

                <div className="mt-4">
                  <svg
                    viewBox="0 0 600 180"
                    className="h-44 w-full overflow-visible"
                    role="img"
                    aria-label="Calories versus daily goal bar chart"
                  >
                    {(() => {
                      const goalY =
                        160 - (profile.adaptive_tdee / maxCalInWindow) * 140;
                      return (
                        <line
                          x1="0"
                          y1={goalY}
                          x2="600"
                          y2={goalY}
                          stroke="var(--text-muted)"
                          strokeDasharray="4 4"
                          strokeOpacity="0.5"
                        />
                      );
                    })()}

                    {windowDays.map((d, idx) => {
                      const slotWidth = 600 / Math.max(1, windowDays.length);
                      const barW = Math.max(6, slotWidth * 0.62);
                      const x = idx * slotWidth + (slotWidth - barW) / 2;
                      const budget =
                        profile.adaptive_tdee +
                        computeStepBurn(weightKg, d.steps) +
                        d.workoutBurnKcal;
                      const h = Math.max(
                        d.kcal > 0 ? 4 : 2,
                        (d.kcal / maxCalInWindow) * 140
                      );
                      const y = 160 - h;
                      const isOver = d.kcal > budget;
                      const fill =
                        d.kcal === 0
                          ? "var(--border-card)"
                          : isOver
                            ? "#FF6B5B"
                            : "#C6F432";

                      return (
                        <g
                          key={d.date}
                          onMouseEnter={() => setHoveredChartDay(d)}
                          onMouseLeave={() => setHoveredChartDay(null)}
                          onClick={() =>
                            router.push(`/dashboard?date=${d.date}`)
                          }
                          className="cursor-pointer"
                        >
                          <rect
                            x={x}
                            y={y}
                            width={barW}
                            height={h}
                            rx={Math.min(4, barW / 2)}
                            fill={fill}
                          >
                            <title>
                              {`${formatShortDay(d.date)}: ${Math.round(
                                d.kcal
                              )} kcal / ${budget} kcal`}
                            </title>
                          </rect>
                          {(range === "7d" || idx % 5 === 0) && (
                            <text
                              x={x + barW / 2}
                              y="176"
                              textAnchor="middle"
                              fontSize="10"
                              fill="var(--text-muted)"
                            >
                              {d.date.slice(8)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>

                  <div className="mt-2 flex items-center gap-4 text-[11px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#C6F432]" />
                      Within budget
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#FF6B5B]" />
                      Over budget
                    </span>
                  </div>
                </div>
              </section>

              {/* MyFitnessPal-style Nutrients Table (Avg | Goal | Left) + Macro % Split */}
              {(() => {
                const avgMacroKcal = Math.max(
                  1,
                  kpis.avgProtein * 4 + kpis.avgCarbs * 4 + kpis.avgFat * 9
                );
                const goalMacroKcal = Math.max(
                  1,
                  targets.proteinTargetG * 4 +
                    targets.carbsTargetG * 4 +
                    targets.fatTargetG * 9
                );
                const avgSplit = {
                  protein: Math.round(
                    ((kpis.avgProtein * 4) / avgMacroKcal) * 100
                  ),
                  carbs: Math.round(((kpis.avgCarbs * 4) / avgMacroKcal) * 100),
                  fat: Math.round(((kpis.avgFat * 9) / avgMacroKcal) * 100),
                };
                const goalSplit = {
                  protein: Math.round(
                    ((targets.proteinTargetG * 4) / goalMacroKcal) * 100
                  ),
                  carbs: Math.round(
                    ((targets.carbsTargetG * 4) / goalMacroKcal) * 100
                  ),
                  fat: Math.round(
                    ((targets.fatTargetG * 9) / goalMacroKcal) * 100
                  ),
                };

                const nutrientRows = [
                  {
                    label: "Protein",
                    avg: `${kpis.avgProtein}g`,
                    goal: `${targets.proteinTargetG}g`,
                    left: `${Math.max(0, targets.proteinTargetG - kpis.avgProtein)}g`,
                    pct: Math.min(
                      100,
                      Math.round(
                        (kpis.avgProtein / Math.max(1, targets.proteinTargetG)) *
                          100
                      )
                    ),
                    color: "#C6F432",
                  },
                  {
                    label: "Carbs",
                    avg: `${kpis.avgCarbs}g`,
                    goal: `${targets.carbsTargetG}g`,
                    left: `${Math.max(0, targets.carbsTargetG - kpis.avgCarbs)}g`,
                    pct: Math.min(
                      100,
                      Math.round(
                        (kpis.avgCarbs / Math.max(1, targets.carbsTargetG)) * 100
                      )
                    ),
                    color: "#34D399",
                  },
                  {
                    label: "Fat",
                    avg: `${kpis.avgFat}g`,
                    goal: `${targets.fatTargetG}g`,
                    left: `${Math.max(0, targets.fatTargetG - kpis.avgFat)}g`,
                    pct: Math.min(
                      100,
                      Math.round(
                        (kpis.avgFat / Math.max(1, targets.fatTargetG)) * 100
                      )
                    ),
                    color: "#FF6B5B",
                  },
                  {
                    label: "Water",
                    avg: `${(kpis.avgWaterMl / 1000).toFixed(1)}L`,
                    goal: `${(kpis.waterTarget / 1000).toFixed(1)}L`,
                    left: `${Math.max(
                      0,
                      (kpis.waterTarget - kpis.avgWaterMl) / 1000
                    ).toFixed(1)}L`,
                    pct: Math.min(
                      100,
                      Math.round(
                        (kpis.avgWaterMl / Math.max(1, kpis.waterTarget)) * 100
                      )
                    ),
                    color: "#22D3EE",
                  },
                ];

                return (
                  <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold">
                        Nutrients Breakdown ({rangeLabel} Daily Avg)
                      </h2>
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        Avg · Goal · Left
                      </span>
                    </div>

                    <div className="mt-4 space-y-3.5">
                      {nutrientRows.map((row) => (
                        <div key={row.label} className="space-y-1.5">
                          <div className="grid grid-cols-4 items-center text-xs">
                            <span className="font-semibold">{row.label}</span>
                            <span className="text-right font-semibold tabular-nums">
                              {row.avg}
                            </span>
                            <span className="text-right tabular-nums text-[var(--text-muted)]">
                              {row.goal}
                            </span>
                            <span className="text-right font-medium tabular-nums text-[var(--accent)]">
                              {row.left} left
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border-card)]">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${row.pct}%`,
                                backgroundColor: row.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-5 border-t border-[var(--border-card)] pt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">Macro % Split</span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Avg % vs Goal %
                        </span>
                      </div>
                      <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-[var(--border-card)]">
                        <div
                          style={{
                            width: `${avgSplit.protein}%`,
                            backgroundColor: "#C6F432",
                          }}
                        />
                        <div
                          style={{
                            width: `${avgSplit.carbs}%`,
                            backgroundColor: "#34D399",
                          }}
                        />
                        <div
                          style={{
                            width: `${avgSplit.fat}%`,
                            backgroundColor: "#FF6B5B",
                          }}
                        />
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
                        <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-2">
                          <p className="font-semibold">Protein</p>
                          <p className="text-[var(--text-muted)]">
                            {avgSplit.protein}% (goal {goalSplit.protein}%)
                          </p>
                        </div>
                        <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-2">
                          <p className="font-semibold">Carbs</p>
                          <p className="text-[var(--text-muted)]">
                            {avgSplit.carbs}% (goal {goalSplit.carbs}%)
                          </p>
                        </div>
                        <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-2">
                          <p className="font-semibold">Fat</p>
                          <p className="text-[var(--text-muted)]">
                            {avgSplit.fat}% (goal {goalSplit.fat}%)
                          </p>
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })()}
            </div>

            <div className="lg:col-span-5">
              {/* AI Meal Picks for Tomorrow */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="text-base font-semibold">
                      AI Meal Picks for Tomorrow
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingAiPicks}
                      onClick={() => void handleRefreshAiPicks()}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${
                          loadingAiPicks ? "animate-spin" : ""
                        }`}
                      />
                      <span>Refresh with AI</span>
                    </button>
                  </div>
                </div>

                <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                  Tailored for your {profile.diet_type} diet &amp; macro gap.
                  Like or skip to personalize your next picks.
                </p>

                {banditFeedbackMsg && (
                  <p
                    role="status"
                    className="mt-2.5 rounded-xl border border-[var(--accent)] bg-[var(--bg-page)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    {banditFeedbackMsg}
                  </p>
                )}

                {loadingAiPicks ? (
                  <div className="mt-4">
                    <HealthyTipLoader
                      compact
                      label="Generating AI meal picks..."
                    />
                  </div>
                ) : aiRefreshedPicks && aiRefreshedPicks.length > 0 ? (
                  <div className="mt-4 space-y-3">
                    {aiRefreshedPicks.slice(0, 3).map((pick) => (
                      <div
                        key={pick.name}
                        className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                              AI Pick · {pick.mealSlot}
                            </span>
                            <h3 className="mt-0.5 text-sm font-semibold">
                              {pick.name}
                            </h3>
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                              {pick.portionLabel} · {pick.kcal} kcal ·{" "}
                              <strong>{pick.proteinG}g Protein</strong> ·{" "}
                              {pick.carbsG}g Carbs · {pick.fatG}g Fat
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={loggingPickName === pick.name}
                            onClick={() => void handleQuickLogPick(pick)}
                            className="dm-btn-primary inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    {banditRecommendations.slice(0, 3).map(({ arm, pulls }) => (
                      <div
                        key={arm.id}
                        className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                              {arm.mealSlot} · Smart Pick
                              {pulls > 0 ? ` · ${pulls} rated` : ""}
                            </span>
                            <h3 className="mt-0.5 text-sm font-semibold">
                              {arm.name}
                            </h3>
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                              {arm.portionLabel} · {arm.kcal} kcal ·{" "}
                              <strong>{arm.proteinG}g Protein</strong> ·{" "}
                              {arm.carbsG}g Carbs · {arm.fatG}g Fat
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={loggingPickName === arm.name}
                              onClick={() =>
                                void handleQuickLogPick({
                                  name: arm.name,
                                  portionLabel: arm.portionLabel,
                                  kcal: arm.kcal,
                                  proteinG: arm.proteinG,
                                  carbsG: arm.carbsG,
                                  fatG: arm.fatG,
                                  mealSlot: arm.mealSlot,
                                })
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-2.5 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Add</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleBanditFeedback(arm.id, arm.name, 1)
                              }
                              aria-label={`Like ${arm.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            >
                              <ThumbsUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleBanditFeedback(arm.id, arm.name, -0.5)
                              }
                              aria-label={`Skip ${arm.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)] transition-colors hover:border-[var(--coral)] hover:text-[var(--coral)]"
                            >
                              <ThumbsDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 3: ACTIVITY (Protein & Steps Trend + Workout Volume & Strength + Consistency) */}
        {progressTab === "activity" && (
          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              {/* Protein & Steps Trend Chart */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Footprints className="h-4 w-4 text-[#22D3EE]" />
                    <h2 className="text-base font-semibold">
                      Protein &amp; Steps Trend
                    </h2>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#22D3EE]" />
                      Protein (g)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#C6F432]" />
                      Steps
                    </span>
                  </div>
                </div>

                <div className="mt-4 h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={proteinStepsChartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border-card)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="day"
                        tick={{ fontSize: 10, fill: "#9CA3AF" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="left"
                        tick={{ fontSize: 10, fill: "#22D3EE" }}
                        axisLine={false}
                        tickLine={false}
                        width={34}
                        unit="g"
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{
                          fontSize: 10,
                          fill: isLight ? "#14213D" : "#C6F432",
                        }}
                        axisLine={false}
                        tickLine={false}
                        width={40}
                        tickFormatter={(v: number) =>
                          v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                        }
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isLight ? "#FAF6EE" : "#141416",
                          borderColor: isLight ? "#DDD2BF" : "#232327",
                          borderRadius: "12px",
                          fontSize: "12px",
                        }}
                        formatter={(val, name) => {
                          const num = Number(val || 0);
                          if (String(name).includes("Protein")) {
                            return [`${num}g Protein`, "Protein"];
                          }
                          return [`${num.toLocaleString("en-IN")} Steps`, "Steps"];
                        }}
                        labelFormatter={(_, payload) =>
                          payload?.[0]?.payload?.fullDate || ""
                        }
                      />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="proteinG"
                        name="Protein (g)"
                        stroke="#22D3EE"
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="steps"
                        name="Steps"
                        stroke={isLight ? "#14213D" : "#C6F432"}
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </section>

              {/* Workout Volume & Strength Trend (Recharts) */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Dumbbell className="h-4 w-4 text-[var(--accent)]" />
                    <h2 className="text-base font-semibold">
                      Workout Volume &amp; Strength Trend
                    </h2>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    Volume (kg) &amp; Working Sets
                  </span>
                </div>

                <div className="mt-4 h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={workoutChartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border-card)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="day"
                        tick={{ fontSize: 10, fill: "#9CA3AF" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="left"
                        tick={{ fontSize: 10, fill: "#9CA3AF" }}
                        axisLine={false}
                        tickLine={false}
                        width={36}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{ fontSize: 10, fill: "#9CA3AF" }}
                        axisLine={false}
                        tickLine={false}
                        width={26}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isLight ? "#FAF6EE" : "#141416",
                          borderColor: isLight ? "#DDD2BF" : "#232327",
                          borderRadius: "12px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey="volumeKg"
                        name="Volume (kg)"
                        fill={isLight ? "#14213D" : "#C6F432"}
                        radius={[4, 4, 0, 0]}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="sets"
                        name="Sets"
                        stroke="#22D3EE"
                        strokeWidth={2.5}
                        dot={{ r: 2.5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>

            <div className="space-y-6 lg:col-span-5">
              {/* Hydration & Protein Consistency Card */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Droplets className="h-4 w-4 text-[#22D3EE]" />
                    <h2 className="text-base font-semibold">
                      {range === "7d" ? "Weekly" : "30-Day"} Hydration &amp;
                      Protein Consistency
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-[var(--accent)]">
                    Best Streak: {kpis.bestStreak}d
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      {rangeLabel} Avg Water
                    </p>
                    <p className="mt-1 text-lg font-bold text-[#22D3EE]">
                      {(kpis.avgWaterMl / 1000)
                        .toFixed(2)
                        .replace(/\.?0+$/, "")}
                      L
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      vs{" "}
                      {(kpis.waterTarget / 1000)
                        .toFixed(2)
                        .replace(/\.?0+$/, "")}
                      L target
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      Protein Hit Rate
                    </p>
                    <p className="mt-1 text-lg font-bold text-[var(--accent)]">
                      {kpis.proteinAvgCompletionPct}% avg
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {kpis.proteinHitDays}/{kpis.mealLoggedCount} days hit
                      ≥85% ({kpis.proteinThresholdG}g)
                    </p>
                  </div>
                </div>
              </section>

              {/* Training & Steps Summary Card */}
              <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
                <div className="flex items-center gap-2">
                  <Dumbbell className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-base font-semibold">
                    {range === "7d" ? "7-Day" : "30-Day"} Training Volume
                  </h2>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      Total Lifted
                    </p>
                    <p className="mt-1 text-xl font-bold text-[var(--accent)]">
                      {kpis.totalVolumeLifted.toLocaleString("en-IN")} kg
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      weighted exercises
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      Avg Daily Steps
                    </p>
                    <p className="mt-1 text-xl font-bold text-[#22D3EE]">
                      {kpis.avgSteps.toLocaleString("en-IN")}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      active days pace
                    </p>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}
          </>
        )}

        <DynamicQuoteFooter pageContext="progress" />
      </div>

      <WeeklyShareCardModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        stats={shareStats}
      />

      <BottomNav />
    </div>
  );
}
