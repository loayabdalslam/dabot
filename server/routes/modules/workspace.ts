import express, { type Router } from "express";
import { asyncHandler, type ApiRouteContext } from "../context.js";

export function createWorkspaceRouter(ctx: ApiRouteContext): Router {
  const { db, orchestrator, emitEvent } = ctx;
  const router = express.Router();

  // ---- Companies (Multi-Organization) ----
  router.get("/companies", (_req, res) => res.json(db.listCompanies()));
  router.post("/companies", (req, res) => {
    const { name, industry, website, color, description, switchTo } = req.body as {
      name: string;
      industry?: string;
      website?: string;
      color?: string;
      description?: string;
      switchTo?: boolean;
    };
    if (!name?.trim()) return res.status(400).json({ error: "Company name is required" });
    const company = db.createCompany({ name: name.trim(), industry, website, color, description });
    if (switchTo !== false) {
      db.updateSettings({ activeCompanyId: company.id, onboardingCompleted: true });
    }
    db.logAudit(null, "user", "company.create", "allowed", `Created company ${company.name}`);
    emitEvent("company.created", company);
    res.status(201).json(company);
  });

  router.patch("/companies/:id", (req, res) => {
    const updated = db.updateCompany(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Company not found" });
    res.json(updated);
  });

  router.post("/companies/:id/select", (req, res) => {
    const comp = db.getCompany(req.params.id);
    if (!comp) return res.status(404).json({ error: "Company not found" });
    const settings = db.updateSettings({ activeCompanyId: comp.id });
    res.json({ company: comp, settings });
  });

  router.delete("/companies/:id", (req, res) => {
    db.deleteCompany(req.params.id);
    const remaining = db.listCompanies();
    db.updateSettings({
      activeCompanyId: remaining[0]?.id || "",
      onboardingCompleted: remaining.length > 0,
    });
    res.json({ ok: true, remaining });
  });

  // ---- Bots ----
  router.get("/bots", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(db.listBots(companyId || undefined));
  });

  router.post("/bots", (req, res) => {
    const companyId = req.body.companyId || db.getSettings().activeCompanyId;
    const bot = db.createBot({ ...req.body, companyId });
    db.logAudit(bot.id, "user", "bot.create", "allowed", `Created Bot ${bot.name}`);
    emitEvent("bot.created", bot);
    res.status(201).json(bot);
  });

  router.patch("/bots/:id", (req, res) => {
    const updated = db.updateBot(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Bot not found" });
    emitEvent("bot.updated", updated);
    res.json(updated);
  });

  router.delete("/bots/:id", (req, res) => {
    db.deleteBot(req.params.id);
    emitEvent("bot.deleted", { id: req.params.id });
    res.json({ ok: true });
  });

  router.get("/bots/:id/export-template", (req, res) => {
    const bot = db.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const workflows = db.listWorkflows(bot.id);
    const routines = db.listRoutines(bot.id);
    res.json({
      schema: "dabot-template/v1",
      name: bot.name,
      handle: bot.handle,
      title: bot.title,
      description: bot.description,
      category: bot.category,
      shape: bot.shape,
      color: bot.color,
      naturalRules: bot.naturalRules,
      allowList: bot.allowList,
      blockList: bot.blockList,
      workflows: workflows.map((w) => ({
        name: w.name,
        description: w.description,
        steps: w.steps,
      })),
      routines: routines.map((r) => ({
        name: r.name,
        scheduleLabel: r.scheduleLabel,
        prompt: r.prompt,
      })),
      note: "Personal credentials, vault secrets, and browser sessions are stripped automatically.",
    });
  });

  // ---- Channels (Group Chats) ----
  router.get("/channels", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(db.listChannels(companyId || undefined));
  });

  router.post("/channels", (req, res) => {
    const ch = db.createChannel({
      ...req.body,
      companyId: req.body.companyId || db.getSettings().activeCompanyId,
    });
    emitEvent("channel.created", ch);
    res.status(201).json(ch);
    if (ch.botIds.length > 0) orchestrator.onChannelMembersAdded(ch.id, ch.botIds);
  });

  router.patch("/channels/:id", (req, res) => {
    const before = db.getChannel(req.params.id);
    const updated = db.updateChannel(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Group chat not found" });
    emitEvent("channel.updated", updated);
    res.json(updated);
    const added = updated.botIds.filter((id) => !(before?.botIds || []).includes(id));
    if (added.length > 0) orchestrator.onChannelMembersAdded(updated.id, added);
  });

  router.delete("/channels/:id", (req, res) => {
    db.deleteChannel(req.params.id);
    emitEvent("channel.deleted", { id: req.params.id });
    res.json({ ok: true });
  });

  router.post(
    "/channels/:id/discuss",
    asyncHandler(async (req, res) => {
      try {
        const topic = String(
          req.body?.topic || "Coordinate priorities, assign tasks, and agree on next steps."
        );
        const rounds = Number(req.body?.rounds || 1);
        const replies = await orchestrator.runGroupRoundtable(req.params.id, topic, rounds);
        res.json({ replies });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  // ---- Messages ----
  router.get("/messages/:targetType/:targetId", (req, res) => {
    const tt = req.params.targetType === "channel" ? "channel" : "bot";
    res.json(db.listMessages(tt, req.params.targetId));
  });

  router.post(
    "/messages/:targetType/:targetId",
    asyncHandler(async (req, res) => {
      try {
        const targetType = req.params.targetType === "channel" ? "channel" : "bot";
        const { content, providerId, model, cliId } = req.body as {
          content: string;
          providerId?: string;
          model?: string;
          cliId?: string | null;
        };
        if (!content?.trim()) return res.status(400).json({ error: "Message content required" });
        const result = await orchestrator.handleUserMessage({
          targetType,
          targetId: req.params.targetId,
          content,
          senderName: db.getSettings().userName || "You",
          overrideProviderId: providerId,
          overrideModel: model,
          overrideCliId: cliId,
        });
        res.json(result);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  return router;
}
