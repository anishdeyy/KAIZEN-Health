"use client";

interface PawCoinIconProps {
  size?: number;
  className?: string;
}

/**
 * Embossed golden Cat Paw Coin currency badge.
 */
export function PawCoinIcon({ size = 18, className = "" }: PawCoinIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      {/* Subtle bottom rim depth */}
      <circle cx="32" cy="34" r="28" fill="#D97706" />
      {/* Outer golden coin body */}
      <circle cx="32" cy="30" r="28" fill="#FBBF24" />
      {/* Inner warm amber disc */}
      <circle cx="32" cy="30" r="21.5" fill="#F59E0B" />
      {/* Subtle top-left rim highlight */}
      <path
        d="M14 18C18 11.5 25 8 32 8C38 8 44 10.5 48 15"
        stroke="#FEF3C7"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Embossed cat paw pads (4 toes + main pad) */}
      <ellipse
        cx="20.5"
        cy="24.5"
        rx="3.6"
        ry="4.8"
        transform="rotate(-16 20.5 24.5)"
        fill="#FDE68A"
      />
      <ellipse
        cx="27.2"
        cy="18.2"
        rx="3.8"
        ry="5.2"
        transform="rotate(-6 27.2 18.2)"
        fill="#FDE68A"
      />
      <ellipse
        cx="36.8"
        cy="18.2"
        rx="3.8"
        ry="5.2"
        transform="rotate(6 36.8 18.2)"
        fill="#FDE68A"
      />
      <ellipse
        cx="43.5"
        cy="24.5"
        rx="3.6"
        ry="4.8"
        transform="rotate(16 43.5 24.5)"
        fill="#FDE68A"
      />
      <path
        d="M32 25.5C27.2 25.5 21.8 31.8 21.8 36.4C21.8 39.8 25.2 41.2 29.2 40.6C31.1 40.3 32.9 40.3 34.8 40.6C38.8 41.2 42.2 39.8 42.2 36.4C42.2 31.8 36.8 25.5 32 25.5Z"
        fill="#FDE68A"
      />
    </svg>
  );
}
