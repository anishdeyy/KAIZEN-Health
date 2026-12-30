"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Plus, X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DietType } from "@/lib/nutrition";
import type { FoodItem, OfflineMealLog } from "@/lib/db";
import { saveCustomFoodOfflineFirst, saveMealOfflineFirst } from "@/lib/sync";
import {
  contributeFoodToCommunityDb,
  verifyFoodViaApi,
} from "@/lib/communityFoods";
import { safeUUID } from "@/lib/uuid";
import {
  computePortionMacros,
  formatFoodDisplayName,
  getDefaultUnitId,
  getServingUnitOptions,
  isBeverageFood,
} from "@/lib/servingUnits";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import { ProteinInfoTip } from "@/components/ProteinInfoTip";
import { QuantityStepper } from "@/components/QuantityStepper";
import {
  FoodSearchResultsPanel,
  formatSourceBadge,
} from "@/components/FoodSearchResultsPanel";

export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

interface FoodSearchModalProps {
  open: boolean;
  onClose: () => void;
  supabase: SupabaseClient;
  userId: string;
  todayDate: string;
  defaultSlot: MealSlot;
  userDietType: DietType;
  onMealLogged: (meal: OfflineMealLog) => void;
}

const SLOTS: Array<{ id: MealSlot; label: string }> = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "snack", label: "Snack" },
  { id: "dinner", label: "Dinner" },
];

