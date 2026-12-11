"use client";

import { useThemeMode } from "@/components/ThemeToggle";

interface AmbientBackdropProps {
  darkImage?: string;
  lightImage?: string;
}

/**
 * Full-viewport theme-matched photo background with frosted scrim + subtle dot grid.
 * Dark Mode: #0B0B0C/75 scrim over photo
 * Light Mode: #F4EDE0/78 scrim over photo
 */
export function AmbientBackdrop({
  darkImage = "/images/hero-thali.jpg",
  lightImage = "/images/hero-thali-light.png",
}: AmbientBackdropProps = {}) {
  const theme = useThemeMode();
  const isLight = theme === "light";
  const bgImg = isLight ? lightImage : darkImage;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Full-viewport blurred background photo */}
      {bgImg && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bgImg}
          alt=""
          className="h-full w-full scale-105 object-cover object-center blur-[4px]"
        />
      )}

      {/* Balanced theme scrim so photography shows without hurting readability */}
      <div
        className={`absolute inset-0 ${
          isLight ? "bg-[#F4EDE0]/78" : "bg-[#0B0B0C]/75"
        }`}
      />

      {/* Subtle architectural dot pattern */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: isLight
            ? "radial-gradient(rgba(20, 33, 61, 0.06) 1px, transparent 1px)"
            : "radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />

      {/* Primary ambient radial glow (top-right) */}
      <div
        className="animate-ambient-drift absolute -right-32 -top-32 h-[420px] w-[420px] rounded-full blur-3xl"
        style={{
          background: isLight
            ? "radial-gradient(circle, rgba(245, 158, 11, 0.14) 0%, transparent 70%)"
            : "radial-gradient(circle, rgba(198, 244, 50, 0.08) 0%, transparent 70%)",
        }}
      />
    </div>
  );
}
