"use client";

import { useState } from "react";
import { HelpCircle } from "lucide-react";

interface ProteinInfoTipProps {
  rawProteinG: number;
  usableProteinG: number;
  friendlyLabel?: string;
}

export function ProteinInfoTip({
  rawProteinG,
  usableProteinG,
  friendlyLabel,
}: ProteinInfoTipProps) {
  const [open, setOpen] = useState(false);
  const rawRounded = Math.round(Math.max(0, rawProteinG));
  const usableRounded = Math.round(Math.max(0, usableProteinG));
  const message = `${rawRounded}g total protein in food → ${usableRounded}g absorbed by your body`;

  return (
    <span className="relative inline-flex shrink-0 items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
        aria-label={message}
        title={message}
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-0 z-50 mb-1.5 w-52 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-left text-[11px] leading-snug text-[var(--text-primary)] shadow-xl sm:left-1/2 sm:w-56 sm:-translate-x-1/2"
        >
          {friendlyLabel && (
            <span className="block font-semibold text-[var(--accent)]">
              {friendlyLabel}
            </span>
          )}
          <span className="mt-0.5 block text-[var(--text-muted)]">{message}</span>
        </span>
      )}
    </span>
  );
}
