import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { UiLanguage } from "../../../shared/types.js";
import {
  DEFAULT_UI_LANGUAGE,
  getTranslations,
  normalizeUiLanguage,
  type Translations,
} from "../i18n/translations";

const STORAGE_KEY = "cupibot.uiLanguage";

export const UI_LANGUAGE_PERSISTED_EVENT = "cupibot:ui-language-persisted";

interface I18nContextValue {
  language: UiLanguage;
  setLanguage: (language: UiLanguage) => void;
  t: Translations;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readInitialLanguage(): UiLanguage {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);

    if (stored) {
      return normalizeUiLanguage(stored);
    }
  } catch {
    // ignore storage errors
  }

  return DEFAULT_UI_LANGUAGE;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<UiLanguage>(readInitialLanguage);
  const userToggledRef = useRef(false);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (!window.cupibot?.getUiLanguage) {
      return;
    }

    void window.cupibot.getUiLanguage().then((backendLang) => {
      if (userToggledRef.current) {
        return;
      }

      const resolved = normalizeUiLanguage(backendLang);
      setLanguageState(resolved);

      try {
        window.localStorage.setItem(STORAGE_KEY, resolved);
      } catch {
        // ignore storage errors
      }
    });
  }, []);

  const setLanguage = useCallback((nextLanguage: UiLanguage) => {
    userToggledRef.current = true;
    const resolved = normalizeUiLanguage(nextLanguage);
    setLanguageState(resolved);

    try {
      window.localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // ignore storage errors
    }

    if (window.cupibot?.setUiLanguage) {
      void window.cupibot.setUiLanguage(resolved).then(() => {
        window.dispatchEvent(new CustomEvent(UI_LANGUAGE_PERSISTED_EVENT, { detail: resolved }));
      }).catch(() => {});
    }
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      t: getTranslations(language),
    }),
    [language, setLanguage],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);

  if (!context) {
    throw new Error("useI18n must be used within I18nProvider");
  }

  return context;
}
