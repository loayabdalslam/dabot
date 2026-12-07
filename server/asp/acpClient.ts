import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import type { DabotDatabase } from "../db/database.js";
import type { StreamSink } from "../engine/runStream.js";
import type { ReasoningEffort } from "../types.js";

export interface AcpJsonRpcMessage {
  jsonrpc?: "2.0";
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown> | null;
  error?: { code?: number; message?: string; data?: unknown };
}

export interface AcpModelChoice {
  value: string;
  name: string;
  group?: string;
}

/** Flattens ACP select options, which may be nested in groups: [{group, options:[{value,name}]}]. */
function flattenSelectOptions(options: unknown, group?: string): AcpModelChoice[] {
  if (!Array.isArray(options)) return [];
  const out: AcpModelChoice[] = [];
  for (const raw of options) {
    const o = raw as { value?: unknown; name?: string; group?: string; options?: unknown };
    if (Array.isArray(o.options)) {
      out.push(...flattenSelectOptions(o.options, o.group || o.name || group));
    } else if (o.value !== undefined && o.value !== null) {
      const value = typeof o.value === "string" ? o.value : JSON.stringify(o.value);
      out.push({ value, name: o.name || value, group });
    }
  }
  return out;
}

/** Readable form of an agent's model value (some agents use JSON like ["route","model"]). */
export function modelLabel(value: string | null | undefined, choices: AcpModelChoice[] = []): string {
  if (!value) return "agent default";
  const hit = choices.find((c) => c.value === value);
  if (hit) return hit.group && !hit.name.includes(hit.group) ? `${hit.name} (${hit.group})` : hit.name;
  return value;
}

/** Match what the user picked (value, display name, "group/name" or raw model id) to one of the agent's choices. */
export function matchModelChoice(wanted: string, choices: AcpModelChoice[]): AcpModelChoice | null {
  const w = wanted.trim().toLowerCase();
  const norm = (v: string) => v.toLowerCase();
  const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const ws = slug(wanted);
  return (
    choices.find((c) => norm(c.value) === w) ||
    choices.find((c) => norm(c.name) === w) ||
    choices.find((c) => c.group && norm(`${c.group}/${c.name}`) === w) ||
    choices.find((c) => slug(c.name) === ws || slug(c.value) === ws) ||
    choices.find((c) => {
      try {
        const parsed = JSON.parse(c.value);
        return Array.isArray(parsed) && parsed.some((part) => String(part).toLowerCase() === w);
      } catch {
        return false;
      }
    }) ||
    choices.find((c) => norm(c.name).includes(w) || norm(c.value).includes(w)) ||
    null
  );
}

export interface AcpPermissionOption {
  optionId: string;
  name?: string;
  kind?: "allow_once" | "allow_always" | "reject_once" | "reject_always" | string;
}

export interface AcpPermissionRequest {
  title: string;
  toolKind: string;
  rawInput: unknown;
  options: AcpPermissionOption[];
}

/** Ask the human; resolve true to allow once, false to reject. */
export type AcpPermissionHandler = (req: AcpPermissionRequest) => Promise<boolean>;

interface PendingRpc {
  resolve: (msg: AcpJsonRpcMessage) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface AcpTurn {
  sessionId: string;
  onUpdate: (update: Record<string, unknown>) => void;
  onFatal: (message: string) => void;
  requestPermission?: AcpPermissionHandler;
}

interface ActiveAcpProcess {
  key: string;
  command: string;
  cwd: string;
  child: ChildProcess;
  sessionId: string | null;
  currentModel: string | null;
  availableModels: Set<string> | null;
  /** Every selectable model with its display name/group (agents may group options and use opaque values). */
  modelChoices: AcpModelChoice[];
  /** The agent's reasoning-effort selector, when it has one. */
  effortOption: { id: string; values: string[] } | null;
  currentEffort: string | null;
  nextId: number;
  pending: Map<number, PendingRpc>;
  turn: AcpTurn | null;
  queue: Promise<unknown>;
  stderrTail: string[];
  ready: boolean;
  dead: boolean;
}

const READ_ONLY_TOOL_KINDS = new Set(["read", "search", "think", "fetch"]);

/** Upstream provider / account errors that will never produce a reply — fail fast instead of hanging. */
const FATAL_PATTERNS =
  /Insufficient balance|Free usage limit|usage limit reached|quota|rate.?limit|Unauthorized|invalid[_ ]api[_ ]key|API key|Not logged in|authentication|AI_APICallError|ProviderModelNotFound|model not found|ECONNREFUSED|ENOTFOUND|402 Payment|401|403/i;

function isOpencode(command: string) {
  return /(^|[\\/])opencode(\.exe|\.cmd|\.ps1)?$/i.test(command);
}

/** Strip JSONC comments & trailing commas safely (preserving string literals). */
function parseJsonc(raw: string): Record<string, unknown> | null {
  try {
    let out = "";
    let inStr = false;
    let esc = false;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      const next = raw[i + 1];
      if (inStr) {
        out += ch;
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        out += ch;
      } else if (ch === "/" && next === "/") {
        while (i < raw.length && raw[i] !== "\n") i++;
        out += "\n";
      } else if (ch === "/" && next === "*") {
        i += 2;
        while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) i++;
        i++;
      } else {
        out += ch;
      }
    }
    const cleaned = out.replace(/,\s*([}\]])/g, "$1");
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * OpenCode loads global MCP servers from `opencode.json(c)` even under `--pure` and runs
 * auto-compaction loops on small-context models. Disable external MCPs and auto-compaction
 * in the spawned ACP env so sessions boot in ~1s and return on `end_turn`.
 */
