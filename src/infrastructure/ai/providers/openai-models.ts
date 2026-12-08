import { DEFAULT_OPENAI_BASE_URL } from "../../../config/app-config.js";
import { normalizeApiBaseUrl } from "../../../config/env.js";
import type { OpenAiModelOption } from "../../../domain/types.js";
import { AiConsultationError } from "../ai-error.js";

const LIST_MODELS_TIMEOUT_MS = 15_000;

const EXCLUDED_OPENAI_MODEL_RE =
  /(?:embedding|whisper|tts|dall-e|moderation|babbage|davinci|audio|realtime|transcribe)/i;

interface RawOpenAiModelItem {
  id?: string;
  name?: string;
}

interface RawOpenAiModelsPayload {
  data?: RawOpenAiModelItem[];
}

export interface ListOpenAiModelsOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function isLocalOpenAiEndpoint(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

function redactKey(text: string, apiKey: string): string {
  if (!apiKey || apiKey.length < 6) {
    return text;
  }
  return text.replaceAll(apiKey, "[REDACTED]");
}

export async function listOpenAiModels(
  options: ListOpenAiModelsOptions,
): Promise<OpenAiModelOption[]> {
  const apiKey = options.apiKey.trim();
  const baseUrl = normalizeApiBaseUrl(
    options.baseUrl ?? DEFAULT_OPENAI_BASE_URL,
    DEFAULT_OPENAI_BASE_URL,
  );
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  if (!apiKey && !isLocalOpenAiEndpoint(baseUrl)) {
    throw new AiConsultationError(
      "openai list models",
      "OPENAI_API_KEY is required when AI_PROVIDER=openai",
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIST_MODELS_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const response = await fetchImpl(`${baseUrl}/models`, {
      method: "GET",
      headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new AiConsultationError(
        "openai list models",
        `openai responded with status ${response.status}`,
      );
    }

    const payload = (await response.json()) as RawOpenAiModelsPayload;
    const rawItems = Array.isArray(payload.data) ? payload.data : [];
    const seen = new Set<string>();
    const models: OpenAiModelOption[] = [];

    for (const item of rawItems) {
      const id = (item.id ?? "").trim();
      if (!id || seen.has(id) || EXCLUDED_OPENAI_MODEL_RE.test(id)) {
        continue;
      }
      seen.add(id);
      models.push({
        id,
        displayName: (item.name ?? id).trim() || id,
      });
    }

    models.sort((a, b) => a.id.localeCompare(b.id));
    return models;
  } catch (error) {
    if (error instanceof AiConsultationError) {
      throw error;
    }
    const raw = error instanceof Error ? error.message : String(error);
    throw new AiConsultationError(
      "openai list models",
      `openai network error: ${redactKey(raw, apiKey)}`,
    );
  } finally {
    clearTimeout(timer);
  }
}
