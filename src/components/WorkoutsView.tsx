"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Dumbbell,
  Flame,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Trophy,
  Utensils,
  X,
  ZoomIn,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Goal, TrainingEnv } from "@/lib/nutrition";
import { useUserSession } from "@/components/UserSessionProvider";
import { safeUUID } from "@/lib/uuid";
import {
  getDb,
  type OfflineWorkoutLog,
} from "@/lib/db";
import {
  cacheRemoteWorkoutsForDate,
  deleteWorkoutOfflineFirst,
  flushOfflineQueue,
  saveWorkoutOfflineFirst,
} from "@/lib/sync";
import {
  computeBodyweightReps,
  computeSessionVolumeKg,
  estimateWorkoutKcal,
  getProgressiveOverloadLabel,
  getRecommendedSplit,
  type ExerciseItem,
} from "@/lib/workouts";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OfflineStatusPill } from "@/components/OfflineStatusPill";
import { BottomNav } from "@/components/BottomNav";
import { PageHeroBanner } from "@/components/PageHeroBanner";
import { DynamicQuoteFooter } from "@/components/DynamicQuoteFooter";
import { WeeklyShareCardModal } from "@/components/WeeklyShareCardModal";
import { InfoTooltip } from "@/components/InfoTooltip";

interface WorkoutsViewProps {
  userId: string;
  selectedDate: string;
  maxDate: string;
  trainingEnv: TrainingEnv;
  goal: Goal;
  age: number;
  initialTodayWorkouts: OfflineWorkoutLog[];
  recent48hMuscles: string[];
  recent48hLogs?: OfflineWorkoutLog[];
  historyPriorLogs: OfflineWorkoutLog[];
  nutritionSync: {
    remainingKcal: number;
    remainingProteinG: number;
    calorieGoal: number;
    proteinTargetG: number;
    todaySteps?: number;
  };
}

const MUSCLE_CHIPS = [
  { id: "all", label: "All Muscles" },
  { id: "chest", label: "Chest" },
  { id: "back", label: "Back" },
  { id: "legs", label: "Legs" },
  { id: "shoulders", label: "Shoulders" },
  { id: "arms", label: "Arms" },
  { id: "core", label: "Core" },
  { id: "cardio", label: "Cardio" },
] as const;

const RECOVERY_GROUPS = [
  { id: "chest", label: "Chest" },
  { id: "back", label: "Back" },
  { id: "legs", label: "Legs" },
  { id: "shoulders", label: "Shoulders" },
  { id: "arms", label: "Arms" },
  { id: "core", label: "Core" },
] as const;

function normalizeMuscleKey(m: string): string {
  const lower = m.toLowerCase();
  if (lower === "upper legs" || lower === "lower legs") return "legs";
  if (lower === "upper arms" || lower === "lower arms") return "arms";
  if (lower === "waist") return "core";
  return lower;
}

const EQUIPMENT_CHIPS = [
  { id: "all", label: "All Gear" },
  { id: "body weight", label: "Body Weight" },
  { id: "dumbbell", label: "Dumbbell" },
  { id: "barbell", label: "Barbell" },
  { id: "cable", label: "Cable" },
  { id: "machine", label: "Machine" },
] as const;

function ExerciseThumbnail({
  exercise,
  onOpenPreview,
}: {
  exercise: ExerciseItem;
  onOpenPreview: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [imgError, setImgError] = useState(false);
  const imgs = exercise.images ?? [];
  const src = hovered && imgs[1] ? imgs[1] : imgs[0];

  return (
    <button
      type="button"
      onClick={onOpenPreview}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label={`Preview ${exercise.name} Start and End form`}
      className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] sm:h-24 sm:w-24"
    >
      {src && !imgError ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`${exercise.name} form`}
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[var(--text-muted)]">
          <Dumbbell className="h-5 w-5 text-[var(--accent)]" />
          <span className="text-[9px] font-medium">Preview</span>
        </div>
      )}
      <span className="absolute right-1 bottom-1 inline-flex items-center gap-0.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold text-white">
        <ZoomIn className="h-2.5 w-2.5" />
        {hovered && imgs[1] ? "End" : "Start"}
      </span>
    </button>
  );
}

