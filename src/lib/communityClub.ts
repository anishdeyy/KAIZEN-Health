import type { SupabaseClient } from "@supabase/supabase-js";
import type { MealSlot } from "@/components/FoodSearchModal";

export type LeagueTier = "Bronze" | "Silver" | "Gold" | "Platinum" | "Diamond";
export type LifestylePlanId = "college" | "office" | "general";
export type CommunityActivityType =
  | "first_meal"
  | "workout"
  | "water"
  | "steps"
  | "streak"
  | "protein_goal";

export interface CommunityActivityItem {
  id: string;
  user_id: string;
  display_name: string;
  activity_type: CommunityActivityType;
  title: string;
  subtitle: string | null;
  xp_earned: number;
  kudos_count: number;
  created_at: string;
  viewer_kudos?: boolean;
}

export interface LeagueLeaderboardEntry {
  user_id: string;
  display_name: string;
  league: string;
  weekly_xp: number;
  streak: number;
  lifestyle_plan: string;
}

export interface LifestyleComboPreset {
  id: string;
  title: string;
  subtitle: string;
  mealSlot: MealSlot;
  portionLabel: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface LifestyleTrackConfig {
  id: LifestylePlanId;
  title: string;
  badge: string;
  summary: string;
  workoutTitle: string;
  workoutDuration: string;
  workoutExercises: string[];
  combos: LifestyleComboPreset[];
}

export const LEAGUE_TIERS: LeagueTier[] = [
  "Bronze",
  "Silver",
  "Gold",
  "Platinum",
  "Diamond",
];

export const LIFESTYLE_PLANS: LifestyleTrackConfig[] = [
  {
    id: "college",
    title: "College / Hostel",
    badge: "Budget & Mess-Friendly",
    summary:
      "Cheap high-protein upgrades you can make in a hostel kettle or add straight on top of mess meals.",
    workoutTitle: "20-Min No-Equipment Room Workout",
    workoutDuration: "20 mins · Room / Hostel",
    workoutExercises: [
      "Push-ups · 3 sets × 12 reps",
      "Bodyweight Squats · 3 sets × 15 reps",
      "Forearm Plank · 3 sets × 45 sec",
      "Superman Holds · 3 sets × 12 reps",
    ],
    combos: [
      {
        id: "college_eggs_sattu",
        title: "Boiled Eggs + Sattu / Dahi Combo",
        subtitle: "3 Boiled Eggs + 150g Dahi + 30g Roasted Sattu",
        mealSlot: "breakfast",
        portionLabel: "1 hostel combo",
        kcal: 435,
        proteinG: 31,
        carbsG: 26,
        fatG: 21,
      },
      {
        id: "college_mess_soya",
        title: "Mess Dal-Chawal + Soya Bhurji Hack",
        subtitle: "1 katori Dal + 1 katori Steamed Rice + 50g Boiled Soya",
        mealSlot: "lunch",
        portionLabel: "1 mess upgrade plate",
        kcal: 485,
        proteinG: 34,
        carbsG: 72,
        fatG: 6,
      },
      {
        id: "college_sprouts_peanut",
        title: "Sprouts & Peanut Kettle Snack",
        subtitle: "100g Moong Sprouts + 20g Roasted Peanuts",
        mealSlot: "snack",
        portionLabel: "1 bowl",
        kcal: 225,
        proteinG: 14,
        carbsG: 24,
        fatG: 9,
      },
    ],
  },
  {
    id: "office",
    title: "9-to-6 Office Pro",
    badge: "Desk & Tiffin-Friendly",
    summary:
      "Fast 5-minute breakfasts, portable dabba meals, and realistic step + evening training splits.",
    workoutTitle: "6k-Step Walk + 30-Min Evening Split",
    workoutDuration: "30 mins · Gym or Home",
    workoutExercises: [
      "15-min brisk post-lunch / evening walk (1,800 steps)",
      "Dumbbell / Push-Up Bench · 3 sets × 10 reps",
      "Dumbbell Rows / Inverted Rows · 3 sets × 12 reps",
      "Goblet Squats + Shoulder Press · 3 sets × 10 reps",
    ],
    combos: [
      {
        id: "office_whey_oats",
        title: "5-Min Whey + Oats + Egg Breakfast",
        subtitle: "1 Scoop Whey + 40g Oats + 2 Boiled Eggs",
        mealSlot: "breakfast",
        portionLabel: "1 quick breakfast",
        kcal: 465,
        proteinG: 39,
        carbsG: 34,
        fatG: 16,
      },
      {
        id: "office_tiffin_wrap",
        title: "Office Tiffin Paneer / Egg Wrap",
        subtitle: "2 Wheat Rotis + 120g Grilled Paneer & Veggies",
        mealSlot: "lunch",
        portionLabel: "1 tiffin roll",
        kcal: 515,
        proteinG: 29,
        carbsG: 46,
        fatG: 22,
      },
      {
        id: "office_desk_curd",
        title: "4 PM Desk Greek Yogurt Bowl",
        subtitle: "200g Hung Curd / Greek Yogurt + 1 Apple + 10 Almonds",
        mealSlot: "snack",
        portionLabel: "1 snack box",
        kcal: 275,
        proteinG: 18,
        carbsG: 26,
        fatG: 10,
      },
    ],
  },
  {
    id: "general",
    title: "General Fitness",
    badge: "Balanced Everyday",
    summary:
      "Sustainable everyday Indian meals paired with daily walking and 3x/week strength progression.",
    workoutTitle: "25-Min Full-Body Strength & Walk",
    workoutDuration: "25 mins · Flexible",
    workoutExercises: [
      "Incline or Standard Push-ups · 3 sets × 12 reps",
      "Lunges or Split Squats · 3 sets × 10 reps/leg",
      "Dead Hang / Plank · 3 sets × 40 sec",
      "20-min evening walk toward 6k+ daily steps",
    ],
    combos: [
      {
        id: "general_omelette_roti",
        title: "High-Protein Morning Plate",
        subtitle: "2-Egg Masala Omelette + 2 Tawa Roti + Tea",
        mealSlot: "breakfast",
        portionLabel: "1 breakfast plate",
        kcal: 430,
        proteinG: 21,
        carbsG: 44,
        fatG: 18,
      },
      {
        id: "general_thali_upgrade",
        title: "Balanced Thali Upgrade",
        subtitle: "150g Paneer / Chicken Curry + 2 Roti + 100g Curd",
        mealSlot: "lunch",
        portionLabel: "1 thali",
        kcal: 535,
        proteinG: 33,
        carbsG: 48,
        fatG: 21,
      },
      {
        id: "general_recovery_shake",
        title: "Post-Workout Whey & Banana",
        subtitle: "1 Scoop Whey + 1 Banana + 200ml Skim Milk",
        mealSlot: "snack",
        portionLabel: "1 shaker",
        kcal: 295,
        proteinG: 29,
        carbsG: 38,
        fatG: 2,
      },
    ],
  },
];

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "just now";
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays === 1) return "Yesterday";
  return `${diffDays}d ago`;
}

