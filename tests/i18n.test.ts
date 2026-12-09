import { describe, expect, it } from "vitest";
import {
  DEFAULT_UI_LANGUAGE,
  getTranslations,
  normalizeUiLanguage,
  SUPPORTED_UI_LANGUAGES,
  TRANSLATIONS,
} from "../desktop/renderer/src/i18n/translations.js";
import { hasTemplatePlaceholder } from "../desktop/renderer/src/utils/format.js";
import { resolveUiLanguage } from "../src/config/env.js";
import { AiConsultationError, formatAiFailure } from "../src/infrastructure/ai/ai-error.js";

function collectLeafPaths(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") {
    return [prefix];
  }

  if (Array.isArray(value)) {
    return value.flatMap((item, idx) => collectLeafPaths(item, `${prefix}[${idx}]`));
  }

  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    collectLeafPaths(child, prefix ? `${prefix}.${key}` : key));
}

function assertNoEmptyStrings(value: unknown, pathLabel = "root"): void {
  if (typeof value === "string") {
    expect(value.trim().length, `empty translation at ${pathLabel}`).toBeGreaterThan(0);

    return;
  }

  if (typeof value === "function") {
    const rendered = (value as (a: unknown, b: unknown) => string)(100, 150);
    expect(rendered.trim().length, `empty fn translation at ${pathLabel}`).toBeGreaterThan(0);

    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoEmptyStrings(item, `${pathLabel}[${idx}]`));

    return;
  }

  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      assertNoEmptyStrings(v, `${pathLabel}.${k}`);
    }
  }
}

describe("UI i18n (pt-BR default + es + en)", () => {
  it("resolves pt-BR, es, and en accurately", () => {
    expect(DEFAULT_UI_LANGUAGE).toBe("pt-BR");
    expect(SUPPORTED_UI_LANGUAGES).toEqual(["pt-BR", "es", "en"]);
    expect(normalizeUiLanguage(undefined)).toBe("pt-BR");
    expect(normalizeUiLanguage("pt-BR")).toBe("pt-BR");
    expect(normalizeUiLanguage("pt")).toBe("pt-BR");
    expect(normalizeUiLanguage("es")).toBe("es");
    expect(normalizeUiLanguage("es-CO")).toBe("es");
    expect(normalizeUiLanguage("en")).toBe("en");
    expect(normalizeUiLanguage("en-US")).toBe("en");
    expect(normalizeUiLanguage("english")).toBe("en");
    expect(resolveUiLanguage("es")).toBe("es");
    expect(resolveUiLanguage("en")).toBe("en");
    expect(resolveUiLanguage("en-GB")).toBe("en");
    expect(resolveUiLanguage("pt-BR")).toBe("pt-BR");
  });

  it("maintains strict 1:1:1 key parity and non-empty strings across pt-BR, es, and en", () => {
    const ptPaths = collectLeafPaths(TRANSLATIONS["pt-BR"]).sort();
    const esPaths = collectLeafPaths(TRANSLATIONS.es).sort();
    const enPaths = collectLeafPaths(TRANSLATIONS.en).sort();

    expect(ptPaths).toEqual(esPaths);
    expect(ptPaths).toEqual(enPaths);
    assertNoEmptyStrings(getTranslations("pt-BR"), "pt-BR");
    assertNoEmptyStrings(getTranslations("es"), "es");
    assertNoEmptyStrings(getTranslations("en"), "en");

    expect(getTranslations("pt-BR").preferences.context.placeholderWarning).toContain("[sua cidade]");
    expect(getTranslations("pt-BR").preferences.context.placeholderWarning).not.toContain("[tu ciudad]");
    expect(getTranslations("en").preferences.context.placeholderWarning).toContain("[your city]");
    expect(getTranslations("en").preferences.context.placeholderWarning).not.toContain("[tu ciudad]");
    expect(getTranslations("es").preferences.context.placeholderWarning).toContain("[tu ciudad]");

    expect(hasTemplatePlaceholder("sou de [sua cidade]")).toBe(true);
    expect(hasTemplatePlaceholder("@seu_usuario")).toBe(true);
    expect(hasTemplatePlaceholder("@tu_usuario")).toBe(true);
    expect(hasTemplatePlaceholder("@your_handle")).toBe(true);
    expect(hasTemplatePlaceholder("sou de Curitiba, @rafael_cwb")).toBe(false);
  });

  it("formats AI failures in pt-BR, es, and en for both Ollama and Gemini", () => {
    const geminiAuthErr = new AiConsultationError(
      "gemini setup",
      "GEMINI_API_KEY is missing",
    );
    expect(formatAiFailure(geminiAuthErr, "pt-BR").message).toContain("Motor IA & Ajustes");
    expect(formatAiFailure(geminiAuthErr, "es").message).toContain("Motor IA y Ajustes");
    expect(formatAiFailure(geminiAuthErr, "en").message).toContain("AI & Settings");

    const geminiQuotaErr = new AiConsultationError(
      "scoring",
      "gemini responded with status 429",
    );
    expect(formatAiFailure(geminiQuotaErr, "pt-BR").message).toContain("HTTP 429");
    expect(formatAiFailure(geminiQuotaErr, "es").message).toContain("HTTP 429");
    expect(formatAiFailure(geminiQuotaErr, "en").message).toContain("HTTP 429");

    const ollamaConnErr = new AiConsultationError("startup", new TypeError("fetch failed"));
    expect(formatAiFailure(ollamaConnErr, "pt-BR").message).toContain("não foi possível conectar ao Ollama");
    expect(formatAiFailure(ollamaConnErr, "es").message).toContain("no se pudo conectar con Ollama");
    expect(formatAiFailure(ollamaConnErr, "en").message).toContain("could not connect to Ollama");
  });
});
