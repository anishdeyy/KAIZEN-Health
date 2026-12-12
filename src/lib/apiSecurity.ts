import { NextResponse } from "next/server";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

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
