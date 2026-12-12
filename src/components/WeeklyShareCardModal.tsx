"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Download, ImagePlus, Layers, Share2, X } from "lucide-react";
import {
  LATEST_GPS_ROUTE_KEY,
  type SavedGpsRoute,
} from "@/components/LiveWalkTracker";

export interface WeeklyShareStats {
  firstName: string;
  dateRangeLabel: string;
  mealStreakDays: number;
  waterStreakDays: number;
  avgKcal: number;
  calorieGoal: number;
  avgProtein: number;
  proteinGoal: number;
  avgWaterLiters: string;
  workoutsCompleted: number;
  totalVolumeKg: number;
  bodyweightReps?: number;
  todayDateLabel?: string;
  todayKcal?: number;
  todayProtein?: number;
  todaySteps?: number;
  todayWaterLiters?: string;
  todayVolumeKg?: number;
  todayBodyweightReps?: number;
  weeklyTotalSteps?: number;
  weeklyAvgSteps?: number;
}

type ShareStyleTab = "photo" | "sticker" | "dark";
type ShareScopeTab = "today" | "weekly";

interface WeeklyShareCardModalProps {
  open: boolean;
  onClose: () => void;
  stats: WeeklyShareStats;
  defaultScope?: ShareScopeTab;
}

const BUILTIN_BACKDROPS = [
  { label: "Summit", src: "/images/bg-progress.jpg" },
  { label: "Track", src: "/images/feature-steps.jpg" },
  { label: "Fuel", src: "/images/hero-thali.jpg" },
] as const;

const FALLBACK_ROUTE: Array<[number, number]> = [
  [0.12, 0.78],
  [0.24, 0.62],
  [0.18, 0.44],
  [0.36, 0.28],
  [0.58, 0.22],
  [0.74, 0.38],
  [0.86, 0.26],
  [0.82, 0.56],
  [0.64, 0.72],
  [0.44, 0.68],
  [0.32, 0.84],
];

