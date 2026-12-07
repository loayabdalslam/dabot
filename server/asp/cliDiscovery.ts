import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { DiscoveredCli, ReasoningEffort } from "../types.js";
import type { StreamSink } from "../engine/runStream.js";
import { AcpBridgeManager, type AcpPermissionHandler } from "./acpClient.js";

const execFileAsync = promisify(execFile);

export const acpBridge = new AcpBridgeManager();

interface KnownCliDef {
  id: string;
  name: string;
  command: string;
  kind: DiscoveredCli["kind"];
  aspMode: DiscoveredCli["aspMode"];
  defaultArgs: string[];
  modelFlag: string;
  effortFlag: string;
  supportedModels: string[];
  versionArgs: string[];
  description: string;
  /** Other executable names this agent ships under. */
  aliases?: string[];
  /** Known install locations to try when it is not on PATH. */
  extraPaths?: () => string[];
  /** Launch on demand through `npx -y <package>` when no local install is found. */
  npxPackage?: string;
  installHint?: string;
}

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Local");
const HOME_DIR = process.env.USERPROFILE || process.env.HOME || "";

const KNOWN_CLIS: KnownCliDef[] = [
  {
    id: "cli-claude",
    name: "Claude Code CLI",
    command: "claude",
    kind: "ai-agent",
    aspMode: "stdio-prompt",
    defaultArgs: ["-p"],
    modelFlag: "--model",
    effortFlag: "--effort",
    supportedModels: [
      "claude-sonnet-5-5",
      "claude-opus-5-5",
      "claude-haiku-5-5",
      "claude-fable-5-2",
      "claude-opus-4-8",
      "claude-sonnet-4-6",
      "claude-opus-4-6",
      "claude-haiku-4-5",
      "sonnet",
      "opus",
      "haiku",
    ],
    versionArgs: ["--version"],
    description: "Anthropic Claude Code autonomous terminal agent",
  },
  {
    id: "cli-codex",
    name: "OpenAI Codex CLI",
    command: "codex",
    kind: "ai-agent",
    aspMode: "stdio-prompt",
    defaultArgs: ["exec"],
    modelFlag: "-m",
    effortFlag: "-c",
    supportedModels: [
      "gpt-6.2-sol",
      "gpt-6.2-astra",
      "gpt-6.1-sol",
      "gpt-6-sol",
      "gpt-5.6-sol",
      "gpt-5.5",
      "gpt-5.4",
      "gpt-5.3-codex",
      "gpt-5.2-codex",
      "gpt-5-codex",
      "o3",
      "o4-mini",
    ],
    versionArgs: ["--version"],
    description: "OpenAI Codex local coding & shell agent",
  },
  {
    id: "cli-gemini",
    name: "Gemini CLI",
    command: "gemini",
    kind: "ai-agent",
    aspMode: "stdio-prompt",
    defaultArgs: ["-p"],
    modelFlag: "-m",
    effortFlag: "",
    supportedModels: [
      "gemini-4-carbon",
      "gemini-4-neon",
      "gemini-4-argon",
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.1-pro-preview",
      "gemini-2.5-pro",
      "gemini-2.5-flash",
    ],
    versionArgs: ["--version"],
    description: "Google Gemini terminal AI agent",
  },
  {
    id: "cli-opencode",
    name: "OpenCode CLI (ACP)",
    command: "opencode",
    kind: "ai-agent",
    aspMode: "acp",
    defaultArgs: ["acp", "--pure"],
    modelFlag: "-m",
    effortFlag: "--variant",
    supportedModels: [
      "opencode/big-pickle",
      "opencode/deepseek-v4.1-flash-free",
      "opencode/nemotron-3.5-lightning-free",
      "opencode/mimo-v2.6-flash-free",
      "opencode/claude-sonnet-5-5",
      "opencode/claude-opus-5-5",
      "opencode/gpt-6.2-sol",
      "opencode/gpt-5.4",
      "opencode/gemini-4-carbon",
      "opencode/gemini-3.8-flash",
      "opencode/grok-4.7",
      "opencode/deepseek-v4-pro",
      "opencode/qwen3.8-max",
    ],
    versionArgs: ["--version"],
    description: "OpenCode multi-provider coding agent over real ACP (Agent Client Protocol)",
  },
  {
    id: "cli-codex-acp",
    name: "Codex (ACP)",
    command: "codex-acp",
    kind: "ai-agent",
    aspMode: "acp",
    defaultArgs: [],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [],
    versionArgs: ["--version"],
    description: "OpenAI Codex over real ACP (streaming, tool calls, permission prompts) via the codex-acp adapter",
    npxPackage: "@agentclientprotocol/codex-acp",
    installHint: "npm i -g @agentclientprotocol/codex-acp, then sign in with Codex (ChatGPT login) or set OPENAI_API_KEY / CODEX_API_KEY.",
  },
  {
    id: "cli-cursor",
    name: "Cursor Agent (ACP)",
    command: "agent",
    aliases: ["cursor-agent"],
    kind: "ai-agent",
    aspMode: "acp",
    defaultArgs: ["acp"],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [],
    versionArgs: ["--version"],
    description: "Cursor's coding agent over real ACP (`agent acp`) with agent / plan / ask modes",
    extraPaths: () => [
      path.join(LOCAL_APP_DATA, "cursor-agent", "agent.cmd"),
      path.join(LOCAL_APP_DATA, "cursor-agent", "cursor-agent.cmd"),
      path.join(HOME_DIR, ".local", "bin", "agent.exe"),
      path.join(HOME_DIR, ".local", "bin", "cursor-agent"),
    ],
    installHint: "Install the Cursor CLI (curl https://cursor.com/install -fsS | bash, or irm 'https://cursor.com/install?win32=true' | iex) then run `agent login`.",
  },
  {
    id: "cli-antigravity",
    name: "Google Antigravity (ACP)",
    command: "agy",
    aliases: ["antigravity-cli", "antigravity"],
    kind: "ai-agent",
    aspMode: "acp",
    defaultArgs: ["acp"],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [
      "gemini-4-hydrogen-medium",
      "gemini-4-hydrogen-high",
      "gemini-4-hydrogen-low",
      "gemini-4-carbon",
      "gemini-4-neon",
      "gemini-4-argon",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.1-pro-preview",
      "claude-sonnet-4-6",
      "claude-opus-4-6",
      "gpt-oss-120b",
    ],
    versionArgs: ["--version"],
    description: "Google Antigravity agent over real ACP (`agy acp`, protocol v1)",
    extraPaths: () => [
      path.join(LOCAL_APP_DATA, "Programs", "antigravity", "resources", "app", "bin", "agy.cmd"),
      path.join(LOCAL_APP_DATA, "Programs", "antigravity", "bin", "agy.cmd"),
      path.join(LOCAL_APP_DATA, "Programs", "Antigravity", "bin", "agy.cmd"),
      path.join(process.env.APPDATA || "", "npm", "agy.cmd"),
      path.join(HOME_DIR, ".gemini", "bin", "agy.cmd"),
      path.join(HOME_DIR, ".local", "bin", "agy.exe"),
      path.join(HOME_DIR, ".antigravity", "bin", "agy.exe"),
    ],
    installHint: "Install the Antigravity CLI (`agy`), sign in once with an interactive `agy` session, or set GEMINI_API_KEY.",
  },
  {
    id: "cli-deepseek-harness",
    name: "DeepSeek Harness (ACP)",
    command: "dsh",
    kind: "ai-agent",
    aspMode: "acp",
    defaultArgs: ["--profile", "acp"],
    modelFlag: "",
    effortFlag: "",
    // Picked by display name; the first one is used when no model is chosen. The "DeepSeek Account" route
    // uses the harness' own sign-in, while "deepseek-v4-flash" (official route) needs DEEPSEEK_API_KEY.
    supportedModels: ["DeepSeek-V4.1-Flash", "DeepSeek-V4-Pro", "deepseek-v4-flash"],
    // `dsh` boots the whole harness for any invocation, so it is never run just to read a version.
    versionArgs: [],
    description: "DeepSeek Harness agent served over real ACP (`dsh --profile acp`)",
    extraPaths: () => [
      path.join(LOCAL_APP_DATA, "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd"),
    ],
    installHint: "Install the DeepSeek Harness desktop app (it ships the `dsh` CLI) and sign in once.",
  },
  {
    id: "cli-ollama",
    name: "Ollama CLI",
    command: "ollama",
    kind: "ai-agent",
    aspMode: "stdio-prompt",
    defaultArgs: ["run"],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [
      "gemma4:e4b",
      "qwen3.5:8b",
      "qwen3-coder:30b",
      "deepseek-r1:8b",
      "gemma3:4b",
      "llama3.3",
      "mistral",
    ],
    versionArgs: ["--version"],
    description: "Local open-weights LLM runner",
  },
  {
    id: "cli-aider",
    name: "Aider",
    command: "aider",
    kind: "ai-agent",
    aspMode: "stdio-prompt",
    defaultArgs: ["--message"],
    modelFlag: "--model",
    effortFlag: "--reasoning-effort",
    supportedModels: [
      "claude-sonnet-5-5",
      "gpt-6.2-sol",
      "gpt-5.4",
      "gemini-4-carbon",
      "deepseek/deepseek-v4-pro",
    ],
    versionArgs: ["--version"],
    description: "AI pair programming in your terminal",
  },
  {
    id: "cli-gh",
    name: "GitHub CLI (gh)",
    command: "gh",
    kind: "devtools",
    aspMode: "shell",
    defaultArgs: [],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [],
    versionArgs: ["--version"],
    description: "Manage GitHub PRs, issues, actions, and Copilot",
  },
  {
    id: "cli-node",
    name: "Node.js",
    command: "node",
    kind: "runtime",
    aspMode: "shell",
    defaultArgs: ["-e"],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [],
    versionArgs: ["-v"],
    description: "JavaScript/TypeScript runtime",
  },
  {
    id: "cli-python",
    name: "Python",
    command: "python",
    kind: "runtime",
    aspMode: "shell",
    defaultArgs: ["-c"],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [],
    versionArgs: ["--version"],
    description: "Python scripting & automation runtime",
  },
  {
    id: "cli-powershell",
    name: "PowerShell",
    command: process.platform === "win32" ? "powershell" : "pwsh",
    kind: "runtime",
    aspMode: "shell",
    defaultArgs: ["-NoProfile", "-Command"],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [],
    versionArgs: ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.ToString()"],
    description: "System shell for local computer automation",
  },
  {
    id: "cli-git",
    name: "Git",
    command: "git",
    kind: "devtools",
    aspMode: "shell",
    defaultArgs: [],
    modelFlag: "",
    effortFlag: "",
    supportedModels: [],
    versionArgs: ["--version"],
    description: "Version control CLI",
  },
];

