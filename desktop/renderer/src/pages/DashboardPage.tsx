import { useEffect, useState } from "react";
import type { AppMode } from "../../../shared/types.js";
import type { BootstrapStatus, BrowserSessionStatus } from "../../../shared/ipc.js";
import { BRAND } from "../constants/branding";
import { PageShell } from "../components/PageShell";
import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";
import { useSession } from "../context/SessionContext.js";

const LOGIN_PLATFORMS: Array<{ id: keyof BrowserSessionStatus; label: string }> = [
  { id: "tinder", label: "Tinder" },
  { id: "bumble", label: "Bumble" },
];

export function DashboardPage() {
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
  } = useSession();
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [browserSessions, setBrowserSessions] = useState<BrowserSessionStatus | null>(null);

  const modes: Array<{ mode: AppMode; label: string; description: string }> = [
    {
      mode: "tinder-swipe",
      label: t.dashboard.modes.tinderSwipeLabel,
      description: t.dashboard.modes.tinderSwipeDesc,
    },
    {
      mode: "tinder-chat",
      label: t.dashboard.modes.tinderChatLabel,
      description: t.dashboard.modes.tinderChatDesc,
    },
    {
      mode: "bumble-swipe",
      label: t.dashboard.modes.bumbleSwipeLabel,
      description: t.dashboard.modes.bumbleSwipeDesc,
    },
    {
      mode: "tinder-swipe-chat",
      label: t.dashboard.modes.tinderSwipeChatLabel,
      description: t.dashboard.modes.tinderSwipeChatDesc,
    },
    {
      mode: "tinder-analisis",
      label: t.dashboard.modes.tinderAnalysisLabel,
      description: t.dashboard.modes.tinderAnalysisDesc,
    },
  ];

  const refreshBootstrap = () => {
    window.cupibot.checkBootstrap().then(setBootstrap);
  };

  const refreshBrowserSessions = () => {
    window.cupibot.getBrowserSessionStatus().then(setBrowserSessions);
  };

  useEffect(() => {
    refreshBootstrap();
    refreshBrowserSessions();

    const unsubscribe = window.cupibot.onBootstrapProgress((p) => {
      if (p.step === "complete") {
        refreshBootstrap();
      }
    });

    const unsubLoginComplete = window.cupibot.onBrowserLoginComplete(() => {
      refreshBrowserSessions();
    });

    return () => {
      unsubscribe();
      unsubLoginComplete();
    };
  }, []);

  const selectMode = (mode: AppMode) => {
    if (running || loginRunning) {
      return;
    }

    setSelectedMode(mode);
    play("select");
  };

  const selectLoginPlatform = (platform: keyof BrowserSessionStatus) => {
    if (running || loginRunning) {
      return;
    }

    setLoginPlatform(platform);
    play("select");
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

  const finishBrowserLogin = () => {
    play("stop");
    window.cupibot.abortCupiBot();
  };

  const start = async () => {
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

  const stop = () => {
    play("stop");
    window.cupibot.abortCupiBot();
  };

  const progressPercent = progress
    ? Math.round((progress.current / Math.max(progress.max, 1)) * 100)
    : 0;
  const isGemini = bootstrap?.aiProvider === "gemini";

  return (
    <PageShell
      title={t.dashboard.title}
      subtitle={t.dashboard.subtitle}
      hero={BRAND.banner2}
      heroClassName="page-hero page-hero--center"
    >
      <div className="card card-glow">
        <h2>{t.dashboard.loginTitle}</h2>
        <p className="login-help">
          {t.dashboard.loginHelp}
        </p>
        <div className="status-row" style={{ marginBottom: 16 }}>
          <span className={`status-pill ${browserSessions?.tinder ? "ok" : "bad"}`}>
            <span className="status-dot" />
            Tinder {browserSessions?.tinder ? t.dashboard.sessionSaved : t.dashboard.noSession}
          </span>
          <span className={`status-pill ${browserSessions?.bumble ? "ok" : "bad"}`}>
            <span className="status-dot" />
            Bumble {browserSessions?.bumble ? t.dashboard.sessionSaved : t.dashboard.noSession}
          </span>
        </div>
        <div className="mode-grid login-platform-grid">
          {LOGIN_PLATFORMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`mode-card ${loginPlatform === item.id ? "selected" : ""}`}
              aria-pressed={loginPlatform === item.id}
              onClick={() => selectLoginPlatform(item.id)}
            >
              <strong>{item.label}</strong>
              <span>{t.dashboard.loginHere}</span>
            </button>
          ))}
        </div>
        {loginRunning ? (
          <p className="login-active-hint" role="status">
            {t.dashboard.loginActiveHintPrefix} <strong>{t.dashboard.loginActiveHintAction}</strong>.
          </p>
        ) : null}
        <div className="actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="secondary"
            onClick={startBrowserLogin}
            disabled={running || loginRunning}
          >
            {loginRunning ? t.dashboard.waitingLogin : t.dashboard.startLogin}
          </button>
          <button type="button" onClick={finishBrowserLogin} disabled={!loginRunning}>
            {t.dashboard.finishLogin}
          </button>
        </div>
      </div>

      <div className="card card-glow">
        <h2>{t.dashboard.systemStatusTitle}</h2>
        <div className="status-row">
          <span className={`status-pill ${bootstrap?.chromium ? "ok" : "bad"}`}>
            <span className="status-dot" />
            Chromium {bootstrap?.chromium ? t.dashboard.ready : t.dashboard.pending}
          </span>
          {isGemini ? (
            <span
              className={`status-pill ${
                bootstrap?.geminiApiKeyConfigured && bootstrap.geminiModelsConfigured ? "ok" : "bad"
              }`}
            >
              <span className="status-dot" />
              Gemini{" "}
              {!bootstrap?.geminiApiKeyConfigured
                ? t.dashboard.geminiMissingKey
                : bootstrap.geminiModelsConfigured
                  ? t.dashboard.geminiReady
                  : t.dashboard.geminiMissingModel}
            </span>
          ) : (
            <span className={`status-pill ${bootstrap?.ollama ? "ok" : "bad"}`}>
              <span className="status-dot" />
              Ollama {bootstrap?.ollama ? t.dashboard.ready : t.dashboard.pending}
            </span>
          )}
        </div>
      </div>

      <div className={`card ${running ? "card-running" : ""}`}>
        <h2>{t.dashboard.executionModeTitle}</h2>
        <div className="mode-grid">
          {modes.map((item) => (
            <button
              key={item.mode}
              type="button"
              className={`mode-card ${selectedMode === item.mode ? "selected" : ""}`}
              aria-pressed={selectedMode === item.mode}
              onClick={() => selectMode(item.mode)}
            >
              <strong>{item.label}</strong>
              <span>{item.description}</span>
            </button>
          ))}
        </div>
        <div className="actions" style={{ marginTop: 16 }}>
          <button type="button" onClick={start} disabled={running || loginRunning}>
            {running ? t.dashboard.running : t.dashboard.runButton}
          </button>
          <button type="button" className="danger" onClick={stop} disabled={!running}>
            {t.dashboard.stopButton}
          </button>
        </div>
      </div>

      {progress && (
        <div className="card">
          <h2>{t.dashboard.liveProgressTitle}</h2>
          <div className="swipe-progress">
            <div className="swipe-progress-meta">
              <span>{progress.current}/{progress.max} {t.dashboard.swipesUnit}</span>
              <span>{progressPercent}%</span>
            </div>
            <div className="progress-track" aria-hidden="true">
              <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
            </div>
            <div className="stats-grid" style={{ marginTop: 12 }}>
              <div className="stat-box">
                <strong>{progress.stats.likes}</strong>
                <span>{t.dashboard.likesLabel}</span>
              </div>
              <div className="stat-box">
                <strong>{progress.stats.matches}</strong>
                <span>{t.dashboard.matchesLabel}</span>
              </div>
              <div className="stat-box">
                <strong>{progress.stats.filtered}</strong>
                <span>{t.dashboard.filteredLabel}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <h2>{t.dashboard.liveLogsTitle}</h2>
        <div className="log-panel">
          {logs.length === 0 && (
            <div className="log-line" style={{ color: "var(--brand-text-muted)" }}>
              {t.dashboard.emptyLogs}
            </div>
          )}
          {logs.map((entry, index) => (
            <div key={`${entry.ts.toISOString()}-${index}`} className={`log-line ${entry.level}`}>
              [{entry.tag}] {entry.message}
            </div>
          ))}
        </div>
      </div>
    </PageShell>
  );
}
