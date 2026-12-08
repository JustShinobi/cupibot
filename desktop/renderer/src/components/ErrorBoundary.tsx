import { Component, type ErrorInfo, type ReactNode } from "react";
import { getTranslations, normalizeUiLanguage } from "../i18n/translations";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[Renderer] uncaught error", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      const lang = typeof document !== "undefined"
        ? normalizeUiLanguage(document.documentElement.lang)
        : "pt-BR";
      const t = getTranslations(lang);

      return (
        <div className="card" style={{ margin: 24 }}>
          <h2 className="page-title">{t.errorBoundary.title}</h2>
          <p className="error-text">{this.state.error.message}</p>
          <p style={{ color: "var(--brand-text-muted)", fontSize: 14 }}>
            {t.errorBoundary.hint}
          </p>
        </div>
      );
    }

    return this.props.children;
  }
}
