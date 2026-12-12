import Dexie, { type Table } from "dexie";
import type { DietType } from "@/lib/nutrition";

export type CuisineFilter =
  | "all"
  | "indian"
  | "regional"
  | "packaged"
  | "western"
  | "supplement";

export interface FoodItem {
  id: number;
  name: string;
  local_names: string | null;
  aliases?: string | null;
  serving_label: string;
  serving_grams: number;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number;
  diet_type: DietType;
  source: string;
  cuisine?: string;
  region?: string;
  is_core_offline?: boolean;
}

export interface OfflineMealLog {
  id: string;
  user_id: string;
  log_date: string;
  meal_slot: "breakfast" | "lunch" | "snack" | "dinner";
  food_name: string;
  quantity_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  trust_badge: string | null;
  created_at: string;
  synced: 0 | 1;
  deleted?: 0 | 1;
}

export interface OfflineStepLog {
  id: string;
  user_id: string;
  log_date: string;
  steps: number;
  weight_kg: number | null;
  water_ml?: number;
  synced: 0 | 1;
}

export interface OfflineWorkoutLog {
  id: string;
  user_id: string;
  log_date: string;
  exercise_id: string;
  exercise_name: string;
  muscle_group: string;
  equipment: string;
  sets: number;
  reps: number;
  weight_kg: number;
  estimated_kcal: number;
  created_at: string;
  synced: 0 | 1;
  deleted?: 0 | 1;
}

export interface ComboMealItem {
  food_name: string;
  quantity_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface OfflineSavedCombo {
  id: string;
  user_id: string;
  name: string;
  default_slot: "breakfast" | "lunch" | "snack" | "dinner";
  items: ComboMealItem[];
  total_kcal: number;
  total_protein_g: number;
  created_at: string;
  synced: 0 | 1;
  deleted?: 0 | 1;
}

export interface SyncMeta {
  key: string;
  value: string;
}

class DesiMacroDexie extends Dexie {
  foods!: Table<FoodItem, number>;
  meal_logs!: Table<OfflineMealLog, string>;
  step_logs!: Table<OfflineStepLog, string>;
  workout_logs!: Table<OfflineWorkoutLog, string>;
  saved_combos!: Table<OfflineSavedCombo, string>;
  meta!: Table<SyncMeta, string>;

  constructor() {
    super("DesiMacroOfflineDB");
    this.version(1).stores({
      foods: "id, name, diet_type",
      meal_logs: "id, [user_id+log_date], log_date, synced",
      step_logs: "id, [user_id+log_date], log_date, synced",
      meta: "key",
    });
    this.version(2).stores({
      foods: "id, name, diet_type",
      meal_logs: "id, [user_id+log_date], log_date, synced",
      step_logs: "id, [user_id+log_date], log_date, synced",
      meta: "key",
    });
    this.version(3).stores({
      foods: "id, name, diet_type, cuisine",
      meal_logs: "id, user_id, [user_id+log_date], log_date, synced",
      step_logs: "id, user_id, [user_id+log_date], log_date, synced",
      workout_logs: "id, user_id, [user_id+log_date], log_date, synced",
      meta: "key",
    });
    this.version(4)
      .stores({
        foods: "id, name, diet_type, cuisine",
        meal_logs: "id, user_id, [user_id+log_date], log_date, synced",
        step_logs: "id, user_id, [user_id+log_date], log_date, synced",
        workout_logs: "id, user_id, [user_id+log_date], log_date, synced",
        meta: "key",
      })
      .upgrade(async (tx) => {
        await tx.table("foods").clear();
        await tx.table("meta").delete("foods_synced_at");
        await tx.table("meta").delete("foods_cache_version");
      });
    this.version(5)
      .stores({
        foods: "id, name, diet_type, cuisine",
        meal_logs: "id, user_id, [user_id+log_date], log_date, synced",
        step_logs: "id, user_id, [user_id+log_date], log_date, synced",
        workout_logs: "id, user_id, [user_id+log_date], log_date, synced",
        meta: "key",
      })
      .upgrade(async (tx) => {
        await tx.table("foods").clear();
        await tx.table("meta").delete("foods_synced_at");
        await tx.table("meta").delete("foods_cache_version");
      });
    this.version(6).stores({
      foods: "id, name, diet_type, cuisine",
      meal_logs: "id, user_id, [user_id+log_date], log_date, synced",
      step_logs: "id, user_id, [user_id+log_date], log_date, synced",
      workout_logs: "id, user_id, [user_id+log_date], log_date, synced",
      saved_combos: "id, user_id, synced",
      meta: "key",
    });
  }
}

let dbInstance: DesiMacroDexie | null = null;
const ACTIVE_USER_KEY = "desimacro-active-user";

export function getDb(): DesiMacroDexie | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (!dbInstance) {
    dbInstance = new DesiMacroDexie();
  }
  return dbInstance;
}

/**
 * Clears all per-user private offline tables (keeping shared public `foods`).
 * Must be called on sign-out and whenever the signed-in user changes.
 */
export async function clearPrivateLocalCache(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(ACTIVE_USER_KEY);
    localStorage.removeItem("kaizen-session-cache-v1");
    localStorage.removeItem("kaizen-session-cache-v2");
    localStorage.removeItem("kaizen-latest-gps-route");
    localStorage.removeItem("kaizen-hydration-next-at");
    localStorage.removeItem("kaizen-hydration-reminder-on");
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith("kaizen-bodyfat-v1:")) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore storage failures
  }
  const db = getDb();
  if (!db) return;
  await db.transaction(
    "rw",
    db.meal_logs,
    db.step_logs,
    db.workout_logs,
    db.saved_combos,
    async () => {
      await db.meal_logs.clear();
      await db.step_logs.clear();
      await db.workout_logs.clear();
      await db.saved_combos.clear();
    }
  );
}

