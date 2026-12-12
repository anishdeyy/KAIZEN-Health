"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  Droplets,
  Dumbbell,
  Egg,
  Flame,
  Footprints,
  Home as HomeIcon,
  Leaf,
  LogOut,
  Scale,
  Target,
  Utensils,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  computeBmi,
  computeNutritionTargets,
  computeWaterTargetMl,
  getSmartGoalRecommendation,
  type DietType,
  type Gender,
  type Goal,
  type TrainingEnv,
  type UserProfileRecord,
} from "@/lib/nutrition";
import { clearPrivateLocalCache } from "@/lib/db";
import { ThemeToggle } from "@/components/ThemeToggle";
import { KaizenLogo } from "@/components/KaizenLogo";

interface OnboardingWizardProps {
  userId: string;
  userEmail: string;
  initialProfile: UserProfileRecord | null;
  defaultFullName?: string;
}

type WeeklyPace = "0.25" | "0.5";

const STEP_LABELS = [
  "Your Goal",
  "Diet & Habits",
  "About You",
  "Activity & Pace",
  "Your Plan",
] as const;

const GOAL_CARDS: Array<{
  value: Goal;
  title: string;
  subtitle: string;
  badge?: string;
}> = [
  {
    value: "deficit",
    title: "Lose Weight",
    subtitle: "Steady fat loss while protecting strength",
  },
  {
    value: "maintain",
    title: "Maintain Weight",
    subtitle: "Stay energized and hit daily protein",
  },
  {
    value: "gain",
    title: "Gain Muscle",
    subtitle: "Build lean size with structured training",
  },
  {
    value: "recomp",
    title: "Body Recomp",
    subtitle: "Trim belly fat and build muscle together",
    badge: "Popular",
  },
];

const DIET_OPTIONS: Array<{
  value: DietType;
  label: string;
  subtitle: string;
  examples: string;
  icon: typeof Leaf;
}> = [
  {
    value: "veg",
    label: "Veg",
    subtitle: "Pure vegetarian Indian home & dairy meals",
    examples: "Dal, paneer, dahi, soya chunks, roti, poha",
    icon: Leaf,
  },
  {
    value: "egg",
    label: "Eggetarian",
    subtitle: "Vegetarian meals plus whole eggs & egg whites",
    examples: "Anda bhurji, boiled eggs, omelette, paneer, dal",
    icon: Egg,
  },
  {
    value: "non_veg",
    label: "Non-Veg",
    subtitle: "Includes chicken, fish, mutton & eggs",
    examples: "Chicken breast, fish curry, eggs, dal, rice",
    icon: Utensils,
  },
];

const HABIT_CHIPS = [
  "Hit daily protein",
  "Drink 4L water",
  "Home/Gym workouts",
  "Track Indian home meals",
] as const;

const ACTIVITY_LEVELS = [
  {
    label: "Mostly Sitting",
    steps: 2500,
    desc: "Desk job or mostly indoors",
  },
  {
    label: "Lightly Active",
    steps: 4500,
    desc: "Daily errands + short walk",
  },
  {
    label: "Active",
    steps: 7000,
    desc: "On your feet + 30–45 min walk",
  },
  {
    label: "Very Active",
    steps: 9500,
    desc: "Physical routine or 60+ min brisk walk",
  },
] as const;

