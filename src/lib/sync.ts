import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ensureActiveUserCache,
  getDb,
  scoreFoodQuery,
  type CuisineFilter,
  type DietFilter,
  type FoodItem,
  type OfflineMealLog,
  type OfflineSavedCombo,
  type OfflineStepLog,
  type OfflineWorkoutLog,
} from "@/lib/db";

const FOODS_SYNC_TTL_MS = 24 * 60 * 60 * 1000;
const FOODS_CACHE_VERSION = "v10";

/**
 * Populates Dexie IndexedDB `foods` strictly with `is_core_offline = true` items
 * from Supabase `public.foods` (falling back to `/data/indian_foods.json`).
 */
export async function syncFoodsToIndexedDb(
  supabase: SupabaseClient
): Promise<number> {
  const db = getDb();
  if (!db) return 0;

  const existingCount = await db.foods.count();
  const [metaRow, versionRow] = await Promise.all([
    db.meta.get("foods_synced_at"),
    db.meta.get("foods_cache_version"),
  ]);
  const lastSync = metaRow ? Number(metaRow.value) : 0;
  const isCurrentVersion = versionRow?.value === FOODS_CACHE_VERSION;
  const isFresh =
    isCurrentVersion &&
    existingCount > 0 &&
    Number.isFinite(lastSync) &&
    Date.now() - lastSync < FOODS_SYNC_TTL_MS;

  if (isFresh) {
    return existingCount;
  }

  let loadedFoods: FoodItem[] = [];

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const pageSize = 1000;
      let from = 0;
      while (loadedFoods.length < 3500) {
        const res = await supabase
          .from("foods")
          .select(
            "id, name, local_names, aliases, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_type, source, cuisine, region, is_core_offline"
          )
          .eq("is_core_offline", true)
          .order("id", { ascending: true })
          .range(from, from + pageSize - 1);

        if (res.error) {
          // Graceful fallback if new columns haven't been migrated yet
          const legacyRes = await supabase
            .from("foods")
            .select(
              "id, name, local_names, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_type, source"
            )
            .order("id", { ascending: true })
            .range(0, 1499);
          if (legacyRes.data && legacyRes.data.length > 0) {
            loadedFoods = legacyRes.data as FoodItem[];
          }
          break;
        }

        if (!res.data || res.data.length === 0) break;
        loadedFoods = loadedFoods.concat(res.data as FoodItem[]);
        if (res.data.length < pageSize) break;
        from += pageSize;
      }
    } catch {
      // Fall through to local JSON seed
    }
  }

  const hasCuratedOrRegional = loadedFoods.some(
    (f) => f.source?.includes("Curated") || f.cuisine === "regional"
  );
  const hasSupplements = loadedFoods.some((f) => f.cuisine === "supplement");
  const hasEverydayMenus = loadedFoods.some(
    (f) => f.source === "Curated Shop & Cafe"
  );
  const hasDrinksSweets = loadedFoods.some(
    (f) => f.source === "Curated Drinks & Mithai"
  );
  const hasRestaurantMenus = loadedFoods.some(
    (f) => f.source === "Curated Restaurant Menu"
  );
  const hasEggAccuracyFix = loadedFoods.some(
    (f) => f.name === "Egg Omelette (1 Egg, Home Style)"
  );
  const hasQsrAndMcdonalds = loadedFoods.some(
    (f) => f.source === "McDonald's India Official"
  );
  if (
    loadedFoods.length === 0 ||
    !hasCuratedOrRegional ||
    !hasSupplements ||
    !hasEverydayMenus ||
    !hasDrinksSweets ||
    !hasRestaurantMenus ||
    !hasEggAccuracyFix ||
    !hasQsrAndMcdonalds
  ) {
    try {
      const res = await fetch("/data/indian_foods.json");
      if (res.ok) {
        const seedFoods = (await res.json()) as FoodItem[];
        if (loadedFoods.length === 0) {
          loadedFoods = seedFoods;
        } else {
          const seedByName = new Map(
            seedFoods.map((s) => [s.name.toLowerCase(), s])
          );
          const mergedRemote = loadedFoods.map((item) => {
            const match = seedByName.get(item.name.toLowerCase());
            if (match && match.source?.startsWith("Curated")) {
              return { ...match, id: item.id };
            }
            return item;
          });
          const existingNames = new Set(
            mergedRemote.map((f) => f.name.toLowerCase())
          );
          const extra = seedFoods.filter(
            (s) => !existingNames.has(s.name.toLowerCase())
          );
          loadedFoods = [...extra, ...mergedRemote].slice(0, 3500);
        }
      }
    } catch {
      // Ignore if offline
    }
  }

  // Also merge any user-scanned private menu dishes from public.user_custom_foods
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const { data: customRows, error: customErr } = await supabase
        .from("user_custom_foods")
        .select(
          "name, local_names, aliases, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_type, cuisine, source"
        )
        .limit(300);
      if (!customErr && customRows && customRows.length > 0) {
        const existingLower = new Set(loadedFoods.map((f) => f.name.toLowerCase()));
        customRows.forEach((row, idx) => {
          const name = String(row.name || "").trim();
          if (!name || existingLower.has(name.toLowerCase())) return;
          existingLower.add(name.toLowerCase());
          loadedFoods.push({
            id: -100000 - idx,
            name,
            local_names: (row.local_names as string | null) ?? null,
            aliases: (row.aliases as string | null) ?? undefined,
            serving_label: String(row.serving_label || "1 serving"),
            serving_grams: Number(row.serving_grams || 100),
            kcal_100g: Number(row.kcal_100g || 0),
            protein_100g: Number(row.protein_100g || 0),
            carbs_100g: Number(row.carbs_100g || 0),
            fat_100g: Number(row.fat_100g || 0),
            fiber_100g: Number(row.fiber_100g || 0),
            diet_type: (row.diet_type as FoodItem["diet_type"]) || "veg",
            source: String(row.source || "Scanned Menu"),
            cuisine: String(row.cuisine || "regional"),
            is_core_offline: true,
          });
        });
      }
    } catch {
      // Ignore if table not migrated yet or offline
    }
  }

  if (loadedFoods.length > 0) {
    await db.transaction("rw", db.foods, db.meta, async () => {
      await db.foods.clear();
      await db.foods.bulkPut(loadedFoods);
      await db.meta.put({
        key: "foods_synced_at",
        value: String(Date.now()),
      });
      await db.meta.put({
        key: "foods_cache_version",
        value: FOODS_CACHE_VERSION,
      });
    });
    return loadedFoods.length;
  }

  return existingCount;
}

