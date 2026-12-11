import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import {
  computeNutritionTargets,
  computeStepBurn,
  computeWaterTargetMl,
  type UserProfileRecord,
} from "@/lib/nutrition";

import { formatAiErrorMessage } from "@/lib/aiError";
import { verifyNutritionItem } from "@/lib/nutritionGuard";
import { getBudgetPromptGuide } from "@/lib/budgetProtein";

const TEXT_MODEL_PRIORITY = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
] as const;

const VISION_MODEL_PRIORITY = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
] as const;

type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

function normalizeMealSlot(raw?: string): MealSlot {
  const s = (raw || "").toLowerCase().trim();
  if (s === "breakfast" || s === "lunch" || s === "snack" || s === "dinner") {
    return s;
  }
  const hourIST = new Date(Date.now() + 5.5 * 3600_000).getUTCHours();
  if (hourIST < 11) return "breakfast";
  if (hourIST < 16) return "lunch";
  if (hourIST < 19) return "snack";
  return "dinner";
}

function getISTDateOffset(daysOffset: number): string {
  const date = new Date(Date.now() + daysOffset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(date);
}

const DIET_INSTRUCTION: Record<UserProfileRecord["diet_type"], string> = {
  veg: "STRICTLY VEGETARIAN: NEVER suggest eggs, omelette, chicken, fish, seafood, or meat. Recommend only vegetarian Indian foods (paneer, dal, soya chunks, curd, Greek yogurt, sprouted moong, chana, whey, tofu, milk).",
  egg: "EGGETARIAN: Vegetarian foods + whole eggs & egg whites ONLY. NEVER suggest chicken, mutton, fish, or seafood.",
  non_veg:
    "NON-VEGETARIAN: Can recommend Indian vegetarian staples, eggs, chicken breast, tandoori chicken, fish, and lean meats.",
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

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 500 }
      );
    }

    const body = (await request.json()) as {
      message?: string;
      imageBase64?: string;
      mimeType?: string;
      budgetMode?: boolean;
    };
    const rawMsg = (body.message || "").trim();
    const imageBase64 =
      typeof body.imageBase64 === "string" && body.imageBase64.length > 0
        ? body.imageBase64
        : null;
    const mimeType =
      typeof body.mimeType === "string" && body.mimeType.startsWith("image/")
        ? body.mimeType
        : "image/jpeg";

    const userMessage =
      rawMsg || (imageBase64 ? "Identify this food photo and its macros." : "");
    if (!userMessage) {
      return NextResponse.json(
        { error: "Message cannot be empty." },
        { status: 400 }
      );
    }

    const todayDate = getISTDateOffset(0);
    const sevenDaysAgo = getISTDateOffset(-6);

    // 3-Tier Private Context (strictly scoped by RLS + user.id)
    const [profileRes, mealsRes, memoryRes, workoutsRes] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "user_id, full_name, gender, age, height_cm, weight_kg, diet_type, goal, baseline_steps, adaptive_tdee, protein_target_g, training_env"
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("meal_logs")
        .select(
          "log_date, meal_slot, food_name, quantity_label, kcal, protein_g, carbs_g, fat_g"
        )
        .eq("user_id", user.id)
        .gte("log_date", sevenDaysAgo)
        .order("log_date", { ascending: true }),
      supabase
        .from("user_memory")
        .select("summary")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("workout_logs")
        .select(
          "log_date, exercise_name, muscle_group, sets, reps, weight_kg, estimated_kcal"
        )
        .eq("user_id", user.id)
        .gte("log_date", sevenDaysAgo)
        .order("log_date", { ascending: true }),
    ]);

    let recentHistoryRows: Array<{ role: string; content: string }> = [];
    const historyWithArchive = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("user_id", user.id)
      .eq("is_archived", false)
      .order("created_at", { ascending: false })
      .limit(8);

    if (historyWithArchive.error) {
      const historyFallback = await supabase
        .from("chat_messages")
        .select("role, content")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(8);
      recentHistoryRows = historyFallback.data ?? [];
    } else {
      recentHistoryRows = historyWithArchive.data ?? [];
    }

    let stepRows: Array<{
      log_date: string;
      steps: number;
      water_ml?: number | null;
    }> = [];
    const stepWithWater = await supabase
      .from("step_logs")
      .select("log_date, steps, water_ml")
      .eq("user_id", user.id)
      .gte("log_date", sevenDaysAgo)
      .order("log_date", { ascending: true });

    if (stepWithWater.error) {
      const stepFallback = await supabase
        .from("step_logs")
        .select("log_date, steps")
        .eq("user_id", user.id)
        .gte("log_date", sevenDaysAgo)
        .order("log_date", { ascending: true });
      stepRows = stepFallback.data ?? [];
    } else {
      stepRows = stepWithWater.data ?? [];
    }

    const profile = profileRes.data as UserProfileRecord | null;
    if (!profile) {
      return NextResponse.json(
        { error: "Complete onboarding profile first." },
        { status: 400 }
      );
    }

    const meals = mealsRes.data ?? [];
    const memorySummary = memoryRes.data?.summary || "";
    const recentHistory = recentHistoryRows.reverse();

    const dailyTotals = new Map<
      string,
      { kcal: number; protein: number; carbs: number; fat: number; items: string[] }
    >();
    for (const m of meals) {
      const existing = dailyTotals.get(m.log_date) ?? {
        kcal: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        items: [],
      };
      existing.kcal += Number(m.kcal || 0);
      existing.protein += Number(m.protein_g || 0);
      existing.carbs += Number(m.carbs_g || 0);
      existing.fat += Number(m.fat_g || 0);
      existing.items.push(
        `${m.meal_slot}: ${m.food_name} (${m.quantity_label || "1 serving"}, ${Math.round(
          Number(m.kcal)
        )} kcal, ${Math.round(Number(m.protein_g))}g P, ${Math.round(
          Number(m.fat_g)
        )}g F)`
      );
      dailyTotals.set(m.log_date, existing);
    }

    const workouts = workoutsRes.error ? [] : workoutsRes.data ?? [];
    const workoutDailyMap = new Map<
      string,
      {
        sets: number;
        volumeKg: number;
        burnKcal: number;
        muscles: Set<string>;
        items: string[];
      }
    >();
    for (const w of workouts) {
      const entry = workoutDailyMap.get(w.log_date) ?? {
        sets: 0,
        volumeKg: 0,
        burnKcal: 0,
        muscles: new Set<string>(),
        items: [],
      };
      const sets = Number(w.sets || 0);
      const reps = Number(w.reps || 0);
      const wt = Number(w.weight_kg || 0);
      entry.sets += sets;
      entry.volumeKg += sets * reps * wt;
      entry.burnKcal += Number(w.estimated_kcal || 0);
      if (w.muscle_group) entry.muscles.add(w.muscle_group);
      entry.items.push(
        `${w.exercise_name} (${sets}x${reps}${wt > 0 ? ` @ ${wt}kg` : " BW"}, ${w.muscle_group})`
      );
      workoutDailyMap.set(w.log_date, entry);
    }

    const stepMap = new Map(stepRows.map((s) => [s.log_date, s]));
    const todayMealStats = dailyTotals.get(todayDate) ?? {
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      items: [],
    };
    const todayWorkoutStats = workoutDailyMap.get(todayDate) ?? {
      sets: 0,
      volumeKg: 0,
      burnKcal: 0,
      muscles: new Set<string>(),
      items: [],
    };
    const todayStepRow = stepMap.get(todayDate);
    const todaySteps = todayStepRow?.steps ?? 0;
    const todayWaterMl = Number(todayStepRow?.water_ml ?? 0);

    const weightKg = Number(profile.weight_kg) || 70;
    const targets = computeNutritionTargets({
      gender: profile.gender,
      age: profile.age,
      heightCm: Number(profile.height_cm),
      weightKg,
      baselineSteps: profile.baseline_steps,
      goal: profile.goal,
      dietType: profile.diet_type,
    });

    const waterTargetMl = computeWaterTargetMl(
      weightKg,
      todaySteps,
      todayWorkoutStats.sets > 0
    );
    const todayStepBurn = computeStepBurn(weightKg, todaySteps);
    const todayWorkoutBurn = Math.round(todayWorkoutStats.burnKcal);
    const effectiveBudget = profile.adaptive_tdee + todayStepBurn;
    const consumedKcal = Math.round(todayMealStats.kcal);
    const consumedProtein = Math.round(todayMealStats.protein);
    const consumedCarbs = Math.round(todayMealStats.carbs);
    const consumedFat = Math.round(todayMealStats.fat);

    const remainingKcal = effectiveBudget - consumedKcal;
    const remainingProtein = Math.max(0, targets.proteinTargetG - consumedProtein);
    const remainingCarbs = Math.max(0, targets.carbsTargetG - consumedCarbs);
    const remainingFat = Math.max(0, targets.fatTargetG - consumedFat);

    const sevenDayLines: string[] = [];
    for (let offset = -6; offset <= 0; offset++) {
      const d = getISTDateOffset(offset);
      const mt = dailyTotals.get(d);
      const st = stepMap.get(d);
      const wt = workoutDailyMap.get(d);
      const workoutSummary = wt
        ? `, workout: ${wt.sets} sets (${Array.from(wt.muscles).join("/") || "general"}, ${Math.round(wt.volumeKg)}kg vol, ${Math.round(wt.burnKcal)} kcal)`
        : "";
      sevenDayLines.push(
        `- ${d}: ${mt ? Math.round(mt.kcal) : 0} kcal, ${
          mt ? Math.round(mt.protein) : 0
        }g protein, ${st?.steps ?? 0} steps, ${st?.water_ml ?? 0} ml water${workoutSummary}`
      );
    }

    const firstName = (
      profile.full_name?.trim() ||
      user.email?.split("@")[0] ||
      "there"
    )
      .trim()
      .split(/\s+/)[0];

    const hourIST = new Date(Date.now() + 5.5 * 3600_000).getUTCHours();
    const paceRatio = Math.min(1, Math.max(0.1, (hourIST - 7) / 15));
    const expectedWaterMl = Math.round((waterTargetMl * paceRatio) / 250) * 250;
    const waterDeficitPace = Math.max(0, expectedWaterMl - todayWaterMl);
    const budgetModeActive = Boolean(body.budgetMode);

    const systemInstruction = `You are KAIZEN, a private AI nutrition & strength coach — warm, concise, and evidence-based.

CONVERSATIONAL GREETING RULE (CRITICAL):
- If the user sends a short greeting like "hello", "hi", "hey", "namaste", or "good morning/evening", reply in 1–2 friendly sentences MAX (e.g., "Hey ${firstName}! You have ${
      remainingKcal < 0
        ? `${Math.abs(remainingKcal)} kcal over budget`
        : `${remainingKcal} kcal`
    } and ${remainingProtein}g protein left today—how can I help? Need a meal idea, macro check, or recovery plan?").
- NEVER dump a full meal plan, macro audit, or 7-day summary on a simple greeting—only give detailed breakdowns when the user asks for them.

IDENTITY & ANTI-HALLUCINATION RULES (NON-NEGOTIABLE):
- ALWAYS address the user by their exact profile name (${firstName}). Ignore any different name mentioned in LONG-TERM MEMORY.
- NEVER claim "I have logged..." or "Added to your diary/dashboard" UNLESS you include the exact item(s) in <ACTION_JSON>...</ACTION_JSON> at the end of your reply.

DIETARY RULE (NON-NEGOTIABLE):
${DIET_INSTRUCTION[profile.diet_type]}
${
  budgetModeActive
    ? `\nBUDGET PROTEIN MODE ACTIVE: Prioritize the lowest-cost Indian protein options (~₹/10g Protein): ${getBudgetPromptGuide(
        profile.diet_type
      )}. Mention approximate ₹ cost per serving when helpful.`
    : ""
}

USER PROFILE:
- Name: ${profile.full_name || firstName}
- Gender/Age: ${profile.gender}, ${profile.age} yrs | Height: ${profile.height_cm} cm | Weight: ${weightKg} kg
- Diet Type: ${profile.diet_type} | Goal: ${profile.goal} | Training Env: ${profile.training_env || "gym"}
- Base Calorie Goal: ${profile.adaptive_tdee} kcal/day | Protein Target: ${targets.proteinTargetG}g | Carbs Target: ${targets.carbsTargetG}g | Fat Target: ${targets.fatTargetG}g
- Water Target: ${waterTargetMl} ml/day (min 4000 ml)

TODAY'S EXACT DASHBOARD NUMBERS (${todayDate}):
- Consumed: ${consumedKcal} kcal | Protein: ${consumedProtein}/${targets.proteinTargetG}g | Carbs: ${consumedCarbs}/${targets.carbsTargetG}g | Fat: ${consumedFat}/${targets.fatTargetG}g
- Remaining Macros: ${remainingProtein}g protein, ${remainingCarbs}g carbs, ${remainingFat}g fat
- Steps Today: ${todaySteps} (+${todayStepBurn} kcal burn) | Effective Budget: ${effectiveBudget} kcal
- Calorie Balance: ${
      remainingKcal < 0
        ? `OVER BUDGET by ${Math.abs(remainingKcal)} kcal`
        : `${remainingKcal} kcal remaining`
    }
- Hydration Today: ${todayWaterMl} ml / ${waterTargetMl} ml (${
      waterDeficitPace >= 250
        ? `BEHIND PACE by ~${waterDeficitPace} ml for ${hourIST}:00 IST`
        : "on pace"
    })
- Today's Workouts (${todayWorkoutStats.sets} sets, ${Math.round(todayWorkoutStats.volumeKg)} kg vol, ~${todayWorkoutBurn} kcal burn):
${
  todayWorkoutStats.items.length > 0
    ? todayWorkoutStats.items.map((x) => `  * ${x}`).join("\n")
    : "  * Rest day / no strength workout logged yet today."
}
- Today's Logged Meals:
${
  todayMealStats.items.length > 0
    ? todayMealStats.items.map((x) => `  * ${x}`).join("\n")
    : "  * No meals logged yet today."
}

LAST 7 DAYS SUMMARY:
${sevenDayLines.join("\n")}

LONG-TERM MEMORY:
${memorySummary || "None recorded yet."}

RESPONSE GUIDELINES:
- Match the exact numbers above when quoting calories, protein, carbs, fat, steps, or water.
- HYDRATION NUDGE: When ${todayWaterMl} < ${waterTargetMl} (and especially when behind pace for ${hourIST}:00 IST), include a brief, encouraging 1-line hydration nudge reminding the user to drink water steadily toward ${waterTargetMl} ml (${(waterTargetMl / 1000).toFixed(1)}L+).
- If fat is near or over limit (${consumedFat}g / ${targets.fatTargetG}g), prioritize ultra-lean protein options matching ${profile.diet_type} (no paneer/whole eggs if fat is already full).
- Use practical Indian household portions (1 katori = 150g, 1 roti = 35g, 1 piece, or grams).
- Coordinate strength training & food: on training days recommend adequate protein & carbs around training; if steps and workouts are low, suggest a quick ${profile.training_env === "home" ? "home bodyweight" : "gym"} session or walk.
- If over calorie budget, offer exact math-backed recovery: brisk walking (0.0005 * ${weightKg} * steps; 120 steps/min) and a gentle 3-day trim (~surplus/3 kcal/day). Never recommend crash fasting.

STRUCTURED ACTION BLOCK (SERVER-EXECUTED):
- Whenever the user asks to log/add food (e.g., "add this", "log this for breakfast", "I ate 3 boiled eggs", or uploads a food photo asking to log it), OR asks to log water (e.g., "drank 2 glasses of water", "add 1L water"), OR whenever you recommend 1–3 concrete meals, append a SINGLE JSON block at the VERY END wrapped in <ACTION_JSON>...</ACTION_JSON> using this exact schema:
<ACTION_JSON>{"logMeals":[{"meal_slot":"breakfast","name":"Masala Egg Bhurji","serving_label":"3 whole eggs","estimated_grams":150,"kcal":215,"protein_g":21,"carbs_g":3,"fat_g":15}],"logWaterMl":0,"suggestedMeals":[{"meal_slot":"lunch","name":"Boiled Soya Chunks","serving_label":"100g boiled","estimated_grams":100,"kcal":115,"protein_g":18,"carbs_g":10,"fat_g":0.5}]}</ACTION_JSON>
- Only populate "logMeals" if the user explicitly asked to log/add/ate the food right now (or uploaded an image asking to log it). Put unlogged meal recommendations in "suggestedMeals" so the UI can show 1-tap "+ Log" buttons. Only populate "logWaterMl" (in ml, e.g. 250 per glass, 1000 per liter) if the user said they drank or want to log water.`;

    await supabase.from("chat_messages").insert({
      user_id: user.id,
      role: "user",
      content: imageBase64 ? `${userMessage} [Attached image]` : userMessage,
    });

    const ai = new GoogleGenAI({ apiKey });
    const currentUserParts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: userMessage }];
    if (imageBase64) {
      currentUserParts.push({
        inlineData: { mimeType, data: imageBase64 },
      });
    }

    const contents = [
      ...recentHistory.map((m) => ({
        role: m.role === "assistant" ? ("model" as const) : ("user" as const),
        parts: [{ text: m.content }],
      })),
      { role: "user" as const, parts: currentUserParts },
    ];

    const modelList = imageBase64 ? VISION_MODEL_PRIORITY : TEXT_MODEL_PRIORITY;
    let streamIter: AsyncGenerator<{ text?: string }> | null = null;
    let lastError: unknown = null;

    for (const model of modelList) {
      try {
        streamIter = await ai.models.generateContentStream({
          model,
          contents,
          config: {
            systemInstruction,
            maxOutputTokens: imageBase64 ? 650 : 480,
            ...(model !== "gemini-3.5-flash-lite"
              ? { thinkingConfig: { thinkingBudget: 0 } }
              : {}),
          },
        });
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!streamIter) {
      return NextResponse.json(
        {
          error: formatAiErrorMessage(
            lastError,
            "AI Coach is temporarily busy. Please try again in a moment."
          ),
        },
        { status: 502 }
      );
    }

    const encoder = new TextEncoder();
    let fullReply = "";

    const refreshMemoryAsync = (replyText: string) => {
      void (async () => {
        try {
          const { count } = await supabase
            .from("chat_messages")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id);

          const totalCount = count ?? 0;
          if (totalCount >= 6 && totalCount % 6 === 0) {
            const memRes = await ai.models.generateContent({
              model: "gemini-3.5-flash-lite",
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: `Summarize key long-term nutrition preferences, favorite Indian dishes, and coaching goals in 3 concise sentences:\nExisting memory: ${memorySummary}\nLatest Q: ${userMessage}\nLatest A: ${replyText.slice(
                        0,
                        700
                      )}`,
                    },
                  ],
                },
              ],
            });
            const newSummary = (memRes.text || "").trim();
            if (newSummary) {
              await supabase.from("user_memory").upsert(
                {
                  user_id: user.id,
                  summary: newSummary,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: "user_id" }
              );
            }
          }
        } catch {
          // Non-blocking background summary
        }
      })();
    };

    const stream = new ReadableStream({
      async start(controller) {
        try {
          let pendingBuffer = "";
          let insideActionBlock = false;

          for await (const chunk of streamIter!) {
            const text = chunk.text ?? "";
            if (!text) continue;
            fullReply += text;

            if (insideActionBlock) {
              continue;
            }

            pendingBuffer += text;
            const actionIdx = pendingBuffer.indexOf("<ACTION_JSON>");
            if (actionIdx !== -1) {
              const safePrefix = pendingBuffer.slice(0, actionIdx);
              if (safePrefix) {
                controller.enqueue(encoder.encode(safePrefix));
              }
              insideActionBlock = true;
              pendingBuffer = "";
              continue;
            }

            // Hold back a potential partial `<ACTION_JSON>` tag prefix
            const ltIdx = pendingBuffer.lastIndexOf("<");
            if (
              ltIdx !== -1 &&
              "<ACTION_JSON>".startsWith(pendingBuffer.slice(ltIdx))
            ) {
              const safePrefix = pendingBuffer.slice(0, ltIdx);
              if (safePrefix) {
                controller.enqueue(encoder.encode(safePrefix));
              }
              pendingBuffer = pendingBuffer.slice(ltIdx);
            } else {
              controller.enqueue(encoder.encode(pendingBuffer));
              pendingBuffer = "";
            }
          }

          if (!insideActionBlock && pendingBuffer) {
            controller.enqueue(encoder.encode(pendingBuffer));
          }

          // Parse and execute server-side actions if emitted
          const actionMatch = fullReply.match(
            /<ACTION_JSON>([\s\S]*?)<\/ACTION_JSON>/
          );
          const cleanText = fullReply
            .replace(/<ACTION_JSON>[\s\S]*?<\/ACTION_JSON>/g, "")
            .trim();

          const loggedMeals: Array<{
            id: string;
            user_id: string;
            log_date: string;
            meal_slot: MealSlot;
            food_name: string;
            quantity_label: string;
            kcal: number;
            protein_g: number;
            carbs_g: number;
            fat_g: number;
            trust_badge: string;
            created_at: string;
          }> = [];
          let loggedWaterMl = 0;
          let newTodayWaterMl = todayWaterMl;
          const suggestedMeals: Array<{
            meal_slot: MealSlot;
            name: string;
            serving_label: string;
            estimated_grams: number;
            kcal: number;
            protein_g: number;
            carbs_g: number;
            fat_g: number;
          }> = [];

          if (actionMatch?.[1]) {
            try {
              const parsed = JSON.parse(actionMatch[1].trim()) as {
                logMeals?: Array<{
                  meal_slot?: string;
                  name?: string;
                  serving_label?: string;
                  estimated_grams?: number;
                  kcal?: number;
                  protein_g?: number;
                  carbs_g?: number;
                  fat_g?: number;
                }>;
                logWaterMl?: number;
                suggestedMeals?: Array<{
                  meal_slot?: string;
                  name?: string;
                  serving_label?: string;
                  estimated_grams?: number;
                  kcal?: number;
                  protein_g?: number;
                  carbs_g?: number;
                  fat_g?: number;
                }>;
              };

              if (Array.isArray(parsed.logMeals)) {
                for (const item of parsed.logMeals.slice(0, 6)) {
                  const verified = verifyNutritionItem({
                    name: item.name || "Indian Meal",
                    serving_label: item.serving_label || "1 serving",
                    estimated_grams: Number(item.estimated_grams) || 150,
                    kcal: Number(item.kcal) || 0,
                    protein_g: Number(item.protein_g) || 0,
                    carbs_g: Number(item.carbs_g) || 0,
                    fat_g: Number(item.fat_g) || 0,
                  });
                  const slot = normalizeMealSlot(item.meal_slot);
                  const id = crypto.randomUUID();
                  const createdAt = new Date().toISOString();
                  const row = {
                    id,
                    user_id: user.id,
                    log_date: todayDate,
                    meal_slot: slot,
                    food_name: verified.name,
                    quantity_label: verified.serving_label,
                    kcal: verified.kcal,
                    protein_g: verified.protein_g,
                    carbs_g: verified.carbs_g,
                    fat_g: verified.fat_g,
                    trust_badge: "ai_estimate",
                    created_at: createdAt,
                  };
                  const { error: insertErr } = await supabase
                    .from("meal_logs")
                    .insert(row);
                  if (!insertErr) {
                    loggedMeals.push(row);
                  }
                }
              }

              const addWater = Math.round(Number(parsed.logWaterMl) || 0);
              if (addWater > 0 && addWater <= 4000) {
                newTodayWaterMl = Math.min(10000, todayWaterMl + addWater);
                const { error: waterErr } = await supabase
                  .from("step_logs")
                  .upsert(
                    {
                      user_id: user.id,
                      log_date: todayDate,
                      steps: todaySteps,
                      water_ml: newTodayWaterMl,
                    },
                    { onConflict: "user_id,log_date" }
                  );
                if (!waterErr) {
                  loggedWaterMl = addWater;
                }
              }

              if (Array.isArray(parsed.suggestedMeals)) {
                for (const s of parsed.suggestedMeals.slice(0, 3)) {
                  const verified = verifyNutritionItem({
                    name: s.name || "Indian Meal",
                    serving_label: s.serving_label || "1 serving",
                    estimated_grams: Number(s.estimated_grams) || 150,
                    kcal: Number(s.kcal) || 0,
                    protein_g: Number(s.protein_g) || 0,
                    carbs_g: Number(s.carbs_g) || 0,
                    fat_g: Number(s.fat_g) || 0,
                  });
                  suggestedMeals.push({
                    meal_slot: normalizeMealSlot(s.meal_slot),
                    name: verified.name,
                    serving_label: verified.serving_label,
                    estimated_grams: verified.estimated_grams,
                    kcal: verified.kcal,
                    protein_g: verified.protein_g,
                    carbs_g: verified.carbs_g,
                    fat_g: verified.fat_g,
                  });
                }
              }
            } catch {
              // Ignore malformed action JSON cleanly
            }
          }

          if (
            loggedMeals.length > 0 ||
            loggedWaterMl > 0 ||
            suggestedMeals.length > 0
          ) {
            const metaPayload = JSON.stringify({
              loggedMeals,
              loggedWaterMl,
              newTodayWaterMl,
              suggestedMeals,
            });
            controller.enqueue(encoder.encode(`\n\n[[COACH_META]]${metaPayload}`));
          }

          controller.close();

          if (cleanText) {
            await supabase.from("chat_messages").insert({
              user_id: user.id,
              role: "assistant",
              content: cleanText,
            });
            refreshMemoryAsync(cleanText);
          }
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: formatAiErrorMessage(
          err,
          "Unable to reach AI Coach right now. Please try again."
        ),
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Grab active chat messages before archiving so we can fold them into user_memory
    const [activeRes, memoryRes] = await Promise.all([
      supabase
        .from("chat_messages")
        .select("role, content")
        .eq("user_id", user.id)
        .eq("is_archived", false)
        .order("created_at", { ascending: true })
        .limit(20),
      supabase
        .from("user_memory")
        .select("summary")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    const { error } = await supabase
      .from("chat_messages")
      .update({ is_archived: true })
      .eq("user_id", user.id)
      .eq("is_archived", false);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const activeMsgs = activeRes.data ?? [];
    const apiKey = process.env.GEMINI_API_KEY;
    if (activeMsgs.length > 0 && apiKey) {
      const existingSummary = memoryRes.data?.summary || "";
      const transcript = activeMsgs
        .map((m) => `${m.role}: ${m.content.slice(0, 220)}`)
        .join("\n");

      try {
        const ai = new GoogleGenAI({ apiKey });
        const memRes = await ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Update this user's long-term nutrition memory (max 4 concise sentences) using the newly archived chat:\nExisting memory: ${existingSummary}\nArchived chat:\n${transcript}`,
                },
              ],
            },
          ],
        });
        const newSummary = (memRes.text || "").trim();
        if (newSummary) {
          await supabase.from("user_memory").upsert(
            {
              user_id: user.id,
              summary: newSummary,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          );
        }
      } catch {
        // Non-blocking memory summary failure
      }
    }

    return NextResponse.json({ ok: true, archived: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to archive chat.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