export function FoodSearchModal({
  open,
  onClose,
  supabase,
  userId,
  todayDate,
  defaultSlot,
  userDietType,
  onMealLogged,
}: FoodSearchModalProps) {
  const [tab, setTab] = useState<"search" | "my_foods" | "manual">("search");
  const [slotOverride, setSlotOverride] = useState<MealSlot | null>(null);
  const slot = slotOverride ?? defaultSlot;

  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [unitId, setUnitId] = useState<string>("katori");
  const [quantityText, setQuantityText] = useState<string>("1");
  const [customGrams, setCustomGrams] = useState<string>("150");

  // Manual entry state
  const [manualName, setManualName] = useState("");
  const [manualQty, setManualQty] = useState("1 serving");
  const [manualKcal, setManualKcal] = useState("");
  const [manualProtein, setManualProtein] = useState("");
  const [manualCarbs, setManualCarbs] = useState("");
  const [manualFat, setManualFat] = useState("");

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  function handleCloseModal() {
    setSlotOverride(null);
    setErrorMsg(null);
    onClose();
  }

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

  if (!open) return null;

  function handleSelectFood(food: FoodItem) {
    setSelectedFood(food);
    setUnitId(getDefaultUnitId(food));
    setQuantityText("1");
    setCustomGrams(String(Math.round(food.serving_grams || 150)));
    setErrorMsg(null);
  }

  async function handleLogSelectedFood() {
    if (!selectedFood || !computedPortion) return;
    setSaving(true);
    setErrorMsg(null);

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
      onMealLogged(saved);
      setSelectedFood(null);
      handleCloseModal();
    } catch {
      setErrorMsg("Unable to save meal locally. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function persistCustomDish(alsoLogToMeal: boolean) {
    const trimmed = manualName.replace(/<[^>]*>/g, "").trim().slice(0, 100);
    const kcal = Number(manualKcal);
    if (!trimmed || !Number.isFinite(kcal) || kcal < 0) {
      setErrorMsg("Enter a food name and valid calorie amount.");
      return;
    }

    const p = Number(Number(manualProtein || 0).toFixed(1));
    const c = Number(Number(manualCarbs || 0).toFixed(1));
    const f = Number(Number(manualFat || 0).toFixed(1));
    const qtyLabel = manualQty.replace(/<[^>]*>/g, "").trim() || "1 serving";

    setSaving(true);
    setErrorMsg(null);
    setSavedToast(null);
    try {
      const verified = await verifyFoodViaApi({
        name: trimmed,
        serving_label: qtyLabel,
        serving_g: 100,
        kcal: Math.round(kcal),
        protein_g: p,
        carbs_g: c,
        fat_g: f,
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

      if (alsoLogToMeal) {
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
          trust_badge: "manual",
          created_at: new Date().toISOString(),
        });
        onMealLogged(saved);
        setManualName("");
        setManualKcal("");
        setManualProtein("");
        setManualCarbs("");
        setManualFat("");
        handleCloseModal();
      } else {
        setManualName("");
        setManualKcal("");
        setManualProtein("");
        setManualCarbs("");
        setManualFat("");
        setSavedToast(`Saved "${verified.name}" to My Foods!`);
        setTab("my_foods");
      }
    } catch {
      setErrorMsg("Unable to save custom meal.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogManual(e: React.FormEvent) {
    e.preventDefault();
    await persistCustomDish(true);
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-6 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-search-title"
        className="dm-card flex max-h-[90svh] w-full max-w-xl flex-col overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-card)] px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
              Add Food
            </p>
            <h2
              id="food-search-title"
              className="text-lg font-semibold tracking-tight"
            >
              Add to <span className="capitalize">{slot}</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Close food drawer"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 border-b border-[var(--border-card)] px-5 py-3">
          <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1">
            {SLOTS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlotOverride(s.id)}
                className={`rounded-xl py-1.5 text-xs font-semibold transition-colors ${
                  slot === s.id
                    ? "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTab("search");
                setErrorMsg(null);
                setSavedToast(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === "search"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
              }`}
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("my_foods");
                setSelectedFood(null);
                setErrorMsg(null);
                setSavedToast(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === "my_foods"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
              }`}
            >
              My Foods
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("manual");
                setErrorMsg(null);
                setSavedToast(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === "manual"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
              }`}
            >
              + Create
            </button>
          </div>
        </div>

        {savedToast && (
          <div
            role="status"
            className="mx-5 mt-3 rounded-2xl border border-[var(--accent)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--accent)]"
          >
            {savedToast}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mx-5 mt-3 rounded-2xl border border-[var(--coral)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs text-[var(--coral)]"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === "search" || tab === "my_foods" ? (
            selectedFood && computedPortion && activeUnitOption ? (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setSelectedFood(null)}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  ← Back to search results
                </button>

                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      <CheckCircle2 className="h-3 w-3" />
                      {formatSourceBadge(selectedFood)}
                    </span>
                    {selectedFood.region && (
                      <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                        {selectedFood.region}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-lg font-semibold">
                    {formatFoodDisplayName(selectedFood.name)}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Per 100{isBeverageFood(selectedFood) ? "ml" : "g"}:{" "}
                    {Math.round(selectedFood.kcal_100g)} kcal ·{" "}
                    {selectedFood.protein_100g}g Protein ·{" "}
                    {selectedFood.carbs_100g}g Carbs · {selectedFood.fat_100g}g
                    Fat
                  </p>
                </div>

                {/* Category-Aware Serving Units */}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Serving Unit
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {unitOptions.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setUnitId(u.id)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                          activeUnitOption.id === u.id
                            ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                            : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                        }`}
                      >
                        {u.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activeUnitOption.grams === null ? (
                  <div>
                    <label
                      htmlFor="custom-grams"
                      className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]"
                    >
                      {isBeverageFood(selectedFood)
                        ? "Volume (ml)"
                        : "Weight (grams)"}
                    </label>
                    <input
                      id="custom-grams"
                      type="number"
                      min={1}
                      max={2000}
                      value={customGrams}
                      onChange={(e) => setCustomGrams(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                ) : (
                  <QuantityStepper
                    quantityText={quantityText}
                    onChange={setQuantityText}
                  />
                )}

                <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--text-muted)]">
                      {computedPortion.quantityLabel}
                    </span>
                    <span className="text-xl font-bold text-[var(--accent)]">
                      {computedPortion.kcal} kcal
                    </span>
                  </div>
                  {(() => {
                    const portionBv = getProteinBioavailability(
                      selectedFood.name,
                      selectedFood.cuisine,
                      computedPortion.protein_g,
                      computedPortion.carbs_g,
                      computedPortion.fat_g,
                      computedPortion.kcal
                    );
                    return (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>
                          <strong className="text-[var(--text-primary)]">
                            {Math.round(portionBv.usableProteinG)}g Protein
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold">
                          <span>{portionBv.friendlyLabel}</span>
                          <ProteinInfoTip
                            rawProteinG={computedPortion.protein_g}
                            usableProteinG={portionBv.usableProteinG}
                            friendlyLabel={portionBv.friendlyLabel}
                          />
                        </span>
                      </div>
                    );
                  })()}
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] py-2">
                      <p className="text-[var(--text-muted)]">Protein</p>
                      <p className="font-semibold">
                        {computedPortion.protein_g}g
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] py-2">
                      <p className="text-[var(--text-muted)]">Carbs</p>
                      <p className="font-semibold">
                        {computedPortion.carbs_g}g
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] py-2">
                      <p className="text-[var(--text-muted)]">Fat</p>
                      <p className="font-semibold">{computedPortion.fat_g}g</p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleLogSelectedFood()}
                  className="dm-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {saving
                      ? "Adding..."
                      : `Add to ${slot.charAt(0).toUpperCase() + slot.slice(1)}`}
                  </span>
                </button>
              </div>
            ) : (
              <FoodSearchResultsPanel
                supabase={supabase}
                userId={userId}
                active={open}
                myFoodsOnly={tab === "my_foods"}
                hideCuisineChips={true}
                hideDietChips={true}
                defaultDietFilter={userDietType}
                onSelectFood={handleSelectFood}
                listMaxHeightClass="max-h-72"
              />
            )
          ) : (
            <form onSubmit={handleLogManual} className="space-y-3">
              <div>
                <label
                  htmlFor="manual-food-name"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Food Name
                </label>
                <input
                  id="manual-food-name"
                  type="text"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="e.g. Homemade Poha"
                  className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="manual-food-qty"
                    className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Serving Label
                  </label>
                  <input
                    id="manual-food-qty"
                    type="text"
                    value={manualQty}
                    onChange={(e) => setManualQty(e.target.value)}
                    placeholder="1 serving"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-food-kcal"
                    className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Calories (kcal)
                  </label>
                  <input
                    id="manual-food-kcal"
                    type="number"
                    min={0}
                    required
                    value={manualKcal}
                    onChange={(e) => setManualKcal(e.target.value)}
                    placeholder="210"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="manual-protein"
                    className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Protein (g)
                  </label>
                  <input
                    id="manual-protein"
                    type="number"
                    min={0}
                    step="0.5"
                    value={manualProtein}
                    onChange={(e) => setManualProtein(e.target.value)}
                    placeholder="6"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-carbs"
                    className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Carbs (g)
                  </label>
                  <input
                    id="manual-carbs"
                    type="number"
                    min={0}
                    step="0.5"
                    value={manualCarbs}
                    onChange={(e) => setManualCarbs(e.target.value)}
                    placeholder="35"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-fat"
                    className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Fat (g)
                  </label>
                  <input
                    id="manual-fat"
                    type="number"
                    min={0}
                    step="0.5"
                    value={manualFat}
                    onChange={(e) => setManualFat(e.target.value)}
                    placeholder="5"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {(manualName.trim().length > 0 || Number(manualProtein) > 0) && (() => {
                const rawP = Math.max(0, Number(manualProtein) || 0);
                const manualBv = getProteinBioavailability(
                  manualName || "Custom Food",
                  "custom",
                  rawP,
                  Number(manualCarbs) || 0,
                  Number(manualFat) || 0,
                  Number(manualKcal) || 0
                );
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2 text-[11px]">
                    <span className="text-[var(--text-muted)]">
                      Counted:{" "}
                      <strong className="text-[var(--accent)]">
                        {Math.round(manualBv.usableProteinG)}g Protein
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                      <span>{manualBv.friendlyLabel}</span>
                      <ProteinInfoTip
                        rawProteinG={rawP}
                        usableProteinG={manualBv.usableProteinG}
                        friendlyLabel={manualBv.friendlyLabel}
                      />
                    </span>
                  </div>
                );
              })()}

              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="dm-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {saving
                      ? "Saving..."
                      : `Add to ${slot.charAt(0).toUpperCase() + slot.slice(1)}`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void persistCustomDish(false)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  <span>Save to My Foods only</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
