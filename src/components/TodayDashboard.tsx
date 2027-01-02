"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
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
  Footprints,
  LogOut,
  MessageSquare,
  Minus,
  Moon as MoonIcon,
  Plus,
  RefreshCw,
  Scale,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Target,
  Trash2,
  TrendingDown,
  Utensils,
  X,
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
import { formatFoodDisplayName } from "@/lib/servingUnits";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import { ProteinInfoTip } from "@/components/ProteinInfoTip";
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
  updateMealOfflineFirst,
} from "@/lib/sync";
import { scaleLoggedMeal } from "@/lib/mealScaling";
import {
  getLocalDateStr,
  type ThreeTrackStreaks,
} from "@/lib/streaks";
import {
  evaluateAndAwardDailyQuests,
  persistPawCoinsToProfile,
} from "@/lib/pawCoins";
import { awardWeeklyXpAndPostMilestone } from "@/lib/communityClub";
import { isCapacitorNative } from "@/lib/nativeGps";
import {
  addAppResumeListener,
  addNativeStepsListener,
  computeStepDistanceKm,
  connectHealthConnect,
  consumePendingWalkSave,
  formatShortWalkDistance,
  getNativeLiveWalkState,
  requestBatteryOptimizationExemption,
  requestNativeStepPermissions,
  startNativeBackgroundSteps,
  syncBestAvailableSteps,
  type StepTrackingSource,
} from "@/lib/nativeSteps";
import {
  formatWalkDuration,
  useLiveWalk,
} from "@/components/LiveWalkProvider";
import { LeagueBadge, normalizeLeagueTier } from "@/components/LeagueBadge";
import { PawCoinIcon } from "@/components/PawCoinIcon";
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

export interface WeekStripDay {
  date: string;
  letter: string;
  hasLogged: boolean;
  all4Done: boolean;
  isToday: boolean;
  isFuture: boolean;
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
  initialPriorStrictStreak?: number;
  initialPriorMealStreak?: number;
  initialPawCoins?: number;
  initialLeague?: string;
  weekStripDays?: WeekStripDay[];
}