/**
 * Flushes unsynced local meal_logs, step_logs, and workout_logs strictly for `userId`.
 */
export async function flushOfflineQueue(
  supabase: SupabaseClient,
  userId: string
): Promise<{ mealsSynced: number; stepsSynced: number; workoutsSynced: number }> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  if (!db) return { mealsSynced: 0, stepsSynced: 0, workoutsSynced: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { mealsSynced: 0, stepsSynced: 0, workoutsSynced: 0 };
  }

  let mealsSynced = 0;
  let stepsSynced = 0;
  let workoutsSynced = 0;

  const pendingMeals = await db.meal_logs
    .where("user_id")
    .equals(userId)
    .filter((m) => m.synced === 0)
    .toArray();

  const toDelete = pendingMeals.filter((m) => m.deleted === 1);
  const toUpsert = pendingMeals.filter((m) => m.deleted !== 1);

  if (toDelete.length > 0) {
    const deleteIds = toDelete.map((m) => m.id);
    const { error } = await supabase
      .from("meal_logs")
      .delete()
      .in("id", deleteIds)
      .eq("user_id", userId);
    if (!error) {
      await db.meal_logs.bulkDelete(deleteIds);
      mealsSynced += deleteIds.length;
    }
  }

  if (toUpsert.length > 0) {
    const payload = toUpsert.map((m) => ({
      id: m.id,
      user_id: m.user_id,
      log_date: m.log_date,
      meal_slot: m.meal_slot,
      food_name: m.food_name,
      quantity_label: m.quantity_label,
      kcal: m.kcal,
      protein_g: m.protein_g,
      carbs_g: m.carbs_g,
      fat_g: m.fat_g,
      trust_badge: m.trust_badge ?? "verified_db",
      created_at: m.created_at,
    }));

    const { error } = await supabase
      .from("meal_logs")
      .upsert(payload, { onConflict: "id" });

    if (!error) {
      await db.meal_logs.bulkPut(
        toUpsert.map((m) => ({ ...m, synced: 1 as const }))
      );
      mealsSynced += toUpsert.length;
    }
  }

  const pendingSteps = await db.step_logs
    .where("user_id")
    .equals(userId)
    .filter((s) => s.synced === 0)
    .toArray();

  if (pendingSteps.length > 0) {
    const payload = pendingSteps.map((s) => ({
      id: s.id,
      user_id: s.user_id,
      log_date: s.log_date,
      steps: s.steps,
      weight_kg: s.weight_kg,
      water_ml: s.water_ml ?? 0,
    }));

    let { error } = await supabase
      .from("step_logs")
      .upsert(payload, { onConflict: "user_id,log_date" });

    if (error && error.message.toLowerCase().includes("water_ml")) {
      const fallbackPayload = pendingSteps.map((s) => ({
        id: s.id,
        user_id: s.user_id,
        log_date: s.log_date,
        steps: s.steps,
        weight_kg: s.weight_kg,
      }));
      ({ error } = await supabase
        .from("step_logs")
        .upsert(fallbackPayload, { onConflict: "user_id,log_date" }));
    }

    if (!error) {
      await db.step_logs.bulkPut(
        pendingSteps.map((s) => ({ ...s, synced: 1 as const }))
      );
      stepsSynced += pendingSteps.length;
    }
  }

  const pendingWorkouts = await db.workout_logs
    .where("user_id")
    .equals(userId)
    .filter((w) => w.synced === 0)
    .toArray();

  const wToDelete = pendingWorkouts.filter((w) => w.deleted === 1);
  const wToUpsert = pendingWorkouts.filter((w) => w.deleted !== 1);

  if (wToDelete.length > 0) {
    const deleteIds = wToDelete.map((w) => w.id);
    const { error } = await supabase
      .from("workout_logs")
      .delete()
      .in("id", deleteIds)
      .eq("user_id", userId);
    if (!error) {
      await db.workout_logs.bulkDelete(deleteIds);
      workoutsSynced += deleteIds.length;
    }
  }

  if (wToUpsert.length > 0) {
    const payload = wToUpsert.map((w) => ({
      id: w.id,
      user_id: w.user_id,
      log_date: w.log_date,
      exercise_id: w.exercise_id,
      exercise_name: w.exercise_name,
      muscle_group: w.muscle_group,
      equipment: w.equipment,
      sets: w.sets,
      reps: w.reps,
      weight_kg: w.weight_kg,
      estimated_kcal: w.estimated_kcal,
      created_at: w.created_at,
    }));

    const { error } = await supabase
      .from("workout_logs")
      .upsert(payload, { onConflict: "id" });

    if (!error) {
      await db.workout_logs.bulkPut(
        wToUpsert.map((w) => ({ ...w, synced: 1 as const }))
      );
      workoutsSynced += wToUpsert.length;
    }
  }

  return { mealsSynced, stepsSynced, workoutsSynced };
}

