import { DabotDatabase } from "../db/database.js";
import { discoverUserClis, executeCliPromptOrCommand } from "./cliDiscovery.js";
import type { AspEndpoint } from "../types.js";

export interface AspJsonRpcRequest {
  jsonrpc?: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface AspManifest {
  protocol: "ASP/1.0";
  server: "Dabot Desktop ASP Host";
  version: "1.0.0";
  capabilities: {
    bots: boolean;
    multiBotHandoff: boolean;
    cliBridge: boolean;
    multiProvider: boolean;
    computerBrowser: boolean;
    computerShell: boolean;
    computerFs: boolean;
    approvalsGate: boolean;
    routines: boolean;
  };
  supportedMethods: string[];
}

export function getAspManifest(): AspManifest {
  return {
    protocol: "ASP/1.0",
    server: "Dabot Desktop ASP Host",
    version: "1.0.0",
    capabilities: {
      bots: true,
      multiBotHandoff: true,
      cliBridge: true,
      multiProvider: true,
      computerBrowser: true,
      computerShell: true,
      computerFs: true,
      approvalsGate: true,
      routines: true,
    },
    supportedMethods: [
      "asp.initialize",
      "asp.bots.list",
      "asp.cli.discover",
      "asp.cli.exec",
      "asp.providers.list",
      "asp.session.prompt",
      "asp.approvals.list",
    ],
  };
}

export async function probeAspEndpoint(endpoint: AspEndpoint, authToken: string): Promise<{ ok: boolean; status: AspEndpoint["status"]; capabilities: string[]; info: string }> {
  try {
    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "asp.initialize",
        params: { client: "Dabot Desktop" },
      }),
    });
    if (!res.ok) {
      return { ok: false, status: "error", capabilities: [], info: `HTTP ${res.status}` };
    }
    const json = (await res.json()) as { result?: { capabilities?: Record<string, boolean> } };
    const caps = json.result?.capabilities
      ? Object.entries(json.result.capabilities)
          .filter(([, v]) => v)
          .map(([k]) => k)
      : ["chat"];
    return { ok: true, status: "connected", capabilities: caps, info: "ASP endpoint reachable" };
  } catch (err) {
    return {
      ok: false,
      status: "error",
      capabilities: [],
      info: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function handleAspRpc(
  db: DabotDatabase,
  rpc: AspJsonRpcRequest,
  onPromptBot: (botId: string, prompt: string) => Promise<unknown>
) {
  const id = rpc.id ?? null;
  const p = rpc.params || {};

  try {
    switch (rpc.method) {
      case "asp.initialize":
        return { jsonrpc: "2.0", id, result: getAspManifest() };

      case "asp.bots.list":
        return { jsonrpc: "2.0", id, result: { bots: db.listBots() } };

      case "asp.providers.list":
        return { jsonrpc: "2.0", id, result: { providers: db.listProviders() } };

      case "asp.cli.discover": {
        const clis = await discoverUserClis(db.listCustomClis());
        return { jsonrpc: "2.0", id, result: { clis } };
      }

      case "asp.cli.exec": {
        const cliId = String(p.cliId || "");
        const input = String(p.input || "");
        const cwd = String(p.cwd || db.dataDir);
        const clis = await discoverUserClis(db.listCustomClis());
        const cli = clis.find((c) => c.id === cliId || c.command === cliId);
        if (!cli || !cli.installed) {
          return { jsonrpc: "2.0", id, error: { code: -32602, message: `CLI '${cliId}' not found or not installed` } };
        }
        const execResult = await executeCliPromptOrCommand(cli, input, cwd);
        return { jsonrpc: "2.0", id, result: execResult };
      }

      case "asp.approvals.list":
        return { jsonrpc: "2.0", id, result: { approvals: db.listApprovals() } };

      case "asp.session.prompt": {
        const botId = String(p.botId || db.listBots()[0]?.id || "");
        const prompt = String(p.prompt || "");
        if (!botId || !prompt) {
          return { jsonrpc: "2.0", id, error: { code: -32602, message: "botId and prompt are required" } };
        }
        const reply = await onPromptBot(botId, prompt);
        return { jsonrpc: "2.0", id, result: reply };
      }

      default:
        return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${rpc.method}` } };
    }
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
    };
  }
}
