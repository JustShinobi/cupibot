import type { UiLanguage } from "../../../shared/types.js";
import type { Translations } from "./types";
import { ptBR } from "./locales/pt-BR";
import { es } from "./locales/es";

export type { Translations } from "./types";

export const DEFAULT_UI_LANGUAGE: UiLanguage = "pt-BR";

export const SUPPORTED_UI_LANGUAGES: readonly UiLanguage[] = ["pt-BR", "es"] as const;

export const TRANSLATIONS: Record<UiLanguage, Translations> = {
  "pt-BR": ptBR,
  es,
};

export function normalizeUiLanguage(value: string | null | undefined): UiLanguage {
  if (!value) {
    return DEFAULT_UI_LANGUAGE;
  }

  const normalized = value.trim().toLowerCase();

  if (
    normalized === "es"
    || normalized.startsWith("es-")
    || normalized === "espanol"
    || normalized === "español"
  ) {
    return "es";
  }

  return "pt-BR";
}

export function getTranslations(language: UiLanguage): Translations {
  return TRANSLATIONS[language] ?? TRANSLATIONS[DEFAULT_UI_LANGUAGE];
}
