"use client";

/**
 * Minimal KAIZEN K pulse loader on #0B0B0C matching the native Android splash screen
 * so cold launches never show plain gray text or white flashes.
 */
export function KaizenPulseLoader() {
  return (
    <div
      role="status"
      aria-label="Loading KAIZEN"
      className="flex min-h-screen items-center justify-center bg-[#0B0B0C]"
    >
      <div className="relative flex h-20 w-20 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-ping rounded-full bg-[#C6F432]/20"
        />
        <div className="relative flex h-16 w-16 animate-pulse items-center justify-center overflow-hidden rounded-2xl border border-[#C6F432]/40 bg-[#0B0B0C] shadow-lg shadow-[#C6F432]/10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/kaizen-mark.png"
            alt="KAIZEN"
            className="h-full w-full object-cover"
          />
        </div>
      </div>
    </div>
  );
}
