import { useCallback, useEffect, useState } from "react";
import type {
  AiProviderId,
  BootstrapStatus,
  EnvVariable,
  GeminiThinkingLevel,
} from "../../../shared/ipc.js";
import { GeminiProviderFields } from "../components/GeminiProviderFields";
import { OpenAiProviderFields } from "../components/OpenAiProviderFields";
import { Icons } from "../components/Icons";
import { PageShell } from "../components/PageShell";
import { StickySaveBar } from "../components/StickySaveBar";
import { SwitchField } from "../components/SwitchField";
import { UpdateSettingsSection } from "../components/UpdateSettingsSection";
import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";

const MANAGED_KEYS = new Set([
  "UI_LANGUAGE",
  "HEADLESS",
  "AI_PROVIDER",
  "GEMINI_API_KEY",
  "GEMINI_SWIPE_MODEL",
  "GEMINI_CHAT_MODEL",
  "GEMINI_THINKING_LEVEL",
  "GEMINI_BASE_URL",
  "GEMINI_MAX_RETRIES",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_SWIPE_MODEL",
  "OPENAI_CHAT_MODEL",
  "OPENAI_MAX_RETRIES",
  "OLLAMA_URL",
  "SWIPE_MODEL",
  "CHAT_MODEL",
  "AI_LANGUAGE",
  "VISION_SINGLE_PASS",
  "ANALYSIS_TIMEOUT_MS",
  "GENDER_FILTER_ENABLED",
  "BEAUTY_FILTER_ENABLED",
  "BEAUTY_MIN_SCORE",
  "TINDER_MIN_SWIPES",
  "TINDER_MAX_SWIPES",
  "BUMBLE_MIN_SWIPES",
  "BUMBLE_MAX_SWIPES",
  "SEND_OPENER_ON_MATCH_TINDER",
  "SEND_OPENER_ON_MATCH_BUMBLE",
  "ON_EXTRACT_FAILURE",
  "MIN_DELAY_MS",
  "MAX_DELAY_MS",
  "BATCH_PAUSE_MIN_MS",
  "BATCH_PAUSE_MAX_MS",
  "BATCH_SIZE_MIN",
  "BATCH_SIZE_MAX",
  "SWIPE_COOLDOWN_MS",
  "VIEWING_DELAY_MAX_MS",
  "REST_BREAK_MIN_MS",
  "REST_BREAK_MAX_MS",
  "CHAT_BREAK_RESUME_MS",
  "CHAT_BREAK_INTERVAL",
  "CHAT_DRY_RUN",
  "CHAT_COPILOT",
  "CHAT_REPLY_ALL",
  "CHAT_SEND_DELAY_S",
  "CHAT_MAX_CONVERSATIONS",
  "CHAT_CYCLE_MIN_MIN",
  "CHAT_CYCLE_MAX_MIN",
]);

const VALID_THINKING = new Set<GeminiThinkingLevel>([
  "default",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
]);

