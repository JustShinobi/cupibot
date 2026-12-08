import type { ResolvedAppConfig } from "../../../config/app-config.js";
import type { AiClientPort, AiRuntimeManagerPort } from "../../../domain/types.js";
import { OllamaManager } from "../ollama-manager.js";
import { GeminiClient } from "./gemini-client.js";
import { GeminiRuntimeManager } from "./gemini-runtime-manager.js";
import { OllamaClient } from "./ollama-client.js";
import { OpenAiClient } from "./openai-client.js";
import { OpenAiRuntimeManager } from "./openai-runtime-manager.js";

export function createAiClient(appConfig: ResolvedAppConfig): AiClientPort {
  switch (appConfig.ai.provider) {
    case "gemini":
      return new GeminiClient({
        apiKey: appConfig.gemini.apiKey,
        baseUrl: appConfig.gemini.baseUrl,
        thinkingLevel: appConfig.gemini.thinkingLevel,
        maxRateLimitRetries: appConfig.gemini.maxRateLimitRetries,
      });
    case "openai":
      return new OpenAiClient({
        apiKey: appConfig.openai.apiKey,
        baseUrl: appConfig.openai.baseUrl,
        maxRateLimitRetries: appConfig.openai.maxRateLimitRetries,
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
    case "openai":
      return new OpenAiRuntimeManager({
        apiKey: appConfig.openai.apiKey,
        baseUrl: appConfig.openai.baseUrl,
      });
    case "ollama":
      return new OllamaManager(appConfig.ollama.url);
  }
}
