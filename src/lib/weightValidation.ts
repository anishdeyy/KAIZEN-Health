export interface WeightValidationResult {
  validBounds: boolean;
  requiresConfirmation: boolean;
  error?: string;
  warning?: string;
}

export function validateWeightInput(params: {
  newWeightKg: number;
  lastWeightKg?: number | null;
  daysSinceLastLog?: number | null;
}): WeightValidationResult {
  const { newWeightKg, lastWeightKg, daysSinceLastLog } = params;

  if (!Number.isFinite(newWeightKg) || newWeightKg < 30 || newWeightKg > 250) {
    return {
      validBounds: false,
      requiresConfirmation: false,
      error: "Weight must be between 30 kg and 250 kg.",
    };
  }

  if (
    typeof lastWeightKg === "number" &&
    Number.isFinite(lastWeightKg) &&
    lastWeightKg > 0
  ) {
    const delta = Number((newWeightKg - lastWeightKg).toFixed(1));
    const absDelta = Math.abs(delta);
    const days =
      typeof daysSinceLastLog === "number" && Number.isFinite(daysSinceLastLog)
        ? Math.max(1, Math.round(daysSinceLastLog))
        : 1;

    if ((days <= 1 && absDelta > 2.5) || (days <= 7 && absDelta > 5)) {
      const sign = delta > 0 ? "+" : "";
      const dayLabel = days === 1 ? "1 day" : `${days} days`;
      return {
        validBounds: true,
        requiresConfirmation: true,
        warning: `Unusual change: ${lastWeightKg} kg → ${newWeightKg} kg (${sign}${delta.toFixed(
          1
        )} kg in ${dayLabel}). Possible typo? Confirm only if accurate.`,
      };
    }
  }

  return {
    validBounds: true,
    requiresConfirmation: false,
  };
}