export function SettingsPage() {
  const { language, t } = useI18n();
  const { play } = useSound();
  const [vars, setVars] = useState<EnvVariable[]>([]);
  const [dataDir, setDataDir] = useState("");
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [revealKey, setRevealKey] = useState(false);
  const [showAdvancedTiming, setShowAdvancedTiming] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);

  const [loadedOk, setLoadedOk] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [hasError, setHasError] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    try {
      const [loadedVars, dir, boot] = await Promise.all([
        window.cupibot.readEnv(),
        window.cupibot.getDataDir(),
        window.cupibot.checkBootstrap(),
      ]);
      setVars(loadedVars);
      setDataDir(dir);
      setBootstrap(boot);
      setLoadedOk(true);
      setDirty(false);
    } catch (error) {
      setLoadedOk(false);
      setHasError(true);
      setStatusMessage(error instanceof Error ? error.message : String(error));
    }
  }, []);

  useEffect(() => {
    void loadAll();

    const unsub = window.cupibot.onBootstrapProgress((p) => {
      if (p.step === "complete") {
        setInstalling(false);
        void window.cupibot.checkBootstrap().then(setBootstrap);
      } else {
        setInstalling(true);
      }
    });

    return unsub;
  }, [loadAll]);

  useEffect(() => {
    setVars((prev) => {
      if (prev.length === 0) return prev;
      const idx = prev.findIndex((item) => item.key === "UI_LANGUAGE");
      if (idx >= 0 && prev[idx]?.value === language) return prev;
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, value: language } : item));
      }
      return [...prev, { key: "UI_LANGUAGE", value: language }];
    });
  }, [language]);

  const getVal = (key: string, fallback = ""): string =>
    vars.find((item) => item.key === key)?.value ?? fallback;

  const setVal = useCallback((key: string, value: string) => {
    setVars((prev) => {
      const idx = prev.findIndex((item) => item.key === key);
      if (idx >= 0) {
        if (prev[idx]?.value === value) return prev;
        return prev.map((item, i) => (i === idx ? { ...item, value } : item));
      }
      return [...prev, { key, value }];
    });
    setDirty(true);
    setStatusMessage("");
  }, []);

  const handleDiscard = () => {
    setErrors([]);
    setHasError(false);
    setStatusMessage("");
    void loadAll();
  };

  const saveSettings = async () => {
    if (!loadedOk) {
      setHasError(true);
      setStatusMessage(t.errorBoundary.title);
      return;
    }

    setSaving(true);
    setErrors([]);

    try {
      await window.cupibot.writeEnv(vars);
      const validation = await window.cupibot.validateConfig();
      const freshBoot = await window.cupibot.checkBootstrap();
      setBootstrap(freshBoot);
      setErrors(validation.errors);
      setHasError(!validation.ok);
      setStatusMessage(validation.ok ? t.common.savedOk : t.common.savedWithErrors);
      setDirty(false);
    } catch (error) {
      setHasError(true);
      setStatusMessage(error instanceof Error ? error.message : String(error));
      play("error");
    } finally {
      setSaving(false);
    }
  };

  const runBootstrap = async () => {
    setInstalling(true);
    play("start");
    try {
      await window.cupibot.runBootstrap();
      setBootstrap(await window.cupibot.checkBootstrap());
      setHasError(false);
      setStatusMessage(t.settings.bootstrapDone);
      play("complete");
    } catch (error) {
      setHasError(true);
      setStatusMessage(error instanceof Error ? error.message : String(error));
      play("error");
    } finally {
      setInstalling(false);
    }
  };

  const restoreExamples = async () => {
    try {
      await window.cupibot.setupConfig();
      play("success");
      await loadAll();
      setHasError(false);
      setStatusMessage(t.settings.examplesRestored);
    } catch (error) {
      setHasError(true);
      setStatusMessage(error instanceof Error ? error.message : String(error));
      play("error");
    }
  };

  const rawProvider = getVal("AI_PROVIDER", "ollama").toLowerCase();
  const provider: AiProviderId = rawProvider === "gemini"
    ? "gemini"
    : rawProvider === "openai"
      ? "openai"
      : "ollama";

  const applyCadencePreset = (preset: "conservative" | "natural" | "fast") => {
    play("select");
    const presets: Record<typeof preset, Record<string, string>> = {
      conservative: {
        MIN_DELAY_MS: "3000",
        MAX_DELAY_MS: "7000",
        VIEWING_DELAY_MAX_MS: "6000",
        SWIPE_COOLDOWN_MS: "2500",
        BATCH_SIZE_MIN: "10",
        BATCH_SIZE_MAX: "20",
        BATCH_PAUSE_MIN_MS: "30000",
        BATCH_PAUSE_MAX_MS: "90000",
        REST_BREAK_MIN_MS: "120000",
        REST_BREAK_MAX_MS: "300000",
        CHAT_BREAK_RESUME_MS: "5000",
        CHAT_SEND_DELAY_S: "6",
        CHAT_CYCLE_MIN_MIN: "12",
        CHAT_CYCLE_MAX_MIN: "25",
      },
      natural: {
        MIN_DELAY_MS: "1500",
        MAX_DELAY_MS: "4000",
        VIEWING_DELAY_MAX_MS: "3500",
        SWIPE_COOLDOWN_MS: "1200",
        BATCH_SIZE_MIN: "15",
        BATCH_SIZE_MAX: "30",
        BATCH_PAUSE_MIN_MS: "15000",
        BATCH_PAUSE_MAX_MS: "45000",
        REST_BREAK_MIN_MS: "60000",
        REST_BREAK_MAX_MS: "180000",
        CHAT_BREAK_RESUME_MS: "3000",
        CHAT_SEND_DELAY_S: "4",
        CHAT_CYCLE_MIN_MIN: "8",
        CHAT_CYCLE_MAX_MIN: "15",
      },
      fast: {
        MIN_DELAY_MS: "600",
        MAX_DELAY_MS: "1800",
        VIEWING_DELAY_MAX_MS: "1500",
        SWIPE_COOLDOWN_MS: "600",
        BATCH_SIZE_MIN: "25",
        BATCH_SIZE_MAX: "50",
        BATCH_PAUSE_MIN_MS: "8000",
        BATCH_PAUSE_MAX_MS: "20000",
        REST_BREAK_MIN_MS: "30000",
        REST_BREAK_MAX_MS: "90000",
        CHAT_BREAK_RESUME_MS: "1500",
        CHAT_SEND_DELAY_S: "2",
        CHAT_CYCLE_MIN_MIN: "4",
        CHAT_CYCLE_MAX_MIN: "8",
      },
    };
    for (const [key, val] of Object.entries(presets[preset])) {
      setVal(key, val);
    }
  };
  const rawThinking = getVal("GEMINI_THINKING_LEVEL", "default").toLowerCase() as GeminiThinkingLevel;
  const thinkingLevel: GeminiThinkingLevel = VALID_THINKING.has(rawThinking) ? rawThinking : "default";
  const extraVars = vars.filter((item) => !MANAGED_KEYS.has(item.key));

  return (
    <PageShell title={t.settings.title} subtitle={t.settings.subtitle}>
      {errors.length > 0 && (
        <div className="callout callout--error" role="alert" style={{ marginBottom: 16 }}>
          <Icons.Alert size={15} />
          <div>
            {errors.map((err) => <div key={err}>{err}</div>)}
          </div>
        </div>
      )}

      <div className="stack-gap">
        <UpdateSettingsSection />

        <section className="panel">
          <h2>{t.settings.providerTitle}</h2>
          <fieldset className="provider-fieldset">
            <legend>{t.settings.providerLegend}</legend>
            <div className="provider-options">
              <div className={`provider-card ${provider === "gemini" ? "selected" : ""}`}>
                <input
                  type="radio"
                  id="provider-gemini"
                  name="aiProvider"
                  checked={provider === "gemini"}
                  onChange={() => setVal("AI_PROVIDER", "gemini")}
                />
                <label htmlFor="provider-gemini">
                  <strong>{t.settings.geminiTitle}</strong>
                  <span>{t.settings.geminiDesc}</span>
                </label>
              </div>
              <div className={`provider-card ${provider === "openai" ? "selected" : ""}`}>
                <input
                  type="radio"
                  id="provider-openai"
                  name="aiProvider"
                  checked={provider === "openai"}
                  onChange={() => setVal("AI_PROVIDER", "openai")}
                />
                <label htmlFor="provider-openai">
                  <strong>{t.settings.openaiTitle}</strong>
                  <span>{t.settings.openaiDesc}</span>
                </label>
              </div>
              <div className={`provider-card ${provider === "ollama" ? "selected" : ""}`}>
                <input
                  type="radio"
                  id="provider-ollama"
                  name="aiProvider"
                  checked={provider === "ollama"}
                  onChange={() => setVal("AI_PROVIDER", "ollama")}
                />
                <label htmlFor="provider-ollama">
                  <strong>{t.settings.ollamaTitle}</strong>
                  <span>{t.settings.ollamaDesc}</span>
                </label>
              </div>
            </div>
          </fieldset>

          {provider === "gemini" ? (
            <GeminiProviderFields
              apiKey={getVal("GEMINI_API_KEY")}
              baseUrl={getVal("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta")}
              maxRetries={getVal("GEMINI_MAX_RETRIES", "3")}
              swipeModel={getVal("GEMINI_SWIPE_MODEL")}
              chatModel={getVal("GEMINI_CHAT_MODEL")}
              thinkingLevel={thinkingLevel}
              revealed={revealKey}
              onToggleReveal={() => setRevealKey((prev) => !prev)}
              onChangeField={setVal}
            />
          ) : provider === "openai" ? (
            <OpenAiProviderFields
              apiKey={getVal("OPENAI_API_KEY")}
              baseUrl={getVal("OPENAI_BASE_URL", "https://api.openai.com/v1")}
              maxRetries={getVal("OPENAI_MAX_RETRIES", "3")}
              swipeModel={getVal("OPENAI_SWIPE_MODEL")}
              chatModel={getVal("OPENAI_CHAT_MODEL")}
              revealed={revealKey}
              onToggleReveal={() => setRevealKey((prev) => !prev)}
              onChangeField={setVal}
            />
          ) : (
            <div className="provider-subpanel">
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ollama-url">{t.settings.ollamaUrlLabel}</label>
                  <input
                    id="ollama-url"
                    type="url"
                    value={getVal("OLLAMA_URL", "http://127.0.0.1:11434")}
                    spellCheck={false}
                    onChange={(e) => setVal("OLLAMA_URL", e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ollama-swipe">{t.settings.ollamaSwipeModelLabel}</label>
                  <input
                    id="ollama-swipe"
                    type="text"
                    value={getVal("SWIPE_MODEL", "llava:7b")}
                    spellCheck={false}
                    onChange={(e) => setVal("SWIPE_MODEL", e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ollama-chat">{t.settings.ollamaChatModelLabel}</label>
                  <input
                    id="ollama-chat"
                    type="text"
                    value={getVal("CHAT_MODEL", "qwen2.5:7b")}
                    spellCheck={false}
                    onChange={(e) => setVal("CHAT_MODEL", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid-2" style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="ai-lang-folder">{t.settings.aiLanguageLabel}</label>
              <select
                id="ai-lang-folder"
                value={getVal("AI_LANGUAGE", "auto")}
                onChange={(e) => setVal("AI_LANGUAGE", e.target.value)}
              >
                <option value="auto">{t.settings.aiLanguageOptions.auto}</option>
                <option value="portugues">{t.settings.aiLanguageOptions.portugues}</option>
                <option value="espanol">{t.settings.aiLanguageOptions.espanol}</option>
                <option value="english">{t.settings.aiLanguageOptions.english}</option>
              </select>
              <p className="field-hint">{t.settings.aiLanguageHint}</p>
            </div>
            <div className="field">
              <label htmlFor="analysis-timeout-ms">{t.settings.analysisTimeoutMs}</label>
              <input
                id="analysis-timeout-ms"
                type="number"
                min={1000}
                step={1000}
                value={getVal("ANALYSIS_TIMEOUT_MS", "180000")}
                onChange={(e) => setVal("ANALYSIS_TIMEOUT_MS", e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginTop: 10 }}>
            <SwitchField
              label={t.settings.visionSinglePass}
              description={t.settings.visionSinglePassDesc}
              checked={getVal("VISION_SINGLE_PASS", "true") !== "false"}
              onChange={(checked) => setVal("VISION_SINGLE_PASS", String(checked))}
            />
          </div>

          <hr className="divider" />

          <div className="runtime-box">
            <div>
              <h3>{t.settings.runtimeTitle}</h3>
              <p className="field-hint">{t.settings.runtimeDesc}</p>
              <div className="readiness-pills" style={{ marginTop: 8 }}>
                <span className={`status-pill ${bootstrap?.chromium ? "ok" : "bad"}`}>
                  <span className="status-dot" />
                  Chromium · {bootstrap?.chromium ? t.common.ready : t.common.pending}
                </span>
                {provider === "ollama" && (
                  <span className={`status-pill ${bootstrap?.ollama ? "ok" : "bad"}`}>
                    <span className="status-dot" />
                    Ollama · {bootstrap?.ollama ? t.common.ready : t.common.pending}
                  </span>
                )}
              </div>
            </div>
            <div className="actions-row">
              <button
                type="button"
                className="secondary compact-btn"
                onClick={() => { void window.cupibot.checkBootstrap().then(setBootstrap); }}
              >
                <Icons.Refresh size={14} />
                {t.settings.verifyDeps}
              </button>
              <button
                type="button"
                className="secondary compact-btn"
                disabled={installing}
                onClick={() => { void runBootstrap(); }}
              >
                <Icons.Cpu size={14} />
                {installing ? t.settings.installingDeps : t.settings.installDeps}
              </button>
            </div>
          </div>
        </section>

        <section className="panel">
          <h2>{t.settings.limitsTitle}</h2>
          <div className="grid-4">
            <div className="field">
              <label htmlFor="tinder-min">{t.settings.tinderMinSwipes}</label>
              <input id="tinder-min" type="number" min={1} value={getVal("TINDER_MIN_SWIPES", "100")} onChange={(e) => setVal("TINDER_MIN_SWIPES", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="tinder-max">{t.settings.tinderMaxSwipes}</label>
              <input id="tinder-max" type="number" min={1} value={getVal("TINDER_MAX_SWIPES", "150")} onChange={(e) => setVal("TINDER_MAX_SWIPES", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="bumble-min">{t.settings.bumbleMinSwipes}</label>
              <input id="bumble-min" type="number" min={1} value={getVal("BUMBLE_MIN_SWIPES", "100")} onChange={(e) => setVal("BUMBLE_MIN_SWIPES", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="bumble-max">{t.settings.bumbleMaxSwipes}</label>
              <input id="bumble-max" type="number" min={1} value={getVal("BUMBLE_MAX_SWIPES", "150")} onChange={(e) => setVal("BUMBLE_MAX_SWIPES", e.target.value)} />
            </div>
          </div>

          <div className="grid-2" style={{ marginTop: 8 }}>
            <SwitchField
              label={t.settings.openerTinder}
              checked={getVal("SEND_OPENER_ON_MATCH_TINDER", "true") === "true"}
              onChange={(checked) => setVal("SEND_OPENER_ON_MATCH_TINDER", String(checked))}
            />
            <SwitchField
              label={t.settings.openerBumble}
              checked={getVal("SEND_OPENER_ON_MATCH_BUMBLE", "false") === "true"}
              onChange={(checked) => setVal("SEND_OPENER_ON_MATCH_BUMBLE", String(checked))}
            />
          </div>

          <div className="grid-2" style={{ marginTop: 8 }}>
            <SwitchField
              label={t.settings.headlessMode}
              description={t.settings.headlessModeDesc}
              checked={getVal("HEADLESS", "false") === "true"}
              onChange={(checked) => setVal("HEADLESS", String(checked))}
            />
            <div className="field">
              <label htmlFor="extract-failure">{t.settings.extractFailureLabel}</label>
              <select
                id="extract-failure"
                value={getVal("ON_EXTRACT_FAILURE", "pass")}
                onChange={(e) => setVal("ON_EXTRACT_FAILURE", e.target.value)}
              >
                <option value="pass">{t.settings.extractPass}</option>
                <option value="like">{t.settings.extractLike}</option>
              </select>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header-row">
            <h2>{t.settings.cadenceTitle}</h2>
            <div className="actions-row">
              <span className="muted-caption">{t.settings.presetsLabel}</span>
              <button type="button" className="secondary compact-btn" onClick={() => applyCadencePreset("conservative")}>
                {t.settings.presetConservative}
              </button>
              <button type="button" className="secondary compact-btn" onClick={() => applyCadencePreset("natural")}>
                {t.settings.presetNatural}
              </button>
              <button type="button" className="secondary compact-btn" onClick={() => applyCadencePreset("fast")}>
                {t.settings.presetFast}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 10 }}>
            <SwitchField
              label={t.settings.chatCopilot}
              description={t.settings.chatCopilotDesc}
              checked={getVal("CHAT_COPILOT", "false") === "true"}
              onChange={(checked) => setVal("CHAT_COPILOT", String(checked))}
            />
          </div>

          <div className="grid-2">
            <SwitchField
              label={t.settings.chatDryRun}
              description={t.settings.chatDryRunDesc}
              checked={getVal("CHAT_DRY_RUN", "false") === "true"}
              onChange={(checked) => setVal("CHAT_DRY_RUN", String(checked))}
            />
            <SwitchField
              label={t.settings.chatReplyAll}
              description={t.settings.chatReplyAllDesc}
              checked={getVal("CHAT_REPLY_ALL", "false") === "true"}
              onChange={(checked) => setVal("CHAT_REPLY_ALL", String(checked))}
            />
          </div>

          <div className="grid-3" style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="chat-max-conv">{t.settings.chatMaxConv}</label>
              <input id="chat-max-conv" type="number" min={1} value={getVal("CHAT_MAX_CONVERSATIONS", "10")} onChange={(e) => setVal("CHAT_MAX_CONVERSATIONS", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="chat-send-delay">{t.settings.chatSendDelay}</label>
              <input id="chat-send-delay" type="number" min={0} value={getVal("CHAT_SEND_DELAY_S", "4")} onChange={(e) => setVal("CHAT_SEND_DELAY_S", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="chat-break-int">{t.settings.chatBreakInterval}</label>
              <input id="chat-break-int" type="number" min={1} value={getVal("CHAT_BREAK_INTERVAL", "10")} onChange={(e) => setVal("CHAT_BREAK_INTERVAL", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="chat-cycle-min">{t.settings.chatCycleMin}</label>
              <input id="chat-cycle-min" type="number" min={0} value={getVal("CHAT_CYCLE_MIN_MIN", "8")} onChange={(e) => setVal("CHAT_CYCLE_MIN_MIN", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="chat-cycle-max">{t.settings.chatCycleMax}</label>
              <input id="chat-cycle-max" type="number" min={0} value={getVal("CHAT_CYCLE_MAX_MIN", "15")} onChange={(e) => setVal("CHAT_CYCLE_MAX_MIN", e.target.value)} />
            </div>
          </div>

          <button
            type="button"
            className="disclosure-btn"
            aria-expanded={showAdvancedTiming}
            onClick={() => setShowAdvancedTiming((prev) => !prev)}
          >
            <Icons.ChevronDown size={15} className={showAdvancedTiming ? "rotated" : ""} />
            {t.settings.advancedTimingTitle}
          </button>

          {showAdvancedTiming && (
            <div className="grid-4" style={{ marginTop: 12 }}>
              <div className="field"><label htmlFor="t-mind">{t.settings.minDelayMs}</label><input id="t-mind" type="number" min={0} value={getVal("MIN_DELAY_MS", "1500")} onChange={(e) => setVal("MIN_DELAY_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-maxd">{t.settings.maxDelayMs}</label><input id="t-maxd" type="number" min={0} value={getVal("MAX_DELAY_MS", "4000")} onChange={(e) => setVal("MAX_DELAY_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-view">{t.settings.viewingDelayMs}</label><input id="t-view" type="number" min={0} value={getVal("VIEWING_DELAY_MAX_MS", "3500")} onChange={(e) => setVal("VIEWING_DELAY_MAX_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-cool">{t.settings.swipeCooldownMs}</label><input id="t-cool" type="number" min={0} value={getVal("SWIPE_COOLDOWN_MS", "1200")} onChange={(e) => setVal("SWIPE_COOLDOWN_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-bmin">{t.settings.batchSizeMin}</label><input id="t-bmin" type="number" min={1} value={getVal("BATCH_SIZE_MIN", "15")} onChange={(e) => setVal("BATCH_SIZE_MIN", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-bmax">{t.settings.batchSizeMax}</label><input id="t-bmax" type="number" min={1} value={getVal("BATCH_SIZE_MAX", "30")} onChange={(e) => setVal("BATCH_SIZE_MAX", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-bpmin">{t.settings.batchPauseMinMs}</label><input id="t-bpmin" type="number" min={0} value={getVal("BATCH_PAUSE_MIN_MS", "15000")} onChange={(e) => setVal("BATCH_PAUSE_MIN_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-bpmax">{t.settings.batchPauseMaxMs}</label><input id="t-bpmax" type="number" min={0} value={getVal("BATCH_PAUSE_MAX_MS", "45000")} onChange={(e) => setVal("BATCH_PAUSE_MAX_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-rmin">{t.settings.restBreakMinMs}</label><input id="t-rmin" type="number" min={0} value={getVal("REST_BREAK_MIN_MS", "60000")} onChange={(e) => setVal("REST_BREAK_MIN_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-rmax">{t.settings.restBreakMaxMs}</label><input id="t-rmax" type="number" min={0} value={getVal("REST_BREAK_MAX_MS", "180000")} onChange={(e) => setVal("REST_BREAK_MAX_MS", e.target.value)} /></div>
              <div className="field"><label htmlFor="t-cbres">{t.settings.chatBreakResumeMs}</label><input id="t-cbres" type="number" min={0} value={getVal("CHAT_BREAK_RESUME_MS", "3000")} onChange={(e) => setVal("CHAT_BREAK_RESUME_MS", e.target.value)} /></div>
            </div>
          )}
        </section>

        <section className="panel">
          <h2>{t.settings.storageTitle}</h2>
          <div className="storage-row">
            <div className="storage-dir-info">
              <span className="muted-caption">{t.settings.dataDirLabel}</span>
              <code className="dir-code">{dataDir || "-"}</code>
            </div>
            <div className="actions-row">
              <button
                type="button"
                className="secondary compact-btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(dataDir);
                  setCopiedPath(true);
                  window.setTimeout(() => setCopiedPath(false), 1400);
                }}
              >
                <Icons.Copy size={13} />
                {copiedPath ? t.common.copied : t.common.copy}
              </button>
              <button
                type="button"
                className="secondary compact-btn"
                onClick={() => { void restoreExamples(); }}
              >
                {t.settings.restoreExamples}
              </button>
            </div>
          </div>

          {extraVars.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <h3 className="subsection-title">{t.settings.extraEnvTitle}</h3>
              {extraVars.map((item) => (
                <div key={item.key} className="grid-2" style={{ marginBottom: 8 }}>
                  <input
                    type="text"
                    value={item.key}
                    readOnly
                    aria-label={`${t.settings.extraKeyLabel}: ${item.key}`}
                    className="readonly-key"
                  />
                  <input
                    type="text"
                    value={item.value}
                    aria-label={`${t.settings.extraValueLabel}: ${item.key}`}
                    onChange={(e) => setVal(item.key, e.target.value)}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <StickySaveBar
        dirty={dirty}
        saving={saving}
        dirtyLabel={t.common.unsavedChanges}
        saveLabel={t.common.save}
        savingLabel={t.common.saving}
        discardLabel={t.common.discard}
        statusMessage={statusMessage}
        hasError={hasError}
        onSave={() => { void saveSettings(); }}
        onDiscard={handleDiscard}
      />
    </PageShell>
  );
}