async function resolveCommandPath(cmd: string): Promise<string | null> {
  try {
    const locator = process.platform === "win32" ? "where.exe" : "which";
    const { stdout } = await execFileAsync(locator, [cmd], { timeout: 2500 });
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return null;
    const preferred =
      lines.find((l) => l.endsWith(".exe")) ||
      lines.find((l) => l.endsWith(".cmd")) ||
      lines.find((l) => l.endsWith(".ps1")) ||
      lines[0];
    return fs.existsSync(preferred) ? preferred : lines[0];
  } catch {
    return null;
  }
}

async function readVersion(resolvedPath: string, versionArgs: string[]): Promise<string | null> {
  if (versionArgs.length === 0) return null;
  try {
    const isPs1 = resolvedPath.toLowerCase().endsWith(".ps1");
    const cmd = isPs1 ? "powershell" : resolvedPath;
    const args = isPs1 ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", resolvedPath, ...versionArgs] : versionArgs;
    const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: 3000, windowsHide: true });
    const text = (stdout || stderr || "").trim().split(/\r?\n/)[0];
    return text ? text.slice(0, 80) : null;
  } catch {
    return null;
  }
}

const liveCliModelCache = new Map<string, { models: string[]; fetchedAt: number }>();

async function discoverLiveCliModels(def: KnownCliDef, resolvedPath: string | null): Promise<string[]> {
  if (!resolvedPath) return def.supportedModels;
  const cached = liveCliModelCache.get(def.id);
  if (cached && Date.now() - cached.fetchedAt < 120_000) {
    return cached.models;
  }

  try {
    if (def.command === "opencode") {
      const isCmd = /\.(cmd|bat|ps1)$/i.test(resolvedPath);
      const { stdout } = isCmd
        ? await execFileAsync(
            process.platform === "win32" ? "powershell" : "sh",
            process.platform === "win32" ? ["-NoProfile", "-Command", "opencode models"] : ["-lc", "opencode models"],
            { timeout: 6000, windowsHide: true }
          )
        : await execFileAsync(resolvedPath, ["models"], { timeout: 6000, windowsHide: true });
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("Warning") && !l.includes(" "));
      if (lines.length > 0) {
        // Put OpenCode's default free model (`big-pickle`) and `-free` models first so zero-balance setups work reliably
        const isDefaultFree = (m: string) => m === "opencode/big-pickle";
        const isFreeSuffix = (m: string) => !isDefaultFree(m) && (m.endsWith("-free") || m.includes(":free"));
        const sorted = [
          ...lines.filter(isDefaultFree),
          ...lines.filter(isFreeSuffix),
          ...lines.filter((m) => !isDefaultFree(m) && !isFreeSuffix(m)),
        ];
        liveCliModelCache.set(def.id, { models: sorted, fetchedAt: Date.now() });
        return sorted;
      }
    }

    if (def.command === "ollama") {
      try {
        const res = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(1500) });
        if (res.ok) {
          const data = (await res.json()) as { models?: Array<{ name: string }> };
          const names = (data.models || []).map((m) => m.name).filter(Boolean);
          if (names.length > 0) {
            liveCliModelCache.set(def.id, { models: names, fetchedAt: Date.now() });
            return names;
          }
        }
      } catch {
        // Fallback to `ollama list` CLI
      }
      const { stdout } = await execFileAsync(resolvedPath, ["list"], { timeout: 3500, windowsHide: true });
      const names = stdout
        .split(/\r?\n/)
        .slice(1)
        .map((l) => l.trim().split(/\s+/)[0])
        .filter(Boolean);
      if (names.length > 0) {
        liveCliModelCache.set(def.id, { models: names, fetchedAt: Date.now() });
        return names;
      }
    }

    // For ACP agents with no static list (or local binary), probe live availableModels via ACP handshake
    if (def.aspMode === "acp" && def.supportedModels.length === 0 && !def.npxPackage) {
      const choices = await Promise.race([
        acpBridge.listModels(resolvedPath, def.defaultArgs, process.cwd()),
        new Promise<never>((_res, rej) => setTimeout(() => rej(new Error("probe timeout")), 4500)),
      ]);
      const names = choices.map((c) => c.name || c.value).filter(Boolean);
      if (names.length > 0) {
        liveCliModelCache.set(def.id, { models: names, fetchedAt: Date.now() });
        return names;
      }
    }
  } catch {
    // Fallback cleanly to curated supportedModels
  }

  return def.supportedModels;
}

