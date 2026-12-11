/**
 * Converts raw Gemini SDK / JSON error payloads into concise, user-safe text.
 * Never exposes raw JSON error strings to the UI.
 */
export function formatAiErrorMessage(
  err: unknown,
  fallback = "AI service is temporarily unavailable. Please try again."
): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();

  if (lower.includes("429") || lower.includes("quota") || lower.includes("rate")) {
    return "AI rate limit reached. Please wait a few seconds and try again.";
  }
  if (lower.includes("404") || lower.includes("not found")) {
    return "Selected AI model is unavailable right now. Please try again.";
  }
  if (lower.includes("503") || lower.includes("unavailable") || lower.includes("overload")) {
    return "AI service is temporarily busy. Please retry in a moment.";
  }
  if (lower.includes("api key") || lower.includes("unauthorized") || lower.includes("permission")) {
    return "AI service authentication error. Check server configuration.";
  }

  // Strip JSON objects if an unknown SDK error still returned JSON text
  if (raw.trim().startsWith("{") || raw.includes('"error"')) {
    return fallback;
  }

  return raw.length > 0 && raw.length <= 140 ? raw : fallback;
}
