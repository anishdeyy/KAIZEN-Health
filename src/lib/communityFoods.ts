import type { DietType } from "@/lib/nutrition";
import { verifyNutritionItem } from "@/lib/nutritionGuard";
import { getProteinBioavailability } from "@/lib/proteinQuality";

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

export interface ClientVerifiedFood {
  name: string;
  serving_label: string;
  serving_g: number;
  kcal: number;
  protein_g: number;
  usable_protein_g: number;
  carbs_g: number;
  fat_g: number;
  ai_corrected: boolean;
  atwater_corrected: boolean;
}

/**
 * Calls POST /api/verify-food (2-layer deterministic + Gemini gatekeeper)
 * before writing custom/scanned/voiced foods to Dexie or Supabase.
 * Falls back cleanly to local deterministic guard if offline.
 */
export async function verifyFoodViaApi(input: {
  name: string;
  serving_label?: string;
  serving_g: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  category?: string;
}): Promise<ClientVerifiedFood> {
  const localGuardFallback = (): ClientVerifiedFood => {
    const guarded = verifyNutritionItem({
      name: input.name,
      serving_label: input.serving_label || "1 serving",
      estimated_grams: input.serving_g,
      kcal: input.kcal,
      protein_g: input.protein_g,
      carbs_g: input.carbs_g,
      fat_g: input.fat_g,
    });
    const bv = getProteinBioavailability(
      guarded.name,
      input.category ?? null,
      guarded.protein_g,
      guarded.carbs_g,
      guarded.fat_g,
      guarded.kcal
    );
    return {
      name: guarded.name,
      serving_label: guarded.serving_label,
      serving_g: guarded.estimated_grams,
      kcal: guarded.kcal,
      protein_g: guarded.protein_g,
      usable_protein_g: bv.usableProteinG,
      carbs_g: guarded.carbs_g,
      fat_g: guarded.fat_g,
      ai_corrected: false,
      atwater_corrected: guarded.atwater_corrected,
    };
  };

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return localGuardFallback();
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch("/api/verify-food", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify(input),
    });
    clearTimeout(timer);

    if (!res.ok) {
      return localGuardFallback();
    }
    const data = (await res.json()) as Partial<ClientVerifiedFood> & {
      ok?: boolean;
    };
    if (!data || !data.name || !Number.isFinite(data.kcal)) {
      return localGuardFallback();
    }
    return {
      name: data.name,
      serving_label: data.serving_label || input.serving_label || "1 serving",
      serving_g: Number(data.serving_g) || input.serving_g,
      kcal: Math.round(Number(data.kcal)),
      protein_g: Number(data.protein_g) || 0,
      usable_protein_g: Number(data.usable_protein_g) || 0,
      carbs_g: Number(data.carbs_g) || 0,
      fat_g: Number(data.fat_g) || 0,
      ai_corrected: Boolean(data.ai_corrected),
      atwater_corrected: Boolean(data.atwater_corrected),
    };
  } catch {
    return localGuardFallback();
  }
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
