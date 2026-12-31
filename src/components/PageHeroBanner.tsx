"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { useThemeMode } from "@/components/ThemeToggle";

interface PageHeroBannerProps {
  eyebrow: string;
  title: ReactNode;
  subtitle: string;
  darkImage: string;
  lightImage: string;
  objectPosition?: string;
  compact?: boolean;
  topLeftSlot?: ReactNode;
  topRightSlot?: ReactNode;
  topSecondRowSlot?: ReactNode;
  rightSlot?: ReactNode;
  children?: ReactNode;
}

export function PageHeroBanner({
  eyebrow,
  title,
  subtitle,
  darkImage,
  lightImage,
  objectPosition = "center",
  compact = false,
  topLeftSlot,
  topRightSlot,
  topSecondRowSlot,
  rightSlot,
  children,
}: PageHeroBannerProps) {
  const theme = useThemeMode();
  const isLight = theme === "light";
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imgSrc = isLight ? lightImage : darkImage;

  return (
    <header
      className={`relative rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)]/90 backdrop-blur-md ${
        compact
          ? "min-h-[96px] px-5 py-3"
          : "min-h-[150px] p-5 sm:p-6 md:min-h-[175px]"
      }`}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
        {failedSrc !== imgSrc && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgSrc}
            alt=""
            aria-hidden="true"
            onError={() => setFailedSrc(imgSrc)}
            style={{ objectPosition }}
            className={`absolute inset-y-0 right-0 h-full w-3/4 object-cover sm:w-3/5 ${
              isLight ? "opacity-45" : "opacity-55"
            }`}
          />
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background: isLight
              ? "linear-gradient(90deg, rgba(244,237,224,0.97) 36%, rgba(244,237,224,0.75) 68%, rgba(244,237,224,0.28) 100%)"
              : "linear-gradient(90deg, rgba(20,20,22,0.97) 36%, rgba(20,20,22,0.72) 68%, rgba(20,20,22,0.28) 100%)",
          }}
        />
      </div>

      {(topLeftSlot || topRightSlot) && (
        <div
          className={`relative z-20 ${
            topSecondRowSlot
              ? "mb-3 space-y-2"
              : "mb-4 flex flex-wrap items-center justify-between gap-2"
          }`}
        >
          {topSecondRowSlot ? (
            <>
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 shrink-0 items-center gap-1.5">
                  {topLeftSlot}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {topRightSlot}
                </div>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {topSecondRowSlot}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {topLeftSlot}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {topRightSlot}
              </div>
            </>
          )}
        </div>
      )}

      <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 w-full max-w-2xl">
          {eyebrow ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-1 text-xs text-[var(--text-muted)] sm:text-sm">
              {subtitle}
            </p>
          ) : null}
          {children}
        </div>

        {rightSlot && (
          <div className="relative z-10 flex flex-wrap items-center gap-2">
            {rightSlot}
          </div>
        )}
      </div>
    </header>
  );
}
