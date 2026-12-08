import { DEFAULT_GEMINI_BASE_URL } from "../../../config/app-config.js";
import type { AiRuntimeManagerPort } from "../../../domain/types.js";
import { AiConsultationError } from "../ai-error.js";
import { normalizeGeminiModelName } from "./gemini-models.js";

const PREFLIGHT_TIMEOUT_MS = 12_000;

export interface GeminiRuntimeManagerOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export class GeminiRuntimeManager implements AiRuntimeManagerPort {
  readonly provider = "gemini" as const;
  readonly requiresLocalBootstrap = false;
  private activeModel: string | null = null;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GeminiRuntimeManagerOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/$/, "");
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async startServer(): Promise<void> {
    if (!this.apiKey) {
      throw new AiConsultationError(
        "gemini setup",
        "GEMINI_API_KEY is missing - set GEMINI_API_KEY in .env before starting",
      );
    }

    console.log(`[AI] Gemini external API configured (${this.baseUrl})`);
  }

  async ensureReady(models: string[]): Promise<void> {
    await this.startServer();

    const cleaned = models.map((m) => normalizeGeminiModelName(m));

    if (cleaned.length === 0 || cleaned.some((m) => !m)) {
      throw new AiConsultationError(
        "gemini setup",
        "gemini model is not selected - load models and choose GEMINI_SWIPE_MODEL / GEMINI_CHAT_MODEL in .env",
      );
    }

    const uniqueModels = [...new Set(cleaned)];

    for (const model of uniqueModels) {
      await this.verifyModelAccess(model);
      console.log(`[AI] Gemini model ready: ${model}`);
    }
  }

  async activate(model: string): Promise<void> {
    const cleanModel = normalizeGeminiModelName(model);

    if (this.activeModel === cleanModel) {
      return;
    }

    this.activeModel = cleanModel;
    console.log(`[AI] model active (gemini): ${cleanModel}`);
  }

  async releaseModels(): Promise<void> {
    this.activeModel = null;
  }

  async shutdown(): Promise<void> {
    this.activeModel = null;
  }

  private redactSecret(text: string): string {
    if (!this.apiKey || this.apiKey.length < 6) {
      return text;
    }

    return text.replaceAll(this.apiKey, "[REDACTED]");
  }

  private async verifyModelAccess(model: string): Promise<void> {
    const url = `${this.baseUrl}/models/${encodeURIComponent(model)}`;

    try {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          "x-goog-api-key": this.apiKey,
        },
        signal: AbortSignal.timeout(PREFLIGHT_TIMEOUT_MS),
      });

      if (!response.ok) {
        let detail = "";
        try {
          const payload = (await response.json()) as { error?: { message?: string } };
          detail = this.redactSecret(payload.error?.message?.trim() ?? "");
        } catch {
          detail = "";
        }

        throw new AiConsultationError(
          "gemini model verification",
          `gemini responded with status ${response.status} for model "${model}"${detail ? `: ${detail}` : ""}`,
        );
      }
    } catch (error) {
      if (error instanceof AiConsultationError) {
        throw error;
      }

      const raw = error instanceof Error ? error.message : String(error);
      throw new AiConsultationError(
        "gemini model verification",
        `gemini network error: ${this.redactSecret(raw)}`,
      );
    }
  }
}
