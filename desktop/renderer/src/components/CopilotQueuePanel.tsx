import { useState } from "react";
import type { PendingReplyEntry } from "../../../shared/ipc.js";
import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";
import { formatDateTime, notifyPendingQuestionsChanged } from "../utils/format";
import { Icons } from "./Icons";

interface CopilotQueuePanelProps {
  items: PendingReplyEntry[];
  onRefresh: () => Promise<void>;
}

export function CopilotQueuePanel({ items, onRefresh }: CopilotQueuePanelProps) {
  const { language, t } = useI18n();
  const { play } = useSound();
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const getDraft = (item: PendingReplyEntry) => draftEdits[item.id] ?? item.draftMessage;

  const approveItem = async (item: PendingReplyEntry) => {
    const text = getDraft(item).trim();
    if (!text || !window.cupibot.approvePendingReply) {
      return;
    }
    setBusyId(item.id);
    setErrorMsg("");
    try {
      await window.cupibot.approvePendingReply({ id: item.id, editedMessage: text });
      play("success");
      await onRefresh();
      notifyPendingQuestionsChanged();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error));
      play("error");
    } finally {
      setBusyId(null);
    }
  };

  const dismissItem = async (id: string) => {
    if (!window.cupibot.dismissPendingReply) {
      return;
    }
    setBusyId(id);
    setErrorMsg("");
    try {
      await window.cupibot.dismissPendingReply(id);
      play("click");
      await onRefresh();
      notifyPendingQuestionsChanged();
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error));
      play("error");
    } finally {
      setBusyId(null);
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="panel">
      <div className="panel-header-row">
        <div>
          <h2>{t.activity.copilotTitle}</h2>
          <p className="field-hint">{t.activity.copilotHint}</p>
        </div>
      </div>

      {errorMsg && (
        <p className="error-text" role="alert" style={{ marginBottom: 12 }}>
          {errorMsg}
        </p>
      )}

      {items.length === 0 ? (
        <div className="empty-box">
          <Icons.MessageSquare size={20} />
          <p>{t.activity.copilotEmpty}</p>
        </div>
      ) : (
        <div className="qa-list">
          {items.map((item) => {
            const draftVal = getDraft(item);
            const isBusy = busyId === item.id;

            return (
              <div key={item.id} className="qa-card">
                <div className="qa-card-head">
                  <div>
                    <strong className="qa-question">{item.name}</strong>
                    <span className="muted-caption">
                      {formatDateTime(item.updatedAt, language)}
                    </span>
                  </div>
                  <div className="actions-row">
                    {item.status === "approved" && (
                      <span className="status-pill ok">{t.activity.copilotApprovedBadge}</span>
                    )}
                    <button
                      type="button"
                      className="secondary compact-btn"
                      onClick={() => { void copyText(item.id, draftVal); }}
                    >
                      <Icons.Copy size={13} />
                      {copiedId === item.id ? t.common.copied : t.common.copy}
                    </button>
                    <button
                      type="button"
                      className="secondary compact-btn"
                      disabled={isBusy}
                      onClick={() => { void dismissItem(item.id); }}
                    >
                      <Icons.Trash size={13} />
                      {t.activity.copilotDismiss}
                    </button>
                  </div>
                </div>

                <p className="field-hint" style={{ marginTop: 6 }}>
                  <strong>{t.activity.copilotLastThemLabel}:</strong> {item.lastThemMessage}
                </p>

                <div className="field" style={{ marginTop: 8 }}>
                  <label htmlFor={`copilot-draft-${item.id}`}>{t.preferences.playground.replyPreviewLabel}</label>
                  <textarea
                    id={`copilot-draft-${item.id}`}
                    rows={2}
                    value={draftVal}
                    onChange={(e) =>
                      setDraftEdits((prev) => ({ ...prev, [item.id]: e.target.value }))}
                  />
                </div>

                <div className="actions-row" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    disabled={isBusy || !draftVal.trim()}
                    onClick={() => { void approveItem(item); }}
                  >
                    <Icons.Check size={14} />
                    {t.activity.copilotApprove}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
