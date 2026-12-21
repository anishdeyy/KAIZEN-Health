import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/apiSecurity";
import { verifyNutritionItem } from "@/lib/nutritionGuard";
import type { DietType } from "@/lib/nutrition";

function sanitizeText(raw: unknown, maxLen = 100): string {
  return String(raw || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function inferDietType(raw: unknown, dishName: string): DietType {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "non_veg" || s === "egg" || s === "veg") return s;
  if (
    /\b(chicken|mutton|lamb|goat|fish|prawn|prawns|shrimp|crab|bhetki|rohu|katla|keema|meat|beef|pork|tuna|salmon)\b/i.test(
      dishName
    )
  ) {
    return "non_veg";
  }
  if (/\b(egg|eggs|anda|omelette|omlet|bhurji)\b/i.test(dishName)) {
    return "egg";
  }
  return "veg";
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "contribute-food", 25, 60_000);
    if (rateLimited) return rateLimited;

    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      serving_label?: string;
      serving_grams?: number;
      kcal?: number;
      protein_g?: number;
      carbs_g?: number;
      fat_g?: number;
      diet_type?: string;
      cuisine?: string;
    };

    const cleanName = sanitizeText(body.name, 100);
    if (cleanName.length < 2) {
      return NextResponse.json(
        { error: "Dish name must be at least 2 characters." },
        { status: 400 }
      );
    }

    const servingLabel = sanitizeText(body.serving_label || "1 serving", 50) || "1 serving";
    const grams = Math.max(10, Math.min(1500, Math.round(Number(body.serving_grams) || 100)));

    // Run 5-layer nutrition guard to clamp Atwater drift & bounds before public write
    const verified = verifyNutritionItem({
      name: cleanName,
      serving_label: servingLabel,
      estimated_grams: grams,
      kcal: Number(body.kcal) || 0,
      protein_g: Number(body.protein_g) || 0,
      carbs_g: Number(body.carbs_g) || 0,
      fat_g: Number(body.fat_g) || 0,
    });

    const scale = 100 / Math.max(10, verified.estimated_grams);
    let p100 = Math.round(verified.protein_g * scale * 10) / 10;
    let c100 = Math.round(verified.carbs_g * scale * 10) / 10;
    let f100 = Math.round(verified.fat_g * scale * 10) / 10;
    const sum100 = p100 + c100 + f100;
    if (sum100 > 100) {
      const norm = 100 / sum100;
      p100 = Math.round(p100 * norm * 10) / 10;
      c100 = Math.round(c100 * norm * 10) / 10;
      f100 = Math.round(f100 * norm * 10) / 10;
    }
    const kcal100 = Math.min(
      900,
      Math.round((verified.kcal * scale) * 10) / 10
    );
    const dietType = inferDietType(body.diet_type, verified.name);
    const cuisine = sanitizeText(body.cuisine || "indian", 30) || "indian";

    // Check if already in public.foods (case-insensitive)
    const { data: existingGlobal } = await supabase
      .from("foods")
      .select("id")
      .ilike("name", verified.name)
      .limit(1);

    let foodId: number | null =
      existingGlobal && existingGlobal.length > 0
        ? Number(existingGlobal[0].id)
        : null;
    let contributedPublic = false;

    if (foodId === null) {
      const { data: rpcId, error: rpcErr } = await supabase.rpc(
        "contribute_verified_food",
        {
          p_name: verified.name,
          p_local_names: verified.name.toLowerCase(),
          p_aliases: verified.name.toLowerCase(),
          p_serving_label: verified.serving_label,
          p_serving_grams: verified.estimated_grams,
          p_kcal_100g: kcal100,
          p_protein_100g: p100,
          p_carbs_100g: c100,
          p_fat_100g: f100,
          p_fiber_100g: 0,
          p_diet_type: dietType,
          p_cuisine: cuisine,
          p_region: "Pan-India",
        }
      );
      if (!rpcErr && rpcId != null) {
        foodId = Number(rpcId);
        contributedPublic = true;
      }
    }

    // Also store in caller's private user_custom_foods (strictly bound to user.id)
    await supabase
      .from("user_custom_foods")
      .insert({
        user_id: user.id,
        name: verified.name,
        local_names: verified.name.toLowerCase(),
        aliases: verified.name.toLowerCase(),
        serving_label: verified.serving_label,
        serving_grams: verified.estimated_grams,
        kcal_100g: kcal100,
        protein_100g: p100,
        carbs_100g: c100,
        fat_100g: f100,
        fiber_100g: 0,
        diet_type: dietType,
        cuisine,
        source: contributedPublic ? "Community Verified" : "My Food",
      })
      .then(() => undefined, () => undefined);

    return NextResponse.json({
      ok: true,
      foodId,
      contributedPublic,
      name: verified.name,
    });
  } catch (err) {
    console.error("contribute food error:", err);
    return NextResponse.json(
      { error: "Unable to save food contribution right now." },
      { status: 500 }
    );
  }
}
