"use client";

interface KaizenLogoProps {
  size?: "sm" | "md" | "lg";
  subtitle?: string | null;
  showWordmark?: boolean;
}

export function KaizenLogo({
  size = "md",
  subtitle = "改善 · Continuous Improvement",
  showWordmark = true,
}: KaizenLogoProps) {
  const boxSize =
    size === "sm" ? "h-8 w-8" : size === "lg" ? "h-11 w-11" : "h-9 w-9";

  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`${boxSize} shrink-0 overflow-hidden rounded-xl border border-[#232327] bg-[#0B0B0C] shadow-sm`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/kaizen-mark.png"
          alt="KAIZEN logo"
          className="h-full w-full object-cover"
        />
      </div>

      {showWordmark && (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold uppercase tracking-[0.2em]">
              KAIZEN
            </span>
            <span className="text-xs font-semibold text-[var(--accent)]">
              改善
            </span>
          </div>
          {subtitle && (
            <span className="hidden text-[9px] font-medium uppercase tracking-[0.15em] text-[var(--text-muted)] sm:block">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
