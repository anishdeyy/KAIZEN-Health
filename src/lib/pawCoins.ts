import type { SupabaseClient } from "@supabase/supabase-js";

export type DailyQuestKey = "meal" | "water" | "move" | "protein";

interface PawLedger {
  balance: number;
  awardedByDate: Record<string, string[]>;
}

const LEDGER_PREFIX = "kaizen-paw-ledger-v1:";

export function readPawLedger(
  userId: string,
  dbBalance = 0
): PawLedger {
  const safeDb = Math.max(0, Math.round(Number(dbBalance) || 0));
  if (typeof window === "undefined" || !userId) {
    return { balance: safeDb, awardedByDate: {} };
  }
  try {
    const raw = localStorage.getItem(`${LEDGER_PREFIX}${userId}`);
    if (!raw) {
      return { balance: safeDb, awardedByDate: {} };
    }
    const parsed = JSON.parse(raw) as Partial<PawLedger>;
    const localBal = Math.max(0, Math.round(Number(parsed.balance) || 0));
    const awarded =
      parsed.awardedByDate && typeof parsed.awardedByDate === "object"
        ? parsed.awardedByDate
        : {};
    return {
      balance: Math.max(safeDb, localBal),
      awardedByDate: awarded,
    };
  } catch {
    return { balance: safeDb, awardedByDate: {} };
  }
}

export function writePawLedger(userId: string, ledger: PawLedger): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    // Keep only the most recent 45 dates in localStorage
    const dates = Object.keys(ledger.awardedByDate).sort();
    const pruned: Record<string, string[]> = {};
    for (const d of dates.slice(-45)) {
      pruned[d] = ledger.awardedByDate[d];
    }
    localStorage.setItem(
      `${LEDGER_PREFIX}${userId}`,
      JSON.stringify({
        balance: ledger.balance,
        awardedByDate: pruned,
      })
    );
  } catch {
    // ignore storage errors
  }
}

/**
 * Evaluates today's 4 daily quests and idempotently awards +10 Paw Coins per
 * newly completed quest + +20 bonus Paw Coins when all 4/4 are completed on `dateStr`.
 * Never double-awards for the same date.
 */
export function evaluateAndAwardDailyQuests(params: {
  userId: string;
  dateStr: string;
  dbBalance: number;
  completed: Record<DailyQuestKey, boolean>;
}): {
  balance: number;
  deltaAwarded: number;
  awardedToday: Set<string>;
} {
  const { userId, dateStr, dbBalance, completed } = params;
  const ledger = readPawLedger(userId, dbBalance);
  const existingForDate = new Set<string>(ledger.awardedByDate[dateStr] ?? []);

  let delta = 0;
  const keys: DailyQuestKey[] = ["meal", "water", "move", "protein"];
  for (const k of keys) {
    if (completed[k] && !existingForDate.has(k)) {
      existingForDate.add(k);
      delta += 10;
    }
  }

  const all4Done = keys.every((k) => completed[k]);
  if (all4Done && !existingForDate.has("all4_bonus")) {
    existingForDate.add("all4_bonus");
    delta += 20;
  }

  const nextBalance = ledger.balance + delta;
  if (delta > 0) {
    ledger.balance = nextBalance;
    ledger.awardedByDate[dateStr] = Array.from(existingForDate);
    writePawLedger(userId, ledger);
  }

  return {
    balance: nextBalance,
    deltaAwarded: delta,
    awardedToday: existingForDate,
  };
}

export async function persistPawCoinsToProfile(
  supabase: SupabaseClient,
  userId: string,
  balance: number
): Promise<void> {
  if (!userId) return;
  try {
    await supabase
      .from("profiles")
      .update({
        paw_coins: Math.max(0, Math.round(balance)),
      })
      .eq("user_id", userId);
  } catch {
    // Graceful no-op if paw_coins column is not yet added or offline
  }
}
