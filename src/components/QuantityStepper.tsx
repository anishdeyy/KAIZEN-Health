"use client";

import { Minus, Plus } from "lucide-react";

interface QuantityStepperProps {
  quantityText: string;
  onChange: (nextText: string) => void;
}

const QUICK_QUANTITIES = ["1", "2", "3", "4", "6"];

export function QuantityStepper({
  quantityText,
  onChange,
}: QuantityStepperProps) {
  const current = Number(quantityText);
  const safeVal = Number.isFinite(current) && current > 0 ? current : 1;

  function handleStep(delta: number) {
    const stepSize = safeVal <= 1 && delta < 0 ? 0.5 : 1;
    const next = Math.max(
      0.25,
      Math.min(50, Number((safeVal + (delta > 0 ? 1 : -stepSize)).toFixed(2)))
    );
    onChange(String(next));
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Quantity
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleStep(-1)}
            aria-label="Decrease quantity"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <input
            type="number"
            min={0.25}
            max={50}
            step="0.25"
            aria-label="Quantity"
            value={quantityText}
            onChange={(e) => onChange(e.target.value)}
            className="w-20 rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] py-2 text-center text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />

          <button
            type="button"
            onClick={() => handleStep(1)}
            aria-label="Increase quantity"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {QUICK_QUANTITIES.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onChange(q)}
            className={`rounded-xl border py-1.5 text-xs font-semibold transition-colors ${
              quantityText === q
                ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}
