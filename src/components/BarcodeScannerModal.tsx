"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Loader2,
  Plus,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FoodItem, OfflineMealLog } from "@/lib/db";
import { saveMealOfflineFirst } from "@/lib/sync";
import { safeUUID } from "@/lib/uuid";
import { QuantityStepper } from "@/components/QuantityStepper";
import type { MealSlot } from "@/components/FoodSearchModal";

interface BarcodeFood extends FoodItem {
  barcode?: string;
  brand?: string | null;
  atwater_corrected?: boolean;
}

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  supabase: SupabaseClient;
  userId: string;
  logDate: string;
  onMealAdded: (saved: OfflineMealLog) => void;
}

const SLOTS: Array<{ id: MealSlot; label: string }> = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "snack", label: "Snack" },
  { id: "dinner", label: "Dinner" },
];

export function BarcodeScannerModal({
  open,
  onClose,
  supabase,
  userId,
  logDate,
  onMealAdded,
}: BarcodeScannerModalProps) {
  const [manualCode, setManualCode] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [savingSlot, setSavingSlot] = useState<MealSlot | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [matchedFood, setMatchedFood] = useState<BarcodeFood | null>(null);

  // Portion state
  const [portionMode, setPortionMode] = useState<"serving" | "100g" | "custom">(
    "serving"
  );
  const [quantityText, setQuantityText] = useState("1");
  const [customGrams, setCustomGrams] = useState("100");

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const lastScannedRef = useRef<string | null>(null);

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    setCameraActive(false);
    if (!inst) return;
    try {
      await inst.stop();
    } catch {
      // Ignore already stopped scanner
    }
    try {
      inst.clear();
    } catch {
      // Ignore cleanup error
    }
  }, []);

  const handleClose = useCallback(() => {
    void stopCamera();
    setMatchedFood(null);
    setManualCode("");
    setLookupError(null);
    setCameraError(null);
    lastScannedRef.current = null;
    onClose();
  }, [stopCamera, onClose]);

  const lookupBarcode = useCallback(async (rawCode: string) => {
    const code = rawCode.trim().replace(/\s+/g, "");
    if (!/^\d{8,14}$/.test(code)) {
      setLookupError("Enter an 8 to 14 digit barcode number.");
      return;
    }

    setLookingUp(true);
    setLookupError(null);
    try {
      const res = await fetch(
        `/api/barcode?code=${encodeURIComponent(code)}`
      );
      const data = (await res.json()) as {
        food?: BarcodeFood;
        error?: string;
      };
      if (!res.ok || !data.food) {
        setLookupError(
          data.error || "Product not found in Open Food Facts."
        );
        return;
      }
      setMatchedFood(data.food);
      setPortionMode("serving");
      setQuantityText("1");
      setCustomGrams(String(Math.round(data.food.serving_grams || 100)));
    } catch {
      setLookupError("Network error while looking up barcode.");
    } finally {
      setLookingUp(false);
    }
  }, []);

  useEffect(() => {
    if (!open || matchedFood) return;
    let cancelled = false;

    async function startScanner() {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        setCameraError(null);
        const container = document.getElementById("kaizen-barcode-reader");
        if (!container) return;

        const scanner = new Html5Qrcode("kaizen-barcode-reader");
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 140 },
          },
          (decodedText) => {
            const digits = decodedText.replace(/\D/g, "");
            if (digits.length < 8 || digits === lastScannedRef.current) return;
            lastScannedRef.current = digits;
            setManualCode(digits);
            void stopCamera();
            void lookupBarcode(digits);
          },
          () => {
            // Ignore per-frame miss
          }
        );
        if (!cancelled) {
          setCameraActive(true);
        } else {
          await stopCamera();
        }
      } catch {
        if (!cancelled) {
          setCameraActive(false);
          setCameraError(
            "Camera unavailable or permission denied. You can enter the barcode digits manually below."
          );
        }
      }
    }

    void startScanner();
    return () => {
      cancelled = true;
      void stopCamera();
    };
  }, [open, matchedFood, stopCamera, lookupBarcode]);

  const computedPortion = useMemo(() => {
    if (!matchedFood) return null;
    const qty = Math.max(0.25, Math.min(20, Number(quantityText) || 1));
    const servingGrams = Math.max(5, Number(matchedFood.serving_grams) || 100);

    let totalGrams = 100;
    let quantityLabel = "100g";

    if (portionMode === "serving") {
      totalGrams = Math.round(servingGrams * qty);
      const qtyStr = Number.isInteger(qty) ? String(qty) : qty.toFixed(1);
      quantityLabel = `${qtyStr} × ${matchedFood.serving_label || `${servingGrams}g`}`;
    } else if (portionMode === "100g") {
      totalGrams = Math.round(100 * qty);
      quantityLabel = `${totalGrams}g`;
    } else {
      totalGrams = Math.max(1, Math.min(2000, Math.round(Number(customGrams) || 100)));
      quantityLabel = `${totalGrams}g`;
    }

    const factor = totalGrams / 100;
    return {
      grams: totalGrams,
      quantityLabel,
      kcal: Math.round(matchedFood.kcal_100g * factor),
      protein_g: Number((matchedFood.protein_100g * factor).toFixed(1)),
      carbs_g: Number((matchedFood.carbs_100g * factor).toFixed(1)),
      fat_g: Number((matchedFood.fat_100g * factor).toFixed(1)),
    };
  }, [matchedFood, portionMode, quantityText, customGrams]);

  async function handleAddToSlot(slot: MealSlot) {
    if (!matchedFood || !computedPortion) return;
    setSavingSlot(slot);
    try {
      const saved = await saveMealOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: logDate,
        meal_slot: slot,
        food_name: matchedFood.name,
        quantity_label: computedPortion.quantityLabel,
        kcal: computedPortion.kcal,
        protein_g: computedPortion.protein_g,
        carbs_g: computedPortion.carbs_g,
        fat_g: computedPortion.fat_g,
        trust_badge: "verified_db",
        created_at: new Date().toISOString(),
      });
      onMealAdded(saved);
      handleClose();
    } finally {
      setSavingSlot(null);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-6 sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="barcode-modal-title"
        className="dm-card no-scrollbar max-h-[90svh] w-full max-w-lg overflow-y-auto p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
              Open Food Facts India
            </p>
            <h2 id="barcode-modal-title" className="mt-0.5 text-lg font-semibold">
              Packaged Barcode Scanner
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close barcode scanner"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!matchedFood ? (
          <div className="mt-4 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]">
              <div
                id="kaizen-barcode-reader"
                className="min-h-[210px] w-full overflow-hidden"
              />
              {!cameraActive && !cameraError && (
                <div className="flex items-center justify-center gap-2 border-t border-[var(--border-card)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
                  <Camera className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Starting rear camera for barcode scan...</span>
                </div>
              )}
              {cameraError && (
                <p className="border-t border-[var(--border-card)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
                  {cameraError}
                </p>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void lookupBarcode(manualCode);
              }}
              className="space-y-2"
            >
              <label
                htmlFor="manual-barcode-input"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Or Enter Barcode Number
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="manual-barcode-input"
                    type="text"
                    inputMode="numeric"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="e.g. 8901262010023"
                    className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookingUp || !manualCode.trim()}
                  className="dm-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
                >
                  {lookingUp ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>{lookingUp ? "Finding..." : "Lookup"}</span>
                </button>
              </div>
            </form>

            {lookupError && (
              <p className="rounded-xl border border-[var(--coral)] bg-[var(--bg-page)] px-3.5 py-2.5 text-xs text-[var(--coral)]">
                {lookupError}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  lastScannedRef.current = null;
                  setMatchedFood(null);
                  setLookupError(null);
                }}
                className="text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                ← Scan another barcode
              </button>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                <CheckCircle2 className="h-3 w-3" />
                Open Food Facts
              </span>
            </div>

            <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
              <h3 className="text-base font-semibold">{matchedFood.name}</h3>
              {computedPortion && (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {computedPortion.quantityLabel} ·{" "}
                  <strong className="text-[var(--accent)]">
                    {computedPortion.kcal} kcal
                  </strong>{" "}
                  ({computedPortion.protein_g}g Protein ·{" "}
                  {computedPortion.carbs_g}g Carbs · {computedPortion.fat_g}g
                  Fat)
                </p>
              )}
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Per 100g: {matchedFood.kcal_100g} kcal ·{" "}
                {matchedFood.protein_100g}g Protein · {matchedFood.carbs_100g}g
                Carbs · {matchedFood.fat_100g}g Fat
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPortionMode("serving")}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  portionMode === "serving"
                    ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                    : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                }`}
              >
                {matchedFood.serving_label || "1 serving"}
              </button>
              <button
                type="button"
                onClick={() => setPortionMode("100g")}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  portionMode === "100g"
                    ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                    : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                }`}
              >
                100g
              </button>
              <button
                type="button"
                onClick={() => setPortionMode("custom")}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  portionMode === "custom"
                    ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                    : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
                }`}
              >
                Custom grams
              </button>
            </div>

            {portionMode === "custom" ? (
              <input
                type="number"
                min={1}
                max={2000}
                value={customGrams}
                onChange={(e) => setCustomGrams(e.target.value)}
                aria-label="Custom grams"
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
                    disabled={savingSlot !== null}
                    onClick={() => void handleAddToSlot(s.id)}
                    className="dm-btn-primary inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{savingSlot === s.id ? "Adding..." : s.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
