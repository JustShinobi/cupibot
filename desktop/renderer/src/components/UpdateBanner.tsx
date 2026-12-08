import { useLocation } from "react-router-dom";
import { REPO_URL } from "../constants/branding";
import { useI18n } from "../context/I18nContext";
import { useSession } from "../context/SessionContext";
import { formatUpdateBytes, useUpdater } from "../context/UpdateContext";
import { Icons } from "./Icons";

export function UpdateBanner() {
  const location = useLocation();
  const { t } = useI18n();
  const { running, loginRunning } = useSession();
  const {
    state,
    bannerDismissed,
    bootstrapRunning,
    checkForUpdates,
    downloadAndInstall,
    installReady,
    dismissBanner,
  } = useUpdater();
  const sessionBusy = running || loginRunning || bootstrapRunning;

  if (!state || location.pathname === "/settings") {
    return null;
  }

  const { phase } = state;

  if (
    phase === "idle"
    || phase === "up-to-date"
    || (phase === "checking" && state.silentCheck)
    || (phase === "error" && state.silentCheck)
  ) {
    return null;
  }

  if (bannerDismissed && (phase === "available" || phase === "error")) {
    return null;
  }

  const isBusy = phase === "downloading" || phase === "verifying" || phase === "installing";
  const canDismiss = phase === "available" || phase === "error";
  const releaseHref = state.releaseUrl ?? `${REPO_URL}/releases`;
  const latest = state.latestVersion ?? state.currentVersion;

  const progressText =
    phase === "downloading"
      ? t.updater.downloadingStatus(
        state.percent,
        formatUpdateBytes(state.downloadedBytes),
        formatUpdateBytes(state.totalBytes),
      )
      : phase === "verifying"
        ? t.updater.verifyingStatus
        : phase === "installing"
          ? t.updater.installingStatus
          : phase === "checking"
            ? t.updater.checkingStatus
            : null;

  return (
    <section
      className={`update-banner panel ${phase === "error" ? "update-banner--error" : ""}`}
      role={phase === "error" ? "alert" : "status"}
    >
      <div className="update-banner-head">
        <div className="update-banner-title">
          <Icons.Download size={16} />
          <strong>
            {phase === "error"
              ? `${t.updater.errorPrefix}: ${state.errorMessage ?? ""}`
              : phase === "checking"
                ? t.updater.checkingStatus
                : phase === "ready"
                  ? t.updater.readyStatus(latest)
                  : t.updater.availableTitle(latest)}
          </strong>
          {state.latestVersion && phase !== "checking" && (
            <span className="mono-badge">
              v{state.currentVersion} → v{state.latestVersion}
            </span>
          )}
          {state.assetSize && state.assetSize > 0 && phase === "available" && (
            <span className="mono-badge">{formatUpdateBytes(state.assetSize)}</span>
          )}
        </div>

        <div className="actions-row">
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

          {phase === "error" && (
            <button
              type="button"
              className="secondary compact-btn"
              onClick={() => { void checkForUpdates(); }}
            >
              <Icons.Refresh size={14} />
              {t.updater.checkButton}
            </button>
          )}

          {(phase === "available" || phase === "error" || !state.canSelfInstall) && (
            <a
              href={releaseHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`button compact-btn ${state.canSelfInstall ? "secondary" : ""}`}
            >
              <Icons.ExternalLink size={13} />
              {t.updater.openReleaseButton}
            </a>
          )}

          {canDismiss && (
            <button
              type="button"
              className="icon-utility-btn"
              aria-label={t.updater.dismissBannerAria}
              title={t.updater.dismissBannerAria}
              onClick={dismissBanner}
            >
              <Icons.X size={14} />
            </button>
          )}
        </div>
      </div>

      {phase === "available" && !state.canSelfInstall && state.unsupportedReason && (
        <p className="field-hint update-banner-hint">
          {t.updater.unsupportedHints[state.unsupportedReason]}
        </p>
      )}

      {phase === "available" && state.canSelfInstall && sessionBusy && (
        <p className="field-hint update-banner-hint">{t.updater.sessionRunningNotice}</p>
      )}

      {phase === "ready" && (
        <p className="field-hint update-banner-hint">
          {sessionBusy ? t.updater.readyWaitingSessionHint : t.updater.readyStatus(latest)}
        </p>
      )}

      {(isBusy || phase === "checking") && (
        <div className="update-banner-progress">
          {progressText && <p className="field-hint">{progressText}</p>}
          <div
            className="progress-track"
            role="progressbar"
            aria-label={progressText ?? t.updater.checkingStatus}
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
