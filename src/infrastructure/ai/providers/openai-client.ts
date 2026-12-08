import { DEFAULT_OPENAI_BASE_URL } from "../../../config/app-config.js";
import type { AiClientPort, AiCompletionRequest } from "../../../domain/types.js";
import { AiConsultationError, AiContentBlockedError } from "../ai-error.js";
import { parseInlineImage } from "./gemini-client.js";
import { isLocalOpenAiEndpoint } from "./openai-models.js";

const DEFAULT_RETRY_BASE_DELAY_MS = 1_500;

interface OpenAiChatResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      refusal?: string | null;
    };
  }>;
}

interface OpenAiErrorPayload {
  error?: {
    message?: string;
    code?: string | number;
  };
}

export interface OpenAiClientOptions {
  apiKey: string;
  baseUrl?: string;
  maxRateLimitRetries?: number;
  retryBaseDelayMs?: number;
  fetchImpl?: typeof fetch;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class OpenAiClient implements AiClientPort {
  readonly provider = "openai" as const;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly maxRateLimitRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiClientOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_OPENAI_BASE_URL).replace(/\/$/, "");
    this.maxRateLimitRetries = Math.max(0, options.maxRateLimitRetries ?? 3);
    this.retryBaseDelayMs = Math.max(10, options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async generate(request: AiCompletionRequest): Promise<string> {
    if (!this.apiKey && !isLocalOpenAiEndpoint(this.baseUrl)) {
      throw new AiConsultationError(
        request.context,
        "OPENAI_API_KEY is required when AI_PROVIDER=openai",
      );
    }

    const modelName = request.model.trim();
    if (!modelName) {
      throw new AiConsultationError(
        request.context,
        "openai model is not selected - choose OPENAI_SWIPE_MODEL / OPENAI_CHAT_MODEL in .env",
      );
    }

    const url = `${this.baseUrl}/chat/completions`;
    const contentParts: Array<Record<string, unknown>> = [];

    if (request.images && request.images.length > 0) {
      for (const rawImg of request.images) {
        const parsed = parseInlineImage(rawImg);
        contentParts.push({
          type: "image_url",
          image_url: {
            url: `data:${parsed.mimeType};base64,${parsed.data}`,
          },
        });
      }
    }
    contentParts.push({ type: "text", text: request.prompt });

    const body = {
      model: modelName,
      messages: [
        {
          role: "user",
          content: request.images && request.images.length > 0 ? contentParts : request.prompt,
        },
      ],
      temperature: request.temperature,
      max_tokens: request.maxOutputTokens,
    };

    for (let attempt = 0; attempt <= this.maxRateLimitRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), request.timeoutMs);

      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (this.apiKey) {
          headers.Authorization = `Bearer ${this.apiKey}`;
        }

        const response = await this.fetchImpl(url, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if ((response.status === 429 || response.status === 503) && attempt < this.maxRateLimitRetries) {
          const delayMs = this.resolveRetryDelayMs(response, attempt);
          console.warn(
            `[AI] OpenAI HTTP ${response.status} during ${request.context}, retrying in ${delayMs}ms (${attempt + 1}/${this.maxRateLimitRetries})...`,
          );
          await sleep(delayMs);
          continue;
        }

        if (!response.ok) {
          const detail = await this.extractErrorMessage(response);
          throw new AiConsultationError(
            request.context,
            `openai responded with status ${response.status}${detail ? `: ${detail}` : ""}`,
          );
        }

        const data = (await response.json()) as OpenAiChatResponse;
        return this.extractText(data, request.context);
      } catch (error) {
        if (error instanceof AiConsultationError) {
          throw error;
        }
        const rawMsg = error instanceof Error ? error.message : String(error);
        throw new AiConsultationError(
          request.context,
          `openai network error: ${this.redactSecret(rawMsg)}`,
        );
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new AiConsultationError(request.context, "openai retries exhausted");
  }

  private extractText(data: OpenAiChatResponse, context: string): string {
    const choice = data.choices?.[0];
    if (!choice) {
      throw new AiConsultationError(context, "openai returned no choices");
    }

    if (choice.finish_reason === "content_filter" || choice.message?.refusal) {
      throw new AiContentBlockedError(
        context,
        choice.message?.refusal ?? "content_filter",
        "response",
      );
    }

    const rawContent = choice.message?.content;
    const text = typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map((p) => p.text ?? "").join("")
        : "";

    if (!text.trim()) {
      throw new AiConsultationError(
        context,
        `openai returned empty text (finish_reason: ${choice.finish_reason ?? "unknown"})`,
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
      const payload = (await response.json()) as OpenAiErrorPayload;
      return this.redactSecret(payload.error?.message?.trim() ?? "");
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
