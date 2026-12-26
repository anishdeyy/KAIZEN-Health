"use client";

import { useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Footprints,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  applyOilAndGrams,
  isZeroOilFood,
  OIL_OPTIONS,
  type OilLevel,
  type VerifiedNutritionItem,
} from "@/lib/nutritionGuard";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import { formatRealQuantityLabel } from "@/lib/servingUnits";
import type { DietType } from "@/lib/nutrition";
import type { OfflineMealLog } from "@/lib/db";
import { saveMealOfflineFirst } from "@/lib/sync";
import {
  contributeFoodToCommunityDb,
  verifyFoodViaApi,
} from "@/lib/communityFoods";
import { safeUUID } from "@/lib/uuid";
import { compressFoodImage } from "@/lib/imageCompress";
import type { MealSlot } from "@/components/FoodSearchModal";
import { HealthyTipLoader } from "@/components/HealthyTipLoader";

export type ScannerTab = "meal" | "steps";

interface AiScannerModalProps {
  open: boolean;
  initialTab: ScannerTab;
  onClose: () => void;
  supabase: SupabaseClient;
  userId: string;
  todayDate: string;
  defaultSlot: MealSlot;
  onMealLogged: (meal: OfflineMealLog) => void;
  onStepsScanned: (steps: number) => Promise<void>;
}

interface ScannedDishItem extends VerifiedNutritionItem {
  quantity?: number;
  diet_type?: DietType;
  confidence_label?: "high" | "medium";
}

interface EditableScannedItem {
  id: string;
  item: ScannedDishItem;
  editedName: string;
  qtyMultiplier: number;
  oil: OilLevel;
  explicitOilOverride?: boolean;
}

const SLOTS: Array<{ id: MealSlot; label: string }> = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "snack", label: "Snack" },
  { id: "dinner", label: "Dinner" },
];

