import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  type BaseMessage,
} from "@langchain/core/messages";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  computeNutritionTargets,
  computeStepBurn,
  computeWaterTargetMl,
  type UserProfileRecord,
} from "@/lib/nutrition";
import { verifyNutritionItem, type DbFoodCandidate } from "@/lib/nutritionGuard";
import { getUsableProtein } from "@/lib/proteinQuality";
import { getCoachChatModel, getCoachFallbackModel } from "@/lib/llmProvider";

export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";
export type CoachIntent =
  | "add_meal"
  | "save_custom_food"
  | "save_global_food"
  | "add_water"
  | "scan_image"
  | "advise";

export interface CoachSavedGlobalFoodRow {
  id: string;
  food_id: number | null;
  user_id: string;
  name: string;
  serving_label: string;
  serving_grams: number;
  kcal: number;
  protein_g: number;
  usable_protein_g: number;
  carbs_g: number;
  fat_g: number;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number;
  diet_type: "veg" | "egg" | "non_veg";
  source: string;
  created_at: string;
}

export interface CoachSavedCustomFoodRow {
  id: string;
  user_id: string;
  name: string;
  serving_label: string;
  serving_grams: number;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  diet_type: "veg" | "egg" | "non_veg";
  source: string;
  created_at: string;
}

export interface CoachLoggedMealRow {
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
}

