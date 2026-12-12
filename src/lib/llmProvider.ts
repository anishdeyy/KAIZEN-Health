import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";

export interface CoachModelOptions {
  hasImage?: boolean;
}

/**
 * Provider switch for KAIZEN AI Coach:
 * - Multimodal image attachments -> Gemini 3.8 Flash (vision)
 * - Optional self-hosted GPU endpoint -> OpenAI-compatible vLLM (VLLM_BASE_URL)
 * - Default production (₹0/month) -> Gemini 3.5 Flash-Lite
 */
export function getCoachChatModel({
  hasImage = false,
}: CoachModelOptions = {}) {
  const geminiKey = process.env.GEMINI_API_KEY;

  if (hasImage) {
    return new ChatGoogleGenerativeAI({
      model: "gemini-3.8-flash",
      apiKey: geminiKey,
      temperature: 0.3,
      maxOutputTokens: 700,
      thinkingConfig: { thinkingBudget: 0 },
    });
  }

  const vllmBaseUrl = process.env.VLLM_BASE_URL?.trim();
  if (vllmBaseUrl) {
    return new ChatOpenAI({
      model: process.env.VLLM_MODEL?.trim() || "Qwen/Qwen2.5-7B-Instruct",
      apiKey: process.env.VLLM_API_KEY?.trim() || "vllm-local",
      configuration: { baseURL: vllmBaseUrl },
      temperature: 0.4,
      maxTokens: 520,
    });
  }

  return new ChatGoogleGenerativeAI({
    model: "gemini-3.5-flash-lite",
    apiKey: geminiKey,
    temperature: 0.4,
    maxOutputTokens: 520,
  });
}

export function getCoachFallbackModel() {
  return new ChatGoogleGenerativeAI({
    model: "gemini-3.5-flash",
    apiKey: process.env.GEMINI_API_KEY,
    temperature: 0.4,
    maxOutputTokens: 600,
    thinkingConfig: { thinkingBudget: 0 },
  });
}
