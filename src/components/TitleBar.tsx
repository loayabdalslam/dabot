import React, { useState } from "react";
import { Globe, Minus, Moon, ShieldAlert, Square, Sun, Terminal, X } from "lucide-react";
import { OutboxLogo } from "./BrandLogo";

interface TitleBarProps {
  language: "en" | "ar";
  theme: "light" | "dark";
  pendingApprovalsCount: number;
  installedClisCount: number;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenApprovals: () => void;
  onOpenSettings: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  language,
  theme,
  pendingApprovalsCount,
  installedClisCount,
  onToggleLanguage,
  onToggleTheme,
  onOpenApprovals,
  onOpenSettings,
}) => {
  const [maximized, setMaximized] = useState(false);

  const handleMax = async () => {
    if (window.dabotDesktop) {
      const next = await window.dabotDesktop.maximize();
      setMaximized(next);
    }
  };

  return (
    <header className="drag-region flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 select-none">
      {/* Left: Traffic lights + Dabot Brand */}
      <div className="flex items-center gap-3">
        <div className="no-drag flex items-center gap-1.5 pl-1">
          <button
            onClick={() => window.dabotDesktop?.close()}
            className="h-3 w-3 rounded-full bg-[#FF5F57] transition hover:brightness-90"
            title="Close"
          />
          <button
            onClick={() => window.dabotDesktop?.minimize()}
            className="h-3 w-3 rounded-full bg-[#FEBC2E] transition hover:brightness-90"
            title="Minimize"
          />
          <button
            onClick={handleMax}
            className="h-3 w-3 rounded-full bg-[#28C840] transition hover:brightness-90"
            title="Maximize"
          />
        </div>

        <div className="flex items-center gap-2">
          <OutboxLogo size={26} animated />
          <span className="outbox-gradient-text text-sm font-bold tracking-tight">OutboxAgents</span>
          <span className="text-xs font-medium text-[var(--text-secondary)]">(Dabot)</span>
          <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            Desktop · ASP/1.0
          </span>
        </div>
      </div>

      {/* Right: Status Pills & Window Controls */}
      <div className="no-drag flex items-center gap-1.5">
        {pendingApprovalsCount > 0 && (
          <button
            onClick={onOpenApprovals}
            className="flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-700 transition hover:bg-amber-500/25 dark:text-amber-300"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>
              {pendingApprovalsCount} {language === "ar" ? "بانتظار الموافقة" : "needs yes"}
            </span>
          </button>
        )}

        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          title="ASP Protocol & Discovered User CLIs"
        >
          <Terminal className="h-3 w-3 text-emerald-600" />
          <span>{installedClisCount} CLIs</span>
        </button>

        <button
          onClick={onToggleLanguage}
          className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          title="Switch English / العربية"
        >
          <Globe className="h-3 w-3" />
          <span>{language === "en" ? "EN" : "AR"}</span>
        </button>

        <button
          onClick={onToggleTheme}
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          title="Toggle Theme"
        >
          {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
        </button>

        {window.dabotDesktop?.isElectron && (
          <div className="ml-1 flex items-center border-l border-[var(--border-hairline)] pl-1">
            <button
              onClick={() => window.dabotDesktop?.minimize()}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleMax}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              onClick={() => window.dabotDesktop?.close()}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-red-500 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
