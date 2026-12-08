import { useEffect, useState } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import type { BootstrapProgress } from "../../shared/bootstrap-progress.js";
import { BRAND } from "./constants/branding";
import { I18nProvider, useI18n } from "./context/I18nContext";
import { SessionProvider } from "./context/SessionContext";
import { SoundProvider, useSound } from "./context/SoundContext";
import { BootstrapProgressBar } from "./components/BootstrapProgressBar";
import { LanguageToggle } from "./components/LanguageToggle";
import { SoundToggle } from "./components/SoundToggle";
import { GitHubStarCard } from "./components/GitHubStarCard";
import { DashboardPage } from "./pages/DashboardPage";
import { SummaryPage } from "./pages/SummaryPage";
import { EnvConfigPage } from "./pages/EnvConfigPage";
import { JsonConfigPage } from "./pages/JsonConfigPage";
import { DataPage } from "./pages/DataPage";
import { SetupPage } from "./pages/SetupPage";

function AppShell() {
  const [bootstrapProgress, setBootstrapProgress] = useState<BootstrapProgress | null>(null);
  const [preloadMissing, setPreloadMissing] = useState(false);
  const { play } = useSound();
  const { t } = useI18n();

  const navItems = [
    { to: "/", label: t.nav.run },
    { to: "/summary", label: t.nav.summary },
    { to: "/env", label: t.nav.env },
    { to: "/configs", label: t.nav.configs },
    { to: "/data", label: t.nav.data },
    { to: "/setup", label: t.nav.setup },
  ] as const;

  useEffect(() => {
    if (!window.cupibot?.onBootstrapProgress) {
      setPreloadMissing(true);

      return;
    }

    play("open");

    const unsubscribe = window.cupibot.onBootstrapProgress((progress) => {
      setBootstrapProgress(progress.step === "complete" ? null : progress);

      if (progress.step === "complete") {
        play("complete");
      }
    });

    return unsubscribe;
  }, [play]);

  if (preloadMissing) {
    return (
      <div className="card" style={{ margin: 24 }}>
        <h2 className="page-title">{BRAND.name} {t.preloadError.title}</h2>
        <p className="error-text">
          {t.preloadError.descriptionPrefix} <code>npm run desktop:dev</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <img src={BRAND.icon} alt={BRAND.name} />
          <div>
            <strong>{BRAND.name}</strong>
            <span>{t.brand.tagline}</span>
          </div>
        </div>
        <nav aria-label={t.nav.primaryAriaLabel}>
          {navItems.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              end={link.to === "/"}
              onClick={() => play("click")}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-controls">
          <LanguageToggle />
          <SoundToggle />
        </div>
        <GitHubStarCard />
        <p className="sidebar-footer">
          {t.brand.sidebarFooter}
        </p>
      </aside>
      <main className="content">
        <SessionProvider>
          <BootstrapProgressBar progress={bootstrapProgress} />
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/summary" element={<SummaryPage />} />
            <Route path="/env" element={<EnvConfigPage />} />
            <Route path="/configs" element={<JsonConfigPage />} />
            <Route path="/data" element={<DataPage />} />
            <Route path="/setup" element={<SetupPage />} />
          </Routes>
        </SessionProvider>
      </main>
    </div>
  );
}

export function App() {
  return (
    <I18nProvider>
      <SoundProvider>
        <AppShell />
      </SoundProvider>
    </I18nProvider>
  );
}
