import { useEffect, useState } from "react";
import type { ConversationListItem } from "../../../shared/ipc.js";
import { PageShell } from "../components/PageShell";
import { useI18n } from "../context/I18nContext";

type DataTab = "conversations" | "instagrams" | "unmatches" | "runtime" | "analysis";

export function DataPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<DataTab>("conversations");
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [messages, setMessages] = useState<Array<{ sender: string; content: string }>>([]);
  const [instagrams, setInstagrams] = useState<Array<Record<string, string>>>([]);
  const [unmatches, setUnmatches] = useState<Array<Record<string, unknown>>>([]);
  const [runtime, setRuntime] = useState<Array<Record<string, string>>>([]);
  const [analysisMarkdown, setAnalysisMarkdown] = useState<string | null>(null);
  const [analysisMetrics, setAnalysisMetrics] = useState<unknown>(null);

  const loadTab = async (nextTab: DataTab) => {
    setTab(nextTab);

    if (nextTab === "conversations") {
      const items = await window.cupibot.listConversations();
      setConversations(items);

      if (items[0]) {
        setSelectedFile(items[0].fileName);
        const data = await window.cupibot.readConversation(items[0].fileName);
        setMessages(data as Array<{ sender: string; content: string }>);
      }
    }

    if (nextTab === "instagrams") {
      setInstagrams(await window.cupibot.readInstagrams() as Array<Record<string, string>>);
    }

    if (nextTab === "unmatches") {
      setUnmatches(await window.cupibot.readUnmatches() as Array<Record<string, unknown>>);
    }

    if (nextTab === "runtime") {
      setRuntime(await window.cupibot.readRuntimeContext() as Array<Record<string, string>>);
    }

    if (nextTab === "analysis") {
      const report = await window.cupibot.readAnalysisReport();
      setAnalysisMarkdown(report.markdown);
      setAnalysisMetrics(report.metrics);
    }
  };

  useEffect(() => {
    loadTab("conversations");
  }, []);

  const openConversation = async (fileName: string) => {
    setSelectedFile(fileName);
    const data = await window.cupibot.readConversation(fileName);
    setMessages(data as Array<{ sender: string; content: string }>);
  };

  const tabs: Array<{ id: DataTab; label: string }> = [
    { id: "conversations", label: t.dataPage.tabs.conversations },
    { id: "instagrams", label: t.dataPage.tabs.instagrams },
    { id: "unmatches", label: t.dataPage.tabs.unmatches },
    { id: "runtime", label: t.dataPage.tabs.runtime },
    { id: "analysis", label: t.dataPage.tabs.analysis },
  ];

  return (
    <PageShell title={t.dataPage.title}>
      <div className="tabs" role="tablist">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab ${tab === item.id ? "active" : ""}`}
            onClick={() => {
              void loadTab(item.id);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "conversations" && (
        <div className="grid-2">
          <div className="card">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t.dataPage.headers.name}</th>
                  <th scope="col">{t.dataPage.headers.messages}</th>
                </tr>
              </thead>
              <tbody>
                {conversations.map((item) => (
                  <tr
                    key={item.fileName}
                    className={`table-row-clickable ${selectedFile === item.fileName ? "table-row-selected" : ""}`}
                    onClick={() => {
                      void openConversation(item.fileName);
                    }}
                  >
                    <td>{item.name}</td>
                    <td>{item.messageCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card">
            {messages.map((message, index) => (
              <div key={index} className={`chat-bubble ${message.sender}`}>
                {message.content}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "instagrams" && (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t.dataPage.headers.name}</th>
                <th scope="col">{t.dataPage.headers.handle}</th>
                <th scope="col">{t.dataPage.headers.date}</th>
              </tr>
            </thead>
            <tbody>
              {instagrams.map((item, index) => (
                <tr key={index}>
                  <td>{item.name}</td>
                  <td>@{item.handle}</td>
                  <td>{item.collectedAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "unmatches" && (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t.dataPage.headers.name}</th>
                <th scope="col">{t.dataPage.headers.lastMessage}</th>
                <th scope="col">{t.dataPage.headers.total}</th>
              </tr>
            </thead>
            <tbody>
              {unmatches.map((item, index) => (
                <tr key={index}>
                  <td>{String(item.name)}</td>
                  <td>{String(item.lastMessageContent ?? "")}</td>
                  <td>{String(item.totalMessages ?? "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "runtime" && (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th scope="col">{t.dataPage.headers.question}</th>
                <th scope="col">{t.dataPage.headers.answer}</th>
                <th scope="col">{t.dataPage.headers.askedBy}</th>
              </tr>
            </thead>
            <tbody>
              {runtime.map((item, index) => (
                <tr key={index}>
                  <td>{item.question}</td>
                  <td>{item.answer || t.dataPage.pendingAnswer}</td>
                  <td>{item.askedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "analysis" && (
        <div className="card">
          {analysisMetrics != null && (
            <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(analysisMetrics, null, 2)}</pre>
          )}
          <div className="markdown-body">{analysisMarkdown ?? t.dataPage.noReportYet}</div>
        </div>
      )}
    </PageShell>
  );
}
