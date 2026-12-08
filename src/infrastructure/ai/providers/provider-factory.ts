import type { ResolvedAppConfig } from "../../../config/app-config.js";
import type { AiClientPort, AiRuntimeManagerPort } from "../../../domain/types.js";
import { OllamaManager } from "../ollama-manager.js";
import { GeminiClient } from "./gemini-client.js";
import { GeminiRuntimeManager } from "./gemini-runtime-manager.js";
import { OllamaClient } from "./ollama-client.js";

export function createAiClient(appConfig: ResolvedAppConfig): AiClientPort {
  switch (appConfig.ai.provider) {
    case "gemini":
      return new GeminiClient({
        apiKey: appConfig.gemini.apiKey,
        baseUrl: appConfig.gemini.baseUrl,
        thinkingLevel: appConfig.gemini.thinkingLevel,
        maxRateLimitRetries: appConfig.gemini.maxRateLimitRetries,
      });
    case "ollama":
      return new OllamaClient({
        baseUrl: appConfig.ollama.url,
      });
  }
}

export function createAiRuntimeManager(
  appConfig: ResolvedAppConfig,
): AiRuntimeManagerPort {
  switch (appConfig.ai.provider) {
    case "gemini":
      return new GeminiRuntimeManager({
        apiKey: appConfig.gemini.apiKey,
        baseUrl: appConfig.gemini.baseUrl,
      });
    case "ollama":
      return new OllamaManager(appConfig.ollama.url);
  }
}
