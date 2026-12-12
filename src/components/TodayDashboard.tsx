"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  Calendar,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Droplets,
  Dumbbell,
  Edit3,
  Flame,
  Footprints,
  LogOut,
  MessageSquare,
  Minus,
  Moon as MoonIcon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Target,
  Trash2,
  TrendingDown,
  Utensils,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  computeNutritionTargets,
  computeStepBurn,
  computeWaterTargetMl,
  type DietType,
  type TrainingEnv,
  type UserProfileRecord,
} from "@/lib/nutrition";
import { computeSmartActionPlan } from "@/lib/smartRecommendations";
import {
  computeBodyweightReps,
  computeSessionVolumeKg,
  getRecommendedSplit,
} from "@/lib/workouts";
import { InfoTooltip } from "@/components/InfoTooltip";
import { KaizenLogo } from "@/components/KaizenLogo";
import { safeUUID } from "@/lib/uuid";
import {
  clearPrivateLocalCache,
  getDb,
  type OfflineMealLog,
  type OfflineSavedCombo,
  type OfflineWorkoutLog,
} from "@/lib/db";
import {
  cacheRemoteMealsForDate,
  cacheRemoteStepLogForDate,
  cacheRemoteWorkoutsForDate,
  deleteMealOfflineFirst,
  flushOfflineQueue,
  loadSavedCombos,
  saveMealOfflineFirst,
  saveStepsOfflineFirst,
  syncFoodsToIndexedDb,
} from "@/lib/sync";
import type { ThreeTrackStreaks } from "@/lib/streaks";
import type { AiMealPick } from "@/app/api/ai-picks/route";
import { formatAiErrorMessage } from "@/lib/aiError";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { PageHeroBanner } from "@/components/PageHeroBanner";
import { DynamicQuoteFooter } from "@/components/DynamicQuoteFooter";
import { HealthyTipLoader } from "@/components/HealthyTipLoader";
import { ThemeToggle, useThemeMode } from "@/components/ThemeToggle";
import { OfflineStatusPill } from "@/components/OfflineStatusPill";
import { BottomNav } from "@/components/BottomNav";
import { FoodSearchModal, type MealSlot } from "@/components/FoodSearchModal";
import { LiveWalkTracker } from "@/components/LiveWalkTracker";
import { useUserSession } from "@/components/UserSessionProvider";
import {
  AiScannerModal,
  type ScannerTab,
} from "@/components/AiScannerModal";

export interface MealLogRecord {
  id: string;
  user_id: string;
  log_date: string;
  meal_slot: MealSlot;
  food_name: string;
  quantity_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  trust_badge: string | null;
  created_at?: string;
}

export interface StepLogRecord {
  id: string;
  user_id: string;
  log_date: string;
  steps: number;
  weight_kg: number | null;
  water_ml?: number | null;
}

interface TodayDashboardProps {
  userId: string;
  userEmail: string;
  todayDate: string;
  maxDate: string;
  profile: UserProfileRecord;
  initialMeals: MealLogRecord[];
  initialStepLog: StepLogRecord | null;
  initialWorkouts: OfflineWorkoutLog[];
  initialStreaks?: ThreeTrackStreaks;
  initialLastFreezeWeek?: string | null;
}

function shiftISODate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatDashboardDateLabel(
  selectedDate: string,
  maxDate: string
): string {
  if (selectedDate === maxDate) {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const label = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y, m - 1, d)));
    return `Today, ${label}`;
  }
  const yesterday = shiftISODate(maxDate, -1);
  const [y, m, d] = selectedDate.split("-").map(Number);
  const shortDate = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
  if (selectedDate === yesterday) {
    return `Yesterday, ${shortDate}`;
  }
  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
  return `${weekday}, ${shortDate}`;
}

const DIET_LABELS: Record<DietType, string> = {
  veg: "Vegetarian",
  egg: "Eggetarian",
  non_veg: "Non-Vegetarian",
};

const MEAL_SLOTS: Array<{
  slot: MealSlot;
  label: string;
  subtitle: string;
  icon: typeof Sun;
  darkBadgeClass: string;
  lightBadgeClass: string;
}> = [
  {
    slot: "breakfast",
    label: "Breakfast",
    subtitle: "Morning fuel",
    icon: Sun,
    darkBadgeClass: "border-amber-500/30 bg-amber-500/15 text-amber-400",
    lightBadgeClass: "border-amber-300 bg-amber-100 text-amber-700",
  },
  {
    slot: "lunch",
    label: "Lunch",
    subtitle: "Midday thali",
    icon: Utensils,
    darkBadgeClass:
      "border-emerald-500/30 bg-emerald-500/15 text-emerald-400",
    lightBadgeClass: "border-emerald-300 bg-emerald-100 text-emerald-700",
  },
  {
    slot: "snack",
    label: "Snack",
    subtitle: "Chai & evening",
    icon: Coffee,
    darkBadgeClass: "border-cyan-500/30 bg-cyan-500/15 text-cyan-400",
    lightBadgeClass: "border-cyan-300 bg-cyan-100 text-cyan-700",
  },
  {
    slot: "dinner",
    label: "Dinner",
    subtitle: "Light & protein-rich",
    icon: MoonIcon,
    darkBadgeClass: "border-sky-500/30 bg-sky-500/15 text-sky-400",
    lightBadgeClass: "border-slate-300 bg-slate-200 text-slate-700",
  },
];

const WALK_PACES = [
  { id: "slow", label: "Slow", rate: 80 },
  { id: "normal", label: "Normal", rate: 100 },
  { id: "brisk", label: "Brisk", rate: 120 },
] as const;

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function MacroRing({
  label,
  consumed,
  target,
  color,
}: {
  label: string;
  consumed: number;
  target: number;
  color: string;
}) {
  const pct = Math.min(100, Math.round((consumed / Math.max(1, target)) * 100));
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;
  const isOver = consumed > target;
  const roundedConsumed = Math.round(consumed);
  const diff = Math.round(target - consumed);

  return (
    <div className="flex flex-col items-center text-center">
      <p
        className="mb-1.5 text-xs font-semibold"
        style={{ color: isOver ? "var(--coral)" : color }}
      >
        {label}
      </p>
      <div className="relative flex h-20 w-20 items-center justify-center">
        <svg
          viewBox="0 0 80 80"
          className="h-20 w-20 -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="var(--border-card)"
            strokeWidth="7"
          />
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={isOver ? "var(--coral)" : color}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-tight">
          <span className="text-sm font-bold">{roundedConsumed}</span>
          <span className="text-[10px] text-[var(--text-muted)]">
            /{target}g
          </span>
        </div>
      </div>
      <p
        className={`mt-1.5 text-[11px] font-medium ${
          isOver ? "text-[var(--coral)]" : "text-[var(--text-muted)]"
        }`}
      >
        {isOver ? `${Math.abs(diff)}g over` : `${diff}g left`}
      </p>
    </div>
  );
}

