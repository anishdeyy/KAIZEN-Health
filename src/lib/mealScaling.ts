export interface ScalableMeal {
  quantity_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export type MealScaleResult<T extends ScalableMeal> =
  | { action: "delete" }
  | { action: "update"; updatedMeal: T };

/**
 * Proportionally increments or decrements an already-logged meal item's serving count
 * and macros. Decrementing to 0 signals deletion.
 */
export function scaleLoggedMeal<T extends ScalableMeal>(
  meal: T,
  delta: -1 | 1
): MealScaleResult<T> {
  const rawLabel = (meal.quantity_label || "1 serving").trim();
  let curCount = 1;
  let unitBody = rawLabel;
  let useTimesSeparator = false;

  const timesMatch = rawLabel.match(/^(\d+(?:\.\d+)?)\s*[×x]\s*(.+)$/i);
  if (timesMatch) {
    curCount = Math.max(0.5, Number(timesMatch[1]) || 1);
    unitBody = timesMatch[2].trim();
    useTimesSeparator = true;
  } else {
    const leadingMatch = rawLabel.match(
      /^(\d+(?:\.\d+)?)\s+(?!g\b|ml\b|kcal\b)(.+)$/i
    );
    if (leadingMatch) {
      curCount = Math.max(0.5, Number(leadingMatch[1]) || 1);
      unitBody = leadingMatch[2].trim();
    }
  }

  const nextCount = Math.round((curCount + delta) * 10) / 10;
  if (nextCount <= 0) {
    return { action: "delete" };
  }

  const factor = nextCount / curCount;

  // Proportionally scale parenthesized weight/volume like "(40g)" or "(150ml)"
  const scaledBody = unitBody.replace(
    /\((\d+(?:\.\d+)?)\s*(g|ml)\)/i,
    (_m, numStr: string, unit: string) => {
      const scaledNum = Math.round((Number(numStr) || 0) * factor);
      return scaledNum > 0 ? `(${scaledNum}${unit})` : _m;
    }
  );

  const countText = Number.isInteger(nextCount)
    ? String(nextCount)
    : nextCount.toFixed(1);
  const nextLabel = useTimesSeparator
    ? `${countText} × ${scaledBody}`
    : `${countText} ${scaledBody}`;

  return {
    action: "update",
    updatedMeal: {
      ...meal,
      quantity_label: nextLabel,
      kcal: Math.max(0, Math.round(Number(meal.kcal || 0) * factor)),
      protein_g:
        Math.round(Math.max(0, Number(meal.protein_g || 0) * factor) * 10) / 10,
      carbs_g:
        Math.round(Math.max(0, Number(meal.carbs_g || 0) * factor) * 10) / 10,
      fat_g:
        Math.round(Math.max(0, Number(meal.fat_g || 0) * factor) * 10) / 10,
    },
  };
}
