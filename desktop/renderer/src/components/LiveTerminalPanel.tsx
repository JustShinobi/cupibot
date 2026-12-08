import { useEffect, useMemo, useRef, useState } from "react";
import type { LogEntry, SwipeProgress } from "../../../shared/types.js";
import { useI18n } from "../context/I18nContext";
import { formatLogTime } from "../utils/format";
import { Icons } from "./Icons";

type LogFilter = "all" | "warn" | "error";

interface LiveTerminalPanelProps {
  logs: LogEntry[];
  progress: SwipeProgress | null;
  running: boolean;
  onClearLogs: () => void;
}

export function LiveTerminalPanel({
  logs,
  progress,
  running,
  onClearLogs,
}: LiveTerminalPanelProps) {
  const { t } = useI18n();
  const [levelFilter, setLevelFilter] = useState<LogFilter>("all");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  const warnCount = useMemo(
    () => logs.filter((entry) => entry.level === "warn").length,
    [logs],
  );
  const errorCount = useMemo(
    () => logs.filter((entry) => entry.level === "error").length,
    [logs],
  );

  const filteredLogs = useMemo(() => {
    const cleanQuery = query.trim().toLowerCase();

    return logs.filter((entry) => {
      if (levelFilter === "warn" && entry.level !== "warn") return false;
      if (levelFilter === "error" && entry.level !== "error") return false;
      if (!cleanQuery) return true;

      return (
        entry.tag.toLowerCase().includes(cleanQuery)
        || entry.message.toLowerCase().includes(cleanQuery)
      );
    });
  }, [logs, levelFilter, query]);

  useEffect(() => {
    const el = scrollerRef.current;

    if (el && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [filteredLogs]);

  const handleScroll = () => {
    const el = scrollerRef.current;

    if (!el) {
      return;
    }

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 36;
  };

  const copyLogs = async () => {
    const text = filteredLogs
      .map((entry) => `${formatLogTime(entry.ts)} [${entry.level.toUpperCase()}] [${entry.tag}] ${entry.message}`)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const progressPercent = progress
    ? Math.min(100, Math.round((progress.current / Math.max(progress.max, 1)) * 100))
    : 0;

  return (
    <section className="telemetry-column">
      <div className="panel">
        <div className="panel-header-row">
          <h2>{t.command.liveProgressTitle}</h2>
          {progress ? (
            <span className="mono-badge">
              {progress.current}/{progress.max} · {progressPercent}%
            </span>
          ) : (
            <span className="muted-caption">
              {running ? t.command.runningSession : t.command.idleProgressHint}
            </span>
          )}
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-label={t.command.liveProgressTitle}
          aria-valuemin={0}
          aria-valuemax={100}
          {...(!(running && !progress) ? { "aria-valuenow": progressPercent } : {})}
        >
          <div
            className={`progress-fill ${running && !progress ? "indeterminate" : ""}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="kpi-strip">
          <div className="kpi-cell">
            <strong>{progress ? progress.current : 0}</strong>
            <span>{t.command.swipesLabel}</span>
          </div>
          <div className="kpi-cell">
            <strong>{progress ? progress.stats.likes : 0}</strong>
            <span>{t.command.likesLabel}</span>
          </div>
          <div className="kpi-cell kpi-cell--accent">
            <strong>{progress ? progress.stats.matches : 0}</strong>
            <span>{t.command.matchesLabel}</span>
          </div>
          <div className="kpi-cell">
            <strong>{progress ? progress.stats.filtered : 0}</strong>
            <span>{t.command.filteredLabel}</span>
          </div>
        </div>
      </div>

      <div className="panel terminal-panel">
        <div className="terminal-toolbar">
          <div className="terminal-title">
            <Icons.Terminal size={15} />
            <h2>{t.command.logsTitle}</h2>
          </div>

          <div className="terminal-filters" role="group" aria-label={t.command.logsTitle}>
            <button
              type="button"
              aria-pressed={levelFilter === "all"}
              className={`chip-btn ${levelFilter === "all" ? "active" : ""}`}
              onClick={() => setLevelFilter("all")}
            >
              {t.command.logFilterAll} ({logs.length})
            </button>
            <button
              type="button"
              aria-pressed={levelFilter === "warn"}
              className={`chip-btn ${levelFilter === "warn" ? "active" : ""}`}
              onClick={() => setLevelFilter("warn")}
            >
              {t.command.logFilterWarn} ({warnCount})
            </button>
            <button
              type="button"
              aria-pressed={levelFilter === "error"}
              className={`chip-btn ${levelFilter === "error" ? "active" : ""}`}
              onClick={() => setLevelFilter("error")}
            >
              {t.command.logFilterError} ({errorCount})
            </button>
          </div>
        </div>

        <div className="terminal-subbar">
          <div className="search-field terminal-search">
            <Icons.Search size={14} />
            <input
              type="search"
              value={query}
              aria-label={t.command.logSearchPlaceholder}
              placeholder={t.command.logSearchPlaceholder}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="terminal-actions">
            <button
              type="button"
              className="secondary compact-btn"
              disabled={filteredLogs.length === 0}
              onClick={() => {
                void copyLogs();
              }}
            >
              <Icons.Copy size={13} />
              {copied ? t.common.copied : t.common.copy}
            </button>
            <button
              type="button"
              className="secondary compact-btn"
              disabled={logs.length === 0}
              onClick={onClearLogs}
            >
              <Icons.Trash size={13} />
              {t.common.clear}
            </button>
          </div>
        </div>

        <div
          ref={scrollerRef}
          className="log-viewport"
          role="log"
          aria-live="polite"
          onScroll={handleScroll}
        >
          {filteredLogs.length === 0 ? (
            <div className="log-empty">{t.command.emptyLogs}</div>
          ) : (
            filteredLogs.map((entry, index) => (
              <div
                key={`${String(entry.ts)}-${index}`}
                className={`log-line ${entry.level}`}
              >
                <span className="log-ts">{formatLogTime(entry.ts)}</span>
                <span className="log-tag">[{entry.tag}]</span>
                <span className="log-msg">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