export function AiScannerModal({
  open,
  initialTab,
  onClose,
  supabase,
  userId,
  todayDate,
  defaultSlot,
  onMealLogged,
  onStepsScanned,
}: AiScannerModalProps) {
  const [tabOverride, setTabOverride] = useState<ScannerTab | null>(null);
  const tab = tabOverride ?? initialTab;

  const [slot, setSlot] = useState<MealSlot>(defaultSlot);
  const [optimizing, setOptimizing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [compressedInfo, setCompressedInfo] = useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [lastPayload, setLastPayload] = useState<{
    file: File;
    sizeKb: number;
  } | null>(null);

  // Meal scan results
  const [scannedItems, setScannedItems] = useState<EditableScannedItem[]>([]);

  // Step scan results
  const [scannedSteps, setScannedSteps] = useState<string>("");
  const [stepConfidence, setStepConfidence] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const stepsInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const isBusy = optimizing || scanning;

  function handleClose() {
    if (isBusy || saving) return;
    setTabOverride(null);
    setErrorMsg(null);
    setCompressedInfo(null);
    setPhotoPreviewUrl(null);
    setPreviewFailed(false);
    setLastPayload(null);
    setScannedItems([]);
    setScannedSteps("");
    setStepConfidence(null);
    onClose();
  }

  async function scanMealPayload(payload: { file: File; sizeKb: number }) {
    setErrorMsg(null);
    setScannedItems([]);
    setScanning(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 50_000);

    try {
      const fd = new FormData();
      fd.append("image", payload.file);
      fd.append("mealSlot", slot);

      const res = await fetch("/api/scan-meal", {
        method: "POST",
        signal: controller.signal,
        body: fd,
      });

      const data = (await res.json().catch(() => ({}))) as {
        items?: ScannedDishItem[];
        error?: string;
        detail?: string;
      };

      if (!res.ok) {
        setErrorMsg(
          data.error ||
            `Scan failed (${res.status}). Tap Retry Scan to try again.`
        );
        return;
      }

      const list: EditableScannedItem[] = (data.items ?? []).map((item) => ({
        id: safeUUID(),
        item,
        editedName: item.name,
        qtyMultiplier: Math.max(0.5, Number(item.quantity) || 1),
        oil: isZeroOilFood(item.name)
          ? "light"
          : item.detected_oil_level || "home",
        explicitOilOverride: false,
      }));

      if (list.length === 0) {
        setErrorMsg(
          "No clear food items detected. Try a brighter top-down photo or tap Retry Scan."
        );
      }
      setScannedItems(list);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setErrorMsg(
          "Photo scan took longer than 50s. Please tap Retry Scan."
        );
      } else {
        setErrorMsg(
          "Connection interrupted while scanning. Check your internet and tap Retry Scan."
        );
      }
    } finally {
      clearTimeout(timeoutId);
      setScanning(false);
    }
  }

  async function processSelectedMealFile(file: File) {
    setErrorMsg(null);
    setScannedItems([]);
    setPreviewFailed(false);
    setOptimizing(true);
    setCompressedInfo("Optimizing photo...");
    try {
      const compressed = await compressFoodImage(file);
      setPhotoPreviewUrl(
        compressed.usedRawHeicFallback ? null : compressed.dataUrl
      );
      setLastPayload({ file: compressed.file, sizeKb: compressed.sizeKb });
      setCompressedInfo(
        compressed.usedRawHeicFallback
          ? `HEIC Ready (${compressed.sizeKb} KB)`
          : `Ready (${compressed.sizeKb} KB)`
      );
      setOptimizing(false);
      await scanMealPayload({
        file: compressed.file,
        sizeKb: compressed.sizeKb,
      });
    } catch (err) {
      setOptimizing(false);
      setCompressedInfo(null);
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : "Could not read this photo file. Try another photo."
      );
    }
  }

  async function handleMealFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await processSelectedMealFile(file);
  }

  async function handleStepsFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setScannedSteps("");
    setStepConfidence(null);
    setOptimizing(true);
    setCompressedInfo("Optimizing photo...");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35_000);

    try {
      const compressed = await compressFoodImage(file);
      setCompressedInfo(
        compressed.usedRawHeicFallback
          ? `HEIC Ready (${compressed.sizeKb} KB)`
          : `Ready (${compressed.sizeKb} KB)`
      );
      setOptimizing(false);
      setScanning(true);

      const fd = new FormData();
      fd.append("image", compressed.file);

      const res = await fetch("/api/scan-steps", {
        method: "POST",
        signal: controller.signal,
        body: fd,
      });

      const data = (await res.json().catch(() => ({}))) as {
        steps?: number;
        confidence?: string;
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error || "Unable to read step screenshot.");
        return;
      }

      setScannedSteps(String(data.steps ?? 0));
      setStepConfidence(data.confidence ?? "medium");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setErrorMsg("Step screenshot scan timed out. Please try again.");
      } else {
        setErrorMsg("Failed to scan screenshot. Check connection and try again.");
      }
    } finally {
      clearTimeout(timeoutId);
      setOptimizing(false);
      setScanning(false);
    }
  }

  function updateQty(idx: number, delta: -0.5 | 0.5) {
    setScannedItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const nextQty = Math.max(
          0.5,
          Math.min(10, Math.round((row.qtyMultiplier + delta) * 10) / 10)
        );
        return { ...row, qtyMultiplier: nextQty };
      })
    );
  }

  async function handleSaveAllMeals() {
    if (scannedItems.length === 0 || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      for (const entry of scannedItems) {
        const cleanName =
          entry.editedName.replace(/<[^>]*>/g, "").trim().slice(0, 100) ||
          entry.item.name;
        const targetGrams = Math.max(
          10,
          Math.round(entry.item.base_grams * entry.qtyMultiplier)
        );
        const scaled = applyOilAndGrams(
          entry.item,
          targetGrams,
          entry.oil,
          cleanName,
          Boolean(entry.explicitOilOverride)
        );
        const zeroOil = isZeroOilFood(cleanName) && !entry.explicitOilOverride;
        const formattedQty = formatRealQuantityLabel(
          cleanName,
          entry.item.serving_label,
          entry.qtyMultiplier,
          entry.item.base_grams,
          zeroOil ? null : `${scaled.effectiveOil} oil`
        );

        const verified = await verifyFoodViaApi({
          name: cleanName,
          serving_label: formattedQty.quantityLabel,
          serving_g: scaled.grams,
          kcal: scaled.kcal,
          protein_g: scaled.protein_g,
          carbs_g: scaled.carbs_g,
          fat_g: scaled.fat_g,
        });

        const saved = await saveMealOfflineFirst(supabase, {
          id: safeUUID(),
          user_id: userId,
          log_date: todayDate,
          meal_slot: slot,
          food_name: verified.name,
          quantity_label: formattedQty.quantityLabel,
          kcal: verified.kcal,
          protein_g: verified.protein_g,
          carbs_g: verified.carbs_g,
          fat_g: verified.fat_g,
          trust_badge:
            entry.item.trust_badge === "Verified DB"
              ? "verified_db"
              : "ai_estimate",
          created_at: new Date().toISOString(),
        });

        onMealLogged(saved);

        // Save new dishes globally to public.foods ONLY after user taps Log
        void contributeFoodToCommunityDb({
          name: verified.name,
          serving_label: entry.item.serving_label,
          serving_grams: entry.item.base_grams,
          kcal: Math.round(verified.kcal / Math.max(0.5, entry.qtyMultiplier)),
          protein_g: Number(
            (verified.protein_g / Math.max(0.5, entry.qtyMultiplier)).toFixed(1)
          ),
          carbs_g: Number(
            (verified.carbs_g / Math.max(0.5, entry.qtyMultiplier)).toFixed(1)
          ),
          fat_g: Number(
            (verified.fat_g / Math.max(0.5, entry.qtyMultiplier)).toFixed(1)
          ),
          diet_type: entry.item.diet_type,
        });
      }

      setScannedItems([]);
      setPhotoPreviewUrl(null);
      setLastPayload(null);
      setCompressedInfo(null);
      onClose();
    } catch {
      setErrorMsg("Unable to save meal items. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSteps() {
    const parsed = Number(scannedSteps);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setErrorMsg("Enter a valid step count.");
      return;
    }

    setSaving(true);
    try {
      await onStepsScanned(Math.round(parsed));
      handleClose();
    } finally {
      setSaving(false);
    }
  }

  const slotLabel = slot.charAt(0).toUpperCase() + slot.slice(1);
  const totalReview = scannedItems.reduce(
    (acc, entry) => {
      const grams = Math.round(entry.item.base_grams * entry.qtyMultiplier);
      const scaled = applyOilAndGrams(
        entry.item,
        grams,
        entry.oil,
        entry.editedName,
        Boolean(entry.explicitOilOverride)
      );
      return {
        kcal: acc.kcal + scaled.kcal,
        usableProtein: acc.usableProtein + scaled.usable_protein_g,
      };
    },
    { kcal: 0, usableProtein: 0 }
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-6 sm:items-center sm:p-4"
      onClick={() => {
        if (!scanning && !saving && scannedItems.length === 0) {
          handleClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-scanner-title"
        onClick={(e) => e.stopPropagation()}
        className="dm-card flex max-h-[92svh] w-full max-w-xl flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-card)] px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
              AI Meal Scanner
            </p>
            <h2 id="ai-scanner-title" className="text-lg font-semibold">
              AI Meal Scanner
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Snap your plate for instant calories &amp; protein
            </p>
          </div>

          <button
            type="button"
            disabled={isBusy || saving}
            onClick={handleClose}
            aria-label="Close scanner"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--border-card)] px-5 py-3">
          <button
            type="button"
            onClick={() => {
              setTabOverride("meal");
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-2xl border py-2 text-xs font-semibold transition-colors ${
              tab === "meal"
                ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Scan Meal Photo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTabOverride("steps");
              setErrorMsg(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-2xl border py-2 text-xs font-semibold transition-colors ${
              tab === "steps"
                ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
            }`}
          >
            <Footprints className="h-3.5 w-3.5" />
            <span>Scan Steps Screenshot</span>
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mx-5 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--coral)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs text-[var(--coral)]"
          >
            <span className="min-w-0 flex-1">{errorMsg}</span>
            {tab === "meal" && lastPayload && !isBusy && (
              <button
                type="button"
                onClick={() => void scanMealPayload(lastPayload)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--accent)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-bold text-[var(--accent)] hover:bg-[var(--bg-page)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry Scan</span>
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {tab === "meal" ? (
            <>
              <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1">
                {SLOTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlot(s.id)}
                    className={`rounded-xl py-1.5 text-xs font-semibold ${
                      slot === s.id
                        ? "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--accent)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*,.heic,.heif"
                capture="environment"
                disabled={isBusy}
                onChange={(e) => void handleMealFileChange(e)}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*,.heic,.heif"
                disabled={isBusy}
                onChange={(e) => void handleMealFileChange(e)}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-5 text-center transition-colors hover:border-[var(--accent)] disabled:opacity-60"
                >
                  {isBusy ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Camera className="h-5 w-5 text-[var(--accent)]" />
                  )}
                  <span className="mt-2 text-xs font-semibold">Take Photo</span>
                  <span className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                    Snap plate directly
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-5 text-center transition-colors hover:border-[var(--accent)] disabled:opacity-60"
                >
                  {isBusy ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-[var(--accent)]" />
                  )}
                  <span className="mt-2 text-xs font-semibold">
                    Upload from Gallery
                  </span>
                  <span className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                    Pick saved food photo
                  </span>
                </button>
              </div>

              {(photoPreviewUrl || lastPayload || optimizing) && (
                <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-2.5">
                  {photoPreviewUrl && !previewFailed ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={photoPreviewUrl}
                      alt="Captured meal preview"
                      onError={() => setPreviewFailed(true)}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)]">
                      {optimizing ? (
                        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                      ) : (
                        <Camera className="h-5 w-5 text-[var(--accent)]" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-semibold text-[var(--text-primary)]">
                      {optimizing
                        ? "Optimizing photo..."
                        : scanning
                          ? "Identifying dishes on your plate..."
                          : "Plate captured"}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {compressedInfo || "Preparing image for AI recognition"}
                    </p>
                  </div>
                </div>
              )}

              {isBusy && (
                <HealthyTipLoader
                  label={
                    optimizing
                      ? "Optimizing photo..."
                      : "Identifying dishes on your plate..."
                  }
                />
              )}

              {scannedItems.length > 0 && (
                <div className="space-y-3">
                  {scannedItems.map((entry, idx) => {
                    const targetGrams = Math.max(
                      10,
                      Math.round(entry.item.base_grams * entry.qtyMultiplier)
                    );
                    const scaled = applyOilAndGrams(
                      entry.item,
                      targetGrams,
                      entry.oil,
                      entry.editedName,
                      Boolean(entry.explicitOilOverride)
                    );
                    const bv = getProteinBioavailability(
                      entry.editedName || entry.item.name,
                      null,
                      scaled.protein_g,
                      scaled.carbs_g,
                      scaled.fat_g,
                      scaled.kcal
                    );
                    const zeroOil =
                      isZeroOilFood(entry.editedName || entry.item.name) &&
                      !entry.explicitOilOverride;
                    const formattedPreview = formatRealQuantityLabel(
                      entry.editedName || entry.item.name,
                      entry.item.serving_label,
                      entry.qtyMultiplier,
                      entry.item.base_grams,
                      zeroOil ? "0 oil" : `${scaled.effectiveOil} oil`
                    );
                    const badgeIsVerified =
                      entry.item.trust_badge === "Verified DB";

                    return (
                      <div
                        key={entry.id}
                        className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                                badgeIsVerified
                                  ? "border-[var(--accent)] text-[var(--accent)]"
                                  : "border-[var(--border-card)] text-[var(--text-muted)]"
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {badgeIsVerified
                                ? "Verified Match"
                                : entry.item.confidence_label === "high"
                                  ? "High Confidence"
                                  : "AI Estimate"}
                            </span>
                            <input
                              type="text"
                              value={entry.editedName}
                              maxLength={100}
                              aria-label="Edit dish name"
                              onChange={(e) => {
                                const val = e.target.value;
                                setScannedItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, editedName: val } : r
                                  )
                                );
                              }}
                              className="mt-1.5 w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:bg-[var(--bg-card)] focus:outline-none"
                            />
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="text-sm font-bold tabular-nums text-[var(--accent)]">
                              {scaled.kcal} kcal
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setScannedItems((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              aria-label={`Remove ${entry.editedName}`}
                              className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--coral)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {`${formattedPreview.quantityLabel} · ${bv.usableProteinG}g usable (${scaled.protein_g}g raw) · ${scaled.carbs_g}g Carbs · ${scaled.fat_g}g Fat`}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                            {bv.tierLabel} · {Math.round(bv.bvScore * 100)}% BV
                          </span>
                          {zeroOil && (
                            <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                              Zero-Oil Lock
                            </span>
                          )}
                        </div>

                        {/* Quantity Stepper + Oil/Ghee Level */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-1">
                            <button
                              type="button"
                              onClick={() => updateQty(idx, -0.5)}
                              aria-label="Decrease portion"
                              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--coral)]"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[44px] text-center text-xs font-bold tabular-nums">
                              {entry.qtyMultiplier}×
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(idx, 0.5)}
                              aria-label="Increase portion"
                              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <span className="mr-1 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                              Oil:
                            </span>
                            {OIL_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setScannedItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? {
                                            ...r,
                                            oil: opt.id,
                                            explicitOilOverride: true,
                                          }
                                        : r
                                    )
                                  )
                                }
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                  scaled.effectiveOil === opt.id
                                    ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                                    : "border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveAllMeals()}
                    className="dm-btn-primary flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-xs font-bold"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>
                      {saving
                        ? "Saving..."
                        : `Log All to ${slotLabel} (${totalReview.kcal} kcal · ${Math.round(totalReview.usableProtein)}g Protein)`}
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <input
                ref={stepsInputRef}
                type="file"
                accept="image/*,.heic,.heif"
                disabled={isBusy}
                onChange={(e) => void handleStepsFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={() => stepsInputRef.current?.click()}
                className="flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-6 text-center transition-colors hover:border-[var(--accent)] disabled:opacity-60"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
                    <span className="mt-2 text-xs font-semibold">
                      {optimizing
                        ? "Optimizing photo..."
                        : "Reading step count from screenshot..."}
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="h-6 w-6 text-[var(--accent)]" />
                    <span className="mt-2 text-sm font-semibold">
                      Upload Samsung / Google / Apple Health Screenshot
                    </span>
                    <span className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Extracts exact all-day hardware step count
                    </span>
                  </>
                )}
              </button>

              {isBusy && tab === "steps" && (
                <HealthyTipLoader
                  label={
                    optimizing
                      ? "Optimizing photo..."
                      : "Reading step count from screenshot..."
                  }
                />
              )}

              {scannedSteps !== "" && (
                <div className="space-y-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Detected Steps
                    </span>
                    {stepConfidence && (
                      <span className="rounded-full border border-[var(--accent)] px-2.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--accent)]">
                        Confidence: {stepConfidence}
                      </span>
                    )}
                  </div>

                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={scannedSteps}
                    onChange={(e) => setScannedSteps(e.target.value)}
                    aria-label="Detected steps"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-4 py-3 text-lg font-bold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveSteps()}
                    className="dm-btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {saving ? "Saving..." : "Save to Today's Steps"}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
