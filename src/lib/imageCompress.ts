"use client";

export interface CompressedFoodImage {
  blob: Blob;
  file: File;
  mimeType: string;
  dataUrl: string;
  imageBase64: string;
  sizeKb: number;
  width?: number;
  height?: number;
  usedRawHeicFallback?: boolean;
}

const MAX_DIMENSION_PX = 1024;
const TARGET_MAX_BYTES = 900 * 1024; // 900 KB target after canvas export
const RAW_HEIC_MAX_BYTES = Math.floor(3.8 * 1024 * 1024); // 3.8 MB Vercel-safe ceiling

function isHeicOrHeif(file: File): boolean {
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  return (
    mime.includes("heic") ||
    mime.includes("heif") ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

function getRawHeicMime(file: File): "image/heic" | "image/heif" {
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (mime.includes("heif") || name.endsWith(".heif")) {
    return "image/heif";
  }
  return "image/heic";
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read image data."));
      }
    };
    reader.onerror = () => reject(new Error("Could not read image data."));
    reader.readAsDataURL(blob);
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.size > 0) {
          resolve(blob);
        } else {
          reject(new Error("Canvas export produced an empty image."));
        }
      },
      mimeType,
      quality
    );
  });
}

async function loadBitmapOrImage(blob: Blob): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  // Prefer createImageBitmap so large 10-20 MB / 50MP phone photos decode efficiently
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // ignore cleanup errors
          }
        },
      };
    } catch {
      // Fall through to HTMLImageElement fallback
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode this photo."));
      el.src = objectUrl;
    });

    return {
      width: img.naturalWidth || img.width || 1024,
      height: img.naturalHeight || img.height || 1024,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function convertHeicToJpegBlob(file: File): Promise<Blob> {
  const heicModule = await import("heic2any");
  const heic2anyFn =
    (
      heicModule as unknown as {
        default?: (opts: {
          blob: Blob;
          toType?: string;
          quality?: number;
        }) => Promise<Blob | Blob[]>;
      }
    ).default ??
    (heicModule as unknown as (opts: {
      blob: Blob;
      toType?: string;
      quality?: number;
    }) => Promise<Blob | Blob[]>);

  const result = await heic2anyFn({
    blob: file,
    toType: "image/jpeg",
    quality: 0.85,
  });
  const converted = Array.isArray(result) ? result[0] : result;
  if (!(converted instanceof Blob) || converted.size === 0) {
    throw new Error("HEIC conversion returned an empty blob.");
  }
  return converted;
}

/**
 * Compresses large phone photos (10-20 MB / 50MP) and converts HEIC/HEIF photos
 * into lightweight JPEGs (~150-450 KB) before upload.
 * Falls back to raw HEIC upload if conversion fails and size <= 3.8 MB.
 */
export async function compressFoodImage(
  file: File
): Promise<CompressedFoodImage> {
  const heic = isHeicOrHeif(file);
  let workingBlob: Blob = file;

  if (heic) {
    try {
      workingBlob = await convertHeicToJpegBlob(file);
    } catch {
      // Safety net: Gemini Vision natively accepts image/heic and image/heif
      if (file.size > 0 && file.size <= RAW_HEIC_MAX_BYTES) {
        const rawMime = getRawHeicMime(file);
        const rawDataUrl = await blobToDataUrl(file);
        const base64 = rawDataUrl.includes(",")
          ? rawDataUrl.split(",")[1] || ""
          : rawDataUrl;
        const normalizedFile =
          file.type === rawMime
            ? file
            : new File([file], file.name || "photo.heic", { type: rawMime });
        return {
          blob: file,
          file: normalizedFile,
          mimeType: rawMime,
          dataUrl: rawDataUrl,
          imageBase64: base64,
          sizeKb: Math.max(1, Math.round(file.size / 1024)),
          usedRawHeicFallback: true,
        };
      }
      throw new Error(
        "This HEIC photo is too large to convert on your device. Try taking a standard photo or selecting a smaller image."
      );
    }
  }

  let decoded: Awaited<ReturnType<typeof loadBitmapOrImage>>;
  try {
    decoded = await loadBitmapOrImage(workingBlob);
  } catch {
    if (heic && file.size > 0 && file.size <= RAW_HEIC_MAX_BYTES) {
      const rawMime = getRawHeicMime(file);
      const rawDataUrl = await blobToDataUrl(file);
      const base64 = rawDataUrl.includes(",")
        ? rawDataUrl.split(",")[1] || ""
        : rawDataUrl;
      const normalizedFile =
        file.type === rawMime
          ? file
          : new File([file], file.name || "photo.heic", { type: rawMime });
      return {
        blob: file,
        file: normalizedFile,
        mimeType: rawMime,
        dataUrl: rawDataUrl,
        imageBase64: base64,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        usedRawHeicFallback: true,
      };
    }
    throw new Error("Could not read this photo file. Try another photo.");
  }

  try {
    const longest = Math.max(decoded.width, decoded.height);
    const scale =
      longest > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / longest : 1;
    const targetW = Math.max(1, Math.round(decoded.width * scale));
    const targetH = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not prepare image canvas.");
    }
    decoded.draw(ctx, targetW, targetH);

    let outBlob = await canvasToBlob(canvas, "image/jpeg", 0.82);
    if (outBlob.size > TARGET_MAX_BYTES) {
      outBlob = await canvasToBlob(canvas, "image/jpeg", 0.68);
    }
    if (outBlob.size > TARGET_MAX_BYTES) {
      outBlob = await canvasToBlob(canvas, "image/jpeg", 0.56);
    }

    const dataUrl = await blobToDataUrl(outBlob);
    const base64 = dataUrl.includes(",")
      ? dataUrl.split(",")[1] || ""
      : dataUrl;
    const baseName = (file.name || "food-photo").replace(/\.[^/.]+$/, "");
    const outFile = new File([outBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
    });

    return {
      blob: outBlob,
      file: outFile,
      mimeType: "image/jpeg",
      dataUrl,
      imageBase64: base64,
      sizeKb: Math.max(1, Math.round(outBlob.size / 1024)),
      width: targetW,
      height: targetH,
    };
  } finally {
    decoded.cleanup();
  }
}