export function OnboardingWizard({
  userId,
  userEmail,
  initialProfile,
  defaultFullName,
}: OnboardingWizardProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [step, setStep] = useState(1);

  // Step 1: Name & Goal
  const [fullName, setFullName] = useState<string>(
    initialProfile?.full_name || defaultFullName || ""
  );
  const [goal, setGoal] = useState<Goal>(initialProfile?.goal ?? "recomp");

  // Step 2: Diet & Optional Habits
  const [dietType, setDietType] = useState<DietType>(
    initialProfile?.diet_type ?? "veg"
  );
  const [selectedHabits, setSelectedHabits] = useState<string[]>([
    "Hit daily protein",
    "Drink 4L water",
  ]);

  // Step 3: Body Metrics
  const [gender, setGender] = useState<Gender>(
    initialProfile?.gender ?? "male"
  );
  const [age, setAge] = useState<string>(
    initialProfile?.age ? String(initialProfile.age) : "24"
  );
  const [heightCm, setHeightCm] = useState<string>(
    initialProfile?.height_cm ? String(initialProfile.height_cm) : "172"
  );
  const [weightKg, setWeightKg] = useState<string>(
    initialProfile?.weight_kg ? String(initialProfile.weight_kg) : "68"
  );
  const [goalWeightKg, setGoalWeightKg] = useState<string>(() => {
    const startW = initialProfile?.weight_kg ?? 68;
    const initGoal = initialProfile?.goal ?? "recomp";
    if (initGoal === "deficit") return String(Math.max(40, startW - 4));
    if (initGoal === "gain") return String(Math.min(200, startW + 4));
    return String(startW);
  });
  const [goalWeightTouched, setGoalWeightTouched] = useState(false);
  const [highBmiGainConfirmed, setHighBmiGainConfirmed] = useState(false);

  // Step 4: Activity, Training Environment & Weekly Pace
  const [baselineSteps, setBaselineSteps] = useState<number>(
    initialProfile?.baseline_steps ?? 4500
  );
  const [trainingEnv, setTrainingEnv] = useState<TrainingEnv>(
    initialProfile?.training_env ?? "home"
  );
  const [weeklyPace, setWeeklyPace] = useState<WeeklyPace>("0.25");

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parsedAge = Number(age);
  const parsedHeight = Number(heightCm);
  const parsedWeight = Number(weightKg);
  const parsedGoalWeight = Number(goalWeightKg);

  const isBodyValid =
    Number.isFinite(parsedAge) &&
    parsedAge >= 13 &&
    parsedAge <= 100 &&
    Number.isFinite(parsedHeight) &&
    parsedHeight >= 100 &&
    parsedHeight <= 240 &&
    Number.isFinite(parsedWeight) &&
    parsedWeight >= 30 &&
    parsedWeight <= 250 &&
    (!goalWeightKg.trim() ||
      (Number.isFinite(parsedGoalWeight) &&
        parsedGoalWeight >= 30 &&
        parsedGoalWeight <= 250));

  const safeAge = isBodyValid ? parsedAge : 24;
  const safeHeight = isBodyValid ? parsedHeight : 172;
  const safeWeight = isBodyValid ? parsedWeight : 68;

  const liveBmi = useMemo(
    () => computeBmi(safeWeight, safeHeight),
    [safeWeight, safeHeight]
  );

  const smartRec = useMemo(
    () => getSmartGoalRecommendation(liveBmi, safeAge),
    [liveBmi, safeAge]
  );

  const baseTargets = useMemo(
    () =>
      computeNutritionTargets({
        gender,
        age: safeAge,
        heightCm: safeHeight,
        weightKg: safeWeight,
        baselineSteps,
        goal,
        dietType,
      }),
    [gender, safeAge, safeHeight, safeWeight, baselineSteps, goal, dietType]
  );

  // Apply gentle weekly pace modifier when user chooses Lose Weight or Gain Muscle
  const finalCalorieGoal = useMemo(() => {
    if (goal === "deficit") {
      const paceDelta = weeklyPace === "0.5" ? 500 : 300;
      return Math.max(1200, baseTargets.maintenanceTdee - paceDelta);
    }
    if (goal === "gain") {
      if (liveBmi >= 25) {
        return Math.max(1200, baseTargets.maintenanceTdee + 150);
      }
      const paceDelta = weeklyPace === "0.5" ? 400 : 250;
      return Math.max(1200, baseTargets.maintenanceTdee + paceDelta);
    }
    return baseTargets.dailyCalorieGoal;
  }, [goal, weeklyPace, baseTargets, liveBmi]);

  const hydrationTargetMl = useMemo(
    () => computeWaterTargetMl(safeWeight, baselineSteps, false),
    [safeWeight, baselineSteps]
  );

  const needsHighBmiGainConfirmation = liveBmi >= 25 && goal === "gain";
  const showLowBmiDeficitWarning =
    goal === "deficit" && (liveBmi < 19.5 || (safeAge < 20 && liveBmi < 25));

  const firstName = fullName.trim().split(/\s+/)[0];

  function handleGoalSelect(nextGoal: Goal) {
    setGoal(nextGoal);
    setHighBmiGainConfirmed(false);
    if (!goalWeightTouched && Number.isFinite(parsedWeight) && parsedWeight >= 30) {
      if (nextGoal === "deficit") {
        setGoalWeightKg(String(Math.max(40, Math.round(parsedWeight - 4))));
      } else if (nextGoal === "gain") {
        setGoalWeightKg(String(Math.min(200, Math.round(parsedWeight + 4))));
      } else {
        setGoalWeightKg(String(Math.round(parsedWeight)));
      }
    }
  }

  function handleWeightChange(val: string) {
    setWeightKg(val);
    const num = Number(val);
    if (!goalWeightTouched && Number.isFinite(num) && num >= 30 && num <= 250) {
      if (goal === "deficit") {
        setGoalWeightKg(String(Math.max(40, Math.round(num - 4))));
      } else if (goal === "gain") {
        setGoalWeightKg(String(Math.min(200, Math.round(num + 4))));
      } else {
        setGoalWeightKg(String(Math.round(num)));
      }
    }
  }

  function toggleHabit(habit: string) {
    setSelectedHabits((prev) =>
      prev.includes(habit) ? prev.filter((h) => h !== habit) : [...prev, habit]
    );
  }

  function handleNext() {
    setErrorMessage(null);
    if (step === 3 && !isBodyValid) {
      setErrorMessage(
        "Please enter valid Age (13–100), Height (100–240 cm), Current Weight (30–250 kg), and Goal Weight (30–250 kg)."
      );
      return;
    }
    setStep((prev) => Math.min(5, prev + 1));
  }

  function handleBack() {
    setErrorMessage(null);
    setStep((prev) => Math.max(1, prev - 1));
  }

  async function handleSaveProfile() {
    if (!isBodyValid) {
      setErrorMessage("Please review your body measurements first.");
      setStep(3);
      return;
    }

    if (needsHighBmiGainConfirmation && !highBmiGainConfirmed) {
      setErrorMessage(
        "Please confirm the South Asian BMI safety checkbox or switch to Lose Weight / Body Recomp."
      );
      return;
    }

    setSaving(true);
    setErrorMessage(null);

    try {
      const payload = {
        user_id: userId,
        full_name: fullName.trim() || null,
        gender,
        age: Math.round(parsedAge),
        height_cm: Number(parsedHeight.toFixed(1)),
        weight_kg: Number(parsedWeight.toFixed(1)),
        diet_type: dietType,
        goal,
        baseline_steps: Math.round(baselineSteps),
        adaptive_tdee: finalCalorieGoal,
        protein_target_g: baseTargets.proteinTargetG,
        training_env: trainingEnv,
        updated_at: new Date().toISOString(),
      };

      let { error } = await supabase
        .from("profiles")
        .upsert(payload, { onConflict: "user_id" });

      if (
        error &&
        (error.message.toLowerCase().includes("training_env") ||
          error.message.toLowerCase().includes("profiles_goal_check"))
      ) {
        const legacyPayload = {
          user_id: userId,
          full_name: payload.full_name,
          gender: payload.gender,
          age: payload.age,
          height_cm: payload.height_cm,
          weight_kg: payload.weight_kg,
          diet_type: payload.diet_type,
          goal: goal === "recomp" ? "maintain" : goal,
          baseline_steps: payload.baseline_steps,
          adaptive_tdee: payload.adaptive_tdee,
          protein_target_g: payload.protein_target_g,
          updated_at: payload.updated_at,
        };
        ({ error } = await supabase
          .from("profiles")
          .upsert(legacyPayload, { onConflict: "user_id" }));
      }

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      try {
        localStorage.setItem(
          `kaizen_onboarding_prefs:${userId}`,
          JSON.stringify({
            habits: selectedHabits,
            goalWeightKg: Number.isFinite(parsedGoalWeight)
              ? parsedGoalWeight
              : safeWeight,
            weeklyPace,
          })
        );
      } catch {
        // ignore storage write errors
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage("Failed to save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await clearPrivateLocalCache();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] px-4 pb-28 pt-5 text-[var(--text-primary)] sm:px-6">
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <KaizenLogo size="md" showWordmark={false} />
          <div>
            <p className="text-sm font-semibold tracking-tight">KAIZEN</p>
            <p className="max-w-[180px] truncate text-xs text-[var(--text-muted)]">
              {userEmail}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto mt-5 w-full max-w-xl">
        {/* Segmented 5-Step Progress Bar */}
        <div className="mb-5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-[var(--accent)]">
              Step {step} of 5
            </span>
            <span className="font-medium text-[var(--text-muted)]">
              {STEP_LABELS[step - 1]}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full transition-colors duration-200 ${
                  idx <= step
                    ? "bg-[var(--accent)]"
                    : "bg-[var(--border-card)]"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Main Step Card */}
        <div className="dm-card p-5 sm:p-8">
          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-[var(--coral)] bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--coral)]"
            >
              {errorMessage}
            </div>
          )}

          {/* STEP 1: Name & Goal */}
          {step === 1 && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Hey! Let&apos;s start with your goal.
              </h1>
              <p className="mt-1.5 text-sm font-medium text-[var(--accent)]">
                Small daily habits beat perfection.
              </p>

              <div className="mt-6">
                <label
                  htmlFor="onboarding-name"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                >
                  What should we call you?
                </label>
                <input
                  id="onboarding-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your first name (e.g. Anish)"
                  className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3.5 text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="mt-6">
                <span className="mb-2.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Pick your main focus
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {GOAL_CARDS.map((card) => {
                    const selected = goal === card.value;
                    return (
                      <button
                        key={card.value}
                        type="button"
                        onClick={() => handleGoalSelect(card.value)}
                        className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--bg-elevated)] shadow-sm"
                            : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-base font-bold">
                            {card.title}
                          </span>
                          {selected ? (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
                              <Check className="h-3.5 w-3.5" strokeWidth={3} />
                            </span>
                          ) : card.badge ? (
                            <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                              {card.badge}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                          {card.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Diet & Habits */}
          {step === 2 && (
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                What does your kitchen cook?
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                We tailor every meal pick and protein suggestion to match your
                plate.
              </p>

              <div className="mt-6 space-y-3">
                {DIET_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const selected = dietType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDietType(option.value)}
                      className={`flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition-colors ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                      }`}
                    >
                      <div
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          selected
                            ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                            : "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-base font-bold">
                            {option.label}
                          </span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-fg)]">
                              <Check className="h-3 w-3" /> Selected
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                          {option.subtitle}
                        </p>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]/90">
                          {option.examples}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Habits you want to focus on (optional)
                </p>
                <div className="flex flex-wrap gap-2">
                  {HABIT_CHIPS.map((habit) => {
                    const active = selectedHabits.includes(habit);
                    return (
                      <button
                        key={habit}
                        type="button"
                        onClick={() => toggleHabit(habit)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                            : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        <span>{habit}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: About You & Body + South Asian BMI Safety */}
          {step === 3 && (
            <div>
              <div className="flex items-center gap-2 text-[var(--accent)]">
                <Scale className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  About You
                </span>
              </div>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                Your body measurements
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Used to calculate your daily calorie budget and South Asian BMI
                safety check.
              </p>

              <div className="mt-6 space-y-5">
                <div>
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Sex
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        { value: "male", label: "Male" },
                        { value: "female", label: "Female" },
                      ] as const
                    ).map((g) => {
                      const active = gender === g.value;
                      return (
                        <button
                          key={g.value}
                          type="button"
                          onClick={() => setGender(g.value)}
                          className={`rounded-2xl border py-3 text-sm font-semibold transition-colors ${
                            active
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                              : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:border-[var(--text-muted)]"
                          }`}
                        >
                          {g.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="age"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                    >
                      Age (yrs)
                    </label>
                    <input
                      id="age"
                      type="number"
                      min={13}
                      max={100}
                      inputMode="numeric"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="height-cm"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                    >
                      Height (cm)
                    </label>
                    <input
                      id="height-cm"
                      type="number"
                      min={100}
                      max={240}
                      step="0.5"
                      inputMode="decimal"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="weight-kg"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                    >
                      Current Weight (kg)
                    </label>
                    <input
                      id="weight-kg"
                      type="number"
                      min={30}
                      max={250}
                      step="0.1"
                      inputMode="decimal"
                      value={weightKg}
                      onChange={(e) => handleWeightChange(e.target.value)}
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="goal-weight-kg"
                      className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                    >
                      Goal Weight (kg)
                    </label>
                    <input
                      id="goal-weight-kg"
                      type="number"
                      min={30}
                      max={250}
                      step="0.1"
                      inputMode="decimal"
                      value={goalWeightKg}
                      onChange={(e) => {
                        setGoalWeightTouched(true);
                        setGoalWeightKg(e.target.value);
                      }}
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Live South Asian BMI Safety Check Card */}
                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      South Asian BMI Check
                    </span>
                    <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--bg-card)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent)]">
                      BMI {liveBmi} · {smartRec.bmiCategory}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    <strong className="text-[var(--text-primary)]">
                      {smartRec.phaseTitle}:
                    </strong>{" "}
                    {smartRec.guidance}
                  </p>
                </div>

                {showLowBmiDeficitWarning && (
                  <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-500/50 bg-[var(--bg-elevated)] p-4 text-xs">
                    <div className="flex items-start gap-2.5 text-amber-300">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <span>
                        {liveBmi < 19.5
                          ? "Your BMI is under 19.5 — a calorie deficit isn't recommended; Lean Muscle Gain or Body Recomp is safer."
                          : "For teens with BMI under 25, an aggressive calorie deficit isn't recommended; Body Recomp supports healthy growth."}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleGoalSelect("recomp")}
                        className="rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
                      >
                        Switch to Body Recomp
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGoalSelect("gain")}
                        className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold"
                      >
                        Switch to Gain Muscle
                      </button>
                    </div>
                  </div>
                )}

                {needsHighBmiGainConfirmation && (
                  <div className="space-y-2.5 rounded-2xl border border-amber-500/50 bg-[var(--bg-elevated)] p-4 text-xs">
                    <div className="flex items-start gap-2.5 text-amber-300">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <span>
                        Your BMI is {liveBmi} (≥ 25.0). We recommend{" "}
                        <strong>Lose Weight</strong> or{" "}
                        <strong>Body Recomp</strong> first. If you still prefer
                        Gain Muscle, your surplus is safely capped at{" "}
                        <strong>+150 kcal/day</strong>.
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleGoalSelect("deficit")}
                        className="rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
                      >
                        Switch to Lose Weight
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGoalSelect("recomp")}
                        className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold"
                      >
                        Switch to Body Recomp
                      </button>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 pt-1 font-medium text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={highBmiGainConfirmed}
                        onChange={(e) =>
                          setHighBmiGainConfirmed(e.target.checked)
                        }
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>
                        I understand and want the conservative +150 kcal lean
                        surplus
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Activity Level, Training Env & Weekly Pace */}
          {step === 4 && (
            <div>
              <div className="flex items-center gap-2 text-[var(--accent)]">
                <Footprints className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Activity &amp; Pace
                </span>
              </div>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                How active is your day?
              </h1>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Base daily movement <em>not including workouts</em>.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {ACTIVITY_LEVELS.map((preset) => {
                  const selected = baselineSteps === preset.steps;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setBaselineSteps(preset.steps)}
                      className={`rounded-2xl border p-3.5 text-left transition-colors ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">
                          {preset.label}
                        </span>
                        {selected && (
                          <Check className="h-4 w-4 text-[var(--accent)]" />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-[var(--accent)]">
                        ~{preset.steps.toLocaleString("en-IN")} steps/day
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        {preset.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Training Environment */}
              <div className="mt-6">
                <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Where will you train?
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setTrainingEnv("home")}
                    className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                      trainingEnv === "home"
                        ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                        : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                    }`}
                  >
                    <HomeIcon className="h-5 w-5 shrink-0 text-[var(--accent)]" />
                    <div>
                      <p className="text-sm font-bold">Home</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Bodyweight / minimal gear
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrainingEnv("gym")}
                    className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                      trainingEnv === "gym"
                        ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                        : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                    }`}
                  >
                    <Dumbbell className="h-5 w-5 shrink-0 text-[var(--accent)]" />
                    <div>
                      <p className="text-sm font-bold">Gym</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Barbells, dumbbells &amp; cables
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Weekly Pace */}
              <div className="mt-6">
                <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Weekly Pace
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setWeeklyPace("0.25")}
                    className={`rounded-2xl border p-3.5 text-left transition-colors ${
                      weeklyPace === "0.25"
                        ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                        : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-sm font-bold">0.25 kg/wk</span>
                      <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-fg)]">
                        Recommended
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Easy to stick with &amp; keeps energy high
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeeklyPace("0.5")}
                    className={`rounded-2xl border p-3.5 text-left transition-colors ${
                      weeklyPace === "0.5"
                        ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                        : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                    }`}
                  >
                    <span className="text-sm font-bold">0.5 kg/wk</span>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Faster progress with tighter portions
                    </p>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Custom Plan Reveal */}
          {step === 5 && (
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                <Award className="h-3.5 w-3.5" />
                <span>Custom Plan Ready</span>
              </div>

              <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                {firstName
                  ? `You're all set, ${firstName}!`
                  : "You're all set!"}
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Here is your personalized daily target built from your body,
                diet, and daily routine.
              </p>

              {/* 3 Big Hero Numbers */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border-2 border-[var(--accent)] bg-[var(--bg-page)] p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                    <Flame className="h-4 w-4" />
                    <span>Daily Calorie Goal</span>
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tabular-nums">
                    {finalCalorieGoal.toLocaleString("en-IN")}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">kcal / day</p>
                </div>

                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <Target className="h-4 w-4 text-[var(--accent)]" />
                    <span>Daily Protein</span>
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tabular-nums text-[var(--accent)]">
                    {baseTargets.proteinTargetG}g
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    grams / day
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                    <Droplets className="h-4 w-4" />
                    <span>Hydration Target</span>
                  </div>
                  <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#22D3EE]">
                    {(hydrationTargetMl / 1000).toFixed(1)}L
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    daily water goal
                  </p>
                </div>
              </div>

              {/* Clean Plan Breakdown Chips */}
              <div className="mt-5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Your Summary
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 font-medium">
                    Goal:{" "}
                    {GOAL_CARDS.find((g) => g.value === goal)?.title ?? goal}
                  </span>
                  <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 font-medium">
                    Diet:{" "}
                    {DIET_OPTIONS.find((d) => d.value === dietType)?.label ??
                      dietType}
                  </span>
                  <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 font-medium">
                    Training: {trainingEnv === "gym" ? "Gym" : "Home"}
                  </span>
                  <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 font-medium">
                    Pace: {weeklyPace} kg/wk
                  </span>
                  <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 font-medium">
                    Macros: {baseTargets.proteinTargetG}g Protein ·{" "}
                    {baseTargets.carbsTargetG}g Carbs · {baseTargets.fatTargetG}
                    g Fat
                  </span>
                </div>
                {selectedHabits.length > 0 && (
                  <p className="mt-2.5 text-xs text-[var(--text-muted)]">
                    Focus habits: {selectedHabits.join(" · ")}
                  </p>
                )}
              </div>

              {needsHighBmiGainConfirmation && !highBmiGainConfirmed && (
                <div className="mt-4 space-y-2 rounded-2xl border border-amber-500/50 bg-[var(--bg-elevated)] p-4 text-xs">
                  <div className="flex items-start gap-2 text-amber-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      Your BMI is {liveBmi} (≥ 25.0). Please confirm below to
                      proceed with the conservative +150 kcal lean surplus, or go
                      back to pick Lose Weight / Body Recomp.
                    </span>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={highBmiGainConfirmed}
                      onChange={(e) =>
                        setHighBmiGainConfirmed(e.target.checked)
                      }
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <span>I understand and want the +150 kcal lean surplus</span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Fixed Bottom Navigation Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-card)] bg-[var(--bg-page)]/95 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex w-full max-w-xl items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            disabled={step === 1 || saving}
            aria-label="Previous step"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={handleNext}
              className="dm-btn-primary flex h-12 flex-1 items-center justify-center gap-2 rounded-full px-6 text-sm font-bold"
            >
              <span>Next</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={
                saving || (needsHighBmiGainConfirmation && !highBmiGainConfirmed)
              }
              className="dm-btn-primary flex h-12 flex-1 items-center justify-center gap-2 rounded-full px-6 text-sm font-bold disabled:opacity-50"
            >
              <span>{saving ? "Saving your plan..." : "Start Tracking →"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
