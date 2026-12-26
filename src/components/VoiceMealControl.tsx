"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Check,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OfflineMealLog } from "@/lib/db";
import { saveMealOfflineFirst } from "@/lib/sync";
import { scaleLoggedMeal } from "@/lib/mealScaling";
import { parseVoiceMealDeterministic } from "@/lib/voiceFallbackParser";
import {
  contributeFoodToCommunityDb,
  verifyFoodViaApi,
} from "@/lib/communityFoods";
import { safeUUID } from "@/lib/uuid";
import type { MealSlot } from "@/components/FoodSearchModal";

export interface ParsedVoiceMealItem {
  name: string;
  quantity_label: string;
  meal_slot: MealSlot;
  estimated_grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  trust_badge?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

interface VoiceMealControlProps {
  supabase: SupabaseClient;
  userId: string;
  logDate: string;
  defaultSlot?: MealSlot;
  onMealsAdded: (saved: OfflineMealLog[]) => void;
  onUseInComposer?: (transcript: string) => void;
  compactButtonClassName?: string;
  hideTrigger?: boolean;
  externalOpen?: boolean;
  onExternalClose?: () => void;
  triggerLabel?: string;
}

export function VoiceMealControl({
  supabase,
  userId,
  logDate,
  defaultSlot = "lunch",
  onMealsAdded,
  onUseInComposer,
  compactButtonClassName,
  hideTrigger = false,
  externalOpen,
  onExternalClose,
  triggerLabel,
}: VoiceMealControlProps) {
  const supported = useSyncExternalStore(
    () => () => {},
    () => getSpeechRecognitionCtor() !== null,
    () => false
  );
  const [lang, setLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [modalOpen, setModalOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [parsing, setParsing] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [detectedItems, setDetectedItems] = useState<ParsedVoiceMealItem[]>([]);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef("");

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  async function parseTranscript(text: string) {
    const clean = text.trim();
    if (!clean) {
      setErrorMsg("Speak or type what you ate first.");
      return;
    }
    setParsing(true);
    setErrorMsg(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15_000);

    try {
      const res = await fetch("/api/voice-meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ transcript: clean, defaultSlot }),
      });
      const data = (await res.json()) as {
        items?: ParsedVoiceMealItem[];
        error?: string;
      };
      if (!res.ok || !data.items || data.items.length === 0) {
        const localFallback = parseVoiceMealDeterministic(clean, defaultSlot);
        if (localFallback.length > 0) {
          setDetectedItems(localFallback);
          return;
        }
        setErrorMsg(
          data.error ||
            "No foods recognized. Try e.g. '2 roti aur 1 katori dal' or '5 eggs and 4 bread'."
        );
        return;
      }
      setDetectedItems(data.items);
    } catch (err) {
      const localFallback = parseVoiceMealDeterministic(clean, defaultSlot);
      if (localFallback.length > 0) {
        setDetectedItems(localFallback);
        return;
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        setErrorMsg(
          "Voice detection timed out after 15s. Please try again or shorten your sentence."
        );
      } else {
        setErrorMsg("Could not parse voice meal. Please check connection and retry.");
      }
    } finally {
      clearTimeout(timeoutId);
      setParsing(false);
    }
  }

  function startListening(targetLang: "en-IN" | "hi-IN" = lang) {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }

    setErrorMsg(null);
    setDetectedItems([]);
    setTranscript("");
    transcriptRef.current = "";

    const rec = new Ctor();
    rec.lang = targetLang;
    rec.continuous = false;
    rec.interimResults = true;

    rec.onresult = (ev) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const part = (res?.[0]?.transcript || "").trim();
        if (!part) continue;
        if (res.isFinal) {
          finalChunk += `${part} `;
        } else {
          interimChunk += `${part} `;
        }
      }
      const combined = `${finalChunk}${interimChunk}`.trim();
      if (combined) {
        transcriptRef.current = combined;
        setTranscript(combined);
      }
    };

    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setErrorMsg(
          "Microphone permission blocked. Enable mic access in browser settings or type your meal below."
        );
      } else if (ev.error === "no-speech") {
        setErrorMsg(
          "No speech detected. Tap Speak Again or type your meal below."
        );
      } else if (ev.error === "audio-capture") {
        setErrorMsg(
          "No microphone detected on this device. Type your meal below instead."
        );
      } else if (ev.error !== "aborted") {
        setErrorMsg(
          "Could not capture speech cleanly. Tap Speak Again or edit below."
        );
      }
    };

    rec.onend = () => {
      setListening(false);
      if (transcriptRef.current.trim()) {
        void parseTranscript(transcriptRef.current);
      }
    };

    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      setErrorMsg("Unable to start microphone.");
    }
  }

  function stopListening() {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  }

  function handleOpen() {
    setModalOpen(true);
    setDetectedItems([]);
    setErrorMsg(
      supported
        ? null
        : "Browser voice input is unavailable here — type your meal below and tap Find Foods."
    );
    if (supported) {
      startListening(lang);
    }
  }

  function handleClose() {
    stopListening();
    setModalOpen(false);
    onExternalClose?.();
  }

  async function handleConfirmAll() {
    if (detectedItems.length === 0) return;
    setSavingAll(true);
    try {
      const savedList: OfflineMealLog[] = [];
      for (const item of detectedItems) {
        const verified = await verifyFoodViaApi({
          name: item.name,
          serving_label: item.quantity_label,
          serving_g: item.estimated_grams,
          kcal: Math.round(item.calories),
          protein_g: Number(item.protein_g),
          carbs_g: Number(item.carbs_g),
          fat_g: Number(item.fat_g),
        });

        const saved = await saveMealOfflineFirst(supabase, {
          id: safeUUID(),
          user_id: userId,
          log_date: logDate,
          meal_slot: item.meal_slot,
          food_name: verified.name,
          quantity_label: verified.serving_label,
          kcal: verified.kcal,
          protein_g: verified.protein_g,
          carbs_g: verified.carbs_g,
          fat_g: verified.fat_g,
          trust_badge: "ai_grounded",
          created_at: new Date().toISOString(),
        });
        savedList.push(saved);

        void contributeFoodToCommunityDb({
          name: verified.name,
          serving_label: verified.serving_label,
          serving_grams: verified.serving_g,
          kcal: verified.kcal,
          protein_g: verified.protein_g,
          carbs_g: verified.carbs_g,
          fat_g: verified.fat_g,
        });
      }
      onMealsAdded(savedList);
      handleClose();
    } finally {
      setSavingAll(false);
    }
  }

  const isOpen = externalOpen !== undefined ? externalOpen : modalOpen;

  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          onClick={handleOpen}
          title={
            supported
              ? "Voice Add (English / Hindi / Hinglish)"
              : "Voice unavailable — click to type meal"
          }
          aria-label={triggerLabel || "Voice add food"}
          className={
            triggerLabel
              ? compactButtonClassName ||
                "flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
              : compactButtonClassName ||
                "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
          }
        >
          {supported ? (
            <Mic className="h-4 w-4 text-[var(--accent)]" />
          ) : (
            <MicOff className="h-4 w-4 text-[var(--accent)]" />
          )}
          {triggerLabel && <span>{triggerLabel}</span>}
        </button>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 pb-6 sm:items-center sm:p-4"
          onClick={handleClose}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="voice-meal-title"
            className="dm-card no-scrollbar max-h-[90svh] w-full max-w-lg overflow-y-auto p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
                  Hindi · Hinglish · English
                </p>
                <h2
                  id="voice-meal-title"
                  className="mt-0.5 text-lg font-semibold"
                >
                  Voice-to-Add Meal
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] p-0.5 text-[11px] font-semibold">
                  {(["en-IN", "hi-IN"] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setLang(code);
                        if (listening) {
                          startListening(code);
                        }
                      }}
                      className={`rounded-full px-2.5 py-1 transition-colors ${
                        lang === code
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {code === "en-IN" ? "EN-IN" : "HI"}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close voice dialog"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-full ${
                      listening
                        ? "animate-pulse bg-[var(--coral)] text-white"
                        : "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--accent)]"
                    }`}
                  >
                    <Mic className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold">
                      {listening
                        ? `Listening (${lang === "en-IN" ? "EN-IN" : "HI"})...`
                        : "Speak or edit transcript"}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Try: &ldquo;2 roti aur 1 katori dal lunch mein&rdquo;
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!supported && !listening}
                  onClick={() =>
                    listening ? stopListening() : startListening(lang)
                  }
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                    listening
                      ? "bg-[var(--coral)] text-white"
                      : "border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--accent)]"
                  }`}
                >
                  {listening ? "Stop" : supported ? "Speak Again" : "Mic Off"}
                </button>
              </div>

              <textarea
                rows={2}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Spoken food description appears here..."
                className="mt-3 w-full rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                {onUseInComposer && transcript.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      onUseInComposer(transcript.trim());
                      handleClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
                  >
                    <Send className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Ask Coach Instead</span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  disabled={parsing || !transcript.trim()}
                  onClick={() => void parseTranscript(transcript)}
                  className="dm-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                >
                  {parsing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>{parsing ? "Detecting Foods..." : "Find Foods"}</span>
                </button>
              </div>
            </div>

            {errorMsg && (
              <p className="mt-3 rounded-xl border border-[var(--coral)] bg-[var(--bg-page)] px-3.5 py-2 text-xs text-[var(--coral)]">
                {errorMsg}
              </p>
            )}

            {detectedItems.length > 0 && (
              <div className="mt-4 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Detected Foods ({detectedItems.length})
                </p>

                <ul className="divide-y divide-[var(--border-card)] rounded-2xl border border-[var(--border-card)] bg-[var(--bg-page)] px-3.5">
                  {detectedItems.map((item, idx) => (
                    <li
                      key={`${item.name}-${idx}`}
                      className="flex items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {item.name}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {item.quantity_label} · {Math.round(item.calories)}{" "}
                          kcal · {item.protein_g}g Protein · {item.carbs_g}g
                          Carbs · {item.fat_g}g Fat
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="inline-flex items-center rounded-lg border border-[var(--border-card)] bg-[var(--bg-card)]">
                          <button
                            type="button"
                            onClick={() => {
                              const res = scaleLoggedMeal(
                                {
                                  quantity_label: item.quantity_label,
                                  kcal: item.calories,
                                  protein_g: item.protein_g,
                                  carbs_g: item.carbs_g,
                                  fat_g: item.fat_g,
                                },
                                -1
                              );
                              if (res.action === "delete") {
                                setDetectedItems((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                );
                              } else {
                                const u = res.updatedMeal;
                                setDetectedItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          quantity_label:
                                            u.quantity_label || row.quantity_label,
                                          calories: u.kcal,
                                          protein_g: u.protein_g,
                                          carbs_g: u.carbs_g,
                                          fat_g: u.fat_g,
                                        }
                                      : row
                                  )
                                );
                              }
                            }}
                            aria-label={`Decrease ${item.name}`}
                            className="px-1.5 py-1 text-[var(--text-muted)] hover:text-[var(--coral)]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const res = scaleLoggedMeal(
                                {
                                  quantity_label: item.quantity_label,
                                  kcal: item.calories,
                                  protein_g: item.protein_g,
                                  carbs_g: item.carbs_g,
                                  fat_g: item.fat_g,
                                },
                                1
                              );
                              if (res.action === "update") {
                                const u = res.updatedMeal;
                                setDetectedItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          quantity_label:
                                            u.quantity_label || row.quantity_label,
                                          calories: u.kcal,
                                          protein_g: u.protein_g,
                                          carbs_g: u.carbs_g,
                                          fat_g: u.fat_g,
                                        }
                                      : row
                                  )
                                );
                              }
                            }}
                            aria-label={`Increase ${item.name}`}
                            className="border-l border-[var(--border-card)] px-1.5 py-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <select
                          aria-label={`Meal slot for ${item.name}`}
                          value={item.meal_slot}
                          onChange={(e) => {
                            const nextSlot = e.target.value as MealSlot;
                            setDetectedItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, meal_slot: nextSlot } : row
                              )
                            );
                          }}
                          className="rounded-lg border border-[var(--border-card)] bg-[var(--bg-card)] px-2 py-1 text-[11px] font-medium capitalize text-[var(--text-primary)]"
                        >
                          <option value="breakfast">Breakfast</option>
                          <option value="lunch">Lunch</option>
                          <option value="snack">Snack</option>
                          <option value="dinner">Dinner</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setDetectedItems((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          aria-label={`Remove ${item.name}`}
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--coral)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  disabled={savingAll}
                  onClick={() => void handleConfirmAll()}
                  className="dm-btn-primary flex w-full items-center justify-center gap-1.5 rounded-2xl py-3 text-xs"
                >
                  {savingAll ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>
                    {savingAll
                      ? "Adding..."
                      : `Confirm & Add All (${detectedItems.length})`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
