"use client";

import { useState } from "react";
import { Check, Plus, RotateCcw } from "lucide-react";
import { PawCoinIcon } from "@/components/PawCoinIcon";

interface DemoMeal {
  id: string;
  name: string;
  portion: string;
  kcal: number;
  protein: number;
}

const DEMO_MEALS: DemoMeal[] = [
  {
    id: "roti-dal",
    name: "2 Rotis + Dal Tadka",
    portion: "1 katori · 2 rotis",
    kcal: 340,
    protein: 14,
  },
  {
    id: "egg-bhurji",
    name: "3-Egg Bhurji + Toast",
    portion: "3 eggs · 2 slices",
    kcal: 385,
    protein: 26,
  },
  {
    id: "paneer-bowl",
    name: "Paneer Bowl",
    portion: "150g paneer · veggies",
    kcal: 410,
    protein: 28,
  },
  {
    id: "masala-dosa",
    name: "Masala Dosa",
    portion: "1 crisp dosa + sambar",
    kcal: 320,
    protein: 8,
  },
];

const DAILY_KCAL_GOAL = 1980;
const DAILY_PROTEIN_GOAL = 120;

export function LandingInteractiveDemo() {
  const [selectedIds, setSelectedIds] = useState<string[]>(["roti-dal"]);

  const selectedMeals = DEMO_MEALS.filter((m) => selectedIds.includes(m.id));
  const totalKcal = selectedMeals.reduce((sum, m) => sum + m.kcal, 0);
  const totalProtein = selectedMeals.reduce((sum, m) => sum + m.protein, 0);

  const kcalPct = Math.min(100, Math.round((totalKcal / DAILY_KCAL_GOAL) * 100));
  const proteinPct = Math.min(
    100,
    Math.round((totalProtein / DAILY_PROTEIN_GOAL) * 100)
  );
  const kcalRemaining = Math.max(0, DAILY_KCAL_GOAL - totalKcal);

  const streakCount = selectedMeals.length > 0 ? 1 : 0;
  const pawCoins =
    selectedMeals.length * 10 + (totalProtein >= 50 ? 10 : 0);

  function toggleMeal(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  return (
    <div className="dm-card flex flex-col justify-between p-5 shadow-xl sm:p-6">
      {/* Top Status Bar: Try It Live + Streak & Paw Coins */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
              Try It Live · Tap Any Meal
            </span>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              See your calories, protein, streak &amp; coins update instantly.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold tabular-nums transition-all duration-300 ${
                streakCount > 0
                  ? "border-[var(--accent)]/50 bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
              }`}
            >
              <span aria-hidden="true">🔥</span>
              <span>{streakCount}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold tabular-nums transition-all duration-300 ${
                pawCoins > 0
                  ? "border-amber-400/50 bg-amber-500/10 text-amber-400"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
              }`}
            >
              <PawCoinIcon size={15} />
              <span>+{pawCoins}</span>
            </span>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              disabled={selectedIds.length === 0}
              aria-label="Reset interactive demo"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Live Calories & Protein Bars */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-3.5 sm:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                Calories
              </span>
              <span className="font-bold tabular-nums text-[var(--text-primary)]">
                {totalKcal.toLocaleString("en-IN")}{" "}
                <span className="font-normal text-[var(--text-muted)]">
                  / {DAILY_KCAL_GOAL.toLocaleString("en-IN")}
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border-card)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-500 ease-out"
                style={{ width: `${kcalPct}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              {kcalRemaining.toLocaleString("en-IN")} kcal remaining today
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                Protein
              </span>
              <span className="font-bold tabular-nums text-[var(--accent)]">
                {totalProtein}g{" "}
                <span className="font-normal text-[var(--text-muted)]">
                  / {DAILY_PROTEIN_GOAL}g
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border-card)]">
              <div
                className="h-full rounded-full bg-[#22D3EE] transition-all duration-500 ease-out"
                style={{ width: `${proteinPct}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              {totalProtein >= 50
                ? "Great protein boost (+10 bonus coins!)"
                : `${Math.max(0, DAILY_PROTEIN_GOAL - totalProtein)}g to daily goal`}
            </p>
          </div>
        </div>
      </div>

      {/* 4 Tappable Everyday Meal Pills */}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {DEMO_MEALS.map((meal) => {
          const active = selectedIds.includes(meal.id);
          return (
            <button
              key={meal.id}
              type="button"
              onClick={() => toggleMeal(meal.id)}
              aria-pressed={active}
              className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left transition-all duration-200 ${
                active
                  ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--accent)]/60"
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                  {meal.name}
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {meal.kcal} kcal · {meal.protein}g protein
                </p>
              </div>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                  active
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                }`}
              >
                {active ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