function RestTimerCard() {
  const [presetSec, setPresetSec] = useState<number>(90);
  const [remainingSec, setRemainingSec] = useState<number>(90);
  const [running, setRunning] = useState<boolean>(false);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  function selectPreset(sec: number) {
    setRunning(false);
    setPresetSec(sec);
    setRemainingSec(sec);
  }

  const mins = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const secs = String(remainingSec % 60).padStart(2, "0");
  const pct =
    presetSec > 0 ? Math.round((remainingSec / presetSec) * 100) : 0;

  return (
    <section className="dm-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Clock className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="text-sm font-semibold">Built-in Rest Timer</h2>
        </div>
        <div className="flex gap-1">
          {[60, 90, 120].map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => selectPreset(sec)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                presetSec === sec
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
              }`}
            >
              {sec}s
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-2xl font-bold tracking-tight">
            {mins}:{secs}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {remainingSec === 0
              ? "Rest complete — hit next set!"
              : running
                ? "Recovering between sets..."
                : "Ready between working sets"}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (remainingSec === 0) setRemainingSec(presetSec);
              setRunning((r) => !r);
            }}
            className="dm-btn-primary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs"
          >
            {running ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Start</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => selectPreset(presetSec)}
            aria-label="Reset rest timer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-page)]">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            backgroundColor:
              remainingSec === 0 ? "var(--coral)" : "var(--accent)",
          }}
        />
      </div>
    </section>
  );
}

function shiftISODate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays))
    .toISOString()
    .slice(0, 10);
}

export function WorkoutsView({
  userId,
  selectedDate,
  maxDate,
  trainingEnv,
  goal,
  age,
  initialTodayWorkouts,
  recent48hMuscles,
  recent48hLogs = [],
  historyPriorLogs,
  nutritionSync,
}: WorkoutsViewProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [exercises, setExercises] = useState<ExerciseItem[]>([]);
  const [loadingExercises, setLoadingExercises] = useState(true);
  const [todayLogs, setTodayLogs] =
    useState<OfflineWorkoutLog[]>(initialTodayWorkouts);

  const [search, setSearch] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<string>("all");
  const [equipmentFilter, setEquipmentFilter] = useState<string>(() =>
    trainingEnv === "home" ? "body weight" : "all"
  );

  // Selected exercise for logging & Start/End preview modal
  const [activeExercise, setActiveExercise] = useState<ExerciseItem | null>(
    null
  );
  const [previewExercise, setPreviewExercise] = useState<ExerciseItem | null>(
    null
  );
  const [expandedInstructionsId, setExpandedInstructionsId] = useState<
    string | null
  >(null);
  const [sets, setSets] = useState<string>("3");
  const [reps, setReps] = useState<string>("12");
  const [weightKgInput, setWeightKgInput] = useState<string>("0");
  const [showExtraWeightInput, setShowExtraWeightInput] = useState(false);
  const [saving, setSaving] = useState(false);

  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const { setTabCache } = useUserSession();

  useEffect(() => {
    setTabCache("workouts", {
      selectedDate,
      workoutCount: todayLogs.length,
    });
  }, [setTabCache, selectedDate, todayLogs.length]);

  const recommendedSplit = useMemo(
    () =>
      getRecommendedSplit({
        trainingEnv,
        goal,
        age,
        recentMuscles48h: recent48hMuscles,
      }),
    [trainingEnv, goal, age, recent48hMuscles]
  );

  const refreshPending = useCallback(async () => {
    const db = getDb();
    if (!db) return;
    const count = await db.workout_logs
      .where("user_id")
      .equals(userId)
      .filter((w) => w.synced === 0)
      .count();
    setPendingCount(count);
  }, [userId]);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      await flushOfflineQueue(supabase, userId);
      await refreshPending();
    } finally {
      setSyncing(false);
    }
  }, [supabase, userId, refreshPending]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/data/exercises.json");
        if (res.ok && active) {
          const data = (await res.json()) as ExerciseItem[];
          setExercises(data);
        }
      } finally {
        if (active) setLoadingExercises(false);
      }
    }
    void load();

    async function syncLocal() {
      const merged = await cacheRemoteWorkoutsForDate(
        userId,
        selectedDate,
        initialTodayWorkouts
      );
      if (active) setTodayLogs(merged);
      await runSync();
    }
    void syncLocal();

    function handleOnline() {
      void runSync();
    }
    window.addEventListener("online", handleOnline);
    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
    };
  }, [userId, selectedDate, initialTodayWorkouts, runSync]);

  const filteredExercises = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exercises
      .filter((ex) => {
        if (muscleFilter !== "all" && ex.muscle_group !== muscleFilter) {
          return false;
        }
        if (
          equipmentFilter !== "all" &&
          ex.equipment !== equipmentFilter
        ) {
          return false;
        }
        if (q) {
          return (
            ex.name.toLowerCase().includes(q) ||
            ex.target.toLowerCase().includes(q) ||
            ex.muscle_group.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .slice(0, 45);
  }, [exercises, search, muscleFilter, equipmentFilter]);

  const sessionStats = useMemo(() => {
    const totalSets = todayLogs.reduce((s, l) => s + Number(l.sets || 0), 0);
    const totalVolume = computeSessionVolumeKg(todayLogs);
    const bodyweightReps = computeBodyweightReps(todayLogs);
    const totalBurn = todayLogs.reduce(
      (s, l) => s + Number(l.estimated_kcal || 0),
      0
    );
    const muscles = Array.from(
      new Set(todayLogs.map((l) => l.muscle_group))
    );
    return { totalSets, totalVolume, bodyweightReps, totalBurn, muscles };
  }, [todayLogs]);

  async function handleLogExercise(e: React.FormEvent) {
    e.preventDefault();
    if (!activeExercise) return;

    const numSets = Math.max(1, Math.round(Number(sets) || 3));
    const numReps = Math.max(1, Math.round(Number(reps) || 10));
    const numWeight = Math.max(0, Number(weightKgInput) || 0);
    const kcal = estimateWorkoutKcal(numSets, activeExercise.equipment);

    setSaving(true);
    try {
      const saved = await saveWorkoutOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: selectedDate,
        exercise_id: activeExercise.id,
        exercise_name: activeExercise.name,
        muscle_group: activeExercise.muscle_group,
        equipment: activeExercise.equipment,
        sets: numSets,
        reps: numReps,
        weight_kg: numWeight,
        estimated_kcal: kcal,
        created_at: new Date().toISOString(),
      });
      setTodayLogs((prev) => [...prev, saved]);
      setActiveExercise(null);
      await refreshPending();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteWorkout(id: string) {
    await deleteWorkoutOfflineFirst(supabase, userId, id);
    setTodayLogs((prev) => prev.filter((w) => w.id !== id));
    await refreshPending();
  }

  const [recentLogs, setRecentLogs] = useState<OfflineWorkoutLog[]>(recent48hLogs);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadRecentLocal() {
      const db = getDb();
      if (!db || !userId) return;
      const localAll = await db.workout_logs
        .where("user_id")
        .equals(userId)
        .filter((w) => w.deleted !== 1)
        .toArray();
      if (!active || localAll.length === 0) return;
      const byId = new Map<string, OfflineWorkoutLog>();
      for (const w of recent48hLogs) byId.set(w.id, w);
      for (const w of localAll) byId.set(w.id, w);
      setRecentLogs(Array.from(byId.values()));
    }
    void loadRecentLocal();
    return () => {
      active = false;
    };
  }, [userId, recent48hLogs]);

  const recoveryStatusMap = useMemo(() => {
    const combined = [...recentLogs, ...todayLogs];
    const latestByMuscle = new Map<string, number>();

    for (const log of combined) {
      if (/(stretch|mobility|warm-up|warmup)/i.test(log.exercise_name)) {
        continue;
      }
      if (Number(log.sets || 0) <= 0) continue;
      const key = normalizeMuscleKey(log.muscle_group);
      const ts = log.created_at
        ? new Date(log.created_at).getTime()
        : new Date(`${log.log_date}T12:00:00Z`).getTime();
      if (!Number.isFinite(ts)) continue;
      const prev = latestByMuscle.get(key) ?? 0;
      if (ts > prev) latestByMuscle.set(key, ts);
    }

    const result = new Map<
      string,
      { state: "recovering" | "partial" | "fresh"; hoursLeft: number }
    >();
    for (const g of RECOVERY_GROUPS) {
      const lastTs = latestByMuscle.get(g.id);
      if (!lastTs) {
        result.set(g.id, { state: "fresh", hoursLeft: 0 });
        continue;
      }
      const elapsedHours = Math.max(0, (nowMs - lastTs) / (1000 * 60 * 60));
      if (elapsedHours < 24) {
        result.set(g.id, {
          state: "recovering",
          hoursLeft: Math.max(1, Math.ceil(48 - elapsedHours)),
        });
      } else if (elapsedHours < 48) {
        result.set(g.id, {
          state: "partial",
          hoursLeft: Math.max(1, Math.ceil(48 - elapsedHours)),
        });
      } else {
        result.set(g.id, { state: "fresh", hoursLeft: 0 });
      }
    }
    return result;
  }, [recentLogs, todayLogs, nowMs]);
  const isViewingToday = selectedDate === maxDate;

  return (
    <div className="relative min-h-screen pb-24 text-[var(--text-primary)]">
      <AmbientBackdrop
        darkImage="/images/bg-workouts-dark.jpg"
        lightImage="/images/bg-workouts-light.jpg"
      />

      <div className="relative z-10 mx-auto max-w-6xl px-3 pt-4 sm:px-6 sm:pt-6">
        <PageHeroBanner
          eyebrow={`${
            trainingEnv === "gym" ? "Gym Mode" : "Home Bodyweight Mode"
          } · ${exercises.length || 880} Offline Exercises`}
          title="Strength & Progressive Overload"
          subtitle="Follow your strength split, add sets & track muscle recovery."
          darkImage="/images/bg-workouts-dark.jpg"
          lightImage="/images/bg-workouts-light.jpg"
          objectPosition="right center"
          topLeftSlot={
            <>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Today</span>
              </Link>
              <OfflineStatusPill pendingCount={pendingCount} syncing={syncing} />
            </>
          }
          topRightSlot={
            <>
              <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 p-1 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      `/workouts?date=${shiftISODate(selectedDate, -1)}`
                    )
                  }
                  aria-label="Previous day"
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 font-semibold">{selectedDate}</span>
                <button
                  type="button"
                  disabled={isViewingToday}
                  onClick={() =>
                    router.push(
                      `/workouts?date=${shiftISODate(selectedDate, 1)}`
                    )
                  }
                  aria-label="Next day"
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <label className="relative inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                <Calendar className="h-3 w-3 text-[var(--accent)]" />
                <span>Date</span>
                <input
                  type="date"
                  max={maxDate}
                  value={selectedDate}
                  aria-label="Pick workout date"
                  onChange={(e) => {
                    if (e.target.value) {
                      router.push(`/workouts?date=${e.target.value}`);
                    }
                  }}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
              <ThemeToggle />
            </>
          }
          rightSlot={
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share Workout</span>
            </button>
          }
        >
          <p className="mt-2 text-xs font-medium text-[var(--text-primary)]/90">
            {sessionStats.totalSets} sets ·{" "}
            {sessionStats.totalVolume.toLocaleString("en-IN")} kg lifted
            {sessionStats.bodyweightReps > 0
              ? ` + ${sessionStats.bodyweightReps} bodyweight reps`
              : ""}{" "}
            · +{sessionStats.totalBurn} kcal estimated burn
          </p>
        </PageHeroBanner>

        {/* Recommended Split Card */}
        <section className="dm-card mt-5 p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Recommended Split Today (48h Recovery Aware)
              </span>
              <h2 className="mt-1 text-lg font-semibold">
                {recommendedSplit.splitName}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {recommendedSplit.rationale}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setMuscleFilter(recommendedSplit.recommendedSearchFilter);
                setEquipmentFilter(
                  trainingEnv === "home" ? "body weight" : "all"
                );
              }}
              className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
            >
              <Dumbbell className="h-3.5 w-3.5" />
              <span>Filter Recommended</span>
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {recommendedSplit.sampleMoves.map((move) => (
              <button
                key={move}
                type="button"
                onClick={() => {
                  setMuscleFilter("all");
                  setSearch(move);
                }}
                className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium hover:border-[var(--accent)]"
              >
                {move}
              </button>
            ))}
          </div>
        </section>

        {/* 12-Col Bento: Left Exercise Browser | Right Active Logger & Logged Sets */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* Left: Offline Exercise Browser */}
          <section className="dm-card flex flex-col p-5 sm:p-6 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Exercise Library</h2>
              <span className="text-xs text-[var(--text-muted)]">
                {exercises.length} offline
              </span>
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search push-up, bench press, squat, lat pulldown..."
                className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] py-3 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {/* Muscle Group Filter Chips */}
            <div className="no-scrollbar mt-3 flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {MUSCLE_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setMuscleFilter(chip.id)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                    muscleFilter === chip.id
                      ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                      : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Equipment Filter Chips */}
            <div className="no-scrollbar mt-2 flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {EQUIPMENT_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setEquipmentFilter(chip.id)}
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                    equipmentFilter === chip.id
                      ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                      : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Exercise List */}
            <div className="no-scrollbar mt-4 max-h-[420px] space-y-2.5 overflow-y-auto overscroll-contain pr-1">
              {loadingExercises ? (
                <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                  Loading offline exercise catalog...
                </p>
              ) : filteredExercises.length === 0 ? (
                <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No exercises match your filters. Try clearing search or
                  switching equipment to All Gear.
                </p>
              ) : (
                filteredExercises.map((ex) => {
                  const isExpanded = expandedInstructionsId === ex.id;
                  const overloadHint = getProgressiveOverloadLabel(
                    ex.id,
                    Number(sets) || 3,
                    Number(reps) || 12,
                    Number(weightKgInput) || 0,
                    historyPriorLogs
                  );
                  const stepsList = ex.instructions_en;

                  return (
                    <div
                      key={ex.id}
                      className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <ExerciseThumbnail
                          exercise={ex}
                          onOpenPreview={() => setPreviewExercise(ex)}
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                                  {ex.muscle_group}
                                </span>
                                <span className="rounded-full border border-[var(--border-card)] px-2 py-0.5 text-[10px] capitalize text-[var(--text-muted)]">
                                  {ex.equipment}
                                </span>
                                {overloadHint && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                    <Trophy className="h-2.5 w-2.5" />
                                    {overloadHint}
                                  </span>
                                )}
                              </div>

                              <h3 className="mt-1.5 text-sm font-semibold capitalize">
                                {ex.name}
                              </h3>
                              <p className="text-[11px] capitalize text-[var(--text-muted)]">
                                Target: {ex.target}
                                {ex.secondary_muscles.length > 0
                                  ? ` · Secondary: ${ex.secondary_muscles
                                      .slice(0, 2)
                                      .join(", ")}`
                                  : ""}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setActiveExercise(ex);
                                setShowExtraWeightInput(false);
                                setWeightKgInput(
                                  ex.equipment === "body weight" ? "0" : "20"
                                );
                              }}
                              className="dm-btn-primary inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Add</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between border-t border-[var(--border-card)] pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedInstructionsId(isExpanded ? null : ex.id)
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <span>Form Instructions</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>

                        {ex.level && (
                          <span className="text-[10px] capitalize text-[var(--text-muted)]">
                            Level: {ex.level}
                          </span>
                        )}
                      </div>

                      {isExpanded && (
                        <ol className="mt-2 space-y-1 text-xs leading-relaxed text-[var(--text-muted)]">
                          {stepsList.map((stepText, idx) => (
                            <li key={idx}>
                              <strong className="text-[var(--text-primary)]">
                                {idx + 1}.
                              </strong>{" "}
                              {stepText}
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  );
                })
              )}

              {!loadingExercises && filteredExercises.length < 3 && (
                <div className="mt-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/80 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Quick-Add Popular Exercises
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[
                      "Push-Ups",
                      "Pull-Ups",
                      "Bench Press",
                      "Squats",
                      "Shoulder Press",
                      "Bicep Curls",
                    ].map((popular) => (
                      <button
                        key={popular}
                        type="button"
                        onClick={() => {
                          setMuscleFilter("all");
                          setEquipmentFilter("all");
                          setSearch(popular.replace(/-/g, " "));
                        }}
                        className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        + {popular}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Right: Sticky 4-Card Stack (Logged, Rest Timer, 48h Recovery, Post-Workout Fuel Sync) */}
          <div className="space-y-4 lg:sticky lg:top-6 lg:col-span-5 lg:self-start">
            {activeExercise && (
              <form
                onSubmit={handleLogExercise}
                className="dm-card border-[var(--accent)] p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      Add Exercise Sets
                    </span>
                    <h2 className="mt-0.5 text-base font-semibold capitalize">
                      {activeExercise.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveExercise(null)}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                </div>

                {(() => {
                  const badge = getProgressiveOverloadLabel(
                    activeExercise.id,
                    Number(sets) || 3,
                    Number(reps) || 10,
                    Number(weightKgInput) || 0,
                    historyPriorLogs
                  );
                  return badge ? (
                    <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--bg-page)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                      <Trophy className="h-3.5 w-3.5" />
                      <span>{badge}</span>
                    </div>
                  ) : null;
                })()}

                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  <div>
                    <label
                      htmlFor="w-sets"
                      className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                    >
                      Sets
                    </label>
                    <input
                      id="w-sets"
                      type="number"
                      min={1}
                      max={20}
                      value={sets}
                      onChange={(e) => setSets(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="w-reps"
                      className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                    >
                      Reps
                    </label>
                    <input
                      id="w-reps"
                      type="number"
                      min={1}
                      max={100}
                      value={reps}
                      onChange={(e) => setReps(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    {(() => {
                      const isBodyweightOnly =
                        activeExercise.equipment.toLowerCase() ===
                          "body weight" &&
                        !activeExercise.name
                          .toLowerCase()
                          .startsWith("weighted");
                      const isWeightedCallisthenics = activeExercise.name
                        .toLowerCase()
                        .includes("weighted");

                      if (isBodyweightOnly && !showExtraWeightInput) {
                        return (
                          <div className="flex h-full flex-col justify-between">
                            <span className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                              Resistance
                            </span>
                            <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-center text-xs font-semibold text-[var(--accent)]">
                              Bodyweight
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowExtraWeightInput(true)}
                              className="mt-1 text-left text-[10px] font-medium text-[var(--text-muted)] underline decoration-dotted hover:text-[var(--text-primary)]"
                            >
                              + Add extra weight (backpack/vest)
                            </button>
                          </div>
                        );
                      }

                      return (
                        <>
                          <label
                            htmlFor="w-kg"
                            className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                          >
                            {isWeightedCallisthenics || isBodyweightOnly
                              ? "Extra Weight (kg)"
                              : "Weight (kg)"}
                          </label>
                          <input
                            id="w-kg"
                            type="number"
                            min={0}
                            max={400}
                            step="0.5"
                            value={weightKgInput}
                            onChange={(e) => setWeightKgInput(e.target.value)}
                            className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none"
                          />
                          {isWeightedCallisthenics && (
                            <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                              Belt / vest / backpack only
                            </p>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <Flame className="h-3.5 w-3.5 text-[var(--accent)]" />
                    ~
                    {estimateWorkoutKcal(
                      Number(sets) || 3,
                      activeExercise.equipment
                    )}{" "}
                    kcal burn
                  </span>
                  <button
                    type="submit"
                    disabled={saving}
                    className="dm-btn-primary rounded-xl px-5 py-2.5 text-xs"
                  >
                    {saving ? "Saving..." : "Save Exercise"}
                  </button>
                </div>
              </form>
            )}

            {/* Logged Workout Summary List */}
            <section className="dm-card p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  Today&apos;s Exercises ({todayLogs.length})
                </h2>
                <span className="text-xs font-semibold text-[var(--accent)]">
                  +{sessionStats.totalBurn} kcal
                </span>
              </div>

              {todayLogs.length === 0 ? (
                <p className="mt-3 text-xs text-[var(--text-muted)]">
                  No exercises added on {selectedDate} yet. Tap{" "}
                  <strong>+ Add</strong> on any exercise on the left to start.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border-card)] border-t border-[var(--border-card)]">
                  {todayLogs.map((item) => {
                    const overloadBadge = getProgressiveOverloadLabel(
                      item.exercise_id,
                      item.sets,
                      item.reps,
                      Number(item.weight_kg || 0),
                      historyPriorLogs
                    );
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-3 last:pb-0"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-medium capitalize">
                              {item.exercise_name}
                            </p>
                            {overloadBadge &&
                              (overloadBadge.includes("PR") ||
                                overloadBadge.startsWith("+")) && (
                                <span className="rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                  {overloadBadge}
                                </span>
                              )}
                          </div>
                          <p className="text-xs text-[var(--text-muted)]">
                            {item.sets} sets × {item.reps} reps
                            {Number(item.weight_kg) > 0
                              ? ` @ ${item.weight_kg} kg`
                              : " (Bodyweight)"}{" "}
                            · +{item.estimated_kcal} kcal
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleDeleteWorkout(item.id)}
                          aria-label={`Delete ${item.exercise_name}`}
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--coral)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Card 2: Built-in Rest Timer */}
            <RestTimerCard />

            {/* Card 3: 48-Hour Muscle Recovery Status */}
            <section className="dm-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-semibold">
                    48-Hour Muscle Recovery
                  </h2>
                  <InfoTooltip text="Shows which muscle groups need rest based on real hours since your last working sets (stretches excluded)." />
                </div>
                <span className="text-[10px] text-[var(--text-muted)]">
                  Based on real hours since last working sets (stretches excluded)
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                {RECOVERY_GROUPS.map((g) => {
                  const status = recoveryStatusMap.get(g.id) ?? {
                    state: "fresh",
                    hoursLeft: 0,
                  };
                  const cardTone =
                    status.state === "recovering"
                      ? "border-[var(--coral)]/40 bg-[var(--coral)]/10"
                      : status.state === "partial"
                        ? "border-amber-500/40 bg-amber-500/10"
                        : "border-[var(--border-card)] bg-[var(--bg-page)]";
                  const badgeTone =
                    status.state === "recovering"
                      ? "text-[var(--coral)]"
                      : status.state === "partial"
                        ? "text-amber-500"
                        : "text-[var(--accent)]";
                  const badgeText =
                    status.state === "recovering"
                      ? `RECOVERING · ${status.hoursLeft}h left`
                      : status.state === "partial"
                        ? `PARTIAL · ${status.hoursLeft}h left`
                        : "FRESH";

                  return (
                    <div
                      key={g.id}
                      className={`flex flex-col gap-0.5 rounded-xl border px-3 py-2 text-xs ${cardTone}`}
                    >
                      <span className="font-medium">{g.label}</span>
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider ${badgeTone}`}
                      >
                        {badgeText}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Card 4: Post-Workout Fuel Sync */}
            <section className="dm-card p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-semibold">
                    Post-Workout Fuel Sync
                  </h2>
                </div>
                <span className="text-xs font-semibold text-[var(--accent)]">
                  +{sessionStats.totalBurn} kcal burn
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Protein Left
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[var(--accent)]">
                    {nutritionSync.remainingProteinG}g
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Budget Left
                  </p>
                  <p
                    className={`mt-0.5 text-base font-bold ${
                      nutritionSync.remainingKcal < 0
                        ? "text-[var(--coral)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {nutritionSync.remainingKcal < 0
                      ? `${Math.abs(nutritionSync.remainingKcal)} over`
                      : `${nutritionSync.remainingKcal} kcal`}
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link
                  href="/diary"
                  className="dm-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs"
                >
                  <Utensils className="h-3.5 w-3.5" />
                  <span>Add Post-Workout Meal</span>
                </Link>
                <Link
                  href={`/coach?prompt=${encodeURIComponent(
                    `I trained ${
                      sessionStats.muscles.join(", ") || "strength"
                    } today (${sessionStats.totalSets} sets, +${
                      sessionStats.totalBurn
                    } kcal). What Indian post-workout meal fits my ${
                      nutritionSync.remainingKcal
                    } kcal and ${nutritionSync.remainingProteinG}g protein left?`
                  )}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Ask Coach</span>
                </Link>
              </div>
            </section>
          </div>
        </div>

        <DynamicQuoteFooter pageContext="workouts" />
      </div>

      {/* Start / End Form Preview Modal */}
      {previewExercise && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-6 sm:items-center sm:p-4"
          onClick={() => setPreviewExercise(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="exercise-preview-title"
            className="dm-card max-h-[90svh] w-full max-w-xl overflow-y-auto p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
                  Start &amp; End Form Demonstration
                </span>
                <h2
                  id="exercise-preview-title"
                  className="mt-0.5 text-lg font-semibold capitalize"
                >
                  {previewExercise.name}
                </h2>
                <p className="text-xs capitalize text-[var(--text-muted)]">
                  {previewExercise.muscle_group} · Target:{" "}
                  {previewExercise.target} · {previewExercise.equipment}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewExercise(null)}
                aria-label="Close exercise preview"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewExercise.images && previewExercise.images.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {previewExercise.images.slice(0, 2).map((imgUrl, idx) => (
                  <div
                    key={imgUrl}
                    className="overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imgUrl}
                      alt={`${previewExercise.name} ${
                        idx === 0 ? "Start" : "End"
                      } position`}
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <p className="border-t border-[var(--border-card)] px-3 py-1.5 text-center text-[11px] font-semibold text-[var(--text-muted)]">
                      {idx === 0 ? "1. Start Position" : "2. End Position"}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {previewExercise.instructions_en.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Step-by-Step Form
                </h3>
                <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  {previewExercise.instructions_en.map((stepText, idx) => (
                    <li key={idx}>
                      <strong className="text-[var(--text-primary)]">
                        {idx + 1}.
                      </strong>{" "}
                      {stepText}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveExercise(previewExercise);
                  setShowExtraWeightInput(false);
                  setWeightKgInput(
                    previewExercise.equipment === "body weight" ? "0" : "20"
                  );
                  setPreviewExercise(null);
                }}
                className="dm-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add This Exercise</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <WeeklyShareCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        defaultScope="today"
        stats={{
          firstName: "Athlete",
          dateRangeLabel: selectedDate,
          mealStreakDays: 1,
          waterStreakDays: 1,
          avgKcal: Math.max(0, nutritionSync.calorieGoal - nutritionSync.remainingKcal),
          calorieGoal: nutritionSync.calorieGoal,
          avgProtein: Math.max(
            0,
            nutritionSync.proteinTargetG - nutritionSync.remainingProteinG
          ),
          proteinGoal: nutritionSync.proteinTargetG,
          avgWaterLiters: "4.0",
          workoutsCompleted: todayLogs.length > 0 ? 1 : 0,
          totalVolumeKg: sessionStats.totalVolume,
          bodyweightReps: sessionStats.bodyweightReps,
          todayDateLabel: selectedDate,
          todayKcal: Math.max(
            0,
            nutritionSync.calorieGoal - nutritionSync.remainingKcal
          ),
          todayProtein: Math.max(
            0,
            nutritionSync.proteinTargetG - nutritionSync.remainingProteinG
          ),
          todaySteps: nutritionSync.todaySteps ?? 0,
          weeklyTotalSteps: nutritionSync.todaySteps ?? 0,
          weeklyAvgSteps: nutritionSync.todaySteps ?? 0,
          todayWaterLiters: "4.0",
          todayVolumeKg: sessionStats.totalVolume,
          todayBodyweightReps: sessionStats.bodyweightReps,
        }}
      />

      <BottomNav />
    </div>
  );
}
