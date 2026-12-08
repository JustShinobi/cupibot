import { DEFAULT_GEMINI_BASE_URL } from "../../../config/app-config.js";
import { normalizeApiBaseUrl } from "../../../config/env.js";
import type { GeminiModelOption, GeminiThinkingLevel } from "../../../domain/types.js";
import { AiConsultationError } from "../ai-error.js";

const LIST_MODELS_TIMEOUT_MS = 15_000;
const MAX_MODEL_PAGES = 5;

const EXCLUDED_MODEL_SEGMENT_RE =
  /(?:^text-embedding|^embedding-|^gemini-embedding|^aqa$|^imagen-|^veo-|^lyria-|^genie-|^deep-research|^antigravity-|-tts\b|-live\b|-transcribe\b|-robotics-|-computer-use|-decision-|-image(?:-generation)?\b)/i;

const NON_THINKING_MODEL_RE = /^(?:gemini-(?:1\.|2\.0)|gemma-|learnlm-)/i;

interface RawGeminiModelResource {
  name?: string;
  baseModelId?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
  thinking?: boolean;
}

interface ListModelsPayload {
  models?: RawGeminiModelResource[];
  nextPageToken?: string;
}

interface GeminiErrorBody {
  error?: {
    message?: string;
  };
}

export interface ListGeminiModelsOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function normalizeGeminiModelName(model: string): string {
  return model.trim().replace(/^models\//i, "");
}

export function isNonThinkingGeminiModel(modelId: string): boolean {
  const clean = normalizeGeminiModelName(modelId);

  return NON_THINKING_MODEL_RE.test(clean);
}

export function isSamplingDeprecatedModel(modelId: string): boolean {
  const clean = normalizeGeminiModelName(modelId);

  return /^gemini-(?:3\.[5-9]|[4-9](?:[.-]|$))/i.test(clean);
}

export function inferSupportedThinkingLevels(
  modelId: string,
  thinkingSupported = true,
): GeminiThinkingLevel[] {
  const clean = normalizeGeminiModelName(modelId);

  if (isNonThinkingGeminiModel(clean)) {
    return ["default"];
  }

  if (!thinkingSupported && !/^gemini-(?:2\.5|3|4)/i.test(clean)) {
    return ["default"];
  }

  if (/^gemini-4-(?:hydrogen|neon)/i.test(clean)) {
    return ["default", "low", "medium", "high", "xhigh"];
  }

  if (/^gemini-4(?:[.-]|$)/i.test(clean)) {
    return ["default", "low", "medium", "high"];
  }

  if (/^gemini-3-pro/i.test(clean)) {
    return ["default", "low", "high"];
  }

  if (/^gemini-3\.8/i.test(clean) || /^gemini-3\.1-pro/i.test(clean)) {
    return ["default", "low", "medium", "high"];
  }

  if (/^gemini-3/i.test(clean)) {
    return ["default", "minimal", "low", "medium", "high"];
  }

  if (/^gemini-2\.5-pro/i.test(clean)) {
    return ["default", "low", "medium", "high"];
  }

  if (/^gemini-2\.5-flash/i.test(clean)) {
    return ["default", "minimal", "low", "medium", "high"];
  }

  return ["default", "minimal", "low", "medium", "high", "xhigh"];
}

export function resolveGeminiGenerationConfig(
  modelId: string,
  requestedMaxOutputTokens: number,
  temperature: number,
  thinkingLevel: GeminiThinkingLevel = "default",
): Record<string, unknown> {
  const clean = normalizeGeminiModelName(modelId);
  const config: Record<string, unknown> = {};

  if (!isSamplingDeprecatedModel(clean)) {
    config.temperature = temperature;
  }

  if (isNonThinkingGeminiModel(clean)) {
    config.maxOutputTokens = Math.max(requestedMaxOutputTokens, 64);

    return config;
  }

  const is25Flash = /^gemini-2\.5-flash/i.test(clean);
  const is25Pro = /^gemini-2\.5-pro/i.test(clean);

  if (is25Flash || is25Pro) {
    if (thinkingLevel === "default") {
      if (is25Flash) {
        config.thinkingConfig = { thinkingBudget: 0 };
        config.maxOutputTokens = Math.max(requestedMaxOutputTokens, 64);
      } else {
        config.maxOutputTokens = Math.max(requestedMaxOutputTokens + 8_192, 8_192);
      }

      return config;
    }

    if (thinkingLevel === "minimal") {
      if (is25Flash) {
        config.thinkingConfig = { thinkingBudget: 0 };
        config.maxOutputTokens = Math.max(requestedMaxOutputTokens, 64);
      } else {
        config.thinkingConfig = { thinkingBudget: 1_024 };
        config.maxOutputTokens = Math.max(requestedMaxOutputTokens + 1_024, 1_280);
      }

      return config;
    }

    const budgetByLevel: Record<Exclude<GeminiThinkingLevel, "default" | "minimal">, number> = {
      low: 1_024,
      medium: 4_096,
      high: 8_192,
      xhigh: 8_192,
    };
    const budget = budgetByLevel[thinkingLevel];
    config.thinkingConfig = { thinkingBudget: budget };
    config.maxOutputTokens = Math.max(requestedMaxOutputTokens + budget, budget + 256);

    return config;
  }

  const supported = inferSupportedThinkingLevels(clean, true);

  if (thinkingLevel !== "default") {
    let effectiveLevel = thinkingLevel;

    if (!supported.includes(effectiveLevel)) {
      if (effectiveLevel === "minimal" && supported.includes("low")) {
        effectiveLevel = "low";
      } else if (effectiveLevel === "medium" && supported.includes("low")) {
        effectiveLevel = "low";
      } else if (effectiveLevel === "xhigh" && supported.includes("high")) {
        effectiveLevel = "high";
      }
    }

    if (supported.includes(effectiveLevel)) {
      config.thinkingConfig = { thinkingLevel: effectiveLevel.toUpperCase() };
    }
  }

  const headroom = thinkingLevel === "high" || thinkingLevel === "xhigh" || thinkingLevel === "default"
    ? 16_384
    : 8_192;
  config.maxOutputTokens = Math.max(requestedMaxOutputTokens + headroom, headroom);

  return config;
}

function modelGenerationRank(id: string): number {
  const match = /^gemini-(\d+(?:\.\d+)?)/i.exec(id);

  if (!match?.[1]) {
    return 0;
  }

  return Number.parseFloat(match[1]);
}

function redactKey(text: string, apiKey: string): string {
  if (!apiKey || apiKey.length < 6) {
    return text;
  }

  return text.replaceAll(apiKey, "[REDACTED]");
}

async function readGeminiErrorDetail(response: Response, apiKey: string): Promise<string> {
  try {
    const payload = (await response.json()) as GeminiErrorBody;
    const msg = payload.error?.message?.trim() ?? "";

    return redactKey(msg, apiKey);
  } catch {
    return "";
  }
}

export async function listGeminiModels(
  options: ListGeminiModelsOptions,
): Promise<GeminiModelOption[]> {
  const apiKey = typeof options.apiKey === "string" ? options.apiKey.trim() : "";

  if (!apiKey) {
    throw new AiConsultationError("gemini list models", "GEMINI_API_KEY is missing");
  }

  const baseUrl = normalizeApiBaseUrl(
    options.baseUrl ?? DEFAULT_GEMINI_BASE_URL,
    DEFAULT_GEMINI_BASE_URL,
  );
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const byId = new Map<string, GeminiModelOption>();
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_MODEL_PAGES; page++) {
    const query = new URLSearchParams({ pageSize: "100" });

    if (pageToken) {
      query.set("pageToken", pageToken);
    }

    const url = `${baseUrl}/models?${query.toString()}`;

    try {
      const response = await fetchImpl(url, {
        method: "GET",
        headers: { "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(LIST_MODELS_TIMEOUT_MS),
      });

      if (!response.ok) {
        const detail = await readGeminiErrorDetail(response, apiKey);
        throw new AiConsultationError(
          "gemini list models",
          `gemini responded with status ${response.status}${detail ? `: ${detail}` : ""}`,
        );
      }

      const payload = (await response.json()) as ListModelsPayload;

      for (const item of payload.models ?? []) {
        const methods = item.supportedGenerationMethods ?? [];

        if (!methods.includes("generateContent")) {
          continue;
        }

        const rawId = item.name ?? item.baseModelId ?? "";
        const id = normalizeGeminiModelName(rawId);

        if (!id || EXCLUDED_MODEL_SEGMENT_RE.test(id)) {
          continue;
        }

        const thinking = !isNonThinkingGeminiModel(id)
          && (Boolean(item.thinking) || /^gemini-(?:2\.5|3|4)/i.test(id));

        byId.set(id, {
          id,
          displayName: item.displayName?.trim() || id,
          description: item.description?.trim(),
          thinking,
          supportedThinkingLevels: inferSupportedThinkingLevels(id, thinking),
        });
      }

      if (!payload.nextPageToken) {
        break;
      }

      pageToken = payload.nextPageToken;
    } catch (error) {
      if (error instanceof AiConsultationError) {
        throw error;
      }

      const detail = error instanceof Error ? error.message : String(error);
      throw new AiConsultationError(
        "gemini list models",
        `gemini network error: ${redactKey(detail, apiKey)}`,
      );
    }
  }

  return [...byId.values()].sort((a, b) => {
    const rankDiff = modelGenerationRank(b.id) - modelGenerationRank(a.id);

    if (rankDiff !== 0) {
      return rankDiff;
    }

    return a.id.localeCompare(b.id);
  });
}
