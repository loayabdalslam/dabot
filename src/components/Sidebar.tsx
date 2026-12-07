import React, { useMemo, useState } from "react";
import {
  BrainCircuit,
  Briefcase,
  Building2,
  CheckSquare,
  ChevronDown,
  FolderOpen,
  Globe,
  Hash,
  KeyRound,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Users,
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

  const railItems = useMemo<
    Array<{
      kind:
        | "tasks"
        | "crm"
        | "automations"
        | "standup"
        | "meetings"
        | "documents"
        | "brain"
        | "ego"
        | "approvals"
        | "marketplace"
        | "vault";
      icon: React.ReactNode;
      label: string;
      badge?: number;
      badgeWarn?: boolean;
      group: "ops" | "intel" | "sys";
    }>
  >(
    () => [
      {
        kind: "tasks",
        icon: <CheckSquare className="h-[18px] w-[18px]" />,
        label: t.tasks,
        badge: tasksCount > 0 ? tasksCount : undefined,
        group: "ops",
      },
      {
        kind: "crm",
        icon: <Briefcase className="h-[18px] w-[18px]" />,
        label: t.crm,
        badge: dealsCount > 0 ? dealsCount : undefined,
        group: "ops",
      },
      {
        kind: "automations",
        icon: <Zap className="h-[18px] w-[18px]" />,
        label: t.automations,
        badge: automationsCount > 0 ? automationsCount : undefined,
        group: "ops",
      },
      {
        kind: "approvals",
        icon: <ShieldCheck className="h-[18px] w-[18px]" />,
        label: t.approvals,
        badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
        badgeWarn: true,
        group: "ops",
      },
      {
        kind: "standup",
        icon: <Users className="h-[18px] w-[18px]" />,
        label: t.standup,
        group: "intel",
      },
      {
        kind: "meetings",
        icon: <Video className="h-[18px] w-[18px]" />,
        label: t.meetings,
        group: "intel",
      },
      {
        kind: "brain",
        icon: <BrainCircuit className="h-[18px] w-[18px]" />,
        label: t.brain,
        group: "intel",
      },
      {
        kind: "documents",
        icon: <FolderOpen className="h-[18px] w-[18px]" />,
        label: t.documents,
        group: "intel",
      },
      {
        kind: "ego",
        icon: <Globe className="h-[18px] w-[18px] text-cyan-500" />,
        label: t.egoBrowser,
        group: "sys",
      },
      {
        kind: "marketplace",
        icon: <Store className="h-[18px] w-[18px]" />,
        label: t.marketplace,
        group: "sys",
      },
      {
        kind: "vault",
        icon: <KeyRound className="h-[18px] w-[18px]" />,
        label: t.vault,
        group: "sys",
      },
    ],
    [t, tasksCount, dealsCount, automationsCount, pendingApprovalsCount]
  );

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

  const pinnedBots = useMemo(
    () => filteredBots.filter((b) => b.pinned).slice(0, 3),
    [filteredBots]
  );
  const rosterBots = useMemo(
    () => filteredBots.filter((b) => !pinnedBots.some((p) => p.id === b.id)),
    [filteredBots, pinnedBots]
  );

  const isChatRoute = activeRoute.kind === "bot" || activeRoute.kind === "channel";

  return (
    <div className="flex h-full shrink-0 border-e border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      {/* Primary Navigation Icon Rail */}
      <nav
        aria-label="Primary Navigation"
        className="flex h-full w-[58px] shrink-0 flex-col items-center justify-between border-e border-[var(--border-hairline)] bg-[var(--bg-rail)] py-2.5"
      >
        <div className="flex flex-col items-center gap-1">
          <RailButton
            active={isChatRoute}
            icon={<MessageSquare className="h-[18px] w-[18px]" />}
            label={language === "ar" ? "المحادثات" : "Teammates & Chat"}
            onClick={() => {
              if (bots[0]) onSelectRoute({ kind: "bot", id: bots[0].id });
              else if (channels[0]) onSelectRoute({ kind: "channel", id: channels[0].id });
            }}
          />

          <div className="my-1 h-px w-6 bg-[var(--border-hairline)]" />

          {railItems
            .filter((i) => i.group === "ops")
            .map((item) => (
              <RailButton
                key={item.kind}
                active={activeRoute.kind === item.kind}
                icon={item.icon}
                label={item.label}
                badge={item.badge}
                badgeWarn={item.badgeWarn}
                onClick={() => onSelectRoute({ kind: item.kind })}
              />
            ))}

          <div className="my-1 h-px w-6 bg-[var(--border-hairline)]" />

          {railItems
            .filter((i) => i.group === "intel")
            .map((item) => (
              <RailButton
                key={item.kind}
                active={activeRoute.kind === item.kind}
                icon={item.icon}
                label={item.label}
                onClick={() => onSelectRoute({ kind: item.kind })}
              />
            ))}

          <div className="my-1 h-px w-6 bg-[var(--border-hairline)]" />

          {railItems
            .filter((i) => i.group === "sys")
            .map((item) => (
              <RailButton
                key={item.kind}
                active={activeRoute.kind === item.kind}
                icon={item.icon}
                label={item.label}
                onClick={() => onSelectRoute({ kind: item.kind })}
              />
            ))}
        </div>

        <RailButton
          active={activeRoute.kind === "settings"}
          icon={<Settings className="h-[18px] w-[18px]" />}
          label={t.settings}
          onClick={() => onSelectRoute({ kind: "settings" })}
        />
      </nav>

      {/* Contextual Workspace & Roster Panel */}
      <aside className="flex h-full w-[252px] shrink-0 flex-col bg-[var(--bg-surface)]">
        {/* Multi-Company Switcher */}
        <div className="relative border-b border-[var(--border-hairline)] p-2.5">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCompanyMenuOpen((o) => !o)}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-[var(--bg-canvas)]"
            >
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold text-white shadow-xs"
                style={{ backgroundColor: activeCompany?.color || "#4F46E5" }}
              >
                {(activeCompany?.name || "C").slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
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
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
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
                    className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition ${
                      c.id === activeCompany?.id
                        ? "bg-[var(--bg-subtle)] font-semibold"
                        : "hover:bg-[var(--bg-canvas)]"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: c.color }}
                    />
                    <span className="flex-1 truncate">{c.name}</span>
                    {c.industry && (
                      <span className="truncate text-[10px] text-[var(--text-secondary)]">
                        {c.industry}
                      </span>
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

        {/* Search + New Bot */}
        <div className="flex items-center gap-2 p-2.5 pb-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-2.5 text-xs outline-none transition focus:border-indigo-500/50"
            />
          </div>
          <button
            onClick={onOpenNewBot}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white shadow-xs transition hover:brightness-110"
            title={t.newBot}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Teammates & Channels */}
        <div className="flex-1 overflow-y-auto px-2.5 py-1">
          {bots.length === 0 ? (
            <div className="my-4 rounded-2xl border border-dashed border-[var(--border-hairline)] p-4 text-center text-xs">
              <p className="text-[var(--text-secondary)]">No Bots in this company yet.</p>
              <div className="mt-2.5 flex justify-center gap-1.5">
                <button
                  onClick={onOpenNewBot}
                  className="rounded-full bg-[var(--accent-primary)] px-3 py-1 text-[11px] font-medium text-white"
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
                <div className="mb-3 grid grid-cols-3 gap-1.5 pt-1">
                  {pinnedBots.map((bot) => {
                    const selected =
                      activeRoute.kind === "bot" && activeRoute.id === bot.id;
                    return (
                      <button
                        key={bot.id}
                        onClick={() => onSelectRoute({ kind: "bot", id: bot.id })}
                        className={`group flex flex-col items-center rounded-2xl px-1.5 py-2 text-center transition ${
                          selected
                            ? "bg-[var(--accent-soft)] ring-1 ring-indigo-500/35"
                            : "hover:bg-[var(--bg-canvas)]"
                        }`}
                      >
                        <BotMark
                          shape={bot.shape}
                          color={bot.color}
                          size={42}
                          status={bot.status}
                        />
                        <span className="mt-1.5 line-clamp-2 text-[11px] font-medium leading-tight text-[var(--text-primary)]">
                          {bot.name}
                        </span>
                        {bot.unreadCount > 0 && (
                          <span className="mt-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                            {bot.unreadCount} new
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {language === "ar" ? "الفريق" : "Teammates"}
              </div>
              <div className="space-y-0.5">
                {rosterBots.map((bot) => {
                  const selected =
                    activeRoute.kind === "bot" && activeRoute.id === bot.id;
                  const lastMsg = lastMessages[bot.id];
                  const snippet = lastMsg?.content || bot.title;
                  return (
                    <button
                      key={bot.id}
                      onClick={() => onSelectRoute({ kind: "bot", id: bot.id })}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition ${
                        selected
                          ? "bg-[var(--accent-soft)] ring-1 ring-indigo-500/30"
                          : "hover:bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <BotMark
                        shape={bot.shape}
                        color={bot.color}
                        size={32}
                        status={bot.status}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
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
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          {snippet}
                        </p>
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
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {t.channels}
              </span>
              <button
                onClick={onCreateChannel}
                className="rounded-md p-0.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                title="New Group Channel"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-0.5">
              {channels.map((ch) => {
                const selected =
                  activeRoute.kind === "channel" && activeRoute.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    onClick={() => onSelectRoute({ kind: "channel", id: ch.id })}
                    className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[12.5px] transition ${
                      selected
                        ? "bg-[var(--accent-soft)] font-medium text-[var(--text-primary)] ring-1 ring-indigo-500/30"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Hash className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{ch.name}</span>
                    <MemberStack
                      className="ml-auto"
                      size={16}
                      max={3}
                      members={ch.botIds
                        .map((id) => bots.find((b) => b.id === id))
                        .filter((b): b is Bot => Boolean(b))}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};

const RailButton: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  badgeWarn?: boolean;
  onClick: () => void;
}> = ({ active, icon, label, badge, badgeWarn, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition ${
      active
        ? "bg-[var(--accent-primary)] text-white shadow-sm"
        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
    }`}
  >
    {icon}
    {badge !== undefined && badge > 0 && (
      <span
        className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9.5px] font-bold ${
          badgeWarn
            ? "bg-amber-500 text-white"
            : active
            ? "bg-white text-indigo-700"
            : "bg-indigo-600 text-white"
        }`}
      >
        {badge > 99 ? "99+" : badge}
      </span>
    )}
  </button>
);
