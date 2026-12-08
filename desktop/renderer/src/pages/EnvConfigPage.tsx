import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { AiProviderId, EnvVariable, GeminiThinkingLevel } from "../../../shared/ipc.js";
import { GeminiProviderFields } from "../components/GeminiProviderFields";
import { PageShell } from "../components/PageShell";
import { useI18n } from "../context/I18nContext";
import { getTranslations, normalizeUiLanguage } from "../i18n/translations";

const SECRET_KEY_RE = /(API_KEY|SECRET|TOKEN|PASSWORD)$/i;
const VALID_THINKING_LEVELS = new Set<GeminiThinkingLevel>([
  "default",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
]);

interface EnvRowState {
  rowId: number;
  variable: EnvVariable;
}

export function EnvConfigPage() {
  const { language, setLanguage, t } = useI18n();
  const nextRowIdRef = useRef(1);
  const [rows, setRows] = useState<EnvRowState[]>([]);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    void window.cupibot.readEnv().then((loaded) => {
      setRows(
        loaded.map((variable) => ({
          rowId: nextRowIdRef.current++,
          variable,
        })),
      );
    });
  }, []);

  useEffect(() => {
    setRows((prev) => {
      if (prev.length === 0) {
        return prev;
      }

      const idx = prev.findIndex((item) => item.variable.key === "UI_LANGUAGE");

      if (idx >= 0) {
        if (prev[idx]?.variable.value === language) {
          return prev;
        }

        return prev.map((item, i) =>
          i === idx ? { ...item, variable: { ...item.variable, value: language } } : item);
      }

      return [...prev, { rowId: nextRowIdRef.current++, variable: { key: "UI_LANGUAGE", value: language } }];
    });
  }, [language]);

  const getVarValue = (key: string, fallback = ""): string =>
    rows.find((item) => item.variable.key === key)?.variable.value ?? fallback;

  const upsertByKey = useCallback((key: string, value: string) => {
    setRows((prev) => {
      const idx = prev.findIndex((item) => item.variable.key === key);

      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, variable: { ...item.variable, value } } : item);
      }

      return [...prev, { rowId: nextRowIdRef.current++, variable: { key, value } }];
    });
  }, []);

  const updateRow = (rowId: number, field: "key" | "value", value: string) => {
    setRows((prev) =>
      prev.map((item) =>
        item.rowId === rowId ? { ...item, variable: { ...item.variable, [field]: value } } : item));
  };

  const toggleSecret = (key: string) => {
    setRevealedSecrets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const variables = rows.map((row) => row.variable);
    await window.cupibot.writeEnv(variables);

    const savedLang = variables.find((v) => v.key === "UI_LANGUAGE")?.value;
    const targetLang = savedLang ? normalizeUiLanguage(savedLang) : language;

    if (targetLang !== language) {
      setLanguage(targetLang);
    }

    const activeTranslations = getTranslations(targetLang);
    const validation = await window.cupibot.validateConfig();
    setErrors(validation.errors);
    setHasError(!validation.ok);
    setMessage(validation.ok ? activeTranslations.envPage.savedOk : activeTranslations.envPage.savedWithErrors);
  };

  const activeProvider: AiProviderId = getVarValue("AI_PROVIDER", "ollama").toLowerCase() === "gemini"
    ? "gemini"
    : "ollama";
  const rawThinking = getVarValue("GEMINI_THINKING_LEVEL", "default").toLowerCase() as GeminiThinkingLevel;
  const thinkingLevel: GeminiThinkingLevel = VALID_THINKING_LEVELS.has(rawThinking)
    ? rawThinking
    : "default";

  return (
    <PageShell title={t.envPage.title} subtitle={t.envPage.subtitle}>
      <form onSubmit={save}>
        <div className="actions">
          <button type="submit">{t.envPage.saveButton}</button>
        </div>
        {message && (
          <p className={hasError ? "error-text" : "success-text"} role={hasError ? "alert" : "status"}>
            {message}
          </p>
        )}
        {errors.length > 0 && (
          <div className="card error-text" role="alert">
            {errors.map((error) => (
              <div key={error}>{error}</div>
            ))}
          </div>
        )}

        <div className="card card-glow">
          <h2>{t.envPage.providerSectionTitle}</h2>
          <fieldset className="provider-fieldset">
            <legend>{t.envPage.providerLegend}</legend>
            <div className="provider-options">
              <div className={`provider-option ${activeProvider === "ollama" ? "selected" : ""}`}>
                <input
                  type="radio"
                  id="provider-ollama"
                  name="aiProvider"
                  value="ollama"
                  checked={activeProvider === "ollama"}
                  onChange={() => upsertByKey("AI_PROVIDER", "ollama")}
                />
                <label htmlFor="provider-ollama">
                  <strong>{t.envPage.ollamaOptionTitle}</strong>
                  <span>{t.envPage.ollamaOptionDesc}</span>
                </label>
              </div>
              <div className={`provider-option ${activeProvider === "gemini" ? "selected" : ""}`}>
                <input
                  type="radio"
                  id="provider-gemini"
                  name="aiProvider"
                  value="gemini"
                  checked={activeProvider === "gemini"}
                  onChange={() => upsertByKey("AI_PROVIDER", "gemini")}
                />
                <label htmlFor="provider-gemini">
                  <strong>{t.envPage.geminiOptionTitle}</strong>
                  <span>{t.envPage.geminiOptionDesc}</span>
                </label>
              </div>
            </div>
          </fieldset>

          {activeProvider === "gemini" && (
            <GeminiProviderFields
              apiKey={getVarValue("GEMINI_API_KEY")}
              baseUrl={getVarValue("GEMINI_BASE_URL")}
              swipeModel={getVarValue("GEMINI_SWIPE_MODEL")}
              chatModel={getVarValue("GEMINI_CHAT_MODEL")}
              thinkingLevel={thinkingLevel}
              revealed={Boolean(revealedSecrets["GEMINI_API_KEY"])}
              onToggleReveal={() => toggleSecret("GEMINI_API_KEY")}
              onChangeField={upsertByKey}
            />
          )}
        </div>

        <div className="card">
          <h2>{t.envPage.allVariablesTitle}</h2>
          {rows.map(({ rowId, variable }) => {
            const isSecret = SECRET_KEY_RE.test(variable.key);
            const revealed = Boolean(revealedSecrets[variable.key]);
            const keyId = `env-key-${rowId}`;
            const valId = `env-val-${rowId}`;
            const hintId = variable.comment ? `env-hint-${rowId}` : undefined;

            return (
              <div key={rowId} className="env-row">
                {variable.comment && (
                  <p id={hintId} className="field-hint">{variable.comment}</p>
                )}
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor={keyId}>{t.envPage.keyLabel}</label>
                    <input
                      id={keyId}
                      name={`key_${rowId}`}
                      value={variable.key}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => updateRow(rowId, "key", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={valId}>{t.envPage.valueLabel}</label>
                    <div className={isSecret ? "secret-input-row" : undefined}>
                      <input
                        id={valId}
                        name={`val_${rowId}`}
                        type={isSecret && !revealed ? "password" : "text"}
                        value={variable.value}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-describedby={hintId}
                        onChange={(e) => updateRow(rowId, "value", e.target.value)}
                      />
                      {isSecret && (
                        <button
                          type="button"
                          className="secondary secret-toggle-btn"
                          aria-pressed={revealed}
                          onClick={() => toggleSecret(variable.key)}
                        >
                          {revealed ? t.envPage.hideSecret : t.envPage.showSecret}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </form>
    </PageShell>
  );
}