export function getInitials(name: string): string {
  const parts = (name || "KA").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "KA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getSundayResetCountdownIST(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(now.getTime() + istOffsetMs);
  const day = istNow.getUTCDay(); // 0 = Sun, 1 = Mon ...
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  const targetIst = new Date(
    Date.UTC(
      istNow.getUTCFullYear(),
      istNow.getUTCMonth(),
      istNow.getUTCDate() + daysUntilSunday,
      23,
      59,
      59
    )
  );
  const diffMs = Math.max(0, targetIst.getTime() - istNow.getTime());
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const d = Math.floor(totalHours / 24);
  const h = totalHours % 24;
  if (d > 0) return `${d}d ${h}h left`;
  const m = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${h}h ${m}m left`;
}

/**
 * Deduplicated daily milestone publisher:
 * - Fires at most once per activityType per local YYYY-MM-DD per user
 * - Strictly queries & updates `public.profiles` via `.eq("user_id", userId)`
 * - Respects `profiles.share_activity` for public feed cards
 * - Increments `profiles.weekly_xp` (and optional streak) cleanly and notifies UI listeners
 */
export async function awardWeeklyXpAndPostMilestone(params: {
  supabase: SupabaseClient;
  userId: string;
  dateStr: string;
  displayName?: string | null;
  activityType: CommunityActivityType;
  title: string;
  subtitle?: string;
  xpEarned: number;
  streak?: number;
}): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return false;
  if (!params.userId) return false;

  const storageKey = `kaizen-v4-milestone:${params.userId}:${params.dateStr}:${params.activityType}`;
  try {
    if (
      typeof window !== "undefined" &&
      window.localStorage.getItem(storageKey) === "1"
    ) {
      return false;
    }
  } catch {
    // ignore storage errors
  }

  try {
    // Server-side same-day dedupe check for this user + milestone type
    const istStartIso = `${params.dateStr}T00:00:00+05:30`;
    const { data: existingToday, error: existErr } = await params.supabase
      .from("community_activities")
      .select("id")
      .eq("user_id", params.userId)
      .eq("activity_type", params.activityType)
      .gte("created_at", istStartIso)
      .limit(1);

    if (existErr) {
      console.warn(
        "[KAIZEN Club] community_activities check failed:",
        existErr.message
      );
      return false;
    }
    if (existingToday && existingToday.length > 0) {
      try {
        window.localStorage.setItem(storageKey, "1");
      } catch {
        // ignore
      }
      return false;
    }

    const { data: profData, error: profErr } = await params.supabase
      .from("profiles")
      .select("full_name, weekly_xp, share_activity, streak, league")
      .eq("user_id", params.userId)
      .maybeSingle();

    if (profErr || !profData) {
      if (profErr) {
        console.warn("[KAIZEN Club] profiles lookup failed:", profErr.message);
      }
      return false;
    }

    const currentXp = Math.max(0, Number(profData.weekly_xp ?? 0));
    const earned = Math.max(0, Math.round(params.xpEarned));
    const nextXp = currentXp + earned;
    const shareActivity = profData.share_activity !== false;
    const cleanName =
      (profData.full_name as string | null)?.trim() ||
      params.displayName?.trim() ||
      "KAIZEN Athlete";

    const updatePayload: Record<string, unknown> = { weekly_xp: nextXp };
    if (typeof params.streak === "number") {
      updatePayload.streak = Math.max(0, Math.round(params.streak));
    }

    const { error: updateErr } = await params.supabase
      .from("profiles")
      .update(updatePayload)
      .eq("user_id", params.userId);

    if (updateErr) {
      console.error(
        "[KAIZEN Club] Failed to update profiles.weekly_xp:",
        updateErr.message
      );
      return false;
    }

    if (shareActivity) {
      const { error: insertErr } = await params.supabase
        .from("community_activities")
        .insert({
          user_id: params.userId,
          display_name: cleanName,
          activity_type: params.activityType,
          title: params.title,
          subtitle: params.subtitle || `+${earned} XP earned`,
          xp_earned: earned,
        });

      if (insertErr) {
        console.error(
          "[KAIZEN Club] Failed to insert community_activities:",
          insertErr.message
        );
      }
    }

    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      // ignore
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("kaizen-club-updated", {
          detail: {
            weeklyXp: nextXp,
            league: (profData.league as string | null) ?? "Bronze",
            activityType: params.activityType,
          },
        })
      );
    }
    return true;
  } catch (err) {
    console.error("[KAIZEN Club] Unexpected milestone error:", err);
    return false;
  }
}

export const recordCommunityMilestone = awardWeeklyXpAndPostMilestone;
