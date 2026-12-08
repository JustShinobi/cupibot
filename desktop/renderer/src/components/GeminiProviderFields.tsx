import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GeminiModelOption, GeminiThinkingLevel } from "../../../shared/ipc.js";
import { useI18n } from "../context/I18nContext";
import { Icons } from "./Icons";

const ALL_THINKING_LEVELS: readonly GeminiThinkingLevel[] = [
  "default",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
];

function stripModelsPrefix(modelId: string): string {
  return modelId.trim().replace(/^models\//i, "");
}

interface GeminiProviderFieldsProps {
  apiKey: string;
  baseUrl: string;
  maxRetries: string;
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
  maxRetries,
  swipeModel,
  chatModel,
  thinkingLevel,
  revealed,
  onToggleReveal,
  onChangeField,
}: GeminiProviderFieldsProps) {
  const { t } = useI18n();
  const requestIdRef = useRef(0);
  const [models, setModels] = useState<GeminiModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const cleanSwipeModel = stripModelsPrefix(swipeModel);
  const cleanChatModel = stripModelsPrefix(chatModel);

  const fetchModels = useCallback(async (keyToUse: string, urlToUse: string) => {
    const requestId = ++requestIdRef.current;

    if (keyToUse.trim().length < 10 || !window.cupibot?.listGeminiModels) {
      setModels([]);
      setLoadError("");
      setLoading(false);

      return;
    }

    setLoading(true);
    setLoadError("");

    try {
      const fetched = await window.cupibot.listGeminiModels(
        keyToUse.trim(),
        urlToUse.trim() || undefined,
      );

      if (requestId !== requestIdRef.current) {
        return;
      }

      setModels(fetched);
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return;
      }

      setModels([]);
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (apiKey.trim().length < 10) {
      requestIdRef.current++;
      setModels([]);
      setLoadError("");
      setLoading(false);

      return;
    }

    const timer = window.setTimeout(() => {
      void fetchModels(apiKey, baseUrl);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [apiKey, baseUrl, fetchModels]);

  const availableThinkingLevels = useMemo<GeminiThinkingLevel[]>(() => {
    const selected = [cleanSwipeModel, cleanChatModel]
      .filter(Boolean)
      .map((id) => models.find((m) => m.id === id))
      .filter((m): m is GeminiModelOption => m !== undefined);

    if (selected.length === 0) {
      return [...ALL_THINKING_LEVELS];
    }

    return ALL_THINKING_LEVELS.filter((level) =>
      selected.every((model) => model.supportedThinkingLevels.includes(level)));
  }, [models, cleanSwipeModel, cleanChatModel]);

  useEffect(() => {
    if (!availableThinkingLevels.includes(thinkingLevel)) {
      const fallback = availableThinkingLevels.includes("low") ? "low" : "default";
      onChangeField("GEMINI_THINKING_LEVEL", fallback);
    }
  }, [availableThinkingLevels, thinkingLevel, onChangeField]);

  const renderModelOptions = (currentCleanValue: string) => {
    const hasCurrentInList = models.some((m) => m.id === currentCleanValue);
    const placeholder = apiKey.trim().length < 10
      ? t.settings.enterKeyToLoadModels
      : t.settings.selectModelPlaceholder;

    return (
      <>
        <option value="">{placeholder}</option>
        {currentCleanValue && !hasCurrentInList && (
          <option value={currentCleanValue}>{currentCleanValue}</option>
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
    <div className="provider-subpanel">
      <div className="field">
        <label htmlFor="quick-gemini-api-key">{t.settings.geminiApiKeyLabel}</label>
        <p id="gemini-key-hint" className="field-hint">{t.settings.geminiApiKeyHint}</p>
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
            className="secondary"
            aria-pressed={revealed}
            onClick={onToggleReveal}
          >
            {revealed ? <Icons.EyeOff size={15} /> : <Icons.Eye size={15} />}
            {revealed ? t.settings.hideSecret : t.settings.showSecret}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={loading || apiKey.trim().length < 10}
            onClick={() => {
              void fetchModels(apiKey, baseUrl);
            }}
          >
            <Icons.Refresh size={15} />
            {loading ? t.settings.loadingModelsButton : t.settings.loadModelsButton}
          </button>
        </div>
        {loadError && <p className="error-text" role="alert">{loadError}</p>}
        {!loadError && models.length > 0 && (
          <p className="success-text" role="status">{t.settings.modelsLoadedStatus(models.length)}</p>
        )}
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="quick-gemini-swipe-model">{t.settings.geminiSwipeModelLabel}</label>
          <select
            id="quick-gemini-swipe-model"
            name="GEMINI_SWIPE_MODEL"
            value={cleanSwipeModel}
            disabled={models.length === 0 && !cleanSwipeModel}
            onChange={(e) => onChangeField("GEMINI_SWIPE_MODEL", e.target.value)}
          >
            {renderModelOptions(cleanSwipeModel)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="quick-gemini-chat-model">{t.settings.geminiChatModelLabel}</label>
          <select
            id="quick-gemini-chat-model"
            name="GEMINI_CHAT_MODEL"
            value={cleanChatModel}
            disabled={models.length === 0 && !cleanChatModel}
            onChange={(e) => onChangeField("GEMINI_CHAT_MODEL", e.target.value)}
          >
            {renderModelOptions(cleanChatModel)}
          </select>
        </div>
      </div>

      <div className="grid-3">
        <div className="field">
          <label htmlFor="quick-gemini-thinking-level">{t.settings.geminiThinkingLevelLabel}</label>
          <select
            id="quick-gemini-thinking-level"
            name="GEMINI_THINKING_LEVEL"
            value={thinkingLevel}
            onChange={(e) => onChangeField("GEMINI_THINKING_LEVEL", e.target.value)}
          >
            {availableThinkingLevels.map((level) => (
              <option key={level} value={level}>
                {t.settings.thinkingLevels[level]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="gemini-base-url">{t.settings.geminiBaseUrlLabel}</label>
          <input
            id="gemini-base-url"
            type="url"
            value={baseUrl}
            placeholder="https://generativelanguage.googleapis.com/v1beta"
            spellCheck={false}
            onChange={(e) => onChangeField("GEMINI_BASE_URL", e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="gemini-max-retries">{t.settings.geminiMaxRetriesLabel}</label>
          <input
            id="gemini-max-retries"
            type="number"
            min={0}
            max={10}
            value={maxRetries}
            onChange={(e) => onChangeField("GEMINI_MAX_RETRIES", e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
