"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  Copy,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { computeNutritionTargets, type DietType } from "@/lib/nutrition";
import { safeUUID } from "@/lib/uuid";
import {
  getDb,
  type FoodItem,
  type OfflineMealLog,
  type OfflineSavedCombo,
} from "@/lib/db";
import {
  cacheRemoteMealsForDate,
  deleteMealOfflineFirst,
  deleteSavedComboOfflineFirst,
  flushOfflineQueue,
  loadSavedCombos,
  saveComboOfflineFirst,
  saveCustomFoodOfflineFirst,
  saveMealOfflineFirst,
  syncFoodsToIndexedDb,
  updateMealOfflineFirst,
} from "@/lib/sync";
import { scaleLoggedMeal } from "@/lib/mealScaling";
import {
  contributeFoodToCommunityDb,
  verifyFoodViaApi,
} from "@/lib/communityFoods";
import {
  computePortionMacros,
  formatFoodDisplayName,
  getDefaultUnitId,
  getServingUnitOptions,
  isBeverageFood,
} from "@/lib/servingUnits";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import { awardWeeklyXpAndPostMilestone } from "@/lib/communityClub";
import { ProteinInfoTip } from "@/components/ProteinInfoTip";
import { compressFoodImage } from "@/lib/imageCompress";
import { QuantityStepper } from "@/components/QuantityStepper";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OfflineStatusPill } from "@/components/OfflineStatusPill";
import { BottomNav } from "@/components/BottomNav";
import { useUserSession } from "@/components/UserSessionProvider";
import { FoodSearchModal, type MealSlot } from "@/components/FoodSearchModal";
import { VoiceMealControl } from "@/components/VoiceMealControl";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { PageHeroBanner } from "@/components/PageHeroBanner";
import { DynamicQuoteFooter } from "@/components/DynamicQuoteFooter";
import {
  FoodSearchResultsPanel,
  formatSourceBadge,
} from "@/components/FoodSearchResultsPanel";

interface DiaryViewProps {
  userId: string;
  todayDate: string;
  yesterdayDate: string;
  userDietType: DietType;
  initialTodayMeals: OfflineMealLog[];
  initialYesterdayMeals: OfflineMealLog[];
}

const SLOTS: Array<{ id: MealSlot; label: string }> = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "snack", label: "Snack" },
  { id: "dinner", label: "Dinner" },
];