export async function cacheRemoteMealsForDate(
  userId: string,
  logDate: string,
  remoteMeals: Array<{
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
    created_at?: string;
  }>
): Promise<OfflineMealLog[]> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  if (!db) {
    return remoteMeals.map((m) => ({
      ...m,
      created_at: m.created_at ?? new Date().toISOString(),
      synced: 1 as const,
      deleted: 0 as const,
    }));
  }

  const localForDate = await db.meal_logs
    .where("[user_id+log_date]")
    .equals([userId, logDate])
    .toArray();

  const unsyncedMap = new Map(
    localForDate.filter((m) => m.synced === 0).map((m) => [m.id, m])
  );

  const merged: OfflineMealLog[] = [];
  for (const rm of remoteMeals) {
    const localOverride = unsyncedMap.get(rm.id);
    if (localOverride) {
      merged.push(localOverride);
      unsyncedMap.delete(rm.id);
    } else {
      merged.push({
        id: rm.id,
        user_id: rm.user_id,
        log_date: rm.log_date,
        meal_slot: rm.meal_slot,
        food_name: rm.food_name,
        quantity_label: rm.quantity_label,
        kcal: Number(rm.kcal),
        protein_g: Number(rm.protein_g),
        carbs_g: Number(rm.carbs_g),
        fat_g: Number(rm.fat_g),
        trust_badge: rm.trust_badge ?? "verified_db",
        created_at: rm.created_at ?? new Date().toISOString(),
        synced: 1,
        deleted: 0,
      });
    }
  }

  for (const remainingLocal of unsyncedMap.values()) {
    merged.push(remainingLocal);
  }

  await db.transaction("rw", db.meal_logs, async () => {
    const oldSyncedIds = localForDate
      .filter((m) => m.synced === 1)
      .map((m) => m.id);
    if (oldSyncedIds.length > 0) {
      await db.meal_logs.bulkDelete(oldSyncedIds);
    }
    if (merged.length > 0) {
      await db.meal_logs.bulkPut(merged);
    }
  });

  return merged.filter((m) => m.deleted !== 1);
}

