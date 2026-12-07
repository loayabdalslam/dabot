import React, { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Network,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  AppSettings,
  AspEndpoint,
  DiscoveredCli,
  DiscoveredIde,
  ProviderConfig,
  ReasoningEffort,
} from "../types/dabot";
import { BrandIcon, detectModelBrand, mapProviderTypeToBrand } from "./BrandIcons";

interface SettingsViewProps {
  settings: AppSettings;
  providers: ProviderConfig[];
  clis: DiscoveredCli[];
  ides?: DiscoveredIde[];
  aspEndpoints: AspEndpoint[];
  onRefresh: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

type SettingsTab = "asp" | "providers" | "guardrails";

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  providers,
  clis,
  ides = [],
  aspEndpoints,
  onRefresh,
  onUpdateSettings,
}) => {
  const [tab, setTab] = useState<SettingsTab>("asp");

  // CLI Test Runner (with direct Model & Thinking Effort control)
  const [selectedCliId, setSelectedCliId] = useState(
    clis.find((c) => c.installed)?.id || ""
  );
  const [cliTestModel, setCliTestModel] = useState(
    clis.find((c) => c.installed)?.supportedModels[0] || ""
  );
  const [cliTestEffort, setCliTestEffort] = useState<ReasoningEffort>(
    settings.defaultReasoningEffort || "medium"
  );
  const [cliTestInput, setCliTestInput] = useState("echo ASP ready");
  const [cliTestOut, setCliTestOut] = useState<string | null>(null);
  const [cliRunning, setCliRunning] = useState(false);

  // ASP + ACP Config local state
  const [aspPort, setAspPort] = useState(String(settings.aspPort || 43110));
  const [protocolPref, setProtocolPref] = useState<"dual" | "acp" | "asp">(settings.protocolPreference || "dual");
  const [aspLocalToken, setAspLocalToken] = useState(settings.aspToken || "dabot-asp-local-token");
  const [defaultTimeout, setDefaultTimeout] = useState(String(settings.defaultTimeoutSeconds || 60));
  const [defaultRateLimit, setDefaultRateLimit] = useState(String(settings.defaultRateLimitPerMinute || 20));
  const [defaultEffort, setDefaultEffort] = useState<ReasoningEffort>(settings.defaultReasoningEffort || "medium");
  const [proactiveGlobal, setProactiveGlobal] = useState(settings.proactiveGlobalEnabled);
  const hostPolicy = settings.hostComputerUsePolicy || "balanced";
  const [toolPermMode, setToolPermMode] = useState<NonNullable<AppSettings["toolPermissionMode"]>>(
    settings.toolPermissionMode || "ask_all"
  );
  const [permTimeout, setPermTimeout] = useState(String(settings.permissionTimeoutSeconds || 300));
  const [groupProactive, setGroupProactive] = useState(settings.groupChatProactive !== false);
  const [groupRounds, setGroupRounds] = useState(String(settings.groupDiscussionRounds || 2));
  const [ideSyncMsg, setIdeSyncMsg] = useState<string | null>(null);

  // Add Custom CLI
  const [customCliName, setCustomCliName] = useState("");
  const [customCliCmd, setCustomCliCmd] = useState("");
  const [customCliMode, setCustomCliMode] = useState<"stdio-prompt" | "json-rpc" | "acp" | "shell">("acp");
  const [customCliArgs, setCustomCliArgs] = useState("");

  // Add External ASP Endpoint
  const [aspName, setAspName] = useState("");
  const [aspUrl, setAspUrl] = useState("");
  const [aspToken, setAspToken] = useState("");

  // Provider editing state
  const [editingKeys, setEditingKeys] = useState<Record<string, { apiKey: string; baseUrl: string; defaultModel: string }>>({});
  const [providerMsg, setProviderMsg] = useState<Record<string, string>>({});

  // Custom Provider form
  const [newProvName, setNewProvName] = useState("");
  const [newProvUrl, setNewProvUrl] = useState("https://api.together.xyz/v1");
  const [newProvModel, setNewProvModel] = useState("meta-llama/Llama-3.3-70B-Instruct-Turbo");
  const [newProvKey, setNewProvKey] = useState("");

  // Guardrails local edits
  const [guardrails, setGuardrails] = useState(settings.globalGuardrails);
  const [userName, setUserName] = useState(settings.userName);
  const [userEmail, setUserEmail] = useState(settings.userEmail);

  const installedClis = clis.filter((c) => c.installed);

  const selectedCliObj = installedClis.find((c) => c.id === selectedCliId) || null;

  const runCliTest = async () => {
    if (!selectedCliId || !cliTestInput.trim()) return;
    setCliRunning(true);
    try {
      const res = await api.execCli(selectedCliId, cliTestInput.trim(), {
        model: cliTestModel.trim() || undefined,
        reasoningEffort: cliTestEffort,
        timeoutSeconds: Number(defaultTimeout || 60),
      });
      setCliTestOut(
        `[${res.commandLine}] (exit ${res.exitCode} in ${res.durationMs}ms)\n${res.stdout || res.stderr || "(no output)"}`
      );
    } catch (err) {
      setCliTestOut(err instanceof Error ? err.message : String(err));
    } finally {
      setCliRunning(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Dual ACP + ASP/1.0 · Universal IDE, CLI &amp; Model Hub
            </div>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">ACP + ASP, IDEs &amp; Settings</h1>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
            <TabPill active={tab === "asp"} onClick={() => setTab("asp")} icon={<Terminal className="h-3.5 w-3.5" />} label="ACP + ASP • IDEs & CLIs" />
            <TabPill active={tab === "providers"} onClick={() => setTab("providers")} icon={<Cpu className="h-3.5 w-3.5" />} label="AI Providers" />
            <TabPill active={tab === "guardrails"} onClick={() => setTab("guardrails")} icon={<Shield className="h-3.5 w-3.5" />} label="Guardrails & General" />
          </div>
        </div>

        {/* TAB 1: ACP + ASP, IDEs & USER CLIs */}
        {tab === "asp" && (
          <div className="space-y-6">
            {/* Dual ACP + ASP Host Configuration & Limits */}
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700">
                    <Network className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">Dual ACP + ASP/1.0 Protocol Bridge, Timeout &amp; Rate Limit</div>
                    <div dir="ltr" className="font-mono text-[11px] text-[var(--text-secondary)]">
                      ACP RPC: http://127.0.0.1:{aspPort}/api/acp/rpc · ASP RPC: http://127.0.0.1:{aspPort}/api/asp/rpc · WS: ws://127.0.0.1:{aspPort}/ws
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={protocolPref}
                    onChange={(e) => setProtocolPref(e.target.value as "dual" | "acp" | "asp")}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium outline-none"
                  >
                    <option value="dual">Mode: Dual (ACP + ASP)</option>
                    <option value="acp">Mode: ACP (Agent Client Protocol)</option>
                    <option value="asp">Mode: ASP/1.0 Only</option>
                  </select>
                  <button
                    onClick={() => void api.discoverClis().then(onRefresh)}
                    className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Rescan IDEs &amp; CLIs
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">ASP Port</label>
                  <input
                    type="number"
                    value={aspPort}
                    onChange={(e) => setAspPort(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">ASP Token</label>
                  <input
                    type="password"
                    value={aspLocalToken}
                    onChange={(e) => setAspLocalToken(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">Timeout (sec)</label>
                  <input
                    type="number"
                    min={5}
                    value={defaultTimeout}
                    onChange={(e) => setDefaultTimeout(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">Rate Limit (req/min)</label>
                  <input
                    type="number"
                    min={1}
                    value={defaultRateLimit}
                    onChange={(e) => setDefaultRateLimit(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[var(--text-secondary)]">Default Effort</label>
                  <select
                    value={defaultEffort}
                    onChange={(e) => setDefaultEffort(e.target.value as ReasoningEffort)}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
                  >
                    <option value="minimal">minimal</option>
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                    <option value="xhigh">xhigh</option>
                  </select>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={proactiveGlobal}
                      onChange={(e) => setProactiveGlobal(e.target.checked)}
                    />
                    <span>Allow Bots to initiate conversations proactively</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">Tool permissions:</span>
                    <select
                      value={toolPermMode}
                      onChange={(e) => setToolPermMode(e.target.value as NonNullable<AppSettings["toolPermissionMode"]>)}
                      className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 outline-none"
                      title="Downloads and purchases always ask, whatever you pick."
                    >
                      <option value="ask_all">Ask before every tool that changes something</option>
                      <option value="ask_risky">Ask only for external side effects</option>
                      <option value="auto">Don't ask (downloads/purchases still ask)</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={groupProactive} onChange={(e) => setGroupProactive(e.target.checked)} />
                    <span>Group chats: agents discuss and join in on their own</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">Discussion rounds:</span>
                    <select
                      value={groupRounds}
                      onChange={(e) => setGroupRounds(e.target.value)}
                      className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 outline-none"
                    >
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">Permission timeout (s):</span>
                    <input
                      type="number"
                      min={15}
                      value={permTimeout}
                      onChange={(e) => setPermTimeout(e.target.value)}
                      className="w-20 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 outline-none"
                    />
                  </label>
                </div>
                <button
                  onClick={() =>
                    void onUpdateSettings({
                      aspPort: Number(aspPort || 43110),
                      protocolPreference: protocolPref,
                      aspToken: aspLocalToken,
                      defaultTimeoutSeconds: Number(defaultTimeout || 60),
                      defaultRateLimitPerMinute: Number(defaultRateLimit || 20),
                      defaultReasoningEffort: defaultEffort,
                      proactiveGlobalEnabled: proactiveGlobal,
                      hostComputerUsePolicy: hostPolicy,
                      groupChatProactive: groupProactive,
                      groupDiscussionRounds: Number(groupRounds || 2),
                      toolPermissionMode: toolPermMode,
                      permissionTimeoutSeconds: Math.max(15, Number(permTimeout || 300)),
                    })
                  }
                  className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 font-medium text-[var(--bg-surface)]"
                >
                  Save Dual Bridge Config
                </button>
              </div>
            </div>

            {/* Discovered User IDEs (1-Click ACP + ASP Integration) */}
            {ides.length > 0 && (
              <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">
                      Local IDEs &amp; Editors ({ides.filter((i) => i.installed).length} detected)
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Bridge your local IDEs with Dabot Bots, OpenCode ACP, local CLIs, and all AI models over ACP &amp; ASP.
                    </p>
                  </div>
                  {ideSyncMsg && (
                    <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      {ideSyncMsg}
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {ides.map((ide) => (
                    <div
                      key={ide.id}
                      className={`flex flex-col justify-between rounded-2xl border p-3.5 ${
                        ide.installed
                          ? "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                          : "border-dashed border-[var(--border-hairline)] opacity-60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold">{ide.name}</span>
                            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px]">
                              {ide.protocolSupport.toUpperCase()}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{ide.description}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            ide.installed ? "bg-emerald-500/15 text-emerald-600" : "bg-neutral-500/15 text-neutral-500"
                          }`}
                        >
                          {ide.installed ? "Installed" : "Not found"}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2">
                        <span dir="ltr" className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                          {ide.configTargetPath}
                        </span>
                        <div className="flex shrink-0 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(ide.sampleConfig);
                              setIdeSyncMsg(`Copied ${ide.name} config!`);
                            }}
                            className="rounded-full border border-[var(--border-hairline)] px-2.5 py-1 text-[10.5px] font-medium hover:bg-[var(--bg-subtle)]"
                          >
                            Copy JSON
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await api.syncIdeConfig(ide.id);
                              setIdeSyncMsg(`Connected ${res.ide} (${res.path})`);
                            }}
                            className="rounded-full bg-[var(--text-primary)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--bg-surface)]"
                          >
                            Sync to IDE
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Discovered User CLIs */}
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold">
                    Discovered User CLIs ({installedClis.length} installed / {clis.length} scanned)
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Bind any Bot to these CLIs via "ASP User CLI Bridge" or invoke them via ASP JSON-RPC.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {clis.map((cli) => (
                  <div
                    key={cli.id}
                    className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
                      cli.installed
                        ? "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                        : "border-dashed border-[var(--border-hairline)] opacity-55"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <BrandIcon brand={mapProviderTypeToBrand(cli.command)} size={18} />
                        {cli.installed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                        )}
                        <span className="font-semibold">{cli.name}</span>
                        <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px]">
                          {cli.aspMode}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                        {cli.resolvedPath || `${cli.command} (not found on PATH)`}
                      </div>
                      {!cli.installed && cli.installHint && (
                        <div className="mt-1 text-[10.5px] text-[var(--text-secondary)]">{cli.installHint}</div>
                      )}
                      {cli.installed && cli.foundVia === "npx" && (
                        <div className="mt-0.5 text-[10.5px] text-amber-700 dark:text-amber-400">
                          Runs on demand via npx (first use downloads the adapter).
                        </div>
                      )}
                      {cli.version && cli.foundVia !== "npx" && (
                        <div className="mt-0.5 text-[10.5px] text-emerald-700 dark:text-emerald-400">
                          {cli.version} {cli.supportedModels.length > 0 ? `• ${cli.supportedModels.length} models` : ""}
                        </div>
                      )}
                      {cli.supportedModels.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {cli.supportedModels.slice(0, 6).map((m) => (
                            <span
                              key={m}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[9.5px]"
                            >
                              <BrandIcon brand={detectModelBrand(m, cli.command)} size={11} />
                              <span>{m}</span>
                            </span>
                          ))}
                          {cli.supportedModels.length > 6 && (
                            <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[9.5px] text-[var(--text-secondary)]">
                              +{cli.supportedModels.length - 6}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {cli.id.startsWith("cli-") && cli.version === "custom" && (
                      <button
                        onClick={() => void api.deleteCustomCli(cli.id).then(onRefresh)}
                        className="text-[var(--text-secondary)] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* ASP CLI Direct Model & Thinking Effort Runner */}
              <div className="mt-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                <div className="mb-2 text-xs font-semibold">
                  Direct CLI Execution (Model &amp; Thinking Difficulty Control)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedCliId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedCliId(id);
                      const c = installedClis.find((x) => x.id === id);
                      setCliTestModel(c?.supportedModels[0] || "");
                    }}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs outline-none"
                  >
                    {installedClis.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.command})
                      </option>
                    ))}
                  </select>

                  <input
                    value={cliTestModel}
                    onChange={(e) => setCliTestModel(e.target.value)}
                    list="asp-cli-models"
                    placeholder="Model (e.g. sonnet, gpt-4.1, llama3.2)"
                    className="w-44 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs outline-none"
                  />
                  <datalist id="asp-cli-models">
                    {(selectedCliObj?.supportedModels || []).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>

                  <select
                    value={cliTestEffort}
                    onChange={(e) => setCliTestEffort(e.target.value as ReasoningEffort)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs outline-none"
                    title="Thinking / Reasoning Effort"
                  >
                    <option value="minimal">Effort: minimal</option>
                    <option value="low">Effort: low</option>
                    <option value="medium">Effort: medium</option>
                    <option value="high">Effort: high</option>
                    <option value="xhigh">Effort: xhigh</option>
                  </select>

                  <input
                    value={cliTestInput}
                    onChange={(e) => setCliTestInput(e.target.value)}
                    placeholder="Prompt or command to send via ASP..."
                    className="min-w-[200px] flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs outline-none"
                  />
                  <button
                    disabled={cliRunning || !selectedCliId}
                    onClick={() => void runCliTest()}
                    className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)] disabled:opacity-40"
                  >
                    <Play className="h-3 w-3" />
                    {cliRunning ? "Running..." : "Execute"}
                  </button>
                </div>
                {cliTestOut && (
                  <pre className="mt-2.5 max-h-40 overflow-y-auto rounded-xl bg-black/90 p-3 font-mono text-[11px] text-neutral-100">
                    {cliTestOut}
                  </pre>
                )}
              </div>

              {/* Add Custom CLI */}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-4">
                <input
                  value={customCliName}
                  onChange={(e) => setCustomCliName(e.target.value)}
                  placeholder="Custom CLI Name"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
                />
                <input
                  value={customCliCmd}
                  onChange={(e) => setCustomCliCmd(e.target.value)}
                  placeholder="Binary / path (e.g. my-agent)"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs outline-none"
                />
                <select
                  value={customCliMode}
                  onChange={(e) => setCustomCliMode(e.target.value as "stdio-prompt" | "json-rpc" | "acp" | "shell")}
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
                >
                  <option value="acp">acp (Agent Client Protocol)</option>
                  <option value="stdio-prompt">stdio-prompt</option>
                  <option value="json-rpc">json-rpc (ASP)</option>
                  <option value="shell">shell</option>
                </select>
                <input
                  value={customCliArgs}
                  onChange={(e) => setCustomCliArgs(e.target.value)}
                  placeholder="Args (comma separated)"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs outline-none"
                />
                <button
                  onClick={async () => {
                    if (!customCliName.trim() || !customCliCmd.trim()) return;
                    await api.addCustomCli({
                      name: customCliName.trim(),
                      command: customCliCmd.trim(),
                      kind: "custom",
                      aspMode: customCliMode,
                      defaultArgs: customCliArgs
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                      description: "User-registered CLI",
                    });
                    setCustomCliName("");
                    setCustomCliCmd("");
                    setCustomCliArgs("");
                    await onRefresh();
                  }}
                  className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add CLI
                </button>
              </div>
            </div>

            {/* External ASP Endpoints */}
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <h2 className="text-base font-semibold">External ASP / ACP Endpoints</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Connect remote ASP agent servers so any Dabot teammate can delegate directly over ASP JSON-RPC.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  value={aspName}
                  onChange={(e) => setAspName(e.target.value)}
                  placeholder="Endpoint Name"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
                />
                <input
                  value={aspUrl}
                  onChange={(e) => setAspUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8090/asp/rpc"
                  className="min-w-[240px] flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs outline-none"
                />
                <input
                  type="password"
                  value={aspToken}
                  onChange={(e) => setAspToken(e.target.value)}
                  placeholder="Bearer Token (optional)"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
                />
                <button
                  onClick={async () => {
                    if (!aspName.trim() || !aspUrl.trim()) return;
                    await api.upsertAspEndpoint({
                      name: aspName.trim(),
                      url: aspUrl.trim(),
                      protocol: "asp-http",
                      authToken: aspToken.trim(),
                    });
                    setAspName("");
                    setAspUrl("");
                    setAspToken("");
                    await onRefresh();
                  }}
                  className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
                >
                  Connect Endpoint
                </button>
              </div>

              {aspEndpoints.length > 0 && (
                <div className="mt-3 space-y-2">
                  {aspEndpoints.map((ep) => (
                    <div
                      key={ep.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold">{ep.name}</span>
                        <span className="ml-2 font-mono text-[11px] text-[var(--text-secondary)]">{ep.url}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                            ep.status === "connected"
                              ? "bg-emerald-500/15 text-emerald-700"
                              : "bg-red-500/15 text-red-600"
                          }`}
                        >
                          {ep.status}
                        </span>
                        <button
                          onClick={() => void api.deleteAspEndpoint(ep.id).then(onRefresh)}
                          className="text-[var(--text-secondary)] hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ALL AI PROVIDERS */}
        {tab === "providers" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {providers.map((prov) => {
                const draft = editingKeys[prov.id] || {
                  apiKey: "",
                  baseUrl: prov.baseUrl,
                  defaultModel: prov.defaultModel,
                };
                return (
                  <div
                    key={prov.id}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <BrandIcon brand={mapProviderTypeToBrand(prov.type)} size={28} />
                        <div>
                          <div className="text-sm font-semibold">{prov.name}</div>
                          <div className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                            {prov.models.length} models {prov.hasApiKey ? `· key: ${prov.apiKeyMasked}` : ""}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                          prov.hasApiKey || prov.type === "local-demo" || prov.type === "asp-cli" || prov.type === "ollama"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {prov.hasApiKey ? "Key saved" : "Ready / Unkeyed"}
                      </span>
                    </div>

                    {/* Top Dec 2026 Models with Brand Icons */}
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {prov.models.slice(0, 6).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            setEditingKeys((prev) => ({
                              ...prev,
                              [prov.id]: { ...draft, defaultModel: m },
                            }))
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] transition ${
                            draft.defaultModel === m
                              ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-surface)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          <BrandIcon brand={detectModelBrand(m, prov.type)} size={11} />
                          <span>{m}</span>
                        </button>
                      ))}
                      {prov.models.length > 6 && (
                        <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          +{prov.models.length - 6} more
                        </span>
                      )}
                    </div>

                    <div className="mt-3 space-y-2">
                      {prov.type !== "local-demo" && prov.type !== "asp-cli" && (
                        <>
                          <input
                            value={draft.baseUrl}
                            onChange={(e) =>
                              setEditingKeys((prev) => ({
                                ...prev,
                                [prov.id]: { ...draft, baseUrl: e.target.value },
                              }))
                            }
                            placeholder="Base URL"
                            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[11px] outline-none"
                          />
                          {prov.type !== "ollama" && (
                            <input
                              type="password"
                              value={draft.apiKey}
                              onChange={(e) =>
                                setEditingKeys((prev) => ({
                                  ...prev,
                                  [prov.id]: { ...draft, apiKey: e.target.value },
                                }))
                              }
                              placeholder={prov.hasApiKey ? `Replace key (${prov.apiKeyMasked})` : "Paste API Key..."}
                              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[11px] outline-none"
                            />
                          )}
                        </>
                      )}
                      <input
                        value={draft.defaultModel}
                        onChange={(e) =>
                          setEditingKeys((prev) => ({
                            ...prev,
                            [prov.id]: { ...draft, defaultModel: e.target.value },
                          }))
                        }
                        placeholder="Default model"
                        className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[11px] outline-none"
                      />
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {providerMsg[prov.id] || ""}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          onClick={async () => {
                            await api.upsertProvider({
                              id: prov.id,
                              name: prov.name,
                              type: prov.type,
                              baseUrl: draft.baseUrl,
                              ...(draft.apiKey ? { apiKey: draft.apiKey } : {}),
                              defaultModel: draft.defaultModel,
                              models: prov.models,
                              enabled: true,
                            });
                            setProviderMsg((m) => ({ ...m, [prov.id]: "Saved!" }));
                            await onRefresh();
                          }}
                          className="rounded-full bg-[var(--text-primary)] px-3 py-1 font-medium text-[var(--bg-surface)]"
                        >
                          Save
                        </button>
                        <button
                          onClick={async () => {
                            const res = await api.syncProviderModels(prov.id);
                            setProviderMsg((m) => ({ ...m, [prov.id]: res.message }));
                            if (res.ok) await onRefresh();
                          }}
                          className="rounded-full border border-[var(--border-hairline)] px-3 py-1 font-medium hover:bg-[var(--bg-subtle)]"
                        >
                          Sync Models
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Any Custom OpenAI-Compatible Provider */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs">
              <div className="font-semibold">Add Any Custom Provider (OpenAI-Compatible / vLLM / LiteLLM / DeepSeek)</div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <input
                  value={newProvName}
                  onChange={(e) => setNewProvName(e.target.value)}
                  placeholder="Provider Name (e.g. DeepSeek)"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
                />
                <input
                  value={newProvUrl}
                  onChange={(e) => setNewProvUrl(e.target.value)}
                  placeholder="Base URL"
                  className="min-w-[200px] flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                />
                <input
                  value={newProvModel}
                  onChange={(e) => setNewProvModel(e.target.value)}
                  placeholder="Model ID"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono outline-none"
                />
                <input
                  type="password"
                  value={newProvKey}
                  onChange={(e) => setNewProvKey(e.target.value)}
                  placeholder="API Key"
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 outline-none"
                />
                <button
                  onClick={async () => {
                    if (!newProvName.trim()) return;
                    const id = `custom-${newProvName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
                    await api.upsertProvider({
                      id,
                      name: newProvName.trim(),
                      type: "custom-openai",
                      baseUrl: newProvUrl.trim(),
                      apiKey: newProvKey.trim(),
                      defaultModel: newProvModel.trim(),
                      models: [newProvModel.trim()],
                      enabled: true,
                    });
                    setNewProvName("");
                    setNewProvKey("");
                    await onRefresh();
                  }}
                  className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 font-medium text-[var(--bg-surface)]"
                >
                  Add Provider
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: GUARDRAILS & GENERAL */}
        {tab === "guardrails" && (
          <div className="space-y-4 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-xs">
            <div>
              <h2 className="text-base font-semibold">Natural-Language Agent Rules & Reviewer</h2>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                Just like Grok Bot's Settings &gt; General &gt; Agent, define permissions in plain language. A Reviewer checks proposed actions and can allow, block, or escalate to you.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block font-semibold">Reviewer Mode</label>
              <div className="flex gap-2">
                {(["strict", "balanced", "autonomous"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => void onUpdateSettings({ reviewerMode: m })}
                    className={`rounded-full px-4 py-1.5 capitalize transition ${
                      settings.reviewerMode === m
                        ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                        : "border border-[var(--border-hairline)]"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-semibold">Global Security Policy</label>
              <textarea
                rows={4}
                value={guardrails}
                onChange={(e) => setGuardrails(e.target.value)}
                className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Your Name</label>
                <input
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Your Email</label>
                <input
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() =>
                  void onUpdateSettings({
                    globalGuardrails: guardrails,
                    userName,
                    userEmail,
                  })
                }
                className="rounded-full bg-[var(--text-primary)] px-5 py-2 font-medium text-[var(--bg-surface)]"
              >
                Save Guardrails & Profile
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const TabPill: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ active, icon, label, onClick }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
      active
        ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);
