import { Icons } from "./Icons";

interface StickySaveBarProps {
  dirty: boolean;
  saving?: boolean;
  dirtyLabel: string;
  saveLabel: string;
  savingLabel?: string;
  discardLabel: string;
  statusMessage?: string;
  hasError?: boolean;
  onSave: () => void;
  onDiscard: () => void;
}

export function StickySaveBar({
  dirty,
  saving = false,
  dirtyLabel,
  saveLabel,
  savingLabel,
  discardLabel,
  statusMessage,
  hasError = false,
  onSave,
  onDiscard,
}: StickySaveBarProps) {
  if (!dirty && !statusMessage) {
    return null;
  }

  return (
    <div className={`sticky-save-bar ${dirty ? "is-dirty" : ""}`}>
      <div className="sticky-save-status">
        {dirty && (
          <span className="dirty-indicator">
            <span className="status-dot" aria-hidden="true" />
            {dirtyLabel}
          </span>
        )}
        {statusMessage && (
          <span
            className={hasError ? "error-inline" : "success-inline"}
            role={hasError ? "alert" : "status"}
          >
            {hasError ? <Icons.Alert size={15} /> : <Icons.Check size={15} />}
            {statusMessage}
          </span>
        )}
      </div>

      {dirty && (
        <div className="sticky-save-actions">
          <button
            type="button"
            className="secondary"
            disabled={saving}
            onClick={onDiscard}
          >
            {discardLabel}
          </button>
          <button type="button" disabled={saving} onClick={onSave}>
            <Icons.Check size={15} />
            {saving ? (savingLabel ?? saveLabel) : saveLabel}
          </button>
        </div>
      )}
    </div>
  );
}