export async function cacheRemoteStepLogForDate(
  userId: string,
  logDate: string,
  remoteStep: {
    id: string;
    user_id: string;
    log_date: string;
    steps: number;
    weight_kg: number | null;
    water_ml?: number | null;
  } | null
): Promise<OfflineStepLog | null> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  if (!db) {
    return remoteStep
      ? {
          ...remoteStep,
          water_ml: remoteStep.water_ml ?? 0,
          synced: 1,
        }
      : null;
  }

  const localRows = await db.step_logs
    .where("[user_id+log_date]")
    .equals([userId, logDate])
    .toArray();
  const localUnsynced = localRows.find((r) => r.synced === 0);

  if (localUnsynced) {
    return localUnsynced;
  }

  if (remoteStep) {
    const existingLocal = localRows[0];
    const record: OfflineStepLog = {
      id: remoteStep.id,
      user_id: remoteStep.user_id,
      log_date: remoteStep.log_date,
      steps: remoteStep.steps,
      weight_kg: remoteStep.weight_kg,
      water_ml:
        remoteStep.water_ml !== undefined && remoteStep.water_ml !== null
          ? Number(remoteStep.water_ml)
          : (existingLocal?.water_ml ?? 0),
      synced: 1,
    };
    await db.step_logs.put(record);
    return record;
  }

  return localRows[0] ?? null;
}

export async function cacheRemoteWorkoutsForDate(
  userId: string,
  logDate: string,
  remoteWorkouts: Array<Omit<OfflineWorkoutLog, "synced" | "deleted">>
): Promise<OfflineWorkoutLog[]> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  if (!db) {
    return remoteWorkouts.map((w) => ({ ...w, synced: 1, deleted: 0 }));
  }

  const localForDate = await db.workout_logs
    .where("[user_id+log_date]")
    .equals([userId, logDate])
    .toArray();

  const unsyncedMap = new Map(
    localForDate.filter((w) => w.synced === 0).map((w) => [w.id, w])
  );

  const merged: OfflineWorkoutLog[] = [];
  for (const rw of remoteWorkouts) {
    const localOverride = unsyncedMap.get(rw.id);
    if (localOverride) {
      merged.push(localOverride);
      unsyncedMap.delete(rw.id);
    } else {
      merged.push({
        ...rw,
        synced: 1,
        deleted: 0,
      });
    }
  }

  for (const rem of unsyncedMap.values()) {
    merged.push(rem);
  }

  await db.transaction("rw", db.workout_logs, async () => {
    const oldSyncedIds = localForDate
      .filter((w) => w.synced === 1)
      .map((w) => w.id);
    if (oldSyncedIds.length > 0) {
      await db.workout_logs.bulkDelete(oldSyncedIds);
    }
    if (merged.length > 0) {
      await db.workout_logs.bulkPut(merged);
    }
  });

  return merged.filter((w) => w.deleted !== 1);
}

