import type { BootstrapProgress } from "../../../shared/bootstrap-progress.js";
import { useI18n } from "../context/I18nContext";

interface BootstrapProgressBarProps {
  progress: BootstrapProgress | null;
}

export function BootstrapProgressBar({ progress }: BootstrapProgressBarProps) {
  const { t } = useI18n();

  if (!progress || progress.step === "complete") {
    return null;
  }

  const showPercent = progress.percent !== null;

  return (
    <div className="bootstrap-progress panel">
      <div className="panel-header-row">
        <strong>{t.bootstrapBar.installing}</strong>
        {showPercent && <span className="mono-badge">{progress.percent}%</span>}
      </div>
      <p className="field-hint">{progress.message}</p>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={t.bootstrapBar.installing}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(showPercent ? { "aria-valuenow": progress.percent ?? 0 } : {})}
      >
        {showPercent ? (
          <div
            className="progress-fill"
            style={{ width: `${progress.percent}%` }}
          />
        ) : (
          <div className="progress-fill indeterminate" />
        )}
      </div>
    </div>
  );
}
