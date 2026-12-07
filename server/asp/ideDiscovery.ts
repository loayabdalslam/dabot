import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface DiscoveredIde {
  id: string;
  name: string;
  command: string;
  installed: boolean;
  resolvedPath: string | null;
  protocolSupport: "acp" | "mcp+asp" | "acp+asp";
  configTargetPath: string;
  description: string;
  sampleConfig: string;
}

async function whereFirst(cmd: string): Promise<string | null> {
  try {
    const locator = process.platform === "win32" ? "where.exe" : "which";
    const { stdout } = await execFileAsync(locator, [cmd], { timeout: 2000 });
    const first = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0];
    return first || null;
  } catch {
    return null;
  }
}

export async function discoverUserIdes(port = 43110): Promise<DiscoveredIde[]> {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");

  const defs: Array<{
    id: string;
    name: string;
    command: string;
    extraPaths: string[];
    protocolSupport: DiscoveredIde["protocolSupport"];
    configTargetPath: string;
    description: string;
    sampleConfig: string;
  }> = [
    {
      id: "ide-antigravity",
      name: "Google Antigravity IDE",
      command: "agy",
      extraPaths: [
        path.join(localAppData, "Programs", "Antigravity", "Antigravity.exe"),
        path.join(home, ".gemini", "antigravity"),
      ],
      protocolSupport: "acp+asp",
      configTargetPath: path.join(home, ".gemini", "antigravity", "mcp_config.json"),
      description: "Antigravity IDE — bind Dabot Bots + OpenCode ACP + all local models.",
      sampleConfig: JSON.stringify(
        {
          mcpServers: {
            dabot: {
              serverUrl: `http://127.0.0.1:${port}/api/acp/rpc`,
              aspEndpoint: `http://127.0.0.1:${port}/api/asp/rpc`,
            },
          },
        },
        null,
        2
      ),
    },
    {
      id: "ide-vscode",
      name: "Visual Studio Code",
      command: "code",
      extraPaths: [
        path.join(localAppData, "Programs", "Microsoft VS Code", "Code.exe"),
        "C:\\Program Files\\Microsoft VS Code\\Code.exe",
      ],
      protocolSupport: "mcp+asp",
      configTargetPath: path.join(home, ".vscode", "mcp.json"),
      description: "Connect VS Code Copilot/Extensions to Dabot's Dual ACP+ASP server.",
      sampleConfig: JSON.stringify(
        {
          servers: {
            "dabot-dual-bridge": {
              type: "http",
              url: `http://127.0.0.1:${port}/api/acp/rpc`,
            },
          },
        },
        null,
        2
      ),
    },
    {
      id: "ide-cursor",
      name: "Cursor IDE",
      command: "cursor",
      extraPaths: [path.join(localAppData, "Programs", "cursor", "Cursor.exe")],
      protocolSupport: "mcp+asp",
      configTargetPath: path.join(home, ".cursor", "mcp.json"),
      description: "Bridge Cursor agents & Composer with Dabot teammates and CLIs.",
      sampleConfig: JSON.stringify(
        {
          mcpServers: {
            dabot: { url: `http://127.0.0.1:${port}/api/asp/rpc` },
          },
        },
        null,
        2
      ),
    },
    {
      id: "ide-zed",
      name: "Zed Editor",
      command: "zed",
      extraPaths: [path.join(localAppData, "Programs", "Zed", "Zed.exe")],
      protocolSupport: "acp",
      configTargetPath: path.join(home, ".config", "zed", "settings.json"),
      description: "Native ACP (Agent Client Protocol) editor — plug OpenCode ACP & Dabot directly.",
      sampleConfig: JSON.stringify(
        {
          agent_servers: {
            OpenCode: { type: "custom", command: "opencode", args: ["--pure", "acp"] },
            "Cursor Agent": { type: "custom", command: "agent", args: ["acp"] },
            Antigravity: { type: "custom", command: "agy", args: ["acp"] },
            Codex: { type: "custom", command: "npx", args: ["-y", "@agentclientprotocol/codex-acp"] },
            "DeepSeek Harness": { type: "custom", command: "dsh", args: ["--profile", "acp"] },
            "Dabot ACP": { url: `http://127.0.0.1:${port}/api/acp/rpc` },
          },
        },
        null,
        2
      ),
    },
    {
      id: "ide-jetbrains",
      name: "JetBrains IDEs (IntelliJ / WebStorm)",
      command: "idea",
      extraPaths: [
        path.join(home, ".jetbrains"),
        path.join(localAppData, "JetBrains"),
      ],
      protocolSupport: "acp",
      configTargetPath: path.join(home, ".jetbrains", "acp.json"),
      description: "JetBrains AI Assistant native ACP agent server config.",
      sampleConfig: JSON.stringify(
        {
          agent_servers: {
            OpenCode: { command: "opencode", args: ["--pure", "acp"] },
            "Cursor Agent": { command: "agent", args: ["acp"] },
            Antigravity: { command: "agy", args: ["acp"] },
            Codex: { command: "npx", args: ["-y", "@agentclientprotocol/codex-acp"] },
            "DeepSeek Harness": { command: "dsh", args: ["--profile", "acp"] },
            Dabot: { url: `http://127.0.0.1:${port}/api/acp/rpc` },
          },
        },
        null,
        2
      ),
    },
    {
      id: "ide-windsurf",
      name: "Windsurf IDE",
      command: "windsurf",
      extraPaths: [path.join(localAppData, "Programs", "Windsurf", "Windsurf.exe")],
      protocolSupport: "mcp+asp",
      configTargetPath: path.join(home, ".codeium", "windsurf", "mcp_config.json"),
      description: "Connect Windsurf Cascade flows to Dabot ACP+ASP bridge.",
      sampleConfig: JSON.stringify(
        { mcpServers: { dabot: { serverUrl: `http://127.0.0.1:${port}/api/acp/rpc` } } },
        null,
        2
      ),
    },
  ];

  return Promise.all(
    defs.map(async (d) => {
      const fromPath = await whereFirst(d.command);
      const fromDisk = d.extraPaths.find((p) => fs.existsSync(p)) || null;
      const resolvedPath = fromPath || fromDisk;
      return {
        id: d.id,
        name: d.name,
        command: d.command,
        installed: Boolean(resolvedPath),
        resolvedPath,
        protocolSupport: d.protocolSupport,
        configTargetPath: d.configTargetPath,
        description: d.description,
        sampleConfig: d.sampleConfig,
      };
    })
  );
}
