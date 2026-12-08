import { DEFAULT_OPENAI_BASE_URL } from "../../../config/app-config.js";
import type { AiRuntimeManagerPort } from "../../../domain/types.js";
import { AiConsultationError } from "../ai-error.js";
import { isLocalOpenAiEndpoint } from "./openai-models.js";

export interface OpenAiRuntimeManagerOptions {
  apiKey: string;
  baseUrl?: string;
}

export class OpenAiRuntimeManager implements AiRuntimeManagerPort {
  readonly provider = "openai" as const;
  readonly requiresLocalBootstrap = false;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(options: OpenAiRuntimeManagerOptions) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_OPENAI_BASE_URL).replace(/\/$/, "");
  }

  async startServer(): Promise<void> {
    if (!this.apiKey && !isLocalOpenAiEndpoint(this.baseUrl)) {
      throw new AiConsultationError(
        "openai setup",
        "OPENAI_API_KEY is required when AI_PROVIDER=openai",
      );
    }
    console.log(`[AI] OpenAI-compatible external API configured (${this.baseUrl})`);
  }

  async ensureReady(models: string[]): Promise<void> {
    await this.startServer();

    const unique = [...new Set(models.map((m) => m.trim()).filter(Boolean))];
    if (unique.length === 0) {
      throw new AiConsultationError(
        "openai setup",
        "openai model is not selected - choose OPENAI_SWIPE_MODEL and OPENAI_CHAT_MODEL",
      );
    }

    for (const model of unique) {
      console.log(`[AI] OpenAI-compatible model ready: ${model}`);
    }
  }

  async activate(model: string): Promise<void> {
    const clean = model.trim();
    if (!clean) {
      throw new AiConsultationError(
        "openai activate",
        "openai model is not selected - choose OPENAI_SWIPE_MODEL and OPENAI_CHAT_MODEL",
      );
    }
    console.log(`[AI] model active (openai): ${clean}`);
  }

  async releaseModels(): Promise<void> {}

  async shutdown(): Promise<void> {}
}
