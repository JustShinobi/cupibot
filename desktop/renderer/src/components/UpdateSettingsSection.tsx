import { REPO_URL } from "../constants/branding";
import { useI18n } from "../context/I18nContext";
import { useSession } from "../context/SessionContext";
import { formatUpdateBytes, useUpdater } from "../context/UpdateContext";
import { Icons } from "./Icons";

export function UpdateSettingsSection() {
  const { t } = useI18n();
  const { running, loginRunning } = useSession();
  const {
    state,
    bootstrapRunning,
    checkForUpdates,
    downloadAndInstall,
    installReady,
  } = useUpdater();
  const sessionBusy = running || loginRunning || bootstrapRunning;

  if (!state) {
    return null;
  }

  const { phase } = state;
  const isChecking = phase === "checking";
  const isBusy = phase === "downloading" || phase === "verifying" || phase === "installing";
  const releaseHref = state.releaseUrl ?? `${REPO_URL}/releases`;
  const formatLabel = t.updater.packageFormats[state.targetKind];
  const latest = state.latestVersion ?? state.currentVersion;

  let statusText = t.updater.idleStatus;
  if (phase === "checking") {
    statusText = t.updater.checkingStatus;
  } else if (phase === "up-to-date") {
    statusText = t.updater.upToDateStatus;
  } else if (phase === "available") {
    statusText = t.updater.availableTitle(latest);
  } else if (phase === "downloading") {
    statusText = t.updater.downloadingStatus(
      state.percent,
      formatUpdateBytes(state.downloadedBytes),
      formatUpdateBytes(state.totalBytes),
    );
  } else if (phase === "verifying") {
    statusText = t.updater.verifyingStatus;
  } else if (phase === "ready") {
    statusText = sessionBusy ? t.updater.readyWaitingSessionHint : t.updater.readyStatus(latest);
  } else if (phase === "installing") {
    statusText = t.updater.installingStatus;
  } else if (phase === "error") {
    statusText = `${t.updater.errorPrefix}: ${state.errorMessage ?? ""}`;
  }

  const pillClass =
    phase === "up-to-date"
      ? "ok"
      : phase === "available" || phase === "ready" || isBusy
        ? "warn"
        : phase === "error"
          ? "bad"
          : "";

  return (
    <section className="panel">
      <div className="panel-header-row">
        <h2>{t.updater.sectionTitle}</h2>
        <div className="readiness-pills">
          <span className="mono-badge">
            {t.updater.currentVersionLabel}: v{state.currentVersion}
          </span>
          <span className="mono-badge">{formatLabel}</span>
          {state.latestVersion && phase !== "up-to-date" && (
            <span className={`status-pill ${pillClass}`}>
              <span className="status-dot" />
              v{state.latestVersion}
            </span>
          )}
        </div>
      </div>

      <div className="runtime-box">
        <div>
          <p className={`field-hint ${phase === "error" ? "update-error-text" : ""}`}>
            {statusText}
          </p>
          {!state.canSelfInstall && state.unsupportedReason && phase === "available" && (
            <p className="field-hint" style={{ marginTop: 4 }}>
              {t.updater.unsupportedHints[state.unsupportedReason]}
            </p>
          )}
        </div>

        <div className="actions-row">
          {!isBusy && (
            <button
              type="button"
              className="secondary compact-btn"
              disabled={isChecking}
              onClick={() => { void checkForUpdates(); }}
            >
              <Icons.Refresh size={14} />
              {isChecking ? t.updater.checkingStatus : t.updater.checkButton}
            </button>
          )}

          {phase === "available" && state.canSelfInstall && (
            <button
              type="button"
              className="compact-btn"
              onClick={() => { void downloadAndInstall(); }}
            >
              <Icons.Download size={14} />
              {sessionBusy ? t.updater.downloadWhileRunningButton : t.updater.updateAndRestartButton}
            </button>
          )}

          {phase === "ready" && state.canSelfInstall && (
            <button
              type="button"
              className="compact-btn"
              disabled={sessionBusy}
              onClick={() => { void installReady(); }}
            >
              <Icons.Refresh size={14} />
              {t.updater.restartToApplyButton}
            </button>
          )}

          {(phase === "available" || phase === "error") && (
            <a
              href={releaseHref}
              target="_blank"
              rel="noopener noreferrer"
              className="button secondary compact-btn"
            >
              <Icons.ExternalLink size={13} />
              {t.updater.openReleaseButton}
            </a>
          )}
        </div>
      </div>

      {isBusy && (
        <div className="update-banner-progress" style={{ marginTop: 12 }}>
          <div
            className="progress-track"
            role="progressbar"
            aria-label={statusText}
            aria-valuemin={0}
            aria-valuemax={100}
            {...(phase === "downloading" && state.percent !== null
              ? { "aria-valuenow": state.percent }
              : {})}
          >
            {phase === "downloading" && state.percent !== null ? (
              <div className="progress-fill" style={{ width: `${state.percent}%` }} />
            ) : (
              <div className="progress-fill indeterminate" />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
