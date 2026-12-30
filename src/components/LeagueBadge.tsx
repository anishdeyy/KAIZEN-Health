"use client";

import { useId } from "react";
import type { LeagueTier } from "@/lib/communityClub";

export function normalizeLeagueTier(tier?: string | null): LeagueTier {
  const s = (tier || "Bronze").trim().toLowerCase();
  if (s === "silver") return "Silver";
  if (s === "gold") return "Gold";
  if (s === "platinum") return "Platinum";
  if (s === "diamond") return "Diamond";
  return "Bronze";
}

interface LeagueBadgeProps {
  tier?: string | null;
  size?: number;
  className?: string;
  title?: string;
}

export function LeagueBadge({
  tier,
  size = 20,
  className = "",
  title,
}: LeagueBadgeProps) {
  const uid = useId().replace(/:/g, "");
  const normalized = normalizeLeagueTier(tier);
  const label = title || `${normalized} League`;

  if (normalized === "Bronze") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        role="img"
        aria-label={label}
        className={`shrink-0 ${className}`}
      >
        <title>{label}</title>
        <defs>
          <linearGradient id={`br-${uid}`} x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E6A365" />
            <stop offset="50%" stopColor="#CD7F32" />
            <stop offset="100%" stopColor="#8B5A2B" />
          </linearGradient>
        </defs>
        {/* Crest shield */}
        <path
          d="M16 2.5L27 6.5V15.5C27 22.3 22.2 27.3 16 29.5C9.8 27.3 5 22.3 5 15.5V6.5L16 2.5Z"
          fill="#261910"
          stroke={`url(#br-${uid})`}
          strokeWidth="1.8"
        />
        {/* Metallic Bronze Chess Rook */}
        <path
          d="M10.5 9H12.5V11H14.5V9H17.5V11H19.5V9H21.5V13.2L19.8 14.8V21.5L21.5 23.2V24.5H10.5V23.2L12.2 21.5V14.8L10.5 13.2V9Z"
          fill={`url(#br-${uid})`}
        />
        <rect x="13.5" y="15.5" width="5" height="1.2" rx="0.6" fill="#3B2313" opacity="0.55" />
      </svg>
    );
  }

  if (normalized === "Silver") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        role="img"
        aria-label={label}
        className={`shrink-0 ${className}`}
      >
        <title>{label}</title>
        <defs>
          <linearGradient id={`sv-${uid}`} x1="5" y1="3" x2="27" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="50%" stopColor="#C0C7D1" />
            <stop offset="100%" stopColor="#7C8594" />
          </linearGradient>
        </defs>
        {/* Crest wings */}
        <path
          d="M3.5 11L9 13.2L8.2 18.5L4.5 15.8L3.5 11ZM28.5 11L23 13.2L23.8 18.5L27.5 15.8L28.5 11Z"
          fill={`url(#sv-${uid})`}
          opacity="0.72"
        />
        {/* Crest shield */}
        <path
          d="M16 3L25.5 6.8V15.4C25.5 21.8 21.4 26.8 16 29C10.6 26.8 6.5 21.8 6.5 15.4V6.8L16 3Z"
          fill="#1A1E26"
          stroke={`url(#sv-${uid})`}
          strokeWidth="1.7"
        />
        {/* Metallic Silver Chess Knight */}
        <path
          d="M19.5 23.5H11.5V21.8L13.5 20.5C14 18.5 14.3 17.1 13.8 15.6C12.7 15.9 11.4 16.5 10.6 15.8C10.1 15.3 10.3 14.2 11 13.2L14 9.5L15.2 7.5L16.8 8.8C19.6 9.5 21 12.2 21 16.2C21 18.6 20.2 20.6 19.5 21.8V23.5Z"
          fill={`url(#sv-${uid})`}
        />
        <circle cx="14.5" cy="11.8" r="0.85" fill="#1A1E26" />
      </svg>
    );
  }

  if (normalized === "Gold") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        role="img"
        aria-label={label}
        className={`shrink-0 ${className}`}
      >
        <title>{label}</title>
        <defs>
          <linearGradient id={`gd-${uid}`} x1="5" y1="3" x2="27" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF099" />
            <stop offset="48%" stopColor="#FFD54F" />
            <stop offset="100%" stopColor="#D49B1A" />
          </linearGradient>
        </defs>
        {/* Golden crest wings */}
        <path
          d="M2.5 10.5L8.8 12.8L8.2 18.5L3.8 15.4L2.5 10.5ZM29.5 10.5L23.2 12.8L23.8 18.5L28.2 15.4L29.5 10.5Z"
          fill={`url(#gd-${uid})`}
          opacity="0.85"
        />
        {/* Shield */}
        <path
          d="M16 2.8L25.5 6.6V15.5C25.5 22 21.3 26.8 16 29.2C10.7 26.8 6.5 22 6.5 15.5V6.6L16 2.8Z"
          fill="#241C08"
          stroke={`url(#gd-${uid})`}
          strokeWidth="1.8"
        />
        {/* Gold Chess Bishop */}
        <circle cx="16" cy="8.2" r="1.5" fill={`url(#gd-${uid})`} />
        <path
          d="M16 9.8C18.5 11.4 19.6 13.7 19.1 16.5L18.2 19.8L20.8 22.4V24H11.2V22.4L13.8 19.8L12.9 16.5C12.4 13.7 13.5 11.4 16 9.8Z"
          fill={`url(#gd-${uid})`}
        />
        <path d="M14.2 12.8L17.4 16" stroke="#241C08" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    );
  }

  if (normalized === "Platinum") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        role="img"
        aria-label={label}
        className={`shrink-0 ${className}`}
      >
        <title>{label}</title>
        <defs>
          <linearGradient id={`pt-${uid}`} x1="5" y1="3" x2="27" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ECFFF7" />
            <stop offset="50%" stopColor="#C8F4E3" />
            <stop offset="100%" stopColor="#6EC6B8" />
          </linearGradient>
        </defs>
        {/* Crest shield */}
        <path
          d="M16 2.5L27 6.8V15.6C27 22.4 22.2 27.4 16 29.6C9.8 27.4 5 22.4 5 15.6V6.8L16 2.5Z"
          fill="#0E2220"
          stroke={`url(#pt-${uid})`}
          strokeWidth="1.8"
        />
        {/* Platinum Crown */}
        <path
          d="M9 12L12.5 16L16 9.8L19.5 16L23 12L21.5 21.8H10.5L9 12Z"
          fill={`url(#pt-${uid})`}
        />
        <rect x="10.2" y="22.8" width="11.6" height="1.8" rx="0.9" fill={`url(#pt-${uid})`} />
        <circle cx="16" cy="8.8" r="1.2" fill="#ECFFF7" />
        <circle cx="9" cy="11.3" r="1" fill="#C8F4E3" />
        <circle cx="23" cy="11.3" r="1" fill="#C8F4E3" />
      </svg>
    );
  }

  // Diamond: Royal faceted Diamond Crown with laurel wreath emblem
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      role="img"
      aria-label={label}
      className={`shrink-0 ${className}`}
    >
      <title>{label}</title>
      <defs>
        <linearGradient id={`dm-${uid}`} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E6F7FF" />
          <stop offset="48%" stopColor="#B8E8FF" />
          <stop offset="100%" stopColor="#7C9BFF" />
        </linearGradient>
      </defs>
      {/* Laurel wreath sides */}
      <path
        d="M5.5 22C3.6 18.6 3.5 13.8 5.8 10.2C6.4 12.2 6.8 14.5 7 17C7.2 19 7.8 20.8 9.2 22.4L5.5 22ZM26.5 22C28.4 18.6 28.5 13.8 26.2 10.2C25.6 12.2 25.2 14.5 25 17C24.8 19 24.2 20.8 22.8 22.4L26.5 22Z"
        fill={`url(#dm-${uid})`}
        opacity="0.82"
      />
      {/* Shield */}
      <path
        d="M16 2.6L25.4 6.6V15.4C25.4 22.1 21.3 27 16 29.4C10.7 27 6.6 22.1 6.6 15.4V6.6L16 2.6Z"
        fill="#101830"
        stroke={`url(#dm-${uid})`}
        strokeWidth="1.8"
      />
      {/* Royal Crown top */}
      <path
        d="M10.5 10.2L13 12.2L16 8.2L19 12.2L21.5 10.2L20.6 13.6H11.4L10.5 10.2Z"
        fill={`url(#dm-${uid})`}
      />
      {/* Faceted Diamond center */}
      <path
        d="M12.2 14.6H19.8L22 17.4L16 24.2L10 17.4L12.2 14.6Z"
        fill={`url(#dm-${uid})`}
      />
      <path
        d="M10 17.4H22M13.8 14.6L16 24.2L18.2 14.6"
        stroke="#101830"
        strokeWidth="1"
        strokeLinejoin="round"
        opacity="0.7"
      />
    </svg>
  );
}
