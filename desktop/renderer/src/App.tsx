import { useCallback, useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import type { BootstrapProgress } from "../../shared/bootstrap-progress.js";
import { BRAND, REPO_URL } from "./constants/branding";
import { I18nProvider, useI18n } from "./context/I18nContext";
import { SessionProvider, useSession } from "./context/SessionContext";
import { SoundProvider, useSound } from "./context/SoundContext";
import { ThemeProvider } from "./context/ThemeContext";
import { UpdateProvider, useUpdater } from "./context/UpdateContext";
import { BootstrapProgressBar } from "./components/BootstrapProgressBar";
import { Icons } from "./components/Icons";
import { LanguageToggle } from "./components/LanguageToggle";
import { SoundToggle } from "./components/SoundToggle";
import { ThemeToggle } from "./components/ThemeToggle";
import { UpdateBanner } from "./components/UpdateBanner";
import { CommandCenterPage } from "./pages/CommandCenterPage";
import { PreferencesPage } from "./pages/PreferencesPage";
import { ActivityDataPage } from "./pages/ActivityDataPage";
import { SettingsPage } from "./pages/SettingsPage";
import { PENDING_QUESTIONS_CHANGED_EVENT } from "./utils/format";

function WorkspaceLayout() {
  const location = useLocation();
  const [bootstrapProgress, setBootstrapProgress] = useState<BootstrapProgress | null>(null);
  const [pendingQuestionsCount, setPendingQuestionsCount] = useState(0);
  const isWideRoute = location.pathname === "/" || location.pathname === "/activity";
  const { play } = useSound();
  const { t } = useI18n();
  const { running, lastResult } = useSession();
  const { state: updateState } = useUpdater();

  const refreshPendingBadge = useCallback(async () => {
    if (!window.cupibot?.readRuntimeContext) {
      return;
    }

    try {
      const [items, drafts] = await Promise.all([
        window.cupibot.readRuntimeContext() as Promise<Array<Record<string, unknown>>>,
        window.cupibot.readPendingReplies
          ? window.cupibot.readPendingReplies()
          : Promise.resolve([]),
      ]);
      const unanswered = items.filter((item) => !String(item.answer ?? "").trim()).length;
      const pendingDrafts = drafts.filter((d) => d.status === "pending").length;
      setPendingQuestionsCount(unanswered + pendingDrafts);
    } catch {
      // ignore badge errors
    }
  }, []);

  useEffect(() => {
    play("open");
    void refreshPendingBadge();

    const onPendingChanged = () => {
      void refreshPendingBadge();
    };
    window.addEventListener(PENDING_QUESTIONS_CHANGED_EVENT, onPendingChanged);

    const unsubscribe = window.cupibot.onBootstrapProgress((progress) => {
      setBootstrapProgress(progress.step === "complete" ? null : progress);

      if (progress.step === "complete") {
        play("complete");
      }
    });

    return () => {
      window.removeEventListener(PENDING_QUESTIONS_CHANGED_EVENT, onPendingChanged);
      unsubscribe();
    };
  }, [play, refreshPendingBadge]);

  useEffect(() => {
    if (!running) {
      void refreshPendingBadge();
    }
  }, [running, lastResult, refreshPendingBadge]);

  const navItems = [
    { to: "/", label: t.nav.command, icon: <Icons.Terminal size={16} />, badge: 0 },
    { to: "/preferences", label: t.nav.preferences, icon: <Icons.Sliders size={16} />, badge: 0 },
    { to: "/activity", label: t.nav.activity, icon: <Icons.Activity size={16} />, badge: pendingQuestionsCount },
    { to: "/settings", label: t.nav.settings, icon: <Icons.Cpu size={16} />, badge: 0 },
  ] as const;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <img src={BRAND.icon} alt={BRAND.name} />
          <div className="brand-copy">
            <div className="brand-title-row">
              <strong>{BRAND.name}</strong>
              {updateState?.currentVersion && (
                <span className="mono-badge">v{updateState.currentVersion}</span>
              )}
            </div>
            <span>{t.brand.tagline}</span>
          </div>
        </div>

        {updateState?.latestVersion
          && (updateState.phase === "available" || updateState.phase === "ready") && (
          <NavLink
            to="/settings"
            className="sidebar-update-pill"
            onClick={() => play("click")}
          >
            <span>{t.updater.sidebarUpdatePill(updateState.latestVersion)}</span>
            <Icons.Download size={14} />
          </NavLink>
        )}

        {running && (
          <div className="sidebar-running-pill" role="status">
            <span className="pulse-dot" />
            <span>{t.sidebar.runningBadge}</span>
          </div>
        )}

        <nav aria-label={t.nav.primaryAriaLabel}>
          {navItems.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === "/"}
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              onClick={() => play("click")}
            >
              <span className="nav-icon">{link.icon}</span>
              <span className="nav-label">{link.label}</span>
              {link.badge > 0 && <span className="nav-badge">{link.badge}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer-bar">
          <LanguageToggle />
          <div className="sidebar-utility-icons">
            <SoundToggle />
            <ThemeToggle />
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-utility-btn"
              aria-label={t.sidebar.githubTitle}
              title={t.sidebar.githubTitle}
            >
              <Icons.Star size={15} />
            </a>
          </div>
        </div>
      </aside>

      <main className="content">
        <div className={`top-banners-slot ${isWideRoute ? "top-banners-slot--wide" : ""}`}>
          <UpdateBanner />
          <BootstrapProgressBar progress={bootstrapProgress} />
        </div>
        <Routes>
          <Route path="/" element={<CommandCenterPage />} />
          <Route path="/preferences" element={<PreferencesPage />} />
          <Route path="/activity" element={<ActivityDataPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/summary" element={<Navigate to="/activity" replace />} />
          <Route path="/data" element={<Navigate to="/activity" replace />} />
          <Route path="/configs" element={<Navigate to="/preferences" replace />} />
          <Route path="/env" element={<Navigate to="/settings" replace />} />
          <Route path="/setup" element={<Navigate to="/settings" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function AppBootstrapGate() {
  const { t } = useI18n();

  if (!window.cupibot?.onBootstrapProgress) {
    return (
      <div className="panel" style={{ margin: 24, maxWidth: 560 }}>
        <h2 className="page-title">{BRAND.name} {t.preloadError.title}</h2>
        <p className="error-text">
          {t.preloadError.descriptionPrefix} <code>npm run desktop:dev</code>.
        </p>
      </div>
    );
  }

  return (
    <SessionProvider>
      <UpdateProvider>
        <WorkspaceLayout />
      </UpdateProvider>
    </SessionProvider>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <SoundProvider>
          <AppBootstrapGate />
        </SoundProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
