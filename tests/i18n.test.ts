import { describe, expect, it } from "vitest";
import {
  DEFAULT_UI_LANGUAGE,
  getTranslations,
  normalizeUiLanguage,
  TRANSLATIONS,
} from "../desktop/renderer/src/i18n/translations.js";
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
    const rendered = (value as (mode: string, seconds: number) => string)("tinder-swipe", 42);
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

describe("UI i18n (pt-BR default + es secondary)", () => {
  it("uses pt-BR as the default UI language", () => {
    expect(DEFAULT_UI_LANGUAGE).toBe("pt-BR");
    expect(normalizeUiLanguage(undefined)).toBe("pt-BR");
    expect(normalizeUiLanguage("pt-BR")).toBe("pt-BR");
    expect(normalizeUiLanguage("pt")).toBe("pt-BR");
    expect(normalizeUiLanguage("es")).toBe("es");
    expect(normalizeUiLanguage("es-CO")).toBe("es");
    expect(resolveUiLanguage("es")).toBe("es");
    expect(resolveUiLanguage("pt-BR")).toBe("pt-BR");
  });

  it("maintains strict 1:1 key parity and non-empty strings across pt-BR and es", () => {
    const ptPaths = collectLeafPaths(TRANSLATIONS["pt-BR"]).sort();
    const esPaths = collectLeafPaths(TRANSLATIONS.es).sort();

    expect(ptPaths).toEqual(esPaths);
    assertNoEmptyStrings(getTranslations("pt-BR"), "pt-BR");
    assertNoEmptyStrings(getTranslations("es"), "es");
  });

  it("formats AI failures in pt-BR and es for both Ollama and Gemini", () => {
    const geminiAuthErr = new AiConsultationError(
      "gemini setup",
      "GEMINI_API_KEY is missing",
    );
    expect(formatAiFailure(geminiAuthErr, "pt-BR").message).toContain("Variáveis .env");
    expect(formatAiFailure(geminiAuthErr, "es").message).toContain("Variables .env");

    const geminiQuotaErr = new AiConsultationError(
      "scoring",
      "gemini responded with status 429",
    );
    expect(formatAiFailure(geminiQuotaErr, "pt-BR").message).toContain("HTTP 429");
    expect(formatAiFailure(geminiQuotaErr, "es").message).toContain("HTTP 429");

    const ollamaConnErr = new AiConsultationError("startup", new TypeError("fetch failed"));
    expect(formatAiFailure(ollamaConnErr, "pt-BR").message).toContain("não foi possível conectar ao Ollama");
    expect(formatAiFailure(ollamaConnErr, "es").message).toContain("no se pudo conectar con Ollama");
  });
});