export interface CoachMealProposal {
  meal_slot: MealSlot;
  name: string;
  serving_label: string;
  estimated_grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

const CoachMealItemSchema = z.object({
  meal_slot: z.enum(["breakfast", "lunch", "snack", "dinner"]),
  name: z.string(),
  serving_label: z.string(),
  estimated_grams: z.number(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
});

const CoachGlobalFoodItemSchema = z.object({
  name: z.string(),
  serving_label: z.string(),
  serving_grams: z.number(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  fiber_g: z.number().optional(),
  diet_type: z.enum(["veg", "egg", "non_veg"]).optional(),
});

const CoachPlanSchema = z.object({
  intent: z.enum([
    "add_meal",
    "save_custom_food",
    "save_global_food",
    "add_water",
    "scan_image",
    "advise",
  ]),
  reply: z.string(),
  logMeals: z.array(CoachMealItemSchema).default([]),
  saveCustomFoods: z.array(CoachMealItemSchema).default([]),
  saveGlobalFoods: z.array(CoachGlobalFoodItemSchema).default([]),
  logWaterMl: z.number().default(0),
  suggestedMeals: z.array(CoachMealItemSchema).default([]),
});

interface TodayMealSummary {
  food_name: string;
  quantity_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

type CoachGlobalFoodProposal = z.infer<typeof CoachGlobalFoodItemSchema>;

function isGlobalMenuIntent(msg: string): boolean {
  return /(main\s*menu|menu\s*diar[yi]|menu\s*dair[yi]|save\s*(?:it|this|dish|meal)?\s*(?:to|in|into)\s*(?:the\s*)?menu|add\s*(?:it|this|dish|meal)?\s*(?:to|in|into)\s*(?:the\s*)?menu|add\s*(?:it|this|dish|meal)?\s*(?:to|in|into)\s*(?:the\s*)?(?:database|db|catalog)|globally|for\s*everyone)/i.test(
    msg
  );
}

function isPersonalMyFoodsIntent(msg: string): boolean {
  return (
    !isGlobalMenuIntent(msg) && /(my\s*foods?|favou?rites?)/i.test(msg)
  );
}

function hasExplicitMealSlotLog(msg: string): boolean {
  return /\b(for|in|to)\s+(breakfast|lunch|snack|dinner|morning|night)\b/i.test(
    msg
  );
}

function cleanDishTitle(raw: string): string {
  return raw
    .replace(/\bome?let+e?\b/gi, "Omelette")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ")
    .slice(0, 100);
}

function extractDishNameFromMenuRequest(
  userMsg: string,
  todayMeals: TodayMealSummary[],
  recentHistory: Array<{ role: "user" | "assistant"; content: string }>
): string | null {
  const cleaned = userMsg
    .replace(
      /\b(in|to|into|on)\s+(?:the\s+|my\s+|our\s+)?(?:main\s*menu(?:\s*diar[yi]|\s*dair[yi])?|menu\s*diar[yi]|menu\s*dair[yi]|main\s*menu|menu|database|db|catalog|my\s*foods?|favou?rites?|diar[yi]|dair[yi])\b/gi,
      " "
    )
    .replace(
      /\b(please|can\s+you|kindly|hey|coach|kaizen|add|save|put|store|insert|make|globally|for\s+everyone|for\s+all|permanently|also)\b/gi,
      " "
    )
    .replace(/\b(main\s*menu|menu\s*diar[yi]|menu\s*dair[yi]|diary|dairy)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const isGenericRef =
    !cleaned ||
    /^(this|it|that|this\s+meal|this\s+dish|this\s+food|that\s+meal|that\s+dish|meal|dish|food)$/i.test(
      cleaned
    );

  if (!isGenericRef && cleaned.length >= 2) {
    return cleanDishTitle(cleaned);
  }

  if (todayMeals.length > 0) {
    const latest = todayMeals[todayMeals.length - 1];
    const baseName = latest.food_name.replace(/\s*\([^)]*\)\s*$/g, "").trim();
    if (baseName.length >= 2) return cleanDishTitle(baseName);
  }

  for (let i = recentHistory.length - 1; i >= 0; i--) {
    const m = recentHistory[i];
    if (m.role === "user") {
      const hit = m.content.match(
        /\b(?:add|ate|had|eat)\s+(?:\d+\s+(?:pieces?|pcs|rotis?|eggs?|katoris?|cups?|plates?)\s+(?:of\s+)?)?([a-zA-Z\s]{3,40}?)(?:\s+(?:in|to|for)\s+(?:morning|breakfast|lunch|snack|dinner)|$)/i
      );
      if (hit?.[1]) return cleanDishTitle(hit[1]);
    }
  }
  return null;
}

const KNOWN_DISH_MACROS: Array<{
  pattern: RegExp;
  serving_label: string;
  serving_grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  diet_type: "veg" | "egg" | "non_veg";
}> = [
  {
    pattern: /bread\s*ome?let/i,
    serving_label: "1 piece",
    serving_grams: 120,
    kcal: 220,
    protein_g: 11.5,
    carbs_g: 19.0,
    fat_g: 11.0,
    diet_type: "egg",
  },
  {
    pattern: /egg\s*bhurji/i,
    serving_label: "1 serving (120g)",
    serving_grams: 120,
    kcal: 198,
    protein_g: 13.0,
    carbs_g: 4.0,
    fat_g: 14.0,
    diet_type: "egg",
  },
  {
    pattern: /paneer\s*bhurji/i,
    serving_label: "1 katori (150g)",
    serving_grams: 150,
    kcal: 285,
    protein_g: 18.0,
    carbs_g: 6.0,
    fat_g: 21.0,
    diet_type: "veg",
  },
];

async function resolveGlobalFoodProposalDeterministic(
  dishName: string,
  todayMeals: TodayMealSummary[],
  primaryModel: ReturnType<typeof getCoachChatModel>
): Promise<CoachGlobalFoodProposal | null> {
  const lowerDish = dishName.toLowerCase();

  // 1. Reuse exact macros from today's logged meal scaled down to 1 single piece/serving
  const mealMatch = [...todayMeals].reverse().find((m) => {
    const cleanMeal = m.food_name
      .toLowerCase()
      .replace(/\s*\([^)]*\)\s*$/g, "")
      .replace(/\bome?let+e?\b/gi, "omelette")
      .trim();
    return cleanMeal.includes(lowerDish) || lowerDish.includes(cleanMeal);
  });

  if (mealMatch && mealMatch.kcal > 0) {
    const qtySource = `${mealMatch.food_name} ${mealMatch.quantity_label || ""}`;
    const qtyMatch = qtySource.match(/\b(\d+(?:\.\d+)?)\s*(?:pieces?|pcs|pc|rotis?|eggs?|katoris?|cups?|plates?|slices?)\b/i);
    const divisor = qtyMatch ? Math.max(1, Number(qtyMatch[1]) || 1) : 1;
    const perKcal = Math.max(20, Math.round(mealMatch.kcal / divisor));
    const perP = Math.round((mealMatch.protein_g / divisor) * 10) / 10;
    const perC = Math.round((mealMatch.carbs_g / divisor) * 10) / 10;
    const perF = Math.round((mealMatch.fat_g / divisor) * 10) / 10;
    return {
      name: dishName,
      serving_label: divisor > 1 ? "1 piece" : mealMatch.quantity_label || "1 serving",
      serving_grams: 100,
      kcal: perKcal,
      protein_g: perP,
      carbs_g: perC,
      fat_g: perF,
      fiber_g: 1,
      diet_type: inferFoodDietType(undefined, dishName),
    };
  }

  // 2. Ask LLM cleanly for 1 serving JSON macros
  try {
    const res = await primaryModel.invoke([
      new HumanMessage(
        `Estimate nutrition for ONE realistic Indian serving of "${dishName}". Respond ONLY with JSON: {"name":"${dishName}","serving_label":"1 piece","serving_grams":120,"kcal":220,"protein_g":11,"carbs_g":19,"fat_g":11,"fiber_g":1,"diet_type":"veg|egg|non_veg"}`
      ),
    ]);
    const txt = extractTextFromLangChainMessage(res)
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();
    const s = txt.indexOf("{");
    const e = txt.lastIndexOf("}");
    if (s !== -1 && e > s) {
      const parsed = CoachGlobalFoodItemSchema.safeParse(
        JSON.parse(txt.slice(s, e + 1))
      );
      if (parsed.success) {
        return {
          ...parsed.data,
          name: cleanDishTitle(parsed.data.name || dishName),
        };
      }
    }
  } catch {
    // Fall through to known fallback
  }

  // 3. Built-in fallback for common Indian staples
  const known = KNOWN_DISH_MACROS.find((k) => k.pattern.test(dishName));
  if (known) {
    return {
      name: dishName,
      serving_label: known.serving_label,
      serving_grams: known.serving_grams,
      kcal: known.kcal,
      protein_g: known.protein_g,
      carbs_g: known.carbs_g,
      fat_g: known.fat_g,
      fiber_g: 1,
      diet_type: known.diet_type,
    };
  }

  return null;
}

function inferFoodDietType(
  raw: string | undefined,
  dishName: string
): "veg" | "egg" | "non_veg" {
  if (raw === "non_veg" || raw === "egg" || raw === "veg") return raw;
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

function sanitizeFoodText(raw: string, maxLen = 100): string {
  return String(raw || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

type CoachPlan = z.infer<typeof CoachPlanSchema>;

const DIET_INSTRUCTION: Record<UserProfileRecord["diet_type"], string> = {
  veg: "STRICTLY VEGETARIAN: NEVER suggest eggs, omelette, chicken, fish, seafood, or meat. Recommend only vegetarian Indian foods (paneer, dal, soya chunks, curd, Greek yogurt, sprouted moong, chana, whey, tofu, milk).",
  egg: "EGGETARIAN: Vegetarian foods + whole eggs & egg whites ONLY. NEVER suggest chicken, mutton, fish, or seafood.",
  non_veg:
    "NON-VEGETARIAN: Can recommend Indian vegetarian staples, eggs, chicken breast, tandoori chicken, fish, and lean meats.",
};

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

function extractTextFromLangChainMessage(msg: unknown): string {
  if (!msg || typeof msg !== "object") return "";
  const content = (msg as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text?: unknown }).text || "");
        }
        return "";
      })
      .join("");
  }
  return "";
}

function tryParseJsonPlan(rawText: string): CoachPlan | null {
  const cleaned = rawText
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    const validated = CoachPlanSchema.safeParse(parsed);
    if (validated.success) return validated.data;
  } catch {
    // ignore malformed json
  }
  return null;
}

