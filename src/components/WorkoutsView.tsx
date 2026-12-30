"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Edit3,
  Flame,
  Info,
  MapPin,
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
import { OutdoorTrackView } from "@/components/OutdoorTrackView";
import { awardWeeklyXpAndPostMilestone } from "@/lib/communityClub";
import { getProteinBioavailability } from "@/lib/proteinQuality";

interface WorkoutsViewProps {
  userId: string;
  selectedDate: string;
  maxDate: string;
  trainingEnv: TrainingEnv;
  goal: Goal;
  age: number;
  weightKg?: number;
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

const DEFAULT_MOTIVATION = "Show up daily — build a lean, strong body";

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
      className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)]"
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
        <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
          <Dumbbell className="h-4 w-4 text-[var(--accent)]" />
        </div>
      )}
      <span className="sr-only">Preview form</span>
    </button>
  );
}

function playTimerChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [880, 1046.5];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
  } catch {
    // ignore audio block errors
  }
}

const TIMER_PRESETS = [
  { sec: 45, label: "45s" },
  { sec: 60, label: "60s" },
  { sec: 90, label: "90s" },
  { sec: 120, label: "2m" },
] as const;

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
          playTimerChime();
          if (typeof navigator !== "undefined" && navigator.vibrate) {
            navigator.vibrate(200);
          }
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

  function nudgeSeconds(delta: number) {
    setRemainingSec((prev) => {
      const next = Math.max(5, Math.min(600, prev + delta));
      if (!running && next > presetSec) {
        setPresetSec(next);
      }
      return next;
    });
  }

  const mins = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const secs = String(remainingSec % 60).padStart(2, "0");
  const progress =
    presetSec > 0 ? Math.max(0, Math.min(1, remainingSec / presetSec)) : 0;
  const ringR = 58;
  const ringCircumference = 2 * Math.PI * ringR;
  const dashOffset = ringCircumference * (1 - progress);

  return (
    <section className="dm-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Clock className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="text-sm font-semibold">Rest Timer</h2>
        </div>
        <div className="flex items-center gap-1">
          {TIMER_PRESETS.map((p) => (
            <button
              key={p.sec}
              type="button"
              onClick={() => selectPreset(p.sec)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                presetSec === p.sec
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Centered Circular SVG Progress Ring */}
      <div className="mt-4 flex flex-col items-center">
        <div className="relative flex h-36 w-36 items-center justify-center">
          <svg
            viewBox="0 0 140 140"
            className="h-full w-full -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="70"
              cy="70"
              r={ringR}
              fill="none"
              stroke="var(--border-card)"
              strokeWidth="8"
            />
            <circle
              cx="70"
              cy="70"
              r={ringR}
              fill="none"
              stroke={remainingSec === 0 ? "var(--coral)" : "var(--accent)"}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-300 ease-linear"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-[family-name:var(--font-athletic)] text-3xl font-extrabold tracking-tight tabular-nums">
              {mins}:{secs}
            </span>
            <span
              className={`mt-0.5 text-[10px] font-bold uppercase tracking-[0.2em] ${
                remainingSec === 0
                  ? "text-[var(--coral)]"
                  : running
                    ? "text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
              }`}
            >
              {remainingSec === 0 ? "DONE" : running ? "RESTING" : "READY"}
            </span>
          </div>
        </div>

        {/* Controls: -15s | Play/Pause | Reset | +15s */}
        <div className="mt-3 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => nudgeSeconds(-15)}
            className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1.5 text-[11px] font-semibold tabular-nums text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            -15s
          </button>

          <button
            type="button"
            onClick={() => {
              if (remainingSec === 0) setRemainingSec(presetSec);
              setRunning((r) => !r);
            }}
            className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs"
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => nudgeSeconds(15)}
            className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1.5 text-[11px] font-semibold tabular-nums text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            +15s
          </button>
        </div>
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
  weightKg = 70,
  initialTodayWorkouts = [],
  recent48hMuscles = [],
  recent48hLogs = [],
  historyPriorLogs = [],
  nutritionSync,
}: WorkoutsViewProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [liveNutritionSync, setLiveNutritionSync] = useState(nutritionSync);
  const [workoutMode, setWorkoutMode] = useState<"strength" | "outdoor">(
    "strength"
  );
  const [exercises, setExercises] = useState<ExerciseItem[]>([]);
  const [loadingExercises, setLoadingExercises] = useState(true);
  const [todayLogs, setTodayLogs] = useState<OfflineWorkoutLog[]>(() =>
    Array.isArray(initialTodayWorkouts) ? initialTodayWorkouts : []
  );
  const safeTodayLogs = useMemo(
    () => (Array.isArray(todayLogs) ? todayLogs : []),
    [todayLogs]
  );

  const [search, setSearch] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<string>("all");
  const [equipmentFilter, setEquipmentFilter] = useState<string>(() =>
    trainingEnv === "home" ? "body weight" : "all"
  );
  const [exerciseVisibleLimit, setExerciseVisibleLimit] = useState(6);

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
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [motivationNote, setMotivationNote] = useState<string>(DEFAULT_MOTIVATION);
  const [editingMotivation, setEditingMotivation] = useState(false);
  const [motivationDraft, setMotivationDraft] = useState<string>(DEFAULT_MOTIVATION);
  const { setTabCache } = useUserSession();

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      try {
        const savedNote = localStorage.getItem(
          `kaizen-workout-motivation-${userId}`
        );
        if (active && savedNote && savedNote.trim()) {
          setMotivationNote(savedNote);
          setMotivationDraft(savedNote);
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [userId]);

  function handleSaveMotivation(e: React.FormEvent) {
    e.preventDefault();
    const cleaned =
      motivationDraft.replace(/<[^>]*>/g, "").trim().slice(0, 140) ||
      DEFAULT_MOTIVATION;
    setMotivationNote(cleaned);
    setMotivationDraft(cleaned);
    setEditingMotivation(false);
    try {
      localStorage.setItem(`kaizen-workout-motivation-${userId}`, cleaned);
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    setTabCache("workouts", {
      userId,
      selectedDate,
      maxDate,
      trainingEnv,
      goal,
      age,
      initialTodayWorkouts: safeTodayLogs,
      recent48hMuscles,
      recent48hLogs,
      historyPriorLogs,
      nutritionSync,
    });
  }, [
    setTabCache,
    userId,
    selectedDate,
    maxDate,
    trainingEnv,
    goal,
    age,
    safeTodayLogs,
    recent48hMuscles,
    recent48hLogs,
    historyPriorLogs,
    nutritionSync,
  ]);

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

    async function syncLiveFuelFromLocal() {
      const db = getDb();
      if (!db || !userId) return;
      const localMeals = await db.meal_logs
        .where("[user_id+log_date]")
        .equals([userId, selectedDate])
        .filter((m) => m.deleted !== 1)
        .toArray();
      if (!active || localMeals.length === 0) return;
      const kcalSum = Math.round(
        localMeals.reduce((s, m) => s + Number(m.kcal || 0), 0)
      );
      const usableProt = Math.round(
        localMeals.reduce(
          (s, m) =>
            s +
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
      setLiveNutritionSync((prev) => ({
        ...prev,
        remainingKcal: Math.round(prev.calorieGoal) - kcalSum,
        remainingProteinG: Math.max(
          0,
          Math.round(prev.proteinTargetG) - usableProt
        ),
      }));
    }
    void syncLiveFuelFromLocal();

    function handleOnline() {
      void runSync();
    }
    function handleSyncUpdated() {
      void refreshPending();
    }
    window.addEventListener("online", handleOnline);
    window.addEventListener("kaizen-sync-updated", handleSyncUpdated);
    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("kaizen-sync-updated", handleSyncUpdated);
    };
  }, [userId, selectedDate, initialTodayWorkouts, runSync, refreshPending]);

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
      .slice(0, 25);
  }, [exercises, search, muscleFilter, equipmentFilter]);

  const isFilteringExercises =
    search.trim().length > 0 || muscleFilter !== "all";
  const displayedExercises = isFilteringExercises
    ? filteredExercises
    : filteredExercises.slice(0, exerciseVisibleLimit);
  const hasMoreExercises =
    !isFilteringExercises && filteredExercises.length > exerciseVisibleLimit;

  const sessionStats = useMemo(() => {
    const totalSets = safeTodayLogs.reduce(
      (s, l) => s + Number(l.sets || 0),
      0
    );
    const totalVolume = computeSessionVolumeKg(safeTodayLogs);
    const bodyweightReps = computeBodyweightReps(safeTodayLogs);
    const totalBurn = safeTodayLogs.reduce(
      (s, l) => s + Number(l.estimated_kcal || 0),
      0
    );
    const muscles = Array.from(
      new Set(safeTodayLogs.map((l) => l.muscle_group))
    );
    return { totalSets, totalVolume, bodyweightReps, totalBurn, muscles };
  }, [safeTodayLogs]);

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
      const savedTitle = activeExercise.name;
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId,
        dateStr: selectedDate,
        activityType: "workout",
        title: `Completed ${activeExercise.muscle_group} Workout`,
        subtitle: `+25 XP · ${savedTitle}`,
        xpEarned: 25,
      });
      setActiveExercise(null);
      setSavedToast(
        `Saved ${savedTitle} (${numSets} set${numSets === 1 ? "" : "s"} × ${numReps} reps)!`
      );
      setTimeout(() => {
        setSavedToast((cur) =>
          cur && cur.includes(savedTitle) ? null : cur
        );
      }, 3200);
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

  const weeklyWorkoutDays = useMemo(() => {
    const combined = [...(Array.isArray(recentLogs) ? recentLogs : []), ...safeTodayLogs];
    const uniqueDays = new Set(
      combined.filter((w) => w.deleted !== 1).map((w) => w.log_date)
    );
    return Math.min(7, uniqueDays.size);
  }, [recentLogs, safeTodayLogs]);

  function openExercisePopupByName(moveName: string) {
    const q = moveName.toLowerCase();
    const match = exercises.find((ex) => ex.name.toLowerCase().includes(q));
    if (match) {
      setActiveExercise(match);
      setShowExtraWeightInput(false);
      setWeightKgInput(match.equipment === "body weight" ? "0" : "20");
    } else {
      setMuscleFilter("all");
      setSearch(moveName);
    }
  }
  const isViewingToday = selectedDate === maxDate;

  return (
    <div className="relative min-h-screen pb-28 text-[var(--text-primary)]">
      <AmbientBackdrop
        darkImage="/images/bg-workouts-dark.jpg"
        lightImage="/images/bg-workouts-light.jpg"
      />

      <div className="relative z-10 mx-auto max-w-6xl px-3 pt-4 sm:px-6 sm:pt-6">
        {savedToast && (
          <div
            role="status"
            className="fixed left-1/2 top-4 z-[110] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--accent)] bg-[var(--bg-card)] px-4 py-2 text-xs font-bold text-[var(--accent)] shadow-2xl"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedToast}</span>
          </div>
        )}

        <PageHeroBanner
          eyebrow=""
          title="Workouts"
          subtitle=""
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
            Today&apos;s Focus: {recommendedSplit.sampleMoves.join(" · ")} ·{" "}
            {sessionStats.totalSets} set{sessionStats.totalSets === 1 ? "" : "s"} · +
            {sessionStats.totalBurn} kcal
          </p>
        </PageHeroBanner>

        {/* Strength & Splits | Outdoor Track Switch */}
        <div className="mt-5 flex justify-center sm:justify-start">
          <div
            role="tablist"
            aria-label="Workout mode"
            className="inline-grid grid-cols-2 gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 p-1 backdrop-blur-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workoutMode === "strength"}
              onClick={() => setWorkoutMode("strength")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold transition-colors ${
                workoutMode === "strength"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Dumbbell className="h-3.5 w-3.5" />
              <span>Strength &amp; Splits</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workoutMode === "outdoor"}
              onClick={() => setWorkoutMode("outdoor")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold transition-colors ${
                workoutMode === "outdoor"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>Outdoor Track</span>
            </button>
          </div>
        </div>

        {workoutMode === "outdoor" ? (
          <OutdoorTrackView
            supabase={supabase}
            userId={userId}
            selectedDate={selectedDate}
            weightKg={weightKg}
            onWorkoutLogged={(saved) =>
              setTodayLogs((prev) => [...prev, saved])
            }
          />
        ) : (
          <>
            {/* Recommended Split Card */}
        <section className="dm-card mt-5 p-5 transition-all duration-200 hover:-translate-y-0.5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Today&apos;s Focus
              </span>
              <h2 className="mt-1 text-lg font-semibold">
                {recommendedSplit.splitName}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Try now: {recommendedSplit.sampleMoves.join(", ")}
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
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left: Offline Exercise Browser */}
          <section className="dm-card flex flex-col p-5 sm:p-6 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Exercise Library</h2>
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setExerciseVisibleLimit(6);
                }}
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
                  onClick={() => {
                    setMuscleFilter(chip.id);
                    setExerciseVisibleLimit(6);
                  }}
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
                  onClick={() => {
                    setEquipmentFilter(chip.id);
                    setExerciseVisibleLimit(6);
                  }}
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
            <div className="relative mt-4">
              <div className="no-scrollbar max-h-[58vh] lg:max-h-[62vh] divide-y divide-[var(--border-card)] overflow-y-auto overscroll-y-contain rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/60 pb-5">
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
                <>
                  {displayedExercises.map((ex) => {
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
                      <div key={ex.id} className="px-3.5 py-3">
                        <div className="flex items-center gap-3">
                          <ExerciseThumbnail
                            exercise={ex}
                            onOpenPreview={() => setPreviewExercise(ex)}
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="truncate text-sm font-bold capitalize">
                                {ex.name}
                              </h3>
                              {overloadHint && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                  <Trophy className="h-2.5 w-2.5" />
                                  {overloadHint}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] capitalize text-[var(--text-muted)]">
                              {ex.muscle_group} · {ex.equipment}
                              {ex.level ? ` · ${ex.level}` : ""}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedInstructionsId(
                                  isExpanded ? null : ex.id
                                )
                              }
                              aria-label={`Form instructions for ${ex.name}`}
                              aria-expanded={isExpanded}
                              className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                                isExpanded
                                  ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                                  : "border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              <Info className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveExercise(ex);
                                setShowExtraWeightInput(false);
                                setWeightKgInput(
                                  ex.equipment === "body weight" ? "0" : "20"
                                );
                              }}
                              className="dm-btn-primary inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Add</span>
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <ol className="mt-2.5 space-y-1 border-t border-[var(--border-card)]/60 pt-2 text-xs leading-relaxed text-[var(--text-muted)]">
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
                  })}
                  {hasMoreExercises && (
                    <div className="p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExerciseVisibleLimit((prev) => prev + 10)
                        }
                        className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] py-2 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
                      >
                        Show more exercises
                      </button>
                    </div>
                  )}
                </>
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
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-6 rounded-b-2xl bg-gradient-to-t from-[var(--bg-page)]/90 to-transparent"
              />
            </div>
          </section>

          {/* Right: Sticky Stack (Logged, Rest Timer, Your Why & Momentum, Post-Workout Fuel Sync) */}
          <div className="space-y-4 lg:sticky lg:top-6 lg:col-span-5 lg:self-start">
            {/* Logged Workout Summary List */}
            <section className="dm-card p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  Today&apos;s Exercises ({safeTodayLogs.length})
                </h2>
                <span className="text-xs font-semibold text-[var(--accent)]">
                  +{sessionStats.totalBurn} kcal
                </span>
              </div>

              {safeTodayLogs.length === 0 ? (
                <p className="mt-3 text-xs text-[var(--text-muted)]">
                  No exercises added on {selectedDate} yet. Tap{" "}
                  <strong>+ Add</strong> on any exercise on the left to start.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--border-card)] border-t border-[var(--border-card)]">
                  {safeTodayLogs.map((item) => {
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
                            {item.sets} set{item.sets === 1 ? "" : "s"} ×{" "}
                            {item.reps} reps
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

            {/* Card 3: Your Why & Weekly Momentum */}
            <section className="dm-card p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-semibold">
                    Your Why &amp; Weekly Momentum
                  </h2>
                </div>
                <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent)] tabular-nums">
                  {weeklyWorkoutDays} / 4 days this week
                </span>
              </div>

              {editingMotivation ? (
                <form onSubmit={handleSaveMotivation} className="mt-3 space-y-2">
                  <input
                    type="text"
                    maxLength={140}
                    value={motivationDraft}
                    onChange={(e) => setMotivationDraft(e.target.value)}
                    placeholder="Why do you train? e.g. Build strength & stamina"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingMotivation(false)}
                      className="rounded-xl px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="dm-btn-primary rounded-xl px-3.5 py-1.5 text-xs"
                    >
                      Save Note
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-3 flex items-start justify-between gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/80 px-3.5 py-2.5">
                  <p className="text-xs italic leading-relaxed text-[var(--text-primary)]">
                    &ldquo;{motivationNote}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMotivationDraft(motivationNote);
                      setEditingMotivation(true);
                    }}
                    aria-label="Edit personal motivation"
                    className="shrink-0 rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="mt-3">
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  1-Tap Start Today&apos;s Exercises
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {recommendedSplit.sampleMoves.map((move) => (
                    <button
                      key={move}
                      type="button"
                      onClick={() => openExercisePopupByName(move)}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <Plus className="h-3 w-3 text-[var(--accent)]" />
                      <span>{move}</span>
                    </button>
                  ))}
                </div>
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
                    {liveNutritionSync.remainingProteinG}g
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Budget Left
                  </p>
                  <p
                    className={`mt-0.5 text-base font-bold ${
                      liveNutritionSync.remainingKcal < 0
                        ? "text-[var(--coral)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {liveNutritionSync.remainingKcal < 0
                      ? `${Math.abs(liveNutritionSync.remainingKcal)} over`
                      : `${liveNutritionSync.remainingKcal} kcal`}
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
                      liveNutritionSync.remainingKcal
                    } kcal and ${liveNutritionSync.remainingProteinG}g protein left?`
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
          </>
        )}

        <DynamicQuoteFooter pageContext="workouts" />
      </div>

      {/* Exercise Add Pop-up Modal / Bottom Sheet */}
      {activeExercise && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-4 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setActiveExercise(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="workout-popup-title"
            onSubmit={handleLogExercise}
            onClick={(e) => e.stopPropagation()}
            className="dm-card w-full max-w-md border border-[var(--accent)]/60 p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Add Exercise Sets
                </span>
                <h2
                  id="workout-popup-title"
                  className="mt-0.5 text-lg font-semibold capitalize"
                >
                  {activeExercise.name}
                </h2>
                <p className="text-xs capitalize text-[var(--text-muted)]">
                  {activeExercise.muscle_group} · {activeExercise.equipment}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveExercise(null)}
                aria-label="Close workout modal"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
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
                    activeExercise.equipment.toLowerCase() === "body weight" &&
                    !activeExercise.name.toLowerCase().startsWith("weighted");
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
                          + Extra weight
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

            <div className="mt-5 flex items-center justify-between text-xs text-[var(--text-muted)]">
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
                className="dm-btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{saving ? "Saving..." : "Save Set"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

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
