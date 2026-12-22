import { NextResponse } from "next/server";

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export function normalizeImageMimeType(
  rawMime?: string | null,
  fileName?: string | null
): { ok: true; mimeType: string } | { ok: false; error: string } {
  const cleaned = (rawMime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const mapped = cleaned === "image/jpg" ? "image/jpeg" : cleaned;

  if (mapped && ALLOWED_IMAGE_MIME_TYPES.has(mapped)) {
    return { ok: true, mimeType: mapped };
  }

  // Reject explicit non-image types (e.g. application/pdf, text/plain) unless octet-stream
  if (
    mapped &&
    mapped !== "application/octet-stream" &&
    mapped !== "binary/octet-stream"
  ) {
    return {
      ok: false,
      error: "Please upload a JPEG, PNG, WebP, or HEIC photo.",
    };
  }

  const lowerName = (fileName ?? "").trim().toLowerCase();
  if (lowerName.endsWith(".heif")) return { ok: true, mimeType: "image/heif" };
  if (lowerName.endsWith(".heic")) return { ok: true, mimeType: "image/heic" };
  if (lowerName.endsWith(".png")) return { ok: true, mimeType: "image/png" };
  if (lowerName.endsWith(".webp")) return { ok: true, mimeType: "image/webp" };

  return { ok: true, mimeType: "image/jpeg" };
}

/**
 * Parses EITHER multipart/form-data (preferred: `image` Blob/File + optional fields)
 * OR JSON (`imageBase64` + `mimeType`) into a validated base64 image + normalized MIME.
 */
export async function extractUploadedImagePayload(request: Request): Promise<
  | {
      ok: true;
      base64Data: string;
      mimeType: string;
      approxBytes: number;
      fields: Record<string, string>;
    }
  | { ok: false; response: NextResponse }
> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const fields: Record<string, string> = {};

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Could not parse uploaded photo form data." },
          { status: 400 }
        ),
      };
    }

    const file = formData.get("image");
    if (!(file instanceof Blob) || file.size === 0) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Please choose a photo to scan." },
          { status: 400 }
        ),
      };
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Image exceeds maximum allowed size of 4 MB." },
          { status: 413 }
        ),
      };
    }

    const fileName = file instanceof File ? file.name : null;
    const mimeRes = normalizeImageMimeType(file.type, fileName);
    if (!mimeRes.ok) {
      return {
        ok: false,
        response: NextResponse.json({ error: mimeRes.error }, { status: 400 }),
      };
    }

    for (const [key, value] of formData.entries()) {
      if (typeof value === "string") {
        fields[key] = value;
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    return {
      ok: true,
      base64Data: buffer.toString("base64"),
      mimeType: mimeRes.mimeType,
      approxBytes: file.size,
      fields,
    };
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body !== "object") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid image upload request." },
        { status: 400 }
      ),
    };
  }

  const rawBase64 = body.imageBase64;
  let dataUrlMime: string | null = null;
  if (typeof rawBase64 === "string") {
    const prefixMatch = rawBase64.match(/^data:([^;]+);base64,/i);
    if (prefixMatch?.[1]) {
      dataUrlMime = prefixMatch[1];
    }
  }

  const imgCheck = validateBase64ImagePayload(rawBase64);
  if (!imgCheck.ok) return imgCheck;

  const mimeRes = normalizeImageMimeType(
    typeof body.mimeType === "string" && body.mimeType.trim().length > 0
      ? body.mimeType
      : dataUrlMime,
    typeof body.fileName === "string" ? body.fileName : null
  );
  if (!mimeRes.ok) {
    return {
      ok: false,
      response: NextResponse.json({ error: mimeRes.error }, { status: 400 }),
    };
  }

  for (const [key, value] of Object.entries(body)) {
    if (key !== "imageBase64" && typeof value === "string") {
      fields[key] = value;
    }
  }

  return {
    ok: true,
    base64Data: imgCheck.data,
    mimeType: mimeRes.mimeType,
    approxBytes: Math.ceil((imgCheck.data.length * 3) / 4),
    fields,
  };
}

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();

/**
 * Lightweight per-user in-memory sliding-window rate limiter.
 * Returns a 429 NextResponse if exceeded, else null.
 */
export function checkRateLimit(
  userId: string,
  routeKey: string,
  maxRequests = 30,
  windowMs = 60_000
): NextResponse | null {
  const now = Date.now();
  const bucketKey = `${routeKey}:${userId}`;
  const bucket = rateBuckets.get(bucketKey) ?? { timestamps: [] };

  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);
  if (bucket.timestamps.length >= maxRequests) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few seconds and try again." },
      { status: 429 }
    );
  }

  bucket.timestamps.push(now);
  rateBuckets.set(bucketKey, bucket);

  // Prevent unbounded map growth across long-lived processes
  if (rateBuckets.size > 5000) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey) rateBuckets.delete(oldestKey);
  }

  return null;
}

/**
 * Rejects base64 image payloads larger than 4 MB.
 */
export function validateBase64ImagePayload(
  rawBase64: unknown
): { ok: true; data: string } | { ok: false; response: NextResponse } {
  if (typeof rawBase64 !== "string" || rawBase64.trim().length === 0) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Missing image payload." },
        { status: 400 }
      ),
    };
  }

  const stripped = rawBase64.replace(/^data:[^;]+;base64,/, "");
  const approxBytes = Math.ceil((stripped.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Image exceeds maximum allowed size of 4 MB." },
        { status: 413 }
      ),
    };
  }

  return { ok: true, data: stripped };
}

export function validateFiniteNumber(
  raw: unknown,
  min: number,
  max: number
): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    return null;
  }
  return num;
}
