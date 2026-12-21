import { NextResponse } from "next/server";
import { HumanMessage } from "@langchain/core/messages";
import { createClient } from "@/lib/supabase/server";
import { runCoachGraph } from "@/lib/coachGraph";
import { getCoachChatModel } from "@/lib/llmProvider";
import { formatAiErrorMessage } from "@/lib/aiError";
import {
  checkRateLimit,
  validateBase64ImagePayload,
} from "@/lib/apiSecurity";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "coach", 25, 60_000);
    if (rateLimited) return rateLimited;

    if (!process.env.GEMINI_API_KEY && !process.env.VLLM_BASE_URL) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 500 }
      );
    }

    const body = (await request.json()) as {
      message?: string;
      imageBase64?: string;
      mimeType?: string;
    };
    const rawMsg = (body.message || "").trim();
    if (rawMsg.length > 2000) {
      return NextResponse.json(
        { error: "Message is too long (max 2000 characters)." },
        { status: 400 }
      );
    }

    let imageBase64: string | null = null;
    if (typeof body.imageBase64 === "string" && body.imageBase64.length > 0) {
      const imgCheck = validateBase64ImagePayload(body.imageBase64);
      if (!imgCheck.ok) return imgCheck.response;
      imageBase64 = imgCheck.data;
    }

    const mimeType =
      typeof body.mimeType === "string" && body.mimeType.startsWith("image/")
        ? body.mimeType
        : "image/jpeg";

    const userMessage =
      rawMsg || (imageBase64 ? "Identify this food photo and its macros." : "");
    if (!userMessage) {
      return NextResponse.json(
        { error: "Message cannot be empty." },
        { status: 400 }
      );
    }

    const result = await runCoachGraph({
      supabase,
      userId: user.id,
      userEmail: user.email ?? "",
      userMessage,
      imageBase64,
      mimeType,
    });

    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode ?? 400 }
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        if (result.reply) {
          controller.enqueue(encoder.encode(result.reply));
        }
        if (
          result.loggedMeals.length > 0 ||
          result.savedCustomFoods.length > 0 ||
          result.savedGlobalFoods.length > 0 ||
          result.loggedWaterMl > 0 ||
          result.suggestedMeals.length > 0
        ) {
          const metaPayload = JSON.stringify({
            loggedMeals: result.loggedMeals,
            savedCustomFoods: result.savedCustomFoods,
            savedGlobalFood: result.savedGlobalFoods[0] ?? null,
            savedGlobalFoods: result.savedGlobalFoods,
            loggedWaterMl: result.loggedWaterMl,
            newTodayWaterMl: result.newTodayWaterMl,
            suggestedMeals: result.suggestedMeals,
          });
          controller.enqueue(
            encoder.encode(`\n\n[[COACH_META]]${metaPayload}`)
          );
        }
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Coach-Engine": "langgraph",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: formatAiErrorMessage(
          err,
          "Unable to reach AI Coach right now. Please try again."
        ),
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Grab active chat messages before archiving so we can fold them into user_memory
    const [activeRes, memoryRes] = await Promise.all([
      supabase
        .from("chat_messages")
        .select("role, content")
        .eq("user_id", user.id)
        .eq("is_archived", false)
        .order("created_at", { ascending: true })
        .limit(20),
      supabase
        .from("user_memory")
        .select("summary")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    const { error } = await supabase
      .from("chat_messages")
      .update({ is_archived: true })
      .eq("user_id", user.id)
      .eq("is_archived", false);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const activeMsgs = activeRes.data ?? [];
    if (
      activeMsgs.length > 0 &&
      (process.env.GEMINI_API_KEY || process.env.VLLM_BASE_URL)
    ) {
      const existingSummary = memoryRes.data?.summary || "";
      const transcript = activeMsgs
        .map((m) => `${m.role}: ${m.content.slice(0, 220)}`)
        .join("\n");

      try {
        const model = getCoachChatModel({ hasImage: false });
        const memRes = await model.invoke([
          new HumanMessage(
            `Update this user's long-term nutrition memory (max 4 concise sentences) using the newly archived chat:\nExisting memory: ${existingSummary}\nArchived chat:\n${transcript}`
          ),
        ]);
        const newSummary =
          typeof memRes.content === "string" ? memRes.content.trim() : "";
        if (newSummary) {
          await supabase.from("user_memory").upsert(
            {
              user_id: user.id,
              summary: newSummary,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          );
        }
      } catch {
        // Non-blocking memory summary failure
      }
    }

    return NextResponse.json({ ok: true, archived: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to archive chat.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
