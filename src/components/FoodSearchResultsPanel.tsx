"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Heart, Search, Utensils } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  findMatchedAlias,
  searchFoodsOffline,
  type CuisineFilter,
  type DietFilter,
  type FoodItem,
} from "@/lib/db";
import {
  mergeRemoteFoodSearch,
  syncFoodsToIndexedDb,
  syncUserCustomFoods,
  toggleFavoriteFoodOfflineFirst,
} from "@/lib/sync";
import {
  formatFoodDisplayName,
  formatServingSubtitle,
} from "@/lib/servingUnits";
import { getProteinBioavailability } from "@/lib/proteinQuality";
import { ProteinInfoTip } from "@/components/ProteinInfoTip";

const DIET_CHIPS: Array<{ id: DietFilter; label: string }> = [
  { id: "all", label: "All Diets" },
  { id: "veg", label: "Veg" },
  { id: "egg", label: "Egg" },
  { id: "non_veg", label: "Non-Veg" },
];

const CUISINE_CHIPS: Array<{ id: CuisineFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "indian", label: "Indian" },
  { id: "regional", label: "Regional" },
  { id: "packaged", label: "Packaged" },
  { id: "western", label: "Western" },
  { id: "supplement", label: "Supplements" },
];

export function formatSourceBadge(item: FoodItem): string {
  if (item.source === "Community Verified") return "Community";
  if (item.is_custom) return "MY FOOD";
  const src = (item.source || "").toLowerCase();
  if (item.cuisine === "supplement" || src.includes("supplement")) {
    return "Supplement";
  }
  if (src.includes("ifct")) return "Home Food";
  if (item.cuisine === "regional" || src.includes("curated")) return "Regional";
  if (item.cuisine === "western" || src.includes("usda")) return "Global";
  if (item.cuisine === "packaged" || src.includes("openfoodfacts")) {
    return "Packaged";
  }
  return "Indian";
}

interface FoodSearchResultsPanelProps {
  supabase: SupabaseClient;
  userId?: string;
  active?: boolean;
  myFoodsOnly?: boolean;
  defaultDietFilter: DietFilter;
  onSelectFood: (food: FoodItem) => void;
  listMaxHeightClass?: string;
  searchRightActions?: React.ReactNode;
  belowSearchSlot?: React.ReactNode;
  aboveListSlot?: React.ReactNode;
  overrideBodySlot?: React.ReactNode;
  controlledCuisineFilter?: CuisineFilter;
  hideCuisineChips?: boolean;
  hideDietChips?: boolean;
  refreshTrigger?: number;
}

