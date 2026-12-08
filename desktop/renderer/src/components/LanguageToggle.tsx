import type { UiLanguage } from "../../../shared/types.js";
import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";

const OPTIONS: ReadonlyArray<{ code: UiLanguage; label: string }> = [
  { code: "pt-BR", label: "PT" },
  { code: "es", label: "ES" },
  { code: "en", label: "EN" },
];

export function LanguageToggle() {
  const { language, setLanguage, t } = useI18n();
  const { play } = useSound();

  const handleSelect = (next: UiLanguage) => {
    if (next === language) {
      return;
    }

    play("toggle");
    setLanguage(next);
  };

  return (
    <div className="language-toggle" role="group" aria-label={t.sidebar.languageGroupLabel}>
      {OPTIONS.map((option) => {
        const active = language === option.code;

        return (
          <button
            key={option.code}
            type="button"
            className={`language-toggle-btn ${active ? "active" : ""}`}
            aria-pressed={active}
            onClick={() => handleSelect(option.code)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