const CoachGraphState = Annotation.Root({
  userId: Annotation<string>(),
  userEmail: Annotation<string>(),
  userMessage: Annotation<string>(),
  imageBase64: Annotation<string | null>(),
  mimeType: Annotation<string>(),
  todayDate: Annotation<string>(),
  sevenDaysAgo: Annotation<string>(),
  profile: Annotation<UserProfileRecord | null>(),
  profileError: Annotation<string | null>(),
  firstName: Annotation<string>(),
  recentHistory: Annotation<Array<{ role: "user" | "assistant"; content: string }>>(),
  memorySummary: Annotation<string>(),
  systemPrompt: Annotation<string>(),
  todaySteps: Annotation<number>(),
  todayWaterMl: Annotation<number>(),
  waterTargetMl: Annotation<number>(),
  todayMealsList: Annotation<TodayMealSummary[]>(),
  plannedIntent: Annotation<CoachIntent>(),
  plannedReply: Annotation<string>(),
  plannedLogMeals: Annotation<CoachMealProposal[]>(),
  plannedSaveCustomFoods: Annotation<CoachMealProposal[]>(),
  plannedSaveGlobalFoods: Annotation<Array<z.infer<typeof CoachGlobalFoodItemSchema>>>(),
  plannedLogWaterMl: Annotation<number>(),
  plannedSuggestedMeals: Annotation<CoachMealProposal[]>(),
  loggedMeals: Annotation<CoachLoggedMealRow[]>(),
  savedCustomFoods: Annotation<CoachSavedCustomFoodRow[]>(),
  savedGlobalFoods: Annotation<CoachSavedGlobalFoodRow[]>(),
  globalFoodErrors: Annotation<string[]>(),
  loggedWaterMl: Annotation<number>(),
  newTodayWaterMl: Annotation<number>(),
  suggestedMeals: Annotation<CoachMealProposal[]>(),
  finalReply: Annotation<string>(),
});

type CoachStateType = typeof CoachGraphState.State;

export interface RunCoachGraphInput {
  supabase: SupabaseClient;
  userId: string;
  userEmail: string;
  userMessage: string;
  imageBase64: string | null;
  mimeType: string;
}

export interface RunCoachGraphOutput {
  error?: string;
  statusCode?: number;
  reply: string;
  intent: CoachIntent;
  loggedMeals: CoachLoggedMealRow[];
  savedCustomFoods: CoachSavedCustomFoodRow[];
  savedGlobalFoods: CoachSavedGlobalFoodRow[];
  loggedWaterMl: number;
  newTodayWaterMl: number;
  suggestedMeals: CoachMealProposal[];
}

export async function runCoachGraph(
  input: RunCoachGraphInput
): Promise<RunCoachGraphOutput> {
  const { supabase } = input;
  const todayDate = getISTDateOffset(0);
  const sevenDaysAgo = getISTDateOffset(-6);

  // Node 1: load_context — parallel RLS-scoped reads from Supabase
  const loadContextNode = async (
    state: CoachStateType
  ): Promise<Partial<CoachStateType>> => {
    const [
      profileRes,
      mealsRes,
      memoryRes,
      workoutsRes,
      historyRes,
      stepRes,
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "user_id, full_name, gender, age, height_cm, weight_kg, diet_type, goal, baseline_steps, adaptive_tdee, protein_target_g, training_env"
        )
        .eq("user_id", state.userId)
        .maybeSingle(),
      supabase
        .from("meal_logs")
        .select(
          "log_date, meal_slot, food_name, quantity_label, kcal, protein_g, carbs_g, fat_g"
        )
        .eq("user_id", state.userId)
        .gte("log_date", state.sevenDaysAgo)
        .order("log_date", { ascending: true }),
      supabase
        .from("user_memory")
        .select("summary")
        .eq("user_id", state.userId)
        .maybeSingle(),
      supabase
        .from("workout_logs")
        .select(
          "log_date, exercise_name, muscle_group, sets, reps, weight_kg, estimated_kcal"
        )
        .eq("user_id", state.userId)
        .gte("log_date", state.sevenDaysAgo)
        .order("log_date", { ascending: true }),
      supabase
        .from("chat_messages")
        .select("role, content")
        .eq("user_id", state.userId)
        .eq("is_archived", false)
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("step_logs")
        .select("log_date, steps, water_ml")
        .eq("user_id", state.userId)
        .gte("log_date", state.sevenDaysAgo)
        .order("log_date", { ascending: true }),
    ]);

    const profile = profileRes.data as UserProfileRecord | null;
    if (!profile) {
      return {
        profile: null,
        profileError: "Complete onboarding profile first.",
      };
    }

    const recentHistoryRows = (
      historyRes.error ? [] : historyRes.data ?? []
    ) as Array<{ role: string; content: string }>;
    const recentHistory = recentHistoryRows.reverse().map((m) => ({
      role: (m.role === "assistant" ? "assistant" : "user") as
        | "user"
        | "assistant",
      content: m.content,
    }));

    const stepRows = (stepRes.error ? [] : stepRes.data ?? []) as Array<{
      log_date: string;
      steps: number;
      water_ml?: number | null;
    }>;
    const meals = mealsRes.data ?? [];
    const memorySummary = memoryRes.data?.summary || "";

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
        )} kcal, ${Math.round(Number(m.protein_g))}g Protein, ${Math.round(
          Number(m.fat_g)
        )}g Fat)`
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
    const todayMealStats = dailyTotals.get(state.todayDate) ?? {
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      items: [],
    };
    const todayWorkoutStats = workoutDailyMap.get(state.todayDate) ?? {
      sets: 0,
      volumeKg: 0,
      burnKcal: 0,
      muscles: new Set<string>(),
      items: [],
    };
    const todayStepRow = stepMap.get(state.todayDate);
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
      state.userEmail.split("@")[0] ||
      "there"
    )
      .trim()
      .split(/\s+/)[0];

    const hourIST = new Date(Date.now() + 5.5 * 3600_000).getUTCHours();
    const paceRatio = Math.min(1, Math.max(0.1, (hourIST - 7) / 15));
    const expectedWaterMl = Math.round((waterTargetMl * paceRatio) / 250) * 250;
    const waterDeficitPace = Math.max(0, expectedWaterMl - todayWaterMl);

    const systemPrompt = `You are KAIZEN, a private AI nutrition & strength coach — warm, concise, and evidence-based.