export async function probeAcpCliModels(cli: DiscoveredCli): Promise<string[]> {
  if (cli.aspMode !== "acp" || !cli.resolvedPath) return cli.supportedModels;
  const choices = await acpBridge.listModels(cli.resolvedPath, cli.defaultArgs, process.cwd());
  const names = Array.from(new Set([...choices.map((c) => c.name || c.value).filter(Boolean), ...cli.supportedModels]));
  if (names.length > 0) {
    liveCliModelCache.set(cli.id, { models: names, fetchedAt: Date.now() });
  }
  return names;
}

export async function discoverUserClis(customClis: DiscoveredCli[] = []): Promise<DiscoveredCli[]> {
  const results = await Promise.all(
    KNOWN_CLIS.map(async (def): Promise<DiscoveredCli> => {
      let resolvedPath: string | null = null;
      let foundVia: DiscoveredCli["foundVia"] = "path";
      let defaultArgs = def.defaultArgs;
      for (const name of [def.command, ...(def.aliases || [])]) {
        resolvedPath = await resolveCommandPath(name);
        if (resolvedPath) break;
      }
      if (!resolvedPath && def.extraPaths) {
        resolvedPath = def.extraPaths().find((p) => fs.existsSync(p)) || null;
        if (resolvedPath) foundVia = "known-location";
      }
      if (!resolvedPath && def.npxPackage) {
        // No local adapter: run it on demand (needs Node + network on first use).
        const npx = await resolveCommandPath("npx");
        if (npx) {
          resolvedPath = npx;
          defaultArgs = ["-y", def.npxPackage, ...def.defaultArgs];
          foundVia = "npx";
        }
      }
      const installed = Boolean(resolvedPath);
      const [version, supportedModels] = await Promise.all([
        installed && resolvedPath && foundVia !== "npx"
          ? readVersion(resolvedPath, def.versionArgs)
          : Promise.resolve(foundVia === "npx" ? `via npx ${def.npxPackage}` : null),
        installed ? discoverLiveCliModels(def, resolvedPath) : Promise.resolve(def.supportedModels),
      ]);
      return {
        id: def.id,
        name: def.name,
        command: def.command,
        resolvedPath,
        installed,
        kind: def.kind,
        aspMode: def.aspMode,
        defaultArgs,
        modelFlag: def.modelFlag,
        effortFlag: def.effortFlag,
        supportedModels,
        version,
        description: def.description,
        installHint: def.installHint,
        foundVia: installed ? foundVia : undefined,
      };
    })
  );

  for (const custom of customClis) {
    const resolvedPath = (await resolveCommandPath(custom.command)) || (fs.existsSync(custom.command) ? custom.command : null);
    results.push({
      ...custom,
      resolvedPath,
      installed: Boolean(resolvedPath),
    });
  }

  return results;
}

