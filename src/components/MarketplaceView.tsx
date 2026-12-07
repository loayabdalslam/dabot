import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, ExternalLink, KeyRound, Layers, Play, Plug, Plus, Search, Sparkles, Zap } from "lucide-react";
import { api } from "../lib/api";
import { translations } from "../i18n/translations";
import type { BotTemplate, CeoToolkitItem, ComposioStatus, PluginItem } from "../types/dabot";
import { BotMark } from "./BotMark";

interface MarketplaceViewProps {
  language: "en" | "ar";
  templates: BotTemplate[];
  plugins: PluginItem[];
  ceoToolkits?: CeoToolkitItem[];
  composioStatus?: ComposioStatus;
  onInstallTemplate: (templateId: string) => Promise<void>;
  onCreateMultiSkillBot?: (skillIds: string[]) => void;
  onTogglePlugin: (id: string) => Promise<void>;
  onAddCustomPlugin: (body: {
    name: string;
    category: string;
    description: string;
    transport: string;
    commandOrUrl: string;
  }) => Promise<void>;
  onRefresh?: () => Promise<void>;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  language,
  templates,
  plugins,
  ceoToolkits = [],
  composioStatus,
  onInstallTemplate,
  onCreateMultiSkillBot,
  onTogglePlugin,
  onAddCustomPlugin,
  onRefresh,
}) => {
  const t = translations[language];
  const isAr = language === "ar";
  const [mode, setMode] = useState<"bots" | "builtin" | "plugins" | "composio">("bots");
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("All");
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(48);
  const [builtinData, setBuiltinData] = useState<{
    skills: Array<{ id: string; name: string; nameAr: string; category: string; description: string; descriptionAr: string }>;
    prompts: { total: number; matched: number; domains: string[]; items: Array<{ id: string; domain: string; prompt: string; recommendedActions: string[]; antiDriftRule: string }> };
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAddPlugin, setShowAddPlugin] = useState(false);
  const [plgName, setPlgName] = useState("");
  const [plgCmd, setPlgCmd] = useState("");
  const [plgTransport, setPlgTransport] = useState("mcp-stdio");

  // Composio Hub state
  const [compKey, setCompKey] = useState("");
  const [compPrefix, setCompPrefix] = useState(composioStatus?.userIdPrefix || "dabot_ceo");
  const [compDocs, setCompDocs] = useState<{ title: string; steps: string[]; endpoints: string[] } | null>(null);
  const [showDocs, setShowDocs] = useState(false);
  const [compMsg, setCompMsg] = useState("");
  const [connectedSlugs, setConnectedSlugs] = useState<Set<string>>(new Set());
  const [execSlug, setExecSlug] = useState("GMAIL_FETCH_EMAILS");
  const [execArgs, setExecArgs] = useState('{"max_results": 5}');
  const [execResult, setExecResult] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "builtin") return;
    void api.getBuiltinSkills(search, cat, 60).then(setBuiltinData).catch(() => {});
  }, [mode, search, cat]);

  useEffect(() => {
    if (mode !== "composio") return;
    void api.getComposioStatus().then((st) => {
      setCompPrefix(st.userIdPrefix);
      setCompDocs(st.docs?.[language] || st.docs?.en || null);
      if (st.configured) {
        void api
          .getComposioConnections()
          .then((res) => {
            const slugs = new Set<string>();
            for (const item of res.items || []) {
              const tk = (item.toolkit as { slug?: string })?.slug || String(item.appName || "");
              if (tk) slugs.add(tk.toLowerCase());
            }
            setConnectedSlugs(slugs);
          })
          .catch(() => {});
      }
    });
  }, [mode, language]);

  const categories = useMemo(() => {
    const src =
      mode === "bots"
        ? templates.map((x) => x.category)
        : mode === "builtin"
        ? builtinData?.prompts.domains || []
        : mode === "plugins"
        ? plugins.map((x) => x.category)
        : ceoToolkits.map((x) => x.category);
    return ["All", ...Array.from(new Set(src))];
  }, [mode, templates, builtinData, plugins, ceoToolkits]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (cat !== "All" && tpl.category !== cat) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.title.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q)
      );
    });
  }, [templates, search, cat]);

  const filteredPlugins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plugins.filter((p) => {
      if (cat !== "All" && p.category !== cat) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    });
  }, [plugins, search, cat]);

  const filteredToolkits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ceoToolkits.filter((tk) => {
      if (cat !== "All" && tk.category !== cat) return false;
      if (!q) return true;
      return (
        tk.name.toLowerCase().includes(q) ||
        tk.description.toLowerCase().includes(q) ||
        tk.ceoUseCases.some((u) => u.toLowerCase().includes(q))
      );
    });
  }, [ceoToolkits, search, cat]);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-8">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)]">Jobs & Tools</div>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              Start with a Bot that knows the job.
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Don’t start from a blank chat. Browse proven Bots & MCP plugins, add one to your team, and give it work.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
            <button
              onClick={() => {
                setMode("bots");
                setCat("All");
              }}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                mode === "bots" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Bots ({templates.length})</span>
            </button>
            <button
              onClick={() => {
                setMode("builtin");
                setCat("All");
              }}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                mode === "builtin" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-cyan-500" />
              <span>Built-in 1,000 Prompts</span>
            </button>
            <button
              onClick={() => {
                setMode("plugins");
                setCat("All");
              }}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                mode === "plugins" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Plugins & MCP ({plugins.length})</span>
            </button>
            <button
              onClick={() => {
                setMode("composio");
                setCat("All");
              }}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                mode === "composio" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <Zap className="h-3.5 w-3.5 text-emerald-500" />
              <span>{t.composioHub} ({ceoToolkits.length})</span>
            </button>
          </div>
        </div>

        {/* Search & Category Pills */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setCat(c)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  cat === c
                    ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                    : "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search marketplace..."
                className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-4 text-xs outline-none"
              />
            </div>
            {mode === "bots" && onCreateMultiSkillBot && selectedSkillIds.length > 0 && (
              <button
                onClick={() => {
                  onCreateMultiSkillBot(selectedSkillIds);
                  setSelectedSkillIds([]);
                }}
                className="flex items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--bg-surface)]"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>
                  {isAr
                    ? `إنشاء بوت بـ ${selectedSkillIds.length} مهارات`
                    : `Create Multi-Skill Bot (${selectedSkillIds.length})`}
                </span>
              </button>
            )}
            {mode === "plugins" && (
              <button
                onClick={() => setShowAddPlugin(!showAddPlugin)}
                className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Custom MCP</span>
              </button>
            )}
          </div>
        </div>

        {showAddPlugin && mode === "plugins" && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <input
              value={plgName}
              onChange={(e) => setPlgName(e.target.value)}
              placeholder="Plugin name (e.g. Postgres MCP)"
              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
            />
            <select
              value={plgTransport}
              onChange={(e) => setPlgTransport(e.target.value)}
              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
            >
              <option value="mcp-stdio">MCP Stdio</option>
              <option value="mcp-http">MCP HTTP / SSE</option>
              <option value="cli-bridge">CLI Bridge</option>
            </select>
            <input
              value={plgCmd}
              onChange={(e) => setPlgCmd(e.target.value)}
              placeholder="Command or URL (e.g. npx -y @modelcontextprotocol/server-postgres)"
              className="min-w-[260px] flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs outline-none"
            />
            <button
              onClick={async () => {
                if (!plgName.trim()) return;
                await onAddCustomPlugin({
                  name: plgName.trim(),
                  category: "Custom MCP",
                  description: "User-connected MCP server",
                  transport: plgTransport,
                  commandOrUrl: plgCmd.trim(),
                });
                setPlgName("");
                setPlgCmd("");
                setShowAddPlugin(false);
              }}
              className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
            >
              Install
            </button>
          </div>
        )}

        {/* Grid */}
        {mode === "bots" ? (
          <>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredTemplates.slice(0, visibleCount).map((tpl) => {
                const skillId = tpl.skillIds?.[0] || (tpl.id.startsWith("skill-") ? tpl.id : null);
                const isSelected = skillId ? selectedSkillIds.includes(skillId) : false;
                return (
                  <div
                    key={tpl.id}
                    className={`flex flex-col justify-between rounded-3xl border bg-[var(--bg-surface)] p-5 shadow-2xs transition hover:shadow-md ${
                      isSelected ? "border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]" : "border-[var(--border-hairline)]"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <BotMark shape={tpl.shape} color={tpl.color} size={44} />
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                            {tpl.category}
                          </span>
                          {skillId && onCreateMultiSkillBot && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedSkillIds((prev) =>
                                  isSelected ? prev.filter((x) => x !== skillId) : [...prev, skillId]
                                )
                              }
                              title={isAr ? "تحديد للدمج في بوت متعدد المهارات" : "Select to combine into a Multi-Skill Bot"}
                              className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                                isSelected
                                  ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-surface)]"
                                  : "border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]"
                              }`}
                            >
                              {isSelected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                            </button>
                          )}
                        </div>
                      </div>
                      <h3 className="mt-3 flex items-center gap-1.5 text-base font-semibold">
                        {tpl.emoji && <span>{tpl.emoji}</span>}
                        <span>{tpl.name}</span>
                      </h3>
                      <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">{tpl.title}</p>
                      <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {tpl.description}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3">
                      <span className="text-[11px] text-[var(--text-secondary)]">by {tpl.creator}</span>
                      <button
                        disabled={installingId === tpl.id}
                        onClick={async () => {
                          setInstallingId(tpl.id);
                          try {
                            await onInstallTemplate(tpl.id);
                          } finally {
                            setInstallingId(null);
                          }
                        }}
                        className="rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--bg-surface)] transition hover:opacity-90 disabled:opacity-50"
                      >
                        {installingId === tpl.id ? "Adding..." : t.addToTeam}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {filteredTemplates.length > visibleCount && (
              <div className="mt-6 flex justify-center">
                <button
                  onClick={() => setVisibleCount((c) => c + 48)}
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                >
                  {isAr
                    ? `عرض المزيد (${filteredTemplates.length - visibleCount} متبقي)`
                    : `Load more (${filteredTemplates.length - visibleCount} remaining)`}
                </button>
              </div>
            )}
          </>
        ) : mode === "plugins" ? (
          <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filteredPlugins.map((plg) => (
              <div
                key={plg.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-xs font-bold text-white"
                      style={{ backgroundColor: plg.iconColor }}
                    >
                      {plg.iconText}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{plg.name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {plg.category} · {plg.transport}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {plg.description}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5">
                  <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                    {plg.enabled ? "Connected" : "Available"}
                  </span>
                  <button
                    onClick={() => void onTogglePlugin(plg.id)}
                    className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                      plg.enabled
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                    }`}
                  >
                    {plg.enabled && <Check className="h-3 w-3" />}
                    <span>{plg.enabled ? "Enabled" : "Connect"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : mode === "builtin" ? (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {(builtinData?.skills || []).map((sk) => (
                <div
                  key={sk.id}
                  className="rounded-2xl border border-emerald-500/25 bg-[var(--bg-surface)] p-4 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{isAr ? sk.nameAr : sk.name}</span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      {isAr ? "مفعّل افتراضياً" : "Active by Default"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {isAr ? sk.descriptionAr : sk.description}
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>
                  {isAr
                    ? `عرض ${builtinData?.prompts.items.length || 0} من أصل ${builtinData?.prompts.matched || 0} برومت متوقع (الإجمالي ${builtinData?.prompts.total || 1000})`
                    : `Showing ${builtinData?.prompts.items.length || 0} of ${builtinData?.prompts.matched || 0} matched prompts (${builtinData?.prompts.total || 1000} total forecasted)`}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {(builtinData?.prompts.items || []).map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium">
                          {p.domain}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--text-secondary)]">{p.id}</span>
                      </div>
                      <p dir="auto" className="mt-2 font-medium leading-relaxed">
                        {p.prompt}
                      </p>
                      <p className="mt-1.5 text-[10.5px] text-[var(--text-secondary)]">
                        Anti-drift: {p.antiDriftRule}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2">
                      <div className="flex flex-wrap gap-1">
                        {p.recommendedActions.map((a) => (
                          <span key={a} className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[9.5px]">
                            {a}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(p.prompt);
                          setCopiedId(p.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="shrink-0 rounded-full border border-[var(--border-hairline)] px-2.5 py-1 text-[10.5px] font-medium hover:bg-[var(--bg-subtle)]"
                      >
                        {copiedId === p.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Composio Executive Hub & CEO Daily Tools */
          <div className="mt-6 space-y-5">
            {/* Composio Setup & Docs Banner */}
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">
                      Composio v3.1 API Bridge {composioStatus?.configured ? "• Connected" : "• Setup"}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {composioStatus?.configured
                        ? `Key: ${composioStatus.apiKeyMasked} · User prefix: ${composioStatus.userIdPrefix}`
                        : "Paste your Composio API key to unlock 1-click OAuth & execution across 30+ executive tools."}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setShowDocs((v) => !v)}
                  className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 font-medium hover:bg-[var(--bg-subtle)]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>{isAr ? "دليل التركيب (Docs)" : "Composio Setup Docs"}</span>
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  dir="ltr"
                  value={compKey}
                  onChange={(e) => setCompKey(e.target.value)}
                  placeholder={composioStatus?.configured ? `Replace key (${composioStatus.apiKeyMasked})` : "Paste Composio Project API Key..."}
                  className="min-w-[240px] flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 font-mono outline-none"
                />
                <input
                  dir="ltr"
                  value={compPrefix}
                  onChange={(e) => setCompPrefix(e.target.value)}
                  placeholder="dabot_ceo"
                  className="w-40 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 font-mono outline-none"
                />
                <button
                  onClick={async () => {
                    const res = await api.saveComposioConfig({
                      ...(compKey ? { apiKey: compKey } : {}),
                      userIdPrefix: compPrefix,
                    });
                    setCompKey("");
                    setCompMsg(res.configured ? "Composio API Key encrypted & saved!" : "Prefix saved.");
                    if (onRefresh) await onRefresh();
                  }}
                  className="rounded-full bg-[var(--text-primary)] px-4 py-2 font-medium text-[var(--bg-surface)]"
                >
                  {isAr ? "حفظ المفتاح" : "Save Key"}
                </button>
              </div>

              {compMsg && <div className="mt-2 text-[11px] text-emerald-600">{compMsg}</div>}

              {showDocs && compDocs && (
                <div className="mt-4 space-y-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                  <div className="font-semibold">{compDocs.title}</div>
                  <ul className="space-y-1 text-[11.5px] text-[var(--text-secondary)]">
                    {compDocs.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                  <pre dir="ltr" className="overflow-x-auto rounded-xl bg-black/90 p-3 font-mono text-[10.5px] text-neutral-100">
                    {compDocs.endpoints.join("\n")}
                  </pre>
                </div>
              )}
            </div>

            {/* Interactive Tool Runner */}
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs">
              <div className="mb-2 font-semibold">
                {isAr ? "تشغيل أداة Composio مباشرة (Quick Execute)" : "Run Any Composio Tool Action Directly"}
              </div>
              <div dir="ltr" className="flex flex-wrap gap-2">
                <input
                  value={execSlug}
                  onChange={(e) => setExecSlug(e.target.value)}
                  placeholder="TOOL_SLUG (e.g. GMAIL_FETCH_EMAILS)"
                  className="w-60 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                />
                <input
                  value={execArgs}
                  onChange={(e) => setExecArgs(e.target.value)}
                  placeholder='{"max_results": 5}'
                  className="min-w-[200px] flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                />
                <button
                  onClick={async () => {
                    try {
                      const parsed = execArgs.trim() ? JSON.parse(execArgs) : {};
                      const out = await api.executeComposioTool(execSlug, parsed);
                      setExecResult(JSON.stringify(out, null, 2));
                    } catch (err) {
                      setExecResult(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-4 py-1.5 font-medium text-[var(--bg-surface)]"
                >
                  <Play className="h-3 w-3" />
                  <span>Execute</span>
                </button>
              </div>
              {execResult && (
                <pre dir="ltr" className="mt-2.5 max-h-40 overflow-y-auto rounded-xl bg-black/90 p-3 font-mono text-[11px] text-neutral-100">
                  {execResult}
                </pre>
              )}
            </div>

            {/* 30+ CEO & Company Daily Toolkits Grid */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {filteredToolkits.map((tk) => {
                const isConnected = connectedSlugs.has(tk.slug.toLowerCase());
                return (
                  <div
                    key={tk.slug}
                    className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                          style={{ backgroundColor: tk.iconColor }}
                        >
                          {tk.iconText}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{tk.name}</div>
                          <div className="truncate text-[10.5px] text-[var(--text-secondary)]">{tk.category}</div>
                        </div>
                      </div>
                      <p className="mt-2.5 leading-relaxed text-[var(--text-secondary)]">{tk.description}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {tk.ceoUseCases.slice(0, 2).map((u) => (
                          <span
                            key={u}
                            className="rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                          >
                            {u}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5">
                      <button
                        onClick={() => {
                          setExecSlug(tk.sampleActions[0] || tk.slug.toUpperCase());
                          setExecArgs("{}");
                        }}
                        className="font-mono text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        title="Load sample action into Quick Execute"
                      >
                        {tk.sampleActions[0]}
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            const link = await api.createComposioConnectLink(tk.slug);
                            if (link.redirect_url) {
                              window.open(link.redirect_url, "_blank");
                              setCompMsg(`Opened OAuth link for ${tk.name}! Complete sign-in in the browser tab.`);
                            }
                          } catch (err) {
                            setCompMsg(err instanceof Error ? err.message : String(err));
                          }
                        }}
                        className={`flex items-center gap-1 rounded-full px-3 py-1 font-medium ${
                          isConnected
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                        }`}
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{isConnected ? "Connected" : "Connect"}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