export function TodayDashboard({
  userId,
  userEmail,
  todayDate,
  maxDate,
  profile,
  initialMeals,
  initialStepLog,
  initialWorkouts,
  initialStreaks,
  initialLastFreezeWeek = null,
}: TodayDashboardProps) {
  const isViewingToday = todayDate === maxDate;
  const dateLabel = formatDashboardDateLabel(todayDate, maxDate);
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { setTabCache } = useUserSession();
  const theme = useThemeMode();
  const isLight = theme === "light";

  const [meals, setMeals] = useState<MealLogRecord[]>(initialMeals);
  const [workouts, setWorkouts] =
    useState<OfflineWorkoutLog[]>(initialWorkouts);
  const [includeWorkoutBurn, setIncludeWorkoutBurn] = useState(true);
  const [savedCombos, setSavedCombos] = useState<OfflineSavedCombo[]>([]);
  const [loggingComboId, setLoggingComboId] = useState<string | null>(null);
  const [freezeWeek, setFreezeWeek] = useState<string | null>(
    initialLastFreezeWeek
  );
  const [activatingFreeze, setActivatingFreeze] = useState(false);
  const [hydrationReminderOn, setHydrationReminderOn] = useState(false);
  const [nextReminderAt, setNextReminderAt] = useState<number | null>(null);
  const [reminderCountdown, setReminderCountdown] = useState<string | null>(null);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [currentHourLocal, setCurrentHourLocal] = useState<number>(() =>
    new Date().getHours()
  );

  const [stepLogId, setStepLogId] = useState<string>(
    () => initialStepLog?.id ?? safeUUID()
  );
  const [steps, setSteps] = useState<number>(initialStepLog?.steps ?? 0);
  const [waterMl, setWaterMl] = useState<number>(
    Number(initialStepLog?.water_ml ?? 0)
  );
  const [manualStepsInput, setManualStepsInput] = useState<string>(
    String(initialStepLog?.steps ?? 0)
  );

  // Time-to-Steps logger state
  const [walkMinutes, setWalkMinutes] = useState<string>("30");
  const [walkPace, setWalkPace] = useState<(typeof WALK_PACES)[number]["id"]>(
    "normal"
  );
  const [savingSteps, setSavingSteps] = useState(false);

  // Header UI state
  const [menuOpen, setMenuOpen] = useState(false);
  const [waterImgFailed, setWaterImgFailed] = useState(false);

  // Offline sync status
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  // AI Refresh Picks state
  const [aiPicks, setAiPicks] = useState<AiMealPick[] | null>(null);
  const [excludedAiDishes, setExcludedAiDishes] = useState<string[]>([]);
  const [loadingAiPicks, setLoadingAiPicks] = useState(false);
  const [loggingPickName, setLoggingPickName] = useState<string | null>(null);

  // Modals: Indian Food Search + AI Scanner
  const [modalOpen, setModalOpen] = useState(false);
  const [activeSlot, setActiveSlot] = useState<MealSlot>("breakfast");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerTab, setScannerTab] = useState<ScannerTab>("meal");
  const [deletingMealId, setDeletingMealId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const refreshPendingCount = useCallback(async () => {
    const db = getDb();
    if (!db) return;
    const [mCount, sCount, wCount] = await Promise.all([
      db.meal_logs
        .where("user_id")
        .equals(userId)
        .filter((m) => m.synced === 0)
        .count(),
      db.step_logs
        .where("user_id")
        .equals(userId)
        .filter((s) => s.synced === 0)
        .count(),
      db.workout_logs
        .where("user_id")
        .equals(userId)
        .filter((w) => w.synced === 0)
        .count(),
    ]);
    setPendingCount(mCount + sCount + wCount);
  }, [userId]);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      await flushOfflineQueue(supabase, userId);
      await syncFoodsToIndexedDb(supabase);
      await refreshPendingCount();
    } finally {
      setSyncing(false);
    }
  }, [supabase, userId, refreshPendingCount]);

  useEffect(() => {
    let active = true;

    async function hydrateOfflineCache() {
      const [mergedMeals, mergedStep, mergedWorkouts, combos] = await Promise.all([
        cacheRemoteMealsForDate(userId, todayDate, initialMeals),
        cacheRemoteStepLogForDate(userId, todayDate, initialStepLog),
        cacheRemoteWorkoutsForDate(userId, todayDate, initialWorkouts),
        loadSavedCombos(supabase, userId),
      ]);

      if (!active) return;
      setMeals(mergedMeals);
      setWorkouts(mergedWorkouts);
      setSavedCombos(combos);
      if (mergedStep) {
        setStepLogId(mergedStep.id);
        setSteps(mergedStep.steps);
        setManualStepsInput(String(mergedStep.steps));
        setWaterMl(Number(mergedStep.water_ml ?? 0));
      }
      try {
        if (localStorage.getItem("desimacro-hydration-remind") === "true") {
          setHydrationReminderOn(true);
          const storedNext = Number(
            localStorage.getItem("kaizen-hydration-next-at") || 0
          );
          const targetTs =
            storedNext > Date.now()
              ? storedNext
              : Date.now() + 2 * 60 * 60 * 1000;
          setNextReminderAt(targetTs);
          localStorage.setItem("kaizen-hydration-next-at", String(targetTs));
        }
      } catch {
        // ignore
      }
      await runSync();
    }

    void hydrateOfflineCache();

    const hourTimer = setInterval(() => {
      setCurrentHourLocal(new Date().getHours());
    }, 60_000);

    function handleOnline() {
      void runSync();
    }
    window.addEventListener("online", handleOnline);
    return () => {
      active = false;
      clearInterval(hourTimer);
      window.removeEventListener("online", handleOnline);
    };
  }, [
    userId,
    todayDate,
    initialMeals,
    initialStepLog,
    initialWorkouts,
    runSync,
    supabase,
  ]);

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

  const totals = useMemo(() => {
    return meals.reduce(
      (acc, m) => ({
        kcal: acc.kcal + Number(m.kcal || 0),
        protein: acc.protein + Number(m.protein_g || 0),
        carbs: acc.carbs + Number(m.carbs_g || 0),
        fat: acc.fat + Number(m.fat_g || 0),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [meals]);

  const workoutSummary = useMemo(() => {
    const totalSets = workouts.reduce((s, w) => s + Number(w.sets || 0), 0);
    const totalVolume = computeSessionVolumeKg(workouts);
    const bodyweightReps = computeBodyweightReps(workouts);
    const workoutBurn = workouts.reduce(
      (s, w) => s + Number(w.estimated_kcal || 0),
      0
    );
    const muscles = Array.from(new Set(workouts.map((w) => w.muscle_group)));
    return { totalSets, totalVolume, bodyweightReps, workoutBurn, muscles };
  }, [workouts]);

  const recommendedSplit = useMemo(
    () =>
      getRecommendedSplit({
        trainingEnv: (profile.training_env as TrainingEnv) ?? "home",
        goal: profile.goal,
        age: profile.age,
        recentMuscles48h: workoutSummary.muscles,
      }),
    [profile.training_env, profile.goal, profile.age, workoutSummary.muscles]
  );

  const dailyGoal = profile.adaptive_tdee;
  const extraStepBurn = computeStepBurn(weightKg, steps);
  const activeWorkoutBurn = includeWorkoutBurn
    ? workoutSummary.workoutBurn
    : 0;
  const effectiveBudget = dailyGoal + extraStepBurn + activeWorkoutBurn;
  const consumedKcal = Math.round(totals.kcal);
  const remainingKcal = effectiveBudget - consumedKcal;
  const isOverBudget = consumedKcal > effectiveBudget;

  const smartPlan = useMemo(
    () =>
      computeSmartActionPlan({
        dietType: profile.diet_type,
        weightKg,
        effectiveBudget,
        consumedKcal,
        proteinTargetG: targets.proteinTargetG,
        consumedProteinG: totals.protein,
        carbsTargetG: targets.carbsTargetG,
        consumedCarbsG: totals.carbs,
        fatTargetG: targets.fatTargetG,
        consumedFatG: totals.fat,
      }),
    [
      profile.diet_type,
      weightKg,
      effectiveBudget,
      consumedKcal,
      targets,
      totals,
    ]
  );

  useEffect(() => {
    setTabCache("dashboard", {
      userId,
      userEmail,
      todayDate,
      maxDate,
      profile,
      initialMeals: meals,
      initialStepLog: {
        id: stepLogId,
        user_id: userId,
        log_date: todayDate,
        steps,
        weight_kg: weightKg,
        water_ml: waterMl,
      },
      initialWorkouts: workouts,
      initialStreaks,
      initialLastFreezeWeek: freezeWeek,
    });
  }, [
    userId,
    userEmail,
    todayDate,
    maxDate,
    profile,
    meals,
    stepLogId,
    steps,
    weightKg,
    waterMl,
    workouts,
    initialStreaks,
    freezeWeek,
    setTabCache,
  ]);

  const waterTargetMl = computeWaterTargetMl(
    weightKg,
    steps,
    workouts.length > 0
  );
  const waterPct = Math.min(
    100,
    Math.round((waterMl / Math.max(1, waterTargetMl)) * 100)
  );
  const glassesConsumed = Math.round((waterMl / 250) * 10) / 10;
  const glassesTarget = Math.round(waterTargetMl / 250);

  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const caloriePct = Math.min(
    100,
    Math.round((consumedKcal / Math.max(1, effectiveBudget)) * 100)
  );
  const ringOffset =
    ringCircumference - (caloriePct / 100) * ringCircumference;

  const paceObj = WALK_PACES.find((p) => p.id === walkPace) ?? WALK_PACES[1];
  const parsedWalkMinutes = Math.max(0, Number(walkMinutes) || 0);
  const previewAddedSteps = Math.round(parsedWalkMinutes * paceObj.rate);

  async function persistStepAndWater(nextSteps: number, nextWaterMl: number) {
    const safeSteps = Math.max(0, Math.min(100000, Math.round(nextSteps)));
    const safeWater = Math.max(0, Math.min(10000, Math.round(nextWaterMl)));
    setSavingSteps(true);
    setErrorBanner(null);

    setSteps(safeSteps);
    setManualStepsInput(String(safeSteps));
    setWaterMl(safeWater);

    try {
      const saved = await saveStepsOfflineFirst(supabase, {
        id: stepLogId,
        user_id: userId,
        log_date: todayDate,
        steps: safeSteps,
        weight_kg: weightKg,
        water_ml: safeWater,
      });
      setStepLogId(saved.id);
      await refreshPendingCount();
    } catch {
      setErrorBanner("Unable to save steps/hydration locally.");
    } finally {
      setSavingSteps(false);
    }
  }

  function handleAddWalkSteps() {
    if (previewAddedSteps <= 0) return;
    void persistStepAndWater(steps + previewAddedSteps, waterMl);
  }

  function handleSaveManualSteps(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(manualStepsInput);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    void persistStepAndWater(parsed, waterMl);
  }

  function handleWaterDelta(deltaMl: number) {
    const next = Math.max(0, waterMl + deltaMl);
    void persistStepAndWater(steps, next);
  }

  function openQuickAdd(slot: MealSlot) {
    setActiveSlot(slot);
    setErrorBanner(null);
    setModalOpen(true);
  }

  function openScanner(tab: ScannerTab) {
    setScannerTab(tab);
    setErrorBanner(null);
    setScannerOpen(true);
  }

  function handleMealLogged(saved: OfflineMealLog) {
    setMeals((prev) => [...prev, saved]);
    void refreshPendingCount();
  }

  async function handleDeleteMeal(id: string) {
    setDeletingMealId(id);
    setErrorBanner(null);

    try {
      await deleteMealOfflineFirst(supabase, userId, id);
      setMeals((prev) => prev.filter((m) => m.id !== id));
      await refreshPendingCount();
    } catch {
      setErrorBanner("Could not delete meal.");
    } finally {
      setDeletingMealId(null);
    }
  }

  async function handleRefreshAiPicks() {
    setLoadingAiPicks(true);
    setErrorBanner(null);
    const currentNames =
      aiPicks && aiPicks.length > 0
        ? aiPicks.map((p) => p.name)
        : smartPlan.suggestions.map((s) => s.name);
    const excludeDishes = Array.from(
      new Set([...excludedAiDishes, ...currentNames])
    ).slice(-12);

    try {
      const res = await fetch("/api/ai-picks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remainingKcal: smartPlan.remainingKcal,
          remainingProteinG: smartPlan.remainingProteinG,
          remainingCarbsG: smartPlan.remainingCarbsG,
          remainingFatG: smartPlan.remainingFatG,
          isTrainingDay: workouts.length > 0,
          contextHint:
            workouts.length > 0
              ? `Post-workout recovery (${workoutSummary.muscles.join(", ")})`
              : "Daily balanced Indian meals",
          excludeDishes,
          refreshNonce: Date.now(),
        }),
      });
      const data = (await res.json()) as {
        picks?: AiMealPick[];
        error?: string;
      };
      if (!res.ok) {
        setErrorBanner(
          formatAiErrorMessage(
            new Error(data.error || ""),
            "Unable to fetch AI meal picks right now."
          )
        );
        return;
      }
      const nextPicks = data.picks ?? [];
      setAiPicks(nextPicks);
      setExcludedAiDishes(
        Array.from(
          new Set([...excludeDishes, ...nextPicks.map((p) => p.name)])
        ).slice(-12)
      );
    } catch {
      setErrorBanner("Network error generating AI picks.");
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
    mealSlot?: MealSlot;
  }) {
    setLoggingPickName(pick.name);
    try {
      const saved = await saveMealOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: todayDate,
        meal_slot: pick.mealSlot ?? "dinner",
        food_name: pick.name,
        quantity_label: pick.portionLabel,
        kcal: pick.kcal,
        protein_g: pick.proteinG,
        carbs_g: pick.carbsG,
        fat_g: pick.fatG,
        trust_badge: "ai_estimate",
        created_at: new Date().toISOString(),
      });
      handleMealLogged(saved);
    } finally {
      setLoggingPickName(null);
    }
  }

  async function handleUseWeeklyFreeze() {
    if (!initialStreaks || activatingFreeze) return;
    setActivatingFreeze(true);
    try {
      const wk = initialStreaks.currentIsoWeek;
      setFreezeWeek(wk);
      await supabase
        .from("profiles")
        .update({ last_freeze_week: wk })
        .eq("user_id", userId);
    } finally {
      setActivatingFreeze(false);
    }
  }

  async function handleLogSavedCombo(combo: OfflineSavedCombo) {
    if (combo.items.length === 0) return;
    setLoggingComboId(combo.id);
    try {
      const added: OfflineMealLog[] = [];
      for (const item of combo.items) {
        const saved = await saveMealOfflineFirst(supabase, {
          id: safeUUID(),
          user_id: userId,
          log_date: todayDate,
          meal_slot: combo.default_slot,
          food_name: item.food_name,
          quantity_label: item.quantity_label,
          kcal: item.kcal,
          protein_g: item.protein_g,
          carbs_g: item.carbs_g,
          fat_g: item.fat_g,
          trust_badge: "verified_db",
          created_at: new Date().toISOString(),
        });
        added.push(saved);
      }
      setMeals((prev) => [...prev, ...added]);
      await refreshPendingCount();
    } finally {
      setLoggingComboId(null);
    }
  }

  async function showHydrationNotification(body: string) {
    if (typeof window === "undefined") return;
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && "showNotification" in reg) {
          await reg.showNotification("KAIZEN · Hydration Check", {
            body,
            icon: "/images/icon-192.png",
            badge: "/images/icon-192.png",
          });
          return;
        }
      }
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("KAIZEN · Hydration Check", { body });
      }
    } catch {
      // Ignore notification delivery errors
    }
  }

  async function handleToggleHydrationReminder() {
    setReminderNotice(null);
    if (hydrationReminderOn) {
      setHydrationReminderOn(false);
      setNextReminderAt(null);
      setReminderCountdown(null);
      try {
        localStorage.setItem("desimacro-hydration-remind", "false");
        localStorage.removeItem("kaizen-hydration-next-at");
      } catch {
        // ignore
      }
      return;
    }

    if (typeof window === "undefined" || !("Notification" in window)) {
      setReminderNotice(
        "Browser notifications unavailable here — use Add to Phone Calendar (.ics) below."
      );
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setReminderNotice(
        "Notifications blocked. Enable permission or tap Add to Phone Calendar (.ics)."
      );
      return;
    }
    const nextTs = Date.now() + 2 * 60 * 60 * 1000;
    setHydrationReminderOn(true);
    setNextReminderAt(nextTs);
    try {
      localStorage.setItem("desimacro-hydration-remind", "true");
      localStorage.setItem("kaizen-hydration-next-at", String(nextTs));
    } catch {
      // ignore
    }
    setReminderNotice("2-hour hydration reminders active.");
  }

  function handleDownloadHydrationIcs() {
    const hours = [8, 10, 12, 14, 16, 18, 20];
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const dateStamp = `${y}${m}${d}`;

    const events = hours
      .map((hr) => {
        const hh = String(hr).padStart(2, "0");
        return [
          "BEGIN:VEVENT",
          `UID:kaizen-water-${hh}@kaizen.fit`,
          `DTSTAMP:${dateStamp}T000000Z`,
          `DTSTART:${dateStamp}T${hh}0000`,
          `DTEND:${dateStamp}T${hh}0500`,
          "RRULE:FREQ=DAILY",
          "SUMMARY:KAIZEN · Drink 1 Glass of Water (250 ml)",
          `DESCRIPTION:Stay on pace toward your ${(waterTargetMl / 1000).toFixed(1)}L+ daily hydration goal.`,
          "BEGIN:VALARM",
          "TRIGGER:-PT0M",
          "ACTION:DISPLAY",
          "DESCRIPTION:Time for a glass of water!",
          "END:VALARM",
          "END:VEVENT",
        ].join("\r\n");
      })
      .join("\r\n");

    const icsContent = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//KAIZEN//Hydration Reminders//EN",
      "CALSCALE:GREGORIAN",
      events,
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "kaizen-water-reminders.ics";
    a.click();
    URL.revokeObjectURL(url);
    setReminderNotice("Downloaded recurring 2h daytime water reminders (.ics).");
  }

  useEffect(() => {
    if (!hydrationReminderOn || !isViewingToday) {
      const resetTimer = setTimeout(() => setReminderCountdown(null), 0);
      return () => clearTimeout(resetTimer);
    }

    const updateTimer = () => {
      const target = nextReminderAt ?? Date.now() + 2 * 60 * 60 * 1000;
      const diffMs = target - Date.now();
      if (diffMs <= 0) {
        if (
          typeof Notification !== "undefined" &&
          Notification.permission === "granted" &&
          waterMl < waterTargetMl
        ) {
          const leftL = ((waterTargetMl - waterMl) / 1000).toFixed(1);
          void showHydrationNotification(
            `Drink 1 glass of water now (${leftL}L left to hit your 4.0L+ goal).`
          );
        }
        const nextTs = Date.now() + 2 * 60 * 60 * 1000;
        setNextReminderAt(nextTs);
        try {
          localStorage.setItem("kaizen-hydration-next-at", String(nextTs));
        } catch {
          // ignore
        }
        setReminderCountdown("2h 00m");
        return;
      }

      const totalMins = Math.max(1, Math.ceil(diffMs / 60_000));
      const h = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      setReminderCountdown(
        h > 0 ? `${h}h ${String(mins).padStart(2, "0")}m` : `${mins}m`
      );
    };

    const initTimer = setTimeout(updateTimer, 0);
    const id = setInterval(updateTimer, 30_000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(id);
    };
  }, [
    hydrationReminderOn,
    isViewingToday,
    nextReminderAt,
    waterMl,
    waterTargetMl,
  ]);

  async function handleSignOut() {
    await clearPrivateLocalCache();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const displayName =
    profile.full_name?.trim() || userEmail.split("@")[0] || "Friend";

  const waterImage = isLight
    ? "/images/water-light.png"
    : "/images/water-dark.png";

  const smartCardClasses =
    smartPlan.mode === "surplus"
      ? isLight
        ? "rounded-3xl border border-[#F0B4AE] bg-gradient-to-br from-[#FCE5E3] to-[#F4EDE0] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5"
        : "rounded-3xl border border-[#7F2932] bg-gradient-to-br from-[#4A171C] to-[#1D1012] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5"
      : isLight
        ? "rounded-3xl border border-[#C9D89C] bg-gradient-to-br from-[#EDF3D8] to-[#F4EDE0] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5"
        : "rounded-3xl border border-[#425914] bg-gradient-to-br from-[#232D0A] to-[#14160C] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5";

  const hydrationCardClasses = isLight
    ? "rounded-3xl border border-[#B6DCE8] bg-gradient-to-br from-[#E2F2F8] to-[#F4EDE0] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5"
    : "rounded-3xl border border-[#115E75] bg-gradient-to-br from-[#063B4D] to-[#0B1F2A] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5";

  const stepsCardClasses = isLight
    ? "rounded-3xl border border-[#B8DEC9] bg-gradient-to-br from-[#E3F4EC] to-[#F4EDE0] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5"
    : "rounded-3xl border border-[#145C44] bg-gradient-to-br from-[#0A3A2A] to-[#0D1E18] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5";

  return (
    <div className="relative min-h-screen pb-24 text-[var(--text-primary)]">
      <AmbientBackdrop
        darkImage="/images/hero-thali.jpg"
        lightImage="/images/hero-thali-light.png"
      />

      <div className="relative z-10 mx-auto max-w-6xl px-3 pt-4 sm:px-6 sm:pt-6">
        <PageHeroBanner
          eyebrow="Today's Overview"
          title={
            <>
              {getGreeting()},{" "}
              <span className="text-[var(--accent)]">{displayName}</span>
            </>
          }
          subtitle="Your daily calories, protein, water, steps & workout at a glance."
          darkImage="/images/hero-thali.jpg"
          lightImage="/images/hero-thali-light.png"
          objectPosition="right center"
          topLeftSlot={
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 py-1 pl-1.5 pr-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <KaizenLogo size="sm" showWordmark={false} />
              <span>KAIZEN</span>
            </Link>
          }
          topRightSlot={
            <>
              <OfflineStatusPill
                pendingCount={pendingCount}
                syncing={syncing}
              />
              <ThemeToggle />
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-label="Account menu"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <span>Profile</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 z-30 mt-2 w-48 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-1.5 shadow-xl">
                    <Link
                      href="/onboarding"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Edit Profile &amp; Goal</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--coral)] hover:bg-[var(--bg-elevated)]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          }
          rightSlot={
            <button
              type="button"
              onClick={() => openScanner("meal")}
              className="dm-btn-primary inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs uppercase tracking-wider"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>AI Photo Scan</span>
            </button>
          }
        >
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 p-1 text-xs">
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/dashboard?date=${shiftISODate(todayDate, -1)}`
                  )
                }
                aria-label="Previous day"
                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 font-semibold">{dateLabel}</span>
              <button
                type="button"
                disabled={isViewingToday}
                onClick={() =>
                  router.push(
                    `/dashboard?date=${shiftISODate(todayDate, 1)}`
                  )
                }
                aria-label="Next day"
                className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <label className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]">
              <Calendar className="h-3 w-3 text-[var(--accent)]" />
              <span>Jump</span>
              <input
                type="date"
                max={maxDate}
                value={todayDate}
                aria-label="Pick dashboard date"
                onChange={(e) => {
                  if (e.target.value) {
                    router.push(`/dashboard?date=${e.target.value}`);
                  }
                }}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-3 py-1 text-[11px] font-medium text-[var(--accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span>{DIET_LABELS[profile.diet_type]}</span>
            </span>

            {workoutSummary.totalSets > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-card)]/90 px-3 py-1 text-[11px] font-semibold text-[var(--accent)]">
                <Dumbbell className="h-3 w-3" />
                Training Day (+{workoutSummary.workoutBurn} kcal)
              </span>
            )}
          </div>
        </PageHeroBanner>

        {/* 3-Track Streaks + Weekly Streak Freeze */}
        {initialStreaks && (
          <section className="rounded-3xl border-2 border-[var(--accent)]/50 bg-[var(--bg-card)]/95 p-4 shadow-md backdrop-blur-md mt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--accent)]/50 bg-[var(--accent)]/12 px-3.5 py-1.5 text-xs font-bold text-[var(--accent)]">
                  <Flame className="h-4 w-4 text-[var(--accent)]" />
                  <span>
                    {initialStreaks.mealStreakDays +
                      (meals.length > 0 && !initialStreaks.todayMealDone ? 1 : 0)}{" "}
                    {initialStreaks.mealStreakDays +
                      (meals.length > 0 && !initialStreaks.todayMealDone ? 1 : 0) ===
                    1
                      ? "Day"
                      : "Days"}{" "}
                    Streak
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-1.5 text-xs font-semibold">
                  <Droplets className="h-3.5 w-3.5 text-[#22D3EE]" />
                  <span>
                    {initialStreaks.waterStreakDays +
                      (waterMl >= 4000 && !initialStreaks.todayWaterDone
                        ? 1
                        : 0)}
                    d 4L Water
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-1.5 text-xs font-semibold">
                  <Dumbbell className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>{initialStreaks.workoutStreakWeeks}w Workouts</span>
                </span>
              </div>

              {freezeWeek === initialStreaks.currentIsoWeek ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] px-3 py-1 text-[11px] font-semibold text-[var(--accent)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Freeze Protected ✓</span>
                </span>
              ) : (
                initialStreaks.canUseFreeze && (
                  <button
                    type="button"
                    disabled={activatingFreeze}
                    onClick={() => void handleUseWeeklyFreeze()}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-400 hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>
                      {activatingFreeze
                        ? "Activating..."
                        : "Use Weekly Streak Freeze"}
                    </span>
                  </button>
                )
              )}
            </div>

            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Don&apos;t break the chain — missing a day resets your streak to 0.
            </p>

            {isViewingToday &&
              currentHourLocal >= 17 &&
              (meals.length === 0 || waterMl < 4000) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--coral)]/50 bg-[var(--bg-card)]/90 px-4 py-2.5 text-xs backdrop-blur-md">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--coral)]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Streak At Risk:{" "}
                      {meals.length === 0
                        ? "Add at least 1 meal tonight"
                        : `${((waterTargetMl - waterMl) / 1000).toFixed(1)}L water left for your 4L streak`}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    {waterMl < 4000 && (
                      <button
                        type="button"
                        onClick={() => handleWaterDelta(250)}
                        className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1 text-[11px] font-semibold text-[#22D3EE] hover:border-[#22D3EE]"
                      >
                        +1 Glass 250ml
                      </button>
                    )}
                    {meals.length === 0 && (
                      <button
                        type="button"
                        onClick={() => openQuickAdd("dinner")}
                        className="dm-btn-primary rounded-full px-3 py-1 text-[11px]"
                      >
                        Quick Add Meal
                      </button>
                    )}
                  </div>
                </div>
              )}
          </section>
        )}

        {/* Duolingo-Inspired Today's 4 Daily Quests */}
        {(() => {
          const questMeal = meals.length >= 1;
          const questWater = waterMl >= waterTargetMl;
          const questMove = steps >= 6000 || workoutSummary.totalSets > 0;
          const questProtein = totals.protein >= targets.proteinTargetG * 0.85;
          const completedCount = [
            questMeal,
            questWater,
            questMove,
            questProtein,
          ].filter(Boolean).length;
          const questPct = Math.round((completedCount / 4) * 100);
          const waterLeftL = (
            Math.max(0, waterTargetMl - waterMl) / 1000
          ).toFixed(1);
          const proteinLeftG = Math.max(
            0,
            Math.round(targets.proteinTargetG - totals.protein)
          );

          return (
            <section className="dm-card mt-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Today&apos;s 4 Daily Quests
                  </span>
                  <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[11px] font-semibold">
                    {completedCount} / 4 Complete
                  </span>
                </div>
                {completedCount === 4 && (
                  <span className="rounded-full bg-[var(--accent)] px-3 py-1 text-[11px] font-bold text-[var(--accent-fg)]">
                    All 4 Daily Quests Complete — Streak Secured!
                  </span>
                )}
              </div>

              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-page)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                  style={{ width: `${questPct}%` }}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => router.push("/diary")}
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left transition-colors ${
                    questMeal
                      ? "border-[var(--accent)]/50 bg-[var(--accent)]/10"
                      : "border-[var(--border-card)] bg-[var(--bg-page)]/80 hover:border-[var(--accent)]"
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold">1. Add First Meal</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {questMeal ? "Meal added ✓" : "Tap to add food"}
                    </p>
                  </div>
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      questMeal
                        ? "text-[var(--accent)]"
                        : "text-[var(--text-muted)]/40"
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => handleWaterDelta(250)}
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left transition-colors ${
                    questWater
                      ? "border-[#22D3EE]/50 bg-[#22D3EE]/10"
                      : "border-[var(--border-card)] bg-[var(--bg-page)]/80 hover:border-[#22D3EE]"
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold">2. Drink 4L+ Water</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {questWater ? "Hydration hit ✓" : `${waterLeftL}L left (+250ml)`}
                    </p>
                  </div>
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      questWater
                        ? "text-[#22D3EE]"
                        : "text-[var(--text-muted)]/40"
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => router.push("/workouts")}
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left transition-colors ${
                    questMove
                      ? "border-[var(--accent)]/50 bg-[var(--accent)]/10"
                      : "border-[var(--border-card)] bg-[var(--bg-page)]/80 hover:border-[var(--accent)]"
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold">3. Move or Lift</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {questMove
                        ? "Active today ✓"
                        : "6k+ steps or 1 workout"}
                    </p>
                  </div>
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      questMove
                        ? "text-[var(--accent)]"
                        : "text-[var(--text-muted)]/40"
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById("smart-daily-action")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left transition-colors ${
                    questProtein
                      ? "border-[var(--accent)]/50 bg-[var(--accent)]/10"
                      : "border-[var(--border-card)] bg-[var(--bg-page)]/80 hover:border-[var(--accent)]"
                  }`}
                >
                  <div>
                    <p className="text-xs font-semibold">4. Hit Protein Goal</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {questProtein
                        ? "85%+ goal hit ✓"
                        : `${proteinLeftG}g protein left`}
                    </p>
                  </div>
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      questProtein
                        ? "text-[var(--accent)]"
                        : "text-[var(--text-muted)]/40"
                    }`}
                  />
                </button>
              </div>
            </section>
          );
        })()}

        {errorBanner && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-[var(--coral)] bg-[var(--bg-card)] px-4 py-3 text-xs font-medium text-[var(--coral)]"
          >
            {errorBanner}
          </div>
        )}

        {/* Responsive 12-Column Bento Grid */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* LEFT COLUMN (lg:col-span-7): Rings + Smart Action Card + Hydration Card */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            {/* MyFitnessPal-Style Unified Calories & Macros Hero Card */}
            <section
              aria-label="Calories and macro progress"
              className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-base font-bold tracking-tight">
                    <span>
                      {isViewingToday
                        ? "Calories"
                        : `Calories · ${dateLabel}`}
                    </span>
                    <InfoTooltip text="Daily Budget = Base Calorie Goal + Step Burn + Workout Burn. Staying near 0 remaining keeps you on track." />
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Remaining = Goal − Food + Exercise
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {workoutSummary.workoutBurn > 0 && (
                    <button
                      type="button"
                      onClick={() => setIncludeWorkoutBurn((p) => !p)}
                      className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                        includeWorkoutBurn
                          ? "border-[var(--accent)] text-[var(--accent)]"
                          : "border-[var(--border-card)] text-[var(--text-muted)]"
                      }`}
                    >
                      {includeWorkoutBurn
                        ? `+${workoutSummary.workoutBurn} Workout Burn On`
                        : "Workout Burn Off"}
                    </button>
                  )}
                  <span
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                      isOverBudget
                        ? "border-[var(--coral)] text-[var(--coral)]"
                        : "border-[var(--border-card)] text-[var(--accent)]"
                    }`}
                  >
                    {isOverBudget ? "Over Budget" : `${caloriePct}% Used`}
                  </span>
                </div>
              </div>

              {/* 2-Column Split: Remaining Ring (Left) + Vertical Breakdown (Right) */}
              <div className="mt-5 grid grid-cols-1 items-center gap-5 sm:grid-cols-12">
                <div className="flex justify-center sm:col-span-5">
                  <div className="relative flex h-36 w-36 items-center justify-center">
                    <svg
                      viewBox="0 0 176 176"
                      className="h-36 w-36 -rotate-90"
                      aria-hidden="true"
                    >
                      <circle
                        cx="88"
                        cy="88"
                        r={ringRadius}
                        fill="none"
                        stroke="var(--border-card)"
                        strokeWidth="12"
                      />
                      <circle
                        cx="88"
                        cy="88"
                        r={ringRadius}
                        fill="none"
                        stroke={isOverBudget ? "var(--coral)" : "var(--accent)"}
                        strokeWidth="12"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                        className="transition-all duration-500 ease-out"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span
                        className={`text-3xl font-bold tracking-tight ${
                          isOverBudget ? "text-[var(--coral)]" : ""
                        }`}
                      >
                        {Math.abs(remainingKcal).toLocaleString("en-IN")}
                      </span>
                      <span className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        {isOverBudget ? "kcal over" : "Remaining"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 sm:col-span-7">
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/70 px-3.5 py-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-muted)]">
                      <Target className="h-3.5 w-3.5 text-[var(--text-primary)]" />
                      <span>Base Goal</span>
                    </span>
                    <span className="font-bold">
                      {dailyGoal.toLocaleString("en-IN")} kcal
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/70 px-3.5 py-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-muted)]">
                      <Utensils className="h-3.5 w-3.5 text-[var(--coral)]" />
                      <span>Food</span>
                    </span>
                    <span className="font-bold">
                      {consumedKcal.toLocaleString("en-IN")} kcal
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/70 px-3.5 py-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-muted)]">
                      <Footprints className="h-3.5 w-3.5 text-[#14B8A6]" />
                      <span>Steps Burn</span>
                    </span>
                    <span className="font-bold text-[var(--accent)]">
                      +{extraStepBurn} kcal
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/70 px-3.5 py-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-muted)]">
                      <Dumbbell className="h-3.5 w-3.5 text-[#F59E0B]" />
                      <span>Workout Burn</span>
                    </span>
                    <span className="font-bold text-[var(--accent)]">
                      +{activeWorkoutBurn} kcal
                    </span>
                  </div>
                </div>
              </div>

              {/* Unified Color-Coded 3 Macro Rings Row */}
              <div
                aria-label="Daily macro progress"
                className="mt-5 grid grid-cols-3 gap-3 border-t border-[var(--border-card)] pt-4"
              >
                <MacroRing
                  label="Protein"
                  consumed={totals.protein}
                  target={targets.proteinTargetG}
                  color="#F59E0B"
                />
                <MacroRing
                  label="Carbs"
                  consumed={totals.carbs}
                  target={targets.carbsTargetG}
                  color="#14B8A6"
                />
                <MacroRing
                  label="Fat"
                  consumed={totals.fat}
                  target={targets.fatTargetG}
                  color="#F97316"
                />
              </div>
            </section>

            {/* Smart Daily Action Card + Refresh with AI + 1-Tap Log */}
            <section
              id="smart-daily-action"
              aria-label="Smart daily action"
              className={smartCardClasses}
            >
              {smartPlan.mode === "surplus" ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--coral)]">
                      <TrendingDown className="h-4 w-4" />
                      <span>Surplus Recovery Plan</span>
                    </span>
                    <span className="rounded-full border border-[var(--coral)] bg-[var(--bg-card)]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--coral)]">
                      +{smartPlan.surplusKcal} kcal over
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm">
                    You&apos;re <strong>{smartPlan.surplusKcal} kcal</strong>{" "}
                    over budget. No crash fasting—balance it gently:
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                        Option A · Brisk Walk
                      </p>
                      <p className="mt-1 text-sm font-semibold">
                        ~{smartPlan.offsetBriskMinutes} min (
                        {smartPlan.offsetStepsNeeded.toLocaleString("en-IN")}{" "}
                        steps)
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Offsets half ({smartPlan.halfSurplusKcal} kcal) tonight
                        at 120 steps/min.
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                        Option B · 3-Day Gentle Trim
                      </p>
                      <p className="mt-1 text-sm font-semibold">
                        Trim {smartPlan.dailyThreeDayTrim} kcal/day
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Spread over 3 days while keeping full protein.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${
                        isLight ? "text-[#14213D]" : "text-[#C6F432]"
                      }`}
                    >
                      <Target className="h-4 w-4" />
                      <span>Smart Daily Action</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/80 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                        {smartPlan.remainingKcal} kcal ·{" "}
                        {smartPlan.remainingProteinG}g Protein ·{" "}
                        {smartPlan.remainingFatG}g Fat left
                      </span>
                      <button
                        type="button"
                        disabled={loadingAiPicks}
                        onClick={() => void handleRefreshAiPicks()}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50"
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

                  <p className="mt-2.5 text-sm">
                    {workoutSummary.totalSets > 0 && smartPlan.remainingProteinG > 0
                      ? `Post-workout recovery: prioritize ${smartPlan.remainingProteinG}g protein + clean carbs inside your ${smartPlan.remainingKcal} kcal budget:`
                      : smartPlan.fatNearLimit && smartPlan.remainingProteinG > 0
                        ? `Fat limit is nearly full (${Math.round(totals.fat)}/${targets.fatTargetG}g). Switching to ultra-lean ${DIET_LABELS[profile.diet_type]} protein picks:`
                        : smartPlan.remainingProteinG > 0
                          ? `Live ${DIET_LABELS[profile.diet_type]} portions sized to fit your remaining ${smartPlan.remainingKcal} kcal & ${smartPlan.remainingProteinG}g protein:`
                          : `Protein goal hit! You still have ${smartPlan.remainingKcal} kcal left.`}
                  </p>

                  {loadingAiPicks ? (
                    <div className="mt-4">
                      <HealthyTipLoader
                        compact
                        label="Generating fresh Indian picks..."
                      />
                    </div>
                  ) : aiPicks && aiPicks.length > 0 ? (
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {aiPicks.map((pick) => (
                        <div
                          key={pick.name}
                          className="flex flex-col justify-between rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/90 p-3.5"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                                AI Pick · {pick.mealSlot}
                              </span>
                              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                                {pick.kcal} kcal
                              </span>
                            </div>
                            <p className="mt-1 text-sm font-semibold leading-snug">
                              {pick.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                              {pick.portionLabel}
                            </p>
                            <p className="mt-1 text-xs font-medium text-[var(--accent)]">
                              {pick.proteinG}g Protein · {pick.fatG}g Fat
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={loggingPickName === pick.name}
                            onClick={() => void handleQuickLogPick(pick)}
                            className="dm-btn-primary mt-3 inline-flex w-full items-center justify-center gap-1 rounded-xl py-1.5 text-xs"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>
                              {loggingPickName === pick.name
                                ? "Adding..."
                                : "Add"}
                            </span>
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    smartPlan.suggestions.length > 0 && (
                      <div
                        className={`mt-4 grid grid-cols-1 gap-3 ${
                          smartPlan.suggestions.length >= 3
                            ? "sm:grid-cols-3"
                            : "sm:grid-cols-2"
                        }`}
                      >
                        {smartPlan.suggestions.map((item) => (
                          <div
                            key={item.name}
                            className="flex flex-col justify-between rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 p-3.5"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                                    isLight ? "text-[#FF6B5B]" : "text-[#C6F432]"
                                  }`}
                                >
                                  {item.tag}
                                </span>
                                <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                                  {item.kcal} kcal
                                </span>
                              </div>
                              <p className="mt-1 text-sm font-semibold leading-snug">
                                {item.portionLabel} {item.name}
                              </p>
                              <p className="mt-1 text-xs font-medium text-[var(--accent)]">
                                {item.proteinG}g Protein · {item.fatG}g Fat
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={loggingPickName === item.name}
                              onClick={() =>
                                void handleQuickLogPick({
                                  name: item.name,
                                  portionLabel: item.portionLabel,
                                  kcal: item.kcal,
                                  proteinG: item.proteinG,
                                  carbsG: item.carbsG,
                                  fatG: item.fatG,
                                  mealSlot: "dinner",
                                })
                              }
                              className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] py-1.5 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>
                                {loggingPickName === item.name
                                  ? "Adding..."
                                  : "Add"}
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </div>
              )}

              {savedCombos.length > 0 && (
                <div className="mt-4 border-t border-[var(--border-card)]/60 pt-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    1-Tap Saved Combos (My Thalis)
                  </p>
                  <div className="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto pb-1">
                    {savedCombos.map((combo) => (
                      <button
                        key={combo.id}
                        type="button"
                        disabled={loggingComboId === combo.id}
                        onClick={() => void handleLogSavedCombo(combo)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-3 py-1.5 text-xs font-semibold hover:border-[var(--accent)] disabled:opacity-50"
                      >
                        <Plus className="h-3 w-3 text-[var(--accent)]" />
                        <span>
                          {loggingComboId === combo.id
                            ? "Adding..."
                            : `${combo.name} (${combo.total_kcal} kcal · ${combo.total_protein_g}g Protein)`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 flex justify-end">
                <Link
                  href={`/coach?prompt=${encodeURIComponent(smartPlan.coachPrompt)}`}
                  className="group inline-flex items-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Ask Coach for Meal Idea</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>
            </section>

            {/* Hydration / Water Intake Card (Ocean-Cyan Samsung Health Accent) */}
            <section
              aria-label="Daily hydration tracker"
              className={hydrationCardClasses}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]">
                  {!waterImgFailed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={waterImage}
                      src={waterImage}
                      alt="Glass and bottle of water"
                      onError={() => setWaterImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-cyan-400">
                      <Droplets className="h-8 w-8" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${
                        isLight ? "text-[#0B6E97]" : "text-[#22D3EE]"
                      }`}
                    >
                      <Droplets className="h-3.5 w-3.5" />
                      <span>Hydration</span>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        isLight ? "text-[#0B6E97]" : "text-[#22D3EE]"
                      }`}
                    >
                      {glassesConsumed} / {glassesTarget} glasses
                    </span>
                  </div>

                  <p className="mt-1 text-xl font-bold">
                    {(waterMl / 1000).toFixed(2).replace(/\.?0+$/, "")}L{" "}
                    <span className="text-sm font-normal text-[var(--text-muted)]">
                      /{" "}
                      {(waterTargetMl / 1000).toFixed(2).replace(/\.?0+$/, "")}L
                    </span>
                  </p>

                  <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-black/25">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isLight ? "bg-[#0B6E97]" : "bg-[#22D3EE]"
                      }`}
                      style={{ width: `${waterPct}%` }}
                    />
                  </div>

                  {(() => {
                    const ratio = Math.min(
                      1,
                      Math.max(0.08, (currentHourLocal - 7) / 15)
                    );
                    const expectedMl =
                      Math.round((waterTargetMl * ratio) / 250) * 250;
                    const behindMl = Math.max(0, expectedMl - waterMl);
                    const leftL = (
                      Math.max(0, waterTargetMl - waterMl) / 1000
                    ).toFixed(1);
                    const hourLabel =
                      currentHourLocal >= 12
                        ? `${currentHourLocal === 12 ? 12 : currentHourLocal - 12} PM`
                        : `${Math.max(1, currentHourLocal)} AM`;
                    return (
                      <div className="mt-2 space-y-1.5">
                        <p
                          className={`text-xs font-medium ${
                            behindMl >= 250
                              ? "text-amber-400"
                              : isLight
                                ? "text-[#0B6E97]"
                                : "text-[#C6F432]"
                          }`}
                        >
                          {waterMl >= waterTargetMl
                            ? `Daily ${(waterTargetMl / 1000).toFixed(1)}L+ goal complete ✓`
                            : behindMl >= 250
                              ? `${behindMl} ml behind ${hourLabel} pace — grab ${Math.min(2, Math.ceil(behindMl / 250))} glass(es) now`
                              : `On pace for ${(waterTargetMl / 1000).toFixed(1)}L today ✓`}
                        </p>
                        {isViewingToday &&
                          currentHourLocal >= 11 &&
                          waterMl < waterTargetMl && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-[11px]">
                              <span>
                                Drink 1 glass now — {leftL}L left to hit your{" "}
                                {(waterTargetMl / 1000).toFixed(1)}L+ daily goal
                              </span>
                              <button
                                type="button"
                                onClick={() => handleWaterDelta(250)}
                                className="font-semibold text-cyan-400 hover:underline"
                              >
                                +250ml
                              </button>
                            </div>
                          )}
                      </div>
                    );
                  })()}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingSteps}
                      onClick={() => handleWaterDelta(250)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 ${
                        isLight
                          ? "bg-[#0B6E97] text-white"
                          : "bg-[#22D3EE] text-[#062430]"
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>+1 Glass (250 ml)</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingSteps}
                      onClick={() => handleWaterDelta(750)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#22D3EE] disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#22D3EE]" />
                      <span>+1 Bottle (750 ml)</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingSteps || waterMl === 0}
                      onClick={() => handleWaterDelta(-250)}
                      aria-label="Undo 250 ml water"
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                      <span>-250 ml</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleHydrationReminder()}
                      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        hydrationReminderOn
                          ? "border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]"
                          : "border-[var(--border-card)] bg-[var(--bg-card)]/85 text-[var(--text-muted)] hover:border-[#22D3EE]"
                      }`}
                    >
                      {hydrationReminderOn ? (
                        <Bell className="h-3.5 w-3.5" />
                      ) : (
                        <BellOff className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {hydrationReminderOn ? "Reminders On (2h)" : "Remind Me (2h)"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadHydrationIcs}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#22D3EE]"
                    >
                      <CalendarPlus className="h-3.5 w-3.5 text-[#22D3EE]" />
                      <span>Add to Phone Calendar (.ics)</span>
                    </button>
                  </div>
                  {hydrationReminderOn && reminderCountdown && (
                    <p className="mt-1.5 text-[11px] font-semibold text-[#22D3EE]">
                      Next reminder in {reminderCountdown}
                    </p>
                  )}
                  {reminderNotice && (
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {reminderNotice}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Daily Supplements & Quick Combos Card (Rich 2x2 Grid + Quick Combos) */}
            <section className="dm-card flex flex-1 flex-col justify-between p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                      Daily Supplements &amp; Quick Combos
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      1-tap essentials added to today&apos;s Snack slot
                    </p>
                  </div>
                  <Link
                    href="/diary"
                    className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent)]"
                  >
                    Open Diary →
                  </Link>
                </div>

                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    {
                      name: "Creatine Monohydrate (3g Scoop)",
                      title: "Creatine Monohydrate",
                      subtitle: "3g scoop · 0 kcal",
                      portionLabel: "1 scoop (3g)",
                      kcal: 0,
                      proteinG: 0,
                      carbsG: 0,
                      fatG: 0,
                    },
                    {
                      name: "Daily Multivitamin Tablet",
                      title: "Daily Multivitamin",
                      subtitle: "1 tablet · 0 kcal",
                      portionLabel: "1 tablet",
                      kcal: 0,
                      proteinG: 0,
                      carbsG: 0,
                      fatG: 0,
                    },
                    {
                      name: "Omega-3 Fish Oil (1000mg)",
                      title: "Omega-3 Fish Oil",
                      subtitle: "1000mg softgel · 10 kcal",
                      portionLabel: "1 softgel",
                      kcal: 10,
                      proteinG: 0,
                      carbsG: 0,
                      fatG: 1,
                    },
                    {
                      name: "Vitamin D3 (2000 IU / 60,000 IU)",
                      title: "Vitamin D3",
                      subtitle: "2000 IU capsule · 5 kcal",
                      portionLabel: "1 capsule",
                      kcal: 5,
                      proteinG: 0,
                      carbsG: 0,
                      fatG: 0.5,
                    },
                  ].map((supp) => {
                    const isTaken = meals.some(
                      (m) =>
                        m.food_name.toLowerCase() === supp.name.toLowerCase()
                    );
                    const isBusy = loggingPickName === supp.name;
                    return (
                      <button
                        key={supp.name}
                        type="button"
                        disabled={isTaken || isBusy}
                        onClick={() =>
                          void handleQuickLogPick({
                            name: supp.name,
                            portionLabel: supp.portionLabel,
                            kcal: supp.kcal,
                            proteinG: supp.proteinG,
                            carbsG: supp.carbsG,
                            fatG: supp.fatG,
                            mealSlot: "snack",
                          })
                        }
                        className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition-all ${
                          isTaken
                            ? "border-[var(--accent)]/60 bg-[var(--accent)]/12 text-[var(--accent)]"
                            : "border-[var(--border-card)] bg-[var(--bg-page)]/85 text-[var(--text-primary)] hover:border-[var(--accent)]"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">
                            {supp.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                            {supp.subtitle}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            isTaken
                              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                              : "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--accent)]"
                          }`}
                        >
                          {isTaken ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Taken</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3 w-3" />
                              <span>{isBusy ? "..." : "Add"}</span>
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 border-t border-[var(--border-card)] pt-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {savedCombos.length > 0 ? "Quick Combos" : "Starter Meal Combos"}
                  </p>
                  <Link
                    href="/diary"
                    className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                  >
                    Create combos in Diary →
                  </Link>
                </div>

                {savedCombos.length > 0 ? (
                  <div className="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto pb-0.5">
                    {savedCombos.map((combo) => (
                      <button
                        key={combo.id}
                        type="button"
                        disabled={loggingComboId === combo.id}
                        onClick={() => void handleLogSavedCombo(combo)}
                        className="inline-flex shrink-0 items-center gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-2 text-left text-xs font-semibold transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>
                          {combo.name} · {combo.total_kcal} kcal
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(profile.diet_type === "veg"
                      ? [
                          {
                            name: "Dal Tadka + 2 Rotis",
                            portionLabel: "1 katori + 2 rotis",
                            kcal: 380,
                            proteinG: 14,
                            carbsG: 56,
                            fatG: 9,
                            mealSlot: "lunch" as const,
                          },
                          {
                            name: "Roasted Chana + Skim Milk",
                            portionLabel: "40g chana + 250ml milk",
                            kcal: 230,
                            proteinG: 16,
                            carbsG: 32,
                            fatG: 4,
                            mealSlot: "snack" as const,
                          },
                        ]
                      : profile.diet_type === "egg"
                        ? [
                            {
                              name: "3 Boiled Eggs + 2 Rotis",
                              portionLabel: "3 eggs + 2 rotis",
                              kcal: 410,
                              proteinG: 25,
                              carbsG: 42,
                              fatG: 15,
                              mealSlot: "breakfast" as const,
                            },
                            {
                              name: "Masala Egg Bhurji + Toast",
                              portionLabel: "3 eggs + 2 slices",
                              kcal: 320,
                              proteinG: 20,
                              carbsG: 26,
                              fatG: 14,
                              mealSlot: "snack" as const,
                            },
                          ]
                        : [
                            {
                              name: "150g Grilled Chicken + Rice",
                              portionLabel: "150g chicken + 1 cup rice",
                              kcal: 430,
                              proteinG: 40,
                              carbsG: 46,
                              fatG: 7,
                              mealSlot: "lunch" as const,
                            },
                            {
                              name: "3 Boiled Eggs + Black Coffee",
                              portionLabel: "3 eggs + 1 cup",
                              kcal: 220,
                              proteinG: 19,
                              carbsG: 2,
                              fatG: 15,
                              mealSlot: "snack" as const,
                            },
                          ]
                    ).map((starter) => (
                      <button
                        key={starter.name}
                        type="button"
                        disabled={loggingPickName === starter.name}
                        onClick={() => void handleQuickLogPick(starter)}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/85 px-3 py-2.5 text-left transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">
                            {starter.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {starter.kcal} kcal · {starter.proteinG}g Protein
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)]">
                          <Plus className="h-3 w-3" />
                          <span>
                            {loggingPickName === starter.name ? "..." : "Add"}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN (lg:col-span-5): Training Card + Steps & Burn Card + Today's 4 Meal Cards */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            {/* Compact Today's Training Card */}
            <section className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--accent)]">
                    <Dumbbell className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <span>
                        {isViewingToday ? "Today's Training" : "Training Summary"}
                      </span>
                      <InfoTooltip text="Volume Lifted = Sets × Reps × Weight (kg). Higher volume over time means you're getting stronger." />
                    </p>
                    <p className="text-base font-bold">
                      {workoutSummary.totalSets > 0
                        ? `${workoutSummary.totalSets} sets · ${workoutSummary.totalVolume.toLocaleString("en-IN")} kg`
                        : recommendedSplit.splitName}
                    </p>
                    {workoutSummary.bodyweightReps > 0 && (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        + {workoutSummary.bodyweightReps} bodyweight reps
                      </p>
                    )}
                  </div>
                </div>

                {workoutSummary.totalSets > 0 && (
                  <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
                    +{workoutSummary.workoutBurn} kcal
                  </span>
                )}
              </div>

              {workoutSummary.muscles.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {workoutSummary.muscles.map((m) => (
                      <span
                        key={m}
                        className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[11px] font-medium capitalize text-[var(--text-muted)]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                  <Link
                    href={`/workouts?date=${todayDate}`}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    Manage →
                  </Link>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[var(--text-muted)]">
                    {recommendedSplit.rationale}
                  </p>
                  <Link
                    href={`/workouts?date=${todayDate}`}
                    className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
                  >
                    <span>Start Recommended Split</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </section>

            {/* Steps & Burn Card (Emerald-Teal Samsung Health Accent) */}
            <section className={stepsCardClasses}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl border ${
                      isLight
                        ? "border-emerald-300 bg-emerald-100 text-emerald-700"
                        : "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
                    }`}
                  >
                    <Footprints className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Steps &amp; Burn
                    </p>
                    <p className="text-xl font-bold">
                      {steps.toLocaleString("en-IN")}{" "}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        steps
                      </span>
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/85 px-3 py-1.5 text-xs font-semibold">
                  <Flame
                    className={`h-3.5 w-3.5 ${
                      isLight ? "text-emerald-700" : "text-emerald-400"
                    }`}
                  />
                  <span>+{extraStepBurn} kcal</span>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/85 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Time-to-Steps
                  </span>
                  <button
                    type="button"
                    onClick={() => openScanner("steps")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                  >
                    <Camera className="h-3 w-3" />
                    <span>Scan Step Screenshot</span>
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  {WALK_PACES.map((p) => {
                    const active = walkPace === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setWalkPace(p.id)}
                        className={`rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                            : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {p.label} ({p.rate}/m)
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {["15", "30", "60"].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setWalkMinutes(mins)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        walkMinutes === mins
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={300}
                    aria-label="Walk minutes"
                    value={walkMinutes}
                    onChange={(e) => setWalkMinutes(e.target.value)}
                    className="w-16 rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingSteps || previewAddedSteps <= 0}
                    onClick={handleAddWalkSteps}
                    className="dm-btn-primary ml-auto inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{previewAddedSteps.toLocaleString("en-IN")}</span>
                  </button>
                </div>
              </div>

              <LiveWalkTracker
                onStopAndSave={(tracked) =>
                  void persistStepAndWater(steps + tracked, waterMl)
                }
              />

              <form
                onSubmit={handleSaveManualSteps}
                className="mt-3 flex items-center gap-2"
              >
                <label htmlFor="manual-steps" className="sr-only">
                  Manual step count
                </label>
                <input
                  id="manual-steps"
                  type="number"
                  min={0}
                  max={100000}
                  value={manualStepsInput}
                  onChange={(e) => setManualStepsInput(e.target.value)}
                  placeholder="Set exact steps..."
                  className="flex-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingSteps}
                  className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  Set Steps
                </button>
              </form>
            </section>

            {/* Today's 4 Meal Cards with Color-Coded Icons */}
            <section aria-label="Today meals" className="space-y-3">
              {MEAL_SLOTS.map(
                ({
                  slot,
                  label,
                  subtitle,
                  icon: Icon,
                  darkBadgeClass,
                  lightBadgeClass,
                }) => {
                  const slotMeals = meals.filter((m) => m.meal_slot === slot);
                  const slotKcal = Math.round(
                    slotMeals.reduce((sum, m) => sum + Number(m.kcal || 0), 0)
                  );
                  const slotProtein = Math.round(
                    slotMeals.reduce(
                      (sum, m) => sum + Number(m.protein_g || 0),
                      0
                    )
                  );

                  return (
                    <div
                      key={slot}
                      className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                              isLight ? lightBadgeClass : darkBadgeClass
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h2 className="text-base font-semibold tracking-tight">
                                {label}
                              </h2>
                              {slotMeals.length >= 3 && (
                                <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                                  {slotMeals.length} items
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[var(--text-muted)]">
                              {slotMeals.length > 0
                                ? `${slotKcal} kcal · ${slotProtein}g protein`
                                : subtitle}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openQuickAdd(slot)}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add</span>
                        </button>
                      </div>

                      {slotMeals.length > 0 && (
                        <ul className="no-scrollbar mt-4 max-h-[155px] divide-y divide-[var(--border-card)] overflow-y-auto border-t border-[var(--border-card)]">
                          {slotMeals.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-3 py-3 first:pt-3 last:pb-0"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-sm font-medium">
                                    {item.food_name}
                                  </p>
                                  {item.trust_badge === "verified_db" && (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                                  )}
                                </div>
                                <p className="text-xs text-[var(--text-muted)]">
                                  {item.quantity_label || "1 serving"} ·{" "}
                                  {Math.round(Number(item.protein_g))}g Protein ·{" "}
                                  {Math.round(Number(item.carbs_g))}g Carbs ·{" "}
                                  {Math.round(Number(item.fat_g))}g Fat
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2.5">
                                <span className="text-sm font-semibold">
                                  {Math.round(Number(item.kcal))} kcal
                                </span>
                                <button
                                  type="button"
                                  disabled={deletingMealId === item.id}
                                  onClick={() => void handleDeleteMeal(item.id)}
                                  aria-label={`Delete ${item.food_name}`}
                                  className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--coral)] disabled:opacity-40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                }
              )}
            </section>
          </div>
        </div>

        <DynamicQuoteFooter pageContext="home" />
      </div>

      {/* Offline-First Indian Food Search Modal */}
      <FoodSearchModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        supabase={supabase}
        userId={userId}
        todayDate={todayDate}
        defaultSlot={activeSlot}
        userDietType={profile.diet_type}
        onMealLogged={handleMealLogged}
      />

      {/* Gemini Vision AI Scanner Modal (Meal Photo + Step Screenshot) */}
      <AiScannerModal
        open={scannerOpen}
        initialTab={scannerTab}
        onClose={() => setScannerOpen(false)}
        supabase={supabase}
        userId={userId}
        todayDate={todayDate}
        defaultSlot={activeSlot}
        onMealLogged={handleMealLogged}
        onStepsScanned={(newSteps) => persistStepAndWater(newSteps, waterMl)}
      />

      {/* Floating Bottom Pill Navbar */}
      <BottomNav onCameraClick={() => openScanner("meal")} />
    </div>
  );
}
