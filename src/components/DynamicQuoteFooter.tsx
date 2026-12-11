"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  FITNESS_QUOTES,
  QUOTE_CATEGORY_LABELS,
  type FitnessQuote,
  type QuoteCategory,
} from "@/data/fitnessQuotes";
import { useThemeMode } from "@/components/ThemeToggle";

export type QuotePageContext =
  | "home"
  | "diary"
  | "workouts"
  | "coach"
  | "progress";

interface DynamicQuoteFooterProps {
  pageContext?: QuotePageContext;
  compact?: boolean;
}

function getPreferredCategories(
  pageContext: QuotePageContext | undefined,
  hour: number
): QuoteCategory[] | null {
  switch (pageContext) {
    case "workouts":
      return ["strength", "bodybuilding", "grit"];
    case "diary":
      return ["nutrition", "consistency", "fat_loss"];
    case "progress":
      return ["consistency", "icons", "mindset"];
    case "coach":
      return ["mindset", "nutrition", "consistency"];
    case "home":
      return hour < 10 ? ["morning", "consistency", "strength"] : null;
    default:
      return null;
  }
}

export function DynamicQuoteFooter({
  pageContext = "home",
  compact = false,
}: DynamicQuoteFooterProps) {
  const theme = useThemeMode();
  const isLight = theme === "light";
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [fading, setFading] = useState(false);

  const pool: FitnessQuote[] = useMemo(() => {
    const hour = typeof window !== "undefined" ? new Date().getHours() : 12;
    const preferred = getPreferredCategories(pageContext, hour);
    if (!preferred) return FITNESS_QUOTES;
    const priority = FITNESS_QUOTES.filter((q) =>
      preferred.includes(q.category)
    );
    const rest = FITNESS_QUOTES.filter((q) => !preferred.includes(q.category));
    return [...priority, ...rest];
  }, [pageContext]);

  useEffect(() => {
    const interval = setInterval(() => {
      setFading(true);
      setTimeout(() => {
        setQuoteIdx((prev) => (prev + 1) % pool.length);
        setFading(false);
      }, 250);
    }, 7000);
    return () => clearInterval(interval);
  }, [pool.length]);

  const active = pool[quoteIdx % pool.length] ?? FITNESS_QUOTES[0];

  function handleNext() {
    setFading(true);
    setTimeout(() => {
      setQuoteIdx((prev) => (prev + 1) % pool.length);
      setFading(false);
    }, 180);
  }

  return (
    <footer
      className={`rounded-3xl border backdrop-blur-md transition-colors ${
        isLight
          ? "border-[#DDD2BF] bg-white/88 text-[#14213D]"
          : "border-[#232327] bg-[#141416]/90 text-white"
      } ${compact ? "px-4 py-3" : "mt-6 px-5 py-4 sm:px-6 sm:py-5"}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] ${
            isLight
              ? "bg-[#FF6B5B]/15 text-[#FF6B5B]"
              : "bg-[#C6F432]/15 text-[#C6F432]"
          }`}
        >
          DAILY FUEL · {QUOTE_CATEGORY_LABELS[active.category]}
        </span>

        <button
          type="button"
          onClick={handleNext}
          aria-label="Next quote"
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            isLight
              ? "border-[#DDD2BF] text-[#52607A] hover:border-[#FF6B5B] hover:text-[#14213D]"
              : "border-[#232327] text-[#9CA3AF] hover:border-[#C6F432] hover:text-white"
          }`}
        >
          <RefreshCw className="h-3 w-3" />
          <span>Next</span>
        </button>
      </div>

      <div
        className={`mt-2.5 transition-opacity duration-500 ${
          fading ? "opacity-0" : "opacity-100"
        }`}
      >
        <blockquote
          className={`font-serif italic leading-snug ${
            compact ? "text-sm" : "text-base sm:text-lg"
          }`}
        >
          &ldquo;{active.text}&rdquo;
        </blockquote>
        {active.author && (
          <p className="mt-1 text-xs font-medium text-[var(--text-muted)]">
            — {active.author}
          </p>
        )}
      </div>

      {!compact && (
        <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
          Stay consistent — every rep, meal, and glass of water compounds.
        </p>
      )}
    </footer>
  );
}
