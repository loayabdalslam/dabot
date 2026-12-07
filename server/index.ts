import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import cors from "cors";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import { acpBridge } from "./asp/cliDiscovery.js";
import { handleAspRpc } from "./asp/protocol.js";
import { createAppContainer } from "./core/container.js";
import type { DabotDatabase } from "./db/database.js";
import type { AutomationEngine } from "./engine/automationEngine.js";
import type { BotComputerManager } from "./engine/computer.js";
import type { BotOrchestrator } from "./engine/orchestrator.js";
import type { PermissionBroker } from "./engine/permissions.js";
import type { ProactiveEngine } from "./engine/proactiveEngine.js";
import type { RoutineScheduler } from "./engine/scheduler.js";
import { createApiRouter } from "./routes/api.js";
import { createStandupRouter } from "./routes/standup.js";

export interface DabotServerHandle {
  port: number;
  dataDir: string;
  db: DabotDatabase;
  computer: BotComputerManager;
  permissions: PermissionBroker;
  orchestrator: BotOrchestrator;
  scheduler: RoutineScheduler;
  proactiveEngine: ProactiveEngine;
  automationEngine: AutomationEngine;
  close: () => Promise<void>;
}

export async function createDabotServer(options?: {
  port?: number;
  dataDir?: string;
}): Promise<DabotServerHandle> {
  const port = options?.port ?? Number(process.env.DABOT_PORT || 43110);
  const dataDir =
    options?.dataDir ||
    process.env.DABOT_DATA_DIR ||
    path.join(os.homedir(), ".dabot");

  const container = createAppContainer(dataDir);
  const {
    db,
    eventBus,
    emitEvent,
    computer,
    permissions,
    orchestrator,
    scheduler,
    proactiveEngine,
    automationEngine,
    meetingEngine,
    brain,
    docs,
    tts,
    voices,
    standup,
  } = container;

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "10mb" }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws) => {
    eventBus.registerClient(ws);
    ws.send(JSON.stringify({ event: "asp.ready", payload: { protocol: "ASP/1.0" } }));

    ws.on("message", async (raw) => {
      try {
        const msg = JSON.parse(raw.toString("utf8"));
        if (msg?.method) {
          const isAcpMethod =
            msg.method === "initialize" ||
            String(msg.method).startsWith("session/");
          const notify = (m: unknown) => {
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
          };
          const resp = isAcpMethod
            ? await acpBridge.handleIncomingAcpRpc(
                db,
                msg,
                async (botId, prompt, overrides, onEvent) =>
                  orchestrator
                    .handleUserMessage({
                      targetType: "bot",
                      targetId: botId,
                      content: prompt,
                      senderName: "ACP IDE Client",
                      overrideModel: overrides?.model,
                      onEvent,
                    })
                    .then((r) => ({ content: r.replies[0]?.content || "" })),
                notify
              )
            : await handleAspRpc(db, msg, async (botId, prompt) =>
                orchestrator.handleUserMessage({
                  targetType: "bot",
                  targetId: botId,
                  content: prompt,
                  senderName: "ASP WebSocket Client",
                })
              );
          if (resp) ws.send(JSON.stringify(resp));
        }
      } catch {
        // Ignore malformed WS frames
      }
    });
  });

  app.use("/api", createStandupRouter({ db, brain, docs, tts, voices, standup, emitEvent }));
  app.use(
    "/api",
    createApiRouter({
      db,
      computer,
      permissions,
      orchestrator,
      scheduler,
      automationEngine,
      proactiveEngine,
      meetingEngine,
      emitEvent,
    })
  );

  // Serve built frontend static bundle when available
  const distDir = path.resolve(__dirname, "..", "dist");
  if (fs.existsSync(path.join(distDir, "index.html"))) {
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  await new Promise<void>((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;

  return {
    port: actualPort,
    dataDir,
    db,
    computer,
    permissions,
    orchestrator,
    scheduler,
    proactiveEngine,
    automationEngine,
    close: async () => {
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await container.shutdown();
    },
  };
}

const entryArg = process.argv[1] ? path.resolve(process.argv[1]) : "";
const isMain =
  (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) ||
  entryArg.endsWith(path.join("server", "index.ts")) ||
  entryArg.endsWith(path.join("dist-server", "index.js"));

if (isMain) {
  createDabotServer()
    .then((handle) => {
      console.log(`[Dabot ASP Server] Listening on http://127.0.0.1:${handle.port} (dataDir: ${handle.dataDir})`);
    })
    .catch((err) => {
      console.error("[Dabot Server] Failed to start:", err);
      process.exit(1);
    });
}
