"use client";

import { useEffect, useState } from "react";
import { Leaf, Loader2 } from "lucide-react";

const HEALTHY_INDIAN_TIPS = [
  "Pairing dal with rice completes all essential amino acids for vegetarian muscle recovery.",
  "Measure tadka ghee or oil with a teaspoon—one unmeasured tablespoon hides ~120 kcal.",
  "Drinking 300 ml of water 15 minutes before lunch naturally reduces overeating.",
  "A 12-minute brisk walk after dinner blunts post-meal blood glucose spikes.",
  "7–8 hours of deep sleep keeps ghrelin low and makes a calorie deficit effortless.",
  "Boiled soya chunks deliver ~52g protein per 100g dry weight with almost zero fat.",
  "Swapping regular dahi for hung curd (chakka) doubles the protein per katori.",
  "Roast your paneer in a non-stick pan with 1 tsp ghee instead of deep-frying cubes.",
  "Adding 1 tbsp roasted chana or flaxseed to curd boosts satiety and fiber.",
  "If your daily fat budget is full, switch to boiled egg whites, soya, or grilled chicken breast.",
  "Plan your dinner by 5 PM—evening unplanned snacking causes most deficit breaches.",
  "Progressive overload matters: add 1 extra rep or +2.5 kg when all sets feel smooth.",
  "Eat a crunchy cucumber-tomato kachumber salad before rotis to slow carb absorption.",
  "Every 4,000 steps adds ~250 ml to your body's daily hydration needs in Indian weather.",
  "Protein at breakfast (chilla, eggs, or paneer) cuts late-evening sweet cravings.",
  "Consistency beats perfection—one high-calorie meal never undoes a solid 7-day trend.",
];

interface HealthyTipLoaderProps {
  label?: string;
  compact?: boolean;
}

export function HealthyTipLoader({
  label = "Thinking...",
  compact = false,
}: HealthyTipLoaderProps) {
  const [tipIndex, setTipIndex] = useState(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    let swapTimer: ReturnType<typeof setTimeout> | null = null;
    const interval = setInterval(() => {
      setFading(true);
      swapTimer = setTimeout(() => {
        setTipIndex((prev) => (prev + 1) % HEALTHY_INDIAN_TIPS.length);
        setFading(false);
      }, 220);
    }, 5000);

    return () => {
      clearInterval(interval);
      if (swapTimer) clearTimeout(swapTimer);
    };
  }, []);

  return (
    <div
      role="status"
      className={`rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/95 ${
        compact ? "p-3.5" : "p-4"
      }`}
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>{label}</span>
      </div>

      <div
        className={`mt-2 flex items-start gap-2 text-xs leading-relaxed text-[var(--text-muted)] transition-opacity duration-200 ${
          fading ? "opacity-0" : "opacity-100"
        }`}
      >
        <Leaf className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
        <span>{HEALTHY_INDIAN_TIPS[tipIndex]}</span>
      </div>
    </div>
  );
}