CONVERSATIONAL GREETING RULE:
- If the user sends a short greeting ("hello", "hi", "hey", "namaste"), reply in 1–2 friendly sentences MAX (e.g., "Hey ${firstName}! You have ${
      remainingKcal < 0
        ? `${Math.abs(remainingKcal)} kcal over budget`
        : `${remainingKcal} kcal`
    } and ${remainingProtein}g protein left today—how can I help?").
- NEVER dump a full meal plan or 7-day summary on a simple greeting.

IDENTITY & ANTI-HALLUCINATION RULES:
- ALWAYS address the user by their exact profile name (${firstName}).
- Use plain everyday terms ("Add", "Added to Breakfast") instead of technical words like "log/logged".
- IMPORTANT — GLOBAL MAIN MENU SAVE ("saveGlobalFoods"):
  When the user asks to "add this meal/dish to the main menu", "save this to the menu/database", "add it globally", or shares a recipe/combo to add to the main menu (e.g., "add 5 eggs with 6 bread to main menu", "add bread omelette to database"):
  * Set intent="save_global_food" and populate "saveGlobalFoods" with { name, serving_label, serving_grams, kcal, protein_g, carbs_g, fat_g, fiber_g, diet_type }.
  * Leave "logMeals" EMPTY unless the user ALSO explicitly asked to log/add it to today's Breakfast/Lunch/Snack/Dinner.
  * If they say "this meal" or "this dish", pull the exact dish details from their message, attached photo, or the most recent dish discussed in chat history.
- Only populate "saveCustomFoods" (and set intent="save_custom_food", leaving "logMeals" EMPTY) when the user asks to save only to their personal "My Foods" or "favorites".
- Only populate "logMeals" when the user explicitly asks to log/add food they ate today to Breakfast/Lunch/Snack/Dinner (or attaches a food photo asking to log it), and set intent="add_meal" or "scan_image".
- Only populate "logWaterMl" (in ml, e.g. 250 per glass, 1000 per liter) when the user explicitly states they drank or want to add water, and set intent="add_water".
- Put meal suggestions you are merely recommending in "suggestedMeals" (so the UI renders 1-tap "+ Add" chips), with intent="advise".

DIETARY RULE (NON-NEGOTIABLE):
${DIET_INSTRUCTION[profile.diet_type]}

USER PROFILE:
- Name: ${profile.full_name || firstName} | ${profile.gender}, ${profile.age} yrs | ${profile.height_cm} cm | ${weightKg} kg
- Diet: ${profile.diet_type} | Goal: ${profile.goal} | Env: ${profile.training_env || "gym"}
- Base Goal: ${profile.adaptive_tdee} kcal | Protein: ${targets.proteinTargetG}g | Carbs: ${targets.carbsTargetG}g | Fat: ${targets.fatTargetG}g
- Water Target: ${waterTargetMl} ml/day (min 4000 ml)

TODAY'S EXACT NUMBERS (${state.todayDate}):
- Consumed: ${consumedKcal} kcal | Protein: ${consumedProtein}/${targets.proteinTargetG}g | Carbs: ${consumedCarbs}/${targets.carbsTargetG}g | Fat: ${consumedFat}/${targets.fatTargetG}g
- Remaining: ${remainingProtein}g protein, ${remainingCarbs}g carbs, ${remainingFat}g fat
- Steps: ${todaySteps} (+${todayStepBurn} kcal burn) | Effective Budget: ${effectiveBudget} kcal
- Balance: ${remainingKcal < 0 ? `OVER BUDGET by ${Math.abs(remainingKcal)} kcal` : `${remainingKcal} kcal remaining`}
- Hydration: ${todayWaterMl} ml / ${waterTargetMl} ml (${
      waterDeficitPace >= 250 ? `BEHIND PACE by ~${waterDeficitPace} ml for ${hourIST}:00 IST` : "on pace"
    })
- Workouts (${todayWorkoutStats.sets} sets, ${Math.round(todayWorkoutStats.volumeKg)} kg vol, +${todayWorkoutBurn} kcal):
${
  todayWorkoutStats.items.length > 0
    ? todayWorkoutStats.items.map((x) => `  * ${x}`).join("\n")
    : "  * Rest day / no strength sets added today."
}
- Meals Added Today:
${
  todayMealStats.items.length > 0
    ? todayMealStats.items.map((x) => `  * ${x}`).join("\n")
    : "  * Nothing added yet today."
}

LAST 7 DAYS:
${sevenDayLines.join("\n")}

LONG-TERM MEMORY:
${memorySummary || "None recorded yet."}