function buildOpencodeAcpEnv(cwd: string): Record<string, string> {
  const home = os.homedir();
  const candidates = [
    path.join(home, ".config", "opencode", "config.json"),
    path.join(home, ".config", "opencode", "opencode.json"),
    path.join(home, ".config", "opencode", "opencode.jsonc"),
    path.join(home, ".opencode", "opencode.json"),
    path.join(home, ".opencode", "opencode.jsonc"),
    path.join(cwd, "opencode.json"),
    path.join(cwd, "opencode.jsonc"),
  ];
  const mcpOverrides: Record<string, { enabled: false }> = {};
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const parsed = parseJsonc(fs.readFileSync(file, "utf8"));
      const mcp = parsed?.mcp;
      if (mcp && typeof mcp === "object") {
        for (const key of Object.keys(mcp)) {
          mcpOverrides[key] = { enabled: false };
        }
      }
    } catch {
      // Ignore unreadable config file
    }
  }
  let existing: Record<string, unknown> = {};
  if (process.env.OPENCODE_CONFIG_CONTENT) {
    existing = parseJsonc(process.env.OPENCODE_CONFIG_CONTENT) || {};
  }
  const merged = {
    ...existing,
    mcp: {
      ...mcpOverrides,
      ...((existing.mcp as Record<string, unknown>) || {}),
    },
    compaction: {
      auto: false,
      ...((existing.compaction as Record<string, unknown>) || {}),
    },
  };
  return { OPENCODE_CONFIG_CONTENT: JSON.stringify(merged) };
}

/**
 * On Windows, npm installs CLIs as `.cmd` shims. Spawning through `cmd.exe /c` leaves the real
 * agent orphaned when we kill the wrapper, so resolve the shim to its real target instead.
 */
export function resolveSpawnTarget(
  command: string,
  args: string[]
): { bin: string; args: string[]; viaShell: boolean; env?: Record<string, string> } {
  if (process.platform !== "win32") return { bin: command, args, viaShell: false };
  let shim = command;
  if (!/\.(cmd|bat)$/i.test(shim)) {
    if (/\.(exe|com)$/i.test(shim)) return { bin: shim, args, viaShell: false };
    if (fs.existsSync(`${shim}.cmd`)) shim = `${shim}.cmd`;
    else return { bin: command, args, viaShell: false };
  }
  try {
    const text = fs.readFileSync(shim, "utf8");
    // Electron apps that ship a CLI shim run their own exe as Node (`ELECTRON_RUN_AS_NODE=1 App.exe cli.js %*`).
    // Replay that line directly: going through cmd.exe breaks on paths with spaces, and taking only the
    // exe would launch the desktop app instead of the CLI.
    if (/ELECTRON_RUN_AS_NODE/i.test(text)) {
      const line = text.split(/\r?\n/).find((l) => /%\*\s*$/.test(l) && /\.exe"/i.test(l));
      if (line) {
        const dir = path.dirname(shim) + path.sep;
        const tokens = [...line.replace(/%\*\s*$/, "").matchAll(/"([^"]*)"|(\S+)/g)].map((t) =>
          (t[1] ?? t[2]).replace(/%~?dp0%?\\?/gi, dir)
        );
        // Only file paths are normalised; flags stay as written.
        const [exe, ...rest] = tokens.map((t) => (/[\\/]/.test(t) ? path.normalize(t) : t));
        if (exe && fs.existsSync(exe)) {
          return { bin: exe, args: [...rest, ...args], viaShell: false, env: { ELECTRON_RUN_AS_NODE: "1" } };
        }
      }
    }
    const m = text.match(/"%~?dp0%?\\([^"]+?\.(exe|js|cjs|mjs))"/i);
    if (m) {
      const target = path.join(path.dirname(shim), m[1]);
      if (fs.existsSync(target)) {
        if (/\.exe$/i.test(target)) return { bin: target, args, viaShell: false };
        return { bin: process.execPath.toLowerCase().endsWith("electron.exe") ? "node" : process.execPath, args: [target, ...args], viaShell: false };
      }
    }
  } catch {
    // fall through to the cmd wrapper
  }
  return { bin: "cmd.exe", args: ["/d", "/s", "/c", path.basename(shim), ...args], viaShell: true };
}