function pluralDay(n: number): string {
  return `${n} ${n === 1 ? "Day" : "Days"}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStatTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  sub: string,
  accentColor = "#C6F432"
) {
  drawRoundedRect(ctx, x, y, w, h, 36);
  ctx.fillStyle = "#141416";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#232327";
  ctx.stroke();

  ctx.fillStyle = "#9CA3AF";
  ctx.font = "600 24px system-ui, -apple-system, sans-serif";
  ctx.fillText(label.toUpperCase(), x + 36, y + 58);

  ctx.fillStyle = accentColor;
  ctx.font = "700 60px system-ui, -apple-system, sans-serif";
  ctx.fillText(value, x + 36, y + 134);

  ctx.fillStyle = "#9CA3AF";
  ctx.font = "500 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(sub, x + 36, y + 180);
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number
) {
  const imgRatio = img.width / img.height;
  const targetRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > targetRatio) {
    drawW = h * imgRatio;
    offsetX = -(drawW - w) / 2;
  } else {
    drawH = w / imgRatio;
    offsetY = -(drawH - h) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

function readSavedRoute(): SavedGpsRoute | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LATEST_GPS_ROUTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGpsRoute;
    if (Array.isArray(parsed.points) && parsed.points.length >= 2) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function WeeklyShareCardModal({
  open,
  onClose,
  stats,
  defaultScope = "today",
}: WeeklyShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [styleTab, setStyleTab] = useState<ShareStyleTab>("photo");
  const [scopeTab, setScopeTab] = useState<ShareScopeTab>(defaultScope);
  const [backdropSrc, setBackdropSrc] = useState<string>(
    BUILTIN_BACKDROPS[0].src
  );

  function handleUploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setBackdropSrc(reader.result);
        setStyleTab("photo");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const savedRoute = readSavedRoute();
    const routePts = savedRoute?.points ?? FALLBACK_ROUTE;

    const isToday = scopeTab === "today";
    const todayStepsVal = stats.todaySteps ?? 0;
    const weeklyStepsVal = stats.weeklyTotalSteps ?? todayStepsVal;
    const displaySteps = isToday ? todayStepsVal : weeklyStepsVal;
    const waterL = isToday
      ? stats.todayWaterLiters ?? stats.avgWaterLiters
      : stats.avgWaterLiters;
    const proteinVal = isToday
      ? stats.todayProtein ?? stats.avgProtein
      : stats.avgProtein;
    const kcalVal = isToday ? stats.todayKcal ?? stats.avgKcal : stats.avgKcal;
    const subtitleRange = isToday
      ? stats.todayDateLabel || "Today"
      : stats.dateRangeLabel;

    function drawRouteGraphic(
      boxX: number,
      boxY: number,
      boxW: number,
      boxH: number
    ) {
      if (!ctx || routePts.length < 2) return;
      ctx.save();
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#FFFFFF";
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = 16;

      ctx.beginPath();
      routePts.forEach(([nx, ny], idx) => {
        const px = boxX + nx * boxW;
        const py = boxY + ny * boxH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Start & end markers
      const [sx, sy] = routePts[0];
      const [ex, ey] = routePts[routePts.length - 1];
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(boxX + sx * boxW, boxY + sy * boxH, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#C6F432";
      ctx.beginPath();
      ctx.arc(boxX + ex * boxW, boxY + ey * boxH, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function renderStravaOverlay(transparentMode: boolean) {
      if (!ctx) return;
      if (!transparentMode) {
        const topScrim = ctx.createLinearGradient(0, 0, 0, 480);
        topScrim.addColorStop(0, "rgba(11, 11, 12, 0.72)");
        topScrim.addColorStop(1, "rgba(11, 11, 12, 0.0)");
        ctx.fillStyle = topScrim;
        ctx.fillRect(0, 0, 1080, 480);

        const bottomScrim = ctx.createLinearGradient(0, 520, 0, 1350);
        bottomScrim.addColorStop(0, "rgba(11, 11, 12, 0.05)");
        bottomScrim.addColorStop(0.55, "rgba(11, 11, 12, 0.56)");
        bottomScrim.addColorStop(1, "rgba(11, 11, 12, 0.88)");
        ctx.fillStyle = bottomScrim;
        ctx.fillRect(0, 520, 1080, 830);
      }

      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.78)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 3;
      ctx.textAlign = "left";

      // Clean Top Header: Highlighted Name + Date (zero overlapping watermarks)
      ctx.fillStyle = "#C6F432";
      ctx.font = "800 54px system-ui, -apple-system, sans-serif";
      ctx.fillText(stats.firstName.toUpperCase(), 76, 128);

      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.font = "600 28px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${isToday ? "DAILY SESSION" : "7-DAY SUMMARY"} · ${subtitleRange}`,
        76,
        176
      );

      // Left-aligned minimalist stacked metric pairs (Strava Gen-Z style)
      const metrics: Array<{
        label: string;
        value: string;
        color?: string;
      }> = [
        {
          label: "Steps",
          value: displaySteps.toLocaleString("en-IN"),
          color: "#C6F432",
        },
        {
          label: isToday ? "Calories" : "Avg Calories",
          value: `${kcalVal.toLocaleString("en-IN")} kcal`,
        },
        {
          label: "Protein",
          value: `${proteinVal}g / ${stats.proteinGoal}g`,
        },
        {
          label: "Hydration",
          value: `${waterL} L`,
          color: "#22D3EE",
        },
        {
          label: "Streak",
          value: pluralDay(stats.mealStreakDays),
        },
      ];

      let cursorY = 580;
      for (const m of metrics) {
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.font = "600 24px system-ui, -apple-system, sans-serif";
        ctx.fillText(m.label, 76, cursorY);

        ctx.fillStyle = m.color || "#FFFFFF";
        ctx.font = "800 58px system-ui, -apple-system, sans-serif";
        ctx.fillText(m.value, 76, cursorY + 58);
        cursorY += 128;
      }

      // Minimalist white SVG-style route outline on the right
      drawRouteGraphic(560, 620, 430, 430);
      if (savedRoute && savedRoute.distanceKm > 0) {
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(255,255,255,0.82)";
        ctx.font = "600 24px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          `${savedRoute.distanceKm.toFixed(2)} km · ${savedRoute.paceStr}`,
          990,
          1095
        );
      }

      // KAIZEN Wordmark cleanly anchored at bottom
      ctx.textAlign = "center";
      ctx.fillStyle = "#C6F432";
      ctx.font = "800 44px system-ui, -apple-system, sans-serif";
      ctx.fillText("KAIZEN  改善", 540, 1268);

      ctx.restore();
    }

    function renderDarkCard() {
      if (!ctx) return;
      ctx.fillStyle = "#0B0B0C";
      ctx.fillRect(0, 0, 1080, 1350);

      const grad = ctx.createRadialGradient(900, 140, 20, 900, 140, 520);
      grad.addColorStop(0, "rgba(198, 244, 50, 0.16)");
      grad.addColorStop(1, "rgba(11, 11, 12, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1350);

      ctx.fillStyle = "#C6F432";
      ctx.font = "700 26px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        isToday ? "TODAY'S PROGRESS REPORT" : "WEEKLY PROGRESS REPORT",
        72,
        105
      );

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 60px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${stats.firstName}'s ${isToday ? "Day" : "Week"}`, 72, 180);

      ctx.fillStyle = "#9CA3AF";
      ctx.font = "500 28px system-ui, -apple-system, sans-serif";
      ctx.fillText(subtitleRange, 72, 228);

      const tileW = 452;
      const tileH = 216;
      const gap = 32;
      const startX = 72;
      const startY = 285;

      drawStatTile(
        ctx,
        startX,
        startY,
        tileW,
        tileH,
        "Daily Streak",
        pluralDay(stats.mealStreakDays),
        "Consistent daily tracking",
        "#C6F432"
      );
      drawStatTile(
        ctx,
        startX + tileW + gap,
        startY,
        tileW,
        tileH,
        "4L Water Streak",
        pluralDay(stats.waterStreakDays),
        `${isToday ? "Today" : "Avg"}: ${waterL} L`,
        "#22D3EE"
      );
      drawStatTile(
        ctx,
        startX,
        startY + tileH + gap,
        tileW,
        tileH,
        isToday ? "Calories Today" : "Avg Calories",
        `${kcalVal}`,
        `Target: ${stats.calorieGoal} kcal/day`,
        "#FFFFFF"
      );
      drawStatTile(
        ctx,
        startX + tileW + gap,
        startY + tileH + gap,
        tileW,
        tileH,
        isToday ? "Protein Today" : "Avg Protein",
        `${proteinVal}g`,
        `Target: ${stats.proteinGoal}g/day`,
        "#C6F432"
      );
      drawStatTile(
        ctx,
        startX,
        startY + (tileH + gap) * 2,
        tileW,
        tileH,
        "Workouts Done",
        `${stats.workoutsCompleted}`,
        isToday ? "Completed today" : "Strength sessions",
        "#C6F432"
      );
      drawStatTile(
        ctx,
        startX + tileW + gap,
        startY + (tileH + gap) * 2,
        tileW,
        tileH,
        "Steps Completed",
        displaySteps.toLocaleString("en-IN"),
        isToday ? "steps today" : "total steps",
        "#C6F432"
      );

      ctx.fillStyle = "#C6F432";
      ctx.font = "800 36px system-ui, -apple-system, sans-serif";
      ctx.fillText("KAIZEN · 改善", 72, 1265);
    }

    if (styleTab === "dark") {
      renderDarkCard();
      setPreviewUrl(canvas.toDataURL("image/png"));
      return;
    }

    if (styleTab === "sticker") {
      ctx.clearRect(0, 0, 1080, 1350);
      renderStravaOverlay(true);
      setPreviewUrl(canvas.toDataURL("image/png"));
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      ctx.clearRect(0, 0, 1080, 1350);
      drawImageCover(ctx, img, 1080, 1350);
      renderStravaOverlay(false);
      setPreviewUrl(canvas.toDataURL("image/png"));
    };
    img.onerror = () => {
      if (cancelled) return;
      ctx.fillStyle = "#0B0B0C";
      ctx.fillRect(0, 0, 1080, 1350);
      renderStravaOverlay(false);
      setPreviewUrl(canvas.toDataURL("image/png"));
    };
    img.src = backdropSrc;

    return () => {
      cancelled = true;
    };
  }, [open, stats, styleTab, scopeTab, backdropSrc]);

  if (!open) return null;

  function handleDownload() {
    if (!previewUrl) return;
    const a = document.createElement("a");
    a.href = previewUrl;
    a.download = `kaizen-${styleTab}-${scopeTab}-${stats.firstName.toLowerCase()}.png`;
    a.click();
  }

  async function handleShare() {
    const canvas = canvasRef.current;
    if (!canvas) {
      handleDownload();
      return;
    }
    try {
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, "image/png")
      );
      if (blob && typeof navigator !== "undefined" && navigator.share) {
        const file = new File([blob], "kaizen-share.png", {
          type: "image/png",
        });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: "My Progress on KAIZEN",
            files: [file],
          });
          return;
        }
      }
    } catch {
      // Fallback to download
    }
    handleDownload();
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 pb-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="dm-card no-scrollbar max-h-[90vh] w-full max-w-md overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              1080 × 1350 Story Studio
            </p>
            <h2 className="text-base font-semibold">Share Progress Card</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Style Tabs (No Sparkle icon) */}
        <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setStyleTab("photo")}
            className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 transition-colors ${
              styleTab === "photo"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Camera className="h-3 w-3" />
            <span>Photo Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => setStyleTab("sticker")}
            className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 transition-colors ${
              styleTab === "sticker"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Layers className="h-3 w-3" />
            <span>Sticker PNG</span>
          </button>
          <button
            type="button"
            onClick={() => setStyleTab("dark")}
            className={`rounded-xl py-1.5 transition-colors ${
              styleTab === "dark"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            Dark Card
          </button>
        </div>

        {/* Scope Toggle */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="inline-flex rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setScopeTab("today")}
              className={`rounded-full px-3 py-1 transition-colors ${
                scopeTab === "today"
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Today&apos;s Flex
            </button>
            <button
              type="button"
              onClick={() => setScopeTab("weekly")}
              className={`rounded-full px-3 py-1 transition-colors ${
                scopeTab === "weekly"
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              7-Day Summary
            </button>
          </div>

          {styleTab === "photo" && (
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]">
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Upload Photo</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadPhoto}
                className="sr-only"
              />
            </label>
          )}
        </div>

        {styleTab === "photo" && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {BUILTIN_BACKDROPS.map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={() => setBackdropSrc(b.src)}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                  backdropSrc === b.src
                    ? "border-[var(--accent)] text-[var(--accent)]"
                    : "border-[var(--border-card)] text-[var(--text-muted)]"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />

        <div
          className="mt-3 overflow-hidden rounded-2xl border border-[var(--border-card)]"
          style={
            styleTab === "sticker"
              ? {
                  backgroundColor: "#141416",
                  backgroundImage:
                    "linear-gradient(45deg, #222226 25%, transparent 25%), linear-gradient(-45deg, #222226 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #222226 75%), linear-gradient(-45deg, transparent 75%, #222226 75%)",
                  backgroundSize: "20px 20px",
                  backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0",
                }
              : undefined
          }
        >
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="KAIZEN progress share card"
              className="w-full"
            />
          ) : (
            <div className="flex aspect-[4/5] items-center justify-center text-xs text-[var(--text-muted)]">
              Rendering card...
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] py-2.5 text-xs font-semibold hover:border-[var(--accent)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>
              {styleTab === "sticker" ? "Download Sticker" : "Download PNG"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="dm-btn-primary inline-flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share</span>
          </button>
        </div>
      </div>
    </div>
  );
}
