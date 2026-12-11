"use client";

import { useEffect, useRef, useState } from "react";
import { Download, ImagePlus, Layers, Share2, Sparkles, X } from "lucide-react";
import { FITNESS_QUOTES } from "@/data/fitnessQuotes";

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
  // Optional Today's Flex metrics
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
  { label: "Gym Steel", src: "/images/bg-workouts-dark.jpg" },
  { label: "Summit", src: "/images/bg-progress.jpg" },
  { label: "Boxing Ring", src: "/images/bg-coach-dark.jpg" },
] as const;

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

    const isToday = scopeTab === "today";
    const todayStepsVal = stats.todaySteps ?? 0;
    const weeklyStepsVal = stats.weeklyTotalSteps ?? todayStepsVal;
    const weeklyAvgStepsVal =
      stats.weeklyAvgSteps ?? Math.round(weeklyStepsVal / 7);
    const displaySteps = isToday ? todayStepsVal : weeklyStepsVal;
    const stepsSubLabel = isToday
      ? "steps completed today"
      : `steps completed · avg ${weeklyAvgStepsVal.toLocaleString("en-IN")} / day`;
    const waterL = isToday
      ? stats.todayWaterLiters ?? stats.avgWaterLiters
      : stats.avgWaterLiters;
    const proteinVal = isToday
      ? stats.todayProtein ?? stats.avgProtein
      : stats.avgProtein;
    const kcalVal = isToday ? stats.todayKcal ?? stats.avgKcal : stats.avgKcal;
    const subtitleRange = isToday
      ? stats.todayDateLabel || "Today's Session"
      : stats.dateRangeLabel;

    function renderStravaOverlay(transparentMode: boolean) {
      if (!ctx) return;
      if (!transparentMode) {
        // Vertical readability scrim over photo
        const scrim = ctx.createLinearGradient(0, 0, 0, 1350);
        scrim.addColorStop(0, "rgba(11, 11, 12, 0.42)");
        scrim.addColorStop(0.55, "rgba(11, 11, 12, 0.32)");
        scrim.addColorStop(1, "rgba(11, 11, 12, 0.86)");
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, 1080, 1350);
      }

      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 3;
      ctx.textAlign = "center";

      // Top Eyebrow + Name
      ctx.fillStyle = "#C6F432";
      ctx.font = "700 28px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        isToday ? "TODAY'S WORKOUT & FUEL" : "7-DAY WEEKLY REPORT",
        540,
        130
      );

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 44px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${stats.firstName} · ${subtitleRange}`, 540, 190);

      // Center Hero Stack (Strava minimal floating typography)
      const startY = 360;
      const drawHeroMetric = (
        y: number,
        label: string,
        val: string,
        accent = "#FFFFFF",
        sub?: string
      ) => {
        ctx.fillStyle = "rgba(255,255,255,0.78)";
        ctx.font = "600 26px system-ui, -apple-system, sans-serif";
        ctx.fillText(label.toUpperCase(), 540, y);

        ctx.fillStyle = accent;
        ctx.font = "800 96px system-ui, -apple-system, sans-serif";
        ctx.fillText(val, 540, y + 92);

        if (sub) {
          ctx.fillStyle = "rgba(255,255,255,0.82)";
          ctx.font = "500 26px system-ui, -apple-system, sans-serif";
          ctx.fillText(sub, 540, y + 132);
        }
      };

      drawHeroMetric(
        startY,
        "Steps Completed",
        displaySteps.toLocaleString("en-IN"),
        "#C6F432",
        stepsSubLabel
      );

      drawHeroMetric(
        startY + 230,
        isToday ? "Calories Today" : "7-Day Avg Calories",
        `${kcalVal} kcal`,
        "#FFFFFF"
      );

      // Two-column minimalist secondary stats
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.font = "600 24px system-ui, -apple-system, sans-serif";
      ctx.fillText("HYDRATION", 310, 860);
      ctx.fillText("PROTEIN", 770, 860);

      ctx.fillStyle = "#22D3EE";
      ctx.font = "800 62px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${waterL} L`, 310, 930);

      ctx.fillStyle = "#C6F432";
      ctx.font = "800 62px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${proteinVal}g / ${stats.proteinGoal}g`, 770, 930);

      // Minimalist lime progress bar
      const pct = Math.min(1, proteinVal / Math.max(1, stats.proteinGoal));
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      drawRoundedRect(ctx, 240, 1020, 600, 14, 7);
      ctx.fill();
      ctx.fillStyle = "#C6F432";
      drawRoundedRect(ctx, 240, 1020, Math.max(24, 600 * pct), 14, 7);
      ctx.fill();

      // Streak pill text
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 32px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${pluralDay(stats.mealStreakDays)} Meal Streak · ${pluralDay(
          stats.waterStreakDays
        )} 4L Streak`,
        540,
        1110
      );

      // KAIZEN Wordmark
      ctx.fillStyle = "#C6F432";
      ctx.font = "800 44px system-ui, -apple-system, sans-serif";
      ctx.fillText("KAIZEN", 540, 1245);
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.font = "500 22px system-ui, -apple-system, sans-serif";
      ctx.fillText("改善 · kaizen.fit", 540, 1282);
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
        "Meal Streak",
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
        `${isToday ? "Today" : "7d Avg"}: ${waterL} L`,
        "#22D3EE"
      );
      drawStatTile(
        ctx,
        startX,
        startY + tileH + gap,
        tileW,
        tileH,
        isToday ? "Calories Today" : "7-Day Avg Calories",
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
        isToday ? "Protein Today" : "7-Day Avg Protein",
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
        isToday ? "Completed today" : "Strength sessions completed",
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
        isToday
          ? "steps completed today"
          : `avg ${weeklyAvgStepsVal.toLocaleString("en-IN")} / day`,
        "#FFFFFF"
      );

      const quote = FITNESS_QUOTES[0]?.text || "Consistency beats intensity.";
      drawRoundedRect(ctx, 72, 1020, 936, 170, 32);
      ctx.fillStyle = "#141416";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#232327";
      ctx.stroke();

      ctx.fillStyle = "#C6F432";
      ctx.font = "700 22px system-ui, -apple-system, sans-serif";
      ctx.fillText("DAILY FUEL", 108, 1072);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "italic 34px Georgia, serif";
      ctx.fillText(`"${quote}"`, 108, 1134, 864);

      ctx.fillStyle = "#9CA3AF";
      ctx.font = "600 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        "KAIZEN · 改善 Nutrition, Strength & Daily Progress",
        72,
        1280
      );
    }

    ctx.clearRect(0, 0, 1080, 1350);

    if (styleTab === "dark") {
      renderDarkCard();
      setPreviewUrl(canvas.toDataURL("image/png"));
      return;
    }

    if (styleTab === "sticker") {
      renderStravaOverlay(true);
      setPreviewUrl(canvas.toDataURL("image/png"));
      return;
    }

    // Photo overlay mode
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="dm-card no-scrollbar max-h-[90vh] w-full max-w-md overflow-y-auto p-5">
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

        {/* 3 Style Tabs */}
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
            <Sparkles className="h-3 w-3" />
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

        {/* Scope Toggle: Today's Flex vs 7-Day Weekly */}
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
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]">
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
                key={b.src}
                type="button"
                onClick={() => setBackdropSrc(b.src)}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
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

        {previewUrl && (
          <div
            className="mt-3 overflow-hidden rounded-2xl border border-[var(--border-card)]"
            style={
              styleTab === "sticker"
                ? {
                    backgroundImage:
                      "linear-gradient(45deg, #27272a 25%, transparent 25%), linear-gradient(-45deg, #27272a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #27272a 75%), linear-gradient(-45deg, transparent 75%, #27272a 75%)",
                    backgroundSize: "16px 16px",
                    backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
                    backgroundColor: "#18181b",
                  }
                : undefined
            }
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Shareable progress card preview"
              className="w-full object-contain"
            />
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--bg-page)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>Download PNG</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="dm-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share</span>
          </button>
        </div>
      </div>
    </div>
  );
}
