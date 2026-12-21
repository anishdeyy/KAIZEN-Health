import type { DietType } from "@/lib/nutrition";

export interface CommunityFoodInput {
  name: string;
  serving_label: string;
  serving_grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  diet_type?: DietType;
  cuisine?: string;
}

/**
 * Non-blocking fire-and-forget call to validate & persist newly scanned/voiced/custom
 * dishes to both My Foods and the shared Community Verified foods catalog.
 */
export async function contributeFoodToCommunityDb(
  food: CommunityFoodInput
): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  try {
    await fetch("/api/foods/contribute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(food),
    });
  } catch {
    // Offline or transient error — local Dexie already has the item
  }
}