function formatGreetingName(raw: string): string {
  return raw
    .replace(/\b(Mr|Mrs|Ms|Miss|Dr|Prof)\.(?=[A-Za-z])/gi, "$1. ")
    .replace(/\s+/g, " ")
    .trim();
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
    label: "Snacks",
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

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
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

export function TodayDashboard({
  userId,
  userEmail,
  todayDate,
  maxDate,
  profile,
  initialMeals = [],
  initialStepLog,
  initialWorkouts = [],
  initialStreaks,
  initialLastFreezeWeek = null,
  initialPriorStrictStreak = 0,
  initialPriorMealStreak,
  initialPawCoins = 0,
  initialLeague = "Bronze",
  weekStripDays = [],
}: TodayDashboardProps) {
  const [localTodayDate] = useState<string>(() => getLocalDateStr());
  const isViewingToday = todayDate === maxDate || todayDate === localTodayDate;
  const dateLabel = formatDashboardDateLabel(todayDate, maxDate);
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { setTabCache } = useUserSession();
  const theme = useThemeMode();
  const isLight = theme === "light";

  const [meals, setMeals] = useState<MealLogRecord[]>(() =>
    Array.isArray(initialMeals) ? initialMeals : []
  );
  const [expandedSlots, setExpandedSlots] = useState<Record<string, boolean>>(
    {}
  );
  const [workouts, setWorkouts] = useState<OfflineWorkoutLog[]>(() =>
    Array.isArray(initialWorkouts) ? initialWorkouts : []
  );
  const [includeWorkoutBurn, setIncludeWorkoutBurn] = useState(true);
  const [savedCombos, setSavedCombos] = useState<OfflineSavedCombo[]>([]);
  const [loggingComboId, setLoggingComboId] = useState<string | null>(null);
  const [freezeWeek, setFreezeWeek] = useState<string | null>(
    initialLastFreezeWeek
  );
  const [activatingFreeze, setActivatingFreeze] = useState(false);
  const [pawCoins, setPawCoins] = useState<number>(initialPawCoins);
  const [awardedToday, setAwardedToday] = useState<Set<string>>(() => new Set());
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

  const [savingSteps, setSavingSteps] = useState(false);

  // Header & collapsible UI state
  const [menuOpen, setMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(e: PointerEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [calYear, setCalYear] = useState<number>(() => Number(todayDate.slice(0, 4)) || 2026);
  const [calMonth, setCalMonth] = useState<number>(() => Number(todayDate.slice(5, 7)) || 12);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [smartActionOpen, setSmartActionOpen] = useState(false);
  const [expandedHabit, setExpandedHabit] = useState<
    "water" | "steps" | "workout" | "supplements" | "weight" | null
  >(null);
  const [weightInput, setWeightInput] = useState<string>(() =>
    String(initialStepLog?.weight_kg ?? profile.weight_kg ?? 70)
  );
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightStatusMsg, setWeightStatusMsg] = useState<string | null>(null);
  const [weightWarning, setWeightWarning] = useState<string | null>(null);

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
  const [selectedMealForEdit, setSelectedMealForEdit] =
    useState<MealLogRecord | null>(null);
  const [stepsMoreOpen, setStepsMoreOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [nativeStepsStatus, setNativeStepsStatus] = useState<{
    checked: boolean;
    isNative: boolean;
    pluginAvailable: boolean;
    source: StepTrackingSource;
    hcAvailable: boolean;
    hcAuthorized: boolean;
    granted: boolean;
    notificationsGranted: boolean;
    batteryOptimizationIgnored: boolean;
    hasSensor: boolean;
    tracking: boolean;
    hcDistanceKm: number | null;
  }>({
    checked: false,
    isNative: false,
    pluginAvailable: false,
    source: "none",
    hcAvailable: false,
    hcAuthorized: false,
    granted: false,
    notificationsGranted: true,
    batteryOptimizationIgnored: true,
    hasSensor: false,
    tracking: false,
    hcDistanceKm: null,
  });
  const [enablingNativeSteps, setEnablingNativeSteps] = useState(false);
  const [connectingHealthConnect, setConnectingHealthConnect] = useState(false);
  const liveWalk = useLiveWalk();

  const persistStepsRef = useRef<
    (nextSteps: number, nextWater: number) => Promise<void>
  >(async () => {});
  const stepsValRef = useRef(0);
  const waterValRef = useRef(0);
  const stepFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    void isCapacitorNative().then((native) => {
      if (active && native) setIsNativeApp(true);
    });
    return () => {
      active = false;
    };
  }, []);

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
    function handleSyncUpdated() {
      void refreshPendingCount();
    }
    window.addEventListener("online", handleOnline);
    window.addEventListener("kaizen-sync-updated", handleSyncUpdated);
    return () => {
      active = false;
      clearInterval(hourTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("kaizen-sync-updated", handleSyncUpdated);
    };
  }, [
    userId,
    todayDate,
    initialMeals,
    initialStepLog,
    initialWorkouts,
    runSync,
    refreshPendingCount,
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
        usableProtein:
          acc.usableProtein +
          getProteinBioavailability(
            m.food_name,
            null,
            Number(m.protein_g || 0),
            Number(m.carbs_g || 0),
            Number(m.fat_g || 0),
            Number(m.kcal || 0)
          ).usableProteinG,
        carbs: acc.carbs + Number(m.carbs_g || 0),
        fat: acc.fat + Number(m.fat_g || 0),
      }),
      { kcal: 0, protein: 0, usableProtein: 0, carbs: 0, fat: 0 }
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
        consumedProteinG: totals.usableProtein,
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
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("habit") === "steps") {
      queueMicrotask(() => setExpandedHabit("steps"));
    }
  }, []);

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
      initialPriorStrictStreak,
      initialPriorMealStreak,
      initialPawCoins: pawCoins,
      initialLeague,
      weekStripDays,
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
    initialPriorStrictStreak,
    initialPriorMealStreak,
    pawCoins,
    initialLeague,
    weekStripDays,
    setTabCache,
  ]);

  const waterTargetMl = computeWaterTargetMl(
    weightKg,
    steps,
    workouts.length > 0
  );

  // Strict 4-Quest completion & idempotent Cat Paw Coin engine
  const questMeal = meals.length >= 1;
  const questWater = waterMl >= waterTargetMl;
  const questMove = steps >= 6000 || workoutSummary.totalSets > 0;
  const questProtein = totals.usableProtein >= targets.proteinTargetG * 0.85;
  const completedCount = [
    questMeal,
    questWater,
    questMove,
    questProtein,
  ].filter(Boolean).length;
  const liveStrictStreak =
    (initialPriorStrictStreak ?? 0) + (completedCount === 4 ? 1 : 0);

  // Consecutive logged-meal days in user's local timezone
  const priorMealStreak =
    typeof initialPriorMealStreak === "number"
      ? initialPriorMealStreak
      : initialStreaks
        ? Math.max(
            0,
            initialStreaks.mealStreakDays -
              (initialStreaks.todayMealDone ? 1 : 0)
          )
        : 0;
  const liveMealStreak = priorMealStreak + (meals.length > 0 ? 1 : 0);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const result = evaluateAndAwardDailyQuests({
        userId,
        dateStr: todayDate,
        dbBalance: initialPawCoins,
        completed: {
          meal: questMeal,
          water: questWater,
          move: questMove,
          protein: questProtein,
        },
      });
      setPawCoins(result.balance);
      setAwardedToday(result.awardedToday);
      if (result.deltaAwarded > 0) {
        void persistPawCoinsToProfile(supabase, userId, result.balance);
      }
    });
    return () => {
      active = false;
    };
  }, [
    userId,
    todayDate,
    initialPawCoins,
    questMeal,
    questWater,
    questMove,
    questProtein,
    supabase,
  ]);

  // Auto-post deduplicated daily milestones (+10/+15/+20/+25 XP) when viewing Today
  useEffect(() => {
    if (!isViewingToday) return;
    if (questMeal) {
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId,
        dateStr: todayDate,
        displayName: profile.full_name,
        activityType: "first_meal",
        title: "Started Today's Fuel",
        subtitle: "+10 XP · First meal added",
        xpEarned: 10,
        streak: liveStrictStreak,
      });
    }
    if (questWater) {
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId,
        dateStr: todayDate,
        displayName: profile.full_name,
        activityType: "water",
        title: "Hit 4L+ Hydration Goal",
        subtitle: `+15 XP · ${(waterMl / 1000).toFixed(1)}L water completed`,
        xpEarned: 15,
        streak: liveStrictStreak,
      });
    }
    if (workoutSummary.totalSets > 0) {
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId,
        dateStr: todayDate,
        displayName: profile.full_name,
        activityType: "workout",
        title: "Completed Daily Workout",
        subtitle: `+25 XP · ${workoutSummary.totalSets} sets logged`,
        xpEarned: 25,
        streak: liveStrictStreak,
      });
    }
    if (steps >= 6000) {
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId,
        dateStr: todayDate,
        displayName: profile.full_name,
        activityType: "steps",
        title: `Hit ${steps.toLocaleString("en-IN")} Steps`,
        subtitle: "+15 XP · Daily step goal crushed",
        xpEarned: 15,
        streak: liveStrictStreak,
      });
    }
    if (questProtein) {
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId,
        dateStr: todayDate,
        displayName: profile.full_name,
        activityType: "protein_goal",
        title: "Hit Daily Protein Goal",
        subtitle: `+20 XP · ${Math.round(totals.usableProtein)}g Protein reached`,
        xpEarned: 20,
        streak: liveStrictStreak,
      });
    }
  }, [
    isViewingToday,
    questMeal,
    questWater,
    questProtein,
    waterMl,
    workoutSummary.totalSets,
    steps,
    totals.usableProtein,
    liveStrictStreak,
    supabase,
    userId,
    todayDate,
    profile.full_name,
  ]);
  const waterPct = Math.min(
    100,
    Math.round((waterMl / Math.max(1, waterTargetMl)) * 100)
  );
  const caloriePct = Math.min(
    100,
    Math.round((consumedKcal / Math.max(1, effectiveBudget)) * 100)
  );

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

  async function handleConnectHealthConnect() {
    setConnectingHealthConnect(true);
    setErrorBanner(null);
    try {
      const res = await connectHealthConnect();
      const merged = await syncBestAvailableSteps(
        Math.max(stepsValRef.current, res.steps)
      );
      setNativeStepsStatus({
        checked: true,
        isNative: merged.isNative,
        pluginAvailable: merged.pluginAvailable,
        source: merged.source,
        hcAvailable: merged.healthConnectAvailable,
        hcAuthorized: merged.healthConnectAuthorized,
        granted: merged.hardwareGranted,
        notificationsGranted: merged.notificationsGranted,
        batteryOptimizationIgnored: merged.batteryOptimizationIgnored,
        hasSensor: merged.hardwareHasSensor,
        tracking: merged.hardwareTracking,
        hcDistanceKm: merged.distanceKm,
      });

      if (!res.available) {
        setErrorBanner(
          "Health Connect is not available on this device — using phone hardware sensor."
        );
        return;
      }
      if (!res.authorized) {
        setErrorBanner(
          "Health Connect permission was not granted — using phone hardware sensor fallback."
        );
        return;
      }

      if (isViewingToday && merged.steps > steps) {
        await persistStepAndWater(merged.steps, waterMl);
      }
    } catch {
      setErrorBanner("Could not connect to Health Connect right now.");
    } finally {
      setConnectingHealthConnect(false);
    }
  }

  async function handleEnableNativeSteps() {
    setEnablingNativeSteps(true);
    setErrorBanner(null);
    try {
      const granted = await requestNativeStepPermissions();
      if (!granted) {
        setNativeStepsStatus((prev) => ({
          ...prev,
          checked: true,
          granted: false,
        }));
        setErrorBanner(
          "Please allow Physical Activity permission in Android Settings to track steps 24/7."
        );
        return;
      }
      const started = await startNativeBackgroundSteps();
      if (!nativeStepsStatus.batteryOptimizationIgnored) {
        await requestBatteryOptimizationExemption();
      }
      const merged = await syncBestAvailableSteps(
        Math.max(stepsValRef.current, started.steps || 0)
      );
      setNativeStepsStatus({
        checked: true,
        isNative: merged.isNative,
        pluginAvailable: merged.pluginAvailable,
        source: merged.source,
        hcAvailable: merged.healthConnectAvailable,
        hcAuthorized: merged.healthConnectAuthorized,
        granted: merged.hardwareGranted,
        notificationsGranted: merged.notificationsGranted,
        batteryOptimizationIgnored: merged.batteryOptimizationIgnored,
        hasSensor: merged.hardwareHasSensor,
        tracking: started.started || merged.hardwareTracking,
        hcDistanceKm: merged.distanceKm,
      });
      if (isViewingToday && merged.steps > steps) {
        await persistStepAndWater(merged.steps, waterMl);
      }
    } catch {
      setErrorBanner("Could not enable 24/7 step tracking right now.");
    } finally {
      setEnablingNativeSteps(false);
    }
  }

  useEffect(() => {
    persistStepsRef.current = persistStepAndWater;
    stepsValRef.current = steps;
    waterValRef.current = waterMl;
  });

  useEffect(() => {
    if (!isViewingToday) return;
    let active = true;
    let removeStepsListener: (() => void) | null = null;
    let removeResumeListener: (() => void) | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const scheduleStepPersist = (nextSteps: number) => {
      try {
        localStorage.setItem(
          `kaizen-live-steps-${userId}-${todayDate}`,
          String(nextSteps)
        );
      } catch {
        // ignore storage quota errors
      }
      if (stepFlushTimerRef.current) {
        clearTimeout(stepFlushTimerRef.current);
      }
      stepFlushTimerRef.current = setTimeout(() => {
        stepFlushTimerRef.current = null;
        if (active) {
          void persistStepsRef.current(stepsValRef.current, waterValRef.current);
        }
      }, 2000);
    };

    async function applyPendingWalkIfAny() {
      const pending = await consumePendingWalkSave();
      if (!active || !pending) return;
      const mergedPending = Math.max(stepsValRef.current, pending.todaySteps);
      if (pending.date === todayDate && mergedPending > stepsValRef.current) {
        setSteps(mergedPending);
        setManualStepsInput(String(mergedPending));
        stepsValRef.current = mergedPending;
        try {
          localStorage.setItem(
            `kaizen-live-steps-${userId}-${todayDate}`,
            String(mergedPending)
          );
        } catch {
          // ignore
        }
        void persistStepsRef.current(mergedPending, waterValRef.current);
      }
    }

    async function refreshHybridSteps() {
      await applyPendingWalkIfAny();
      let cachedLocalSteps = 0;
      try {
        cachedLocalSteps = Number(
          localStorage.getItem(`kaizen-live-steps-${userId}-${todayDate}`) || 0
        );
      } catch {
        cachedLocalSteps = 0;
      }
      const merged = await syncBestAvailableSteps(
        Math.max(stepsValRef.current, cachedLocalSteps)
      );
      if (!active || !merged.isNative) return;
      setNativeStepsStatus({
        checked: true,
        isNative: true,
        pluginAvailable: merged.pluginAvailable,
        source: merged.source,
        hcAvailable: merged.healthConnectAvailable,
        hcAuthorized: merged.healthConnectAuthorized,
        granted: merged.hardwareGranted,
        notificationsGranted: merged.notificationsGranted,
        batteryOptimizationIgnored: merged.batteryOptimizationIgnored,
        hasSensor: merged.hardwareHasSensor,
        tracking: merged.hardwareTracking,
        hcDistanceKm: merged.distanceKm,
      });
      if (merged.date === todayDate && merged.steps > stepsValRef.current) {
        setSteps(merged.steps);
        setManualStepsInput(String(merged.steps));
        void persistStepsRef.current(merged.steps, waterValRef.current);
      }
    }

    async function initNativeSteps() {
      await applyPendingWalkIfAny();
      let cachedLocalSteps = 0;
      try {
        cachedLocalSteps = Number(
          localStorage.getItem(`kaizen-live-steps-${userId}-${todayDate}`) || 0
        );
      } catch {
        cachedLocalSteps = 0;
      }

      let merged = await syncBestAvailableSteps(
        Math.max(stepsValRef.current, cachedLocalSteps)
      );
      if (!active) return;
      if (!merged.isNative) {
        setNativeStepsStatus({
          checked: true,
          isNative: false,
          pluginAvailable: false,
          source: "none",
          hcAvailable: false,
          hcAuthorized: false,
          granted: false,
          notificationsGranted: true,
          batteryOptimizationIgnored: true,
          hasSensor: false,
          tracking: false,
          hcDistanceKm: null,
        });
        return;
      }

      // Auto-request Physical Activity + Notifications permissions once per session
      if (
        merged.pluginAvailable &&
        merged.hardwareHasSensor &&
        (!merged.hardwareGranted || !merged.notificationsGranted)
      ) {
        let alreadyAsked = false;
        try {
          alreadyAsked =
            sessionStorage.getItem("kaizen_step_perm_asked") === "1";
        } catch {
          alreadyAsked = false;
        }
        if (!alreadyAsked) {
          try {
            sessionStorage.setItem("kaizen_step_perm_asked", "1");
          } catch {
            // ignore storage errors
          }
          const grantedNow = await requestNativeStepPermissions();
          if (!active) return;
          if (grantedNow) {
            await startNativeBackgroundSteps();
            merged = await syncBestAvailableSteps(
              Math.max(stepsValRef.current, cachedLocalSteps)
            );
            if (!active) return;
          }
        }
      } else if (
        merged.pluginAvailable &&
        merged.hardwareHasSensor &&
        merged.hardwareGranted &&
        !merged.hardwareTracking
      ) {
        await startNativeBackgroundSteps();
        merged = await syncBestAvailableSteps(
          Math.max(stepsValRef.current, cachedLocalSteps)
        );
        if (!active) return;
      }

      setNativeStepsStatus({
        checked: true,
        isNative: true,
        pluginAvailable: merged.pluginAvailable,
        source: merged.source,
        hcAvailable: merged.healthConnectAvailable,
        hcAuthorized: merged.healthConnectAuthorized,
        granted: merged.hardwareGranted,
        notificationsGranted: merged.notificationsGranted,
        batteryOptimizationIgnored: merged.batteryOptimizationIgnored,
        hasSensor: merged.hardwareHasSensor,
        tracking: merged.hardwareTracking,
        hcDistanceKm: merged.distanceKm,
      });

      if (merged.date === todayDate && merged.steps > stepsValRef.current) {
        setSteps(merged.steps);
        setManualStepsInput(String(merged.steps));
        void persistStepsRef.current(merged.steps, waterValRef.current);
      }

      if (merged.hardwareHasSensor && merged.hardwareGranted) {
        removeStepsListener = await addNativeStepsListener((data) => {
          if (!active) return;
          if (data.date === todayDate && data.steps > stepsValRef.current) {
            setSteps(data.steps);
            setManualStepsInput(String(data.steps));
            stepsValRef.current = data.steps;
            scheduleStepPersist(data.steps);
          }
          if (data.stoppedFromNotification) {
            void applyPendingWalkIfAny();
          }
        });
      }

      const initialWalk = await getNativeLiveWalkState();
      if (active && initialWalk?.active) {
        setStepsMoreOpen(true);
      }

      removeResumeListener = await addAppResumeListener(() => {
        if (!active) return;
        void refreshHybridSteps();
        void getNativeLiveWalkState().then((w) => {
          if (active && w?.active) setStepsMoreOpen(true);
        });
      });

      pollTimer = setInterval(() => {
        if (active) void refreshHybridSteps();
      }, 6000);
    }

    void initNativeSteps();
    return () => {
      active = false;
      if (stepFlushTimerRef.current) {
        clearTimeout(stepFlushTimerRef.current);
        stepFlushTimerRef.current = null;
        void persistStepsRef.current(stepsValRef.current, waterValRef.current);
      }
      if (removeStepsListener) removeStepsListener();
      if (removeResumeListener) removeResumeListener();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [isViewingToday, todayDate, userId]);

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
      setSelectedMealForEdit((prev) => (prev?.id === id ? null : prev));
      await refreshPendingCount();
    } catch {
      setErrorBanner("Could not delete meal.");
    } finally {
      setDeletingMealId(null);
    }
  }

  async function handleScaleMeal(meal: MealLogRecord, delta: -1 | 1) {
    const res = scaleLoggedMeal(meal, delta);
    if (res.action === "delete") {
      await handleDeleteMeal(meal.id);
      return;
    }
    setMeals((prev) =>
      prev.map((m) => (m.id === meal.id ? res.updatedMeal : m))
    );
    setSelectedMealForEdit((prev) =>
      prev?.id === meal.id ? res.updatedMeal : prev
    );
    await updateMealOfflineFirst(supabase, {
      ...res.updatedMeal,
      created_at: res.updatedMeal.created_at ?? new Date().toISOString(),
      synced: 0,
      deleted: 0,
    });
    await refreshPendingCount();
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
    setMenuOpen(false);
    await clearPrivateLocalCache();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const displayName = formatGreetingName(
    profile.full_name?.trim() || userEmail.split("@")[0] || "Friend"
  );

  async function handleSaveInlineWeight(confirmed = false) {
    const val = Number(weightInput);
    if (!Number.isFinite(val) || val < 30 || val > 250) {
      setWeightStatusMsg("Enter a weight between 30 and 250 kg.");
      return;
    }
    setSavingWeight(true);
    setWeightStatusMsg(null);
    setWeightWarning(null);
    try {
      const res = await fetch("/api/weight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weightKg: Number(val.toFixed(1)),
          logDate: todayDate,
          steps,
          stepLogId,
          confirmed,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        requiresConfirmation?: boolean;
        warning?: string;
        error?: string;
      };
      if (res.status === 422 && data.requiresConfirmation) {
        setWeightWarning(data.warning || "Large weight change detected.");
        return;
      }
      if (!res.ok) {
        setWeightStatusMsg(data.error || "Could not save weight.");
        return;
      }
      setWeightStatusMsg("Weight updated ✓");
    } catch {
      setWeightStatusMsg("Unable to save weight right now.");
    } finally {
      setSavingWeight(false);
    }
  }

  const SUPPLEMENTS_LIST = [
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
  ];
  const takenSuppsCount = SUPPLEMENTS_LIST.filter((supp) =>
    meals.some((m) => m.food_name.toLowerCase() === supp.name.toLowerCase())
  ).length;

  return (
    <div
      className="relative min-h-screen pb-32 text-[var(--text-primary)]"
      style={{ paddingBottom: "calc(7.5rem + env(safe-area-inset-bottom))" }}
    >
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
          subtitle="Your calories, macros, meals & daily habits in one clean view."
          darkImage="/images/hero-thali.jpg"
          lightImage="/images/hero-thali-light.png"
          objectPosition="right center"
          topLeftSlot={
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 py-1 pl-1 pr-2.5 text-xs font-semibold tracking-wider text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <KaizenLogo size="sm" showWordmark={false} />
              <span>KAIZEN</span>
            </Link>
          }
          topRightSlot={
            <>
              <button
                type="button"
                onClick={() => setDateModalOpen(true)}
                aria-label="Open calendar date picker"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
              >
                <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{isViewingToday ? "Today" : dateLabel}</span>
                <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
              </button>
              <ThemeToggle iconOnly />
              <div ref={profileMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-label="Account menu"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <span>Profile</span>
                  <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 z-50 mt-2 min-w-[190px] rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-1.5 shadow-xl">
                    <Link
                      href="/onboarding"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Edit Profile &amp; Goal</span>
                    </Link>
                    {!isNativeApp && (
                      <a
                        href="https://github.com/anishdeyy/KAIZEN-Health/releases/latest/download/KAIZEN-Android.apk"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                      >
                        <Smartphone className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>Download Android App</span>
                      </a>
                    )}
                    <Link
                      href="/privacy"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    >
                      <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Privacy Policy</span>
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
          topSecondRowSlot={
            <>
              <Link
                href="/progress?tab=club"
                title={`${normalizeLeagueTier(initialLeague)} League · Tap for Club & Leagues`}
                aria-label={`${normalizeLeagueTier(initialLeague)} League`}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/45 bg-[var(--bg-card)]/90 transition-colors hover:bg-[var(--bg-elevated)]"
              >
                <LeagueBadge tier={initialLeague} size={18} />
              </Link>
              <span
                title="Active Meal Logging Streak"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-orange-500/40 bg-[var(--bg-card)]/90 px-2.5 py-1 text-xs font-extrabold tabular-nums text-[var(--text-primary)]"
              >
                <span aria-hidden="true">🔥</span>
                <span>{liveMealStreak}</span>
              </span>
              <span
                title="Cat Paw Coins earned from daily quests"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/45 bg-[var(--bg-card)]/90 px-2.5 py-1 text-xs font-extrabold tabular-nums text-amber-400"
              >
                <PawCoinIcon size={15} />
                <span>{pawCoins.toLocaleString("en-IN")}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-2.5 py-1 text-[11px] font-medium text-[var(--accent)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                <span>{DIET_LABELS[profile.diet_type]}</span>
              </span>
              <OfflineStatusPill
                pendingCount={pendingCount}
                syncing={syncing}
              />
              {workoutSummary.totalSets > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-card)]/90 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)]">
                  <Dumbbell className="h-3 w-3" />
                  <span>+{workoutSummary.workoutBurn} kcal</span>
                </span>
              )}
            </>
          }
        />

        {/* 7-Day Habit Ring Strip (S M T W T F S) */}
        {weekStripDays.length === 7 && (
          <section
            aria-label="This week activity"
            className="dm-card mt-4 flex items-center justify-between gap-2 px-4 py-3"
          >
            <span className="hidden text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] sm:inline">
              This Week
            </span>
            <div className="grid flex-1 grid-cols-7 gap-1 sm:max-w-md">
              {weekStripDays.map((day) => {
                const isSelectedDay = day.date === todayDate;
                const liveLogged = isSelectedDay
                  ? meals.length > 0 || steps > 0 || workoutSummary.totalSets > 0
                  : day.hasLogged;
                const liveAll4 = isSelectedDay
                  ? completedCount === 4
                  : day.all4Done;
                return (
                  <button
                    key={day.date}
                    type="button"
                    disabled={day.isFuture}
                    onClick={() => router.push(`/dashboard?date=${day.date}`)}
                    title={day.date}
                    className="flex flex-col items-center gap-1 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                      {day.letter}
                    </span>
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                        liveAll4
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : day.isToday
                            ? liveLogged
                              ? "border-2 border-dashed border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent)]"
                              : "border-2 border-dashed border-[var(--accent)] text-[var(--text-primary)]"
                            : liveLogged
                              ? "bg-[var(--accent)]/25 text-[var(--accent)]"
                              : "border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                      } ${isSelectedDay ? "ring-2 ring-[var(--accent)]/40 ring-offset-1 ring-offset-[var(--bg-card)]" : ""}`}
                    >
                      {liveAll4 ? "✓" : Number(day.date.slice(8))}
                    </span>
                  </button>
                );
              })}
            </div>
            <span className="hidden text-[11px] font-semibold text-[var(--accent)] sm:inline">
              {completedCount}/4 Today
            </span>
          </section>
        )}

        {/* Card 1: Calories + Card 2: Macros */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Card 1: Calories */}
          <section
            aria-label="Calories summary"
            className="dm-card flex flex-col justify-between p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
                  <span>Calories</span>
                  <InfoTooltip text="Daily Budget = Base Calorie Goal + Step Burn + Workout Burn." />
                </p>
                <span
                  className={`text-sm font-extrabold tabular-nums ${
                    isOverBudget ? "text-[var(--coral)]" : "text-[var(--accent)]"
                  }`}
                >
                  {Math.abs(remainingKcal).toLocaleString("en-IN")}{" "}
                  {isOverBudget ? "kcal over" : "left"}
                </span>
              </div>

              <p className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums">
                {consumedKcal.toLocaleString("en-IN")}{" "}
                <span className="text-sm font-semibold text-[var(--text-muted)]">
                  / {effectiveBudget.toLocaleString("en-IN")} kcal
                </span>
              </p>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-page)]">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${caloriePct}%`,
                    backgroundColor: isOverBudget
                      ? "var(--coral)"
                      : "var(--accent)",
                  }}
                />
              </div>
            </div>

            <div className="mt-3">
              <button
                type="button"
                onClick={() => setBreakdownOpen((p) => !p)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent)]"
              >
                <span>
                  {breakdownOpen ? "Hide breakdown" : "View breakdown"}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    breakdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {breakdownOpen && (
                <div className="mt-3 space-y-2 border-t border-[var(--border-card)] pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Base Goal</span>
                    <span className="font-semibold">
                      {dailyGoal.toLocaleString("en-IN")} kcal
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Food</span>
                    <span className="font-semibold text-[var(--coral)]">
                      −{consumedKcal.toLocaleString("en-IN")} kcal
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Steps Burn</span>
                    <span className="font-semibold text-[var(--accent)]">
                      +{extraStepBurn} kcal
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">
                      Workout Burn
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--accent)]">
                        +{activeWorkoutBurn} kcal
                      </span>
                      {workoutSummary.workoutBurn > 0 && (
                        <button
                          type="button"
                          onClick={() => setIncludeWorkoutBurn((p) => !p)}
                          className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-0.5 text-[10px] font-semibold"
                        >
                          {includeWorkoutBurn ? "On" : "Off"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Card 2: Macros (3-column clean horizontal bars) */}
          <section
            aria-label="Daily macros"
            className="dm-card flex flex-col justify-between p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold tracking-tight">Macros</p>
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Daily targets
              </span>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                {
                  label: "Protein",
                  consumed: totals.usableProtein,
                  rawConsumed: totals.protein,
                  target: targets.proteinTargetG,
                  color: "#F59E0B",
                  isProtein: true,
                },
                {
                  label: "Carbs",
                  consumed: totals.carbs,
                  rawConsumed: totals.carbs,
                  target: targets.carbsTargetG,
                  color: "#14B8A6",
                  isProtein: false,
                },
                {
                  label: "Fat",
                  consumed: totals.fat,
                  rawConsumed: totals.fat,
                  target: targets.fatTargetG,
                  color: "#F97316",
                  isProtein: false,
                },
              ].map((m) => {
                const roundedConsumed = Math.round(m.consumed);
                const roundedTarget = Math.round(m.target);
                const pct = Math.min(
                  100,
                  Math.round((roundedConsumed / Math.max(1, roundedTarget)) * 100)
                );
                const over = roundedConsumed > roundedTarget;
                const diff = Math.abs(roundedTarget - roundedConsumed);
                return (
                  <div key={m.label} className="space-y-1.5">
                    <div className="flex items-center gap-1">
                      <p
                        className="text-xs font-bold"
                        style={{ color: over ? "var(--coral)" : m.color }}
                      >
                        {m.label}
                      </p>
                      {m.isProtein && (
                        <InfoTooltip
                          text={`${Math.round(m.rawConsumed)}g total protein in food → ${roundedConsumed}g absorbed by your body. Eggs, whey, milk & meat absorb best; dal/grains absorb partially; sweets & fried snacks don't count.`}
                        />
                      )}
                    </div>
                    <p className="text-sm font-extrabold tabular-nums">
                      {roundedConsumed}g
                      <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        {" "}
                        / {roundedTarget}g
                      </span>
                    </p>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-page)]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: over ? "var(--coral)" : m.color,
                        }}
                      />
                    </div>
                    <p
                      className={`text-[10px] font-medium ${
                        over ? "text-[var(--coral)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {over ? `${Math.abs(diff)}g over` : `${diff}g left`}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-[var(--coral)] bg-[var(--bg-card)] px-4 py-3 text-xs font-medium text-[var(--coral)]"
          >
            {errorBanner}
          </div>
        )}

        {/* Responsive 12-Column Bento Grid (Today's Meals directly below Macros) */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN (lg:col-span-7): Today's Meals Card + Collapsible Smart Daily Action */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            {/* Clean Today's Meals Card */}
            <section aria-label="Today's meals" className="dm-card p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold tracking-tight">
                  Today&apos;s Meals
                </h2>
                <Link
                  href="/diary"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  <span>View Diary</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {meals.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 p-4 text-center">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    No dishes logged yet today. Tap a meal slot to add food:
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {MEAL_SLOTS.map(({ slot, label, icon: Icon }) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => openQuickAdd(slot)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>+ {label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="divide-y divide-[var(--border-card)] rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/60">
                    {MEAL_SLOTS.filter(({ slot }) =>
                      meals.some((m) => m.meal_slot === slot)
                    ).map(
                      ({
                        slot,
                        label,
                        icon: Icon,
                        darkBadgeClass,
                        lightBadgeClass,
                      }) => {
                        const slotMeals = meals.filter(
                          (m) => m.meal_slot === slot
                        );
                        const slotKcal = Math.round(
                          slotMeals.reduce(
                            (sum, m) => sum + Number(m.kcal || 0),
                            0
                          )
                        );
                        const slotUsableProtein = Math.round(
                          slotMeals.reduce(
                            (sum, m) =>
                              sum +
                              getProteinBioavailability(
                                m.food_name,
                                null,
                                Number(m.protein_g || 0),
                                Number(m.carbs_g || 0),
                                Number(m.fat_g || 0),
                                Number(m.kcal || 0)
                              ).usableProteinG,
                            0
                          )
                        );
                        const isExpanded = Boolean(expandedSlots[slot]);
                        const visibleSlotMeals =
                          slotMeals.length > 4 && !isExpanded
                            ? slotMeals.slice(0, 4)
                            : slotMeals;
                        const hiddenCount = Math.max(0, slotMeals.length - 4);

                        return (
                          <div key={slot} className="px-4 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                                    isLight ? lightBadgeClass : darkBadgeClass
                                  }`}
                                >
                                  <Icon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <h3 className="text-sm font-bold">
                                      {label}
                                    </h3>
                                    <span className="text-xs font-bold tabular-nums text-[var(--accent)]">
                                      {slotKcal} kcal
                                    </span>
                                  </div>
                                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                                    {slotMeals.length} dish
                                    {slotMeals.length === 1 ? "" : "es"} ·{" "}
                                    {slotUsableProtein}g Protein
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => openQuickAdd(slot)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>Add</span>
                              </button>
                            </div>

                            <ul className="mt-2.5 divide-y divide-[var(--border-card)]/60 border-t border-[var(--border-card)]/60 pt-1">
                              {visibleSlotMeals.map((item) => {
                                const resolvedName =
                                  item.food_name ||
                                  (item as unknown as { name?: string }).name ||
                                  (item as unknown as { dish_name?: string })
                                    .dish_name ||
                                  "Logged food";
                                const rawP = Number(item.protein_g || 0);
                                const itemBv = getProteinBioavailability(
                                  resolvedName,
                                  null,
                                  rawP,
                                  Number(item.carbs_g || 0),
                                  Number(item.fat_g || 0),
                                  Number(item.kcal || 0)
                                );
                                return (
                                  <li
                                    key={item.id}
                                    onClick={() => setSelectedMealForEdit(item)}
                                    className="flex cursor-pointer flex-col gap-1.5 rounded-lg py-2.5 text-xs transition-colors hover:bg-[var(--bg-card)]/60"
                                  >
                                    {/* Row 1: Dish Name on left; Calories + Trash on right */}
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-[var(--text-primary)] line-clamp-2">
                                        {formatFoodDisplayName(resolvedName)}
                                      </p>
                                      <div
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex shrink-0 items-center gap-1.5 pt-0.5"
                                      >
                                        <span className="whitespace-nowrap font-bold tabular-nums text-[var(--accent)]">
                                          {Math.round(Number(item.kcal || 0))} kcal
                                        </span>
                                        <button
                                          type="button"
                                          disabled={deletingMealId === item.id}
                                          onClick={() =>
                                            void handleDeleteMeal(item.id)
                                          }
                                          aria-label={`Delete ${resolvedName}`}
                                          className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--coral)] disabled:opacity-40"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Row 2: Portion + absorbed-protein pill + ? on left; [- +] stepper on right */}
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                                        <span className="min-w-0 truncate text-[11px] text-[var(--text-muted)]">
                                          {`${item.quantity_label || "1 serving"} · ${Math.round(
                                            itemBv.usableProteinG
                                          )}g protein`}
                                        </span>
                                        <span className="shrink-0 whitespace-nowrap rounded-md border border-[var(--border-card)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                                          {itemBv.bvScore > 0
                                            ? `${Math.round(itemBv.bvScore * 100)}% absorbed`
                                            : "Mostly carbs & fat"}
                                        </span>
                                        <span
                                          onClick={(e) => e.stopPropagation()}
                                          className="inline-flex shrink-0 items-center"
                                        >
                                          <ProteinInfoTip
                                            rawProteinG={rawP}
                                            usableProteinG={
                                              itemBv.usableProteinG
                                            }
                                            friendlyLabel={itemBv.friendlyLabel}
                                          />
                                        </span>
                                      </div>

                                      <div
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex shrink-0 items-center rounded-lg border border-[var(--border-card)] bg-[var(--bg-card)]"
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleScaleMeal(item, -1)
                                          }
                                          aria-label={`Decrease ${resolvedName} serving`}
                                          className="px-2 py-1 text-[var(--text-muted)] hover:text-[var(--coral)]"
                                        >
                                          <Minus className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleScaleMeal(item, 1)
                                          }
                                          aria-label={`Increase ${resolvedName} serving`}
                                          className="border-l border-[var(--border-card)] px-2 py-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                                        >
                                          <Plus className="h-3 w-3" />
                                        </button>
                                      </div>
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                            {slotMeals.length > 4 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSlots((prev) => ({
                                    ...prev,
                                    [slot]: !prev[slot],
                                  }))
                                }
                                className="mt-2 flex w-full items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
                              >
                                {isExpanded
                                  ? "Show less"
                                  : `+${hiddenCount} more`}
                              </button>
                            )}
                          </div>
                        );
                      }
                    )}
                  </div>

                  {MEAL_SLOTS.some(
                    ({ slot }) => !meals.some((m) => m.meal_slot === slot)
                  ) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        Add more:
                      </span>
                      {MEAL_SLOTS.filter(
                        ({ slot }) => !meals.some((m) => m.meal_slot === slot)
                      ).map(({ slot, label }) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => openQuickAdd(slot)}
                          className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          + {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Compact Collapsible Smart Daily Action Card (below Meals) */}
            <section
              id="smart-daily-action"
              aria-label="Smart daily action"
              className="dm-card p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSmartActionOpen((p) => !p)}
                  aria-expanded={smartActionOpen}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Target
                    className={`h-4 w-4 shrink-0 ${
                      smartPlan.mode === "surplus"
                        ? "text-[var(--coral)]"
                        : "text-[var(--accent)]"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                      {smartPlan.mode === "surplus"
                        ? "Surplus Recovery Plan"
                        : "Smart Daily Action"}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {smartPlan.mode === "surplus"
                        ? `+${smartPlan.surplusKcal} kcal over · tap to see gentle recovery options`
                        : `${smartPlan.remainingKcal} kcal · ${smartPlan.remainingProteinG}g Protein left · tap for meal ideas`}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/coach?prompt=${encodeURIComponent(smartPlan.coachPrompt)}`}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1 text-[11px] font-semibold hover:border-[var(--accent)]"
                  >
                    <MessageSquare className="h-3 w-3 text-[var(--accent)]" />
                    <span>Ask Coach</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSmartActionOpen((p) => !p)}
                    aria-label="Toggle Smart Daily Action"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:border-[var(--accent)]"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        smartActionOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>
              </div>

              {smartActionOpen && (
                <div className="mt-4 border-t border-[var(--border-card)] pt-4">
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
                              {formatFoodDisplayName(pick.name)}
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
                                {item.portionLabel}{" "}
                                {formatFoodDisplayName(item.name)}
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
                    1-Tap Saved Combos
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
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN (lg:col-span-5): Samsung-Health Steps Card + Daily Habits */}
          <div id="daily-habits" className="flex flex-col gap-5 lg:col-span-5">
            {/* Prominent Steps Card */}
            {(() => {
              const stepGoal = 10000;
              const stepPct = Math.min(
                100,
                Math.round((steps / stepGoal) * 100)
              );
              const fallbackDistKm = computeStepDistanceKm(
                steps,
                Number(profile.height_cm) || 170
              );
              const stepDistanceKm =
                nativeStepsStatus.hcAuthorized &&
                nativeStepsStatus.hcDistanceKm &&
                nativeStepsStatus.hcDistanceKm > 0
                  ? Math.max(nativeStepsStatus.hcDistanceKm, fallbackDistKm)
                  : fallbackDistKm;

              return (
                <section
                  id="steps-card"
                  aria-label="Steps"
                  className="dm-card p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                        <Footprints className="h-4 w-4" />
                      </span>
                      <div>
                        <h2 className="text-base font-bold tracking-tight">
                          Steps
                        </h2>
                        <div className="mt-1">
                          {!nativeStepsStatus.checked ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                              <span>Checking sensor...</span>
                            </span>
                          ) : nativeStepsStatus.hcAuthorized ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              <span>Health Connect · Live</span>
                            </span>
                          ) : !nativeStepsStatus.isNative ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                              <span>Web Sensor · Open APK</span>
                            </span>
                          ) : !nativeStepsStatus.pluginAvailable ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
                              <span>Web Sensor · Update APK</span>
                            </span>
                          ) : !nativeStepsStatus.granted ? (
                            <button
                              type="button"
                              disabled={enablingNativeSteps}
                              onClick={() => void handleEnableNativeSteps()}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--accent)]/50 bg-[var(--accent)]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/25"
                            >
                              <span>
                                {enablingNativeSteps
                                  ? "Requesting..."
                                  : "Web Sensor · Allow Activity"}
                              </span>
                            </button>
                          ) : nativeStepsStatus.hasSensor ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              <span>Hardware Sensor · Live</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                              <span>Web Sensor · Open APK</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {isViewingToday &&
                      nativeStepsStatus.isNative &&
                      !nativeStepsStatus.hcAuthorized &&
                      nativeStepsStatus.hcAvailable ? (
                        <button
                          type="button"
                          disabled={connectingHealthConnect}
                          onClick={() => void handleConnectHealthConnect()}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                        >
                          <span>
                            {connectingHealthConnect
                              ? "Syncing..."
                              : "Sync Health Connect"}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          Goal {stepGoal.toLocaleString("en-IN")}
                        </span>
                      )}
                    </div>
                  </div>

                  {isViewingToday &&
                    nativeStepsStatus.isNative &&
                    ((nativeStepsStatus.hasSensor && !nativeStepsStatus.granted) ||
                      !nativeStepsStatus.notificationsGranted ||
                      !nativeStepsStatus.batteryOptimizationIgnored) && (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-3 py-2">
                        <span className="text-[11px] font-medium text-[var(--text-primary)]">
                          {!nativeStepsStatus.granted
                            ? "Allow activity access for 24/7 step counting"
                            : !nativeStepsStatus.notificationsGranted
                              ? "Allow notifications for lock-screen controls"
                              : "Allow unrestricted battery so steps never pause"}
                        </span>
                        <button
                          type="button"
                          disabled={enablingNativeSteps}
                          onClick={() => void handleEnableNativeSteps()}
                          className="dm-btn-primary shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold"
                        >
                          {enablingNativeSteps
                            ? "Enabling..."
                            : "Enable 24/7 Tracking"}
                        </button>
                      </div>
                    )}

                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-3xl font-extrabold tracking-tight tabular-nums">
                        {steps.toLocaleString("en-IN")}{" "}
                        <span className="text-sm font-semibold text-[var(--text-muted)]">
                          steps
                        </span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold tabular-nums">
                        {formatShortWalkDistance(stepDistanceKm)}
                      </p>
                      <p className="text-xs font-semibold tabular-nums text-[var(--accent)]">
                        +{extraStepBurn} kcal
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                        style={{ width: `${stepPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                      <span>0</span>
                      <span>
                        {stepPct}% of {stepGoal.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>

                  {liveWalk.isRunning && !stepsMoreOpen && (
                    <button
                      type="button"
                      onClick={() => setStepsMoreOpen(true)}
                      className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-2 text-left text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/15"
                    >
                      <span className="truncate tabular-nums">
                        {liveWalk.isPaused ? "Live Walk (Paused)" : "Live Walk"} ·{" "}
                        {formatWalkDuration(liveWalk.elapsedSeconds)} ·{" "}
                        {liveWalk.effectiveSteps.toLocaleString("en-IN")} steps
                      </span>
                      <span className="shrink-0 text-[11px] font-bold">
                        Tap to open
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setStepsMoreOpen((prev) => !prev)}
                    className="mt-3 flex w-full items-center justify-between rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
                  >
                    <span>Log / More options</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[var(--text-muted)] transition-transform ${
                        stepsMoreOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {stepsMoreOpen && (
                    <div className="mt-3 space-y-3 border-t border-[var(--border-card)]/70 pt-3">
                      <LiveWalkTracker
                        heightCm={Number(profile.height_cm) || 170}
                        onStopAndSave={(tracked, syncedToToday) => {
                          if (syncedToToday) {
                            void syncBestAvailableSteps(steps).then((merged) => {
                              if (
                                merged.date === todayDate &&
                                merged.steps > steps
                              ) {
                                void persistStepAndWater(merged.steps, waterMl);
                              }
                            });
                          } else {
                            void persistStepAndWater(steps + tracked, waterMl);
                          }
                        }}
                      />

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openScanner("steps")}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2.5 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>Scan Step Screenshot</span>
                        </button>
                      </div>

                      <form
                        onSubmit={handleSaveManualSteps}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          value={manualStepsInput}
                          onChange={(e) => setManualStepsInput(e.target.value)}
                          placeholder="Set exact steps..."
                          aria-label="Manual step count"
                          className="flex-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium focus:border-[var(--accent)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={savingSteps}
                          className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold hover:border-[var(--accent)]"
                        >
                          Set Steps
                        </button>
                      </form>
                    </div>
                  )}
                </section>
              );
            })()}

            <section aria-label="Daily habits" className="dm-card p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold tracking-tight">
                  Daily Habits
                </h2>
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  Tap any row to manage
                </span>
              </div>

              <div className="divide-y divide-[var(--border-card)] rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/60">
                {/* 1. Water Row */}
                <div className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHabit((p) => (p === "water" ? null : "water"))
                      }
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-[#22D3EE]">
                        <Droplets className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold">Water</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {(waterMl / 1000).toFixed(1)} /{" "}
                          {(waterTargetMl / 1000).toFixed(1)}L ({waterPct}%)
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={savingSteps}
                        onClick={() => handleWaterDelta(250)}
                        className="rounded-full border border-[#22D3EE]/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-[#22D3EE] hover:bg-cyan-500/20 disabled:opacity-50"
                      >
                        +250ml
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHabit((p) =>
                            p === "water" ? null : "water"
                          )
                        }
                        aria-label="Expand water controls"
                        className="p-1 text-[var(--text-muted)]"
                      >
                        <ChevronRight
                          className={`h-4 w-4 transition-transform ${
                            expandedHabit === "water" ? "rotate-90" : ""
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {expandedHabit === "water" && (
                    <div className="mt-3 space-y-2.5 border-t border-[var(--border-card)]/70 pt-3">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                        <div
                          className="h-full rounded-full bg-[#22D3EE] transition-all duration-300"
                          style={{ width: `${waterPct}%` }}
                        />
                      </div>

                      {isViewingToday &&
                        currentHourLocal >= 11 &&
                        waterMl < waterTargetMl && (
                          <p className="text-[11px] font-medium text-cyan-400">
                            {(Math.max(0, waterTargetMl - waterMl) / 1000).toFixed(1)}
                            L left to hit your {(waterTargetMl / 1000).toFixed(1)}
                            L+ goal today.
                          </p>
                        )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingSteps}
                          onClick={() => handleWaterDelta(250)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#22D3EE] px-3 py-1.5 text-xs font-semibold text-[#062430] disabled:opacity-50"
                        >
                          <Plus className="h-3 w-3" />
                          <span>+250ml</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingSteps}
                          onClick={() => handleWaterDelta(750)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold hover:border-[#22D3EE]"
                        >
                          <Plus className="h-3 w-3 text-[#22D3EE]" />
                          <span>+750ml</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingSteps || waterMl === 0}
                          onClick={() => handleWaterDelta(-250)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] disabled:opacity-40"
                        >
                          <Minus className="h-3 w-3" />
                          <span>250ml</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleHydrationReminder()}
                          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
                            hydrationReminderOn
                              ? "border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]"
                              : "border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                          }`}
                        >
                          {hydrationReminderOn ? (
                            <Bell className="h-3 w-3" />
                          ) : (
                            <BellOff className="h-3 w-3" />
                          )}
                          <span>
                            {hydrationReminderOn ? "Reminders On" : "Remind (2h)"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadHydrationIcs}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-medium"
                        >
                          <CalendarPlus className="h-3 w-3 text-[#22D3EE]" />
                          <span>Calendar (.ics)</span>
                        </button>
                      </div>
                      {hydrationReminderOn && reminderCountdown && (
                        <p className="text-[11px] font-semibold text-[#22D3EE]">
                          Next reminder in {reminderCountdown}
                        </p>
                      )}
                      {reminderNotice && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {reminderNotice}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Today's Workout Row */}
                <div className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHabit((p) =>
                        p === "workout" ? null : "workout"
                      )
                    }
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
                        <Dumbbell className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold">
                          Today&apos;s Workout
                        </span>
                        <span className="block truncate text-xs text-[var(--text-muted)]">
                          {workoutSummary.totalSets > 0
                            ? `${workoutSummary.totalSets} sets · +${workoutSummary.workoutBurn} kcal`
                            : recommendedSplit.splitName}
                        </span>
                      </span>
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                        expandedHabit === "workout" ? "rotate-90" : ""
                      }`}
                    />
                  </button>

                  {expandedHabit === "workout" && (
                    <div className="mt-3 space-y-2.5 border-t border-[var(--border-card)]/70 pt-3 text-xs">
                      <p className="text-[var(--text-muted)]">
                        {workoutSummary.totalSets > 0
                          ? `Muscles trained: ${workoutSummary.muscles.join(", ") || "Full session"}`
                          : recommendedSplit.rationale}
                      </p>
                      <Link
                        href={`/workouts?date=${todayDate}`}
                        className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
                      >
                        <span>
                          {workoutSummary.totalSets > 0
                            ? "Manage Workout"
                            : "Start Recommended Split"}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  )}
                </div>

                {/* 4. Supplements Row */}
                <div className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHabit((p) =>
                        p === "supplements" ? null : "supplements"
                      )
                    }
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                        <Utensils className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold">
                          Supplements
                        </span>
                        <span className="block text-xs text-[var(--text-muted)]">
                          {takenSuppsCount} / 4 taken today
                        </span>
                      </span>
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                        expandedHabit === "supplements" ? "rotate-90" : ""
                      }`}
                    />
                  </button>

                  {expandedHabit === "supplements" && (
                    <div className="mt-3 space-y-2.5 border-t border-[var(--border-card)]/70 pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {SUPPLEMENTS_LIST.map((supp) => {
                          const isTaken = meals.some(
                            (m) =>
                              m.food_name.toLowerCase() ===
                              supp.name.toLowerCase()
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
                              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs ${
                                isTaken
                                  ? "border-[var(--accent)]/60 bg-[var(--accent)]/10 text-[var(--accent)]"
                                  : "border-[var(--border-card)] bg-[var(--bg-card)] hover:border-[var(--accent)]"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold">
                                  {supp.title}
                                </p>
                                <p className="truncate text-[10px] text-[var(--text-muted)]">
                                  {supp.subtitle}
                                </p>
                              </div>
                              <span className="shrink-0 font-bold">
                                {isTaken ? "✓" : isBusy ? "..." : "+ Add"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <Link
                        href="/diary"
                        className="inline-block text-[11px] font-semibold text-[var(--accent)] hover:underline"
                      >
                        Browse all supplements &amp; combos in Diary →
                      </Link>
                    </div>
                  )}
                </div>

                {/* 5. Today's Weight Row */}
                <div className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHabit((p) => (p === "weight" ? null : "weight"))
                    }
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-card)] text-[var(--accent)]">
                        <Scale className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold">
                          Today&apos;s Weight
                        </span>
                        <span className="block text-xs text-[var(--text-muted)]">
                          {weightInput} kg
                        </span>
                      </span>
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                        expandedHabit === "weight" ? "rotate-90" : ""
                      }`}
                    />
                  </button>

                  {expandedHabit === "weight" && (
                    <div className="mt-3 space-y-2 border-t border-[var(--border-card)]/70 pt-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.1"
                          min={30}
                          max={250}
                          value={weightInput}
                          onChange={(e) => setWeightInput(e.target.value)}
                          aria-label="Today's weight in kg"
                          className="min-w-0 flex-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none"
                        />
                        <span className="text-xs font-semibold text-[var(--text-muted)]">
                          kg
                        </span>
                        <button
                          type="button"
                          disabled={savingWeight}
                          onClick={() => void handleSaveInlineWeight(false)}
                          className="dm-btn-primary rounded-xl px-4 py-1.5 text-xs"
                        >
                          {savingWeight ? "..." : "Save"}
                        </button>
                      </div>
                      {weightStatusMsg && (
                        <p className="text-xs font-medium text-[var(--accent)]">
                          {weightStatusMsg}
                        </p>
                      )}
                      {weightWarning && (
                        <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs">
                          <p className="text-amber-400">{weightWarning}</p>
                          <button
                            type="button"
                            disabled={savingWeight}
                            onClick={() => void handleSaveInlineWeight(true)}
                            className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-black"
                          >
                            Confirm Anyway
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Compact Daily Quests Strip */}
        {(() => {
          const questPct = Math.round((completedCount / 4) * 100);
          const waterConsumedL = (waterMl / 1000).toFixed(1);
          const waterTargetNum = waterTargetMl / 1000;
          const waterGoalL = Number.isInteger(waterTargetNum)
            ? waterTargetNum.toFixed(0)
            : waterTargetNum.toFixed(1);
          const proteinConsumedG = Math.round(totals.usableProtein);
          const proteinGoalG = Math.round(targets.proteinTargetG);

          const tiles = [
            {
              key: "meal" as const,
              title: "First Meal",
              progress: questMeal ? "Added ✓" : "Tap to add",
              done: questMeal,
              tint: "accent" as const,
              onClick: () => router.push("/diary"),
            },
            {
              key: "water" as const,
              title: `${waterGoalL}L Water`,
              progress: questWater
                ? `${waterConsumedL}/${waterGoalL}L ✓`
                : `${waterConsumedL}/${waterGoalL}L (+250ml)`,
              done: questWater,
              tint: "cyan" as const,
              onClick: () => handleWaterDelta(250),
            },
            {
              key: "move" as const,
              title: "Move / Lift",
              progress: questMove
                ? "Done ✓"
                : `${steps.toLocaleString("en-IN")}/6k steps`,
              done: questMove,
              tint: "accent" as const,
              onClick: () => router.push("/workouts"),
            },
            {
              key: "protein" as const,
              title: "Hit Protein",
              progress: questProtein
                ? `${proteinConsumedG}/${proteinGoalG}g ✓`
                : `${proteinConsumedG}/${proteinGoalG}g`,
              done: questProtein,
              tint: "accent" as const,
              onClick: () => {
                setSmartActionOpen(true);
                document
                  .getElementById("smart-daily-action")
                  ?.scrollIntoView({ behavior: "smooth" });
              },
            },
          ];

          return (
            <section className="dm-card mt-5 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                    Daily Quests
                  </span>
                  <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[11px] font-bold tabular-nums">
                    {completedCount} / 4 Complete
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {completedCount === 4
                      ? "All 4 complete · +20 bonus Paw Coins!"
                      : "Complete all 4 for +20 bonus coins"}
                  </span>
                </div>

                {initialStreaks &&
                  (freezeWeek === initialStreaks.currentIsoWeek ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Freeze ✓</span>
                    </span>
                  ) : (
                    initialStreaks.canUseFreeze && (
                      <button
                        type="button"
                        disabled={activatingFreeze}
                        onClick={() => void handleUseWeeklyFreeze()}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-400 hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>
                          {activatingFreeze ? "..." : "Use Freeze"}
                        </span>
                      </button>
                    )
                  ))}
              </div>

              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-page)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                  style={{ width: `${questPct}%` }}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                {tiles.map((q) => {
                  const earned = q.done || awardedToday.has(q.key);
                  const isCyan = q.tint === "cyan";
                  return (
                    <button
                      key={q.key}
                      type="button"
                      onClick={q.onClick}
                      className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition-colors ${
                        q.done
                          ? isCyan
                            ? "border-[#22D3EE]/50 bg-[#22D3EE]/10"
                            : "border-[var(--accent)]/50 bg-[var(--accent)]/10"
                          : isCyan
                            ? "border-[var(--border-card)] bg-[var(--bg-page)]/80 hover:border-[#22D3EE]"
                            : "border-[var(--border-card)] bg-[var(--bg-page)]/80 hover:border-[var(--accent)]"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            q.done
                              ? isCyan
                                ? "border-[#22D3EE] bg-[#22D3EE] text-[#0B0B0C]"
                                : "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                              : "border-[var(--text-muted)]/40"
                          }`}
                        >
                          {q.done && <CheckCircle2 className="h-3.5 w-3.5" />}
                        </span>

                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                            earned
                              ? "border-amber-500/40 bg-amber-500/15 text-amber-400"
                              : "border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                          }`}
                        >
                          <span>{earned ? "✓ +10" : "+10"}</span>
                          <PawCoinIcon size={12} />
                        </span>
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-snug">
                          {q.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)]">
                          {q.progress}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })()}

        <DynamicQuoteFooter pageContext="home" />
      </div>

      {/* Calendar Date Picker Modal (triggered by Today ▾ button) */}
      {dateModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setDateModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pick dashboard date"
            className="dm-card w-full max-w-sm p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Jump to Date</h2>
              <button
                type="button"
                onClick={() => setDateModalOpen(false)}
                aria-label="Close calendar"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (calMonth === 1) {
                    setCalMonth(12);
                    setCalYear((y) => y - 1);
                  } else {
                    setCalMonth((m) => m - 1);
                  }
                }}
                aria-label="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Month"
                  value={calMonth}
                  onChange={(e) => setCalMonth(Number(e.target.value))}
                  className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-1 text-xs font-semibold"
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Year"
                  value={calYear}
                  onChange={(e) => setCalYear(Number(e.target.value))}
                  className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-1 text-xs font-semibold"
                >
                  {Array.from(
                    { length: 4 },
                    (_, i) => Number(maxDate.slice(0, 4)) - i
                  ).map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (calMonth === 12) {
                    setCalMonth(1);
                    setCalYear((y) => y + 1);
                  } else {
                    setCalMonth((m) => m + 1);
                  }
                }}
                aria-label="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const firstDay = new Date(Date.UTC(calYear, calMonth - 1, 1));
              const leading = firstDay.getUTCDay();
              const daysInM = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
              return (
                <div className="mt-4">
                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[var(--text-muted)]">
                    {["S", "M", "T", "W", "T", "F", "S"].map((l, i) => (
                      <span key={`${l}-${i}`}>{l}</span>
                    ))}
                  </div>
                  <div className="mt-1.5 grid grid-cols-7 gap-1">
                    {Array.from({ length: leading }).map((_, i) => (
                      <div key={`e-${i}`} />
                    ))}
                    {Array.from({ length: daysInM }, (_, i) => i + 1).map(
                      (dayNum) => {
                        const ds = `${calYear}-${String(calMonth).padStart(
                          2,
                          "0"
                        )}-${String(dayNum).padStart(2, "0")}`;
                        const disabled = ds > maxDate;
                        const active = ds === todayDate;
                        return (
                          <button
                            key={ds}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setDateModalOpen(false);
                              router.push(`/dashboard?date=${ds}`);
                            }}
                            className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                              active
                                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                                : "border border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--accent)]"
                            } disabled:cursor-not-allowed disabled:opacity-30`}
                          >
                            {dayNum}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setDateModalOpen(false);
                  router.push(
                    `/dashboard?date=${shiftISODate(todayDate, -1)}`
                  );
                }}
                className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-xs font-semibold hover:border-[var(--accent)]"
              >
                ← Yesterday
              </button>
              <button
                type="button"
                onClick={() => {
                  setDateModalOpen(false);
                  router.push(`/dashboard?date=${maxDate}`);
                }}
                className="dm-btn-primary rounded-xl px-4 py-2 text-xs"
              >
                Jump to Today
              </button>
            </div>
          </div>
        </div>
      )}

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

      {/* Meal Detail & Quick Edit Modal */}
      {selectedMealForEdit && (() => {
        const editName =
          selectedMealForEdit.food_name ||
          (selectedMealForEdit as unknown as { name?: string }).name ||
          (selectedMealForEdit as unknown as { dish_name?: string }).dish_name ||
          "Logged food";
        const editRawP = Number(selectedMealForEdit.protein_g || 0);
        const editBv = getProteinBioavailability(
          editName,
          null,
          editRawP,
          Number(selectedMealForEdit.carbs_g || 0),
          Number(selectedMealForEdit.fat_g || 0),
          Number(selectedMealForEdit.kcal || 0)
        );
        const editSlotLabel =
          MEAL_SLOTS.find((s) => s.slot === selectedMealForEdit.meal_slot)
            ?.label || selectedMealForEdit.meal_slot;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => setSelectedMealForEdit(null)}
          >
            <div
              className="dm-card w-full max-w-sm p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    {editSlotLabel}
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold leading-snug">
                    {formatFoodDisplayName(editName)}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {selectedMealForEdit.quantity_label || "1 serving"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMealForEdit(null)}
                  aria-label="Close meal details"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 p-2.5 text-center">
                  <p className="text-[10px] font-medium text-[var(--text-muted)]">
                    Calories
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[var(--accent)] tabular-nums">
                    {Math.round(Number(selectedMealForEdit.kcal || 0))}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 p-2.5 text-center">
                  <p className="text-[10px] font-medium text-[var(--text-muted)]">
                    Protein
                  </p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">
                    {Math.round(editBv.usableProteinG)}g
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 p-2.5 text-center">
                  <p className="text-[10px] font-medium text-[var(--text-muted)]">
                    Carbs
                  </p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">
                    {Math.round(Number(selectedMealForEdit.carbs_g || 0))}g
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 p-2.5 text-center">
                  <p className="text-[10px] font-medium text-[var(--text-muted)]">
                    Fat
                  </p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">
                    {Math.round(Number(selectedMealForEdit.fat_g || 0))}g
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 px-3 py-2 text-xs">
                <span className="text-[var(--text-muted)]">
                  Raw Protein: {Math.round(editRawP)}g ({editBv.friendlyLabel})
                </span>
                <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-card)] bg-[var(--bg-card)]">
                  <button
                    type="button"
                    onClick={() => void handleScaleMeal(selectedMealForEdit, -1)}
                    aria-label="Decrease portion"
                    className="px-2 py-1 text-[var(--text-muted)] hover:text-[var(--coral)]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-1.5 text-[11px] font-semibold">
                    Portion
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleScaleMeal(selectedMealForEdit, 1)}
                    aria-label="Increase portion"
                    className="px-2 py-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  disabled={deletingMealId === selectedMealForEdit.id}
                  onClick={() => void handleDeleteMeal(selectedMealForEdit.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--coral)]/40 bg-[var(--coral)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--coral)] hover:border-[var(--coral)] disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetSlot = selectedMealForEdit.meal_slot;
                    setSelectedMealForEdit(null);
                    router.push(`/diary?slot=${targetSlot}&date=${todayDate}`);
                  }}
                  className="dm-btn-primary flex-1 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  Edit in Diary
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Bottom Pill Navbar with Universal + Quick-Add */}
      <BottomNav
        onCameraClick={() => openScanner("meal")}
        onSearchFoodClick={() => openQuickAdd("snack")}
        onAddWaterClick={() => handleWaterDelta(250)}
        onAddStepsClick={() => {
          setStepsMoreOpen(true);
          document
            .getElementById("steps-card")
            ?.scrollIntoView({ behavior: "smooth" });
        }}
        onWeightLogged={(w) => setWeightInput(String(w))}
        onGlobalMealLogged={handleMealLogged}
      />
    </div>
  );
}
