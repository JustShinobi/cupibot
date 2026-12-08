import { DEFAULT_GEMINI_BASE_URL } from "../../../config/app-config.js";
import type {
  AiClientPort,
  AiCompletionRequest,
  GeminiThinkingLevel,
} from "../../../domain/types.js";
import { AiConsultationError, AiContentBlockedError } from "../ai-error.js";
import {
  normalizeGeminiModelName,
  resolveGeminiGenerationConfig,
} from "./gemini-models.js";

export { normalizeGeminiModelName } from "./gemini-models.js";

const DEFAULT_RETRY_BASE_DELAY_MS = 1_500;

const SAFETY_BLOCK_REASONS = new Set([
  "SAFETY",
  "PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII",
  "IMAGE_SAFETY",
]);

const GEMINI_SAFETY_SETTINGS = [
  { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
  { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
  { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
  { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
] as const;

interface GeminiPart {
  text?: string;
  thought?: boolean;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GeminiCandidate {
  content?: {
    parts?: GeminiPart[];
  };
  finishReason?: string;
}

interface GeminiGenerateContentResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: {
    blockReason?: string;
  };
}

interface GeminiErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export interface GeminiClientOptions {
  apiKey: string;
  baseUrl?: string;
  thinkingLevel?: GeminiThinkingLevel;
  maxRateLimitRetries?: number;
  retryBaseDelayMs?: number;
  fetchImpl?: typeof fetch;
}

export function parseInlineImage(raw: string): { mimeType: string; data: string } {
  const trimmed = raw.trim();
  const dataUrlMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s.exec(trimmed);

  if (dataUrlMatch?.[1] && dataUrlMatch[2]) {
    return {
      mimeType: dataUrlMatch[1].toLowerCase(),
      data: dataUrlMatch[2].trim(),
    };
  }

  if (trimmed.startsWith("iVBOR")) {
    return { mimeType: "image/png", data: trimmed };
  }

  if (trimmed.startsWith("UklGR")) {
    return { mimeType: "image/webp", data: trimmed };
  }

  if (trimmed.startsWith("R0lGOD")) {
    return { mimeType: "image/gif", data: trimmed };
  }

  return { mimeType: "image/jpeg", data: trimmed };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiClient implements AiClientPort {
  readonly provider = "gemini" as const;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly thinkingLevel: GeminiThinkingLevel;
  private readonly maxRateLimitRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GeminiClientOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/$/, "");
    this.thinkingLevel = options.thinkingLevel ?? "default";
    this.maxRateLimitRetries = Math.max(0, options.maxRateLimitRetries ?? 3);
    this.retryBaseDelayMs = Math.max(10, options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async generate(request: AiCompletionRequest): Promise<string> {
    if (!this.apiKey) {
      throw new AiConsultationError(
        request.context,
        "GEMINI_API_KEY is required when AI_PROVIDER=gemini",
      );
    }

    const modelName = normalizeGeminiModelName(request.model);

    if (!modelName) {
      throw new AiConsultationError(
        request.context,
        "gemini model is not selected - choose GEMINI_SWIPE_MODEL / GEMINI_CHAT_MODEL in .env",
      );
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(modelName)}:generateContent`;
    const body = this.buildRequestBody(modelName, request);

    for (let attempt = 0; attempt <= this.maxRateLimitRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), request.timeoutMs);

      try {
        const response = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": this.apiKey,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if ((response.status === 429 || response.status === 503) && attempt < this.maxRateLimitRetries) {
          const delayMs = this.resolveRetryDelayMs(response, attempt);
          console.warn(
            `[AI] Gemini HTTP ${response.status} during ${request.context}, retrying in ${delayMs}ms (${attempt + 1}/${this.maxRateLimitRetries})...`,
          );
          await sleep(delayMs);
          continue;
        }

        if (!response.ok) {
          const detail = await this.extractErrorMessage(response);
          throw new AiConsultationError(
            request.context,
            `gemini responded with status ${response.status}${detail ? `: ${detail}` : ""}`,
          );
        }

        const data = (await response.json()) as GeminiGenerateContentResponse;

        return this.extractText(data, request.context);
      } catch (error) {
        if (error instanceof AiConsultationError) {
          throw error;
        }

        const rawMsg = error instanceof Error ? error.message : String(error);
        throw new AiConsultationError(
          request.context,
          `gemini network error: ${this.redactSecret(rawMsg)}`,
        );
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new AiConsultationError(request.context, "gemini retries exhausted");
  }

  private buildRequestBody(
    modelName: string,
    request: AiCompletionRequest,
  ): Record<string, unknown> {
    const parts: GeminiPart[] = [];

    if (request.images && request.images.length > 0) {
      for (const rawImage of request.images) {
        parts.push({ inlineData: parseInlineImage(rawImage) });
      }
    }

    parts.push({ text: request.prompt });

    return {
      contents: [{ role: "user", parts }],
      safetySettings: GEMINI_SAFETY_SETTINGS,
      generationConfig: resolveGeminiGenerationConfig(
        modelName,
        request.maxOutputTokens,
        request.temperature,
        this.thinkingLevel,
      ),
    };
  }

  private extractText(data: GeminiGenerateContentResponse, context: string): string {
    if (data.promptFeedback?.blockReason) {
      throw new AiContentBlockedError(context, data.promptFeedback.blockReason, "prompt");
    }

    const candidate = data.candidates?.[0];

    if (!candidate) {
      throw new AiConsultationError(context, "gemini returned no candidates");
    }

    if (candidate.finishReason && SAFETY_BLOCK_REASONS.has(candidate.finishReason)) {
      throw new AiContentBlockedError(context, candidate.finishReason, "response");
    }

    const text = (candidate.content?.parts ?? [])
      .filter((part) => !part.thought && typeof part.text === "string")
      .map((part) => part.text)
      .join("");

    if (!text.trim()) {
      throw new AiConsultationError(
        context,
        `gemini returned empty text (finishReason: ${candidate.finishReason ?? "unknown"})`,
      );
    }

    return text;
  }

  private resolveRetryDelayMs(response: Response, attempt: number): number {
    const retryAfter = response.headers.get("retry-after");

    if (retryAfter) {
      const seconds = Number.parseFloat(retryAfter);

      if (!Number.isNaN(seconds) && seconds > 0) {
        return Math.min(Math.round(seconds * 1_000), 30_000);
      }
    }

    return Math.min(this.retryBaseDelayMs * 2 ** attempt, 20_000);
  }

  private async extractErrorMessage(response: Response): Promise<string> {
    try {
      const payload = (await response.json()) as GeminiErrorPayload;
      const message = payload.error?.message?.trim() ?? "";

      return this.redactSecret(message);
    } catch {
      return "";
    }
  }

  private redactSecret(text: string): string {
    if (!this.apiKey || this.apiKey.length < 6) {
      return text;
    }

    return text.replaceAll(this.apiKey, "[REDACTED]");
  }
}
