import type { ReactNode } from "react";

interface PageShellProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}

export function PageShell({
  title,
  subtitle,
  actions,
  wide = false,
  children,
}: PageShellProps) {
  return (
    <div className={`page-shell ${wide ? "page-shell--wide" : ""}`}>
      <header className="page-header">
        <div className="page-header-copy">
          <h1 className="page-title">{title}</h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="page-header-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
