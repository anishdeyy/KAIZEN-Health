"use client";

import { BottomNav } from "@/components/BottomNav";

/**
 * Instagram / YouTube-style Skeleton Shimmer UI matching the exact Home layout
 * (2-row header pills, 7-day calendar strip, Calories card, 3-column Macros card,
 * Today's Meals rows) with strict KAIZEN Dark (#0B0B0C/#141416) & Light (#F4EDE0/#FAF6EE) tokens.
 */
export function HomeSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Today dashboard"
      className="min-h-screen bg-[var(--bg-page)] pb-32 text-[var(--text-primary)]"
    >
      <div className="mx-auto max-w-6xl space-y-4 px-3 pt-4 sm:px-6 sm:pt-6">
        {/* Header Hero Skeleton (2 compact rows + greeting) */}
        <div className="dm-card space-y-3 p-4 sm:p-6">
          {/* Row 1 */}
          <div className="flex items-center justify-between gap-2">
            <div className="kaizen-shimmer h-8 w-24 rounded-full" />
            <div className="flex items-center gap-1.5">
              <div className="kaizen-shimmer h-8 w-20 rounded-full" />
              <div className="kaizen-shimmer h-8 w-8 rounded-full" />
              <div className="kaizen-shimmer h-8 w-16 rounded-full" />
            </div>
          </div>
          {/* Row 2 status strip */}
          <div className="flex items-center gap-1.5">
            <div className="kaizen-shimmer h-7 w-7 rounded-full" />
            <div className="kaizen-shimmer h-7 w-12 rounded-full" />
            <div className="kaizen-shimmer h-7 w-14 rounded-full" />
            <div className="kaizen-shimmer h-7 w-24 rounded-full" />
          </div>
          {/* Greeting lines */}
          <div className="space-y-2 pt-1">
            <div className="kaizen-shimmer h-7 w-56 rounded-xl" />
            <div className="kaizen-shimmer h-3.5 w-72 max-w-full rounded-lg" />
          </div>
        </div>

        {/* 7-Day Calendar Circles */}
        <div className="dm-card flex items-center justify-between gap-2 px-4 py-3">
          <div className="kaizen-shimmer hidden h-3 w-16 rounded sm:block" />
          <div className="grid flex-1 grid-cols-7 gap-1 sm:max-w-md">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex flex-col items-center gap-1.5">
                <div className="kaizen-shimmer h-2.5 w-3 rounded" />
                <div className="kaizen-shimmer h-7 w-7 rounded-full" />
              </div>
            ))}
          </div>
          <div className="kaizen-shimmer hidden h-3 w-14 rounded sm:block" />
        </div>

        {/* Calories Card + 3-Column Macros Card */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="dm-card space-y-3 p-5">
            <div className="flex items-center justify-between">
              <div className="kaizen-shimmer h-4 w-20 rounded" />
              <div className="kaizen-shimmer h-4 w-24 rounded" />
            </div>
            <div className="kaizen-shimmer h-7 w-40 rounded-lg" />
            <div className="kaizen-shimmer h-2.5 w-full rounded-full" />
            <div className="kaizen-shimmer h-3 w-28 rounded" />
          </div>

          <div className="dm-card space-y-4 p-5">
            <div className="flex items-center justify-between">
              <div className="kaizen-shimmer h-4 w-16 rounded" />
              <div className="kaizen-shimmer h-3 w-20 rounded" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <div className="kaizen-shimmer h-3 w-12 rounded" />
                  <div className="kaizen-shimmer h-4 w-16 rounded" />
                  <div className="kaizen-shimmer h-2 w-full rounded-full" />
                  <div className="kaizen-shimmer h-2.5 w-12 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Today's Meals Card Rows */}
        <div className="dm-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <div className="kaizen-shimmer h-4 w-28 rounded" />
            <div className="kaizen-shimmer h-3.5 w-20 rounded" />
          </div>
          <div className="divide-y divide-[var(--border-card)] rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)]/60">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-2.5 px-4 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="kaizen-shimmer h-8 w-8 rounded-xl" />
                    <div className="space-y-1.5">
                      <div className="kaizen-shimmer h-4 w-28 rounded" />
                      <div className="kaizen-shimmer h-3 w-36 rounded" />
                    </div>
                  </div>
                  <div className="kaizen-shimmer h-7 w-16 rounded-full" />
                </div>
                <div className="flex items-center justify-between border-t border-[var(--border-card)]/60 pt-2">
                  <div className="kaizen-shimmer h-3.5 w-44 rounded" />
                  <div className="kaizen-shimmer h-3.5 w-14 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
