"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Droplets,
  Loader2,
  Plus,
  Send,
  SquarePen,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BottomNav } from "@/components/BottomNav";
import { HealthyTipLoader } from "@/components/HealthyTipLoader";
import { VoiceMealControl } from "@/components/VoiceMealControl";
import { KaizenLogo } from "@/components/KaizenLogo";
import { useUserSession } from "@/components/UserSessionProvider";
import type { DietType } from "@/lib/nutrition";
import { getDb, type OfflineMealLog } from "@/lib/db";
import { flushOfflineQueue, saveMealOfflineFirst } from "@/lib/sync";
import { safeUUID } from "@/lib/uuid";
import { formatAiErrorMessage } from "@/lib/aiError";

type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

interface CoachLoggedMeal {
  id: string;
  user_id: string;
  log_date: string;
  meal_slot: MealSlot;
  food_name: string;
  quantity_label: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  trust_badge: string;
  created_at: string;
}

interface CoachSuggestedMeal {
  meal_slot: MealSlot;
  name: string;
  serving_label: string;
  estimated_grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface CoachChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
  imagePreview?: string;
  loggedMeals?: CoachLoggedMeal[];
  loggedWaterMl?: number;
  suggestedMeals?: CoachSuggestedMeal[];
}

interface CoachChatProps {
  userId: string;
  firstName: string;
  todayDate: string;
  dietType: DietType;
  todayStatus: {
    consumedKcal: number;
    effectiveBudget: number;
    remainingKcal: number;
    remainingProteinG: number;
    steps: number;
  };
  initialMessages: CoachChatMessage[];
  initialPrompt?: string;
}

async function compressCoachImage(file: File): Promise<{
  base64: string;
  mimeType: string;
  previewUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 960;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        const base64 = dataUrl.split(",")[1] || "";
        resolve({ base64, mimeType: "image/jpeg", previewUrl: dataUrl });
      };
      img.onerror = () => reject(new Error("Invalid image"));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[var(--bg-elevated)] px-1 py-0.5 font-mono text-xs"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function MarkdownMessage({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);

  return (
    <div className="space-y-2 text-[15px] leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }

        if (/^[-*•]\s+/.test(trimmed)) {
          const itemText = trimmed.replace(/^[-*•]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
              <span>{renderInlineFormatting(itemText)}</span>
            </div>
          );
        }

        const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="shrink-0 font-semibold text-[var(--accent)]">
                {numMatch[1]}
              </span>
              <span>{renderInlineFormatting(numMatch[2])}</span>
            </div>
          );
        }

        if (/^#{1,3}\s+/.test(trimmed)) {
          return (
            <p key={idx} className="pt-1 font-semibold">
              {renderInlineFormatting(trimmed.replace(/^#{1,3}\s+/, ""))}
            </p>
          );
        }

        return <p key={idx}>{renderInlineFormatting(trimmed)}</p>;
      })}
    </div>
  );
}

const DIET_LABELS: Record<DietType, string> = {
  veg: "Vegetarian",
  egg: "Eggetarian",
  non_veg: "Non-Vegetarian",
};

