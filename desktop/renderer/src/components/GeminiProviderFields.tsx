import { useCallback, useEffect, useMemo, useState } from "react";
import type { GeminiModelOption, GeminiThinkingLevel } from "../../../shared/ipc.js";
import { useI18n } from "../context/I18nContext";

const ALL_THINKING_LEVELS: readonly GeminiThinkingLevel[] = [
  "default",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
];

interface GeminiProviderFieldsProps {
  apiKey: string;
  baseUrl: string;
  swipeModel: string;
  chatModel: string;
  thinkingLevel: GeminiThinkingLevel;
  revealed: boolean;
  onToggleReveal: () => void;
  onChangeField: (key: string, value: string) => void;
}

export function GeminiProviderFields({
  apiKey,
  baseUrl,
  swipeModel,
  chatModel,
  thinkingLevel,
  revealed,
  onToggleReveal,
  onChangeField,
}: GeminiProviderFieldsProps) {
  const { t } = useI18n();
  const [models, setModels] = useState<GeminiModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const fetchModels = useCallback(async (keyToUse: string, urlToUse: string) => {
    if (keyToUse.trim().length < 10 || !window.cupibot?.listGeminiModels) {
      setModels([]);
      setLoadError("");

      return;
    }

    setLoading(true);
    setLoadError("");

    try {
      const fetched = await window.cupibot.listGeminiModels(keyToUse.trim(), urlToUse.trim() || undefined);
      setModels(fetched);
    } catch (error) {
      setModels([]);
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (apiKey.trim().length < 10) {
      setModels([]);
      setLoadError("");

      return;
    }

    const timer = window.setTimeout(() => {
      void fetchModels(apiKey, baseUrl);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [apiKey, baseUrl, fetchModels]);

  const availableThinkingLevels = useMemo<GeminiThinkingLevel[]>(() => {
    const selected = [swipeModel, chatModel]
      .filter(Boolean)
      .map((id) => models.find((m) => m.id === id))
      .filter((m): m is GeminiModelOption => m !== undefined);

    if (selected.length === 0) {
      return [...ALL_THINKING_LEVELS];
    }

    return ALL_THINKING_LEVELS.filter((level) =>
      selected.every((model) => model.supportedThinkingLevels.includes(level)));
  }, [models, swipeModel, chatModel]);

  useEffect(() => {
    if (!availableThinkingLevels.includes(thinkingLevel)) {
      const fallback = availableThinkingLevels.includes("low") ? "low" : "default";
      onChangeField("GEMINI_THINKING_LEVEL", fallback);
    }
  }, [availableThinkingLevels, thinkingLevel, onChangeField]);

  const renderModelOptions = (currentValue: string) => {
    const hasCurrentInList = models.some((m) => m.id === currentValue);
    const placeholder = apiKey.trim().length < 10
      ? t.envPage.enterKeyToLoadModels
      : t.envPage.selectModelPlaceholder;

    return (
      <>
        <option value="">{placeholder}</option>
        {currentValue && !hasCurrentInList && (
          <option value={currentValue}>{currentValue}</option>
        )}
        {models.map((model) => (
          <option key={model.id} value={model.id}>
            {model.displayName !== model.id ? `${model.displayName} (${model.id})` : model.id}
          </option>
        ))}
      </>
    );
  };

  return (
    <div className="gemini-quick-fields">
      <div className="field">
        <label htmlFor="quick-gemini-api-key">{t.envPage.geminiApiKeyLabel}</label>
        <p id="gemini-key-hint" className="field-hint">{t.envPage.geminiApiKeyHint}</p>
        <div className="secret-input-row">
          <input
            id="quick-gemini-api-key"
            name="GEMINI_API_KEY"
            type={revealed ? "text" : "password"}
            value={apiKey}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="gemini-key-hint"
            onChange={(e) => onChangeField("GEMINI_API_KEY", e.target.value)}
          />
          <button
            type="button"
            className="secondary secret-toggle-btn"
            aria-pressed={revealed}
            onClick={onToggleReveal}
          >
            {revealed ? t.envPage.hideSecret : t.envPage.showSecret}
          </button>
          <button
            type="button"
            className="secondary secret-toggle-btn"
            disabled={loading || apiKey.trim().length < 10}
            onClick={() => {
              void fetchModels(apiKey, baseUrl);
            }}
          >
            {loading ? t.envPage.loadingModelsButton : t.envPage.loadModelsButton}
          </button>
        </div>
        {loadError && <p className="error-text" role="alert">{loadError}</p>}
        {!loadError && models.length > 0 && (
          <p className="success-text" role="status">{t.envPage.modelsLoadedStatus(models.length)}</p>
        )}
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="quick-gemini-swipe-model">{t.envPage.geminiSwipeModelLabel}</label>
          <select
            id="quick-gemini-swipe-model"
            name="GEMINI_SWIPE_MODEL"
            value={swipeModel}
            disabled={models.length === 0 && !swipeModel}
            onChange={(e) => onChangeField("GEMINI_SWIPE_MODEL", e.target.value)}
          >
            {renderModelOptions(swipeModel)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="quick-gemini-chat-model">{t.envPage.geminiChatModelLabel}</label>
          <select
            id="quick-gemini-chat-model"
            name="GEMINI_CHAT_MODEL"
            value={chatModel}
            disabled={models.length === 0 && !chatModel}
            onChange={(e) => onChangeField("GEMINI_CHAT_MODEL", e.target.value)}
          >
            {renderModelOptions(chatModel)}
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="quick-gemini-thinking-level">{t.envPage.geminiThinkingLevelLabel}</label>
        <p id="gemini-thinking-hint" className="field-hint">{t.envPage.geminiThinkingLevelHint}</p>
        <select
          id="quick-gemini-thinking-level"
          name="GEMINI_THINKING_LEVEL"
          value={thinkingLevel}
          aria-describedby="gemini-thinking-hint"
          onChange={(e) => onChangeField("GEMINI_THINKING_LEVEL", e.target.value)}
        >
          {availableThinkingLevels.map((level) => (
            <option key={level} value={level}>
              {t.envPage.thinkingLevels[level]}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
