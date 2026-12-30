"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronRight,
  Clock,
  Copy,
  Dumbbell,
  Flame,
  Footprints,
  Lightbulb,
  Plus,
  RefreshCw,
  Shield,
  Shuffle,
  ThumbsUp,
  Trophy,
  Users,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DietType } from "@/lib/nutrition";
import { saveMealOfflineFirst } from "@/lib/sync";
import { safeUUID } from "@/lib/uuid";
import { LeagueBadge, normalizeLeagueTier } from "@/components/LeagueBadge";
import {
  filterCombosByDiet,
  formatRelativeTime,
  getInitials,
  getSundayResetCountdownIST,
  LEAGUE_TIERS,
  LIFESTYLE_PLANS,
  type CommunityActivityItem,
  type LeagueLeaderboardEntry,
  type LifestyleComboPreset,
  type LifestylePlanId,
} from "@/lib/communityClub";

interface ClubHubProps {
  supabase: SupabaseClient;
  userId: string;
  todayDate: string;
  userDietType?: DietType;
  initialLeague?: string;
  initialWeeklyXp?: number;
  initialLifestylePlan?: string;
  initialShareActivity?: boolean;
}

type ClubSubTab = "feed" | "leagues" | "plans";

export function ClubHub({
  supabase,
  userId,
  todayDate,
  userDietType = "veg",
  initialLeague = "Bronze",
  initialWeeklyXp = 0,
  initialLifestylePlan = "general",
  initialShareActivity = true,
}: ClubHubProps) {
  const [subTab, setSubTab] = useState<ClubSubTab>("feed");
  const [liveLeague, setLiveLeague] = useState<string>(initialLeague);
  const [liveWeeklyXp, setLiveWeeklyXp] = useState<number>(initialWeeklyXp);
  const [selectedPreviewTier, setSelectedPreviewTier] = useState<string>(() =>
    normalizeLeagueTier(initialLeague)
  );

  // Privacy & user metadata state
  const [shareActivity, setShareActivity] = useState<boolean>(
    initialShareActivity
  );
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  const [lifestylePlan, setLifestylePlan] = useState<LifestylePlanId>(
    initialLifestylePlan === "college" || initialLifestylePlan === "office"
      ? initialLifestylePlan
      : "general"
  );
  const [savingPlan, setSavingPlan] = useState(false);

  // Feed state
  const [feed, setFeed] = useState<CommunityActivityItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [kudosBusyId, setKudosBusyId] = useState<string | null>(null);

  // Leagues state
  const [leaderboard, setLeaderboard] = useState<LeagueLeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [nudgedTodayIds, setNudgedTodayIds] = useState<Set<string>>(
    () => new Set()
  );
  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Plans state
  const [tipIndex, setTipIndex] = useState(0);
  const [tipPaused, setTipPaused] = useState(false);
  const [comboOffset, setComboOffset] = useState(0);
  const [addingComboId, setAddingComboId] = useState<string | null>(null);
  const [addedComboIds, setAddedComboIds] = useState<Set<string>>(
    () => new Set()
  );
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const countdown = useMemo(() => getSundayResetCountdownIST(), []);

  const refreshLiveClubStats = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("league, weekly_xp, lifestyle_plan, share_activity")
        .eq("user_id", userId)
        .maybeSingle();
      if (!error && data) {
        if (typeof data.league === "string" && data.league.trim()) {
          setLiveLeague(data.league.trim());
        }
        if (data.weekly_xp !== null && data.weekly_xp !== undefined) {
          setLiveWeeklyXp(Math.max(0, Number(data.weekly_xp) || 0));
        }
        if (typeof data.share_activity === "boolean") {
          setShareActivity(data.share_activity);
        }
      }
    } catch {
      // Ignore profile club refresh errors
    }
  }, [supabase, userId]);

  const loadFeed = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const [{ data: activities, error: feedErr }, { data: myKudos }] =
        await Promise.all([
          supabase
            .from("community_activities")
            .select(
              "id, user_id, display_name, activity_type, title, subtitle, xp_earned, kudos_count, created_at"
            )
            .order("created_at", { ascending: false })
            .limit(30),
          supabase
            .from("activity_kudos")
            .select("activity_id")
            .eq("user_id", userId),
        ]);

      if (!feedErr && Array.isArray(activities)) {
        const likedSet = new Set(
          (myKudos ?? []).map((k: { activity_id: string }) => k.activity_id)
        );
        setFeed(
          activities.map((row) => ({
            ...(row as CommunityActivityItem),
            viewer_kudos: likedSet.has(row.id as string),
          }))
        );
      }
      await refreshLiveClubStats();
    } finally {
      setLoadingFeed(false);
    }
  }, [supabase, userId, refreshLiveClubStats]);

  const loadLeaderboard = useCallback(async () => {
    setLoadingBoard(true);
    try {
      const istStartIso = `${todayDate}T00:00:00+05:30`;
      const [boardRes, nudgeRes] = await Promise.all([
        supabase.rpc("get_league_leaderboard"),
        supabase
          .from("community_nudges")
          .select("to_user_id")
          .eq("from_user_id", userId)
          .gte("created_at", istStartIso),
      ]);

      if (!boardRes.error && Array.isArray(boardRes.data)) {
        setLeaderboard(boardRes.data as LeagueLeaderboardEntry[]);
      }
      if (!nudgeRes.error && Array.isArray(nudgeRes.data)) {
        setNudgedTodayIds(
          new Set(
            nudgeRes.data.map((r: { to_user_id: string }) => r.to_user_id)
          )
        );
      }
      await refreshLiveClubStats();
    } finally {
      setLoadingBoard(false);
    }
  }, [supabase, todayDate, userId, refreshLiveClubStats]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      if (active) void loadFeed();
    }, 0);
    function onClubUpdated() {
      void loadFeed();
      if (subTab === "leagues") {
        void loadLeaderboard();
      }
    }
    window.addEventListener("kaizen-club-updated", onClubUpdated);
    return () => {
      active = false;
      clearTimeout(t);
      window.removeEventListener("kaizen-club-updated", onClubUpdated);
    };
  }, [loadFeed, loadLeaderboard, subTab]);

  useEffect(() => {
    if (subTab !== "leagues") return;
    let active = true;
    const t = setTimeout(() => {
      if (active) void loadLeaderboard();
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [subTab, loadLeaderboard]);

  async function handleTogglePrivacy() {
    if (savingPrivacy) return;
    const nextVal = !shareActivity;
    setShareActivity(nextVal);
    setSavingPrivacy(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ share_activity: nextVal })
        .eq("user_id", userId);
      if (error) {
        setShareActivity(!nextVal);
        setStatusToast("Could not update sharing setting.");
      } else {
        setStatusToast(
          nextVal
            ? "Your milestones will be shared with KAIZEN Club."
            : "Private mode on — your milestones stay hidden from Club."
        );
      }
    } finally {
      setSavingPrivacy(false);
    }
  }

  async function handleToggleKudos(activityId: string) {
    if (kudosBusyId === activityId) return;
    setKudosBusyId(activityId);

    const target = feed.find((f) => f.id === activityId);
    const wasLiked = Boolean(target?.viewer_kudos);
    const prevCount = target?.kudos_count ?? 0;

    setFeed((prev) =>
      prev.map((item) =>
        item.id === activityId
          ? {
              ...item,
              viewer_kudos: !wasLiked,
              kudos_count: Math.max(0, prevCount + (wasLiked ? -1 : 1)),
            }
          : item
      )
    );

    try {
      const { data: updatedCount, error } = await supabase.rpc("toggle_kudos", {
        p_activity_id: activityId,
      });
      if (error) {
        setFeed((prev) =>
          prev.map((item) =>
            item.id === activityId
              ? { ...item, viewer_kudos: wasLiked, kudos_count: prevCount }
              : item
          )
        );
      } else if (typeof updatedCount === "number") {
        setFeed((prev) =>
          prev.map((item) =>
            item.id === activityId ? { ...item, kudos_count: updatedCount } : item
          )
        );
      }
    } finally {
      setKudosBusyId(null);
    }
  }

  async function handleNudge(toUserId: string, name: string) {
    if (nudgingId || nudgedTodayIds.has(toUserId) || toUserId === userId) {
      return;
    }
    setNudgingId(toUserId);
    try {
      const { error } = await supabase.from("community_nudges").insert({
        from_user_id: userId,
        to_user_id: toUserId,
      });
      if (!error) {
        setNudgedTodayIds((prev) => new Set(prev).add(toUserId));
        setStatusToast(`Sent a friendly 🔥 nudge to ${name}!`);
      } else {
        setStatusToast("Could not send nudge right now.");
      }
    } finally {
      setNudgingId(null);
    }
  }

  async function handleCopyInvite() {
    try {
      await navigator.clipboard.writeText("https://kaizen-health-six.vercel.app");
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setStatusToast("Invite link: https://kaizen-health-six.vercel.app");
    }
  }

  async function handleSelectLifestyle(planId: LifestylePlanId) {
    setLifestylePlan(planId);
    setTipIndex(0);
    setComboOffset(0);
    setSavingPlan(true);
    try {
      await supabase
        .from("profiles")
        .update({ lifestyle_plan: planId })
        .eq("user_id", userId);
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleAddComboToToday(combo: LifestyleComboPreset) {
    if (addingComboId === combo.id) return;
    setAddingComboId(combo.id);
    try {
      await saveMealOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: todayDate,
        meal_slot: combo.mealSlot,
        food_name: combo.title,
        quantity_label: combo.portionLabel,
        kcal: combo.kcal,
        protein_g: combo.proteinG,
        carbs_g: combo.carbsG,
        fat_g: combo.fatG,
        trust_badge: "verified_db",
        created_at: new Date().toISOString(),
      });
      setAddedComboIds((prev) => new Set(prev).add(combo.id));
      setStatusToast(
        `Added "${combo.title}" (${combo.kcal} kcal · ${combo.proteinG}g Protein) to ${combo.mealSlot}!`
      );
    } finally {
      setAddingComboId(null);
    }
  }

  const activePlanConfig =
    LIFESTYLE_PLANS.find((p) => p.id === lifestylePlan) ?? LIFESTYLE_PLANS[2];

  const tipsCount = activePlanConfig.tips.length;
  useEffect(() => {
    if (subTab !== "plans" || tipPaused || tipsCount <= 1) return;
    const timer = setInterval(() => {
      setTipIndex((i) => (i + 1) % tipsCount);
    }, 7000);
    return () => clearInterval(timer);
  }, [subTab, tipPaused, tipsCount, lifestylePlan]);

  const safeTipIdx = tipsCount > 0 ? tipIndex % tipsCount : 0;
  const activeTip = activePlanConfig.tips[safeTipIdx] ?? activePlanConfig.summary;

  const dietSafeCombos = useMemo(
    () => filterCombosByDiet(activePlanConfig.combos, userDietType),
    [activePlanConfig.combos, userDietType]
  );

  const displayedCombos = useMemo(() => {
    if (dietSafeCombos.length <= 3) return dietSafeCombos;
    const out: LifestyleComboPreset[] = [];
    for (let i = 0; i < 3; i++) {
      out.push(dietSafeCombos[(comboOffset + i) % dietSafeCombos.length]);
    }
    return out;
  }, [dietSafeCombos, comboOffset]);

  const totalBoard = leaderboard.length;
  const promoCutoffIndex = Math.max(0, Math.ceil(totalBoard * 0.3) - 1);
  const demoStartIndex =
    totalBoard >= 5 ? Math.floor(totalBoard * 0.8) : totalBoard;

  return (
    <div className="mt-5 space-y-5">
      {/* Sub-navigation + Weekly League Pill */}
      <div className="dm-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div
          role="tablist"
          aria-label="Club sections"
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1"
        >
          {(
            [
              { id: "feed", label: "Feed", icon: Users },
              { id: "leagues", label: "Leagues", icon: Trophy },
              { id: "plans", label: "Plans", icon: Dumbbell },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subTab === id}
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                subTab === id
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            title={`${normalizeLeagueTier(liveLeague)} League`}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/45 bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold"
          >
            <LeagueBadge tier={liveLeague} size={20} />
            <span className="text-[var(--accent)] tabular-nums">
              {liveWeeklyXp} XP
            </span>
          </span>
        </div>
      </div>

      {statusToast && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--accent)]/50 bg-[var(--bg-card)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)]"
        >
          {statusToast}
        </div>
      )}

      {/* SUB-TAB 1: STRAVA-STYLE ACTIVITY FEED */}
      {subTab === "feed" && (
        <div className="space-y-4">
          <div className="dm-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <p className="text-xs font-semibold">
                  Share my milestones to Club
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Only workouts, step milestones, protein goals &amp; streaks — never weight or private logs.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={shareActivity}
                disabled={savingPrivacy}
                onClick={() => void handleTogglePrivacy()}
                className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
                  shareActivity
                    ? "border-[var(--accent)] bg-[var(--accent)]"
                    : "border-[var(--border-card)] bg-[var(--bg-page)]"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    shareActivity
                      ? "translate-x-6 bg-[var(--accent-fg)]"
                      : "translate-x-1 bg-[var(--text-muted)]"
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => void loadFeed()}
                aria-label="Refresh feed"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--accent)]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingFeed ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {loadingFeed ? (
            <div className="dm-card p-8 text-center text-xs text-[var(--text-muted)]">
              Loading Club milestones...
            </div>
          ) : feed.length === 0 ? (
            <div className="dm-card p-8 text-center">
              <Users className="mx-auto h-7 w-7 text-[var(--accent)]" />
              <p className="mt-2 text-sm font-semibold">No milestones yet today</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Complete a workout, hit 6,000 steps, or log a meal to be the first on today&apos;s board!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {feed.map((item) => {
                const Icon =
                  item.activity_type === "workout"
                    ? Dumbbell
                    : item.activity_type === "steps"
                      ? Footprints
                      : Flame;
                return (
                  <article
                    key={item.id}
                    className="dm-card flex items-start justify-between gap-3 p-4 transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/40 bg-[var(--bg-page)] text-xs font-bold text-[var(--accent)]">
                        {getInitials(item.display_name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold">
                            {item.display_name}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {formatRelativeTime(item.created_at)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          <Icon className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                          <h3 className="text-sm font-bold leading-snug">
                            {item.title}
                          </h3>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                          {item.subtitle || `+${item.xp_earned} XP`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={kudosBusyId === item.id}
                      onClick={() => void handleToggleKudos(item.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        item.viewer_kudos
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      }`}
                    >
                      <span aria-hidden="true">👏</span>
                      <span>{item.kudos_count}</span>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: DUOLINGO-STYLE WEEKLY LEAGUES */}
      {subTab === "leagues" && (
        <div className="space-y-4">
          <div className="dm-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <LeagueBadge tier={selectedPreviewTier} size={34} />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Weekly League Standings
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold">
                    {selectedPreviewTier} League
                  </h2>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Reset: {countdown}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void loadLeaderboard()}
                  aria-label="Refresh leaderboard"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--accent)]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingBoard ? "animate-spin" : ""}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied Link ✓</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Invite Link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Tier Emblem Selector Strip (Custom Chess-Crest Symbols Only) */}
            <div className="grid grid-cols-5 gap-2">
              {LEAGUE_TIERS.map((tier) => {
                const isCurrent =
                  tier.toLowerCase() === liveLeague.toLowerCase();
                const isSelected =
                  tier.toLowerCase() === selectedPreviewTier.toLowerCase();
                return (
                  <button
                    key={tier}
                    type="button"
                    title={`${tier} League${isCurrent ? " (Your Tier)" : ""}`}
                    aria-label={`${tier} League`}
                    onClick={() => setSelectedPreviewTier(tier)}
                    className={`relative flex items-center justify-center rounded-2xl border py-2.5 transition-all ${
                      isSelected
                        ? "border-[var(--accent)] bg-[var(--bg-elevated)] shadow-sm"
                        : isCurrent
                          ? "border-[var(--accent)]/50 bg-[var(--bg-page)]"
                          : "border-[var(--border-card)] bg-[var(--bg-page)]/75 opacity-80 hover:opacity-100"
                    }`}
                  >
                    <LeagueBadge tier={tier} size={28} />
                    {isCurrent && (
                      <span
                        title="Your current league"
                        className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-3 text-[11px]">
              {liveLeague.toLowerCase() !== "diamond" && (
                <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
                  <span>↑</span>
                  <span>Top 30% Promote</span>
                </span>
              )}
              {liveLeague.toLowerCase() !== "bronze" && (
                <span className="inline-flex items-center gap-1.5 text-[var(--coral)]">
                  <span>↓</span>
                  <span>Bottom 20% Demote</span>
                </span>
              )}
            </div>
          </div>

          {loadingBoard ? (
            <div className="dm-card p-8 text-center text-xs text-[var(--text-muted)]">
              Loading leaderboard...
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="dm-card p-8 text-center text-xs text-[var(--text-muted)]">
              Turn on milestone sharing or invite friends to compete in this week&apos;s league!
            </div>
          ) : (
            <div className="dm-card divide-y divide-[var(--border-card)] overflow-hidden">
              {leaderboard.map((athlete, idx) => {
                const isSelf = athlete.user_id === userId;
                const tierLower = (athlete.league || "Bronze").toLowerCase();
                const inPromo =
                  idx <= promoCutoffIndex &&
                  athlete.weekly_xp > 0 &&
                  tierLower !== "diamond";
                const inDemo =
                  !inPromo &&
                  idx >= demoStartIndex &&
                  tierLower !== "bronze";
                const nudged = nudgedTodayIds.has(athlete.user_id);

                return (
                  <div
                    key={athlete.user_id}
                    className={`flex items-center justify-between gap-3 px-4 py-3 ${
                      inPromo
                        ? "bg-[var(--accent)]/5"
                        : inDemo
                          ? "bg-[var(--coral)]/5"
                          : ""
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`w-6 text-center text-xs font-extrabold tabular-nums ${
                          inPromo
                            ? "text-[var(--accent)]"
                            : inDemo
                              ? "text-[var(--coral)]"
                              : "text-[var(--text-muted)]"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-xs font-bold">
                          {getInitials(athlete.display_name)}
                        </div>
                        <LeagueBadge tier={athlete.league} size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold">
                            {athlete.display_name}
                            {isSelf ? " (You)" : ""}
                          </span>
                          {inPromo && (
                            <span className="rounded-full border border-[var(--accent)]/40 px-1.5 py-0.5 text-[9px] font-bold text-[var(--accent)]">
                              ↑ Promotion
                            </span>
                          )}
                          {inDemo && (
                            <span className="rounded-full border border-[var(--coral)]/40 px-1.5 py-0.5 text-[9px] font-bold text-[var(--coral)]">
                              ↓ Demotion
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          🔥 {athlete.streak}d streak
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-sm font-bold tabular-nums text-[var(--accent)]">
                        {athlete.weekly_xp} XP
                      </span>
                      {!isSelf && (
                        <button
                          type="button"
                          disabled={nudged || nudgingId === athlete.user_id}
                          onClick={() =>
                            void handleNudge(
                              athlete.user_id,
                              athlete.display_name
                            )
                          }
                          className="rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                        >
                          {nudged ? "Nudged ✓" : "Nudge 🔥"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: COLLEGE STUDENTS & WORKING PROFESSIONALS PLANS */}
      {subTab === "plans" && (
        <div className="space-y-4">
          <div className="dm-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Tailored Daily Playbooks
                </p>
                <h2 className="mt-0.5 text-base font-bold">
                  Choose Your Lifestyle Track
                </h2>
              </div>
              {savingPlan && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Saving...
                </span>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {LIFESTYLE_PLANS.map((track) => {
                const active = track.id === lifestylePlan;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => void handleSelectLifestyle(track.id)}
                    className={`rounded-2xl border p-3.5 text-left transition-colors ${
                      active
                        ? "border-[var(--accent)] bg-[var(--bg-elevated)]"
                        : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--accent)]/50"
                    }`}
                  >
                    <p className="text-sm font-bold">{track.title}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-[var(--accent)]">
                      {track.badge}
                    </p>
                  </button>
                );
              })}
            </div>

            <div
              onMouseEnter={() => setTipPaused(true)}
              onMouseLeave={() => setTipPaused(false)}
              onFocus={() => setTipPaused(true)}
              onBlur={() => setTipPaused(false)}
              className="mt-3.5 flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/85 px-3.5 py-2.5"
            >
              <div
                key={`${lifestylePlan}-${safeTipIdx}`}
                className="flex min-w-0 items-start gap-2 transition-opacity duration-300"
              >
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                <div className="min-w-0">
                  <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                    {activeTip}
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                    Tip {safeTipIdx + 1} of {tipsCount} ·{" "}
                    {tipPaused ? "Paused" : "Auto-updates every 7s"}
                  </p>
                </div>
              </div>
              {tipsCount > 1 && (
                <button
                  type="button"
                  onClick={() => setTipIndex((i) => (i + 1) % tipsCount)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* 3 Ready-Made Diet-Matched 1-Tap Meal Combos */}
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-xs font-semibold text-[var(--text-muted)]">
              Curated{" "}
              {userDietType === "veg"
                ? "Vegetarian"
                : userDietType === "egg"
                  ? "Eggetarian"
                  : "High-Protein"}{" "}
              Combos ({dietSafeCombos.length} options)
            </p>
            {dietSafeCombos.length > 3 && (
              <button
                type="button"
                onClick={() =>
                  setComboOffset((o) => (o + 3) % dietSafeCombos.length)
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>Shuffle Combos</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {displayedCombos.map((combo) => {
              const added = addedComboIds.has(combo.id);
              const busy = addingComboId === combo.id;
              return (
                <div
                  key={combo.id}
                  className="dm-card flex flex-col justify-between gap-3 p-4"
                >
                  <div>
                    <span className="inline-block rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      {combo.mealSlot}
                    </span>
                    <h3 className="mt-2 text-sm font-bold">{combo.title}</h3>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {combo.subtitle}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold">
                      <span className="text-[var(--accent)]">
                        {combo.kcal} kcal
                      </span>{" "}
                      · {combo.proteinG}g Protein · {combo.carbsG}g Carbs ·{" "}
                      {combo.fatG}g Fat
                    </p>
                    <button
                      type="button"
                      disabled={busy || added}
                      onClick={() => void handleAddComboToToday(combo)}
                      className="dm-btn-primary flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs disabled:opacity-65"
                    >
                      {added ? (
                        <>
                          <ThumbsUp className="h-3.5 w-3.5" />
                          <span>Added to Today ✓</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          <span>
                            {busy ? "Adding..." : "Add to Today"}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Track Workout Routine */}
          <div className="dm-card flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                {activePlanConfig.workoutDuration}
              </p>
              <h3 className="mt-0.5 text-base font-bold">
                {activePlanConfig.workoutTitle}
              </h3>
              <ul className="mt-2 space-y-1 text-xs text-[var(--text-muted)]">
                {activePlanConfig.workoutExercises.map((ex) => (
                  <li key={ex}>• {ex}</li>
                ))}
              </ul>
            </div>

            <Link
              href="/workouts"
              className="dm-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs"
            >
              <Dumbbell className="h-3.5 w-3.5" />
              <span>Start Workout</span>
            </Link>
          </div>
        </div>
      )}

    </div>
  );
}
