"use client";

import { useState } from "react";
import {
  Camera,
  Check,
  ChevronRight,
  Droplets,
  Footprints,
  Mic,
  Scale,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";

interface QuickAddSheetProps {
  open: boolean;
  onClose: () => void;
  onSearchFood: () => void;
  onAiPhotoScan: () => void;
  onVoiceAdd: () => void;
  onScanBarcode: () => void;
  onAddWater250: () => Promise<void> | void;
  onSaveWeight: (
    weightKg: number,
    confirmed?: boolean
  ) => Promise<{
    ok: boolean;
    requiresConfirmation?: boolean;
    warning?: string;
    error?: string;
  }>;
  onAddSteps: () => void;
  defaultWeightKg?: number;
}

export function QuickAddSheet({
  open,
  onClose,
  onSearchFood,
  onAiPhotoScan,
  onVoiceAdd,
  onScanBarcode,
  onAddWater250,
  onSaveWeight,
  onAddSteps,
  defaultWeightKg = 70,
}: QuickAddSheetProps) {
  const [waterBusy, setWaterBusy] = useState(false);
  const [waterDone, setWaterDone] = useState(false);

  const [weightExpanded, setWeightExpanded] = useState(false);
  const [weightInput, setWeightInput] = useState(String(defaultWeightKg));
  const [weightBusy, setWeightBusy] = useState(false);
  const [weightWarning, setWeightWarning] = useState<string | null>(null);
  const [weightStatus, setWeightStatus] = useState<string | null>(null);

  if (!open) return null;

  async function handleWaterTap() {
    if (waterBusy) return;
    setWaterBusy(true);
    try {
      await onAddWater250();
      setWaterDone(true);
      setTimeout(() => {
        setWaterDone(false);
      }, 1500);
    } finally {
      setWaterBusy(false);
    }
  }

  async function submitWeight(confirmed = false) {
    const val = Number(weightInput);
    if (!Number.isFinite(val) || val < 30 || val > 250) {
      setWeightStatus("Enter a weight between 30 and 250 kg.");
      return;
    }
    setWeightBusy(true);
    setWeightStatus(null);
    setWeightWarning(null);
    try {
      const res = await onSaveWeight(Number(val.toFixed(1)), confirmed);
      if (res.requiresConfirmation) {
        setWeightWarning(res.warning || "Large weight change detected.");
        return;
      }
      if (!res.ok) {
        setWeightStatus(res.error || "Could not save weight.");
        return;
      }
      setWeightStatus("Weight saved ✓");
      setTimeout(() => {
        setWeightExpanded(false);
        setWeightStatus(null);
        onClose();
      }, 900);
    } finally {
      setWeightBusy(false);
    }
  }

  const tiles = [
    {
      label: "Search Food",
      sub: "Katori, roti & dishes",
      icon: Search,
      onClick: () => {
        onClose();
        onSearchFood();
      },
    },
    {
      label: "AI Photo Scan",
      sub: "Snap meal or steps",
      icon: Camera,
      onClick: () => {
        onClose();
        onAiPhotoScan();
      },
    },
    {
      label: "Voice Add",
      sub: "Hindi, Hinglish & EN",
      icon: Mic,
      onClick: () => {
        onClose();
        onVoiceAdd();
      },
    },
    {
      label: "Scan Barcode",
      sub: "Packaged & whey",
      icon: ScanBarcode,
      onClick: () => {
        onClose();
        onScanBarcode();
      },
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-2 pb-4 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-title"
        className="dm-card no-scrollbar max-h-[90svh] w-full max-w-md overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
              1-Tap Log
            </p>
            <h2 id="quick-add-title" className="text-lg font-bold">
              Quick Add
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Add"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Top 2x2 Action Tiles */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {tiles.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.label}
                type="button"
                onClick={t.onClick}
                className="flex flex-col items-start gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/90 p-3.5 text-left transition-colors hover:border-[var(--accent)]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold">{t.label}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{t.sub}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom 3 Clean 1-Tap Rows */}
        <div className="mt-4 divide-y divide-[var(--border-card)] overflow-hidden rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/80">
          <button
            type="button"
            disabled={waterBusy}
            onClick={() => void handleWaterTap()}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-60"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-[#22D3EE]">
                <Droplets className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold">+250ml Water</span>
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#22D3EE]">
              {waterDone ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Added</span>
                </>
              ) : (
                <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
              )}
            </span>
          </button>

          <div className="px-4 py-3">
            <button
              type="button"
              onClick={() => setWeightExpanded((p) => !p)}
              className="flex w-full items-center justify-between gap-3 text-left"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
                  <Scale className="h-4 w-4" />
                </span>
                <span className="text-sm font-semibold">Log Weight</span>
              </span>
              <ChevronRight
                className={`h-4 w-4 text-[var(--text-muted)] transition-transform ${
                  weightExpanded ? "rotate-90" : ""
                }`}
              />
            </button>

            {weightExpanded && (
              <div className="mt-3 space-y-2 border-t border-[var(--border-card)] pt-3">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min={30}
                    max={250}
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    aria-label="Weight in kg"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-sm font-semibold focus:border-[var(--accent)] focus:outline-none"
                  />
                  <span className="text-xs font-semibold text-[var(--text-muted)]">
                    kg
                  </span>
                  <button
                    type="button"
                    disabled={weightBusy}
                    onClick={() => void submitWeight(false)}
                    className="dm-btn-primary rounded-xl px-4 py-2 text-xs"
                  >
                    {weightBusy ? "..." : "Save"}
                  </button>
                </div>
                {weightStatus && (
                  <p className="text-xs font-medium text-[var(--accent)]">
                    {weightStatus}
                  </p>
                )}
                {weightWarning && (
                  <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs">
                    <p className="text-amber-400">{weightWarning}</p>
                    <button
                      type="button"
                      disabled={weightBusy}
                      onClick={() => void submitWeight(true)}
                      className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-black"
                    >
                      Confirm Anyway
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onAddSteps();
            }}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-elevated)]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <Footprints className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold">
                Add Steps / Live Walk
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
          </button>
        </div>
      </div>
    </div>
  );
}
