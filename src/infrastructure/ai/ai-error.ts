import type { UiLanguage } from "../../domain/types.js";
import { resolveUiLanguage } from "../../config/env.js";

export class AiConsultationError extends Error {
  constructor(
    public readonly context: string,
    cause: unknown,
  ) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    super(`AI consultation failed during ${context}: ${detail}`);
    this.name = "AiConsultationError";
  }
}

export class AiContentBlockedError extends AiConsultationError {
  constructor(
    context: string,
    reason: string,
    public readonly blockSource: "prompt" | "response" = "response",
  ) {
    super(context, `content blocked by safety filter (${reason})`);
    this.name = "AiContentBlockedError";
  }
}

export function isAiConsultationError(error: unknown): error is AiConsultationError {
  return error instanceof AiConsultationError
    || (error instanceof Error
      && (error.name === "AiConsultationError" || error.name === "AiContentBlockedError"));
}

export function isAiContentBlockedError(error: unknown): error is AiContentBlockedError {
  return error instanceof AiContentBlockedError
    || (error instanceof Error && error.name === "AiContentBlockedError");
}

export function isOllamaConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();
  const causeMessage = error.cause instanceof Error
    ? error.cause.message.toLowerCase()
    : String(error.cause ?? "").toLowerCase();

  return message.includes("fetch failed")
    || message.includes("econnrefused")
    || message.includes("enotfound")
    || message.includes("network")
    || causeMessage.includes("econnrefused")
    || causeMessage.includes("fetch failed");
}

export function toAiFailure(error: unknown, context: string): AiConsultationError {
  if (isAiConsultationError(error)) {
    return error;
  }

  return new AiConsultationError(context, error);
}

export function formatAiFailure(
  error: unknown,
  language: UiLanguage = resolveUiLanguage(),
): {
  code: string;
  message: string;
  context?: string;
} {
  if (isAiConsultationError(error)) {
    return {
      code: error.name,
      message: humanizeAiMessage(error.message, error.context, language),
      context: error.context,
    };
  }

  if (error instanceof Error) {
    return {
      code: "Error",
      message: humanizeAiMessage(error.message, undefined, language),
    };
  }

  return {
    code: "Error",
    message: String(error),
  };
}

function tr(language: UiLanguage, ptBr: string, es: string, en: string): string {
  if (language === "es") return es;
  if (language === "en") return en;
  return ptBr;
}

function humanizeAiMessage(
  message: string,
  context?: string,
  language: UiLanguage = "pt-BR",
): string {
  const lower = message.toLowerCase();
  const step = context ? ` (${context})` : "";

  if (
    lower.includes("gemini_api_key")
    || lower.includes("api key not valid")
    || lower.includes("api_key_invalid")
    || lower.includes("gemini responded with status 401")
    || lower.includes("gemini responded with status 403")
  ) {
    return tr(
      language,
      `chave GEMINI_API_KEY ausente ou inválida${step} - configure-a em Motor IA & Ajustes`,
      `clave GEMINI_API_KEY ausente o inválida${step} - configúrala en Motor IA y Ajustes`,
      `missing or invalid GEMINI_API_KEY${step} - configure it in AI & Settings`,
    );
  }

  if (lower.includes("gemini_swipe_model") || lower.includes("gemini_chat_model") || lower.includes("gemini model is not selected")) {
    return tr(
      language,
      `modelo do Gemini não selecionado${step} - carregue os modelos e escolha um em Motor IA & Ajustes`,
      `modelo de Gemini no seleccionado${step} - carga los modelos y elige uno en Motor IA y Ajustes`,
      `Gemini model not selected${step} - load available models and choose one in AI & Settings`,
    );
  }

  if (lower.includes("gemini responded with status 429")) {
    return tr(
      language,
      `limite de cota do Gemini atingido (HTTP 429)${step} - verifique seu plano ou aumente MIN_DELAY_MS`,
      `límite de cuota de Gemini alcanzado (HTTP 429)${step} - revisa tu plan o aumenta MIN_DELAY_MS`,
      `Gemini quota limit reached (HTTP 429)${step} - check your plan or increase MIN_DELAY_MS`,
    );
  }

  if (
    lower.includes("openai_api_key")
    || lower.includes("openai responded with status 401")
    || lower.includes("openai responded with status 403")
  ) {
    return tr(
      language,
      `chave OPENAI_API_KEY ausente ou inválida${step} - configure-a em Motor IA & Ajustes`,
      `clave OPENAI_API_KEY ausente o inválida${step} - configúrala en Motor IA y Ajustes`,
      `missing or invalid OPENAI_API_KEY${step} - configure it in AI & Settings`,
    );
  }

  if (lower.includes("openai_swipe_model") || lower.includes("openai_chat_model") || lower.includes("openai model is not selected")) {
    return tr(
      language,
      `modelo OpenAI compatível não selecionado${step} - informe um modelo em Motor IA & Ajustes`,
      `modelo compatible con OpenAI no seleccionado${step} - elige un modelo en Motor IA y Ajustes`,
      `OpenAI-compatible model not selected${step} - choose a model in AI & Settings`,
    );
  }

  if (lower.includes("openai responded with status 429")) {
    return tr(
      language,
      `limite de cota da API OpenAI compatível atingido (HTTP 429)${step} - verifique seu plano ou aumente MIN_DELAY_MS`,
      `límite de cuota de la API OpenAI alcanzado (HTTP 429)${step} - revisa tu plan o aumenta MIN_DELAY_MS`,
      `OpenAI-compatible quota limit reached (HTTP 429)${step} - check your plan or increase MIN_DELAY_MS`,
    );
  }

  if (!isOllamaConnectionError(new Error(message))) {
    return message;
  }

  if (lower.includes("openai")) {
    return tr(
      language,
      `não foi possível conectar ao endpoint OpenAI compatível${step} - verifique OPENAI_BASE_URL ou sua conexão`,
      `no se pudo conectar con el endpoint compatible con OpenAI${step} - verifica OPENAI_BASE_URL o tu conexión`,
      `could not connect to OpenAI-compatible endpoint${step} - check OPENAI_BASE_URL or your internet connection`,
    );
  }

  if (lower.includes("gemini")) {
    return tr(
      language,
      `não foi possível conectar à API do Gemini${step} - verifique sua conexão com a internet ou GEMINI_BASE_URL`,
      `no se pudo conectar con la API de Gemini${step} - verifica tu conexión a internet o GEMINI_BASE_URL`,
      `could not connect to Gemini API${step} - check your internet connection or GEMINI_BASE_URL`,
    );
  }

  return tr(
    language,
    `não foi possível conectar ao Ollama${step} - verifique se o servidor está rodando em OLLAMA_URL`,
    `no se pudo conectar con Ollama${step} - verifica que el servidor esté corriendo en OLLAMA_URL`,
    `could not connect to Ollama${step} - make sure the server is running at OLLAMA_URL`,
  );
}

export function logAiFailure(
  error: unknown,
  preformatted?: { message: string; context?: string },
): void {
  console.error("\n========================================");
  console.error("  SESSION STOPPED - AI UNAVAILABLE");
  console.error("========================================");

  const formatted = preformatted ?? formatAiFailure(error);

  if (formatted.context) {
    console.error(`  Step:   ${formatted.context}`);
  }

  console.error(`  Reason: ${formatted.message}`);
  console.error("========================================\n");
}

export function exitOnAiFailure(
  error: unknown,
  preformatted?: { message: string; context?: string },
): never {
  logAiFailure(error, preformatted);
  process.exit(1);
}
