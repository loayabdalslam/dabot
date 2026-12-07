import express, { type Router } from "express";
import { v4 as uuid } from "uuid";
import {
  findTemplateOrSkillById,
  getAgencySkillById,
  listAgencySkillsLight,
} from "../../db/agencyCatalog.js";
import { BUILTIN_CORE_SKILLS, searchForecastedPrompts } from "../../engine/builtinSkills.js";
import { asyncHandler, type ApiRouteContext } from "../context.js";

export function createBotCapabilitiesRouter(ctx: ApiRouteContext): Router {
  const { db, computer, scheduler, emitEvent } = ctx;
  const router = express.Router();

  // ---- Memories ----
  router.get("/bots/:botId/memories", (req, res) =>
    res.json(db.listMemories(req.params.botId))
  );
  router.post("/bots/:botId/memories", (req, res) => {
    const item = db.addMemory({
      botId: req.params.botId,
      kind: req.body.kind || "fact",
      content: req.body.content,
      proposedRule: req.body.proposedRule,
      status: req.body.status || "active",
    });
    res.status(201).json(item);
  });
  router.patch("/memories/:id", (req, res) => {
    const status = req.body.status || "active";
    db.updateMemoryStatus(req.params.id, status);
    if (req.body.messageId) {
      db.updateMessageCard(req.body.messageId, { ...req.body.cardPayload, status });
    }
    res.json({ ok: true, status });
  });
  router.delete("/memories/:id", (req, res) => {
    db.deleteMemory(req.params.id);
    res.json({ ok: true });
  });

  // ---- Routines ----
  router.get("/routines", (req, res) => {
    const botId = typeof req.query.botId === "string" ? req.query.botId : undefined;
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(db.listRoutines(botId, botId ? undefined : companyId || undefined));
  });
  router.post("/routines", (req, res) => {
    const rt = db.createRoutine({
      botId: req.body.botId,
      name: req.body.name,
      prompt: req.body.prompt,
      scheduleLabel: req.body.scheduleLabel || "Every hour",
      intervalMinutes: Number(req.body.intervalMinutes || 60),
      triggerType: req.body.triggerType || "cron",
      eventSource: req.body.eventSource,
      enabled: req.body.enabled !== false,
      nextRunAt: new Date(
        Date.now() + Number(req.body.intervalMinutes || 60) * 60_000
      ).toISOString(),
    });
    res.status(201).json(rt);
  });
  router.patch("/routines/:id", (req, res) => {
    const updated = db.updateRoutine(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Routine not found" });
    res.json(updated);
  });
  router.post(
    "/routines/:id/run",
    asyncHandler(async (req, res) => {
      const updated = await scheduler.runRoutineNow(req.params.id);
      if (!updated) return res.status(404).json({ error: "Routine not found" });
      res.json(updated);
    })
  );
  router.delete("/routines/:id", (req, res) => {
    db.deleteRoutine(req.params.id);
    res.json({ ok: true });
  });

  // ---- Taught Workflows ----
  router.get("/bots/:botId/workflows", (req, res) =>
    res.json(db.listWorkflows(req.params.botId))
  );
  router.post(
    "/bots/:botId/workflows/record/start",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      try {
        const r = await computer.startRecording(bot.id, bot.workspaceDir);
        res.json(r);
      } catch (err) {
        res.json({
          recording: true,
          fallback: true,
          note: err instanceof Error ? err.message : String(err),
        });
      }
    })
  );
  router.post("/bots/:botId/workflows/record/stop", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const steps = computer.stopRecording(bot.id);
    const saved = db.createWorkflow({
      botId: bot.id,
      name: req.body.name || `Workflow ${new Date().toLocaleTimeString()}`,
      description: req.body.description || "Recorded on Bot Computer",
      steps: req.body.steps?.length ? req.body.steps : steps,
    });
    res.status(201).json(saved);
  });
  router.post(
    "/workflows/:id/replay",
    asyncHandler(async (req, res) => {
      const allBots = db.listBots();
      let targetWf = null;
      let ownerBot = null;
      for (const b of allBots) {
        const wf = db.listWorkflows(b.id).find((w) => w.id === req.params.id);
        if (wf) {
          targetWf = wf;
          ownerBot = b;
          break;
        }
      }
      if (!targetWf || !ownerBot)
        return res.status(404).json({ error: "Workflow not found" });
      db.markWorkflowRun(targetWf.id);
      for (const st of targetWf.steps) {
        if (st.action === "navigate") {
          await computer
            .navigate(ownerBot.id, ownerBot.workspaceDir, st.target)
            .catch(() => {});
        }
      }
      const msg = db.addMessage({
        targetType: "bot",
        targetId: ownerBot.id,
        senderType: "bot",
        senderId: ownerBot.id,
        senderName: ownerBot.name,
        senderColor: ownerBot.color,
        senderShape: ownerBot.shape,
        content: `Replayed taught workflow **${targetWf.name}** (${targetWf.steps.length} steps).`,
        cardType: "tool_trace",
        cardPayload: {
          tool: "workflow.replay",
          workflowId: targetWf.id,
          steps: targetWf.steps.length,
        },
        mentions: [],
      });
      emitEvent("message.created", msg);
      res.json({ ok: true, message: msg });
    })
  );
  router.delete("/workflows/:id", (req, res) => {
    db.deleteWorkflow(req.params.id);
    res.json({ ok: true });
  });

  // ---- Agency Skills & Marketplace ----
  router.get("/builtin-skills", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const domain = typeof req.query.domain === "string" ? req.query.domain : "All";
    const limit = Math.min(200, Math.max(10, Number(req.query.limit || 60)));
    res.json({
      skills: BUILTIN_CORE_SKILLS,
      prompts: searchForecastedPrompts(q, domain, limit),
    });
  });

  router.get("/skills", (_req, res) => {
    res.json(listAgencySkillsLight());
  });

  router.get("/skills/:id", (req, res) => {
    const skill = getAgencySkillById(req.params.id);
    if (!skill) return res.status(404).json({ error: "Skill not found" });
    res.json(skill);
  });

  router.post("/marketplace/templates/:templateId/install", (req, res) => {
    const tpl = findTemplateOrSkillById(req.params.templateId);
    if (!tpl) return res.status(404).json({ error: "Template not found" });
    const companyId = req.body?.companyId || db.getSettings().activeCompanyId;
    const bot = db.createBot({
      companyId,
      name: tpl.name,
      handle: `${tpl.handle}-${Math.floor(Math.random() * 900 + 100)}`,
      title: tpl.title,
      description: tpl.description,
      category: tpl.category,
      shape: tpl.shape,
      color: tpl.color,
      naturalRules: tpl.naturalRules,
      skillIds: tpl.skillIds || [],
    });
    emitEvent("bot.created", bot);
    res.status(201).json(bot);
  });

  router.post("/plugins/:id/toggle", (req, res) => {
    const plugin = db.listPlugins().find((p) => p.id === req.params.id);
    if (!plugin) return res.status(404).json({ error: "Plugin not found" });
    const updated = {
      ...plugin,
      installed: req.body.installed !== undefined ? Boolean(req.body.installed) : true,
      enabled: req.body.enabled !== undefined ? Boolean(req.body.enabled) : !plugin.enabled,
      commandOrUrl: req.body.commandOrUrl ?? plugin.commandOrUrl,
    };
    db.upsertPlugin(updated);
    res.json(updated);
  });

  router.post("/plugins/custom", (req, res) => {
    const id = `plg-${uuid().slice(0, 8)}`;
    const plugin = {
      id,
      name: String(req.body.name || "Custom MCP Plugin"),
      category: String(req.body.category || "Custom MCP"),
      description: String(req.body.description || "User-configured MCP / CLI integration"),
      iconText: String(req.body.name || "MC").slice(0, 2).toUpperCase(),
      iconColor: "#0A0A0A",
      transport: (req.body.transport || "mcp-stdio") as "mcp-stdio" | "mcp-http" | "cli-bridge",
      commandOrUrl: String(req.body.commandOrUrl || ""),
      installed: true,
      enabled: true,
      config: {},
    };
    db.upsertPlugin(plugin);
    res.status(201).json(plugin);
  });

  // ---- Vault ----
  router.get("/vault", (_req, res) => {
    const companyId = db.getSettings().activeCompanyId;
    res.json(db.listVaultEntries(companyId || undefined));
  });
  router.post("/vault", (req, res) => {
    const entry = db.upsertVaultEntry({
      ...req.body,
      companyId: req.body.companyId || db.getSettings().activeCompanyId,
    });
    db.logAudit(
      null,
      "user",
      "vault.upsert",
      "allowed",
      `Updated session/secret for ${entry.service}`
    );
    res.status(201).json(entry);
  });
  router.delete("/vault/:id", (req, res) => {
    db.deleteVaultEntry(req.params.id);
    res.json({ ok: true });
  });

  return router;
}
