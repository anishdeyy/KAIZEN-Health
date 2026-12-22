import { NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import { createClient } from "@/lib/supabase/server";
import { formatAiErrorMessage } from "@/lib/aiError";
import {
  checkRateLimit,
  extractUploadedImagePayload,
} from "@/lib/apiSecurity";

export const maxDuration = 60;

const MODEL_PRIORITY = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
] as const;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "scan-steps", 20, 60_000);
    if (rateLimited) return rateLimited;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured on the server." },
        { status: 500 }
      );
    }

    const imgRes = await extractUploadedImagePayload(request);
    if (!imgRes.ok) return imgRes.response;

    const { base64Data, mimeType } = imgRes;

    const ai = new GoogleGenAI({ apiKey });
    const prompt =
      "Extract the total daily step count shown in this fitness app screenshot (such as Samsung Health, Google Fit, Apple Health, or a smartwatch app). Return JSON with integer steps and confidence ('high', 'medium', or 'low').";

    let responseText = "";
    let lastError: unknown = null;

    for (const model of MODEL_PRIORITY) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { data: base64Data, mimeType } },
                { text: prompt },
              ],
            },
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                steps: { type: Type.INTEGER },
                confidence: { type: Type.STRING },
              },
              required: ["steps", "confidence"],
            },
          },
        });
        responseText = res.text ?? "";
        if (responseText) break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!responseText) {
      return NextResponse.json(
        {
          error: formatAiErrorMessage(
            lastError,
            "Step screenshot scan is temporarily busy. Please try again."
          ),
        },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(responseText) as {
      steps?: number;
      confidence?: string;
    };

    const steps = Math.max(
      0,
      Math.min(100000, Math.round(Number(parsed.steps) || 0))
    );
    const confidence = parsed.confidence || "medium";

    return NextResponse.json({ steps, confidence });
  } catch (err) {
    return NextResponse.json(
      {
        error: formatAiErrorMessage(
          err,
          "Unable to scan step screenshot right now."
        ),
      },
      { status: 500 }
    );
  }
}
