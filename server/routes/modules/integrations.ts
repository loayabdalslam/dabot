import fs from "node:fs";
import path from "node:path";
import express, { type Router } from "express";
import {
  acpBridge,
  discoverUserClis,
  executeCliPromptOrCommand,
  probeAcpCliModels,
} from "../../asp/cliDiscovery.js";
import { discoverUserIdes } from "../../asp/ideDiscovery.js";
import { testProviderConnection } from "../../asp/providers.js";
import { getAspManifest, handleAspRpc, probeAspEndpoint } from "../../asp/protocol.js";
import {
  CEO_DAILY_TOOLKITS,
  COMPOSIO_SETUP_DOCS,
  createComposioConnectLink,
  executeComposioTool,
  listComposioConnectedAccounts,
  listComposioToolkits,
  listComposioTools,
} from "../../integrations/composio.js";
import { asyncHandler, type ApiRouteContext } from "../context.js";

export function createIntegrationsRouter(ctx: ApiRouteContext): Router {
  const { db, orchestrator, automationEngine } = ctx;
  const router = express.Router();

  // ---- Providers & Live Model Sync ----
  router.get("/providers", (_req, res) => res.json(db.listProviders()));
  router.post("/providers", (req, res) => {
    db.upsertProvider(req.body);
    res.json(db.listProviders());
  });
  router.post(
    "/providers/:id/test",
    asyncHandler(async (req, res) => {
      const secret = db.getProviderSecret(req.params.id);
      if (!secret) return res.status(404).json({ error: "Provider not found" });
      const result = await testProviderConnection(secret.config, secret.apiKey);
      if (result.ok && result.discoveredModels?.length) {
        const merged = Array.from(
          new Set([...result.discoveredModels, ...secret.config.models])
        );
        db.upsertProvider({ ...secret.config, models: merged });
      }
      res.json(result);
    })
  );
  router.post(
    "/providers/:id/sync-models",
    asyncHandler(async (req, res) => {
      const secret = db.getProviderSecret(req.params.id);
      if (!secret) return res.status(404).json({ error: "Provider not found" });
      const result = await testProviderConnection(secret.config, secret.apiKey);
      if (result.ok && result.discoveredModels?.length) {
        const merged = Array.from(
          new Set([...result.discoveredModels, ...secret.config.models])
        );
        db.upsertProvider({ ...secret.config, models: merged });
      }
      res.json({ ...result, providers: db.listProviders() });
    })
  );

  // ---- Composio v3.1 & CEO Executive Hub ----
  router.get("/composio/status", (_req, res) => {
    const sec = db.getComposioSecret();
    res.json({
      configured: Boolean(sec.apiKey),
      apiKeyMasked: sec.apiKeyMasked,
      userIdPrefix: sec.userIdPrefix,
      endpoint: "https://backend.composio.dev/api/v3.1",
      docs: COMPOSIO_SETUP_DOCS,
      ceoToolkits: CEO_DAILY_TOOLKITS,
    });
  });
  router.post("/composio/config", (req, res) => {
    const sec = db.setComposioConfig({
      apiKey: req.body?.apiKey,
      userIdPrefix: req.body?.userIdPrefix,
    });
    db.logAudit(
      null,
      "composio",
      "composio.config",
      "allowed",
      "Updated Composio API configuration"
    );
    res.json({
      configured: Boolean(sec.apiKey),
      apiKeyMasked: sec.apiKeyMasked,
      userIdPrefix: sec.userIdPrefix,
      endpoint: "https://backend.composio.dev/api/v3.1",
    });
  });
  router.get(
    "/composio/toolkits",
    asyncHandler(async (req, res) => {
      const sec = db.getComposioSecret();
      const search = typeof req.query.search === "string" ? req.query.search : "";
      const category = typeof req.query.category === "string" ? req.query.category : "";
      if (!sec.apiKey) {
        return res.json({ source: "curated-ceo-catalog", items: CEO_DAILY_TOOLKITS });
      }
      try {
        const remote = await listComposioToolkits(sec.apiKey, search, category);
        res.json({
          source: "composio-live",
          items: remote.items || [],
          ceoToolkits: CEO_DAILY_TOOLKITS,
        });
      } catch (err) {
        res.json({
          source: "curated-fallback",
          error: err instanceof Error ? err.message : String(err),
          items: CEO_DAILY_TOOLKITS,
        });
      }
    })
  );
  router.get(
    "/composio/connections",
    asyncHandler(async (_req, res) => {
      const sec = db.getComposioSecret();
      if (!sec.apiKey) return res.json({ items: [] });
      const companyId = db.getSettings().activeCompanyId || "default";
      try {
        res.json(
          await listComposioConnectedAccounts(sec.apiKey, `${sec.userIdPrefix}_${companyId}`)
        );
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.get(
    "/composio/tools",
    asyncHandler(async (req, res) => {
      const sec = db.getComposioSecret();
      if (!sec.apiKey)
        return res.status(400).json({ error: "Configure Composio API Key first." });
      try {
        const toolkitSlug =
          typeof req.query.toolkitSlug === "string" ? req.query.toolkitSlug : "";
        const search = typeof req.query.search === "string" ? req.query.search : "";
        res.json(await listComposioTools(sec.apiKey, toolkitSlug, search));
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post(
    "/composio/connect-link",
    asyncHandler(async (req, res) => {
      const sec = db.getComposioSecret();
      if (!sec.apiKey)
        return res.status(400).json({ error: "Configure Composio API Key first." });
      const toolkitSlug = String(req.body?.toolkitSlug || "").trim();
      if (!toolkitSlug)
        return res.status(400).json({ error: "toolkitSlug is required" });
      const companyId = db.getSettings().activeCompanyId || "default";
      try {
        const link = await createComposioConnectLink(sec.apiKey, {
          toolkitSlug,
          userId: `${sec.userIdPrefix}_${companyId}`,
          authConfigId: req.body?.authConfigId,
          callbackUrl: req.body?.callbackUrl,
        });
        res.json(link);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post(
    "/composio/execute",
    asyncHandler(async (req, res) => {
      const sec = db.getComposioSecret();
      if (!sec.apiKey)
        return res.status(400).json({ error: "Configure Composio API Key first." });
      const toolSlug = String(req.body?.toolSlug || "").trim();
      if (!toolSlug) return res.status(400).json({ error: "toolSlug is required" });
      const companyId = db.getSettings().activeCompanyId || "default";
      try {
        const result = await executeComposioTool(sec.apiKey, {
          toolSlug,
          userId: `${sec.userIdPrefix}_${companyId}`,
          connectedAccountId: req.body?.connectedAccountId,
          arguments: req.body?.arguments || {},
        });
        db.logAudit(
          null,
          "composio",
          `composio.${toolSlug}`,
          "allowed",
          JSON.stringify(req.body?.arguments || {}).slice(0, 120)
        );
        res.json(result);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  // ---- ASP CLIs ----
  router.get(
    "/asp/clis",
    asyncHandler(async (_req, res) =>
      res.json(await discoverUserClis(db.listCustomClis()))
    )
  );
  router.post(
    "/asp/clis/:id/probe",
    asyncHandler(async (req, res) => {
      const clis = await discoverUserClis(db.listCustomClis());
      const cli = clis.find((c) => c.id === req.params.id);
      if (!cli || !cli.installed)
        return res.status(404).json({ error: "CLI not found or not installed" });
      try {
        const models = await probeAcpCliModels(cli);
        res.json({ id: cli.id, models });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post(
    "/asp/clis/custom",
    asyncHandler(async (req, res) => {
      db.addCustomCli(req.body);
      res.json(await discoverUserClis(db.listCustomClis()));
    })
  );
  router.delete(
    "/asp/clis/custom/:id",
    asyncHandler(async (req, res) => {
      db.deleteCustomCli(req.params.id);
      res.json(await discoverUserClis(db.listCustomClis()));
    })
  );
  router.post(
    "/asp/clis/exec",
    asyncHandler(async (req, res) => {
      const clis = await discoverUserClis(db.listCustomClis());
      const cli = clis.find(
        (c) => c.id === req.body.cliId || c.command === req.body.cliId
      );
      if (!cli || !cli.installed)
        return res.status(404).json({ error: "CLI not found or not installed" });
      const cwd = req.body.cwd || db.dataDir;
      const settings = db.getSettings();
      const timeoutMs =
        Number(req.body.timeoutSeconds || settings.defaultTimeoutSeconds || 60) * 1000;
      const result = await executeCliPromptOrCommand(
        cli,
        String(req.body.input || ""),
        cwd,
        {
          model: req.body.model ? String(req.body.model) : undefined,
          reasoningEffort: req.body.reasoningEffort || settings.defaultReasoningEffort,
          timeoutMs,
        }
      );
      db.logAudit(
        null,
        "asp-cli",
        `cli.exec:${cli.command}`,
        "allowed",
        String(req.body.input || "").slice(0, 120)
      );
      res.json(result);
    })
  );

  // ---- Automations ----
  router.get("/automations", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(companyId ? db.listAutomations(companyId) : []);
  });
  router.post("/automations", (req, res) => {
    const companyId = req.body.companyId || db.getSettings().activeCompanyId;
    if (!companyId || !req.body.name?.trim()) {
      return res.status(400).json({ error: "companyId and automation name required" });
    }
    const rule = db.createAutomation({
      companyId,
      name: req.body.name.trim(),
      description: req.body.description || "",
      enabled: req.body.enabled !== false,
      triggerType: req.body.triggerType || "manual",
      triggerConfig: req.body.triggerConfig || {},
      actionType: req.body.actionType || "run_bot_prompt",
      actionConfig: req.body.actionConfig || {},
      botId: req.body.botId || null,
    });
    res.status(201).json(rule);
  });
  router.patch("/automations/:id", (req, res) => {
    const updated = db.updateAutomation(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Automation not found" });
    res.json(updated);
  });
  router.post(
    "/automations/:id/run",
    asyncHandler(async (req, res) => {
      const rule = db.listAutomations().find((a) => a.id === req.params.id);
      if (!rule) return res.status(404).json({ error: "Automation not found" });
      const updated = await automationEngine.executeRule(rule, { manual: true });
      res.json(updated);
    })
  );
  router.delete("/automations/:id", (req, res) => {
    db.deleteAutomation(req.params.id);
    res.json({ ok: true });
  });

  // ---- ASP & ACP Protocol Endpoints & IDE Bridge ----
  router.get("/asp/endpoints", (_req, res) => res.json(db.listAspEndpoints()));
  router.post(
    "/asp/endpoints",
    asyncHandler(async (req, res) => {
      const saved = db.upsertAspEndpoint(req.body);
      const secret = db.getAspEndpointSecret(saved.id);
      if (secret && req.body.probe !== false) {
        const probe = await probeAspEndpoint(secret.endpoint, secret.authToken);
        db.upsertAspEndpoint({
          ...saved,
          status: probe.status,
          capabilities: probe.capabilities,
        });
      }
      res.json(db.listAspEndpoints());
    })
  );
  router.delete("/asp/endpoints/:id", (req, res) => {
    db.deleteAspEndpoint(req.params.id);
    res.json({ ok: true });
  });

  router.get("/asp/manifest", (_req, res) => res.json(getAspManifest()));
  router.post(
    "/asp/rpc",
    asyncHandler(async (req, res) => {
      const result = await handleAspRpc(db, req.body, async (botId, prompt) =>
        orchestrator.handleUserMessage({
          targetType: "bot",
          targetId: botId,
          content: prompt,
          senderName: "ASP Client",
        })
      );
      res.json(result);
    })
  );

  router.get("/acp/manifest", (_req, res) => {
    res.json({
      protocol: "ACP/1.0 (Agent Client Protocol)",
      transport: ["http-jsonrpc", "websocket", "stdio-bridge"],
      methods: ["initialize", "session/new", "session/set_config_option", "session/prompt"],
      bridgeMode: db.getSettings().protocolPreference || "dual",
    });
  });

  router.post(
    "/acp/rpc",
    asyncHandler(async (req, res) => {
      const result = await acpBridge.handleIncomingAcpRpc(
        db,
        req.body,
        async (botId, prompt, overrides) => {
          const reply = await orchestrator.handleUserMessage({
            targetType: "bot",
            targetId: botId,
            content: prompt,
            senderName: "ACP IDE Client",
            overrideModel: overrides?.model,
          });
          return { content: reply.replies[0]?.content || "" };
        }
      );
      res.json(result);
    })
  );

  router.get(
    "/ides",
    asyncHandler(async (_req, res) => {
      res.json(await discoverUserIdes(db.getSettings().aspPort || 43110));
    })
  );

  router.post(
    "/ides/:id/write-config",
    asyncHandler(async (req, res) => {
      const ides = await discoverUserIdes(db.getSettings().aspPort || 43110);
      const ide = ides.find((x) => x.id === req.params.id);
      if (!ide) return res.status(404).json({ error: "IDE not found" });
      try {
        const target = ide.configTargetPath;
        fs.mkdirSync(path.dirname(target), { recursive: true });
        let nextJson: Record<string, unknown> = JSON.parse(ide.sampleConfig) as Record<
          string,
          unknown
        >;
        if (fs.existsSync(target)) {
          try {
            const existing = JSON.parse(
              fs.readFileSync(target, "utf8")
            ) as Record<string, unknown>;
            for (const [k, v] of Object.entries(nextJson)) {
              if (typeof v === "object" && v && !Array.isArray(v)) {
                existing[k] = {
                  ...((existing[k] as Record<string, unknown>) || {}),
                  ...(v as Record<string, unknown>),
                };
              }
            }
            nextJson = existing;
          } catch {
            fs.copyFileSync(target, `${target}.bak`);
          }
        }
        fs.writeFileSync(target, JSON.stringify(nextJson, null, 2), "utf8");
        db.logAudit(
          null,
          "ide-bridge",
          "ide.sync_config",
          "allowed",
          `${ide.name} -> ${target}`
        );
        res.json({ ok: true, path: target, ide: ide.name });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  return router;
}