export function CoachChat({
  userId,
  firstName,
  todayDate,
  dietType,
  todayStatus,
  initialMessages,
  initialPrompt = "",
}: CoachChatProps) {
  const supabase = useMemo(() => createClient(), []);
  const { setTabCache } = useUserSession();

  const [messages, setMessages] = useState<CoachChatMessage[]>(initialMessages);
  const [liveStatus, setLiveStatus] = useState(todayStatus);
  const [input, setInput] = useState(initialPrompt);
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [loggingSuggestionKey, setLoggingSuggestionKey] = useState<
    string | null
  >(null);
  const [loggedSuggestionKeys, setLoggedSuggestionKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isOverBudget = liveStatus.remainingKcal < 0;

  const starterChips = [
    "What should I eat next to hit my protein?",
    isOverBudget
      ? "I went over calories today—how do I recover?"
      : "How am I pacing against my goal today?",
    "High-protein Indian snack under 250 kcal",
  ];

  useEffect(() => {
    setTabCache("coach", {
      userId,
      firstName,
      todayDate,
      dietType,
      todayStatus: liveStatus,
      initialMessages: messages.slice(-20),
    });
  }, [
    userId,
    firstName,
    todayDate,
    dietType,
    liveStatus,
    messages,
    setTabCache,
  ]);

  useEffect(() => {
    void flushOfflineQueue(supabase, userId);
  }, [supabase, userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  useEffect(() => {
    if (initialPrompt) {
      textareaRef.current?.focus();
    }
  }, [initialPrompt]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressCoachImage(file);
      setAttachedImage(compressed);
    } catch {
      setErrorMsg("Could not process image. Please try another photo.");
    } finally {
      e.target.value = "";
    }
  }

  async function syncCoachMetaToDexie(meta: {
    loggedMeals?: CoachLoggedMeal[];
    loggedWaterMl?: number;
    newTodayWaterMl?: number;
  }) {
    const db = getDb();
    if (meta.loggedMeals && meta.loggedMeals.length > 0) {
      let addedKcal = 0;
      let addedProtein = 0;
      for (const m of meta.loggedMeals) {
        addedKcal += Number(m.kcal || 0);
        addedProtein += Number(m.protein_g || 0);
        if (db) {
          const offlineMeal: OfflineMealLog = {
            id: m.id,
            user_id: m.user_id,
            log_date: m.log_date,
            meal_slot: m.meal_slot,
            food_name: m.food_name,
            quantity_label: m.quantity_label,
            kcal: m.kcal,
            protein_g: m.protein_g,
            carbs_g: m.carbs_g,
            fat_g: m.fat_g,
            trust_badge: m.trust_badge,
            created_at: m.created_at,
            synced: 1,
            deleted: 0,
          };
          await db.meal_logs.put(offlineMeal);
        }
      }
      setLiveStatus((prev) => ({
        ...prev,
        consumedKcal: prev.consumedKcal + Math.round(addedKcal),
        remainingKcal: prev.remainingKcal - Math.round(addedKcal),
        remainingProteinG: Math.max(
          0,
          prev.remainingProteinG - Math.round(addedProtein)
        ),
      }));
    }

    if (meta.newTodayWaterMl && meta.newTodayWaterMl > 0 && db) {
      const existing = await db.step_logs
        .where("[user_id+log_date]")
        .equals([userId, todayDate])
        .first();
      if (existing) {
        await db.step_logs.update(existing.id, {
          water_ml: meta.newTodayWaterMl,
          synced: 1,
        });
      }
    }
  }

  async function handleAddSuggestedMeal(
    msgId: string,
    idx: number,
    meal: CoachSuggestedMeal
  ) {
    const key = `${msgId}-${idx}`;
    if (loggedSuggestionKeys.has(key)) return;
    setLoggingSuggestionKey(key);
    try {
      await saveMealOfflineFirst(supabase, {
        id: safeUUID(),
        user_id: userId,
        log_date: todayDate,
        meal_slot: meal.meal_slot,
        food_name: meal.name,
        quantity_label: meal.serving_label,
        kcal: meal.kcal,
        protein_g: meal.protein_g,
        carbs_g: meal.carbs_g,
        fat_g: meal.fat_g,
        trust_badge: "ai_estimate",
        created_at: new Date().toISOString(),
      });
      setLoggedSuggestionKeys((prev) => new Set(prev).add(key));
      setLiveStatus((prev) => ({
        ...prev,
        consumedKcal: prev.consumedKcal + Math.round(meal.kcal),
        remainingKcal: prev.remainingKcal - Math.round(meal.kcal),
        remainingProteinG: Math.max(
          0,
          prev.remainingProteinG - Math.round(meal.protein_g)
        ),
      }));
    } finally {
      setLoggingSuggestionKey(null);
    }
  }

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if ((!trimmed && !attachedImage) || streaming) return;

    const currentImage = attachedImage;
    setErrorMsg(null);
    setInput("");
    setAttachedImage(null);

    const userMsg: CoachChatMessage = {
      id: safeUUID(),
      role: "user",
      content: trimmed || "Analyze this food photo and its macros.",
      imagePreview: currentImage?.previewUrl,
    };
    const assistantId = safeUUID();
    const assistantPlaceholder: CoachChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setStreaming(true);

    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          imageBase64: currentImage?.base64,
          mimeType: currentImage?.mimeType,
        }),
      });

      if (!res.ok || !res.body) {
        let errText = "Unable to reach AI Coach.";
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) {
            errText = formatAiErrorMessage(
              new Error(data.error),
              "Unable to reach AI Coach."
            );
          }
        } catch {
          // ignore
        }
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        setErrorMsg(errText);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });

        const marker = "[[COACH_META]]";
        const markerIdx = accumulated.indexOf(marker);
        if (markerIdx !== -1) {
          const cleanText = accumulated.slice(0, markerIdx).trim();
          const rawMeta = accumulated.slice(markerIdx + marker.length).trim();
          try {
            const parsedMeta = JSON.parse(rawMeta) as {
              loggedMeals?: CoachLoggedMeal[];
              loggedWaterMl?: number;
              newTodayWaterMl?: number;
              suggestedMeals?: CoachSuggestedMeal[];
            };
            await syncCoachMetaToDexie(parsedMeta);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: cleanText,
                      loggedMeals: parsedMeta.loggedMeals,
                      loggedWaterMl: parsedMeta.loggedWaterMl,
                      suggestedMeals: parsedMeta.suggestedMeals,
                    }
                  : m
              )
            );
          } catch {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: cleanText } : m
              )
            );
          }
        } else {
          const snapshot = accumulated;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: snapshot } : m
            )
          );
        }
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      setErrorMsg("Connection interrupted. Please try again.");
    } finally {
      setStreaming(false);
    }
  }

  async function handleClearChat() {
    if (streaming || clearing) return;
    setClearing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/coach", { method: "DELETE" });
      if (!res.ok) {
        setErrorMsg("Could not start a new chat.");
        return;
      }
      setMessages([]);
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Minimal Sticky Top Bar (h-14) */}
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--border-card)] bg-[var(--bg-page)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-3xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <KaizenLogo size="sm" showWordmark={false} />
            <span className="truncate text-sm font-semibold tracking-tight sm:text-base">
              <span className="text-[var(--accent)]">KAIZEN</span> Coach
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                isOverBudget
                  ? "border-[var(--coral)]/50 text-[var(--coral)]"
                  : "border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-primary)]"
              }`}
            >
              {isOverBudget
                ? `${Math.abs(liveStatus.remainingKcal)} kcal over`
                : `${liveStatus.remainingKcal} kcal`}{" "}
              · {liveStatus.remainingProteinG}g P
            </span>

            <ThemeToggle />

            {messages.length > 0 && (
              <button
                type="button"
                disabled={clearing || streaming}
                onClick={() => void handleClearChat()}
                title="New Chat"
                aria-label="New chat"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
              >
                <SquarePen className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Full-Height Scrollable Message Thread */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-4 pb-44 sm:px-6">
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-[var(--coral)] bg-[var(--bg-card)] px-4 py-2.5 text-xs text-[var(--coral)]"
          >
            {errorMsg}
          </div>
        )}

        {messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center justify-center py-8 text-center">
            <KaizenLogo size="md" showWordmark={false} />
            <h1 className="mt-5 text-2xl font-semibold tracking-tight sm:text-3xl">
              Hey <span className="text-[var(--accent)]">{firstName}</span>,
              what are we fueling today?
            </h1>
            <p className="mt-2 max-w-md text-xs text-[var(--text-muted)]">
              {DIET_LABELS[dietType]} nutrition &amp; training coach. Snap a meal
              photo, speak in Hindi/English, or ask for meal ideas.
            </p>

            <div className="mt-6 flex w-full max-w-xl flex-wrap items-center justify-center gap-2">
              {starterChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={streaming}
                  onClick={() => void sendPrompt(chip)}
                  className="rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-3xl bg-[var(--bg-elevated)] px-4 py-3 text-[var(--text-primary)] sm:max-w-[75%] sm:px-5">
                    {m.imagePreview && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={m.imagePreview}
                        alt="Uploaded food"
                        className="mb-2 max-h-48 rounded-2xl object-cover"
                      />
                    )}
                    <p className="text-[15px] leading-relaxed">{m.content}</p>
                  </div>
                </div>
              ) : (
                <div key={m.id} className="flex justify-start">
                  <div className="w-full max-w-2xl space-y-3">
                    {m.content ? (
                      <MarkdownMessage content={m.content} />
                    ) : (
                      <HealthyTipLoader compact label="Coach is thinking..." />
                    )}

                    {/* Server-Confirmed Added Meals */}
                    {m.loggedMeals && m.loggedMeals.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {m.loggedMeals.map((lm) => (
                          <div
                            key={lm.id}
                            className="inline-flex items-center gap-2 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--accent)]"
                          >
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span>
                              Added to{" "}
                              <span className="capitalize">{lm.meal_slot}</span>{" "}
                              · {lm.food_name} ({Math.round(lm.kcal)} kcal ·{" "}
                              {Math.round(lm.protein_g)}g Protein)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Server-Confirmed Added Water */}
                    {m.loggedWaterMl && m.loggedWaterMl > 0 ? (
                      <div className="inline-flex items-center gap-2 rounded-2xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-400">
                        <Droplets className="h-4 w-4 shrink-0" />
                        <span>
                          Added +{m.loggedWaterMl} ml Water to Hydration
                        </span>
                      </div>
                    ) : null}

                    {/* 1-Tap Add Buttons for Suggested Meals */}
                    {m.suggestedMeals && m.suggestedMeals.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {m.suggestedMeals.map((sm, idx) => {
                          const key = `${m.id}-${idx}`;
                          const isDone = loggedSuggestionKeys.has(key);
                          const isBusy = loggingSuggestionKey === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={isDone || isBusy}
                              onClick={() =>
                                void handleAddSuggestedMeal(m.id, idx, sm)
                              }
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                isDone
                                  ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                                  : "border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--accent)]"
                              }`}
                            >
                              {isDone ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : (
                                <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
                              )}
                              <span>
                                {isDone
                                  ? `Added ${sm.name}`
                                  : `Add to ${sm.meal_slot}: ${sm.name} (${sm.kcal} kcal · ${sm.protein_g}g Protein)`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {/* Sleek Floating Pill Composer Docked Cleanly Above BottomNav */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[76px] z-30 px-3 sm:bottom-[72px] sm:px-6">
        <div className="pointer-events-auto mx-auto max-w-3xl">
          {attachedImage && (
            <div className="mb-2 inline-flex items-center gap-2 rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-2 shadow-lg">
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={attachedImage.previewUrl}
                  alt="Attachment preview"
                  className="h-12 w-12 rounded-xl object-cover"
                />
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  aria-label="Remove attached image"
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--coral)] text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <span className="pr-2 text-xs text-[var(--text-muted)]">
                Photo attached
              </span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt(input);
            }}
            className="flex items-end gap-1.5 rounded-3xl border border-[var(--border-card)] bg-[var(--bg-card)]/95 p-1.5 shadow-xl backdrop-blur-md"
          >
            <label
              title="Attach meal photo"
              aria-label="Attach meal photo"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--accent)]"
            >
              <Plus className="h-5 w-5" />
              <input
                type="file"
                accept="image/*"
                disabled={streaming}
                onChange={(e) => void handleFileSelect(e)}
                className="sr-only"
              />
            </label>

            <VoiceMealControl
              supabase={supabase}
              userId={userId}
              logDate={todayDate}
              defaultSlot="lunch"
              compactButtonClassName="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--accent)]"
              onUseInComposer={(spoken) => setInput(spoken)}
              onMealsAdded={(added) => {
                const totalKcal = added.reduce(
                  (s, m) => s + Number(m.kcal || 0),
                  0
                );
                const totalProt = added.reduce(
                  (s, m) => s + Number(m.protein_g || 0),
                  0
                );
                setLiveStatus((prev) => ({
                  ...prev,
                  consumedKcal: prev.consumedKcal + Math.round(totalKcal),
                  remainingKcal: prev.remainingKcal - Math.round(totalKcal),
                  remainingProteinG: Math.max(
                    0,
                    prev.remainingProteinG - Math.round(totalProt)
                  ),
                }));
                setMessages((prev) => [
                  ...prev,
                  {
                    id: safeUUID(),
                    role: "assistant",
                    content: `Added ${added.length} voice meal item(s) to today's diary.`,
                    loggedMeals: added.map((m) => ({
                      id: m.id,
                      user_id: m.user_id,
                      log_date: m.log_date,
                      meal_slot: m.meal_slot,
                      food_name: m.food_name,
                      quantity_label: m.quantity_label || "1 serving",
                      kcal: m.kcal,
                      protein_g: m.protein_g,
                      carbs_g: m.carbs_g,
                      fat_g: m.fat_g,
                      trust_badge: m.trust_badge || "ai_grounded",
                      created_at: m.created_at || new Date().toISOString(),
                    })),
                  },
                ]);
              }}
            />

            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt(input);
                }
              }}
              disabled={streaming}
              placeholder="Ask Coach or add food..."
              className="no-scrollbar max-h-[120px] min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            <button
              type="submit"
              disabled={streaming || (!input.trim() && !attachedImage)}
              aria-label="Send message"
              className="dm-btn-primary inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
            >
              {streaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
