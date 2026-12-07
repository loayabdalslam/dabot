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
    <header className="drag-region flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 px-3.5 backdrop-blur-md select-none">
      {/* Left: Traffic lights + New OutboxAgents Brand */}
      <div className="flex items-center gap-3.5">
        <div className="no-drag flex items-center gap-1.5 pl-0.5">
          <button
            onClick={() => window.dabotDesktop?.close()}
            className="h-3 w-3 rounded-full bg-[#FF5F57] ring-1 ring-black/10 transition hover:brightness-90"
            title="Close"
          />
          <button
            onClick={() => window.dabotDesktop?.minimize()}
            className="h-3 w-3 rounded-full bg-[#FEBC2E] ring-1 ring-black/10 transition hover:brightness-90"
            title="Minimize"
          />
          <button
            onClick={handleMax}
            className="h-3 w-3 rounded-full bg-[#28C840] ring-1 ring-black/10 transition hover:brightness-90"
            title="Maximize"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <OutboxLogo size={28} animated />
          <div className="flex items-baseline gap-1.5">
            <span className="outbox-gradient-text text-sm font-bold tracking-tight">
              OutboxAgents
            </span>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Dabot
            </span>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            ASP/1.0
          </span>
        </div>
      </div>

      {/* Right: Status Pills & Window Controls */}
      <div className="no-drag flex items-center gap-1.5">
        {pendingApprovalsCount > 0 && (
          <button
            onClick={onOpenApprovals}
            className="flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-500/25 transition hover:bg-amber-500/25 dark:text-amber-300"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>
              {pendingApprovalsCount}{" "}
              {language === "ar" ? "بانتظار الموافقة" : "needs yes"}
            </span>
          </button>
        )}

        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:border-indigo-500/30 hover:text-[var(--text-primary)]"
          title="ASP Protocol & Discovered User CLIs"
        >
          <Terminal className="h-3 w-3 text-emerald-500" />
          <span>{installedClisCount} CLIs</span>
        </button>

        <button
          onClick={onToggleLanguage}
          className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          title="Switch English / العربية"
        >
          <Globe className="h-3 w-3" />
          <span>{language === "en" ? "EN" : "AR"}</span>
        </button>

        <button
          onClick={onToggleTheme}
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          title={theme === "light" ? "Dark mode" : "Light mode"}
        >
          {theme === "light" ? (
            <Moon className="h-3.5 w-3.5" />
          ) : (
            <Sun className="h-3.5 w-3.5" />
          )}
        </button>

        {window.dabotDesktop && (
          <div className="ml-1 flex items-center gap-0.5 border-l border-[var(--border-hairline)] pl-1.5">
            <button
              onClick={() => window.dabotDesktop?.minimize()}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)]"
              title="Minimize"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleMax}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)]"
              title={maximized ? "Restore" : "Maximize"}
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              onClick={() => window.dabotDesktop?.close()}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-red-500 hover:text-white"
              title="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
