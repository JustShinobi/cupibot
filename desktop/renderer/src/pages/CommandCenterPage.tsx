import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { AppMode } from "../../../shared/types.js";
import type { BootstrapStatus, BrowserSessionStatus, EnvVariable } from "../../../shared/ipc.js";
import { BRAND } from "../constants/branding";
import { Icons } from "../components/Icons";
import { LiveTerminalPanel } from "../components/LiveTerminalPanel";
import { PageShell } from "../components/PageShell";
import { useI18n } from "../context/I18nContext";
import { useSession } from "../context/SessionContext";
import { useSound } from "../context/SoundContext";
import { formatDurationSeconds, parseEnvNumber } from "../utils/format";

type PlatformId = keyof BrowserSessionStatus;

export function CommandCenterPage() {
  const { play } = useSound();
  const { t } = useI18n();
  const {
    logs,
    clearLogs,
    appendLog,
    running,
    setRunning,
    loginRunning,
    setLoginRunning,
    progress,
    resetRunTracking,
    selectedMode,
    setSelectedMode,
    loginPlatform,
    setLoginPlatform,
    lastResult,
    dismissLastResult,
  } = useSession();

  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [sessions, setSessions] = useState<BrowserSessionStatus | null>(null);
  const [envVars, setEnvVars] = useState<EnvVariable[]>([]);
  const [loginOpen, setLoginOpen] = useState(false);

  const activePlatform: PlatformId = selectedMode === "bumble-swipe" ? "bumble" : "tinder";

  const refreshStatus = () => {
    void window.cupibot.checkBootstrap().then(setBootstrap);
    void window.cupibot.getBrowserSessionStatus().then(setSessions);
    void window.cupibot.readEnv().then(setEnvVars);
  };

  useEffect(() => {
    refreshStatus();

    const unsubBoot = window.cupibot.onBootstrapProgress((p) => {
      if (p.step === "complete") refreshStatus();
    });
    const unsubLogin = window.cupibot.onBrowserLoginComplete(() => {
      refreshStatus();
      setLoginOpen(false);
    });

    return () => {
      unsubBoot();
      unsubLogin();
    };
  }, []);

  const envMap = useMemo(() => {
    const map = new Map<string, string>();
    envVars.forEach((item) => map.set(item.key, item.value));
    return map;
  }, [envVars]);

  const providerId = bootstrap?.aiProvider ?? "ollama";
  const providerLabel = providerId === "gemini"
    ? "Gemini"
    : providerId === "openai"
      ? "OpenAI"
      : "Ollama";
  const aiReady = providerId === "gemini"
    ? Boolean(bootstrap?.geminiApiKeyConfigured && bootstrap.geminiModelsConfigured)
    : providerId === "openai"
      ? Boolean(bootstrap?.openAiConfigured)
      : Boolean(bootstrap?.ollama);
  const activeModelName = providerId === "gemini"
    ? (envMap.get("GEMINI_SWIPE_MODEL") || "Gemini")
    : providerId === "openai"
      ? (envMap.get("OPENAI_SWIPE_MODEL") || "OpenAI")
      : (envMap.get("SWIPE_MODEL") || "Ollama");

  const minSwipes = parseEnvNumber(
    envMap.get(activePlatform === "bumble" ? "BUMBLE_MIN_SWIPES" : "TINDER_MIN_SWIPES"),
    100,
  );
  const maxSwipes = parseEnvNumber(
    envMap.get(activePlatform === "bumble" ? "BUMBLE_MAX_SWIPES" : "TINDER_MAX_SWIPES"),
    150,
  );
  const minScore = parseEnvNumber(envMap.get("BEAUTY_MIN_SCORE"), 8);
  const openerEnabled = (
    envMap.get(activePlatform === "bumble" ? "SEND_OPENER_ON_MATCH_BUMBLE" : "SEND_OPENER_ON_MATCH_TINDER")
    ?? (activePlatform === "tinder" ? "true" : "false")
  ) === "true";
  const dryRun = envMap.get("CHAT_DRY_RUN") === "true";
  const copilotOn = envMap.get("CHAT_COPILOT") === "true";

  const platformModes: Record<PlatformId, Array<{ mode: AppMode; label: string; desc: string; icon: ReactNode }>> = {
    tinder: [
      { mode: "tinder-swipe", label: t.command.modes.tinderSwipeLabel, desc: t.command.modes.tinderSwipeDesc, icon: <Icons.Heart size={16} /> },
      { mode: "tinder-swipe-chat", label: t.command.modes.tinderSwipeChatLabel, desc: t.command.modes.tinderSwipeChatDesc, icon: <Icons.Sparkles size={16} /> },
      { mode: "tinder-chat", label: t.command.modes.tinderChatLabel, desc: t.command.modes.tinderChatDesc, icon: <Icons.MessageSquare size={16} /> },
      { mode: "tinder-analisis", label: t.command.modes.tinderAnalysisLabel, desc: t.command.modes.tinderAnalysisDesc, icon: <Icons.BarChart size={16} /> },
    ],
    bumble: [
      { mode: "bumble-swipe", label: t.command.modes.bumbleSwipeLabel, desc: t.command.modes.bumbleSwipeDesc, icon: <Icons.Heart size={16} /> },
    ],
  };

  const switchPlatform = (platform: PlatformId) => {
    if (running || loginRunning) return;
    play("select");
    setLoginPlatform(platform);
    setSelectedMode(platform === "bumble" ? "bumble-swipe" : "tinder-swipe");
  };

  const openLoginFor = (platform: PlatformId) => {
    setLoginPlatform(platform);
    setLoginOpen(true);
  };

  const startBrowserLogin = async () => {
    clearLogs();
    setLoginRunning(true);
    play("start");

    try {
      await window.cupibot.runBrowserLogin(loginPlatform);
    } catch (error) {
      setLoginRunning(false);
      play("error");
      appendLog({
        level: "error",
        tag: BRAND.name,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const startSession = async () => {
    clearLogs();
    resetRunTracking();
    setRunning(true);
    play("start");

    try {
      await window.cupibot.runCupiBot(selectedMode);
    } catch (error) {
      setRunning(false);
      play("error");
      appendLog({
        level: "error",
        tag: BRAND.name,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const stopSession = () => {
    play("stop");
    void window.cupibot.abortCupiBot();
  };

  const modeLabels: Record<AppMode, string> = {
    "tinder-swipe": `Tinder: ${t.command.modes.tinderSwipeLabel}`,
    "tinder-swipe-chat": `Tinder: ${t.command.modes.tinderSwipeChatLabel}`,
    "tinder-chat": `Tinder: ${t.command.modes.tinderChatLabel}`,
    "tinder-analisis": `Tinder: ${t.command.modes.tinderAnalysisLabel}`,
    "bumble-swipe": `Bumble: ${t.command.modes.bumbleSwipeLabel}`,
  };

  const platformHasSession = sessions ? sessions[activePlatform] : true;
  const showLoginDrawer = loginOpen || loginRunning;

  return (
    <PageShell title={t.command.title} subtitle={t.command.subtitle} wide>
      <div className="readiness-bar">
        <div className="readiness-pills">
          <span className={`status-pill ${bootstrap?.chromium ? "ok" : "bad"}`}>
            <span className="status-dot" />
            Chromium · {bootstrap?.chromium ? t.common.ready : t.common.pending}
          </span>
          <span className={`status-pill ${aiReady ? "ok" : "bad"}`}>
            <span className="status-dot" />
            {providerLabel} ({activeModelName}) · {aiReady ? t.command.aiReady : t.command.aiNeedsConfig}
          </span>
          <span className={`status-pill ${sessions?.tinder ? "ok" : "warn"}`}>
            <span className="status-dot" />
            Tinder · {sessions?.tinder ? t.command.connected : t.command.disconnected}
          </span>
          <span className={`status-pill ${sessions?.bumble ? "ok" : "warn"}`}>
            <span className="status-dot" />
            Bumble · {sessions?.bumble ? t.command.connected : t.command.disconnected}
          </span>
        </div>

        <div className="readiness-actions">
          {!aiReady && (
            <Link to="/settings" className="button secondary compact-btn">
              <Icons.Cpu size={14} />
              {t.command.configureAi}
            </Link>
          )}
          <button
            type="button"
            className="secondary compact-btn"
            onClick={() => setLoginOpen((prev) => !prev)}
          >
            {showLoginDrawer
              ? t.command.hideConnect
              : (platformHasSession ? t.command.reconnectAccount : t.command.connectAccount)}
          </button>
        </div>
      </div>

      {showLoginDrawer && (
        <div className="panel login-drawer">
          <div className="panel-header-row">
            <h2>{t.command.loginDrawerTitle}</h2>
            <div className="segmented-tabs" role="group" aria-label={t.command.loginDrawerTitle}>
              {(["tinder", "bumble"] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  aria-pressed={loginPlatform === plat}
                  disabled={loginRunning || running}
                  className={`seg-btn ${loginPlatform === plat ? "active" : ""}`}
                  onClick={() => setLoginPlatform(plat)}
                >
                  {plat === "tinder" ? "Tinder" : "Bumble"}
                </button>
              ))}
            </div>
          </div>
          <p className="field-hint">{t.command.loginDrawerHelp}</p>
          {loginRunning && (
            <div className="callout callout--info" role="status">
              <Icons.Alert size={15} />
              <span>{t.command.loginActiveHint}</span>
            </div>
          )}
          <div className="actions-row">
            <button
              type="button"
              disabled={running || loginRunning}
              onClick={() => { void startBrowserLogin(); }}
            >
              <Icons.ExternalLink size={15} />
              {loginRunning ? t.command.waitingLogin : `${t.command.startLogin} (${loginPlatform === "tinder" ? "Tinder" : "Bumble"})`}
            </button>
            {loginRunning && (
              <button type="button" className="secondary" onClick={stopSession}>
                <Icons.Check size={15} />
                {t.command.finishLogin}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="command-grid">
        <section className="control-column">
          <div className={`panel ${running ? "panel--running" : ""}`}>
            <div className="panel-header-row">
              <h2>{t.command.platformLabel}</h2>
              <div className="segmented-tabs" role="group" aria-label={t.command.platformLabel}>
                <button
                  type="button"
                  aria-pressed={activePlatform === "tinder"}
                  disabled={running || loginRunning}
                  className={`seg-btn seg-btn--tinder ${activePlatform === "tinder" ? "active" : ""}`}
                  onClick={() => switchPlatform("tinder")}
                >
                  <span className={`mini-dot ${sessions?.tinder ? "ok" : "warn"}`} />
                  Tinder
                </button>
                <button
                  type="button"
                  aria-pressed={activePlatform === "bumble"}
                  disabled={running || loginRunning}
                  className={`seg-btn seg-btn--bumble ${activePlatform === "bumble" ? "active" : ""}`}
                  onClick={() => switchPlatform("bumble")}
                >
                  <span className={`mini-dot ${sessions?.bumble ? "ok" : "warn"}`} />
                  Bumble
                </button>
              </div>
            </div>

            <h3 className="subsection-title">{t.command.modesTitle}</h3>
            <div className="mode-list">
              {platformModes[activePlatform].map((item) => {
                const selected = selectedMode === item.mode;
                return (
                  <button
                    key={item.mode}
                    type="button"
                    disabled={running || loginRunning}
                    aria-pressed={selected}
                    className={`mode-row ${selected ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedMode(item.mode);
                      play("select");
                    }}
                  >
                    <span className="mode-icon">{item.icon}</span>
                    <span className="mode-copy">
                      <strong>{item.label}</strong>
                      <span>{item.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="param-summary">
              <div className="param-summary-head">
                <span>{t.command.activeParamsTitle}</span>
                <div className="param-links">
                  <Link to="/preferences">{t.command.editPreferences}</Link>
                  <span>·</span>
                  <Link to="/settings">{t.command.editSettings}</Link>
                </div>
              </div>
              <div className="param-badges">
                <span className="meta-tag">{t.command.swipesRange(minSwipes, maxSwipes)}</span>
                <span className="meta-tag">{t.command.minScoreBadge(minScore)}</span>
                <span className="meta-tag">{openerEnabled ? t.command.openerOn : t.command.openerOff}</span>
                {copilotOn && <span className="meta-tag">{t.command.copilotBadge}</span>}
                {dryRun && <span className="meta-tag meta-tag--warn">{t.command.dryRunBadge}</span>}
              </div>
            </div>

            {(!aiReady || !platformHasSession) && (
              <div className="callout callout--info" style={{ marginTop: 10 }}>
                <Icons.Sparkles size={15} />
                <div>
                  <strong>{t.command.onboardingTitle}</strong>
                  <div className="actions-row" style={{ marginTop: 6 }}>
                    <Link to="/settings" className="button secondary compact-btn">
                      {aiReady ? <Icons.Check size={13} /> : <Icons.Cpu size={13} />}
                      {t.command.onboardingStepAi}
                    </Link>
                    <Link to="/preferences" className="button secondary compact-btn">
                      <Icons.Sliders size={13} />
                      {t.command.onboardingStepPrefs}
                    </Link>
                    {!platformHasSession && (
                      <button
                        type="button"
                        className="secondary compact-btn"
                        onClick={() => openLoginFor(activePlatform)}
                      >
                        <Icons.ExternalLink size={13} />
                        {t.command.onboardingStepLogin}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {!platformHasSession && (
              <div className="callout callout--warn">
                <Icons.Alert size={15} />
                <span>{t.command.noSessionWarning(activePlatform === "tinder" ? "Tinder" : "Bumble")}</span>
                <button
                  type="button"
                  className="secondary compact-btn"
                  onClick={() => openLoginFor(activePlatform)}
                >
                  {t.command.connectAccount}
                </button>
              </div>
            )}

            <div className="run-toolbar">
              <button
                type="button"
                className="run-primary-btn"
                disabled={running || loginRunning}
                onClick={() => { void startSession(); }}
              >
                <Icons.Play size={16} />
                {running ? t.command.runningSession : t.command.startSession}
              </button>
              <button
                type="button"
                className="danger"
                disabled={!running}
                onClick={stopSession}
              >
                <Icons.Square size={15} />
                {t.command.stopSession}
              </button>
            </div>
          </div>

          {lastResult && !running && (
            <div className="panel last-session-panel">
              <div className="panel-header-row">
                <div>
                  <h2>{t.command.lastSessionTitle}</h2>
                  <p className="muted-caption">
                    {modeLabels[lastResult.mode] ?? lastResult.mode} · {formatDurationSeconds(lastResult.durationMs / 1000)}
                  </p>
                </div>
                <span className={`status-pill ${lastResult.ok ? "ok" : "bad"}`}>
                  {t.command.exitReasons[lastResult.reason] ?? lastResult.reason}
                </span>
              </div>
              {lastResult.error && (
                <p className="error-text" role="alert">{lastResult.error.message}</p>
              )}
              {lastResult.stats && (
                <div className="kpi-strip">
                  <div className="kpi-cell">
                    <strong>{lastResult.stats.likes + lastResult.stats.passes}</strong>
                    <span>{t.command.swipesLabel}</span>
                  </div>
                  <div className="kpi-cell">
                    <strong>{lastResult.stats.likes}</strong>
                    <span>{t.command.likesLabel}</span>
                  </div>
                  <div className="kpi-cell kpi-cell--accent">
                    <strong>{lastResult.stats.matches}</strong>
                    <span>{t.command.matchesLabel}</span>
                  </div>
                  <div className="kpi-cell">
                    <strong>{lastResult.stats.messagesSent}</strong>
                    <span>{t.command.messagesLabel}</span>
                  </div>
                </div>
              )}
              {!lastResult.stats && lastResult.chatSummary && (
                <div className="kpi-strip">
                  <div className="kpi-cell">
                    <strong>{lastResult.chatSummary.cyclesCompleted}</strong>
                    <span>{t.activity.metrics.cycles}</span>
                  </div>
                  <div className="kpi-cell kpi-cell--accent">
                    <strong>{lastResult.chatSummary.repliesSent}</strong>
                    <span>{t.activity.metrics.replies}</span>
                  </div>
                </div>
              )}
              <div className="actions-row" style={{ marginTop: 12 }}>
                <Link to="/activity" className="button secondary compact-btn">
                  {t.command.openFullReport}
                </Link>
                <button type="button" className="secondary compact-btn" onClick={dismissLastResult}>
                  {t.command.dismissResult}
                </button>
              </div>
            </div>
          )}
        </section>

        <LiveTerminalPanel
          logs={logs}
          progress={progress}
          running={running}
          onClearLogs={clearLogs}
        />
      </div>
    </PageShell>
  );
}
