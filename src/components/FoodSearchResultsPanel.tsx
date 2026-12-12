"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Search, Utensils } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  findMatchedAlias,
  searchFoodsOffline,
  type CuisineFilter,
  type DietFilter,
  type FoodItem,
} from "@/lib/db";
import { mergeRemoteFoodSearch, syncFoodsToIndexedDb } from "@/lib/sync";
import {
  formatFoodDisplayName,
  formatServingSubtitle,
} from "@/lib/servingUnits";
import { getUsableProtein } from "@/lib/proteinQuality";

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
  active?: boolean;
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
  active = true,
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
      const localHits = await searchFoodsOffline(
        query,
        dietFilter,
        30,
        cuisineFilter
      );
      if (!mounted) return;
      setResults(localHits);
      setLoadingLocal(false);

      if (query.trim().length >= 2) {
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
        }, 200);
      } else {
        setSearchingRemote(false);
      }
    }

    void runHybridSearch();

    return () => {
      mounted = false;
      if (remoteTimer) clearTimeout(remoteTimer);
    };
  }, [active, query, dietFilter, cuisineFilter, supabase, refreshTrigger]);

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
            placeholder="Search luchi, vada pav, dal, amul, whey, oats..."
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
                Searching 30k+ catalog...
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
          <p className="mt-2 text-sm font-medium">No matching dishes found</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Try switching cuisine filter to All, searching another regional name,
            or adding a Custom Entry.
          </p>
        </div>
      ) : (
        <ul
          className={`${listMaxHeightClass} no-scrollbar divide-y divide-[var(--border-card)] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]`}
        >
          {displayedResults.map((item) => {
            const servingFactor = (item.serving_grams || 150) / 100;
            const srvKcal = Math.round(item.kcal_100g * servingFactor);
            const rawSrvProtein = item.protein_100g * servingFactor;
            const usableSrvProtein = getUsableProtein(
              item.name,
              rawSrvProtein,
              item.cuisine
            );
            const badge = formatSourceBadge(item);
            const aliasHint = findMatchedAlias(item, query);

            return (
              <li key={`${item.id}-${item.name}`}>
                <button
                  type="button"
                  onClick={() => onSelectFood(item)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-medium">
                        {formatFoodDisplayName(item.name)}
                      </p>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      <span className="rounded-md border border-[var(--border-card)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {badge}
                      </span>
                      {item.region && item.region !== "Pan-India" && (
                        <span className="rounded-md bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--accent)]">
                          {item.region}
                        </span>
                      )}
                    </div>
                    {aliasHint && (
                      <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--accent)]">
                        Matches: {aliasHint}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {formatServingSubtitle(item)} · {usableSrvProtein}g usable
                      protein
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-[var(--accent)]">
                    {srvKcal} kcal
                  </span>
                </button>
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
      )}
        </>
      )}
    </div>
  );
}
