"use client";

import { useState } from "react";
import {
  Camera,
  CheckCircle2,
  Footprints,
  Image as ImageIcon,
  Loader2,
  Plus,
  Upload,
  X,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  applyOilAndGrams,
  OIL_OPTIONS,
  type OilLevel,
  type VerifiedNutritionItem,
} from "@/lib/nutritionGuard";
import type { OfflineMealLog } from "@/lib/db";
import { saveMealOfflineFirst } from "@/lib/sync";
import { safeUUID } from "@/lib/uuid";
import type { MealSlot } from "@/components/FoodSearchModal";
import { HealthyTipLoader } from "@/components/HealthyTipLoader";
import { formatAiErrorMessage } from "@/lib/aiError";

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

interface EditableScannedItem {
  item: VerifiedNutritionItem;
  grams: number;
  oil: OilLevel;
  logged: boolean;
}

const SLOTS: Array<{ id: MealSlot; label: string }> = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "snack", label: "Snack" },
  { id: "dinner", label: "Dinner" },
];

async function compressImageUnder300Kb(
  file: File
): Promise<{ base64: string; mimeType: string; sizeKb: number }> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imageUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable.");
    }
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.82;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length * 0.75 > 290 * 1024 && quality > 0.35) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }

    return {
      base64: dataUrl,
      mimeType: "image/jpeg",
      sizeKb: Math.round((dataUrl.length * 0.75) / 1024),
    };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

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
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [compressedInfo, setCompressedInfo] = useState<string | null>(null);

  // Meal scan results
  const [scannedItems, setScannedItems] = useState<EditableScannedItem[]>([]);

  // Step scan results
  const [scannedSteps, setScannedSteps] = useState<string>("");
  const [stepConfidence, setStepConfidence] = useState<string | null>(null);

  if (!open) return null;

  function handleClose() {
    setTabOverride(null);
    setErrorMsg(null);
    setCompressedInfo(null);
    setScannedItems([]);
    setScannedSteps("");
    setStepConfidence(null);
    onClose();
  }

  async function handleMealFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setScannedItems([]);
    setScanning(true);

    try {
      const { base64, mimeType, sizeKb } = await compressImageUnder300Kb(file);
      setCompressedInfo(`Compressed to ${sizeKb} KB`);

      const res = await fetch("/api/scan-meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          mealSlot: slot,
        }),
      });

      const data = (await res.json()) as {
        items?: VerifiedNutritionItem[];
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(
          formatAiErrorMessage(
            new Error(data.error || ""),
            "Unable to analyze meal photo."
          )
        );
        return;
      }

      const list = (data.items ?? []).map((item) => ({
        item,
        grams: item.estimated_grams,
        oil: "light" as OilLevel,
        logged: false,
      }));

      if (list.length === 0) {
        setErrorMsg("No dishes detected. Try a clearer top-down photo.");
      }
      setScannedItems(list);
    } catch {
      setErrorMsg("Failed to scan photo. Check connection and try again.");
    } finally {
      setScanning(false);
      e.target.value = "";
    }
  }

  async function handleStepsFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setScannedSteps("");
    setStepConfidence(null);
    setScanning(true);

    try {
      const { base64, mimeType, sizeKb } = await compressImageUnder300Kb(file);
      setCompressedInfo(`Compressed to ${sizeKb} KB`);

      const res = await fetch("/api/scan-steps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
        }),
      });

      const data = (await res.json()) as {
        steps?: number;
        confidence?: string;
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(
          formatAiErrorMessage(
            new Error(data.error || ""),
            "Unable to read step screenshot."
          )
        );
        return;
      }

      setScannedSteps(String(data.steps ?? 0));
      setStepConfidence(data.confidence ?? "medium");
    } catch {
      setErrorMsg("Failed to scan screenshot. Check connection and try again.");
    } finally {
      setScanning(false);
      e.target.value = "";
    }
  }

  async function handleLogOne(idx: number) {
    const entry = scannedItems[idx];
    if (!entry || entry.logged) return;

    const scaled = applyOilAndGrams(entry.item, entry.grams, entry.oil);
    setSaving(true);
    try {
      const saved = await saveMealOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: todayDate,
        meal_slot: slot,
        food_name: entry.item.name,
        quantity_label: `${entry.item.serving_label} (${scaled.grams}g, ${entry.oil} oil)`,
        kcal: scaled.kcal,
        protein_g: scaled.protein_g,
        carbs_g: scaled.carbs_g,
        fat_g: scaled.fat_g,
        trust_badge:
          entry.item.trust_badge === "Verified DB"
            ? "verified_db"
            : "ai_estimate",
        created_at: new Date().toISOString(),
      });

      onMealLogged(saved);
      setScannedItems((prev) =>
        prev.map((row, i) => (i === idx ? { ...row, logged: true } : row))
      );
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

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-6 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-scanner-title"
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
            onClick={handleClose}
            aria-label="Close scanner"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
            className="mx-5 mt-3 rounded-2xl border border-[var(--coral)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs text-[var(--coral)]"
          >
            {errorMsg}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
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

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-5 text-center transition-colors hover:border-[var(--accent)]">
                  {scanning ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Camera className="h-5 w-5 text-[var(--accent)]" />
                  )}
                  <span className="mt-2 text-xs font-semibold">
                    Take Photo (Camera)
                  </span>
                  <span className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                    Snap plate directly
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={scanning}
                    onChange={(e) => void handleMealFileChange(e)}
                    className="sr-only"
                  />
                </label>

                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-5 text-center transition-colors hover:border-[var(--accent)]">
                  {scanning ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-[var(--accent)]" />
                  )}
                  <span className="mt-2 text-xs font-semibold">
                    Choose from Gallery
                  </span>
                  <span className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                    Pick saved food photo
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={scanning}
                    onChange={(e) => void handleMealFileChange(e)}
                    className="sr-only"
                  />
                </label>
              </div>
              <p className="text-center text-[10px] text-[var(--text-muted)]">
                Snap your plate for instant calories &amp; protein
              </p>

              {scanning && (
                <HealthyTipLoader label="Analyzing thali & verifying macros..." />
              )}

              {compressedInfo && (
                <p className="text-center text-[11px] text-[var(--text-muted)]">
                  {compressedInfo}
                </p>
              )}

              {scannedItems.length > 0 && (
                <div className="space-y-3">
                  {scannedItems.map((entry, idx) => {
                    const scaled = applyOilAndGrams(
                      entry.item,
                      entry.grams,
                      entry.oil
                    );
                    const badgeIsVerified =
                      entry.item.trust_badge === "Verified DB";

                    return (
                      <div
                        key={`${entry.item.name}-${idx}`}
                        className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                                badgeIsVerified
                                  ? "border-[var(--accent)] text-[var(--accent)]"
                                  : "border-[var(--border-card)] text-[var(--text-muted)]"
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {badgeIsVerified
                                ? "Verified Match"
                                : entry.item.trust_badge === "AI Grounded"
                                  ? "Smart Verified"
                                  : "AI Estimate"}
                            </span>
                            <h3 className="mt-1.5 text-base font-semibold">
                              {entry.item.name}
                            </h3>
                          </div>
                          <span className="text-base font-bold text-[var(--accent)]">
                            {scaled.kcal} kcal
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {scaled.protein_g}g Protein · {scaled.carbs_g}g Carbs
                          · {scaled.fat_g}g Fat
                        </p>

                        {/* Editable Grams + Oil Toggle */}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                            <span>Grams:</span>
                            <input
                              type="number"
                              min={10}
                              max={1500}
                              value={entry.grams}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 100;
                                setScannedItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, grams: val } : r
                                  )
                                );
                              }}
                              className="w-20 rounded-lg border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)]"
                            />
                          </label>

                          <div className="flex flex-wrap gap-1">
                            {OIL_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setScannedItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, oil: opt.id } : r
                                    )
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                                  entry.oil === opt.id
                                    ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                                    : "border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={saving || entry.logged}
                          onClick={() => void handleLogOne(idx)}
                          className="dm-btn-primary mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs"
                        >
                          {entry.logged ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Added to {slot}</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              <span>Add to {slot}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-6 text-center transition-colors hover:border-[var(--accent)]">
                {scanning ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
                    <span className="mt-2 text-xs font-semibold">
                      Reading step count from screenshot...
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="h-6 w-6 text-[var(--accent)]" />
                    <span className="mt-2 text-sm font-semibold">
                      Upload Samsung / Google / Apple Health Screenshot
                    </span>
                    <span className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Extracts exact all-day hardware step count via Gemini
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  disabled={scanning}
                  onChange={(e) => void handleStepsFileChange(e)}
                  className="sr-only"
                />
              </label>

              {scanning && tab === "steps" && (
                <HealthyTipLoader label="Reading step count from screenshot..." />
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
