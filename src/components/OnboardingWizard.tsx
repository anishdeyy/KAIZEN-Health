"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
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
  computeStepBurn,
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

const STEP_TITLES = [
  "Diet Preference",
  "Body & Training",
  "Daily Steps",
  "Goal & Targets",
] as const;

const DIET_OPTIONS: Array<{
  value: DietType;
  label: string;
  subtitle: string;
  examples: string;
  icon: typeof Leaf;
}> = [
  {
    value: "veg",
    label: "Vegetarian",
    subtitle: "Pure veg Indian home & dairy meals",
    examples: "Dal, paneer, curd, soy chunks, roti, poha",
    icon: Leaf,
  },
  {
    value: "egg",
    label: "Eggetarian",
    subtitle: "Vegetarian meals plus whole eggs & whites",
    examples: "Anda bhurji, boiled eggs, omelette, paneer, dal",
    icon: Egg,
  },
  {
    value: "non_veg",
    label: "Non-Vegetarian",
    subtitle: "Includes chicken, fish, mutton & eggs",
    examples: "Tandoori chicken, fish curry, eggs, dal, rice",
    icon: Utensils,
  },
];

const STEP_PRESETS = [
  { label: "Home / Desk", steps: 2500, desc: "Mostly indoors" },
  { label: "Moderate", steps: 4000, desc: "Errands + short walk" },
  { label: "Active", steps: 6500, desc: "30-45 min daily walk" },
  { label: "High", steps: 9000, desc: "60+ min brisk walking" },
];

