import type { UiLanguage } from "./types.js";

export type CanonicalAiLanguageFolder = "portugues" | "espanol" | "english";

export function canonicalAiLanguageFolder(uiLanguage: UiLanguage): CanonicalAiLanguageFolder {
  if (uiLanguage === "es") return "espanol";
  if (uiLanguage === "en") return "english";
  return "portugues";
}

export function normalizeAiLanguageFolder(
  rawValue: string,
  fallbackUiLanguage?: UiLanguage,
): string {
  const cleaned = rawValue.trim().toLowerCase();

  if (!cleaned || cleaned === "auto") {
    return fallbackUiLanguage ? canonicalAiLanguageFolder(fallbackUiLanguage) : "auto";
  }

  if (cleaned === "pt" || cleaned === "pt-br" || cleaned === "pt_br" || cleaned === "português") {
    return "portugues";
  }

  if (cleaned === "es" || cleaned.startsWith("es-") || cleaned === "español") {
    return "espanol";
  }

  if (cleaned === "en" || cleaned.startsWith("en-")) {
    return "english";
  }

  return cleaned;
}
