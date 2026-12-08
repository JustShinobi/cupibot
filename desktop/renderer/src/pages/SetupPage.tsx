import { useEffect, useState } from "react";
import type { BootstrapStatus } from "../../../shared/ipc.js";
import { BRAND } from "../constants/branding";
import { PageShell } from "../components/PageShell";
import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";

export function SetupPage() {
  const { play } = useSound();
  const { t } = useI18n();
  const [dataDir, setDataDir] = useState("");
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState("");
  const [hasError, setHasError] = useState(false);

  const refresh = async () => {
    setDataDir(await window.cupibot.getDataDir());
    setBootstrap(await window.cupibot.checkBootstrap());
  };

  useEffect(() => {
    void refresh();

    const unsubscribe = window.cupibot.onBootstrapProgress((progress) => {
      if (progress.step === "complete") {
        setInstalling(false);
        void refresh();
      } else {
        setInstalling(true);
      }
    });

    return unsubscribe;
  }, []);

  const setupConfig = async () => {
    play("click");
    await window.cupibot.setupConfig();
    setHasError(false);
    setMessage(t.setupPage.copiedMessage);
    play("success");
    await refresh();
  };

  const runBootstrap = async () => {
    setInstalling(true);
    setMessage("");
    setHasError(false);
    play("start");

    try {
      await window.cupibot.runBootstrap();
      setMessage(t.setupPage.bootstrapDoneMessage);
      play("complete");
      await refresh();
    } catch (error) {
      setHasError(true);
      setMessage(error instanceof Error ? error.message : String(error));
      play("error");
    } finally {
      setInstalling(false);
    }
  };

  const isGemini = bootstrap?.aiProvider === "gemini";

  return (
    <PageShell
      title={t.setupPage.title}
      subtitle={t.setupPage.subtitle}
      hero={BRAND.banner1}
      heroClassName="page-hero page-hero--setup"
    >
      <div className="card">
        <h2>{t.setupPage.dataDirTitle}</h2>
        <p><code>{dataDir}</code></p>
        <div className="status-row" style={{ marginTop: 16 }}>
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
      <div className="actions">
        <button type="button" onClick={setupConfig}>{t.setupPage.copyConfigsButton}</button>
        <button type="button" className="secondary" onClick={runBootstrap} disabled={installing}>
          {installing ? t.setupPage.installingButton : t.setupPage.installDepsButton}
        </button>
        <button type="button" className="secondary" onClick={() => { play("click"); void refresh(); }}>
          {t.setupPage.verifyButton}
        </button>
      </div>
      {message && (
        <p className={hasError ? "error-text" : "success-text"} role={hasError ? "alert" : "status"}>
          {message}
        </p>
      )}
      <div className="card">
        <h2>{t.setupPage.autoDepsTitle}</h2>
        <ul>
          {t.setupPage.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      </div>
    </PageShell>
  );
}
