import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit, validateBase64ImagePayload } from "@/lib/apiSecurity";
import { isBeverageFood } from "@/lib/servingUnits";
import type { DietType } from "@/lib/nutrition";

const MODEL_PRIORITY = ["gemini-3.8-flash", "gemini-3.5-flash"];
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
]);

interface RawExtractedDish {
  name?: string;
  local_names?: string;
  serving_label?: string;
  serving_grams?: number;
  kcal_100g?: number;
  protein_100g?: number;
  carbs_100g?: number;
  fat_100g?: number;
  fiber_100g?: number;
  diet_type?: string;
}

export interface ScannedMenuDish {
  name: string;
  local_names: string | null;
  aliases: string | null;
  serving_label: string;
  serving_grams: number;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number;
  diet_type: DietType;
  cuisine: string;
  source: string;
  is_core_offline: boolean;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function normalizeDietType(raw: string | undefined, dishName: string): DietType {
  const clean = String(raw || "").trim().toLowerCase();
  if (clean === "non_veg" || clean === "non-veg") return "non_veg";
  if (clean === "egg") return "egg";
  if (
    /\b(chicken|mutton|lamb|goat|fish|prawn|prawns|shrimp|crab|bhetki|vetki|pomfret|rohu|katla|ilish|keema|beef|pork|tuna|salmon|meat)\b/i.test(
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

function sanitizeExtractedDish(raw: RawExtractedDish): ScannedMenuDish | null {
  const cleanName = String(raw.name || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  if (cleanName.length < 2) return null;

  let p = clamp(Number(raw.protein_100g ?? 0), 0, 100);
  let c = clamp(Number(raw.carbs_100g ?? 0), 0, 100);
  let f = clamp(Number(raw.fat_100g ?? 0), 0, 100);
  let fib = clamp(Number(raw.fiber_100g ?? 1), 0, 45);

  const macroSum = p + c + f;
  if (macroSum > 100) {
    const scale = 100 / macroSum;
    p = Math.round(p * scale * 10) / 10;
    c = Math.round(c * scale * 10) / 10;
    f = Math.round(f * scale * 10) / 10;
    fib = Math.min(fib, c);
  } else {
    p = Math.round(p * 10) / 10;
    c = Math.round(c * 10) / 10;
    f = Math.round(f * 10) / 10;
    fib = Math.round(fib * 10) / 10;
  }

  const atwater = 4 * p + 4 * c + 9 * f + 2 * fib;
  let kcal = clamp(Number(raw.kcal_100g ?? atwater), 0, 900);
  if (!(kcal < 15 && atwater < 20)) {
    if (Math.abs(kcal - atwater) / Math.max(atwater, 1) > 0.12) {
      kcal = Math.min(900, atwater);
    }
  }
  kcal = Math.round(kcal * 10) / 10;

  let servingGrams = Math.round(clamp(Number(raw.serving_grams ?? 150), 10, 1000));
  let servingLabel = String(raw.serving_label || "1 serving").trim().slice(0, 50);

  const bev = isBeverageFood({ name: cleanName, serving_label: servingLabel });
  if (bev) {
    if (/katori|\bg\b/i.test(servingLabel) || !/\d+\s*ml/i.test(servingLabel)) {
      if (/\b(tea|chai|espresso|cutting)\b/i.test(cleanName)) {
        servingGrams = clamp(servingGrams, 80, 200);
        servingLabel = `1 cup (${servingGrams}ml)`;
      } else {
        servingGrams = clamp(servingGrams, 150, 450);
        servingLabel = `1 glass (${servingGrams}ml)`;
      }
    }
  }

  const localNames = raw.local_names
    ? String(raw.local_names).trim().slice(0, 120)
    : null;

  return {
    name: cleanName,
    local_names: localNames,
    aliases: localNames,
    serving_label: servingLabel,
    serving_grams: servingGrams,
    kcal_100g: kcal,
    protein_100g: p,
    carbs_100g: c,
    fat_100g: f,
    fiber_100g: fib,
    diet_type: normalizeDietType(raw.diet_type, cleanName),
    cuisine: "regional",
    source: "Scanned Menu",
    is_core_offline: true,
  };
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json(
        { error: "Please sign in to scan a menu." },
        { status: 401 }
      );
    }

    const rateLimited = checkRateLimit(user.id, "scan-menu", 10, 60_000);
    if (rateLimited) return rateLimited;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Menu scanner is not configured on this server." },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("image");
    if (!(file instanceof Blob)) {
      return NextResponse.json(
        { error: "Please choose a menu photo to scan." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Menu photo must be smaller than 4 MB." },
        { status: 413 }
      );
    }

    const mimeType = ALLOWED_MIME_TYPES.has(file.type) ? file.type : "image/jpeg";
    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Check = validateBase64ImagePayload(buffer.toString("base64"));
    if (!base64Check.ok) return base64Check.response;

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Read this restaurant, dhaba, cafe, or mess menu photo and extract up to 25 distinct food or drink items visible on the menu.
For each item estimate realistic standard Indian/restaurant nutrition per 100g (or per 100ml for beverages) and typical single serving weight in grams/ml:
- name: Clean English dish name (e.g., "Chicken Reshmi Kabab", "Veg Hakka Noodles", "Cold Coffee")
- local_names: Short comma-separated regional/common spelling variants if applicable
- serving_label: Realistic Indian unit, NEVER use "katori" for drinks/tea/coffee/juices or pieces like roti/momos/kabab. Examples: "1 cup (150ml)", "1 glass (250ml)", "1 plate (6 pcs)", "1 bowl (220g)", "1 piece (45g)"
- serving_grams: Integer typical single serving weight in grams (or ml for drinks)
- kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g: Realistic nutrition per 100g where kcal ≈ 4*P + 4*C + 9*F + 2*Fiber
- diet_type: strictly "veg", "egg", or "non_veg"
Skip section headings, prices, phone numbers, and duplicates.`;

    let responseText = "";
    let lastError = "";
    for (const modelName of MODEL_PRIORITY) {
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64Check.data } },
              ],
            },
          ],
          config: {
            temperature: 0.2,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                dishes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      local_names: { type: Type.STRING },
                      serving_label: { type: Type.STRING },
                      serving_grams: { type: Type.NUMBER },
                      kcal_100g: { type: Type.NUMBER },
                      protein_100g: { type: Type.NUMBER },
                      carbs_100g: { type: Type.NUMBER },
                      fat_100g: { type: Type.NUMBER },
                      fiber_100g: { type: Type.NUMBER },
                      diet_type: { type: Type.STRING },
                    },
                    required: [
                      "name",
                      "serving_label",
                      "serving_grams",
                      "kcal_100g",
                      "protein_100g",
                      "carbs_100g",
                      "fat_100g",
                      "diet_type",
                    ],
                  },
                },
              },
              required: ["dishes"],
            },
          },
        });
        responseText = res.text || "";
        if (responseText) break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Vision request failed";
      }
    }

    if (!responseText) {
      return NextResponse.json(
        { error: lastError || "Could not read dishes from that photo." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(responseText) as { dishes?: RawExtractedDish[] };
    const seenLocal = new Set<string>();
    const validated: ScannedMenuDish[] = [];
    for (const raw of (parsed.dishes || []).slice(0, 25)) {
      const clean = sanitizeExtractedDish(raw);
      if (!clean) continue;
      const key = clean.name.toLowerCase();
      if (seenLocal.has(key)) continue;
      seenLocal.add(key);
      validated.push(clean);
    }

    if (validated.length === 0) {
      return NextResponse.json(
        { error: "No clear menu items were found in that photo." },
        { status: 422 }
      );
    }

    // Deduplicate against public.foods and existing user_custom_foods
    const [{ data: globalMatches }, { data: existingCustom, error: customCheckErr }] =
      await Promise.all([
        supabase
          .from("foods")
          .select("name")
          .in(
            "name",
            validated.map((d) => d.name)
          ),
        supabase
          .from("user_custom_foods")
          .select("name")
          .eq("user_id", user.id),
      ]);

    const existingNames = new Set<string>();
    for (const r of globalMatches || []) {
      existingNames.add(String(r.name).toLowerCase());
    }
    if (!customCheckErr) {
      for (const r of existingCustom || []) {
        existingNames.add(String(r.name).toLowerCase());
      }
    }

    const toInsert = validated.filter(
      (d) => !existingNames.has(d.name.toLowerCase())
    );

    if (!customCheckErr && toInsert.length > 0) {
      await supabase.from("user_custom_foods").insert(
        toInsert.map((d) => ({
          user_id: user.id,
          name: d.name,
          local_names: d.local_names,
          aliases: d.aliases,
          serving_label: d.serving_label,
          serving_grams: d.serving_grams,
          kcal_100g: d.kcal_100g,
          protein_100g: d.protein_100g,
          carbs_100g: d.carbs_100g,
          fat_100g: d.fat_100g,
          fiber_100g: d.fiber_100g,
          diet_type: d.diet_type,
          cuisine: d.cuisine,
          source: d.source,
        }))
      );
    }

    return NextResponse.json({
      ok: true,
      addedCount: toInsert.length > 0 ? toInsert.length : validated.length,
      dishes: validated,
    });
  } catch (err) {
    console.error("scan-menu error:", err);
    return NextResponse.json(
      { error: "Could not process the menu photo. Please try a clearer image." },
      { status: 500 }
    );
  }
}
