import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verifyNutritionItem } from "@/lib/nutritionGuard";
import type { DietType } from "@/lib/nutrition";
import { checkRateLimit } from "@/lib/apiSecurity";

interface OpenFoodFactsProduct {
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  labels_tags?: string[];
  ingredients_analysis_tags?: string[];
  ingredients_text?: string;
  nutriments?: Record<string, unknown>;
}

interface OpenFoodFactsResponse {
  status?: number;
  product?: OpenFoodFactsProduct;
}

function toNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function parseServingGrams(product: OpenFoodFactsProduct): number {
  const direct = Number(product.serving_quantity);
  if (Number.isFinite(direct) && direct >= 5 && direct <= 1000) {
    return Math.round(direct);
  }
  const str = String(product.serving_size || "");
  const match = str.match(/(\d+(?:\.\d+)?)\s*(g|gm|grams?|ml)/i);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val >= 5 && val <= 1000) {
      return Math.round(val);
    }
  }
  return 100;
}

function inferDietType(product: OpenFoodFactsProduct): DietType {
  const labels = (product.labels_tags || []).join(" ").toLowerCase();
  const analysis = (product.ingredients_analysis_tags || [])
    .join(" ")
    .toLowerCase();
  const text = `${product.product_name || ""} ${
    product.ingredients_text || ""
  }`.toLowerCase();

  if (
    /(chicken|mutton|fish|prawn|shrimp|meat|beef|pork|gelatin|collagen|cod liver|fish oil|anchovy)/i.test(
      text
    ) ||
    analysis.includes("non-vegetarian")
  ) {
    return "non_veg";
  }
  if (/\b(egg|albumin|ovalbumin)\b/i.test(text)) {
    return "egg";
  }
  if (
    labels.includes("vegetarian") ||
    labels.includes("vegan") ||
    analysis.includes("vegetarian")
  ) {
    return "veg";
  }
  return "veg";
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "barcode", 30, 60_000);
    if (rateLimited) return rateLimited;

    const { searchParams } = new URL(request.url);
    const rawCode = (searchParams.get("code") || "").trim().replace(/\s+/g, "");

    if (!/^\d{8,14}$/.test(rawCode)) {
      return NextResponse.json(
        { error: "Enter a valid 8 to 14 digit barcode number." },
        { status: 400 }
      );
    }

    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${rawCode}.json`,
      {
        headers: {
          "User-Agent": "KAIZEN-Nutrition-App/1.1 (support@kaizen.fit)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: "Open Food Facts lookup failed. Please try again." },
        { status: 502 }
      );
    }

    const payload = (await res.json()) as OpenFoodFactsResponse;
    if (payload.status !== 1 || !payload.product) {
      return NextResponse.json(
        {
          error:
            "Barcode not found in Open Food Facts. Try searching by name or adding a Custom Entry.",
        },
        { status: 404 }
      );
    }

    const product = payload.product;
    const rawName = (
      product.product_name ||
      product.product_name_en ||
      product.generic_name ||
      "Packaged Food"
    ).trim();
    const brand = (product.brands || "").split(",")[0]?.trim() || "";
    const fullName =
      brand && !rawName.toLowerCase().includes(brand.toLowerCase())
        ? `${brand} ${rawName}`
        : rawName;

    const nutriments = product.nutriments || {};
    const rawKcal100 =
      toNum(nutriments["energy-kcal_100g"]) ||
      Math.round(toNum(nutriments["energy_100g"]) / 4.184);
    const rawProtein100 = toNum(nutriments["proteins_100g"]);
    const rawCarbs100 = toNum(nutriments["carbohydrates_100g"]);
    const rawFat100 = toNum(nutriments["fat_100g"]);
    const rawFiber100 = toNum(nutriments["fiber_100g"]);

    const servingGrams = parseServingGrams(product);
    const servingLabel =
      (product.serving_size || "").trim() || `1 serving (${servingGrams}g)`;

    const hasZeroMacros =
      rawKcal100 === 0 &&
      rawProtein100 === 0 &&
      rawCarbs100 === 0 &&
      rawFat100 === 0;

    let kcal100 = Math.round(rawKcal100);
    let protein100 = Number(rawProtein100.toFixed(1));
    let carbs100 = Number(rawCarbs100.toFixed(1));
    let fat100 = Number(rawFat100.toFixed(1));
    let atwaterCorrected = false;

    if (!hasZeroMacros) {
      const guarded = verifyNutritionItem({
        name: fullName,
        serving_label: "100g",
        estimated_grams: 100,
        kcal: rawKcal100,
        protein_g: rawProtein100,
        carbs_g: rawCarbs100,
        fat_g: rawFat100,
        confidence: 0.9,
      });
      kcal100 = guarded.kcal;
      protein100 = guarded.protein_g;
      carbs100 = guarded.carbs_g;
      fat100 = guarded.fat_g;
      atwaterCorrected = guarded.atwater_corrected;
    }

    const dietType = inferDietType(product);

    return NextResponse.json({
      food: {
        id: Number(rawCode.slice(-8)) || 9000000,
        barcode: rawCode,
        brand: brand || null,
        name: fullName,
        local_names: brand ? `${brand}, barcode ${rawCode}` : `barcode ${rawCode}`,
        serving_label: servingLabel,
        serving_grams: servingGrams,
        kcal_100g: kcal100,
        protein_100g: protein100,
        carbs_100g: carbs100,
        fat_100g: fat100,
        fiber_100g: Number(rawFiber100.toFixed(1)),
        diet_type: dietType,
        cuisine: "packaged",
        region: "Packaged",
        source: "Open Food Facts",
        is_core_offline: false,
        atwater_corrected: atwaterCorrected,
      },
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return NextResponse.json(
      {
        error: isTimeout
          ? "Open Food Facts timed out. Please try again."
          : "Unable to look up barcode right now.",
      },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