/**
 * Guarantees IndexedDB private tables belong strictly to `userId`.
 * If a different user was previously active on this device, wipes private tables immediately.
 */
export async function ensureActiveUserCache(userId: string): Promise<void> {
  if (typeof window === "undefined" || !userId) return;
  let storedUser: string | null = null;
  try {
    storedUser = localStorage.getItem(ACTIVE_USER_KEY);
  } catch {
    storedUser = null;
  }

  const db = getDb();
  if (storedUser !== userId) {
    if (db) {
      await db.transaction(
        "rw",
        db.meal_logs,
        db.step_logs,
        db.workout_logs,
        db.saved_combos,
        async () => {
          await db.meal_logs.where("user_id").notEqual(userId).delete();
          await db.step_logs.where("user_id").notEqual(userId).delete();
          await db.workout_logs.where("user_id").notEqual(userId).delete();
          await db.saved_combos.where("user_id").notEqual(userId).delete();
        }
      );
    }
    try {
      localStorage.setItem(ACTIVE_USER_KEY, userId);
    } catch {
      // ignore
    }
  }
}

export type DietFilter = "all" | DietType;

const ALLOWED_DIETS_BY_FILTER: Record<DietFilter, DietType[]> = {
  all: ["veg", "egg", "non_veg"],
  veg: ["veg"],
  egg: ["veg", "egg"],
  non_veg: ["veg", "egg", "non_veg"],
};

function bigrams(str: string): Set<string> {
  const clean = str.toLowerCase().replace(/[^a-z0-9]/g, "");
  const set = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

function similarityScore(query: string, target: string): number {
  const q = query.toLowerCase().trim();
  const t = target.toLowerCase();
  if (!q) return 1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 85;
  if (t.includes(q)) return 70;

  const qTokens = q.split(/\s+/).filter(Boolean);
  const tokenHits = qTokens.filter((tok) => t.includes(tok)).length;
  if (tokenHits > 0) {
    return 40 + Math.round((tokenHits / qTokens.length) * 25);
  }

  if (q.length < 3) return 0;
  const qBi = bigrams(q);
  const tBi = bigrams(t);
  if (qBi.size === 0 || tBi.size === 0) return 0;

  let overlap = 0;
  for (const bg of qBi) {
    if (tBi.has(bg)) overlap++;
  }
  const dice = (2 * overlap) / (qBi.size + tBi.size);
  return dice >= 0.42 ? Math.round(dice * 38) : 0;
}

export function findMatchedAlias(
  food: Pick<FoodItem, "name" | "local_names" | "aliases">,
  query: string
): string | null {
  const q = query.trim().toLowerCase();
  if (!q || food.name.toLowerCase().includes(q)) return null;
  const rawAliases = [food.aliases, food.local_names]
    .filter(Boolean)
    .join(",");
  const tokens = rawAliases
    .split(/[,/|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hit = tokens.find((tok) => tok.toLowerCase().includes(q));
  return hit ?? null;
}

/**
 * Instant typo-tolerant search over cached core IndexedDB foods.
 */
export async function searchFoodsOffline(
  query: string,
  dietFilter: DietFilter = "all",
  limit = 40,
  cuisineFilter: CuisineFilter = "all"
): Promise<FoodItem[]> {
  const db = getDb();
  if (!db) return [];

  const allowed = ALLOWED_DIETS_BY_FILTER[dietFilter];
  let allFoods = await db.foods.where("diet_type").anyOf(allowed).toArray();

  if (cuisineFilter !== "all") {
    allFoods = allFoods.filter(
      (f) => (f.cuisine || "indian").toLowerCase() === cuisineFilter
    );
  }

  const trimmed = query.trim();
  if (!trimmed) {
    const priorityRegex =
      /(roti|chapati|dal|paneer|rice|poha|idli|dosa|egg|omelette|chicken|curd|luchi|puri|vada pav)/i;
    return allFoods
      .sort((a, b) => {
        const aCurated = a.source?.includes("Curated") || a.cuisine === "regional" ? 1 : 0;
        const bCurated = b.source?.includes("Curated") || b.cuisine === "regional" ? 1 : 0;
        if (aCurated !== bCurated) return bCurated - aCurated;
        const aHit = priorityRegex.test(a.name) ? 1 : 0;
        const bHit = priorityRegex.test(b.name) ? 1 : 0;
        if (aHit !== bHit) return bHit - aHit;
        return a.name.localeCompare(b.name);
      })
      .slice(0, limit);
  }

  const scored: Array<{ item: FoodItem; score: number }> = [];
  for (const item of allFoods) {
    let score = Math.max(
      similarityScore(trimmed, item.name),
      item.local_names ? similarityScore(trimmed, item.local_names) : 0,
      item.aliases ? similarityScore(trimmed, item.aliases) : 0
    );
    if (score > 0 && (item.source?.includes("Curated") || item.cuisine === "regional")) {
      score += 6;
    }
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.name.localeCompare(b.item.name);
  });

  return scored.slice(0, limit).map((s) => s.item);
}