export async function saveMealOfflineFirst(
  supabase: SupabaseClient,
  meal: Omit<OfflineMealLog, "synced" | "deleted">
): Promise<OfflineMealLog> {
  await ensureActiveUserCache(meal.user_id);
  const db = getDb();
  const localRow: OfflineMealLog = {
    ...meal,
    synced: 0,
    deleted: 0,
  };

  if (db) {
    await db.meal_logs.put(localRow);
  }

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const { error } = await supabase.from("meal_logs").upsert(
        {
          id: meal.id,
          user_id: meal.user_id,
          log_date: meal.log_date,
          meal_slot: meal.meal_slot,
          food_name: meal.food_name,
          quantity_label: meal.quantity_label,
          kcal: meal.kcal,
          protein_g: meal.protein_g,
          carbs_g: meal.carbs_g,
          fat_g: meal.fat_g,
          trust_badge: meal.trust_badge ?? "verified_db",
          created_at: meal.created_at,
        },
        { onConflict: "id" }
      );

      if (!error) {
        const syncedRow: OfflineMealLog = { ...localRow, synced: 1 };
        if (db) await db.meal_logs.put(syncedRow);
        return syncedRow;
      }
    } catch {
      // Queued in Dexie
    }
  }

  return localRow;
}

export async function deleteMealOfflineFirst(
  supabase: SupabaseClient,
  userId: string,
  mealId: string
): Promise<void> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const { error } = await supabase
        .from("meal_logs")
        .delete()
        .eq("id", mealId)
        .eq("user_id", userId);
      if (!error) {
        if (db) await db.meal_logs.delete(mealId);
        return;
      }
    } catch {
      // Mark deleted offline
    }
  }

  if (db) {
    const existing = await db.meal_logs.get(mealId);
    if (existing && existing.user_id === userId) {
      if (existing.synced === 0 && existing.deleted !== 1) {
        await db.meal_logs.delete(mealId);
      } else {
        await db.meal_logs.put({ ...existing, synced: 0, deleted: 1 });
      }
    }
  }
}

export async function saveStepsOfflineFirst(
  supabase: SupabaseClient,
  stepRecord: Omit<OfflineStepLog, "synced">
): Promise<OfflineStepLog> {
  await ensureActiveUserCache(stepRecord.user_id);
  const db = getDb();
  const localRow: OfflineStepLog = {
    ...stepRecord,
    water_ml: stepRecord.water_ml ?? 0,
    synced: 0,
  };

  if (db) {
    await db.step_logs.put(localRow);
  }

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      let { data, error } = await supabase
        .from("step_logs")
        .upsert(
          {
            id: stepRecord.id,
            user_id: stepRecord.user_id,
            log_date: stepRecord.log_date,
            steps: stepRecord.steps,
            weight_kg: stepRecord.weight_kg,
            water_ml: stepRecord.water_ml ?? 0,
          },
          { onConflict: "user_id,log_date" }
        )
        .select("id, user_id, log_date, steps, weight_kg, water_ml")
        .single();

      if (error && error.message.toLowerCase().includes("water_ml")) {
        const fallback = await supabase
          .from("step_logs")
          .upsert(
            {
              id: stepRecord.id,
              user_id: stepRecord.user_id,
              log_date: stepRecord.log_date,
              steps: stepRecord.steps,
              weight_kg: stepRecord.weight_kg,
            },
            { onConflict: "user_id,log_date" }
          )
          .select("id, user_id, log_date, steps, weight_kg")
          .single();
        data = fallback.data
          ? { ...fallback.data, water_ml: stepRecord.water_ml ?? 0 }
          : null;
        error = fallback.error;
      }

      if (!error && data) {
        const syncedRow: OfflineStepLog = {
          ...(data as Omit<OfflineStepLog, "synced">),
          water_ml: Number(
            (data as { water_ml?: number | null }).water_ml ??
              stepRecord.water_ml ??
              0
          ),
          synced: 1,
        };
        if (db) {
          if (syncedRow.id !== stepRecord.id) {
            await db.step_logs.delete(stepRecord.id);
          }
          await db.step_logs.put(syncedRow);
        }
        return syncedRow;
      }
    } catch {
      // Remain queued
    }
  }

  return localRow;
}

