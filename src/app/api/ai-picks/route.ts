import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import type { BanditStateJson } from "@/lib/bandit";
import type { DietType } from "@/lib/nutrition";
import { formatAiErrorMessage } from "@/lib/aiError";
import {
  checkRateLimit,
  validateFiniteNumber,
} from "@/lib/apiSecurity";
import {
  estimateCostPer10gProtein,
} from "@/lib/budgetProtein";

const MODEL_PRIORITY = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
] as const;

export interface AiMealPick {
  name: string;
  portionLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  mealSlot: "breakfast" | "lunch" | "snack" | "dinner";
  reason: string;
  costPer10gProtein?: number | null;
}

const DIET_RULES: Record<DietType, string> = {
  veg: "STRICTLY VEGETARIAN (NO eggs, chicken, fish, meat).",
  egg: "EGGETARIAN (vegetarian foods + eggs ONLY; NO chicken, fish, meat).",
  non_veg: "NON-VEGETARIAN (veg + eggs + chicken/fish allowed).",
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "ai-picks", 20, 60_000);
    if (rateLimited) return rateLimited;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY not configured." },
        { status: 500 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      remainingKcal?: number;
      remainingProteinG?: number;
      remainingCarbsG?: number;
      remainingFatG?: number;
      isTrainingDay?: boolean;
      contextHint?: string;
      excludeDishes?: string[];
      refreshNonce?: number;
    };

    const [profileRes, banditRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("diet_type, goal, adaptive_tdee, protein_target_g")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("user_bandit_state")
        .select("weights_json")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    const dietType = (profileRes.data?.diet_type as DietType) ?? "veg";
    const banditJson =
      (banditRes.data?.weights_json as BanditStateJson | null) ?? {};

    // Summarize liked vs skipped bandit arms cleanly
    const likedArms: string[] = [];
    const skippedArms: string[] = [];
    for (const [armId, w] of Object.entries(banditJson)) {
      const bias = w.b?.[0] ?? 0;
      if (bias > 0.3) likedArms.push(armId);
      else if (bias < -0.2) skippedArms.push(armId);
    }

    const remKcal = Math.max(
      150,
      Math.round(validateFiniteNumber(body.remainingKcal, 0, 10000) ?? 500)
    );
    const remProtein = Math.max(
      10,
      Math.round(validateFiniteNumber(body.remainingProteinG, 0, 500) ?? 35)
    );
    const remCarbs = Math.max(
      0,
      Math.round(validateFiniteNumber(body.remainingCarbsG, 0, 1200) ?? 50)
    );
    const remFat = Math.max(
      0,
      Math.round(validateFiniteNumber(body.remainingFatG, 0, 400) ?? 15)
    );

    const excludeList = Array.isArray(body.excludeDishes)
      ? body.excludeDishes
          .map((d) => String(d || "").trim())
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const nonce = body.refreshNonce ?? Date.now();

    const prompt = `Generate 3 fresh, practical Indian meal picks matching this exact user profile (variation seed: ${nonce}):
- Diet rule: ${DIET_RULES[dietType]}
- Remaining budget: ${remKcal} kcal, ${remProtein}g protein, ${remCarbs}g carbs, ${remFat}g fat
- Training day today: ${body.isTrainingDay ? "YES (prioritize post-workout protein + clean carbs)" : "NO"}
- Context: ${body.contextHint || "General high-protein Indian options"}
- Bandit liked patterns: ${likedArms.join(", ") || "none yet"}
- Bandit skipped patterns: ${skippedArms.join(", ") || "none yet"}
- Excluded dishes (already shown): ${excludeList.join(", ") || "none"}

CRITICAL VARIETY & BUDGET RULES:
1. NEVER repeat any dish or primary protein base listed in Excluded dishes above. Rotate across genuinely different Indian high-protein meals fitting the user's diet and remaining macros (e.g., rotate between Moong Dal Chilla, Sprouted Moong Chaat, Hung Curd / Greek Yogurt Bowl, Tofu Bhurji, Sattu Drink, Besan Chilla, Dal Soup, Skim Milk + Roasted Chana, Egg Whites/Omelette if non-veg/eggetarian, Chicken/Fish if non-veg, etc.).
2. Keep EVERY pick strictly within ${remKcal} kcal and ${remFat}g fat headroom. If remaining fat <= 10g, pick ultra-lean protein options only.
3. Use realistic Indian home portions (katori, roti, pieces, grams).`;

    const ai = new GoogleGenAI({ apiKey });
    let responseText = "";
    let lastErr: unknown = null;

    for (const model of MODEL_PRIORITY) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: {
            temperature: 0.9,
            ...(model !== "gemini-3.5-flash-lite"
              ? { thinkingConfig: { thinkingBudget: 0 } }
              : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                picks: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      portionLabel: { type: Type.STRING },
                      kcal: { type: Type.INTEGER },
                      proteinG: { type: Type.NUMBER },
                      carbsG: { type: Type.NUMBER },
                      fatG: { type: Type.NUMBER },
                      mealSlot: { type: Type.STRING },
                      reason: { type: Type.STRING },
                    },
                    required: [
                      "name",
                      "portionLabel",
                      "kcal",
                      "proteinG",
                      "carbsG",
                      "fatG",
                      "mealSlot",
                      "reason",
                    ],
                  },
                },
              },
              required: ["picks"],
            },
          },
        });
        responseText = res.text ?? "";
        if (responseText) break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!responseText) {
      return NextResponse.json(
        {
          error: formatAiErrorMessage(
            lastErr,
            "Unable to refresh AI meal picks right now."
          ),
        },
        { status: 502 }
      );
    }

    const excludeLower = new Set(excludeList.map((d) => d.toLowerCase()));
    const parsed = JSON.parse(responseText) as { picks?: AiMealPick[] };
    const filtered = (parsed.picks ?? []).filter(
      (p) => !excludeLower.has((p.name || "").trim().toLowerCase())
    );
    const sourcePicks = filtered.length > 0 ? filtered : parsed.picks ?? [];

    const picks = sourcePicks.slice(0, 3).map((p) => ({
      ...p,
      kcal: Math.max(40, Math.round(Number(p.kcal) || 0)),
      proteinG: Number(Math.max(0, Number(p.proteinG) || 0).toFixed(1)),
      carbsG: Number(Math.max(0, Number(p.carbsG) || 0).toFixed(1)),
      fatG: Number(Math.max(0, Number(p.fatG) || 0).toFixed(1)),
      costPer10gProtein: estimateCostPer10gProtein(p.name || ""),
      mealSlot: (["breakfast", "lunch", "snack", "dinner"].includes(
        p.mealSlot
      )
        ? p.mealSlot
        : "dinner") as AiMealPick["mealSlot"],
    }));

    return NextResponse.json({ picks });
  } catch (err) {
    return NextResponse.json(
      {
        error: formatAiErrorMessage(
          err,
          "Unable to refresh AI meal picks right now."
        ),
      },
      { status: 500 }
    );
  }
}