function killTree(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === "win32") {
    execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
  } else {
    try {
      child.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
}

/** Pull the human-readable error out of an opencode log line (`error.error="…"`). */
function extractAgentError(line: string): string | null {
  if (/small=true|agent=title/.test(line)) return null; // title/summary side-model failures don't block the reply
  const quoted = line.match(/error(?:\.error|\.message)?="([^"]+)"/);
  if (quoted) return quoted[1].replace(/^AI_APICallError:\s*/, "");
  if (/level=ERROR/.test(line) && /stream error|prompt|session/i.test(line)) {
    return line.replace(/^.*?message=/, "").slice(0, 300);
  }
  if (!/level=/.test(line) && FATAL_PATTERNS.test(line)) return line.slice(0, 300);
  return null;
}

function textOf(content: unknown): string {
  if (!content) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(textOf).join("");
  const c = content as { type?: string; text?: string; content?: unknown };
  if (typeof c.text === "string") return c.text;
  if (c.content) return textOf(c.content);
  return "";
}

/**
 * Real Agent Client Protocol (ACP) JSON-RPC 2.0 Manager:
 * - Client side: manages persistent ACP agent subprocesses (`opencode acp`, custom ACP binaries)
 *   speaking `initialize` -> `session/new` -> `session/set_config_option` -> `session/prompt` + `session/update`.
 * - Server side: exposes Dabot Bots & Models to IDEs (Zed, JetBrains, VS Code, Cursor, Antigravity) over ACP JSON-RPC.
 */
export class AcpBridgeManager {
  private pool = new Map<string, ActiveAcpProcess>();
  private acpServerSessions = new Map<string, { sessionId: string; botId: string; cwd: string; model?: string }>();

  async listModels(command: string, args: string[], cwd: string): Promise<AcpModelChoice[]> {
    const timeoutMs = 15_000;
    fs.mkdirSync(cwd, { recursive: true });
    const normArgs = this.normalizeArgs(command, args);
    const poolKey = `${command}::${normArgs.join(" ")}::${path.resolve(cwd)}`;
    const proc = await this.getOrSpawnProcess(poolKey, command, normArgs, cwd, timeoutMs);
    await this.ensureSession(proc, cwd, timeoutMs);
    return proc.modelChoices;
  }

  async promptAcpAgent(params: {
    command: string;
    args: string[];
    cwd: string;
    prompt: string;
    model?: string;
    reasoningEffort?: ReasoningEffort;
    timeoutMs?: number;
    onEvent?: StreamSink;
    requestPermission?: AcpPermissionHandler;
  }): Promise<{ text: string; thinking: string; sessionId: string; modelUsed: string; stopReason: string; rawUpdates: unknown[] }> {
    const timeoutMs = Math.max(5000, params.timeoutMs ?? 120_000);
    fs.mkdirSync(params.cwd, { recursive: true });
    const args = this.normalizeArgs(params.command, params.args);
    const poolKey = `${params.command}::${args.join(" ")}::${path.resolve(params.cwd)}`;
    const emit: StreamSink = params.onEvent || (() => {});

    emit({ type: "step", id: "acp-connect", kind: "model", title: `Connecting to ACP agent (${path.basename(params.command)})`, status: "running" });
    const proc = await this.getOrSpawnProcess(poolKey, params.command, args, params.cwd, timeoutMs);

    // Serialize turns on one agent process: ACP sessions handle one prompt at a time.
    const run = async () => {
      if (proc.dead) throw new Error("ACP agent process exited");
      await this.ensureSession(proc, params.cwd, timeoutMs);
      const modelUsed = await this.applyModel(proc, params.model, emit);
      await this.applyEffort(proc, params.reasoningEffort);
      emit({ type: "step", id: "acp-connect", kind: "model", title: `ACP agent ready · ${modelUsed}`, status: "done", meta: { sessionId: proc.sessionId } });
      return this.runTurn(proc, params.prompt, timeoutMs, emit, params.requestPermission, modelUsed);
    };
    const result = proc.queue.then(run, run);
    proc.queue = result.catch(() => undefined);
    return result;
  }

  private normalizeArgs(command: string, args: string[]): string[] {
    const out = args.length > 0 ? [...args] : ["acp"];
    if (isOpencode(command)) {
      if (!out.includes("acp")) out.unshift("acp");
      // opencode only reports provider failures (no credits, bad key, rate limit) in its logs.
      // Without this flag the ACP turn just hangs while it retries.
      if (!out.includes("--print-logs")) out.push("--print-logs", "--log-level", "ERROR");
    }
    return out;
  }