export async function saveWorkoutOfflineFirst(
  supabase: SupabaseClient,
  workout: Omit<OfflineWorkoutLog, "synced" | "deleted">
): Promise<OfflineWorkoutLog> {
  await ensureActiveUserCache(workout.user_id);
  const db = getDb();
  const localRow: OfflineWorkoutLog = {
    ...workout,
    synced: 0,
    deleted: 0,
  };

  if (db) {
    await db.workout_logs.put(localRow);
  }

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const { error } = await supabase.from("workout_logs").upsert(
        {
          id: workout.id,
          user_id: workout.user_id,
          log_date: workout.log_date,
          exercise_id: workout.exercise_id,
          exercise_name: workout.exercise_name,
          muscle_group: workout.muscle_group,
          equipment: workout.equipment,
          sets: workout.sets,
          reps: workout.reps,
          weight_kg: workout.weight_kg,
          estimated_kcal: workout.estimated_kcal,
          created_at: workout.created_at,
        },
        { onConflict: "id" }
      );
      if (!error) {
        const syncedRow: OfflineWorkoutLog = { ...localRow, synced: 1 };
        if (db) await db.workout_logs.put(syncedRow);
        return syncedRow;
      }
    } catch {
      // Remain queued
    }
  }

  return localRow;
}

export async function deleteWorkoutOfflineFirst(
  supabase: SupabaseClient,
  userId: string,
  workoutId: string
): Promise<void> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const { error } = await supabase
        .from("workout_logs")
        .delete()
        .eq("id", workoutId)
        .eq("user_id", userId);
      if (!error) {
        if (db) await db.workout_logs.delete(workoutId);
        return;
      }
    } catch {
      // Mark deleted offline
    }
  }

  if (db) {
    const existing = await db.workout_logs.get(workoutId);
    if (existing && existing.user_id === userId) {
      if (existing.synced === 0 && existing.deleted !== 1) {
        await db.workout_logs.delete(workoutId);
      } else {
        await db.workout_logs.put({ ...existing, synced: 0, deleted: 1 });
      }
    }
  }
}

function matchesDietFilter(item: FoodItem, dietFilter: DietFilter): boolean {
  if (dietFilter === "all") return true;
  if (dietFilter === "veg") return item.diet_type === "veg";
  if (dietFilter === "egg")
    return item.diet_type === "veg" || item.diet_type === "egg";
  return true;
}

/**
 * Fetches remote matches via `search_foods_v2` RPC (with `.ilike` fallback)
 * and merges them seamlessly with local Dexie `is_core_offline` hits.
 */
export async function mergeRemoteFoodSearch(
  supabase: SupabaseClient,
  localHits: FoodItem[],
  query: string,
  dietFilter: DietFilter,
  cuisineFilter: CuisineFilter,
  maxResults = 30
): Promise<FoodItem[]> {
  const trimmed = query.trim();
  if (
    trimmed.length < 2 ||
    (typeof navigator !== "undefined" && !navigator.onLine)
  ) {
    return localHits;
  }

  let remoteRows: FoodItem[] = [];
  try {
    const rpcRes = await supabase.rpc("search_foods_v2", {
      q: trimmed,
      cuisine_filter: cuisineFilter,
      max_results: maxResults,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      remoteRows = rpcRes.data as FoodItem[];
    } else {
      let req = supabase
        .from("foods")
        .select(
          "id, name, local_names, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, diet_type, source"
        )
        .ilike("name", `%${trimmed}%`)
        .limit(maxResults);
      if (dietFilter === "veg") {
        req = req.eq("diet_type", "veg");
      } else if (dietFilter === "egg") {
        req = req.in("diet_type", ["veg", "egg"]);
      }
      const { data } = await req;
      if (data) remoteRows = data as FoodItem[];
    }
  } catch {
    return localHits;
  }

  const seen = new Set<string>();
  const combined: FoodItem[] = [];

  for (const item of localHits) {
    const key = item.name.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(item);
    }
  }

  for (const item of remoteRows) {
    if (!matchesDietFilter(item, dietFilter)) continue;
    if (
      cuisineFilter !== "all" &&
      (item.cuisine || "indian") !== cuisineFilter
    ) {
      continue;
    }
    const key = item.name.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(item);
    }
  }

  const scored = combined.map((item) => ({
    item,
    score: scoreFoodQuery(trimmed, item),
  }));
  const hasStrongMatch = scored.some((s) => s.score >= 60);
  const filtered = hasStrongMatch
    ? scored.filter((s) => s.score >= 50)
    : scored.filter((s) => s.score > 0);

  filtered.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.name.localeCompare(b.item.name);
  });

  return filtered
    .slice(0, Math.max(maxResults, localHits.length))
    .map((s) => s.item);
}

