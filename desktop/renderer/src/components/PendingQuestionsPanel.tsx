import { useState } from "react";
import { Icons } from "./Icons";
import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";
import { formatDateTime, notifyPendingQuestionsChanged } from "../utils/format";

export interface RuntimeQuestionItem {
  question: string;
  answer: string;
  askedBy: string;
  askedAt?: string;
}

interface PendingQuestionsPanelProps {
  items: RuntimeQuestionItem[];
  onRefresh: () => Promise<void>;
}

export function PendingQuestionsPanel({
  items,
  onRefresh,
}: PendingQuestionsPanelProps) {
  const { language, t } = useI18n();
  const { play } = useSound();
  const [filterMode, setFilterMode] = useState<"unanswered" | "all">("unanswered");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [promoteMap, setPromoteMap] = useState<Record<string, boolean>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const unansweredCount = items.filter((item) => !item.answer.trim()).length;
  const visibleItems = filterMode === "unanswered"
    ? items.filter((item) => !item.answer.trim())
    : items;

  const getDraft = (item: RuntimeQuestionItem): string =>
    drafts[item.question] ?? item.answer;

  const isPromoteChecked = (question: string): boolean =>
    promoteMap[question] ?? true;

  const saveQuestion = async (item: RuntimeQuestionItem) => {
    const answer = getDraft(item).trim();

    if (!answer || !window.cupibot.answerRuntimeQuestion) {
      return;
    }

    setSavingKey(item.question);

    try {
      await window.cupibot.answerRuntimeQuestion({
        question: item.question,
        answer,
        promoteToPersonalContext: isPromoteChecked(item.question),
      });
      play("success");
      await onRefresh();
      notifyPendingQuestionsChanged();
    } finally {
      setSavingKey(null);
    }
  };

  const deleteQuestion = async (question: string) => {
    if (!window.cupibot.deleteRuntimeQuestion) {
      return;
    }

    await window.cupibot.deleteRuntimeQuestion(question);
    play("click");
    await onRefresh();
    notifyPendingQuestionsChanged();
  };

  return (
    <div className="panel">
      <div className="panel-header-row">
        <div>
          <h2>{t.activity.pendingTitle}</h2>
          <p className="field-hint">{t.activity.pendingHint}</p>
        </div>
        <div className="segmented-tabs">
          <button
            type="button"
            className={`seg-btn ${filterMode === "unanswered" ? "active" : ""}`}
            onClick={() => setFilterMode("unanswered")}
          >
            {t.activity.pendingFilterUnanswered} ({unansweredCount})
          </button>
          <button
            type="button"
            className={`seg-btn ${filterMode === "all" ? "active" : ""}`}
            onClick={() => setFilterMode("all")}
          >
            {t.activity.pendingFilterAll} ({items.length})
          </button>
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="empty-box">
          <Icons.Check size={20} />
          <p>{t.activity.pendingEmpty}</p>
        </div>
      ) : (
        <div className="qa-list">
          {visibleItems.map((item) => {
            const draftVal = getDraft(item);
            const isAnswered = Boolean(item.answer.trim());
            const isSaving = savingKey === item.question;

            return (
              <div key={item.question} className="qa-card">
                <div className="qa-card-head">
                  <div>
                    <strong className="qa-question">{item.question}</strong>
                    <span className="muted-caption">
                      {item.askedBy ? t.activity.askedByLabel(item.askedBy) : ""}
                      {item.askedAt ? ` · ${formatDateTime(item.askedAt, language)}` : ""}
                    </span>
                  </div>
                  <div className="actions-row">
                    {isAnswered && (
                      <span className="status-pill ok">{t.activity.answeredBadge}</span>
                    )}
                    <button
                      type="button"
                      className="icon-utility-btn"
                      aria-label={t.common.delete}
                      onClick={() => { void deleteQuestion(item.question); }}
                    >
                      <Icons.Trash size={14} />
                    </button>
                  </div>
                </div>

                <div className="qa-answer-row" style={{ marginTop: 10 }}>
                  <input
                    type="text"
                    value={draftVal}
                    aria-label={item.question}
                    placeholder={t.activity.answerPlaceholder}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [item.question]: e.target.value }))}
                  />
                  <button
                    type="button"
                    disabled={!draftVal.trim() || isSaving}
                    onClick={() => { void saveQuestion(item); }}
                  >
                    <Icons.Send size={14} />
                    {t.activity.saveAnswer}
                  </button>
                </div>

                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={isPromoteChecked(item.question)}
                    onChange={(e) =>
                      setPromoteMap((prev) => ({ ...prev, [item.question]: e.target.checked }))}
                  />
                  <span>{t.activity.promoteToContext}</span>
                </label>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
