import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { ConversationListItem, PendingReplyEntry } from "../../../shared/ipc.js";
import { CopilotQueuePanel } from "../components/CopilotQueuePanel";
import { Icons } from "../components/Icons";
import { MarkdownView } from "../components/MarkdownView";
import { PageShell } from "../components/PageShell";
import {
  PendingQuestionsPanel,
  type RuntimeQuestionItem,
} from "../components/PendingQuestionsPanel";
import { useI18n } from "../context/I18nContext";
import { useSession } from "../context/SessionContext";
import { formatDateTime, notifyPendingQuestionsChanged } from "../utils/format";

type ActivityTab =
  | "overview"
  | "conversations"
  | "copilotQueue"
  | "pendingQuestions"
  | "instagrams"
  | "unmatches";

interface ParsedMetrics {
  totalConversations?: number;
  replyRatePercent?: number;
  instagramCount?: number;
}

export function ActivityDataPage() {
  const { language, t } = useI18n();
  const { lastResult } = useSession();
  const [tab, setTab] = useState<ActivityTab>("overview");
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [convSearch, setConvSearch] = useState("");
  const [selectedFile, setSelectedFile] = useState("");
  const [messages, setMessages] = useState<Array<{ sender: string; content: string }>>([]);
  const [instagrams, setInstagrams] = useState<Array<Record<string, string>>>([]);
  const [unmatches, setUnmatches] = useState<Array<Record<string, unknown>>>([]);
  const [runtime, setRuntime] = useState<RuntimeQuestionItem[]>([]);
  const [copilotDrafts, setCopilotDrafts] = useState<PendingReplyEntry[]>([]);
  const [analysisMarkdown, setAnalysisMarkdown] = useState<string | null>(null);
  const [analysisMetrics, setAnalysisMetrics] = useState<ParsedMetrics | null>(null);
  const [copiedHandle, setCopiedHandle] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");

  const selectedFileRef = useRef("");
  const convReqIdRef = useRef(0);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    selectedFileRef.current = selectedFile;
  }, [selectedFile]);

  const openConversation = useCallback(async (fileName: string) => {
    const reqId = ++convReqIdRef.current;
    selectedFileRef.current = fileName;
    setSelectedFile(fileName);

    try {
      const raw = await window.cupibot.readConversation(fileName);
      if (reqId !== convReqIdRef.current) {
        return;
      }
      setMessages(raw as Array<{ sender: string; content: string }>);
    } catch (error) {
      if (reqId !== convReqIdRef.current) {
        return;
      }
      setMessages([]);
      setLoadError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setLoadError("");

    try {
      const [convList, igList, unmatchList, runtimeList, pendingReplies, report] = await Promise.all([
        window.cupibot.listConversations(),
        window.cupibot.readInstagrams(),
        window.cupibot.readUnmatches(),
        window.cupibot.readRuntimeContext(),
        window.cupibot.readPendingReplies
          ? window.cupibot.readPendingReplies()
          : Promise.resolve([]),
        window.cupibot.readAnalysisReport(),
      ]);

      setConversations(convList);
      setInstagrams(igList as Array<Record<string, string>>);
      setUnmatches(unmatchList as Array<Record<string, unknown>>);
      setCopilotDrafts(pendingReplies);
      setRuntime(
        (runtimeList as Array<Record<string, string>>).map((item) => ({
          question: String(item.question ?? ""),
          answer: String(item.answer ?? ""),
          askedBy: String(item.askedBy ?? ""),
          askedAt: item.askedAt ? String(item.askedAt) : undefined,
        })),
      );
      setAnalysisMarkdown(report.markdown);

      const rawMetrics = (report.metrics ?? null) as Record<string, unknown> | null;
      const nested = (rawMetrics?.metrics ?? rawMetrics) as ParsedMetrics | null;
      setAnalysisMetrics(nested);

      const currentSelected = selectedFileRef.current;
      if (convList.length === 0) {
        ++convReqIdRef.current;
        selectedFileRef.current = "";
        setSelectedFile("");
        setMessages([]);
      } else {
        const target = convList.some((c) => c.fileName === currentSelected)
          ? currentSelected
          : convList[0].fileName;
        await openConversation(target);
      }

      notifyPendingQuestionsChanged();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    }
  }, [openConversation]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const pendingCount = useMemo(
    () => runtime.filter((item) => !item.answer.trim()).length,
    [runtime],
  );

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((item) => item.name.toLowerCase().includes(q));
  }, [conversations, convSearch]);

  const activeConversation = conversations.find((c) => c.fileName === selectedFile);
  const reportText = analysisMarkdown ?? lastResult?.analysis?.reportMarkdown ?? null;
  const replyRate = analysisMetrics?.replyRatePercent ?? lastResult?.analysis?.metrics.replyRatePercent;
  const copilotPendingCount = useMemo(
    () => copilotDrafts.filter((item) => item.status === "pending").length,
    [copilotDrafts],
  );

  const tabItems: ReadonlyArray<{ id: ActivityTab; label: string }> = [
    { id: "overview", label: t.activity.tabs.overview },
    { id: "conversations", label: `${t.activity.tabs.conversations} (${conversations.length})` },
    {
      id: "copilotQueue",
      label: copilotPendingCount > 0
        ? `${t.activity.tabs.copilotQueue} (${copilotPendingCount})`
        : t.activity.tabs.copilotQueue,
    },
    {
      id: "pendingQuestions",
      label: pendingCount > 0
        ? `${t.activity.tabs.pendingQuestions} (${pendingCount})`
        : t.activity.tabs.pendingQuestions,
    },
    { id: "instagrams", label: `${t.activity.tabs.instagrams} (${instagrams.length})` },
    { id: "unmatches", label: `${t.activity.tabs.unmatches} (${unmatches.length})` },
  ];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
      return;
    }
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextIdx = (index + delta + tabItems.length) % tabItems.length;
    const nextTab = tabItems[nextIdx];
    if (nextTab) {
      setTab(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  const copyHandle = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedHandle(value);
      window.setTimeout(() => setCopiedHandle(null), 1400);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <PageShell
      title={t.activity.title}
      subtitle={t.activity.subtitle}
      wide
      actions={
        <button
          type="button"
          className="secondary compact-btn"
          onClick={() => { void refreshAll(); }}
        >
          <Icons.Refresh size={14} />
          {t.common.refresh}
        </button>
      }
    >
      {loadError && (
        <div className="callout callout--error" role="alert" style={{ marginBottom: 16 }}>
          <Icons.Alert size={15} />
          <span>{loadError}</span>
        </div>
      )}

      <div className="tabs-bar" role="tablist" aria-label={t.activity.title}>
        {tabItems.map((item, idx) => (
          <button
            key={item.id}
            ref={(el) => { tabRefs.current[item.id] = el; }}
            id={`activity-tab-${item.id}`}
            type="button"
            role="tab"
            tabIndex={tab === item.id ? 0 : -1}
            aria-selected={tab === item.id}
            aria-controls={`activity-panel-${item.id}`}
            className={`tab-btn ${tab === item.id ? "active" : ""}`}
            onClick={() => setTab(item.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        id={`activity-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`activity-tab-${tab}`}
      >
        {tab === "overview" && (
          <div className="stack-gap">
            <div className="kpi-strip">
              <div className="panel kpi-card">
                <strong>{analysisMetrics?.totalConversations ?? conversations.length}</strong>
                <span>{t.activity.metrics.conversations}</span>
              </div>
              <div className="panel kpi-card">
                <strong>{replyRate !== undefined ? `${replyRate}%` : "-"}</strong>
                <span>{t.activity.metrics.replyRate}</span>
              </div>
              <div className="panel kpi-card">
                <strong>{analysisMetrics?.instagramCount ?? instagrams.length}</strong>
                <span>{t.activity.metrics.instagrams}</span>
              </div>
              <div className="panel kpi-card">
                <strong>{unmatches.length}</strong>
                <span>{t.activity.metrics.unmatches}</span>
              </div>
            </div>

            {lastResult?.stats && (
              <div className="panel">
                <h2>{t.activity.filterBreakdownTitle}</h2>
                <div className="breakdown-grid">
                  {Object.entries(lastResult.stats.filterBreakdown ?? {}).map(([stage, count]) => (
                    <div key={stage} className="breakdown-cell">
                      <span>{t.activity.filterStages[stage] ?? stage}</span>
                      <strong>{count}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="panel">
              <h2>{t.activity.reportTitle}</h2>
              {reportText ? (
                <MarkdownView markdown={reportText} />
              ) : (
                <div className="empty-box">
                  <Icons.BarChart size={20} />
                  <p>{t.activity.noReportYet}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "conversations" && (
          conversations.length === 0 ? (
            <div className="panel empty-box">
              <Icons.MessageSquare size={20} />
              <p>{t.activity.conversationsEmpty}</p>
            </div>
          ) : (
            <div className="inbox-grid">
              <div className="panel inbox-list-panel">
                <div className="search-field" style={{ marginBottom: 10 }}>
                  <Icons.Search size={14} />
                  <input
                    type="search"
                    value={convSearch}
                    aria-label={t.common.searchPlaceholder}
                    placeholder={t.common.searchPlaceholder}
                    onChange={(e) => setConvSearch(e.target.value)}
                  />
                </div>
                <div className="inbox-items">
                  {filteredConversations.map((item) => (
                    <button
                      key={item.fileName}
                      type="button"
                      className={`inbox-item ${selectedFile === item.fileName ? "active" : ""}`}
                      onClick={() => { void openConversation(item.fileName); }}
                    >
                      <strong>{item.name}</strong>
                      <span className="count-pill">{t.activity.messagesCount(item.messageCount)}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="panel inbox-thread-panel">
                {activeConversation ? (
                  <>
                    <div className="thread-header">
                      <strong>{activeConversation.name}</strong>
                      <span className="muted-caption">
                        {t.activity.messagesCount(activeConversation.messageCount)}
                      </span>
                    </div>
                    <div className="thread-messages">
                      {messages.map((msg, idx) => (
                        <div key={idx} className={`chat-bubble ${msg.sender}`}>
                          {msg.content}
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="empty-box">
                    <p>{t.activity.selectConversationHint}</p>
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {tab === "copilotQueue" && (
          <CopilotQueuePanel items={copilotDrafts} onRefresh={refreshAll} />
        )}

        {tab === "pendingQuestions" && (
          <PendingQuestionsPanel items={runtime} onRefresh={refreshAll} />
        )}

        {tab === "instagrams" && (
          <div className="panel">
            {instagrams.length === 0 ? (
              <div className="empty-box">
                <Icons.Sparkles size={20} />
                <p>{t.activity.instagramsEmpty}</p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t.activity.headers.name}</th>
                    <th scope="col">{t.activity.headers.channel}</th>
                    <th scope="col">{t.activity.headers.handle}</th>
                    <th scope="col">{t.activity.headers.date}</th>
                    <th scope="col" />
                  </tr>
                </thead>
                <tbody>
                  {instagrams.map((item, idx) => {
                    const isWpp = String(item.kind ?? "instagram").toLowerCase() === "whatsapp";
                    const rawHandle = String(item.handle ?? "").trim();
                    const clean = isWpp ? rawHandle : rawHandle.replace(/^@+/, "");
                    const digits = rawHandle.replace(/\D/g, "");
                    const href = isWpp
                      ? `https://wa.me/${encodeURIComponent(digits)}`
                      : `https://instagram.com/${encodeURIComponent(clean)}`;
                    return (
                      <tr key={`${clean}-${idx}`}>
                        <td><strong>{item.name}</strong></td>
                        <td>
                          <span className="meta-tag">{isWpp ? "WhatsApp" : "Instagram"}</span>
                        </td>
                        <td>
                          {clean ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="handle-link"
                            >
                              {isWpp ? clean : `@${clean}`}
                              <Icons.ExternalLink size={12} />
                            </a>
                          ) : (
                            <span>-</span>
                          )}
                        </td>
                        <td className="muted-cell">{formatDateTime(item.collectedAt, language)}</td>
                        <td className="right-cell">
                          <button
                            type="button"
                            className="secondary compact-btn"
                            onClick={() => { void copyHandle(isWpp ? clean : `@${clean}`); }}
                          >
                            <Icons.Copy size={13} />
                            {copiedHandle === (isWpp ? clean : `@${clean}`) ? t.common.copied : t.common.copy}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "unmatches" && (
          <div className="panel">
            {unmatches.length === 0 ? (
              <div className="empty-box">
                <Icons.Heart size={20} />
                <p>{t.activity.unmatchesEmpty}</p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t.activity.headers.name}</th>
                    <th scope="col">{t.activity.headers.lastMessage}</th>
                    <th scope="col">{t.activity.headers.totalMessages}</th>
                    <th scope="col">{t.activity.headers.date}</th>
                  </tr>
                </thead>
                <tbody>
                  {unmatches.map((item, idx) => {
                    const sender = String(item.lastMessageSender ?? "them");
                    return (
                      <tr key={idx}>
                        <td><strong>{String(item.name ?? "")}</strong></td>
                        <td>
                          <span className="meta-tag" style={{ marginRight: 8 }}>
                            {sender === "me" ? t.activity.lastSenderYou : t.activity.lastSenderThem}
                          </span>
                          {String(item.lastMessageContent ?? "")}
                        </td>
                        <td className="mono-cell">{String(item.totalMessages ?? 0)}</td>
                        <td className="muted-cell">
                          {formatDateTime(
                            typeof item.detectedAt === "string" ? item.detectedAt : undefined,
                            language,
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}