  private async ensureSession(proc: ActiveAcpProcess, cwd: string, timeoutMs: number) {
    if (proc.sessionId) return;
    const sessResp = await this.sendRequest(proc, "session/new", { cwd: path.resolve(cwd), mcpServers: [] }, Math.min(timeoutMs, 30_000));
    if (sessResp.error) {
      throw new Error(`ACP session/new error: ${sessResp.error.message || JSON.stringify(sessResp.error)}`);
    }
    proc.sessionId = String(sessResp.result?.sessionId || "");
    if (!proc.sessionId) throw new Error("ACP agent returned no sessionId from session/new");
    const configOptions =
      (sessResp.result?.configOptions as Array<{ id?: string; category?: string; currentValue?: unknown; options?: unknown }>) || [];
    const modelOpt = configOptions.find((o) => o.id === "model" || o.category === "model");
    if (modelOpt) {
      proc.modelChoices = flattenSelectOptions(modelOpt.options);
      const cur = modelOpt.currentValue;
      proc.currentModel = cur === undefined || cur === null ? null : typeof cur === "string" ? cur : JSON.stringify(cur);
      proc.availableModels = new Set(proc.modelChoices.map((c) => c.value));
    }
    const effortOpt = configOptions.find(
      (o) => o.category === "thought_level" || o.id === "reasoning_effort" || o.id === "thought_level"
    );
    if (effortOpt) {
      proc.effortOption = {
        id: String(effortOpt.id),
        values: flattenSelectOptions(effortOpt.options).map((c) => c.value),
      };
      proc.currentEffort = typeof effortOpt.currentValue === "string" ? effortOpt.currentValue : null;
    }
    const models = sessResp.result?.models as { currentModelId?: string; availableModels?: Array<{ modelId?: string }> } | undefined;
    if (!modelOpt && models) {
      proc.currentModel = models.currentModelId || null;
      proc.modelChoices = (models.availableModels || [])
        .filter((m) => m.modelId)
        .map((m) => ({ value: String(m.modelId), name: String((m as { name?: string }).name || m.modelId) }));
      proc.availableModels = new Set(proc.modelChoices.map((c) => c.value));
    }
  }

  /** Map Dabot's effort scale onto whatever levels the agent offers (off/low/medium/high/max/...). */
  private async applyEffort(proc: ActiveAcpProcess, effort: ReasoningEffort | undefined) {
    if (!effort || !proc.effortOption || proc.effortOption.values.length === 0) return;
    const order = ["off", "none", "minimal", "low", "medium", "high", "xhigh", "max"];
    const offered = proc.effortOption.values;
    const wantedRank = order.indexOf(effort);
    const target =
      offered.find((v) => v === effort) ||
      // Nearest offered level on the scale; ties go to the higher one.
      [...offered]
        .filter((v) => order.includes(v))
        .sort((a, b) => Math.abs(order.indexOf(a) - wantedRank) - Math.abs(order.indexOf(b) - wantedRank) || order.indexOf(b) - order.indexOf(a))[0];
    if (!target || target === proc.currentEffort) return;
    const resp = await this.sendRequest(
      proc,
      "session/set_config_option",
      { sessionId: proc.sessionId, configId: proc.effortOption.id, value: target },
      10_000
    ).catch((e: Error) => ({ error: { message: e.message } }) as AcpJsonRpcMessage);
    if (!resp.error) proc.currentEffort = target;
  }

  private async applyModel(proc: ActiveAcpProcess, model: string | undefined, emit: StreamSink): Promise<string> {
    const requested = model && !["auto", "auto-cli", "dabot-auto"].includes(model) ? model : null;
    const current = modelLabel(proc.currentModel, proc.modelChoices);
    if (!requested) return current;
    const choice = proc.modelChoices.length > 0 ? matchModelChoice(requested, proc.modelChoices) : null;
    const wanted = choice ? choice.value : requested;
    if (wanted === proc.currentModel) return current;
    if (proc.modelChoices.length > 0 && !choice) {
      emit({
        type: "step",
        kind: "log",
        title: `Model "${requested}" is not offered by this ACP agent — using ${current}`,
        status: "skipped",
      });
      return current;
    }
    const resp = await this.sendRequest(proc, "session/set_config_option", { sessionId: proc.sessionId, configId: "model", value: wanted }, 10_000).catch(
      (e: Error) => ({ error: { message: e.message } }) as AcpJsonRpcMessage
    );
    if (resp.error) {
      const alt = await this.sendRequest(proc, "session/set_model", { sessionId: proc.sessionId, modelId: wanted }, 10_000).catch(
        (e: Error) => ({ error: { message: e.message } }) as AcpJsonRpcMessage
      );
      if (alt.error) {
        emit({ type: "step", kind: "log", title: `Could not switch ACP model to ${requested}: ${alt.error.message || resp.error.message}`, status: "failed" });
        return current;
      }
    }
    proc.currentModel = wanted;
    return modelLabel(wanted, proc.modelChoices);
  }