/**
 * Loads user's Saved Combos ("My Thalis") from Dexie + Supabase (strictly scoped by userId).
 */
export async function loadSavedCombos(
  supabase: SupabaseClient,
  userId: string
): Promise<OfflineSavedCombo[]> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  let localRows: OfflineSavedCombo[] = [];
  if (db) {
    localRows = await db.saved_combos
      .where("user_id")
      .equals(userId)
      .filter((c) => c.deleted !== 1)
      .toArray();
  }

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const { data, error } = await supabase
        .from("saved_combos")
        .select(
          "id, user_id, name, default_slot, items_json, total_kcal, total_protein_g, created_at"
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data)) {
        const remoteCombos: OfflineSavedCombo[] = data.map((r) => ({
          id: r.id,
          user_id: r.user_id,
          name: r.name,
          default_slot:
            (r.default_slot as OfflineSavedCombo["default_slot"]) || "lunch",
          items: Array.isArray(r.items_json) ? r.items_json : [],
          total_kcal: Number(r.total_kcal || 0),
          total_protein_g: Number(r.total_protein_g || 0),
          created_at: r.created_at || new Date().toISOString(),
          synced: 1,
          deleted: 0,
        }));

        const byId = new Map<string, OfflineSavedCombo>();
        for (const r of remoteCombos) byId.set(r.id, r);
        for (const l of localRows) {
          if (l.synced === 0) byId.set(l.id, l);
        }
        const merged = Array.from(byId.values()).sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        );
        if (db && remoteCombos.length > 0) {
          await db.saved_combos.bulkPut(remoteCombos);
        }
        return merged;
      }
    } catch {
      // Fallback to local Dexie rows
    }
  }

  return localRows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function saveComboOfflineFirst(
  supabase: SupabaseClient,
  combo: Omit<OfflineSavedCombo, "synced" | "deleted">
): Promise<OfflineSavedCombo> {
  await ensureActiveUserCache(combo.user_id);
  const db = getDb();
  const localItem: OfflineSavedCombo = {
    ...combo,
    synced: 0,
    deleted: 0,
  };
  if (db) {
    await db.saved_combos.put(localItem);
  }

  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      const { error } = await supabase.from("saved_combos").upsert(
        {
          id: combo.id,
          user_id: combo.user_id,
          name: combo.name,
          default_slot: combo.default_slot,
          items_json: combo.items,
          total_kcal: combo.total_kcal,
          total_protein_g: combo.total_protein_g,
          created_at: combo.created_at,
        },
        { onConflict: "id" }
      );
      if (!error) {
        const syncedItem: OfflineSavedCombo = { ...localItem, synced: 1 };
        if (db) await db.saved_combos.put(syncedItem);
        return syncedItem;
      }
    } catch {
      // Keep unsynced in Dexie
    }
  }

  return localItem;
}

export async function deleteSavedComboOfflineFirst(
  supabase: SupabaseClient,
  userId: string,
  comboId: string
): Promise<void> {
  await ensureActiveUserCache(userId);
  const db = getDb();
  if (db) {
    await db.saved_combos.delete(comboId);
  }
  if (typeof navigator === "undefined" || navigator.onLine) {
    try {
      await supabase
        .from("saved_combos")
        .delete()
        .eq("id", comboId)
        .eq("user_id", userId);
    } catch {
      // Ignore if offline or table missing
    }
  }
}
