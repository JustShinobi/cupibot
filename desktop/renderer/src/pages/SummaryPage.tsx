import { useSessionResult } from "../context/SessionContext.js";
import { useI18n } from "../context/I18nContext";
import { BRAND } from "../constants/branding";
import { PageShell } from "../components/PageShell";

export function SummaryPage() {
  const { lastResult } = useSessionResult();
  const { t } = useI18n();

  if (!lastResult) {
    return (
      <PageShell title={t.summary.title} subtitle={t.summary.emptySubtitle}>
        <div className="card empty-state">
          <img src={BRAND.main} alt={BRAND.name} />
          <div>
            <p><strong>{t.summary.emptyStrong}</strong></p>
            <p style={{ color: "var(--brand-text-muted)", marginBottom: 0 }}>
              {t.summary.emptyHintPrefix}
            </p>
          </div>
        </div>
      </PageShell>
    );
  }

  const durationSec = Math.round(lastResult.durationMs / 1000);

  return (
    <PageShell
      title={t.summary.title}
      subtitle={t.summary.sessionSubtitle(lastResult.mode, durationSec)}
    >
      <div className={`card result-hero ${lastResult.ok ? "success" : "error"}`}>
        <img src={BRAND.main} alt={BRAND.name} />
        <div>
          <p style={{ marginTop: 0 }}>
            {t.summary.statusLabel}{" "}
            <span className={`badge ${lastResult.ok ? "ok" : "bad"}`}>{lastResult.reason}</span>
          </p>
          <p style={{ color: "var(--brand-text-muted)" }}>
            {lastResult.ok ? t.summary.okDescription : t.summary.errorDescription}
          </p>
          {lastResult.error && <p className="error-text" role="alert">{lastResult.error.message}</p>}
        </div>
      </div>

      {lastResult.stats && (
        <div className="card">
          <h2>{t.summary.swipeStatsTitle}</h2>
          <div className="stats-grid">
            <div className="stat-box">
              <strong>{lastResult.stats.likes + lastResult.stats.passes}</strong>
              <span>{t.summary.swipes}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.stats.likes}</strong>
              <span>{t.summary.likes}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.stats.passes}</strong>
              <span>{t.summary.passes}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.stats.matches}</strong>
              <span>{t.summary.matches}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.stats.messagesSent}</strong>
              <span>{t.summary.messages}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.stats.filtered}</strong>
              <span>{t.summary.filtered}</span>
            </div>
          </div>
          <h3 style={{ marginTop: 16 }}>{t.summary.filterBreakdownTitle}</h3>
          <table>
            <thead>
              <tr>
                <th scope="col">{t.summary.filterStageHeader}</th>
                <th scope="col">{t.summary.filterCountHeader}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(lastResult.stats.filterBreakdown).map(([key, value]) => (
                <tr key={key}>
                  <td>{t.summary.filterStages[key] ?? key}</td>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lastResult.chatSummary && (
        <div className="card">
          <h2>{t.summary.chatTitle}</h2>
          <div className="stats-grid">
            <div className="stat-box">
              <strong>{lastResult.chatSummary.cyclesCompleted}</strong>
              <span>{t.summary.cycles}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.chatSummary.repliesSent}</strong>
              <span>{t.summary.replies}</span>
            </div>
          </div>
        </div>
      )}

      {lastResult.analysis && (
        <div className="card">
          <h2>{t.summary.analysisTitle}</h2>
          <p>{t.summary.syncedConversations} {lastResult.conversationsSynced ?? 0}</p>
          <div className="stats-grid">
            <div className="stat-box">
              <strong>{lastResult.analysis.metrics.totalConversations}</strong>
              <span>{t.summary.conversations}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.analysis.metrics.replyRatePercent}%</strong>
              <span>{t.summary.replyRate}</span>
            </div>
            <div className="stat-box">
              <strong>{lastResult.analysis.metrics.instagramCount}</strong>
              <span>{t.summary.instagrams}</span>
            </div>
          </div>
          <div className="markdown-body" style={{ marginTop: 16 }}>
            {lastResult.analysis.reportMarkdown}
          </div>
        </div>
      )}
    </PageShell>
  );
}
