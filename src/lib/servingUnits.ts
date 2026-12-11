import type { FoodItem } from "@/lib/db";

export interface ServingUnitOption {
  id: string;
  label: string;
  grams: number | null; // null means Custom grams
}

const COUNTABLE_REGEX =
  /\b(appam|puttu|idiyappam|pesarattu|dhokla|bhatura|bhature|puri|poori|luchi|roti|phulka|chapati|chapathi|paratha|parantha|parotta|naan|kulcha|bhakri|thepla|idli|dosa|uttapam|egg|eggs|anda|omelette|omelet|samosa|kachori|cheela|chilla|vada|vadai|pakora|pakoda|momos|momo|vada pav|bread|toast|sandwich|biscuit|rusk|laddu|ladoo|barfi|burfi|peda|gulab jamun|jalebi|cutlet|tikki|scoop|banana|apple|orange|mango|guava|almonds|peanuts)\b/i;

export function isCountableFood(food: Pick<FoodItem, "name" | "serving_label">): boolean {
  const hay = `${food.name} ${food.serving_label || ""}`;
  return COUNTABLE_REGEX.test(hay);
}

/**
 * Returns category-aware serving options for a food item:
 * - Countable / Breads / Snacks: 1 small, 1 medium, 1 large, 100g, Custom grams
 * - Curries / Dal / Rice / Sabzi / Curd / Khichdi / Soup: 1 small katori (100g), 1 katori (150g), 1 bowl (250g), 100g, Custom grams
 */
export function getServingUnitOptions(food: FoodItem): ServingUnitOption[] {
  if (food.cuisine === "supplement") {
    const sg = Math.max(1, Math.round(food.serving_grams || 5));
    return [
      {
        id: "serving",
        label: food.serving_label || `1 serving (${sg}g)`,
        grams: sg,
      },
      { id: "100g", label: "100g", grams: 100 },
      { id: "custom", label: "Custom grams", grams: null },
    ];
  }

  const sg = Math.max(5, Math.round(food.serving_grams || 150));
  const labelLower = (food.serving_label || "").toLowerCase();

  if (isCountableFood(food)) {
    let smallGrams = Math.max(10, Math.round(sg * 0.7));
    let mediumGrams = sg;
    let largeGrams = Math.round(sg * 1.4);

    if (labelLower.includes("small")) {
      smallGrams = sg;
      mediumGrams = Math.round(sg * 1.6);
      largeGrams = Math.round(sg * 2.2);
    } else if (labelLower.includes("large")) {
      largeGrams = sg;
      mediumGrams = Math.max(15, Math.round(sg * 0.78));
      smallGrams = Math.max(10, Math.round(sg * 0.56));
    }

    return [
      { id: "small", label: `1 small (${smallGrams}g)`, grams: smallGrams },
      { id: "medium", label: `1 medium (${mediumGrams}g)`, grams: mediumGrams },
      { id: "large", label: `1 large (${largeGrams}g)`, grams: largeGrams },
      { id: "100g", label: "100g", grams: 100 },
      { id: "custom", label: "Custom grams", grams: null },
    ];
  }

  return [
    { id: "small_katori", label: "1 small katori (100g)", grams: 100 },
    { id: "katori", label: "1 katori (150g)", grams: 150 },
    { id: "bowl", label: "1 bowl (250g)", grams: 250 },
    { id: "100g", label: "100g", grams: 100 },
    { id: "custom", label: "Custom grams", grams: null },
  ];
}

export function getDefaultUnitId(food: FoodItem): string {
  if (food.cuisine === "supplement") return "serving";
  if (!isCountableFood(food)) return "katori";
  const labelLower = (food.serving_label || "").toLowerCase();
  if (labelLower.includes("small")) return "small";
  if (labelLower.includes("large")) return "large";
  return "medium";
}

export function computePortionMacros(
  food: FoodItem,
  unitOption: ServingUnitOption,
  quantity: number,
  customGramsValue: number
) {
  const safeQty = Math.max(0.25, Math.min(50, quantity || 1));
  const totalGrams =
    unitOption.grams === null
      ? Math.max(1, Math.round(customGramsValue || 100))
      : Math.max(1, Math.round(unitOption.grams * safeQty));

  const shortUnit = unitOption.label.replace(/\s*\([^)]*\)/, "");
  const quantityLabel =
    unitOption.grams === null
      ? `${totalGrams}g`
      : unitOption.id === "100g"
        ? `${totalGrams}g`
        : `${safeQty} × ${shortUnit} (${totalGrams}g)`;

  const factor = totalGrams / 100;
  return {
    totalGrams,
    quantityLabel,
    kcal: Math.round(food.kcal_100g * factor),
    protein_g: Number((food.protein_100g * factor).toFixed(1)),
    carbs_g: Number((food.carbs_100g * factor).toFixed(1)),
    fat_g: Number((food.fat_100g * factor).toFixed(1)),
  };
}