RESPONSE RULES:
- Use exact numbers above. Use Indian household portions (1 katori = 150g, 1 roti = 35g, pieces, grams).
- DO NOT repeat water/hydration reminders unless the user specifically asks about water or asks for a full daily check-in.
- If fat is near/over limit (${consumedFat}g / ${targets.fatTargetG}g), suggest ultra-lean protein matching ${profile.diet_type}.`;

    await supabase.from("chat_messages").insert({
      user_id: state.userId,
      role: "user",
      content: state.imageBase64
        ? `${state.userMessage} [Attached image]`
        : state.userMessage,
    });

    const todayMealsList: TodayMealSummary[] = meals
      .filter((m) => m.log_date === state.todayDate)
      .map((m) => ({
        food_name: String(m.food_name || ""),
        quantity_label: (m.quantity_label as string | null) ?? null,
        kcal: Number(m.kcal || 0),
        protein_g: Number(m.protein_g || 0),
        carbs_g: Number(m.carbs_g || 0),
        fat_g: Number(m.fat_g || 0),
      }));

    return {
      profile,
      profileError: null,
      firstName,
      recentHistory,
      memorySummary,
      systemPrompt,
      todaySteps,
      todayWaterMl,
      waterTargetMl,
      newTodayWaterMl: todayWaterMl,
      todayMealsList,
    };
  };

  // Node 2: reason_and_plan — Zod-structured intent + action + draft reply
  const reasonAndPlanNode = async (
    state: CoachStateType
  ): Promise<Partial<CoachStateType>> => {
    if (state.profileError || !state.profile) {
      return {};
    }

    const hasImage = Boolean(state.imageBase64);
    const messages: BaseMessage[] = [
      new SystemMessage(state.systemPrompt),
      ...state.recentHistory.map((m) =>
        m.role === "assistant"
          ? new AIMessage(m.content)
          : new HumanMessage(m.content)
      ),
      hasImage
        ? new HumanMessage({
            content: [
              { type: "text", text: state.userMessage },
              {
                type: "image_url",
                image_url: {
                  url: `data:${state.mimeType};base64,${state.imageBase64}`,
                },
              },
            ],
          })
        : new HumanMessage(state.userMessage),
    ];

    let plan: CoachPlan | null = null;
    const primaryModel = getCoachChatModel({ hasImage });

    // Primary attempt with Zod structured output
    try {
      const structured = primaryModel.withStructuredOutput(CoachPlanSchema);
      const result = await structured.invoke(messages);
      const parsed = CoachPlanSchema.safeParse(result);
      if (parsed.success) {
        plan = parsed.data;
      }
    } catch {
      // Fallback to raw JSON prompt or secondary model below
    }

    // Fallback 1: direct invocation asking for strict JSON (works on vLLM endpoints without tool-schema support)
    if (!plan) {
      try {
        const jsonPromptMessages = [
          ...messages.slice(0, -1),
          new HumanMessage(
            `${state.userMessage}\n\nRespond ONLY with valid JSON matching keys: {"intent":"advise"|"add_meal"|"save_custom_food"|"save_global_food"|"add_water"|"scan_image","reply":"...","logMeals":[],"saveCustomFoods":[],"saveGlobalFoods":[],"logWaterMl":0,"suggestedMeals":[]}`
          ),
        ];
        const raw = await primaryModel.invoke(jsonPromptMessages);
        const text = extractTextFromLangChainMessage(raw);
        plan = tryParseJsonPlan(text);
        if (!plan && text.trim()) {
          plan = {
            intent: hasImage ? "scan_image" : "advise",
            reply: text.trim(),
            logMeals: [],
            saveCustomFoods: [],
            saveGlobalFoods: [],
            logWaterMl: 0,
            suggestedMeals: [],
          };
        }
      } catch {
        // Fallback 2 below
      }
    }

    // Fallback 2: Gemini 3.5 Flash fallback
    if (!plan) {
      const fallbackModel = getCoachFallbackModel();
      try {
        const structuredFallback =
          fallbackModel.withStructuredOutput(CoachPlanSchema);
        const res = await structuredFallback.invoke(messages);
        const parsed = CoachPlanSchema.safeParse(res);
        if (parsed.success) {
          plan = parsed.data;
        }
      } catch {
        // Handled below
      }
      if (!plan) {
        try {
          const raw = await fallbackModel.invoke(messages);
          const text = extractTextFromLangChainMessage(raw);
          plan = tryParseJsonPlan(text) ?? {
            intent: hasImage ? "scan_image" : "advise",
            reply: text.trim(),
            logMeals: [],
            saveCustomFoods: [],
            saveGlobalFoods: [],
            logWaterMl: 0,
            suggestedMeals: [],
          };
        } catch {
          // Handled by final safe fallback
        }
      }
    }

    const resolvedPlan: CoachPlan =
      plan && plan.reply.trim()
        ? plan
        : {
            intent: hasImage ? "scan_image" : "advise",
            reply: `Hey ${state.firstName}, let me know what meal or workout you'd like help with today!`,
            logMeals: plan?.logMeals ?? [],
            saveCustomFoods: plan?.saveCustomFoods ?? [],
            saveGlobalFoods: plan?.saveGlobalFoods ?? [],
            logWaterMl: plan?.logWaterMl ?? 0,
            suggestedMeals: plan?.suggestedMeals ?? [],
          };

    const globalMenuReq = isGlobalMenuIntent(state.userMessage);
    const personalMyFoodsReq = isPersonalMyFoodsIntent(state.userMessage);
    const explicitMealLog = hasExplicitMealSlotLog(state.userMessage);

    let finalIntent: CoachIntent = resolvedPlan.intent;
    let finalLogMeals = resolvedPlan.logMeals.map((m) => ({
      ...m,
      meal_slot: normalizeMealSlot(m.meal_slot),
    }));
    const finalCustomFoods = (resolvedPlan.saveCustomFoods ?? []).map((m) => ({
      ...m,
      meal_slot: normalizeMealSlot(m.meal_slot),
    }));
    let finalGlobalFoods: CoachGlobalFoodProposal[] = [
      ...(resolvedPlan.saveGlobalFoods ?? []),
    ];

    if (globalMenuReq) {
      finalIntent = "save_global_food";
      if (finalGlobalFoods.length === 0) {
        const candidatesToConvert =
          finalLogMeals.length > 0
            ? finalLogMeals
            : finalCustomFoods.length > 0
              ? finalCustomFoods
              : resolvedPlan.suggestedMeals;
        if (candidatesToConvert.length > 0) {
          finalGlobalFoods = candidatesToConvert.map((m) => ({
            name: cleanDishTitle(m.name),
            serving_label: m.serving_label || "1 serving",
            serving_grams: Math.max(10, Number(m.estimated_grams) || 120),
            kcal: Math.max(0, Number(m.kcal) || 0),
            protein_g: Math.max(0, Number(m.protein_g) || 0),
            carbs_g: Math.max(0, Number(m.carbs_g) || 0),
            fat_g: Math.max(0, Number(m.fat_g) || 0),
            fiber_g: 1,
            diet_type: inferFoodDietType(undefined, m.name),
          }));
        }
      }
      if (finalGlobalFoods.length === 0) {
        const dishName = extractDishNameFromMenuRequest(
          state.userMessage,
          state.todayMealsList ?? [],
          state.recentHistory ?? []
        );
        if (dishName) {
          const fallbackProposal = await resolveGlobalFoodProposalDeterministic(
            dishName,
            state.todayMealsList ?? [],
            primaryModel
          );
          if (fallbackProposal) {
            finalGlobalFoods = [fallbackProposal];
          }
        }
      }
      if (!explicitMealLog) {
        finalLogMeals = [];
      }
    } else if (personalMyFoodsReq) {
      finalIntent = "save_custom_food";
      if (!explicitMealLog && finalCustomFoods.length === 0 && finalLogMeals.length > 0) {
        finalCustomFoods.push(...finalLogMeals);
        finalLogMeals = [];
      }
    }

    return {
      plannedIntent: finalIntent,
      plannedReply: resolvedPlan.reply,
      plannedLogMeals: finalLogMeals,
      plannedSaveCustomFoods: finalCustomFoods,
      plannedSaveGlobalFoods: finalGlobalFoods,
      plannedLogWaterMl: Math.round(Number(resolvedPlan.logWaterMl) || 0),
      plannedSuggestedMeals: resolvedPlan.suggestedMeals.map((m) => ({
        ...m,
        meal_slot: normalizeMealSlot(m.meal_slot),
      })),
    };
  };

  // Node 3: validate_and_execute — 5-layer NutritionGuard + Supabase RLS-scoped writes
  const validateAndExecuteNode = async (
    state: CoachStateType
  ): Promise<Partial<CoachStateType>> => {
    if (state.profileError || !state.profile) {
      return {};
    }

    const loggedMeals: CoachLoggedMealRow[] = [];
    const savedCustomFoods: CoachSavedCustomFoodRow[] = [];
    const savedGlobalFoods: CoachSavedGlobalFoodRow[] = [];
    const globalFoodErrors: string[] = [];
    let loggedWaterMl = 0;
    let newTodayWaterMl = state.todayWaterMl;
    const suggestedMeals: CoachMealProposal[] = [];

    // Fetch DB candidates for grounding if we have meals to validate
    const allProposed = [
      ...(state.plannedLogMeals ?? []),
      ...(state.plannedSaveCustomFoods ?? []),
      ...(state.plannedSaveGlobalFoods ?? []),
      ...(state.plannedSuggestedMeals ?? []),
    ];
    let dbCandidates: DbFoodCandidate[] = [];
    const searchTerms = allProposed
      .map((m) => m.name.split(/\s+/)[0])
      .filter((w) => w && w.length >= 3)
      .slice(0, 6);

    if (searchTerms.length > 0) {
      const orFilter = searchTerms.map((t) => `name.ilike.%${t}%`).join(",");
      const { data: rows } = await supabase
        .from("foods")
        .select(
          "id, name, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g"
        )
        .or(orFilter)
        .limit(60);
      if (rows && rows.length > 0) {
        dbCandidates = rows as DbFoodCandidate[];
      }
    }

    for (const item of (state.plannedLogMeals ?? []).slice(0, 6)) {
      const verified = verifyNutritionItem(
        {
          name: item.name || "Indian Meal",
          serving_label: item.serving_label || "1 serving",
          estimated_grams: Number(item.estimated_grams) || 150,
          kcal: Number(item.kcal) || 0,
          protein_g: Number(item.protein_g) || 0,
          carbs_g: Number(item.carbs_g) || 0,
          fat_g: Number(item.fat_g) || 0,
        },
        dbCandidates
      );
      const slot = normalizeMealSlot(item.meal_slot);
      const row: CoachLoggedMealRow = {
        id: crypto.randomUUID(),
        user_id: state.userId,
        log_date: state.todayDate,
        meal_slot: slot,
        food_name: verified.name,
        quantity_label: verified.serving_label,
        kcal: verified.kcal,
        protein_g: verified.protein_g,
        carbs_g: verified.carbs_g,
        fat_g: verified.fat_g,
        trust_badge:
          verified.trust_badge === "Verified DB" ? "verified_db" : "ai_estimate",
        created_at: new Date().toISOString(),
      };
      const { error: insertErr } = await supabase.from("meal_logs").insert(row);
      if (!insertErr) {
        loggedMeals.push(row);
      }
    }

    // Permanent user_custom_foods saves (NOT logged to Breakfast)
    for (const item of (state.plannedSaveCustomFoods ?? []).slice(0, 6)) {
      const cleanName = sanitizeFoodText(item.name || "", 100);
      if (cleanName.length < 2) continue;
      const verified = verifyNutritionItem(
        {
          name: cleanName,
          serving_label: sanitizeFoodText(item.serving_label || "1 serving", 50),
          estimated_grams: Math.max(10, Number(item.estimated_grams) || 100),
          kcal: Number(item.kcal) || 0,
          protein_g: Number(item.protein_g) || 0,
          carbs_g: Number(item.carbs_g) || 0,
          fat_g: Number(item.fat_g) || 0,
        },
        dbCandidates
      );
      const grams = Math.max(10, verified.estimated_grams || 100);
      const to100g = 100 / grams;
      const customId = crypto.randomUUID();
      const customRow: CoachSavedCustomFoodRow = {
        id: customId,
        user_id: state.userId,
        name: verified.name,
        serving_label: verified.serving_label,
        serving_grams: grams,
        kcal_100g: Math.round(verified.kcal * to100g * 10) / 10,
        protein_100g: Math.round(verified.protein_g * to100g * 10) / 10,
        carbs_100g: Math.round(verified.carbs_g * to100g * 10) / 10,
        fat_100g: Math.round(verified.fat_g * to100g * 10) / 10,
        diet_type: state.profile.diet_type,
        source: "My Food",
        created_at: new Date().toISOString(),
      };
      const { error: customErr } = await supabase
        .from("user_custom_foods")
        .insert({
          id: customRow.id,
          user_id: state.userId,
          name: customRow.name,
          local_names: customRow.name.toLowerCase(),
          aliases: customRow.name.toLowerCase(),
          serving_label: customRow.serving_label,
          serving_grams: customRow.serving_grams,
          kcal_100g: customRow.kcal_100g,
          protein_100g: customRow.protein_100g,
          carbs_100g: customRow.carbs_100g,
          fat_100g: customRow.fat_100g,
          fiber_100g: 0,
          diet_type: customRow.diet_type,
          cuisine: "indian",
          source: "My Food",
        });
      if (!customErr || customErr.code === "23505") {
        savedCustomFoods.push(customRow);
      }
    }

    // Global Main Menu saves (public.contribute_verified_food + user_custom_foods)
    for (const item of (state.plannedSaveGlobalFoods ?? []).slice(0, 6)) {
      const cleanName = sanitizeFoodText(item.name || "", 100);
      if (cleanName.length < 2) {
        globalFoodErrors.push("Dish name must be at least 2 characters.");
        continue;
      }
      const cleanServing = sanitizeFoodText(item.serving_label || "1 serving", 50) || "1 serving";
      const safeGrams = Math.max(10, Math.min(1500, Math.round(Number(item.serving_grams) || 100)));
      const verified = verifyNutritionItem(
        {
          name: cleanName,
          serving_label: cleanServing,
          estimated_grams: safeGrams,
          kcal: Number(item.kcal) || 0,
          protein_g: Number(item.protein_g) || 0,
          carbs_g: Number(item.carbs_g) || 0,
          fat_g: Number(item.fat_g) || 0,
        },
        dbCandidates
      );

      const grams = Math.max(10, verified.estimated_grams || safeGrams);
      const scale = 100 / grams;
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
      const fib100 = Math.max(
        0,
        Math.min(45, Math.round((Number(item.fiber_g) || 0) * scale * 10) / 10)
      );
      const kcal100 = Math.min(900, Math.round(verified.kcal * scale * 10) / 10);
      const dietType = inferFoodDietType(item.diet_type, verified.name);
      const usableProteinG = getUsableProtein(
        verified.name,
        verified.protein_g,
        null,
        verified.carbs_g,
        verified.fat_g,
        verified.kcal
      );

      const { data: rpcId, error: rpcErr } = await supabase.rpc(
        "contribute_verified_food",
        {
          p_name: verified.name,
          p_local_names: verified.name.toLowerCase(),
          p_aliases: verified.name.toLowerCase(),
          p_serving_label: verified.serving_label,
          p_serving_grams: grams,
          p_kcal_100g: kcal100,
          p_protein_100g: p100,
          p_carbs_100g: c100,
          p_fat_100g: f100,
          p_fiber_100g: fib100,
          p_diet_type: dietType,
          p_cuisine: "indian",
          p_region: "Pan-India",
        }
      );

      if (rpcErr || rpcId == null) {
        console.error(
          "[KAIZEN Coach] contribute_verified_food RPC failed:",
          rpcErr
        );
        globalFoodErrors.push(
          rpcErr?.message || `Failed to save ${verified.name} to global menu.`
        );
        continue;
      }

      const customId = crypto.randomUUID();
      await supabase
        .from("user_custom_foods")
        .insert({
          id: customId,
          user_id: state.userId,
          name: verified.name,
          local_names: verified.name.toLowerCase(),
          aliases: verified.name.toLowerCase(),
          serving_label: verified.serving_label,
          serving_grams: grams,
          kcal_100g: kcal100,
          protein_100g: p100,
          carbs_100g: c100,
          fat_100g: f100,
          fiber_100g: fib100,
          diet_type: dietType,
          cuisine: "indian",
          source: "Community Verified",
        })
        .then(() => undefined, () => undefined);

      savedGlobalFoods.push({
        id: customId,
        food_id: Number(rpcId),
        user_id: state.userId,
        name: verified.name,
        serving_label: verified.serving_label,
        serving_grams: grams,
        kcal: verified.kcal,
        protein_g: verified.protein_g,
        usable_protein_g: usableProteinG,
        carbs_g: verified.carbs_g,
        fat_g: verified.fat_g,
        kcal_100g: kcal100,
        protein_100g: p100,
        carbs_100g: c100,
        fat_100g: f100,
        fiber_100g: fib100,
        diet_type: dietType,
        source: "Community Verified",
        created_at: new Date().toISOString(),
      });
    }

    const addWater = Math.round(Number(state.plannedLogWaterMl) || 0);
    if (addWater > 0 && addWater <= 4000) {
      const candidateTotal = Math.min(10000, state.todayWaterMl + addWater);
      const { error: waterErr } = await supabase.from("step_logs").upsert(
        {
          user_id: state.userId,
          log_date: state.todayDate,
          steps: state.todaySteps,
          water_ml: candidateTotal,
        },
        { onConflict: "user_id,log_date" }
      );
      if (!waterErr) {
        loggedWaterMl = addWater;
        newTodayWaterMl = candidateTotal;
      }
    }

    for (const s of (state.plannedSuggestedMeals ?? []).slice(0, 3)) {
      const verified = verifyNutritionItem(
        {
          name: s.name || "Indian Meal",
          serving_label: s.serving_label || "1 serving",
          estimated_grams: Number(s.estimated_grams) || 150,
          kcal: Number(s.kcal) || 0,
          protein_g: Number(s.protein_g) || 0,
          carbs_g: Number(s.carbs_g) || 0,
          fat_g: Number(s.fat_g) || 0,
        },
        dbCandidates
      );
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

    return {
      loggedMeals,
      savedCustomFoods,
      savedGlobalFoods,
      globalFoodErrors,
      loggedWaterMl,
      newTodayWaterMl,
      suggestedMeals,
    };
  };

  // Node 4: finalize_reply — anti-hallucination guard, hydration pacing nudge & persistence
  const finalizeReplyNode = async (
    state: CoachStateType
  ): Promise<Partial<CoachStateType>> => {
    if (state.profileError || !state.profile) {
      return {};
    }

    let replyText = (state.plannedReply || "").trim();
    if (!replyText) {
      replyText = `Hey ${state.firstName}, I'm ready whenever you want to add a meal or plan your next snack!`;
    }

    const hadDbMealWrite = (state.loggedMeals ?? []).length > 0;
    const hadDbCustomWrite = (state.savedCustomFoods ?? []).length > 0;
    const hadDbGlobalWrite = (state.savedGlobalFoods ?? []).length > 0;
    const hadGlobalErr = (state.globalFoodErrors ?? []).length > 0;
    const hadDbWaterWrite = (state.loggedWaterMl ?? 0) > 0;
    const requestedGlobalMenu = isGlobalMenuIntent(state.userMessage);

    if (hadDbGlobalWrite) {
      const summaries = (state.savedGlobalFoods ?? []).map(
        (f) =>
          `**${f.name}** (${f.serving_label} · ${Math.round(f.kcal)} kcal · ${f.usable_protein_g}g usable protein)`
      );
      replyText = `Added ${summaries.join(", ")} to the global menu for everyone! It is now searchable in Food Diary.`;
    } else if (hadGlobalErr || requestedGlobalMenu) {
      const errDetail =
        state.globalFoodErrors?.[0] ||
        "Could not identify dish nutrition or reach the global catalog.";
      replyText = `Could not save to global menu: ${errDetail}`;
    } else if (
      hadDbCustomWrite &&
      !/(saved .* my foods|added .* my foods)/i.test(replyText)
    ) {
      const names = (state.savedCustomFoods ?? []).map((f) => f.name).join(", ");
      replyText = `Saved **${names}** to My Foods & Search!\n\n${replyText}`;
    }

    // Never allow unverified confirmation claims if nothing was written
    if (
      !hadDbMealWrite &&
      !hadDbCustomWrite &&
      !hadDbGlobalWrite &&
      !hadDbWaterWrite &&
      /\b(i have added|added to your|i've added|logged to your|added .* main menu)\b/i.test(
        replyText
      ) &&
      ((state.plannedLogMeals?.length || 0) > 0 ||
        (state.plannedSaveGlobalFoods?.length || 0) > 0)
    ) {
      replyText +=
        "\n\n*(Note: Could not save automatically right now — please tap `+ Add` below or add from Diary.)*";
    }

    await supabase.from("chat_messages").insert({
      user_id: state.userId,
      role: "assistant",
      content: replyText,
    });

    // Non-blocking long-term memory summarization every 6 messages
    void (async () => {
      try {
        const { count } = await supabase
          .from("chat_messages")
          .select("id", { count: "exact", head: true })
          .eq("user_id", state.userId);
        const totalCount = count ?? 0;
        if (totalCount >= 6 && totalCount % 6 === 0) {
          const memModel = getCoachChatModel({ hasImage: false });
          const memRes = await memModel.invoke([
            new HumanMessage(
              `Summarize key long-term nutrition preferences, favorite Indian dishes, and coaching goals in 3 concise sentences:\nExisting memory: ${state.memorySummary}\nLatest Q: ${state.userMessage}\nLatest A: ${replyText.slice(
                0,
                700
              )}`
            ),
          ]);
          const newSummary = extractTextFromLangChainMessage(memRes).trim();
          if (newSummary) {
            await supabase.from("user_memory").upsert(
              {
                user_id: state.userId,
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

    return { finalReply: replyText };
  };

  const graph = new StateGraph(CoachGraphState)
    .addNode("load_context", loadContextNode)
    .addNode("reason_and_plan", reasonAndPlanNode)
    .addNode("validate_and_execute", validateAndExecuteNode)
    .addNode("finalize_reply", finalizeReplyNode)
    .addEdge(START, "load_context")
    .addEdge("load_context", "reason_and_plan")
    .addEdge("reason_and_plan", "validate_and_execute")
    .addEdge("validate_and_execute", "finalize_reply")
    .addEdge("finalize_reply", END)
    .compile();

  const finalState = await graph.invoke({
    userId: input.userId,
    userEmail: input.userEmail,
    userMessage: input.userMessage,
    imageBase64: input.imageBase64,
    mimeType: input.mimeType,
    todayDate,
    sevenDaysAgo,
    profile: null,
    profileError: null,
    firstName: "there",
    recentHistory: [],
    memorySummary: "",
    systemPrompt: "",
    todaySteps: 0,
    todayWaterMl: 0,
    waterTargetMl: 4000,
    todayMealsList: [],
    plannedIntent: "advise",
    plannedReply: "",
    plannedLogMeals: [],
    plannedSaveCustomFoods: [],
    plannedSaveGlobalFoods: [],
    plannedLogWaterMl: 0,
    plannedSuggestedMeals: [],
    loggedMeals: [],
    savedCustomFoods: [],
    savedGlobalFoods: [],
    globalFoodErrors: [],
    loggedWaterMl: 0,
    newTodayWaterMl: 0,
    suggestedMeals: [],
    finalReply: "",
  });

  if (finalState.profileError) {
    return {
      error: finalState.profileError,
      statusCode: 400,
      reply: "",
      intent: "advise",
      loggedMeals: [],
      savedCustomFoods: [],
      savedGlobalFoods: [],
      loggedWaterMl: 0,
      newTodayWaterMl: 0,
      suggestedMeals: [],
    };
  }

  return {
    reply: finalState.finalReply,
    intent: finalState.plannedIntent,
    loggedMeals: finalState.loggedMeals ?? [],
    savedCustomFoods: finalState.savedCustomFoods ?? [],
    savedGlobalFoods: finalState.savedGlobalFoods ?? [],
    loggedWaterMl: finalState.loggedWaterMl ?? 0,
    newTodayWaterMl: finalState.newTodayWaterMl ?? 0,
    suggestedMeals: finalState.suggestedMeals ?? [],
  };
}
