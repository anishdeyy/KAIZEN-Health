"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Download,
  ImagePlus,
  Layers,
  MapPin,
  Share2,
  X,
} from "lucide-react";

const STORY_FONT =
  '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif';

export interface StoryRoutePoint {
  lat: number;
  lng: number;
}

export interface StoryShareData {
  mode: "gps" | "recap";
  title: string;
  subtitle?: string;
  // GPS mode fields
  distanceKm?: number;
  paceDisplay?: string;
  durationDisplay?: string;
  caloriesKcal?: number;
  routePoints?: StoryRoutePoint[];
  // Recap mode fields
  streakDays?: number;
  proteinG?: number;
  proteinGoalG?: number;
  league?: string;
  weeklyXp?: number;
}

type StoryBgStyle = "photo" | "map" | "transparent";

interface ShareCardModalProps {
  open: boolean;
  onClose: () => void;
  data: StoryShareData;
  isLightTheme?: boolean;
}

const STORY_WIDTH = 1080;
const STORY_HEIGHT = 1920;

function drawRouteTrace(
  ctx: CanvasRenderingContext2D,
  points: StoryRoutePoint[],
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  strokeColor: string,
  lineWidth = 10
) {
  if (points.length < 2) return;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const latSpan = Math.max(0.0004, maxLat - minLat);
  const lngSpan = Math.max(0.0004, maxLng - minLng);
  const pad = 40;
  const innerW = boxW - pad * 2;
  const innerH = boxH - pad * 2;
  const scale = Math.min(innerW / lngSpan, innerH / latSpan);
  const drawW = lngSpan * scale;
  const drawH = latSpan * scale;
  const offsetX = boxX + (boxW - drawW) / 2;
  const offsetY = boxY + (boxH - drawH) / 2;

  const toXY = (p: StoryRoutePoint) => ({
    x: offsetX + (p.lng - minLng) * scale,
    y: offsetY + (maxLat - p.lat) * scale,
  });

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Subtle drop glow under the route line
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 14;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;

  ctx.beginPath();
  const first = toXY(points[0]);
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i++) {
    const pt = toXY(points[i]);
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  const last = toXY(points[points.length - 1]);
  // Start marker
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(first.x, first.y, 12, 0, Math.PI * 2);
  ctx.fill();
  // End marker
  ctx.fillStyle = strokeColor;
  ctx.beginPath();
  ctx.arc(last.x, last.y, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

function drawCenteredStat(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  label: string,
  value: string,
  labelColor: string,
  valueColor: string
) {
  ctx.textAlign = "center";
  ctx.fillStyle = labelColor;
  ctx.font = `600 28px ${STORY_FONT}`;
  ctx.fillText(label.toUpperCase(), centerX, topY);

  ctx.fillStyle = valueColor;
  ctx.font = `800 58px ${STORY_FONT}`;
  ctx.fillText(value, centerX, topY + 68);
}

export function ShareCardModal({
  open,
  onClose,
  data,
  isLightTheme = false,
}: ShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [bgStyle, setBgStyle] = useState<StoryBgStyle>(
    data.mode === "gps" ? "map" : "photo"
  );
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const accent = isLightTheme ? "#FF6B5B" : "#C6F432";

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = STORY_WIDTH;
    canvas.height = STORY_HEIGHT;

    const renderScene = (img?: HTMLImageElement | null) => {
      ctx.clearRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

      if (bgStyle === "transparent") {
        // Pure transparent sticker layer (no backdrop fill)
      } else if (bgStyle === "photo") {
        if (img && img.width > 0 && img.height > 0) {
          const scale = Math.max(
            STORY_WIDTH / img.width,
            STORY_HEIGHT / img.height
          );
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const dx = (STORY_WIDTH - drawW) / 2;
          const dy = (STORY_HEIGHT - drawH) / 2;
          ctx.drawImage(img, dx, dy, drawW, drawH);

          // Top + bottom scrim so white stats stay crisp over bright selfies
          const topGrad = ctx.createLinearGradient(0, 0, 0, 460);
          topGrad.addColorStop(0, "rgba(11, 11, 12, 0.72)");
          topGrad.addColorStop(1, "rgba(11, 11, 12, 0)");
          ctx.fillStyle = topGrad;
          ctx.fillRect(0, 0, STORY_WIDTH, 460);

          const botGrad = ctx.createLinearGradient(
            0,
            STORY_HEIGHT - 880,
            0,
            STORY_HEIGHT
          );
          botGrad.addColorStop(0, "rgba(11, 11, 12, 0)");
          botGrad.addColorStop(0.5, "rgba(11, 11, 12, 0.65)");
          botGrad.addColorStop(1, "rgba(11, 11, 12, 0.88)");
          ctx.fillStyle = botGrad;
          ctx.fillRect(0, STORY_HEIGHT - 880, STORY_WIDTH, 880);
        } else {
          const grad = ctx.createLinearGradient(0, 0, 0, STORY_HEIGHT);
          grad.addColorStop(0, isLightTheme ? "#14213D" : "#0B0B0C");
          grad.addColorStop(1, isLightTheme ? "#0F172A" : "#141416");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
        }
      } else {
        // Sleek dark/navy Route Map background
        ctx.fillStyle = isLightTheme ? "#14213D" : "#0B0B0C";
        ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

        // Minimal editorial topographic grid lines
        ctx.strokeStyle = isLightTheme
          ? "rgba(244, 237, 224, 0.06)"
          : "rgba(255, 255, 255, 0.05)";
        ctx.lineWidth = 2;
        for (let gx = 90; gx < STORY_WIDTH; gx += 120) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, STORY_HEIGHT);
          ctx.stroke();
        }
        for (let gy = 120; gy < STORY_HEIGHT; gy += 120) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(STORY_WIDTH, gy);
          ctx.stroke();
        }
      }

      const textShadow = bgStyle === "transparent" || bgStyle === "photo";
      if (textShadow) {
        ctx.shadowColor = "rgba(0,0,0,0.65)";
        ctx.shadowBlur = 18;
      }

      // Top Minimalist Brand Mark + Title
      ctx.textAlign = "center";
      ctx.fillStyle = accent;
      ctx.font = `800 36px ${STORY_FONT}`;
      ctx.fillText("KAIZEN", STORY_WIDTH / 2, 130);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 44px ${STORY_FONT}`;
      ctx.fillText(data.title, STORY_WIDTH / 2, 200);

      if (data.subtitle) {
        ctx.fillStyle = "rgba(255,255,255,0.78)";
        ctx.font = `500 28px ${STORY_FONT}`;
        ctx.fillText(data.subtitle, STORY_WIDTH / 2, 248);
      }

      // Optional GPS Route Trace across middle/upper canvas
      if (data.mode === "gps" && data.routePoints && data.routePoints.length >= 2) {
        drawRouteTrace(
          ctx,
          data.routePoints,
          120,
          360,
          STORY_WIDTH - 240,
          620,
          accent,
          12
        );
      }

      const statsBaseY = data.mode === "gps" ? 1240 : 1140;

      if (data.mode === "gps") {
        // Hero Distance
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(255,255,255,0.78)";
        ctx.font = `600 30px ${STORY_FONT}`;
        ctx.fillText("DISTANCE", STORY_WIDTH / 2, statsBaseY);

        ctx.fillStyle = accent;
        ctx.font = `800 132px ${STORY_FONT}`;
        ctx.fillText(
          `${(data.distanceKm ?? 0).toFixed(2)} km`,
          STORY_WIDTH / 2,
          statsBaseY + 130
        );

        const rowY = statsBaseY + 250;
        drawCenteredStat(
          ctx,
          210,
          rowY,
          "Pace",
          data.paceDisplay || "0:00 /km",
          "rgba(255,255,255,0.72)",
          "#FFFFFF"
        );
        drawCenteredStat(
          ctx,
          STORY_WIDTH / 2,
          rowY,
          "Time",
          data.durationDisplay || "00:00",
          "rgba(255,255,255,0.72)",
          "#FFFFFF"
        );
        drawCenteredStat(
          ctx,
          STORY_WIDTH - 210,
          rowY,
          "Calories",
          `${Math.round(data.caloriesKcal ?? 0)}`,
          "rgba(255,255,255,0.72)",
          "#FFFFFF"
        );
      } else {
        // Daily Streak / Protein / League Story Recap
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(255,255,255,0.78)";
        ctx.font = `600 30px ${STORY_FONT}`;
        ctx.fillText("DAILY STREAK", STORY_WIDTH / 2, statsBaseY);

        ctx.fillStyle = accent;
        ctx.font = `800 124px ${STORY_FONT}`;
        ctx.fillText(
          `🔥 ${data.streakDays ?? 0} ${(data.streakDays ?? 0) === 1 ? "Day" : "Days"}`,
          STORY_WIDTH / 2,
          statsBaseY + 130
        );

        const rowY = statsBaseY + 250;
        drawCenteredStat(
          ctx,
          210,
          rowY,
          "Protein",
          `${Math.round(data.proteinG ?? 0)}/${Math.round(data.proteinGoalG ?? 120)}g`,
          "rgba(255,255,255,0.72)",
          "#FFFFFF"
        );
        drawCenteredStat(
          ctx,
          STORY_WIDTH / 2,
          rowY,
          "Calories",
          `${Math.round(data.caloriesKcal ?? 0)}`,
          "rgba(255,255,255,0.72)",
          "#FFFFFF"
        );
        drawCenteredStat(
          ctx,
          STORY_WIDTH - 210,
          rowY,
          "League",
          data.league || "Bronze",
          "rgba(255,255,255,0.72)",
          "#FFFFFF"
        );
      }

      // Bottom subtle watermark
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.font = `600 24px ${STORY_FONT}`;
      ctx.fillText("kaizen-health-six.vercel.app", STORY_WIDTH / 2, 1810);
      ctx.shadowBlur = 0;
    };

    if (bgStyle === "photo") {
      const src = uploadedPhotoUrl || "/images/feature-steps.jpg";
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => renderScene(img);
      img.onerror = () => renderScene(null);
      img.src = src;
    } else {
      renderScene(null);
    }
  }, [open, bgStyle, uploadedPhotoUrl, data, accent, isLightTheme]);

  if (!open) return null;

  function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setUploadedPhotoUrl(reader.result);
        setBgStyle("photo");
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleDownloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `kaizen-story-${data.mode}.png`;
    a.click();
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  }

  async function handleWebShare() {
    const canvas = canvasRef.current;
    if (!canvas || sharing) return;
    setSharing(true);
    setStatusMsg(null);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) return;
      const file = new File([blob], `kaizen-story-${data.mode}.png`, {
        type: "image/png",
      });
      if (
        typeof navigator !== "undefined" &&
        navigator.share &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          title: `KAIZEN · ${data.title}`,
          text:
            data.mode === "gps"
              ? `${(data.distanceKm ?? 0).toFixed(2)} km · ${data.paceDisplay || ""}`
              : `🔥 ${data.streakDays ?? 0} Day Streak on KAIZEN`,
          files: [file],
        });
      } else {
        await handleDownloadPng();
        setStatusMsg(
          "PNG downloaded — post it directly to WhatsApp Status or Instagram Stories!"
        );
      }
    } catch {
      // User dismissed share sheet cleanly
    } finally {
      setSharing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 p-2 pb-4 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-share-title"
        className="dm-card no-scrollbar flex max-h-[92svh] w-full max-w-lg flex-col overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
              9:16 Story Studio
            </p>
            <h2 id="story-share-title" className="text-lg font-bold">
              Share Story Card
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Style Switcher */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-1">
          <button
            type="button"
            onClick={() => setBgStyle("photo")}
            className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold ${
              bgStyle === "photo"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Selfie Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => setBgStyle("map")}
            className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold ${
              bgStyle === "map"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Route Card</span>
          </button>
          <button
            type="button"
            onClick={() => setBgStyle("transparent")}
            className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold ${
              bgStyle === "transparent"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Transparent</span>
          </button>
        </div>

        {/* Upload Selfie Button */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handlePhotoSelected}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-card)] bg-[var(--bg-page)] py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
        >
          <ImagePlus className="h-4 w-4 text-[var(--accent)]" />
          <span>
            {uploadedPhotoUrl ? "Change Selfie / Photo" : "Upload Selfie / Photo"}
          </span>
        </button>

        {/* Live 9:16 Preview Canvas */}
        <div
          className="mt-4 flex justify-center rounded-2xl border border-[var(--border-card)] p-3"
          style={
            bgStyle === "transparent"
              ? {
                  backgroundImage:
                    "linear-gradient(45deg, #1f1f23 25%, transparent 25%), linear-gradient(-45deg, #1f1f23 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f1f23 75%), linear-gradient(-45deg, transparent 75%, #1f1f23 75%)",
                  backgroundSize: "16px 16px",
                  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
                }
              : undefined
          }
        >
          <canvas
            ref={canvasRef}
            className="h-auto max-h-[420px] w-auto rounded-2xl shadow-lg"
            style={{ aspectRatio: "9 / 16" }}
          />
        </div>

        {statusMsg && (
          <p className="mt-2.5 text-center text-xs font-medium text-[var(--accent)]">
            {statusMsg}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] py-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            {downloaded ? (
              <>
                <Check className="h-4 w-4 text-[var(--accent)]" />
                <span>Saved PNG ✓</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4 text-[var(--accent)]" />
                <span>Download PNG</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={sharing}
            onClick={() => void handleWebShare()}
            className="dm-btn-primary flex items-center justify-center gap-1.5 rounded-2xl py-3 text-xs"
          >
            <Share2 className="h-4 w-4" />
            <span>{sharing ? "Sharing..." : "Share to Stories"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