export function DiaryView({
  userId,
  todayDate,
  yesterdayDate,
  userDietType,
  initialTodayMeals = [],
  initialYesterdayMeals = [],
}: DiaryViewProps) {
  const supabase = useMemo(() => createClient(), []);
  const { profile, setTabCache } = useUserSession();

  const [todayMeals, setTodayMeals] = useState<OfflineMealLog[]>(() =>
    Array.isArray(initialTodayMeals) ? initialTodayMeals : []
  );
  const [yesterdayMeals, setYesterdayMeals] = useState<OfflineMealLog[]>(() =>
    Array.isArray(initialYesterdayMeals) ? initialYesterdayMeals : []
  );
  const safeTodayMeals = useMemo(
    () => (Array.isArray(todayMeals) ? todayMeals : []),
    [todayMeals]
  );
  const safeYesterdayMeals = useMemo(
    () => (Array.isArray(yesterdayMeals) ? yesterdayMeals : []),
    [yesterdayMeals]
  );

  // Selected food portion state
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [unitId, setUnitId] = useState<string>("katori");
  const [quantityText, setQuantityText] = useState<string>("1");
  const [customGrams, setCustomGrams] = useState<string>("150");
  const [saving, setSaving] = useState(false);
  const [copyingYesterday, setCopyingYesterday] = useState(false);

  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [scanningMenu, setScanningMenu] = useState(false);
  const [menuRefreshTick, setMenuRefreshTick] = useState(0);
  const menuFileInputRef = useRef<HTMLInputElement | null>(null);

  // Saved Combos ("My Thalis")
  const [savedCombos, setSavedCombos] = useState<OfflineSavedCombo[]>([]);
  const [savingComboSlot, setSavingComboSlot] = useState<MealSlot | null>(null);
  const [comboNameInput, setComboNameInput] = useState("");
  const [loggingComboId, setLoggingComboId] = useState<string | null>(null);

  // Simplified 4-tab Diary search mode
  const [diaryTab, setDiaryTab] = useState<
    "all" | "my_foods" | "combos" | "supplements" | "custom"
  >("all");
  const [customName, setCustomName] = useState("");
  const [customPortion, setCustomPortion] = useState("1 serving");
  const [customKcal, setCustomKcal] = useState("");
  const [customProtein, setCustomProtein] = useState("");
  const [customCarbs, setCustomCarbs] = useState("");
  const [customFat, setCustomFat] = useState("");
  const [savingCustom, setSavingCustom] = useState(false);

  const refreshPendingCount = useCallback(async () => {
    const db = getDb();
    if (!db) return;
    const count = await db.meal_logs
      .where("synced")
      .equals(0)
      .filter((m) => m.user_id === userId)
      .count();
    setPendingCount(count);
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

    async function hydrate() {
      const [mergedToday, mergedYesterday, combos] = await Promise.all([
        cacheRemoteMealsForDate(userId, todayDate, initialTodayMeals),
        cacheRemoteMealsForDate(userId, yesterdayDate, initialYesterdayMeals),
        loadSavedCombos(supabase, userId),
      ]);
      if (!active) return;
      setTodayMeals(mergedToday);
      setYesterdayMeals(mergedYesterday);
      setSavedCombos(combos);
      await runSync();
    }

    void hydrate();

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
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("kaizen-sync-updated", handleSyncUpdated);
    };
  }, [
    userId,
    todayDate,
    yesterdayDate,
    initialTodayMeals,
    initialYesterdayMeals,
    runSync,
    refreshPendingCount,
    supabase,
  ]);

  useEffect(() => {
    setTabCache("diary", {
      userId,
      todayDate,
      yesterdayDate,
      userDietType,
      initialTodayMeals: safeTodayMeals,
      initialYesterdayMeals: safeYesterdayMeals,
    });
  }, [
    setTabCache,
    userId,
    todayDate,
    yesterdayDate,
    userDietType,
    safeTodayMeals,
    safeYesterdayMeals,
  ]);

  const unitOptions = useMemo(
    () => (selectedFood ? getServingUnitOptions(selectedFood) : []),
    [selectedFood]
  );

  const activeUnitOption = useMemo(
    () => unitOptions.find((u) => u.id === unitId) ?? unitOptions[0] ?? null,
    [unitOptions, unitId]
  );

  const computedPortion = useMemo(() => {
    if (!selectedFood || !activeUnitOption) return null;
    return computePortionMacros(
      selectedFood,
      activeUnitOption,
      Number(quantityText),
      Number(customGrams)
    );
  }, [selectedFood, activeUnitOption, quantityText, customGrams]);

  async function handleQuickLogToSlot(slot: MealSlot) {
    if (!selectedFood || !computedPortion) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      const saved = await saveMealOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: todayDate,
        meal_slot: slot,
        food_name: formatFoodDisplayName(selectedFood.name),
        quantity_label: computedPortion.quantityLabel,
        kcal: computedPortion.kcal,
        protein_g: computedPortion.protein_g,
        carbs_g: computedPortion.carbs_g,
        fat_g: computedPortion.fat_g,
        trust_badge: "verified_db",
        created_at: new Date().toISOString(),
      });
      setTodayMeals((prev) => [...prev, saved]);
      setSelectedFood(null);
      setStatusMessage(`Added ${saved.food_name} (${saved.quantity_label}) to ${slot}.`);
      await refreshPendingCount();
    } finally {
      setSaving(false);
    }
  }

  const remainingYesterdayMeals = useMemo(() => {
    const existingKeys = new Set(
      safeTodayMeals.map(
        (m) =>
          `${m.meal_slot}::${m.food_name.trim().toLowerCase()}::${Math.round(
            Number(m.kcal || 0)
          )}`
      )
    );
    return safeYesterdayMeals.filter((ym) => {
      const key = `${ym.meal_slot}::${ym.food_name
        .trim()
        .toLowerCase()}::${Math.round(Number(ym.kcal || 0))}`;
      return !existingKeys.has(key);
    });
  }, [safeTodayMeals, safeYesterdayMeals]);

  const allYesterdayCopied =
    safeYesterdayMeals.length > 0 && remainingYesterdayMeals.length === 0;

  async function handleCopyYesterday() {
    if (copyingYesterday) return;
    if (safeYesterdayMeals.length === 0) {
      setStatusMessage("No meals added yesterday to copy.");
      return;
    }

    const seenKeys = new Set(
      safeTodayMeals.map(
        (m) =>
          `${m.meal_slot}::${m.food_name.trim().toLowerCase()}::${Math.round(
            Number(m.kcal || 0)
          )}`
      )
    );
    const toCopy = safeYesterdayMeals.filter((ym) => {
      const key = `${ym.meal_slot}::${ym.food_name
        .trim()
        .toLowerCase()}::${Math.round(Number(ym.kcal || 0))}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    if (toCopy.length === 0) {
      setStatusMessage("Yesterday's meals are already added today.");
      return;
    }

    setCopyingYesterday(true);
    setStatusMessage(null);
    try {
      const copied: OfflineMealLog[] = [];
      for (const ym of toCopy) {
        const saved = await saveMealOfflineFirst(supabase, {
          id: safeUUID(),
          user_id: userId,
          log_date: todayDate,
          meal_slot: ym.meal_slot,
          food_name: ym.food_name,
          quantity_label: ym.quantity_label,
          kcal: Number(ym.kcal),
          protein_g: Number(ym.protein_g),
          carbs_g: Number(ym.carbs_g),
          fat_g: Number(ym.fat_g),
          trust_badge: ym.trust_badge ?? "verified_db",
          created_at: new Date().toISOString(),
        });
        copied.push(saved);
      }
      setTodayMeals((prev) => [...prev, ...copied]);
      setStatusMessage(`Copied ${copied.length} meal(s) from yesterday.`);
      await refreshPendingCount();
    } finally {
      setCopyingYesterday(false);
    }
  }

  async function handleDeleteMeal(id: string) {
    await deleteMealOfflineFirst(supabase, userId, id);
    setTodayMeals((prev) => prev.filter((m) => m.id !== id));
    await refreshPendingCount();
  }

  async function handleScaleMeal(meal: OfflineMealLog, delta: -1 | 1) {
    const res = scaleLoggedMeal(meal, delta);
    if (res.action === "delete") {
      await handleDeleteMeal(meal.id);
      return;
    }
    setTodayMeals((prev) =>
      prev.map((m) => (m.id === meal.id ? res.updatedMeal : m))
    );
    await updateMealOfflineFirst(supabase, res.updatedMeal);
    await refreshPendingCount();
  }

  async function handleSaveSlotAsCombo(slotId: MealSlot, items: OfflineMealLog[]) {
    const cleanName = comboNameInput.trim();
    if (!cleanName || items.length === 0) return;
    const totalKcal = Math.round(
      items.reduce((s, m) => s + Number(m.kcal || 0), 0)
    );
    const totalProtein = Number(
      items.reduce((s, m) => s + Number(m.protein_g || 0), 0).toFixed(1)
    );
    const saved = await saveComboOfflineFirst(supabase, {
      id: safeUUID(),
      user_id: userId,
      name: cleanName,
      default_slot: slotId,
      items: items.map((m) => ({
        food_name: m.food_name,
        quantity_label: m.quantity_label,
        kcal: Number(m.kcal),
        protein_g: Number(m.protein_g),
        carbs_g: Number(m.carbs_g),
        fat_g: Number(m.fat_g),
      })),
      total_kcal: totalKcal,
      total_protein_g: totalProtein,
      created_at: new Date().toISOString(),
    });
    setSavedCombos((prev) => [saved, ...prev]);
    setSavingComboSlot(null);
    setComboNameInput("");
    setStatusMessage(`Saved combo "${cleanName}" (${totalKcal} kcal · ${totalProtein}g Protein).`);
  }

  async function handleLogCombo(combo: OfflineSavedCombo) {
    if (combo.items.length === 0) return;
    setLoggingComboId(combo.id);
    try {
      const logged: OfflineMealLog[] = [];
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
        logged.push(saved);
      }
      setTodayMeals((prev) => [...prev, ...logged]);
      setStatusMessage(
        `Added combo "${combo.name}" (${logged.length} items) to ${combo.default_slot}.`
      );
      await refreshPendingCount();
    } finally {
      setLoggingComboId(null);
    }
  }

  async function handleDeleteCombo(comboId: string) {
    await deleteSavedComboOfflineFirst(supabase, userId, comboId);
    setSavedCombos((prev) => prev.filter((c) => c.id !== comboId));
  }

  async function handleSaveCustomEntry(slot: MealSlot | null) {
    const cleanName = customName.replace(/<[^>]*>/g, "").trim().slice(0, 100);
    const kcalVal = Number(customKcal) || 0;
    if (!cleanName || kcalVal < 0) return;

    const cleanPortion =
      customPortion.replace(/<[^>]*>/g, "").trim().slice(0, 50) || "1 serving";
    const proteinVal = Math.max(0, Number(customProtein) || 0);
    const carbsVal = Math.max(0, Number(customCarbs) || 0);
    const fatVal = Math.max(0, Number(customFat) || 0);

    setSavingCustom(true);
    try {
      const verified = await verifyFoodViaApi({
        name: cleanName,
        serving_label: cleanPortion,
        serving_g: 100,
        kcal: Math.round(kcalVal),
        protein_g: proteinVal,
        carbs_g: carbsVal,
        fat_g: fatVal,
      });

      await saveCustomFoodOfflineFirst(supabase, {
        userId,
        name: verified.name,
        servingLabel: verified.serving_label,
        servingGrams: verified.serving_g,
        kcal: verified.kcal,
        proteinG: verified.protein_g,
        carbsG: verified.carbs_g,
        fatG: verified.fat_g,
        dietType: userDietType,
        source: "My Food",
      });
      void contributeFoodToCommunityDb({
        name: verified.name,
        serving_label: verified.serving_label,
        serving_grams: verified.serving_g,
        kcal: verified.kcal,
        protein_g: verified.protein_g,
        carbs_g: verified.carbs_g,
        fat_g: verified.fat_g,
        diet_type: userDietType,
      });
      setMenuRefreshTick((t) => t + 1);

      if (slot) {
        const saved = await saveMealOfflineFirst(supabase, {
          id: safeUUID(),
          user_id: userId,
          log_date: todayDate,
          meal_slot: slot,
          food_name: verified.name,
          quantity_label: verified.serving_label,
          kcal: verified.kcal,
          protein_g: verified.protein_g,
          carbs_g: verified.carbs_g,
          fat_g: verified.fat_g,
          trust_badge: verified.ai_corrected ? "ai_estimate" : "verified_db",
          created_at: new Date().toISOString(),
        });
        setTodayMeals((prev) => [...prev, saved]);
        setStatusMessage(
          `Saved "${verified.name}" to My Foods & added (${saved.kcal} kcal) to ${slot}.`
        );
        await refreshPendingCount();
      } else {
        setDiaryTab("my_foods");
        setStatusMessage(`Saved "${verified.name}" to My Foods & search!`);
      }

      setCustomName("");
      setCustomKcal("");
      setCustomProtein("");
      setCustomCarbs("");
      setCustomFat("");
    } finally {
      setSavingCustom(false);
    }
  }

  const totals = useMemo(() => {
    return safeTodayMeals.reduce(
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
  }, [safeTodayMeals]);

  useEffect(() => {
    if (safeTodayMeals.length === 0) return;
    void awardWeeklyXpAndPostMilestone({
      supabase,
      userId,
      dateStr: todayDate,
      displayName: profile?.full_name,
      activityType: "first_meal",
      title: "Started Today's Fuel",
      subtitle: "+10 XP · First meal added",
      xpEarned: 10,
    });
    const proteinGoal =
      profile?.protein_target_g ??
      (profile
        ? computeNutritionTargets({
            gender: profile.gender,
            age: profile.age,
            heightCm: Number(profile.height_cm),
            weightKg: Number(profile.weight_kg),
            baselineSteps: profile.baseline_steps,
            goal: profile.goal,
            dietType: profile.diet_type,
          }).proteinTargetG
        : 120);
    if (totals.usableProtein >= proteinGoal * 0.85) {
      void awardWeeklyXpAndPostMilestone({
        supabase,
        userId,
        dateStr: todayDate,
        displayName: profile?.full_name,
        activityType: "protein_goal",
        title: "Hit Daily Protein Goal",
        subtitle: `+20 XP · ${Math.round(totals.usableProtein)}g Protein reached`,
        xpEarned: 20,
      });
    }
  }, [
    safeTodayMeals.length,
    totals.usableProtein,
    profile,
    supabase,
    userId,
    todayDate,
  ]);

  const smartReminderText = useMemo(() => {
    const baseKcal =
      profile?.adaptive_tdee ??
      (profile
        ? computeNutritionTargets({
            gender: profile.gender,
            age: profile.age,
            heightCm: Number(profile.height_cm),
            weightKg: Number(profile.weight_kg),
            baselineSteps: profile.baseline_steps,
            goal: profile.goal,
            dietType: profile.diet_type,
          }).dailyCalorieGoal
        : 2000);
    const proteinGoal =
      profile?.protein_target_g ??
      (profile
        ? computeNutritionTargets({
            gender: profile.gender,
            age: profile.age,
            heightCm: Number(profile.height_cm),
            weightKg: Number(profile.weight_kg),
            baselineSteps: profile.baseline_steps,
            goal: profile.goal,
            dietType: profile.diet_type,
          }).proteinTargetG
        : 120);

    const remKcal = Math.round(baseKcal - totals.kcal);
    const remProtein = Math.max(0, Math.round(proteinGoal - totals.usableProtein));
    const dietIdea =
      userDietType === "non_veg"
        ? "grilled chicken or 3 boiled eggs"
        : userDietType === "egg"
          ? "paneer bhurji or 2 boiled eggs"
          : "paneer bhurji or soya chunks";

    if (remKcal < 0) {
      return `${Math.abs(remKcal)} kcal over budget — keep dinner light with cucumber raita or dal soup`;
    }
    if (remProtein > 20) {
      return `${remProtein}g protein · ${remKcal} kcal left — try ${dietIdea} next`;
    }
    return `Protein on track · ${remKcal} kcal left for balanced meals today`;
  }, [profile, totals.kcal, totals.usableProtein, userDietType]);

  return (
    <div className="relative min-h-screen overflow-x-clip pb-28 text-[var(--text-primary)]">
      <AmbientBackdrop
        darkImage="/images/feature-scan.jpg"
        lightImage="/images/feature-scan-light.png"
      />

      <div className="relative z-10 mx-auto max-w-6xl px-3 pt-4 sm:px-6 sm:pt-7">
        <PageHeroBanner
          eyebrow=""
          title="Food Diary"
          subtitle=""
          darkImage="/images/feature-scan.jpg"
          lightImage="/images/feature-scan-light.png"
          objectPosition="right center"
          topLeftSlot={
            <>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)]/90 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Today</span>
              </Link>
              <OfflineStatusPill pendingCount={pendingCount} syncing={syncing} />
            </>
          }
          topRightSlot={<ThemeToggle />}
          rightSlot={
            safeYesterdayMeals.length > 0 ? (
              <button
                type="button"
                disabled={copyingYesterday || allYesterdayCopied}
                onClick={() => void handleCopyYesterday()}
                title={
                  allYesterdayCopied
                    ? "All yesterday's meals are already added today"
                    : `Copy ${remainingYesterdayMeals.length} meal items from yesterday`
                }
                className="inline-flex items-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)]/90 px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>
                  {copyingYesterday
                    ? "Copying..."
                    : allYesterdayCopied
                      ? "Copied ✓"
                      : "Copy Yesterday's Meals"}
                </span>
                {!copyingYesterday && !allYesterdayCopied && (
                  <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">
                    {remainingYesterdayMeals.length} items
                  </span>
                )}
              </button>
            ) : undefined
          }
        >
          <div className="mt-2 flex w-full max-w-full items-start gap-2 rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-card)]/90 px-3 py-1.5 text-xs font-medium leading-snug text-[var(--text-primary)] whitespace-normal">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
            <span className="min-w-0 flex-1 break-words">{smartReminderText}</span>
          </div>
          {statusMessage && (
            <p
              role="status"
              className="mt-2.5 rounded-xl border border-[var(--accent)] bg-[var(--bg-page)]/95 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              {statusMessage}
            </p>
          )}
        </PageHeroBanner>

        {/* 2-Column Desktop Bento Grid */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Hybrid Food Search + Quick Portion Log */}
          <section className="dm-card flex flex-col p-5 transition-all duration-200 sm:p-6 lg:col-span-6">
            {selectedFood && computedPortion && activeUnitOption ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedFood(null)}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    ← Back to search
                  </button>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      <CheckCircle2 className="h-3 w-3" />
                      {formatSourceBadge(selectedFood)}
                    </span>
                    {selectedFood.region && (
                      <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                        {selectedFood.region}
                      </span>
                    )}
                  </div>
                </div>

                {(() => {
                  const detailBv = getProteinBioavailability(
                    selectedFood.name,
                    selectedFood.cuisine,
                    computedPortion.protein_g,
                    computedPortion.carbs_g,
                    computedPortion.fat_g,
                    computedPortion.kcal
                  );
                  return (
                    <div>
                      <h2 className="text-lg font-semibold">
                        {formatFoodDisplayName(selectedFood.name)}
                      </h2>
                      <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                        {computedPortion.quantityLabel}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                        <span>
                          <strong className="text-[var(--accent)]">
                            {computedPortion.kcal} kcal
                          </strong>{" "}
                          ·{" "}
                          <strong className="text-[var(--text-primary)]">
                            {Math.round(detailBv.usableProteinG)}g Protein
                          </strong>{" "}
                          · {Math.round(computedPortion.carbs_g)}g Carbs ·{" "}
                          {Math.round(computedPortion.fat_g)}g Fat
                        </span>
                        <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2 py-0.5 text-[10px] font-semibold">
                          {detailBv.friendlyLabel}
                        </span>
                        <ProteinInfoTip
                          rawProteinG={computedPortion.protein_g}
                          usableProteinG={detailBv.usableProteinG}
                          friendlyLabel={detailBv.friendlyLabel}
                        />
                      </p>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap gap-1.5">
                  {unitOptions.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setUnitId(u.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                        activeUnitOption.id === u.id
                          ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                      }`}
                    >
                      {u.label}
                    </button>
                  ))}
                </div>

                {activeUnitOption.grams === null ? (
                  <input
                    type="number"
                    min={1}
                    max={2000}
                    value={customGrams}
                    onChange={(e) => setCustomGrams(e.target.value)}
                    aria-label={
                      isBeverageFood(selectedFood)
                        ? "Custom ml"
                        : "Custom grams"
                    }
                    placeholder={
                      isBeverageFood(selectedFood)
                        ? "Enter ml (e.g. 200)"
                        : "Enter grams"
                    }
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none"
                  />
                ) : (
                  <QuantityStepper
                    quantityText={quantityText}
                    onChange={setQuantityText}
                  />
                )}

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    1-Tap Add To
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {SLOTS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        disabled={saving}
                        onClick={() => void handleQuickLogToSlot(s.id)}
                        className="dm-btn-primary inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{s.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Quick Search &amp; Add
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDiaryTab("custom")}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    + Custom Entry
                  </button>
                </div>

                <FoodSearchResultsPanel
                  supabase={supabase}
                  userId={userId}
                  myFoodsOnly={diaryTab === "my_foods"}
                  active={
                    diaryTab === "all" ||
                    diaryTab === "my_foods" ||
                    diaryTab === "supplements"
                  }
                  refreshTrigger={menuRefreshTick}
                  defaultDietFilter={userDietType}
                  controlledCuisineFilter={
                    diaryTab === "supplements" ? "supplement" : "all"
                  }
                  hideCuisineChips={true}
                  hideDietChips={true}
                  onSelectFood={(item) => {
                    setSelectedFood(item);
                    setUnitId(getDefaultUnitId(item));
                    setQuantityText("1");
                    setCustomGrams(
                      String(Math.round(item.serving_grams || 150))
                    );
                  }}
                  listMaxHeightClass="no-scrollbar max-h-[58vh] lg:max-h-[62vh] overflow-y-auto overscroll-y-contain"
                  belowSearchSlot={
                    <div className="grid grid-cols-2 gap-2.5">
                      <VoiceMealControl
                        supabase={supabase}
                        userId={userId}
                        logDate={todayDate}
                        defaultSlot="lunch"
                        triggerLabel="Voice Log"
                        onMealsAdded={(added) => {
                          setTodayMeals((prev) => [...prev, ...added]);
                          setStatusMessage(
                            `Added ${added.length} meal(s) via voice.`
                          );
                          void refreshPendingCount();
                        }}
                      />
                      <div>
                        <input
                          ref={menuFileInputRef}
                          type="file"
                          accept="image/*,.heic,.heif"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            setScanningMenu(true);
                            setStatusMessage("Optimizing photo...");
                            try {
                              const compressed = await compressFoodImage(file);
                              setStatusMessage("Identifying dishes on your menu...");
                              const fd = new FormData();
                              fd.append("image", compressed.file);
                              const res = await fetch("/api/scan-menu", {
                                method: "POST",
                                body: fd,
                              });
                              const data = (await res.json()) as {
                                dishes?: FoodItem[];
                                addedCount?: number;
                                error?: string;
                              };
                              if (!res.ok || !Array.isArray(data.dishes)) {
                                setStatusMessage(
                                  data.error || "Could not read menu photo."
                                );
                                return;
                              }
                              const db = getDb();
                              if (db && data.dishes.length > 0) {
                                const nowIso = new Date().toISOString();
                                await db.custom_foods.bulkPut(
                                  data.dishes.map((d) => ({
                                    id: safeUUID(),
                                    user_id: userId,
                                    name: d.name,
                                    local_names: d.local_names,
                                    aliases: d.aliases ?? d.local_names,
                                    serving_label: d.serving_label,
                                    serving_grams: d.serving_grams,
                                    kcal_100g: d.kcal_100g,
                                    protein_100g: d.protein_100g,
                                    carbs_100g: d.carbs_100g,
                                    fat_100g: d.fat_100g,
                                    fiber_100g: d.fiber_100g ?? 0,
                                    diet_type: d.diet_type,
                                    cuisine: d.cuisine || "regional",
                                    source: "Scanned Menu",
                                    is_favorite: true,
                                    created_at: nowIso,
                                    synced: 1 as const,
                                    deleted: 0 as const,
                                  }))
                                );
                              }
                              setDiaryTab("all");
                              setMenuRefreshTick((t) => t + 1);
                              setStatusMessage(
                                `Added ${data.dishes.length} dishes from menu!`
                              );
                            } catch {
                              setStatusMessage(
                                "Menu scan failed. Please try again."
                              );
                            } finally {
                              setScanningMenu(false);
                            }
                          }}
                        />
                        <button
                          type="button"
                          disabled={scanningMenu}
                          onClick={() => menuFileInputRef.current?.click()}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] disabled:opacity-60"
                        >
                          <Camera className="h-4 w-4 text-[var(--accent)]" />
                          <span>{scanningMenu ? "Scanning..." : "Scan Menu"}</span>
                        </button>
                      </div>
                    </div>
                  }
                  aboveListSlot={
                    <div
                      role="tablist"
                      aria-label="Food catalog tabs"
                      className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-[var(--border-card)] pb-2"
                    >
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "my_foods", label: "My Foods" },
                          {
                            id: "combos",
                            label:
                              savedCombos.length > 0
                                ? `Combos (${savedCombos.length})`
                                : "Combos",
                          },
                          { id: "supplements", label: "Supplements" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={diaryTab === tab.id}
                          onClick={() => setDiaryTab(tab.id)}
                          className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            diaryTab === tab.id
                              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                              : "border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  }
                  overrideBodySlot={
                    diaryTab === "combos" ? (
                      <div className="no-scrollbar max-h-[58vh] lg:max-h-[62vh] space-y-2.5 overflow-y-auto overscroll-y-contain pr-0.5">
                        {savedCombos.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] p-6 text-center">
                            <p className="text-sm font-semibold">
                              No saved combos yet
                            </p>
                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                              Add items to any meal below, then tap &ldquo;Save
                              as Combo&rdquo; to reuse that meal in 1 tap.
                            </p>
                          </div>
                        ) : (
                          savedCombos.map((combo) => (
                            <div
                              key={combo.id}
                              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-3"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">
                                  {combo.name}
                                </p>
                                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                                  {combo.total_kcal} kcal ·{" "}
                                  {combo.total_protein_g}g Protein ·{" "}
                                  {combo.items.length} items
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={loggingComboId === combo.id}
                                  onClick={() => void handleLogCombo(combo)}
                                  className="dm-btn-primary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>
                                    {loggingComboId === combo.id
                                      ? "Adding..."
                                      : `Add (${combo.default_slot})`}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteCombo(combo.id)
                                  }
                                  aria-label={`Delete combo ${combo.name}`}
                                  className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--coral)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    ) : diaryTab === "custom" ? (
                      <div className="space-y-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            type="text"
                            value={customName}
                            onChange={(e) => setCustomName(e.target.value)}
                            placeholder="Food name (e.g., Homemade Poha)"
                            className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={customPortion}
                            onChange={(e) => setCustomPortion(e.target.value)}
                            placeholder="Portion (e.g., 1 bowl)"
                            className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          <input
                            type="number"
                            min={0}
                            value={customKcal}
                            onChange={(e) => setCustomKcal(e.target.value)}
                            placeholder="Calories"
                            className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={customProtein}
                            onChange={(e) => setCustomProtein(e.target.value)}
                            placeholder="Protein (g)"
                            className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={customCarbs}
                            onChange={(e) => setCustomCarbs(e.target.value)}
                            placeholder="Carbs (g)"
                            className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={customFat}
                            onChange={(e) => setCustomFat(e.target.value)}
                            placeholder="Fat (g)"
                            className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                        </div>
                        {(customName.trim().length > 0 ||
                          Number(customProtein) > 0) &&
                          (() => {
                            const rawP = Math.max(
                              0,
                              Number(customProtein) || 0
                            );
                            const customBv = getProteinBioavailability(
                              customName || "Custom Food",
                              "custom",
                              rawP,
                              Number(customCarbs) || 0,
                              Number(customFat) || 0,
                              Number(customKcal) || 0
                            );
                            return (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-[11px]">
                                <span className="text-[var(--text-muted)]">
                                  Counted:{" "}
                                  <strong className="text-[var(--accent)]">
                                    {Math.round(customBv.usableProteinG)}g Protein
                                  </strong>
                                </span>
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                                  <span>{customBv.friendlyLabel}</span>
                                  <ProteinInfoTip
                                    rawProteinG={rawP}
                                    usableProteinG={customBv.usableProteinG}
                                    friendlyLabel={customBv.friendlyLabel}
                                  />
                                </span>
                              </div>
                            );
                          })()}
                        <div>
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Add Custom Food To
                          </p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {SLOTS.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                disabled={savingCustom || !customName.trim()}
                                onClick={() => void handleSaveCustomEntry(s.id)}
                                className="dm-btn-primary inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>{s.label}</span>
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            disabled={savingCustom || !customName.trim()}
                            onClick={() => void handleSaveCustomEntry(null)}
                            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                          >
                            <span>Save to My Foods only</span>
                          </button>
                        </div>
                      </div>
                    ) : undefined
                  }
                />
              </div>
            )}
          </section>

          {/* Right Column: Today's 4 Meal Slots */}
          <section
            aria-label="Meals added today"
            className="space-y-3 lg:col-span-6"
          >
            {SLOTS.map((slotObj) => {
              const items = safeTodayMeals.filter(
                (m) => m.meal_slot === slotObj.id
              );
              const slotKcal = Math.round(
                items.reduce((sum, m) => sum + Number(m.kcal || 0), 0)
              );
              const slotUsableProtein = Math.round(
                items.reduce(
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
              return (
                <div
                  key={slotObj.id}
                  className="dm-card p-5 transition-all duration-200 hover:-translate-y-0.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold">{slotObj.label}</h2>
                    <div className="flex items-center gap-2">
                      {items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSavingComboSlot(
                              savingComboSlot === slotObj.id ? null : slotObj.id
                            );
                            setComboNameInput(`${slotObj.label} Combo`);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          <BookmarkPlus className="h-3 w-3" />
                          <span>Save as Combo</span>
                        </button>
                      )}
                      <span className="text-xs font-semibold text-[var(--accent)]">
                        {items.length > 0
                          ? `${slotKcal} kcal · ${slotUsableProtein}g Protein`
                          : "0 kcal"}
                      </span>
                    </div>
                  </div>

                  {savingComboSlot === slotObj.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveSlotAsCombo(slotObj.id, items);
                      }}
                      className="mt-2.5 flex items-center gap-2 rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-page)] p-2"
                    >
                      <input
                        type="text"
                        value={comboNameInput}
                        onChange={(e) => setComboNameInput(e.target.value)}
                        placeholder="Combo name (e.g. Hostel Breakfast)"
                        className="min-w-0 flex-1 bg-transparent px-2 text-xs text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="dm-btn-primary rounded-xl px-3 py-1.5 text-xs"
                      >
                        Save
                      </button>
                    </form>
                  )}

                  {items.length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                      Nothing added yet.
                    </p>
                  ) : (
                    <ul className="no-scrollbar mt-3 max-h-[165px] divide-y divide-[var(--border-card)] overflow-y-auto border-t border-[var(--border-card)]">
                      {items.map((item) => {
                        const rawP = Number(item.protein_g || 0);
                        const itemBv = getProteinBioavailability(
                          item.food_name,
                          null,
                          rawP,
                          Number(item.carbs_g || 0),
                          Number(item.fat_g || 0),
                          Number(item.kcal || 0)
                        );
                        return (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-3 py-2.5 last:pb-0"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-medium">
                                {formatFoodDisplayName(item.food_name)}
                              </p>
                              <span className="rounded-md border border-[var(--border-card)] bg-[var(--bg-page)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--text-muted)]">
                                {itemBv.friendlyLabel}
                              </span>
                              <ProteinInfoTip
                                rawProteinG={rawP}
                                usableProteinG={itemBv.usableProteinG}
                                friendlyLabel={itemBv.friendlyLabel}
                              />
                            </div>
                            <p className="text-xs text-[var(--text-muted)]">
                              {`${item.quantity_label || "1 serving"} · ${Math.round(
                                itemBv.usableProteinG
                              )}g Protein · ${Math.round(
                                Number(item.carbs_g)
                              )}g Carbs · ${Math.round(Number(item.fat_g))}g Fat`}
                              {item.synced === 0 ? " · Queued offline" : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <div className="inline-flex items-center rounded-lg border border-[var(--border-card)] bg-[var(--bg-page)]">
                              <button
                                type="button"
                                onClick={() => void handleScaleMeal(item, -1)}
                                aria-label={`Decrease ${item.food_name} serving`}
                                className="px-1.5 py-1 text-[var(--text-muted)] hover:text-[var(--coral)]"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleScaleMeal(item, 1)}
                                aria-label={`Increase ${item.food_name} serving`}
                                className="border-l border-[var(--border-card)] px-1.5 py-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <span className="text-sm font-semibold tabular-nums">
                              {Math.round(Number(item.kcal))} kcal
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMeal(item.id)}
                              aria-label={`Delete ${item.food_name}`}
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--coral)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>
        </div>

        <DynamicQuoteFooter pageContext="diary" />
      </div>

      <FoodSearchModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        supabase={supabase}
        userId={userId}
        todayDate={todayDate}
        defaultSlot="snack"
        userDietType={userDietType}
        onMealLogged={(saved) => {
          setTodayMeals((prev) => [...prev, saved]);
          void refreshPendingCount();
        }}
      />

      <BottomNav
        onGlobalMealLogged={(saved) => {
          setTodayMeals((prev) => [...prev, saved]);
          void refreshPendingCount();
        }}
      />
    </div>
  );
}