  private runTurn(
    proc: ActiveAcpProcess,
    prompt: string,
    timeoutMs: number,
    emit: StreamSink,
    requestPermission: AcpPermissionHandler | undefined,
    modelUsed: string
  ): Promise<{ text: string; thinking: string; sessionId: string; modelUsed: string; stopReason: string; rawUpdates: unknown[] }> {
    const sessionId = proc.sessionId!;
    const chunks: string[] = [];
    const thoughts: string[] = [];
    const rawUpdates: unknown[] = [];
    const absoluteCapMs = Math.max(timeoutMs * 5, 10 * 60_000);

    return new Promise((resolve, reject) => {
      let settled = false;
      let idleTimer: NodeJS.Timeout;
      const capTimer = setTimeout(() => fail(`ACP agent exceeded ${Math.round(absoluteCapMs / 60000)} min for one turn.`), absoluteCapMs);

      const cleanup = () => {
        clearTimeout(idleTimer);
        clearTimeout(capTimer);
        if (proc.turn === turn) proc.turn = null;
      };
      const succeed = (stopReason: string) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ text: chunks.join("").trim(), thinking: thoughts.join(""), sessionId, modelUsed, stopReason, rawUpdates });
      };
      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        cleanup();
        // Stop the agent's retry loop; if it does not wind down, recycle the process.
        this.cancelOrRecycle(proc, sessionId);
        const partial = chunks.join("").trim();
        if (partial && !/limit|balance|unauthori|api key|quota/i.test(message)) {
          emit({ type: "step", kind: "error", title: message, status: "failed" });
          resolve({ text: partial, thinking: thoughts.join(""), sessionId, modelUsed, stopReason: "error", rawUpdates });
          return;
        }
        reject(new Error(message));
      };
      const touch = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => fail(`ACP agent was silent for ${Math.round(timeoutMs / 1000)}s (no reply or progress).`), timeoutMs);
      };
      touch();

      const turn: AcpTurn = {
        sessionId,
        requestPermission: requestPermission
          ? async (req) => {
              clearTimeout(idleTimer); // waiting on the human is not agent silence
              try {
                return await requestPermission(req);
              } finally {
                touch();
              }
            }
          : undefined,
        onFatal: (msg) => fail(`ACP agent error: ${msg}`),
        onUpdate: (u) => {
          touch();
          rawUpdates.push(u);
          const kind = String(u.sessionUpdate || u.type || "");
          switch (kind) {
            case "agent_message_chunk":
            case "agent_message": {
              const rawContent = u.content as Record<string, unknown> | Array<Record<string, unknown>> | undefined;
              const blocks = Array.isArray(rawContent) ? rawContent : rawContent && typeof rawContent === "object" ? [rawContent] : [];
              const thoughtBlock = blocks.find((b) => b.type === "thinking" || b.type === "thought");
              if (thoughtBlock) {
                const tt = String(thoughtBlock.thinking || thoughtBlock.text || "");
                if (tt) {
                  thoughts.push(tt);
                  emit({ type: "thinking", delta: tt });
                  break;
                }
              }
              const t = textOf(u.content);
              if (t) {
                chunks.push(t);
                emit({ type: "text", delta: t });
              }
              break;
            }
            case "agent_thought_chunk":
            case "agent_thought": {
              const t = textOf(u.content);
              if (t) {
                thoughts.push(t);
                emit({ type: "thinking", delta: t });
              }
              break;
            }
            case "tool_call": {
              const id = String(u.toolCallId || "");
              const status = String(u.status || "pending");
              emit({
                type: "step",
                id: `acp-${id}`,
                kind: "acp_tool",
                title: String(u.title || u.kind || "Tool call"),
                detail: summarizeToolInput(u.rawInput, u.locations),
                status: status === "completed" ? "done" : status === "failed" ? "failed" : "running",
                meta: { toolKind: u.kind, toolCallId: id },
              });
              break;
            }
            case "tool_call_update": {
              const id = String(u.toolCallId || "");
              const status = String(u.status || "in_progress");
              const out = textOf(u.content).slice(0, 600);
              emit({
                type: "step",
                id: `acp-${id}`,
                kind: "acp_tool",
                title: String(u.title || "Tool call"),
                ...(out ? { detail: out } : {}),
                status: status === "completed" ? "done" : status === "failed" ? "failed" : "running",
                meta: { toolCallId: id },
              });
              break;
            }
            case "plan": {
              const entries = (u.entries as Array<{ content?: string; status?: string }>) || [];
              emit({
                type: "step",
                id: "acp-plan",
                kind: "plan",
                title: `Plan (${entries.filter((e) => e.status === "completed").length}/${entries.length} done)`,
                detail: entries.map((e) => `${e.status === "completed" ? "✓" : e.status === "in_progress" ? "▸" : "○"} ${e.content || ""}`).join("\n"),
                status: entries.length > 0 && entries.every((e) => e.status === "completed") ? "done" : "running",
              });
              break;
            }
            case "error":
            case "session_error":
              fail(`ACP session error: ${textOf(u.content) || JSON.stringify(u).slice(0, 300)}`);
              break;
            default:
              break;
          }
        },
      };
      proc.turn = turn;

      this.sendRequest(proc, "session/prompt", { sessionId, prompt: [{ type: "text", text: prompt }] }, absoluteCapMs)
        .then((resp) => {
          if (resp.error) {
            fail(resp.error.message || JSON.stringify(resp.error));
            return;
          }
          const stopReason = String(resp.result?.stopReason || "end_turn");
          if (stopReason === "refusal" && chunks.length === 0) {
            fail("The ACP agent refused this request.");
            return;
          }
          if (chunks.length === 0) {
            const legacyText = textOf(resp.result?.text);
            if (legacyText) {
              chunks.push(legacyText);
              emit({ type: "text", delta: legacyText });
            }
          }
          if (chunks.length === 0 && stopReason === "cancelled") {
            fail("ACP turn was cancelled.");
            return;
          }
          if (chunks.length === 0) {
            const tail = proc.stderrTail.slice(-3).join(" | ");
            fail(tail ? `ACP agent finished without a reply. Last agent log: ${tail}` : "ACP agent finished without a reply.");
            return;
          }
          succeed(stopReason);
        })
        .catch((err: Error) => fail(err.message));
    });
  }

  private cancelOrRecycle(proc: ActiveAcpProcess, sessionId: string) {
    if (proc.dead) return;
    try {
      proc.child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId } }) + "\n");
    } catch {
      // ignore
    }
    // If the agent is stuck retrying, a fresh process is the only clean state for the next turn.
    setTimeout(() => {
      if (!proc.dead && proc.pending.size > 0) this.recycle(proc);
    }, 4000);
  }

  private recycle(proc: ActiveAcpProcess) {
    proc.dead = true;
    proc.ready = false;
    if (this.pool.get(proc.key) === proc) this.pool.delete(proc.key);
    killTree(proc.child);
  }

  private async getOrSpawnProcess(
    poolKey: string,
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number
  ): Promise<ActiveAcpProcess> {
    const existing = this.pool.get(poolKey);
    if (existing && existing.ready && !existing.dead && existing.child.exitCode === null) {
      return existing;
    }

    const target = resolveSpawnTarget(command, args);
    const extraEnv = isOpencode(command) ? buildOpencodeAcpEnv(cwd) : {};
    const child = spawn(target.bin, target.args, {
      cwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, ...(target.env || {}), ...extraEnv, DABOT_ACP: "1" },
    });

    const proc: ActiveAcpProcess = {
      key: poolKey,
      command,
      cwd,
      child,
      sessionId: null,
      currentModel: null,
      availableModels: null,
      modelChoices: [],
      effortOption: null,
      currentEffort: null,
      nextId: 1,
      pending: new Map(),
      turn: null,
      queue: Promise.resolve(),
      stderrTail: [],
      ready: false,
      dead: false,
    };

    const rl = readline.createInterface({ input: child.stdout! });
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) return;
      let msg: AcpJsonRpcMessage;
      try {
        msg = JSON.parse(trimmed) as AcpJsonRpcMessage;
      } catch {
        return;
      }
      // Responses to our requests
      if (msg.id !== undefined && msg.id !== null && !msg.method) {
        const p = proc.pending.get(Number(msg.id));
        if (p) {
          proc.pending.delete(Number(msg.id));
          clearTimeout(p.timer);
          p.resolve(msg);
        }
        return;
      }
      // Notifications (`session/update`) — only for the session of the active turn
      if (msg.method === "session/update") {
        const sid = String(msg.params?.sessionId || "");
        const u = msg.params?.update as Record<string, unknown> | undefined;
        if (u && proc.turn && (!sid || sid === proc.turn.sessionId)) proc.turn.onUpdate(u);
        return;
      }
      // Agent -> client requests (`fs/*`, `session/request_permission`)
      if (msg.method && msg.id !== undefined && msg.id !== null) {
        void this.handleAgentCallback(proc, msg);
      }
    });

    const stderrRl = readline.createInterface({ input: child.stderr! });
    stderrRl.on("line", (line) => {
      const text = line.trim();
      if (!text) return;
      proc.stderrTail.push(text.slice(0, 400));
      if (proc.stderrTail.length > 20) proc.stderrTail.shift();
      const err = extractAgentError(text);
      // Only account/provider failures are final; transient stream errors are retried by the agent itself.
      if (err && proc.turn && FATAL_PATTERNS.test(err)) proc.turn.onFatal(err);
    });

    let spawnError: Error | null = null;
    child.on("error", (err) => {
      spawnError = err;
    });

    child.on("close", (code) => {
      proc.ready = false;
      proc.dead = true;
      if (this.pool.get(poolKey) === proc) this.pool.delete(poolKey);
      const tail = proc.stderrTail.slice(-3).join(" | ");
      const why = spawnError ? spawnError.message : `exit code ${code}`;
      for (const [, p] of proc.pending) {
        clearTimeout(p.timer);
        p.reject(new Error(`ACP agent exited (${why})${tail ? `: ${tail}` : ""}`));
      }
      proc.pending.clear();
      proc.turn?.onFatal(`agent process exited (${why})${tail ? `: ${tail}` : ""}`);
    });

    const initResp = await this.sendRequest(
      proc,
      "initialize",
      {
        protocolVersion: 1,
        clientInfo: { name: "Dabot Desktop", version: "1.1.0" },
        clientCapabilities: {
          fs: { readTextFile: true, writeTextFile: true },
          // Dabot does not implement terminal/* — advertising it makes agents wait on calls we can't serve.
          terminal: false,
        },
      },
      Math.min(Math.max(timeoutMs, 20_000), 45_000)
    ).catch((err: Error) => {
      this.recycle(proc);
      throw new Error(`ACP initialize failed: ${err.message}`);
    });

    if (initResp.error) {
      this.recycle(proc);
      throw new Error(`ACP initialize failed: ${initResp.error.message || "unknown"}`);
    }

    proc.ready = true;
    this.pool.set(poolKey, proc);
    return proc;
  }

  private async handleAgentCallback(proc: ActiveAcpProcess, req: AcpJsonRpcMessage) {
    const reply = (result: unknown) => {
      proc.child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result }) + "\n");
    };
    const replyErr = (code: number, message: string) => {
      proc.child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, error: { code, message } }) + "\n");
    };
    const insideWorkspace = (p: string) => {
      const target = path.resolve(proc.cwd, p);
      const root = path.resolve(proc.cwd);
      return target === root || target.startsWith(root + path.sep) ? target : null;
    };

    try {
      if (req.method === "session/request_permission") {
        const opts = ((req.params?.options as AcpPermissionOption[]) || []).filter((o) => o?.optionId);
        const toolCall = (req.params?.toolCall as { title?: string; kind?: string; rawInput?: unknown }) || {};
        const allowOpt = opts.find((o) => o.kind === "allow_once") || opts.find((o) => /allow/i.test(String(o.kind || "")));
        const rejectOpt = opts.find((o) => o.kind === "reject_once") || opts.find((o) => /reject|deny/i.test(String(o.kind || "")));
        const toolKind = String(toolCall.kind || "other");
        let allowed: boolean;
        if (proc.turn?.requestPermission) {
          allowed = await proc.turn.requestPermission({
            title: String(toolCall.title || "Agent tool call"),
            toolKind,
            rawInput: toolCall.rawInput,
            options: opts,
          });
        } else {
          // Nobody to ask (e.g. headless exec): only read-only tools are allowed.
          allowed = READ_ONLY_TOOL_KINDS.has(toolKind);
        }
        const chosen = allowed ? allowOpt : rejectOpt;
        reply(chosen ? { outcome: { outcome: "selected", optionId: chosen.optionId } } : { outcome: { outcome: "cancelled" } });
        return;
      }

      if (req.method === "fs/read_text_file") {
        const target = insideWorkspace(String(req.params?.path || ""));
        if (!target) return replyErr(-32000, "Access denied outside Bot workspace");
        if (!fs.existsSync(target)) return replyErr(-32002, `File not found: ${req.params?.path}`);
        let content = fs.readFileSync(target, "utf8");
        const line = Number(req.params?.line || 0);
        const limit = Number(req.params?.limit || 0);
        if (line > 0 || limit > 0) {
          const lines = content.split(/\r?\n/);
          const start = Math.max(0, line - 1);
          content = lines.slice(start, limit > 0 ? start + limit : undefined).join("\n");
        }
        reply({ content });
        return;
      }

      if (req.method === "fs/write_text_file") {
        const target = insideWorkspace(String(req.params?.path || ""));
        if (!target) return replyErr(-32000, "Write denied outside Bot workspace");
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, String(req.params?.content ?? ""), "utf8");
        reply(null);
        return;
      }

      replyErr(-32601, `Method not supported by Dabot client: ${req.method}`);
    } catch (err) {
      replyErr(-32000, err instanceof Error ? err.message : String(err));
    }
  }

  private sendRequest(
    proc: ActiveAcpProcess,
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number
  ): Promise<AcpJsonRpcMessage> {
    const id = proc.nextId++;
    return new Promise((resolve, reject) => {
      if (proc.dead && method !== "initialize") {
        reject(new Error("ACP agent process is not running"));
        return;
      }
      const timer = setTimeout(() => {
        proc.pending.delete(id);
        reject(new Error(`ACP method '${method}' timed out after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
      proc.pending.set(id, { resolve, reject, timer });
      proc.child.stdin?.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  // ---- Dabot Server-Side ACP Handler (for Zed, JetBrains, VS Code, Cursor, Antigravity) ----
  async handleIncomingAcpRpc(
    db: DabotDatabase,
    rpc: AcpJsonRpcMessage,
    onPromptBot: (
      botId: string,
      prompt: string,
      overrides?: { model?: string },
      onEvent?: StreamSink
    ) => Promise<{ content?: string }>,
    notify?: (msg: AcpJsonRpcMessage) => void
  ) {
    const id = rpc.id ?? null;
    const p = rpc.params || {};

    try {
      switch (rpc.method) {
        case "initialize":
          return {
            jsonrpc: "2.0",
            id,
            result: {
              protocolVersion: 1,
              agentInfo: { name: "Dabot Dual ACP+ASP Server", version: "1.1.0" },
              agentCapabilities: {
                loadSession: false,
                promptCapabilities: { embeddedContext: true, image: false },
                mcpCapabilities: { http: true, sse: true },
              },
              authMethods: [],
            },
          };

        case "session/new": {
          const allBots = db.listBots();
          const botId = String(p.botId || allBots[0]?.id || "");
          const cwd = String(p.cwd || db.dataDir);
          const sessionId = `acp_ses_${Date.now().toString(36)}`;
          const bot = db.getBot(botId);
          const providers = db.listProviders();
          const modelOptions = providers.flatMap((pr) =>
            pr.models.slice(0, 8).map((m) => ({ value: m, name: `${pr.name} / ${m}` }))
          );
          this.acpServerSessions.set(sessionId, { sessionId, botId, cwd, model: bot?.model });
          return {
            jsonrpc: "2.0",
            id,
            result: {
              sessionId,
              configOptions: [
                {
                  id: "model",
                  name: "Model",
                  category: "model",
                  type: "select",
                  currentValue: bot?.model || modelOptions[0]?.value || "dabot-auto",
                  options: modelOptions,
                },
              ],
            },
          };
        }

        case "session/set_config_option": {
          const sid = String(p.sessionId || "");
          const sess = this.acpServerSessions.get(sid);
          if (sess && p.configId === "model" && p.value) {
            sess.model = String(p.value);
            if (sess.botId) db.updateBot(sess.botId, { model: sess.model });
          }
          return { jsonrpc: "2.0", id, result: { configOptions: [] } };
        }

        case "session/cancel":
          return null; // notification — no response

        case "session/prompt": {
          const sid = String(p.sessionId || "");
          const sess = this.acpServerSessions.get(sid);
          const botId = sess?.botId || String(p.botId || db.listBots()[0]?.id || "");
          const blocks = (p.prompt as Array<{ type?: string; text?: string; resource?: { text?: string; uri?: string } }>) || [];
          const text = Array.isArray(blocks)
            ? blocks.map((b) => b.text || b.resource?.text || "").filter(Boolean).join("\n")
            : String(p.prompt || "");

          if (!botId || !text.trim()) {
            return { jsonrpc: "2.0", id, error: { code: -32602, message: "No active bot or empty ACP prompt" } };
          }

          // Stream the bot's progress back to the IDE as standard ACP session/update notifications.
          let streamedText = false;
          const sink: StreamSink | undefined = notify
            ? (ev) => {
                const send = (update: Record<string, unknown>) =>
                  notify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update } });
                if (ev.type === "text") {
                  streamedText = true;
                  send({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: ev.delta } });
                } else if (ev.type === "thinking") {
                  send({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: ev.delta } });
                } else if (ev.type === "step" && ev.id) {
                  send({
                    sessionUpdate: "tool_call_update",
                    toolCallId: ev.id,
                    title: ev.title,
                    status: ev.status === "done" ? "completed" : ev.status === "failed" || ev.status === "denied" ? "failed" : "in_progress",
                  });
                }
              }
            : undefined;

          const reply = await onPromptBot(botId, text, sess?.model ? { model: sess.model } : undefined, sink);
          if (notify && !streamedText && reply?.content) {
            notify({
              jsonrpc: "2.0",
              method: "session/update",
              params: { sessionId: sid, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: reply.content } } },
            });
          }
          return {
            jsonrpc: "2.0",
            id,
            result: {
              stopReason: "end_turn",
              // Kept for older Dabot HTTP clients that read the text from the result.
              text: reply?.content || "",
            },
          };
        }

        default:
          return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unsupported ACP method: ${rpc.method}` } };
      }
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
      };
    }
  }

  closeAll() {
    for (const proc of this.pool.values()) {
      proc.dead = true;
      killTree(proc.child);
    }
    this.pool.clear();
  }
}

function summarizeToolInput(rawInput: unknown, locations: unknown): string | undefined {
  const locs = Array.isArray(locations) ? (locations as Array<{ path?: string }>).map((l) => l.path).filter(Boolean) : [];
  if (rawInput && typeof rawInput === "object") {
    const r = rawInput as Record<string, unknown>;
    const main = r.command || r.filePath || r.path || r.url || r.pattern || r.query || r.description;
    if (main) return String(main).slice(0, 300);
    try {
      return JSON.stringify(rawInput).slice(0, 300);
    } catch {
      // ignore
    }
  }
  return locs.length ? locs.join(", ").slice(0, 300) : undefined;
}
