import { useEffect, useState, type FormEvent } from "react";
import type { AiProviderId, EnvVariable } from "../../../shared/ipc.js";
import { PageShell } from "../components/PageShell";
import { useI18n } from "../context/I18nContext";

const SECRET_KEY_RE = /(API_KEY|SECRET|TOKEN|PASSWORD)$/i;

export function EnvConfigPage() {
  const { language, t } = useI18n();
  const [variables, setVariables] = useState<EnvVariable[]>([]);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    void window.cupibot.readEnv().then(setVariables);
  }, [language]);

  const getVarValue = (key: string, fallback = ""): string =>
    variables.find((item) => item.key === key)?.value ?? fallback;

  const upsertByKey = (key: string, value: string) => {
    setVariables((prev) => {
      const idx = prev.findIndex((item) => item.key === key);

      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, value } : item));
      }

      return [...prev, { key, value }];
    });
  };

  const updateVariable = (index: number, field: "key" | "value", value: string) => {
    setVariables((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  const toggleSecret = (key: string) => {
    setRevealedSecrets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await window.cupibot.writeEnv(variables);
    const validation = await window.cupibot.validateConfig();
    setErrors(validation.errors);
    setHasError(!validation.ok);
    setMessage(validation.ok ? t.envPage.savedOk : t.envPage.savedWithErrors);
  };

  const activeProvider: AiProviderId = getVarValue("AI_PROVIDER", "ollama").toLowerCase() === "gemini"
    ? "gemini"
    : "ollama";
  const geminiKeyRevealed = Boolean(revealedSecrets["GEMINI_API_KEY"]);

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
            <div className="gemini-quick-fields">
              <div className="field">
                <label htmlFor="quick-gemini-api-key">{t.envPage.geminiApiKeyLabel}</label>
                <p id="gemini-key-hint" className="field-hint">{t.envPage.geminiApiKeyHint}</p>
                <div className="secret-input-row">
                  <input
                    id="quick-gemini-api-key"
                    name="GEMINI_API_KEY"
                    type={geminiKeyRevealed ? "text" : "password"}
                    value={getVarValue("GEMINI_API_KEY")}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-describedby="gemini-key-hint"
                    onChange={(e) => upsertByKey("GEMINI_API_KEY", e.target.value)}
                  />
                  <button
                    type="button"
                    className="secondary secret-toggle-btn"
                    aria-pressed={geminiKeyRevealed}
                    onClick={() => toggleSecret("GEMINI_API_KEY")}
                  >
                    {geminiKeyRevealed ? t.envPage.hideSecret : t.envPage.showSecret}
                  </button>
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="quick-gemini-swipe-model">{t.envPage.geminiSwipeModelLabel}</label>
                  <input
                    id="quick-gemini-swipe-model"
                    name="GEMINI_SWIPE_MODEL"
                    value={getVarValue("GEMINI_SWIPE_MODEL", "gemini-2.5-flash")}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => upsertByKey("GEMINI_SWIPE_MODEL", e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="quick-gemini-chat-model">{t.envPage.geminiChatModelLabel}</label>
                  <input
                    id="quick-gemini-chat-model"
                    name="GEMINI_CHAT_MODEL"
                    value={getVarValue("GEMINI_CHAT_MODEL", "gemini-2.5-flash")}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => upsertByKey("GEMINI_CHAT_MODEL", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <h2>{t.envPage.allVariablesTitle}</h2>
          {variables.map((variable, index) => {
            const isSecret = SECRET_KEY_RE.test(variable.key);
            const revealed = Boolean(revealedSecrets[variable.key]);
            const keyId = `env-key-${index}`;
            const valId = `env-val-${index}`;
            const hintId = variable.comment ? `env-hint-${index}` : undefined;

            return (
              <div key={`${variable.key}-${index}`} className="env-row">
                {variable.comment && (
                  <p id={hintId} className="field-hint">{variable.comment}</p>
                )}
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor={keyId}>{t.envPage.keyLabel}</label>
                    <input
                      id={keyId}
                      name={`key_${index}`}
                      value={variable.key}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => updateVariable(index, "key", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={valId}>{t.envPage.valueLabel}</label>
                    <div className={isSecret ? "secret-input-row" : undefined}>
                      <input
                        id={valId}
                        name={`val_${index}`}
                        type={isSecret && !revealed ? "password" : "text"}
                        value={variable.value}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-describedby={hintId}
                        onChange={(e) => updateVariable(index, "value", e.target.value)}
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
