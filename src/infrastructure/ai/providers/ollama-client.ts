import type { AiClientPort, AiCompletionRequest } from "../../../domain/types.js";
import { AiConsultationError } from "../ai-error.js";

interface OllamaGenerateResponse {
  response?: string;
}

export interface OllamaClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export class OllamaClient implements AiClientPort {
  readonly provider = "ollama" as const;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OllamaClientOptions | string) {
    if (typeof options === "string") {
      this.baseUrl = options.replace(/\/$/, "");
      this.fetchImpl = globalThis.fetch;
    } else {
      this.baseUrl = options.baseUrl.replace(/\/$/, "");
      this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    }
  }

  async generate(request: AiCompletionRequest): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), request.timeoutMs);

    const body: Record<string, unknown> = {
      model: request.model,
      prompt: request.prompt,
      stream: false,
      options: {
        temperature: request.temperature,
        num_predict: request.maxOutputTokens,
      },
    };

    if (request.images && request.images.length > 0) {
      body.images = request.images;
    }

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new AiConsultationError(
          request.context,
          `ollama responded with status ${response.status}`,
        );
      }

      const data = (await response.json()) as OllamaGenerateResponse;

      return data.response ?? "";
    } catch (error) {
      if (error instanceof AiConsultationError) {
        throw error;
      }

      throw new AiConsultationError(request.context, error);
    } finally {
      clearTimeout(timeout);
    }
  }
}