export function FoodSearchResultsPanel({
  supabase,
  userId,
  active = true,
  myFoodsOnly = false,
  defaultDietFilter,
  onSelectFood,
  listMaxHeightClass = "max-h-72",
  searchRightActions,
  belowSearchSlot,
  aboveListSlot,
  overrideBodySlot,
  controlledCuisineFilter,
  hideCuisineChips = false,
  hideDietChips = false,
  refreshTrigger = 0,
}: FoodSearchResultsPanelProps) {
  const [query, setQuery] = useState("");
  const [dietFilter, setDietFilter] = useState<DietFilter>(defaultDietFilter);
  const [internalCuisineFilter, setInternalCuisineFilter] =
    useState<CuisineFilter>("all");
  const cuisineFilter = controlledCuisineFilter ?? internalCuisineFilter;
  const setCuisineFilter = setInternalCuisineFilter;
  const [results, setResults] = useState<FoodItem[]>([]);
  const [visibleLimit, setVisibleLimit] = useState(6);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [searchingRemote, setSearchingRemote] = useState(false);

  const isSearching = query.trim().length > 0;
  const displayedResults = isSearching
    ? results.slice(0, 25)
    : results.slice(0, visibleLimit);
  const hasMoreInitial = !isSearching && results.length > visibleLimit;

  useEffect(() => {
    if (!active) return;
    let mounted = true;
    let remoteTimer: ReturnType<typeof setTimeout> | null = null;

    async function runHybridSearch() {
      setLoadingLocal(true);
      await syncFoodsToIndexedDb(supabase);
      if (userId) {
        await syncUserCustomFoods(supabase, userId);
      }
      const localHits = await searchFoodsOffline(
        query,
        dietFilter,
        30,
        cuisineFilter,
        { userId, myFoodsOnly }
      );
      if (!mounted) return;
      setResults(localHits);
      setLoadingLocal(false);

      if (!myFoodsOnly && query.trim().length >= 2) {
        setSearchingRemote(true);
        remoteTimer = setTimeout(async () => {
          try {
            const merged = await mergeRemoteFoodSearch(
              supabase,
              localHits,
              query,
              dietFilter,
              cuisineFilter,
              30
            );
            if (mounted) {
              setResults(merged);
            }
          } finally {
            if (mounted) setSearchingRemote(false);
          }
        }, 250);
      } else {
        setSearchingRemote(false);
      }
    }

    void runHybridSearch();

    return () => {
      mounted = false;
      if (remoteTimer) clearTimeout(remoteTimer);
    };
  }, [active, query, dietFilter, cuisineFilter, supabase, refreshTrigger, userId, myFoodsOnly]);

  async function handleToggleFavorite(e: React.MouseEvent, item: FoodItem) {
    e.stopPropagation();
    if (!userId) return;
    const nowFav = await toggleFavoriteFoodOfflineFirst(supabase, userId, item);
    setResults((prev) => {
      const updated = prev.map((r) =>
        r.name.toLowerCase() === item.name.toLowerCase()
          ? { ...r, is_favorite: nowFav, is_custom: nowFav }
          : r
      );
      return myFoodsOnly ? updated.filter((r) => r.is_favorite || r.is_custom) : updated;
    });
  }

  return (
    <div className="flex flex-col space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleLimit(6);
            }}
            placeholder="Search roti, dal, paneer, egg, oats..."
            className="w-full rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] py-3 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
        {searchRightActions}
      </div>

      {belowSearchSlot}

      {/* Cuisine / Catalog Filter Chips */}
      {!hideCuisineChips && (
        <div className="flex flex-wrap gap-1.5" aria-label="Cuisine filter">
          {CUISINE_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => {
                setCuisineFilter(chip.id);
                setVisibleLimit(6);
              }}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                cuisineFilter === chip.id
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {aboveListSlot}

      {overrideBodySlot ? (
        overrideBodySlot
      ) : (
        <>
          {/* Diet Filter Chips */}
          {!hideDietChips && (
            <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" aria-label="Diet filter">
          {DIET_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => {
                setDietFilter(chip.id);
                setVisibleLimit(6);
              }}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                dietFilter === chip.id
                  ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                  : "border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)]"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

            {searchingRemote && (
              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                Searching...
              </span>
            )}
          </div>
          )}

      {loadingLocal && results.length === 0 ? (
        <p className="py-8 text-center text-xs text-[var(--text-muted)]">
          Loading food catalog...
        </p>
      ) : results.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-6 text-center">
          <Utensils className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
          <p className="mt-2 text-sm font-medium">
            {myFoodsOnly ? "No saved foods yet" : "No matching dishes found"}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {myFoodsOnly
              ? "Tap the heart on any dish or create a Custom Entry to save it here."
              : "Try another spelling (e.g. roti, gobhi, dal) or add a Custom Entry."}
          </p>
        </div>
      ) : (
        <div className="relative">
          <ul
            className={`${listMaxHeightClass} no-scrollbar divide-y divide-[var(--border-card)] overflow-y-auto overscroll-y-contain rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] pb-4`}
          >
          {displayedResults.map((item) => {
            const servingFactor = (item.serving_grams || 150) / 100;
            const srvKcal = Math.round(item.kcal_100g * servingFactor);
            const rawSrvProtein = Number(
              (item.protein_100g * servingFactor).toFixed(1)
            );
            const bv = getProteinBioavailability(
              item.name,
              item.cuisine,
              rawSrvProtein,
              item.carbs_100g * servingFactor,
              item.fat_100g * servingFactor,
              srvKcal
            );
            const isVerifiedFood = Boolean(
              item.is_custom ||
                /curated|indb|ifct|usda|community|everyday|verified|supplement|packaged/i.test(
                  item.source || ""
                )
            );
            const aliasHint = findMatchedAlias(item, query);
            const isFav = Boolean(item.is_favorite || item.is_custom);

            return (
              <li
                key={`${item.id}-${item.name}`}
                className="flex items-center justify-between gap-2 px-3 py-2.5 transition-colors hover:bg-[var(--bg-elevated)]"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectFood(item)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectFood(item);
                    }
                  }}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-medium">
                      {formatFoodDisplayName(item.name)}
                    </p>
                    {isVerifiedFood && (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    )}
                  </div>
                  {aliasHint && (
                    <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--accent)]">
                      Matches: {aliasHint}
                    </p>
                  )}
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <span>
                      {formatServingSubtitle(item)} ·{" "}
                      {Math.round(bv.usableProteinG)}g Protein
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${
                        bv.bvScore >= 0.75
                          ? "border-[var(--accent)]/40 text-[var(--accent)]"
                          : bv.bvScore < 0.3
                            ? "border-[var(--coral)]/40 text-[var(--coral)]"
                            : "border-[var(--border-card)] text-[var(--text-muted)]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          bv.bvScore >= 0.75
                            ? "bg-[var(--accent)]"
                            : bv.bvScore < 0.3
                              ? "bg-[var(--coral)]"
                              : "bg-[var(--text-muted)]"
                        }`}
                      />
                      {bv.friendlyLabel}
                    </span>
                    <ProteinInfoTip
                      rawProteinG={rawSrvProtein}
                      usableProteinG={bv.usableProteinG}
                      friendlyLabel={bv.friendlyLabel}
                    />
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums text-[var(--accent)]">
                    {srvKcal} kcal
                  </span>
                  {userId && (
                    <button
                      type="button"
                      onClick={(e) => void handleToggleFavorite(e, item)}
                      aria-label={
                        isFav
                          ? `Remove ${item.name} from My Foods`
                          : `Save ${item.name} to My Foods`
                      }
                      className={`rounded-lg p-1.5 transition-colors ${
                        isFav
                          ? "text-[var(--coral)]"
                          : "text-[var(--text-muted)] hover:text-[var(--coral)]"
                      }`}
                    >
                      <Heart
                        className="h-3.5 w-3.5"
                        fill={isFav ? "currentColor" : "none"}
                      />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
          {hasMoreInitial && (
            <li className="p-2 text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 10)}
                className="w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] py-2 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
              >
                Load more foods
              </button>
            </li>
          )}
          </ul>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-6 rounded-b-2xl bg-gradient-to-t from-[var(--bg-page)]/90 to-transparent"
          />
        </div>
      )}
        </>
      )}
    </div>
  );
}
