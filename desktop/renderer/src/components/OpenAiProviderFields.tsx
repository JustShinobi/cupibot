import { useCallback, useState } from "react";
import type { OpenAiModelOption } from "../../../shared/ipc.js";
import { useI18n } from "../context/I18nContext";
import { Icons } from "./Icons";

interface OpenAiProviderFieldsProps {
  apiKey: string;
  baseUrl: string;
  maxRetries: string;
  swipeModel: string;
  chatModel: string;
  revealed: boolean;
  onToggleReveal: () => void;
  onChangeField: (key: string, value: string) => void;
}

export function OpenAiProviderFields({
  apiKey,
  baseUrl,
  maxRetries,
  swipeModel,
  chatModel,
  revealed,
  onToggleReveal,
  onChangeField,
}: OpenAiProviderFieldsProps) {
  const { t } = useI18n();
  const [models, setModels] = useState<OpenAiModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const fetchModels = useCallback(async () => {
    if (!window.cupibot?.listOpenAiModels) {
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const list = await window.cupibot.listOpenAiModels(apiKey.trim(), baseUrl.trim() || undefined);
      setModels(list);
    } catch (error) {
      setModels([]);
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [apiKey, baseUrl]);

  return (
    <div className="provider-subpanel">
      <div className="field">
        <label htmlFor="openai-api-key">{t.settings.openaiApiKeyLabel}</label>
        <p className="field-hint">{t.settings.openaiApiKeyHint}</p>
        <div className="secret-input-row">
          <input
            id="openai-api-key"
            name="OPENAI_API_KEY"
            type={revealed ? "text" : "password"}
            value={apiKey}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => onChangeField("OPENAI_API_KEY", e.target.value)}
          />
          <button
            type="button"
            className="secondary compact-btn"
            onClick={onToggleReveal}
          >
            {revealed ? <Icons.EyeOff size={14} /> : <Icons.Eye size={14} />}
            {revealed ? t.settings.hideSecret : t.settings.showSecret}
          </button>
          <button
            type="button"
            className="secondary compact-btn"
            disabled={loading}
            onClick={() => { void fetchModels(); }}
          >
            <Icons.Refresh size={14} />
            {loading ? t.settings.loadingModelsButton : t.settings.loadModelsButton}
          </button>
        </div>
        {models.length > 0 && (
          <p className="field-hint">{t.settings.openaiModelsLoadedStatus(models.length)}</p>
        )}
        {loadError && (
          <p className="error-text" role="alert">{loadError}</p>
        )}
      </div>

      <datalist id="openai-models-datalist">
        {models.map((m) => (
          <option key={m.id} value={m.id}>{m.displayName}</option>
        ))}
      </datalist>

      <div className="grid-2" style={{ marginTop: 10 }}>
        <div className="field">
          <label htmlFor="openai-swipe-model">{t.settings.openaiSwipeModelLabel}</label>
          <input
            id="openai-swipe-model"
            type="text"
            list="openai-models-datalist"
            placeholder="gpt-4o-mini"
            value={swipeModel}
            spellCheck={false}
            onChange={(e) => onChangeField("OPENAI_SWIPE_MODEL", e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="openai-chat-model">{t.settings.openaiChatModelLabel}</label>
          <input
            id="openai-chat-model"
            type="text"
            list="openai-models-datalist"
            placeholder="gpt-4o-mini"
            value={chatModel}
            spellCheck={false}
            onChange={(e) => onChangeField("OPENAI_CHAT_MODEL", e.target.value)}
          />
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 10 }}>
        <div className="field">
          <label htmlFor="openai-base-url">{t.settings.openaiBaseUrlLabel}</label>
          <input
            id="openai-base-url"
            type="url"
            value={baseUrl}
            spellCheck={false}
            onChange={(e) => onChangeField("OPENAI_BASE_URL", e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="openai-max-retries">{t.settings.geminiMaxRetriesLabel}</label>
          <input
            id="openai-max-retries"
            type="number"
            min={0}
            max={10}
            value={maxRetries}
            onChange={(e) => onChangeField("OPENAI_MAX_RETRIES", e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