export interface CliExecOptions {
  model?: string;
  reasoningEffort?: ReasoningEffort;
  timeoutMs?: number;
  onChunk?: (chunk: string, stream: "stdout" | "stderr") => void;
  /** Structured live events (ACP agents: thoughts, tool calls, plan, text). */
  onEvent?: StreamSink;
  /** Lets ACP agents ask the human before running a tool. */
  requestPermission?: AcpPermissionHandler;
}

export interface CliExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  commandLine: string;
  timedOut?: boolean;
}

export async function executeCliPromptOrCommand(
  cli: DiscoveredCli,
  input: string,
  cwd: string,
  options: CliExecOptions = {}
): Promise<CliExecResult> {
  const started = Date.now();
  const timeoutMs = Math.max(2000, options.timeoutMs ?? 60_000);
  fs.mkdirSync(cwd, { recursive: true });

  const targetBin = cli.resolvedPath || cli.command;
  const isPs1 = targetBin.toLowerCase().endsWith(".ps1");

  // 0. Real Agent Client Protocol (ACP) JSON-RPC mode (`opencode --pure acp`, custom ACP binaries)
  if (cli.aspMode === "acp") {
    const acpArgs = cli.defaultArgs.length > 0 ? cli.defaultArgs : ["acp", "--pure"];
    const acpRes = await acpBridge.promptAcpAgent({
      command: targetBin,
      args: acpArgs,
      cwd,
      prompt: input,
      // Unset / "auto" keeps the agent's own configured default model (DeepSeek Harness defaults to
      // its signed-in account route, because its own default needs a separate API key).
      model:
        options.model && !["auto-cli", "auto", "dabot-auto"].includes(options.model)
          ? options.model
          : cli.id === "cli-deepseek-harness"
            ? cli.supportedModels[0]
            : undefined,
      reasoningEffort: options.reasoningEffort,
      timeoutMs,
      onEvent: options.onEvent,
      requestPermission: options.requestPermission,
    });
    return {
      exitCode: 0,
      stdout: acpRes.text,
      stderr: "",
      durationMs: Date.now() - started,
      commandLine: `[ACP] ${cli.command} ${acpArgs.join(" ")} (${acpRes.modelUsed})`,
    };
  }

  let spawnCmd: string;
  let spawnArgs: string[];
  let useStdin = false;
  let stdinText = "";

  const extraFlags: string[] = [];
  if (cli.command === "ollama") {
    const chosenModel = options.model && options.model !== "auto-cli" ? options.model : cli.supportedModels[0] || "llama3.2";
    extraFlags.push(chosenModel);
  } else {
    if (options.model && options.model !== "auto-cli" && options.model !== "dabot-auto" && cli.modelFlag) {
      extraFlags.push(cli.modelFlag, options.model);
    }
    if (options.reasoningEffort && cli.effortFlag) {
      if (cli.command === "codex") {
        extraFlags.push(cli.effortFlag, `model_reasoning_effort="${options.reasoningEffort}"`);
      } else {
        extraFlags.push(cli.effortFlag, options.reasoningEffort);
      }
    }
  }

  if (cli.aspMode === "json-rpc") {
    spawnCmd = isPs1 ? "powershell" : targetBin;
    spawnArgs = isPs1
      ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", targetBin, ...cli.defaultArgs, ...extraFlags]
      : [...cli.defaultArgs, ...extraFlags];
    useStdin = true;
    stdinText = JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "asp.session.prompt",
      params: {
        prompt: input,
        cwd,
        model: options.model,
        reasoningEffort: options.reasoningEffort,
      },
    });
  } else if (cli.aspMode === "stdio-prompt") {
    // Pass prompt via stdin for CLIs that safely accept piped prompt (`claude`, `ollama`, `gemini`)
    // or flatten newlines safely for CLI positional argument invocation on Windows cmd.exe.
    const supportsPipePrompt = cli.command === "claude" || cli.command === "ollama";
    if (supportsPipePrompt) {
      const args = [...cli.defaultArgs, ...extraFlags];
      spawnCmd = isPs1 ? "powershell" : targetBin;
      spawnArgs = isPs1 ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", targetBin, ...args] : args;
      useStdin = true;
      stdinText = input;
    } else {
      const safeInput = input.replace(/\r?\n+/g, "  ").trim();
      const args = [...cli.defaultArgs, ...extraFlags, safeInput];
      spawnCmd = isPs1 ? "powershell" : targetBin;
      spawnArgs = isPs1 ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", targetBin, ...args] : args;
    }
  } else {
    if (process.platform === "win32" && (cli.command === "powershell" || cli.command === "pwsh")) {
      spawnCmd = targetBin;
      spawnArgs = ["-NoProfile", "-Command", input];
    } else if (cli.defaultArgs.length > 0) {
      spawnCmd = isPs1 ? "powershell" : targetBin;
      spawnArgs = isPs1
        ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", targetBin, ...cli.defaultArgs, input]
        : [...cli.defaultArgs, input];
    } else {
      spawnCmd = process.platform === "win32" ? "powershell" : "sh";
      const safeCmd = `${path.basename(targetBin)} ${input}`;
      spawnArgs = process.platform === "win32" ? ["-NoProfile", "-Command", safeCmd] : ["-c", safeCmd];
    }
  }

  return await new Promise<CliExecResult>((resolve) => {
    const isWinCmd = !isPs1 && process.platform === "win32" && targetBin.toLowerCase().endsWith(".cmd");
    const finalCmd = isWinCmd ? "cmd.exe" : spawnCmd;
    const finalArgs = isWinCmd ? ["/c", path.basename(targetBin), ...spawnArgs] : spawnArgs;

    const child = spawn(finalCmd, finalArgs, {
      cwd,
      windowsHide: true,
      stdio: [useStdin ? "pipe" : "ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        DABOT_WORKSPACE: cwd,
        DABOT_ASP: "1",
        DABOT_ACP: "1",
        ...(options.model ? { DABOT_MODEL: options.model } : {}),
        ...(options.reasoningEffort ? { DABOT_REASONING_EFFORT: options.reasoningEffort } : {}),
      },
    });

    let stdout = "";
    let stderr = "";
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill();
        resolve({
          exitCode: 124,
          stdout,
          stderr: stderr + `\n[Dabot Dual Bridge] Timed out after ${Math.round(timeoutMs / 1000)}s.`,
          durationMs: Date.now() - started,
          commandLine: `${finalCmd} ${finalArgs.join(" ")}`,
          timedOut: true,
        });
      }
    }, timeoutMs);

    child.stdout?.on("data", (d: Buffer) => {
      const text = d.toString("utf8");
      stdout += text;
      options.onChunk?.(text, "stdout");
    });

    child.stderr?.on("data", (d: Buffer) => {
      const text = d.toString("utf8");
      stderr += text;
      options.onChunk?.(text, "stderr");
    });

    if (useStdin && child.stdin) {
      child.stdin.write(stdinText + "\n");
      child.stdin.end();
    }

    child.on("error", (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve({
          exitCode: 1,
          stdout,
          stderr: err.message,
          durationMs: Date.now() - started,
          commandLine: `${finalCmd} ${finalArgs.join(" ")}`,
        });
      }
    });

    child.on("close", (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve({
          exitCode: code ?? 0,
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          durationMs: Date.now() - started,
          commandLine: `${finalCmd} ${finalArgs.join(" ")}`,
        });
      }
    });
  });
}
