import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BrainCircuit,
  Briefcase,
  Building2,
  FolderOpen,
  Globe,
  Users,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Hash,
  KeyRound,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Video,
  Zap,
} from "lucide-react";
import { translations } from "../i18n/translations";
import type { Bot, Channel, Company, Message } from "../types/dabot";
import { BotMark } from "./BotMark";
import { MemberStack } from "./MemberStack";

export type ActiveRoute =
  | { kind: "bot"; id: string }
  | { kind: "channel"; id: string }
  | { kind: "tasks" }
  | { kind: "crm" }
  | { kind: "automations" }
  | { kind: "marketplace" }
  | { kind: "approvals" }
  | { kind: "meetings" }
  | { kind: "standup" }
  | { kind: "documents" }
  | { kind: "brain" }
  | { kind: "ego" }
  | { kind: "vault" }
  | { kind: "settings" };

interface SidebarProps {
  language: "en" | "ar";
  companies: Company[];
  activeCompany: Company | null;
  bots: Bot[];
  channels: Channel[];
  lastMessages: Record<string, Message>;
  activeRoute: ActiveRoute;
  pendingApprovalsCount: number;
  tasksCount: number;
  dealsCount: number;
  automationsCount: number;
  onSelectCompany: (companyId: string) => void;
  onOpenNewCompany: () => void;
  onEditCompany: (company: Company) => void;
  onSelectRoute: (route: ActiveRoute) => void;
  onOpenNewBot: () => void;
  onCreateChannel: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  language,
  companies,
  activeCompany,
  bots,
  channels,
  lastMessages,
  activeRoute,
  pendingApprovalsCount,
  tasksCount,
  dealsCount,
  automationsCount,
  onSelectCompany,
  onOpenNewCompany,
  onEditCompany,
  onSelectRoute,
  onOpenNewBot,
  onCreateChannel,
}) => {
  const t = translations[language];
  const [query, setQuery] = useState("");
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!workspaceMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(e.target as Node)) {
        setWorkspaceMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setWorkspaceMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [workspaceMenuOpen]);

  const workspaceItems = useMemo<
    Array<{
      kind: "tasks" | "crm" | "automations" | "marketplace" | "approvals" | "meetings" | "standup" | "documents" | "brain" | "ego" | "vault";
      icon: React.ReactNode;
      label: string;
      badge?: number;
      badgeWarn?: boolean;
    }>
  >(
    () => [
      {
        kind: "tasks",
        icon: <CheckSquare className="h-4 w-4 shrink-0" />,
        label: t.tasks,
        badge: tasksCount > 0 ? tasksCount : undefined,
      },
      {
        kind: "crm",
        icon: <Briefcase className="h-4 w-4 shrink-0" />,
        label: t.crm,
        badge: dealsCount > 0 ? dealsCount : undefined,
      },
      {
        kind: "automations",
        icon: <Zap className="h-4 w-4 shrink-0" />,
        label: t.automations,
        badge: automationsCount > 0 ? automationsCount : undefined,
      },
      {
        kind: "marketplace",
        icon: <Store className="h-4 w-4 shrink-0" />,
        label: t.marketplace,
      },
      {
        kind: "approvals",
        icon: <ShieldCheck className="h-4 w-4 shrink-0" />,
        label: t.approvals,
        badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
        badgeWarn: true,
      },
      {
        kind: "standup",
        icon: <Users className="h-4 w-4 shrink-0" />,
        label: t.standup,
      },
      {
        kind: "meetings",
        icon: <Video className="h-4 w-4 shrink-0" />,
        label: t.meetings,
      },
      {
        kind: "documents",
        icon: <FolderOpen className="h-4 w-4 shrink-0" />,
        label: t.documents,
      },
      {
        kind: "brain",
        icon: <BrainCircuit className="h-4 w-4 shrink-0" />,
        label: t.brain,
      },
      {
        kind: "ego",
        icon: <Globe className="h-4 w-4 shrink-0 text-cyan-600" />,
        label: t.egoBrowser,
      },
      {
        kind: "vault",
        icon: <KeyRound className="h-4 w-4 shrink-0" />,
        label: t.vault,
      },
    ],
    [t, tasksCount, dealsCount, automationsCount, pendingApprovalsCount]
  );

  const activeWorkspaceItem = workspaceItems.find((item) => item.kind === activeRoute.kind) || null;
  const triggerBadge =
    activeWorkspaceItem?.badge !== undefined
      ? { count: activeWorkspaceItem.badge, warn: Boolean(activeWorkspaceItem.badgeWarn) }
      : pendingApprovalsCount > 0
      ? { count: pendingApprovalsCount, warn: true }
      : null;

  const filteredBots = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return bots;
    return bots.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
    );
  }, [bots, query]);

  const pinnedBots = useMemo(() => filteredBots.filter((b) => b.pinned).slice(0, 3), [filteredBots]);
  const rosterBots = useMemo(
    () => filteredBots.filter((b) => !pinnedBots.some((p) => p.id === b.id)),
    [filteredBots, pinnedBots]
  );

  return (
    <aside className="flex h-full w-[290px] shrink-0 flex-col border-e border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      {/* Multi-Company Switcher */}
      <div className="relative border-b border-[var(--border-hairline)] p-2.5">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setCompanyMenuOpen((o) => !o)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-[var(--bg-canvas)]"
          >
            <div
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
              style={{ backgroundColor: activeCompany?.color || "#0A0A0A" }}
            >
              {(activeCompany?.name || "C").slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold">
                {activeCompany?.name || "Select Company"}
              </div>
              <div className="truncate text-[10px] text-[var(--text-secondary)]">
                {activeCompany?.industry || `${companies.length} workspace(s)`}
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
          </button>

          {activeCompany && (
            <button
              onClick={() => onEditCompany(activeCompany)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              title="Edit Company"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {companyMenuOpen && (
          <div className="absolute left-2.5 right-2.5 top-full z-30 mt-1 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-xl">
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {t.switchCompany}
            </div>
            <div className="max-h-48 space-y-0.5 overflow-y-auto">
              {companies.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    onSelectCompany(c.id);
                    setCompanyMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs ${
                    c.id === activeCompany?.id ? "bg-[var(--bg-subtle)] font-semibold" : "hover:bg-[var(--bg-canvas)]"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="truncate flex-1">{c.name}</span>
                  {c.industry && (
                    <span className="truncate text-[10px] text-[var(--text-secondary)]">{c.industry}</span>
                  )}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                setCompanyMenuOpen(false);
                onOpenNewCompany();
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-xl border-t border-[var(--border-hairline)] px-2 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>+ {t.newCompany}</span>
            </button>
          </div>
        )}
      </div>

      {/* Top Search + New Bot */}
      <div className="flex items-center gap-2 p-3 pb-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-3 text-xs outline-none transition focus:border-[var(--text-primary)]"
          />
        </div>
        <button
          onClick={onOpenNewBot}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs transition hover:bg-[var(--bg-subtle)]"
          title={t.newBot}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Roster */}
      <div className="flex-1 overflow-y-auto px-3 py-1">
        {bots.length === 0 ? (
          <div className="my-4 rounded-2xl border border-dashed border-[var(--border-hairline)] p-4 text-center text-xs">
            <p className="text-[var(--text-secondary)]">No Bots in this company yet.</p>
            <div className="mt-2.5 flex justify-center gap-1.5">
              <button
                onClick={onOpenNewBot}
                className="rounded-full bg-[var(--text-primary)] px-3 py-1 text-[11px] font-medium text-[var(--bg-surface)]"
              >
                + {t.newBot}
              </button>
              <button
                onClick={() => onSelectRoute({ kind: "marketplace" })}
                className="rounded-full border border-[var(--border-hairline)] px-3 py-1 text-[11px]"
              >
                Templates
              </button>
            </div>
          </div>
        ) : (
          <>
            {pinnedBots.length > 0 && (
              <div className="mb-3 grid grid-cols-3 gap-2 pt-1">
                {pinnedBots.map((bot) => {
                  const selected = activeRoute.kind === "bot" && activeRoute.id === bot.id;
                  return (
                    <button
                      key={bot.id}
                      onClick={() => onSelectRoute({ kind: "bot", id: bot.id })}
                      className={`group flex flex-col items-center rounded-2xl px-1.5 py-2.5 text-center transition ${
                        selected
                          ? "bg-[var(--bg-subtle)] ring-1 ring-[var(--border-hairline)]"
                          : "hover:bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <BotMark shape={bot.shape} color={bot.color} size={46} status={bot.status} />
                      <span className="mt-1.5 line-clamp-2 text-[11.5px] font-medium leading-tight text-[var(--text-primary)]">
                        {bot.name}
                      </span>
                      {bot.unreadCount > 0 && (
                        <span className="mt-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {bot.unreadCount} new
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-0.5">
              {rosterBots.map((bot) => {
                const selected = activeRoute.kind === "bot" && activeRoute.id === bot.id;
                const lastMsg = lastMessages[bot.id];
                const snippet = lastMsg?.content || bot.title;
                return (
                  <button
                    key={bot.id}
                    onClick={() => onSelectRoute({ kind: "bot", id: bot.id })}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      selected ? "bg-[var(--bg-subtle)]" : "hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    <BotMark shape={bot.shape} color={bot.color} size={34} status={bot.status} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {bot.name}
                        </span>
                        {bot.status === "waiting_approval" && (
                          <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-700 dark:text-amber-300">
                            Yes?
                          </span>
                        )}
                        {bot.unreadCount > 0 && (
                          <span className="shrink-0 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                            {bot.unreadCount}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11.5px] text-[var(--text-secondary)]">{snippet}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Group Channels */}
        <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {t.channels}
            </span>
            <button
              onClick={onCreateChannel}
              className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              title="New Group Channel"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {channels.map((ch) => {
              const selected = activeRoute.kind === "channel" && activeRoute.id === ch.id;
              return (
                <button
                  key={ch.id}
                  onClick={() => onSelectRoute({ kind: "channel", id: ch.id })}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition ${
                    selected
                      ? "bg-[var(--bg-subtle)] font-medium text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Hash className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{ch.name}</span>
                  <MemberStack
                    className="ml-auto"
                    size={16}
                    max={3}
                    members={ch.botIds.map((id) => bots.find((b) => b.id === id)).filter((b): b is Bot => Boolean(b))}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Workspace Navigation */}
      <nav className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 p-2 space-y-0.5">
        <div ref={workspaceMenuRef} className="relative">
          {workspaceMenuOpen && (
            <div
              role="menu"
              className="absolute bottom-full left-0 right-0 z-30 mb-1.5 space-y-0.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
            >
              {workspaceItems.map((item) => (
                <NavButton
                  key={item.kind}
                  active={activeRoute.kind === item.kind}
                  icon={item.icon}
                  label={item.label}
                  badge={item.badge}
                  badgeWarn={item.badgeWarn}
                  onClick={() => {
                    onSelectRoute({ kind: item.kind });
                    setWorkspaceMenuOpen(false);
                  }}
                />
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen((o) => !o)}
            aria-expanded={workspaceMenuOpen}
            aria-haspopup="menu"
            className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[12.5px] font-medium transition ${
              activeWorkspaceItem
                ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            }`}
          >
            {activeWorkspaceItem ? activeWorkspaceItem.icon : <LayoutGrid className="h-4 w-4 shrink-0" />}
            <span className="truncate">
              {activeWorkspaceItem ? activeWorkspaceItem.label : t.workspaceTools}
            </span>
            <span className="ms-auto flex items-center gap-1.5 shrink-0">
              {triggerBadge && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    activeWorkspaceItem
                      ? "bg-white/20 text-[var(--bg-surface)]"
                      : triggerBadge.warn
                      ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {triggerBadge.count}
                </span>
              )}
              <ChevronUp
                className={`h-3.5 w-3.5 opacity-70 transition-transform ${
                  workspaceMenuOpen ? "rotate-180" : ""
                }`}
              />
            </span>
          </button>
        </div>

        <NavButton
          active={activeRoute.kind === "settings"}
          icon={<Settings className="h-4 w-4" />}
          label={t.settings}
          onClick={() => onSelectRoute({ kind: "settings" })}
        />
      </nav>
    </aside>
  );
};

const NavButton: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  badgeWarn?: boolean;
  onClick: () => void;
}> = ({ active, icon, label, badge, badgeWarn, onClick }) => (
  <button
    onClick={onClick}
    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[12.5px] font-medium transition ${
      active
        ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
    }`}
  >
    {icon}
    <span className="truncate">{label}</span>
    {badge !== undefined && (
      <span
        className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
          active
            ? "bg-white/20 text-[var(--bg-surface)]"
            : badgeWarn
            ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
        }`}
      >
        {badge}
      </span>
    )}
  </button>
);
