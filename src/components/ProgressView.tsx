"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Calendar as CalendarIcon,
  Check,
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
import { computeThreeTrackStreaks } from "@/lib/streaks";
import { computeBodyweightReps } from "@/lib/workouts";
import { InfoTooltip } from "@/components/InfoTooltip";
import { ThemeToggle, useThemeMode } from "@/components/ThemeToggle";
import { BottomNav } from "@/components/BottomNav";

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
}

function formatShortDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function getMonthGrid(todayDate: string): {
  monthTitle: string;
  leadingEmpty: number;
  days: string[];
} {
  const [year, month] = todayDate.split("-").map(Number);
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
  dailyData,
  workoutLogs,
  todayStepLogId,
  initialBanditState,
}: ProgressViewProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const theme = useThemeMode();
  const isLight = theme === "light";

  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [dataRows, setDataRows] = useState<DailyAggregate[]>(dailyData);
  const [allWorkouts, setAllWorkouts] =
    useState<OfflineWorkoutLog[]>(workoutLogs);
  const [stepId, setStepId] = useState<string>(
    () => todayStepLogId ?? safeUUID()
  );
  const [weightInput, setWeightInput] = useState<string>(() => {
    const todayWeight = dailyData.find((d) => d.date === todayDate)?.weightKg;
    return String(todayWeight ?? profile.weight_kg ?? 70);
  });
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightSavedMsg, setWeightSavedMsg] = useState<string | null>(null);
  const [weightWarning, setWeightWarning] = useState<string | null>(null);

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

  const weightKg = Number(profile.weight_kg) || 70;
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

  const dayMap = useMemo(
    () => new Map(dataRows.map((r) => [r.date, r])),
    [dataRows]
  );

  const last7Days = useMemo(() => dataRows.slice(-7), [dataRows]);
  const windowDays = useMemo(
    () => (range === "7d" ? dataRows.slice(-7) : dataRows.slice(-30)),
    [dataRows, range]
  );

  // Summary KPIs (strict: days with 0 logged calories do NOT count as adherent)
  const kpis = useMemo(() => {
    const mealLogged7 = last7Days.filter((d) => d.kcal > 0);
    const activeLogged7 = last7Days.filter(
      (d) => d.kcal > 0 || d.steps > 0 || d.workoutSets > 0
    );
    const mealDiv = Math.max(1, mealLogged7.length);
    const stepDiv = Math.max(1, activeLogged7.length);

    const avgKcal =
      mealLogged7.length > 0
        ? Math.round(mealLogged7.reduce((s, d) => s + d.kcal, 0) / mealDiv)
        : 0;
    const avgProtein =
      mealLogged7.length > 0
        ? Math.round(
            mealLogged7.reduce((s, d) => s + d.protein, 0) / mealDiv
          )
        : 0;
    const avgSteps =
      activeLogged7.length > 0
        ? Math.round(
            activeLogged7.reduce((s, d) => s + d.steps, 0) / stepDiv
          )
        : 0;

    // 7d adherence strictly over meal-logged days; 0% when no logs exist
    const adherent7 = mealLogged7.filter((d) => {
      const budget =
        profile.adaptive_tdee +
        computeStepBurn(weightKg, d.steps) +
        d.workoutBurnKcal;
      return d.kcal <= budget * 1.05;
    }).length;
    const adherencePct7d =
      mealLogged7.length > 0
        ? Math.round((adherent7 / mealLogged7.length) * 100)
        : 0;
    const adherenceRate7d =
      mealLogged7.length > 0 ? adherent7 / mealLogged7.length : 0;

    // Current & best logging streak across fetched window
    let currentStreak = 0;
    const rev = [...dataRows].reverse();
    let started = false;
    for (let i = 0; i < rev.length; i++) {
      const hasLog =
        rev[i].kcal > 0 || rev[i].steps > 0 || rev[i].workoutSets > 0;
      if (i === 0 && !hasLog) continue;
      if (hasLog) {
        started = true;
        currentStreak++;
      } else if (started || i > 0) {
        break;
      }
    }

    let bestStreak = 0;
    let running = 0;
    for (const d of dataRows) {
      if (d.kcal > 0 || d.steps > 0 || d.workoutSets > 0) {
        running++;
        if (running > bestStreak) bestStreak = running;
      } else {
        running = 0;
      }
    }

    // Hydration & Protein consistency (7d)
    const hasRecentStrength = last7Days.some((d) => d.workoutSets > 0);
    const waterTarget = computeWaterTargetMl(
      weightKg,
      avgSteps,
      hasRecentStrength
    );
    const avgWaterMl = Math.round(
      last7Days.reduce((s, d) => s + d.waterMl, 0) / 7
    );
    const proteinHitDays = mealLogged7.filter(
      (d) => d.protein >= targets.proteinTargetG * 0.85
    ).length;
    const proteinAvgCompletionPct =
      mealLogged7.length > 0
        ? Math.round(
            mealLogged7.reduce(
              (s, d) =>
                s +
                Math.min(
                  100,
                  (d.protein / Math.max(1, targets.proteinTargetG)) * 100
                ),
              0
            ) / mealLogged7.length
          )
        : 0;
    const proteinThresholdG = Math.round(targets.proteinTargetG * 0.85);

    // Workout KPIs across selected window (7d or 30d)
    const workoutDays = windowDays.filter((d) => d.workoutSets > 0);
    const workoutsCompleted = workoutDays.length;
    const totalVolumeLifted = Math.round(
      windowDays.reduce((s, d) => s + d.workoutVolumeKg, 0)
    );

    // Training Day vs Rest Day Adherence
    const trainingMealDays = windowDays.filter(
      (d) => d.workoutSets > 0 && d.kcal > 0
    );
    const restMealDays = windowDays.filter(
      (d) => d.workoutSets === 0 && d.kcal > 0
    );
    const avgTrainKcal =
      trainingMealDays.length > 0
        ? Math.round(
            trainingMealDays.reduce((s, d) => s + d.kcal, 0) /
              trainingMealDays.length
          )
        : 0;
    const avgTrainProtein =
      trainingMealDays.length > 0
        ? Math.round(
            trainingMealDays.reduce((s, d) => s + d.protein, 0) /
              trainingMealDays.length
          )
        : 0;
    const avgRestKcal =
      restMealDays.length > 0
        ? Math.round(
            restMealDays.reduce((s, d) => s + d.kcal, 0) / restMealDays.length
          )
        : 0;
    const avgRestProtein =
      restMealDays.length > 0
        ? Math.round(
            restMealDays.reduce((s, d) => s + d.protein, 0) /
              restMealDays.length
          )
        : 0;

    return {
      avgKcal,
      avgProtein,
      avgSteps,
      mealLoggedCount7d: mealLogged7.length,
      adherencePct7d,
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
      avgTrainKcal,
      avgTrainProtein,
      avgRestKcal,
      avgRestProtein,
      trainDayCount: trainingMealDays.length,
      restDayCount: restMealDays.length,
    };
  }, [
    last7Days,
    windowDays,
    dataRows,
    profile.adaptive_tdee,
    weightKg,
    targets,
  ]);

  // Top Lifts Progressive Overload mini-table
  const topLifts = useMemo(() => {
    const byExercise = new Map<
      string,
      {
        name: string;
        sessions: Array<{ date: string; weight: number; volume: number }>;
      }
    >();

    for (const w of allWorkouts) {
      if (/(stretch|mobility|warm-up|warmup)/i.test(w.exercise_name)) continue;
      const wt = Number(w.weight_kg || 0);
      const vol =
        wt > 0 ? Number(w.sets || 0) * Number(w.reps || 0) * wt : 0;
      const existing = byExercise.get(w.exercise_id) ?? {
        name: w.exercise_name,
        sessions: [],
      };
      existing.sessions.push({
        date: w.log_date,
        weight: Number(w.weight_kg || 0),
        volume: vol,
      });
      byExercise.set(w.exercise_id, existing);
    }

    return Array.from(byExercise.values())
      .map((entry) => {
        const first = entry.sessions[0];
        const latest = entry.sessions[entry.sessions.length - 1];
        const pctChange =
          first && first.volume > 0 && entry.sessions.length > 1
            ? Math.round(((latest.volume - first.volume) / first.volume) * 100)
            : 0;
        return {
          name: entry.name,
          sessions: entry.sessions.length,
          latestWeight: latest.weight,
          latestVolume: Math.round(latest.volume),
          pctChange,
        };
      })
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 4);
  }, [allWorkouts]);

  const todayStats = dayMap.get(todayDate) ?? {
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
  };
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

      setDataRows((prev) =>
        prev.map((row) =>
          row.date === todayDate ? { ...row, weightKg: roundedWeight } : row
        )
      );
      setWeightSavedMsg(`Saved ${roundedWeight} kg for today.`);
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

  const monthGrid = useMemo(() => getMonthGrid(todayDate), [todayDate]);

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
      mealStreakDays: threeTrackStreaks.mealStreakDays,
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
    <div className="relative min-h-screen pb-32 text-[var(--text-primary)]">
      <AmbientBackdrop
        darkImage="/images/bg-progress.jpg"
        lightImage="/images/bg-progress.jpg"
      />

      <div className="relative z-10 mx-auto max-w-6xl px-3 pt-4 sm:px-6 sm:pt-6">
        <PageHeroBanner
          eyebrow="Food + Strength Analytics"
          title="Progress & ML Insights"
          subtitle="Track your weekly calories, protein, weight & strength gains."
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

        {/* Summary KPI Strip (Food + Workouts + Weight Logger) */}
        <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              7d Avg Calories
            </p>
            <p className="mt-1.5 text-2xl font-bold">{kpis.avgKcal}</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              goal {profile.adaptive_tdee} kcal
            </p>
          </div>

          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              7d Avg Protein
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
              Daily Streak
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--accent)]">
              {kpis.currentStreak}d
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              {kpis.mealLoggedCount7d > 0
                ? `${kpis.adherencePct7d}% 7d adherence`
                : "0% · Nothing added yet"}
            </p>
          </div>

          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Workouts ({range})
            </p>
            <p className="mt-1.5 text-2xl font-bold">
              {kpis.workoutsCompleted}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              sessions completed
            </p>
          </div>

          <div className="dm-card p-4 transition-all duration-200 hover:-translate-y-0.5">
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <span>Volume ({range})</span>
              <InfoTooltip text="Volume Lifted = Sets × Reps × Weight (kg). Higher volume over time means you're getting stronger." />
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[var(--accent)]">
              {kpis.totalVolumeLifted.toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              kg lifted
              {shareStats.bodyweightReps > 0
                ? ` · +${shareStats.bodyweightReps} bw reps`
                : ""}
            </p>
          </div>

          <form
            onSubmit={handleSaveWeight}
            className="dm-card col-span-2 p-4 sm:col-span-3 lg:col-span-1"
          >
            <label
              htmlFor="today-weight-kg"
              className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              <Scale className="h-3 w-3 text-[var(--accent)]" />
              <span>Today&apos;s Weight</span>
            </label>
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                id="today-weight-kg"
                type="number"
                step="0.1"
                min={30}
                max={250}
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1.5 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingWeight}
                aria-label="Save weight"
                className="dm-btn-primary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
            {weightSavedMsg && (
              <p className="mt-1 text-[10px] text-[var(--accent)]">
                {weightSavedMsg}
              </p>
            )}
          </form>
        </section>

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
                  setWeightInput(String(todayStats.weightKg ?? profile.weight_kg ?? 70));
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

        {/* Charts & Calendar Bento Grid */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left 7 cols: Charts + Weekly Hydration & Protein Consistency */}
          <div className="space-y-6 lg:col-span-7">
            {/* 1) Calories vs. Daily Goal Bar Chart */}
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

            {/* 2) Workout Volume & Strength Trend (Recharts) */}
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
                      strokeWidth={2}
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* 3) Protein & Steps Trend Chart */}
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
                      tick={{ fontSize: 10, fill: isLight ? "#14213D" : "#C6F432" }}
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

            {/* 4) Weight Trend Line Chart */}
            <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-base font-semibold">Weight Trend</h2>
                </div>
                {weightPoints.length > 0 && (
                  <span className="text-xs font-semibold text-[var(--accent)]">
                    Latest: {weightPoints[weightPoints.length - 1].weight} kg
                  </span>
                )}
              </div>

              {weightPoints.length === 0 ? (
                <p className="mt-4 text-xs text-[var(--text-muted)]">
                  No weight entries in this period yet. Enter today&apos;s weight
                  in the KPI strip above to start plotting your trend.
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

            {/* 5) Weekly Hydration & Protein Consistency Card (directly below Weight Trend) */}
            <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Droplets className="h-4 w-4 text-[#22D3EE]" />
                  <h2 className="text-base font-semibold">
                    Weekly Hydration &amp; Protein Consistency
                  </h2>
                </div>
                <span className="text-xs font-semibold text-[var(--accent)]">
                  Best Streak: {kpis.bestStreak}d
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    7d Avg Water
                  </p>
                  <p className="mt-1 text-lg font-bold text-[#22D3EE]">
                    {(kpis.avgWaterMl / 1000).toFixed(2).replace(/\.?0+$/, "")}L
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    vs {(kpis.waterTarget / 1000).toFixed(2).replace(/\.?0+$/, "")}L target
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
                    {kpis.proteinHitDays}/{kpis.mealLoggedCount7d} days hit
                    ≥85% ({kpis.proteinThresholdG}g)
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    Train vs Rest Day
                  </p>
                  <p className="mt-1 text-xs font-semibold leading-snug">
                    {kpis.trainDayCount > 0
                      ? `Train: ${kpis.avgTrainKcal.toLocaleString("en-IN")} kcal · ${kpis.avgTrainProtein}g Protein`
                      : "Train: No lifts yet"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    Rest:{" "}
                    {kpis.restDayCount > 0
                      ? `${kpis.avgRestKcal.toLocaleString("en-IN")} kcal`
                      : "—"}
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Right 5 cols: Calendar Heatmap + Top Lifts + Deficit Risk + LinUCB Bandit */}
          <div className="space-y-6 lg:col-span-5">
            {/* Monthly Progress Calendar Heatmap (Food + Workout Marker) */}
            <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-base font-semibold">
                    {monthGrid.monthTitle}
                  </h2>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Tap day to view/edit
                </span>
              </div>

              <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((wd) => (
                  <span key={wd}>{wd}</span>
                ))}
              </div>

              <div className="mt-2 grid grid-cols-7 gap-1.5">
                {Array.from({ length: monthGrid.leadingEmpty }).map((_, i) => (
                  <div key={`empty-${i}`} />
                ))}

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
                      onClick={() => router.push(`/dashboard?date=${dateStr}`)}
                      className={`relative flex flex-col items-center justify-center rounded-xl border py-2 text-xs transition-colors ${
                        isToday
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)] font-bold"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--accent)]"
                      } disabled:cursor-not-allowed disabled:opacity-35`}
                    >
                      <span>{Number(dateStr.slice(8))}</span>
                      <div className="mt-1 flex items-center gap-1">
                        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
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

            {/* Top Lifts Progressive Overload Mini-Table */}
            <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-base font-semibold">
                    Top Lifts Progression
                  </h2>
                </div>
                <Link
                  href="/workouts"
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Workouts →
                </Link>
              </div>

              {topLifts.length === 0 ? (
                <p className="mt-3 text-xs text-[var(--text-muted)]">
                  Add strength sets on{" "}
                  <Link href="/workouts" className="text-[var(--accent)] underline">
                    /workouts
                  </Link>{" "}
                  to track progressive overload across sessions.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[var(--border-card)]">
                  {topLifts.map((lift) => (
                    <div
                      key={lift.name}
                      className="flex items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold capitalize">
                          {lift.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {lift.sessions} sessions ·{" "}
                          {lift.latestWeight > 0
                            ? `${lift.latestWeight} kg`
                            : "Bodyweight"}{" "}
                          · {lift.latestVolume} vol
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          lift.pctChange > 0
                            ? "border-[var(--accent)] text-[var(--accent)]"
                            : "border-[var(--border-card)] text-[var(--text-muted)]"
                        }`}
                      >
                        {lift.pctChange > 0
                          ? `+${lift.pctChange}%`
                          : `${lift.pctChange}%`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* ML Card 1: Evening Deficit-Breach Risk */}
            <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="flex items-center gap-1.5 text-base font-semibold">
                    <span>Evening Deficit-Breach Risk</span>
                    <InfoTooltip text="Predicts if you might go over your calorie budget tonight based on your eating & step pace." />
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  {onnxRisk && (
                    <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                      LightGBM ONNX
                      {onnxRisk.rocAuc !== null
                        ? ` · ROC-AUC ${onnxRisk.rocAuc.toFixed(2)}`
                        : ""}
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${riskBadgeClass}`}
                  >
                    {deficitRisk.level} · {deficitRisk.riskPct}%
                  </span>
                </div>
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
                {deficitRisk.factors.map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>

              <div className="mt-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3 text-xs leading-relaxed">
                <strong className="text-[var(--accent)]">Mitigation: </strong>
                {deficitRisk.mitigationTip}
              </div>
            </section>

            {/* RL Card 2: LinUCB Contextual Bandit + Refresh with AI + 1-Tap Log */}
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
                Ranked for your {profile.diet_type} diet &amp; macro gap via
                LinUCB Bandit. Like/skip to adapt, or add directly.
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
                  {banditRecommendations.slice(0, 3).map(({ arm, ucbScore, pulls }) => (
                    <div
                      key={arm.id}
                      className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                            {arm.mealSlot} · UCB {ucbScore}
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