export function OnboardingWizard({
  userId,
  userEmail,
  initialProfile,
  defaultFullName,
}: OnboardingWizardProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [step, setStep] = useState(1);
  const [dietType, setDietType] = useState<DietType>(
    initialProfile?.diet_type ?? "veg"
  );
  const [fullName, setFullName] = useState<string>(
    initialProfile?.full_name || defaultFullName || ""
  );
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
  const [trainingEnv, setTrainingEnv] = useState<TrainingEnv>(
    initialProfile?.training_env ?? "home"
  );
  const [baselineSteps, setBaselineSteps] = useState<number>(
    initialProfile?.baseline_steps ?? 4000
  );
  const [goal, setGoal] = useState<Goal>(initialProfile?.goal ?? "recomp");
  const [goalTouched, setGoalTouched] = useState(Boolean(initialProfile?.goal));
  const [highBmiGainConfirmed, setHighBmiGainConfirmed] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parsedAge = Number(age);
  const parsedHeight = Number(heightCm);
  const parsedWeight = Number(weightKg);

  const isBodyValid =
    Number.isFinite(parsedAge) &&
    parsedAge >= 13 &&
    parsedAge <= 100 &&
    Number.isFinite(parsedHeight) &&
    parsedHeight >= 100 &&
    parsedHeight <= 240 &&
    Number.isFinite(parsedWeight) &&
    parsedWeight >= 30 &&
    parsedWeight <= 250;

  const isStepsValid =
    Number.isFinite(baselineSteps) &&
    baselineSteps >= 0 &&
    baselineSteps <= 40000;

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

  const goalOptions = useMemo(
    () => [
      {
        value: "deficit" as const,
        label: "Deficit",
        deltaLabel: "-400 kcal/day",
        description:
          "Steady fat loss while preserving lean mass with 1.8g/kg protein.",
      },
      {
        value: "recomp" as const,
        label: "Body Recomp (Skinny-Fat)",
        deltaLabel: safeAge < 20 ? "+125 kcal/day" : "-100 to -200 kcal/day",
        description:
          "Lose belly fat while building lean muscle with high protein (2.0g/kg) & strength training.",
      },
      {
        value: "maintain" as const,
        label: "Maintain",
        deltaLabel: "0 kcal/day",
        description:
          "Hold current weight while hitting balanced daily protein & steps.",
      },
      {
        value: "gain" as const,
        label: "Gain",
        deltaLabel: liveBmi >= 25 ? "+150 kcal cap" : "+300 kcal/day",
        description:
          "Lean muscle & weight gain with progressive strength training.",
      },
    ],
    [safeAge, liveBmi]
  );

  const previewTargets = useMemo(() => {
    return computeNutritionTargets({
      gender,
      age: safeAge,
      heightCm: safeHeight,
      weightKg: safeWeight,
      baselineSteps: isStepsValid ? baselineSteps : 4000,
      goal,
      dietType,
    });
  }, [
    gender,
    safeAge,
    safeHeight,
    safeWeight,
    baselineSteps,
    goal,
    dietType,
    isStepsValid,
  ]);

  const stepBurnPreview = computeStepBurn(safeWeight, baselineSteps);

  const needsHighBmiGainConfirmation = liveBmi >= 25 && goal === "gain";
  const showLowBmiDeficitWarning =
    goal === "deficit" && (liveBmi < 19.5 || (safeAge < 20 && liveBmi < 25));

  function handleNext() {
    setErrorMessage(null);
    if (step === 2 && !isBodyValid) {
      setErrorMessage(
        "Please enter valid Age (13-100), Height (100-240 cm), and Weight (30-250 kg)."
      );
      return;
    }
    if (step === 3) {
      if (!isStepsValid) {
        setErrorMessage(
          "Routine baseline steps must be between 0 and 40,000."
        );
        return;
      }
      if (!goalTouched) {
        setGoal(smartRec.recommendedGoal);
      }
    }
    setStep((prev) => Math.min(4, prev + 1));
  }

  function handleBack() {
    setErrorMessage(null);
    setStep((prev) => Math.max(1, prev - 1));
  }

  async function handleSaveProfile() {
    if (!isBodyValid || !isStepsValid) {
      setErrorMessage("Please review your body metrics and step baseline.");
      return;
    }

    if (needsHighBmiGainConfirmation && !highBmiGainConfirmed) {
      setErrorMessage(
        "Please confirm the health warning checkbox or choose Deficit / Body Recomp."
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
        adaptive_tdee: previewTargets.dailyCalorieGoal,
        protein_target_g: previewTargets.proteinTargetG,
        training_env: trainingEnv,
        updated_at: new Date().toISOString(),
      };

      let { error } = await supabase
        .from("profiles")
        .upsert(payload, { onConflict: "user_id" });

      // Graceful fallback if DB hasn't run migrations_step7_8.sql yet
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
    <div className="min-h-screen px-4 py-6 sm:px-6">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <KaizenLogo size="md" showWordmark={false} />
          <div>
            <p className="text-sm font-semibold tracking-tight">
              KAIZEN · Profile Setup
            </p>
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

      <main className="mx-auto mt-6 w-full max-w-xl">
        <div className="mb-5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-[var(--accent)]">
              Step {step} of 4
            </span>
            <span className="text-[var(--text-muted)]">
              {STEP_TITLES[step - 1]}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((index) => (
              <div
                key={index}
                className={`h-1.5 rounded-full transition-colors ${
                  index <= step
                    ? "bg-[var(--accent)]"
                    : "bg-[var(--border-card)]"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="dm-card p-6 sm:p-8">
          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-[var(--coral)] bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--coral)]"
            >
              {errorMessage}
            </div>
          )}

          {/* Step 1: Diet Type */}
          {step === 1 && (
            <div>
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                Choose your diet type
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                This filters Indian meal recommendations and protein sources to
                match what your kitchen actually cooks.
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
                          <span className="font-semibold">{option.label}</span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-fg)]">
                              <Check className="h-3 w-3" /> Selected
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                          {option.subtitle}
                        </p>
                        <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                          {option.examples}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 2: Gender, Age, Height, Weight & Training Environment */}
          {step === 2 && (
            <div>
              <div className="flex items-center gap-2 text-[var(--accent)]">
                <Scale className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Mifflin-St Jeor &amp; Training Inputs
                </span>
              </div>
              <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                Body metrics &amp; training setup
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Used to compute BMI, BMR, daily protein, and workout splits.
              </p>

              <div className="mt-6 space-y-5">
                <div>
                  <label
                    htmlFor="full-name"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Name (Optional)
                  </label>
                  <input
                    id="full-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Anish or Maa"
                    className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Gender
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

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="age"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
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
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="height-cm"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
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
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="weight-kg"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
                    >
                      Weight (kg)
                    </label>
                    <input
                      id="weight-kg"
                      type="number"
                      min={30}
                      max={250}
                      step="0.5"
                      inputMode="decimal"
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Where do you train? */}
                <div>
                  <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Where do you train?
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setTrainingEnv("home")}
                      className={`flex items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-semibold transition-colors ${
                        trainingEnv === "home"
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)]"
                      }`}
                    >
                      <HomeIcon className="h-4 w-4" />
                      <span>Home Bodyweight</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrainingEnv("gym")}
                      className={`flex items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-semibold transition-colors ${
                        trainingEnv === "gym"
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)]"
                      }`}
                    >
                      <Dumbbell className="h-4 w-4" />
                      <span>Gym</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 3: Routine Baseline Steps */}
          {step === 3 && (
            <div>
              <div className="flex items-center gap-2 text-[var(--accent)]">
                <Footprints className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Daily Movement Baseline
                </span>
              </div>
              <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                How many steps do you walk daily?
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Pick a routine baseline. You can always add extra walks later
                with the 1-tap timer or walk counter.
              </p>

              <div className="mt-6 grid grid-cols-2 gap-3">
                {STEP_PRESETS.map((preset) => {
                  const active = baselineSteps === preset.steps;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setBaselineSteps(preset.steps)}
                      className={`rounded-2xl border p-4 text-left transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                      }`}
                    >
                      <p className="text-sm font-semibold">{preset.label}</p>
                      <p className="mt-1 text-lg font-bold text-[var(--accent)]">
                        {preset.steps.toLocaleString("en-IN")}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        {preset.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                <div className="flex items-center justify-between gap-4">
                  <label
                    htmlFor="baseline-steps"
                    className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]"
                  >
                    Custom Baseline Steps
                  </label>
                  <input
                    id="baseline-steps"
                    type="number"
                    min={0}
                    max={40000}
                    step={250}
                    value={baselineSteps}
                    onChange={(e) =>
                      setBaselineSteps(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-28 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-right text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <input
                  type="range"
                  aria-label="Baseline daily steps slider"
                  min={1000}
                  max={15000}
                  step={500}
                  value={Math.min(15000, Math.max(1000, baselineSteps))}
                  onChange={(e) => setBaselineSteps(Number(e.target.value))}
                  className="mt-4 w-full accent-[var(--accent)]"
                />
                <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>1,000 steps</span>
                  <span>
                    Estimated burn:{" "}
                    <strong className="text-[var(--text-primary)]">
                      +{stepBurnPreview} kcal/day
                    </strong>
                  </span>
                  <span>15,000 steps</span>
                </div>
              </div>
            </div>
          )}

          {/* Step 4: BMI-Smart Goal & Deterministic Targets */}
          {step === 4 && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[var(--accent)]">
                  <Target className="h-4 w-4" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    BMI &amp; Age Smart Plan
                  </span>
                </div>
                <span className="rounded-full border border-[var(--accent)] bg-[var(--bg-page)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                  BMI {liveBmi} · {smartRec.bmiCategory}
                </span>
              </div>

              <h1 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                Choose your goal
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                <strong className="text-[var(--text-primary)]">
                  {smartRec.phaseTitle}:
                </strong>{" "}
                {smartRec.guidance}
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {goalOptions.map((option) => {
                  const selected = goal === option.value;
                  const isRecommended =
                    option.value === smartRec.recommendedGoal;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        setGoal(option.value);
                        setGoalTouched(true);
                        setHighBmiGainConfirmed(false);
                      }}
                      className={`rounded-2xl border p-4 text-left transition-colors ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--text-muted)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-sm font-semibold">
                          {option.label}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isRecommended && (
                            <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-fg)]">
                              Recommended
                            </span>
                          )}
                          {selected && !isRecommended && (
                            <Check className="h-4 w-4 text-[var(--accent)]" />
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-[var(--accent)]">
                        {option.deltaLabel}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Low BMI / Teen Deficit Warning */}
              {showLowBmiDeficitWarning && (
                <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-500/50 bg-[var(--bg-elevated)] p-3.5 text-xs text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    {liveBmi < 19.5
                      ? "Your BMI is under 19.5 — a calorie deficit isn't recommended; Lean Gain or Body Recomp is safer."
                      : "For teens with BMI under 25, an aggressive calorie deficit isn't recommended; Teen Recomp / Lean Gain supports healthy growth."}
                  </span>
                </div>
              )}

              {/* High BMI Gain Warning + Explicit Confirmation Checkbox */}
              {needsHighBmiGainConfirmation && (
                <div className="mt-4 space-y-2.5 rounded-2xl border border-amber-500/50 bg-[var(--bg-elevated)] p-4 text-xs">
                  <div className="flex items-start gap-2.5 text-amber-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      Your BMI is {liveBmi} (≥ 25.0). Going into a surplus can
                      increase visceral fat and insulin resistance. We recommend{" "}
                      <strong>Deficit (-400 kcal)</strong> or{" "}
                      <strong>Body Recomp</strong> first. If you proceed with
                      Gain, your surplus is capped at{" "}
                      <strong>+150 kcal/day</strong>.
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
                    <span>
                      I understand and still want a conservative +150 kcal lean
                      surplus
                    </span>
                  </label>
                </div>
              )}

              {/* Computed Targets Preview Card */}
              <div className="mt-5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-[var(--accent)]" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Deterministic Daily Targets
                    </span>
                  </div>
                  <span className="rounded-full border border-[var(--border-card)] px-2.5 py-0.5 text-xs text-[var(--text-muted)]">
                    BMR {previewTargets.bmr} kcal
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] p-3">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      TDEE
                    </p>
                    <p className="mt-1 text-lg font-bold">
                      {previewTargets.maintenanceTdee}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      kcal/day
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--accent)] bg-[var(--bg-card)] p-3">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--accent)]">
                      Daily Goal
                    </p>
                    <p className="mt-1 text-lg font-bold">
                      {previewTargets.dailyCalorieGoal}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      kcal/day
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] p-3">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      Protein
                    </p>
                    <p className="mt-1 text-lg font-bold text-[var(--accent)]">
                      {previewTargets.proteinTargetG}g
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      daily target
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-xs text-[var(--text-muted)]">
                  Macro split guide: {previewTargets.proteinTargetG}g protein ·{" "}
                  {previewTargets.carbsTargetG}g carbs ·{" "}
                  {previewTargets.fatTargetG}g fat ·{" "}
                  {trainingEnv === "gym" ? "Gym" : "Home Bodyweight"}
                </p>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-8 flex items-center justify-between gap-3 border-t border-[var(--border-card)] pt-5">
            <button
              type="button"
              onClick={handleBack}
              disabled={step === 1 || saving}
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            {step < 4 ? (
              <button
                type="button"
                onClick={handleNext}
                className="dm-btn-primary inline-flex items-center gap-2 rounded-2xl px-6 py-3 text-sm"
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={
                  saving ||
                  (needsHighBmiGainConfirmation && !highBmiGainConfirmed)
                }
                className="dm-btn-primary inline-flex items-center gap-2 rounded-2xl px-6 py-3 text-sm"
              >
                <Check className="h-4 w-4" />
                <span>{saving ? "Saving..." : "Save & Start Tracking"}</span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
