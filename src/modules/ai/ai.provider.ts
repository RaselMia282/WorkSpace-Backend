import config from "../../config";
import { ApiError } from "../../utils/apiError";
import type { IChatMessage } from "./ai.interface";

/**
 * OpenRouter (OpenAI-compatible chat completions), configured with
 * OPENROUTER_API_KEY, OPENROUTER_CHAT_MODEL and OPENROUTER_FALLBACK_CHAT_MODEL.
 * AI_PROVIDER=mock returns deterministic output for local development only.
 */
export interface IProviderResult {
  provider: string;
  model: string;
  content: string;
}

// Overridable for self-hosted gateways and tests.
const openRouterUrl = () =>
  `${(process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/$/, "")}/chat/completions`;
const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 45_000;

export const aiProviderName = () =>
  (process.env.AI_PROVIDER || "openrouter").toLowerCase();

export const assertAiConfigured = () => {
  if (aiProviderName() === "mock") return;
  if (aiProviderName() !== "openrouter") {
    throw new ApiError(
      503,
      "AI_NOT_CONFIGURED",
      `Unknown AI_PROVIDER "${aiProviderName()}"`,
    );
  }
  if (!config.open_router_api_key) {
    throw new ApiError(
      503,
      "AI_NOT_CONFIGURED",
      "AI is not configured on this server (OPENROUTER_API_KEY)",
    );
  }
};

const callOpenRouter = async (model: string, messages: IChatMessage[]) => {
  const response = await fetch(openRouterUrl(), {
    method: "POST",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${config.open_router_api_key}`,
      "Content-Type": "application/json",
      "X-Title": "WorkSpace",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 4000,
      response_format: { type: "json_object" },
    }),
  });
  const body = (await response.json().catch(() => null)) as {
    model?: string;
    choices?: { message?: { content?: string } }[];
    error?: { message?: string };
  } | null;
  if (!response.ok) {
    throw new Error(
      `Provider returned ${response.status}: ${body?.error?.message ?? "unknown error"}`,
    );
  }
  const content = body?.choices?.[0]?.message?.content;
  if (!content) throw new Error("Provider returned an empty response");
  return { provider: "openrouter", model: body?.model ?? model, content };
};

export const generateCompletion = async (
  messages: IChatMessage[],
  mock: () => unknown,
): Promise<IProviderResult> => {
  if (aiProviderName() === "mock") {
    return {
      provider: "mock",
      model: "mock-template-v1",
      content: JSON.stringify(mock()),
    };
  }
  const primary = config.open_router_chat_model || "openrouter/auto";
  const fallback = config.open_router_fallback_chat_model;
  try {
    return await callOpenRouter(primary, messages);
  } catch (error) {
    if (!fallback || fallback === primary) throw error;
    return callOpenRouter(fallback, messages);
  }
};

// Models sometimes wrap JSON in prose or code fences.
export const parseJsonContent = (content: string): unknown => {
  const trimmed = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start)
      throw new Error("AI response was not valid JSON");
    return JSON.parse(trimmed.slice(start, end + 1));
  }
};
