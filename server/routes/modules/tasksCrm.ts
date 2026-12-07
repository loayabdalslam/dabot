import express, { type Router } from "express";
import { asyncHandler, type ApiRouteContext } from "../context.js";

export function createTasksCrmRouter(ctx: ApiRouteContext): Router {
  const { db, computer, permissions, orchestrator, automationEngine, emitEvent } = ctx;
  const router = express.Router();

  // ---- Task Management ----
  router.get("/tasks", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(companyId ? db.listTasks(companyId) : []);
  });

  router.post("/tasks", (req, res) => {
    const companyId = req.body.companyId || db.getSettings().activeCompanyId;
    if (!companyId || !req.body.title?.trim()) {
      return res.status(400).json({ error: "companyId and title are required" });
    }
    const task = db.createTask({ ...req.body, companyId });
    db.logAudit(task.assignedBotId, "user", "task.create", "allowed", task.title);
    emitEvent("task.updated", task);
    void automationEngine.fireTrigger(companyId, "task.created", {
      taskId: task.id,
      title: task.title,
      priority: task.priority,
    });
    res.status(201).json(task);
  });

  router.patch("/tasks/:id", (req, res) => {
    const updated = db.updateTask(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Task not found" });
    emitEvent("task.updated", updated);
    if (updated.status === "done" || updated.completionPercent === 100) {
      void automationEngine.fireTrigger(updated.companyId, "task.completed", {
        taskId: updated.id,
        title: updated.title,
      });
    }
    res.json(updated);
  });

  router.delete("/tasks/:id", (req, res) => {
    db.deleteTask(req.params.id);
    res.json({ ok: true });
  });

  router.post(
    "/tasks/:id/run-bot",
    asyncHandler(async (req, res) => {
      const companyId = db.getSettings().activeCompanyId;
      const task = db.listTasks(companyId).find((t) => t.id === req.params.id);
      if (!task) return res.status(404).json({ error: "Task not found" });
      const botId = req.body.botId || task.assignedBotId;
      const bot = botId ? db.getBot(botId) : db.listBots(task.companyId)[0];
      if (!bot) return res.status(400).json({ error: "Assign or create a Bot first to run this task." });

      db.updateTask(task.id, { status: "in_progress", assignedBotId: bot.id });
      const comp = db.getCompany(task.companyId);
      const prompt = `[Task Execution for ${comp?.name || "Company"}]\nTask: ${task.title}\nPriority: ${task.priority}\nDetails: ${task.description || "(none)"}\nPlease execute or prepare the concrete deliverable for this task.`;
      const reply = await orchestrator.runSingleBotTurn(bot, "bot", bot.id, prompt);
      const updated = db.updateTask(task.id, {
        status: "review",
        lastBotOutput: reply.content,
      });
      emitEvent("task.updated", updated);
      res.json({ task: updated, message: reply });
    })
  );

  // ---- Small CRM ----
  router.get("/crm/contacts", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(companyId ? db.listContacts(companyId) : []);
  });

  router.post("/crm/contacts", (req, res) => {
    const companyId = req.body.companyId || db.getSettings().activeCompanyId;
    if (!companyId || !req.body.name?.trim()) {
      return res.status(400).json({ error: "companyId and contact name are required" });
    }
    const contact = db.createContact({ ...req.body, companyId });
    db.addCrmActivity({
      companyId,
      entityType: "contact",
      entityId: contact.id,
      actor: db.getSettings().userName || "User",
      summary: `Added contact ${contact.name}${contact.accountName ? ` (${contact.accountName})` : ""}`,
    });
    void automationEngine.fireTrigger(companyId, "crm.contact_created", {
      contactId: contact.id,
      name: contact.name,
    });
    res.status(201).json(contact);
  });

  router.patch("/crm/contacts/:id", (req, res) => {
    const updated = db.updateContact(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Contact not found" });
    res.json(updated);
  });

  router.delete("/crm/contacts/:id", (req, res) => {
    db.deleteContact(req.params.id);
    res.json({ ok: true });
  });

  router.get("/crm/deals", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(companyId ? db.listDeals(companyId) : []);
  });

  router.post("/crm/deals", (req, res) => {
    const companyId = req.body.companyId || db.getSettings().activeCompanyId;
    if (!companyId || !req.body.title?.trim()) {
      return res.status(400).json({ error: "companyId and deal title are required" });
    }
    const deal = db.createDeal({ ...req.body, companyId });
    db.addCrmActivity({
      companyId,
      entityType: "deal",
      entityId: deal.id,
      actor: db.getSettings().userName || "User",
      summary: `Created deal "${deal.title}" ($${deal.valueUsd.toLocaleString()})`,
    });
    void automationEngine.fireTrigger(companyId, "crm.deal_created", {
      dealId: deal.id,
      title: deal.title,
      valueUsd: deal.valueUsd,
    });
    res.status(201).json(deal);
  });

  router.patch("/crm/deals/:id", (req, res) => {
    const updated = db.updateDeal(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Deal not found" });
    if (req.body.stage) {
      db.addCrmActivity({
        companyId: updated.companyId,
        entityType: "deal",
        entityId: updated.id,
        actor: db.getSettings().userName || "User",
        summary: `Moved deal "${updated.title}" to ${updated.stage}`,
      });
      void automationEngine.fireTrigger(updated.companyId, "crm.deal_stage_changed", {
        dealId: updated.id,
        title: updated.title,
        stage: updated.stage,
      });
    }
    res.json(updated);
  });

  router.delete("/crm/deals/:id", (req, res) => {
    db.deleteDeal(req.params.id);
    res.json({ ok: true });
  });

  router.get("/crm/activities", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(companyId ? db.listCrmActivities(companyId) : []);
  });

  router.post(
    "/crm/deals/:id/ask-bot",
    asyncHandler(async (req, res) => {
      const companyId = db.getSettings().activeCompanyId;
      const deal = db.listDeals(companyId).find((d) => d.id === req.params.id);
      if (!deal) return res.status(404).json({ error: "Deal not found" });
      const bot =
        (req.body.botId ? db.getBot(req.body.botId) : null) ||
        (deal.ownerBotId ? db.getBot(deal.ownerBotId) : null) ||
        db.listBots(deal.companyId)[0];
      if (!bot) return res.status(400).json({ error: "Create or assign a Bot first." });

      const contact = deal.contactId
        ? db.listContacts(deal.companyId).find((c) => c.id === deal.contactId)
        : null;
      const prompt = `[CRM Deal Action]\nDeal: ${deal.title} ($${deal.valueUsd}, Stage: ${deal.stage})\nAccount: ${deal.accountName}\n${
        contact ? `Contact: ${contact.name} (${contact.email})\n` : ""
      }Instruction: ${req.body.instruction || "Research this account and draft a tailored next-step follow-up."}`;
      const reply = await orchestrator.runSingleBotTurn(bot, "bot", bot.id, prompt);
      db.addCrmActivity({
        companyId: deal.companyId,
        entityType: "deal",
        entityId: deal.id,
        actor: bot.name,
        summary: reply.content.slice(0, 140),
      });
      res.json({ message: reply });
    })
  );

  // ---- Approvals ----
  router.get("/approvals", (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(db.listApprovals(status, companyId || undefined));
  });

  router.post(
    "/approvals/:id/resolve",
    asyncHandler(async (req, res) => {
      const decision = req.body.decision === "discarded" ? "discarded" : "approved";
      const resolved = db.resolveApproval(req.params.id, decision);
      if (!resolved) return res.status(404).json({ error: "Approval not found" });
      if (permissions.resolve(resolved.id, decision)) {
        const b = db.getBot(resolved.botId);
        if (b) {
          db.updateBot(b.id, {
            status: "working",
            statusText: decision === "approved" ? "Continuing" : "Skipping",
          });
          emitEvent("bot.status", { botId: b.id, status: "working" });
        }
        emitEvent("approval.resolved", resolved);
        return res.json(resolved);
      }
      const bot = db.getBot(resolved.botId);
      if (bot) {
        db.updateBot(bot.id, { status: "idle", statusText: "" });
        const msg = db.addMessage({
          targetType: "bot",
          targetId: bot.id,
          senderType: "bot",
          senderId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          senderShape: bot.shape,
          content:
            decision === "approved"
              ? `Approved — executing **${resolved.title}** now.`
              : `Discarded **${resolved.title}**. Everything stays queued safely.`,
          cardType: "text",
          cardPayload: { approvalResolved: decision, approvalId: resolved.id },
          mentions: [],
        });
        emitEvent("message.created", msg);
        if (
          decision === "approved" &&
          resolved.actionType === "cli_exec" &&
          resolved.payload.command
        ) {
          const execRes = await computer.runTerminal(
            bot.id,
            bot.workspaceDir,
            String(resolved.payload.command)
          );
          const outMsg = db.addMessage({
            targetType: "bot",
            targetId: bot.id,
            senderType: "bot",
            senderId: bot.id,
            senderName: bot.name,
            senderColor: bot.color,
            senderShape: bot.shape,
            content: `Finished command (exit ${execRes.exitCode}):\n\`\`\`\n${(execRes.stdout || execRes.stderr || "(ok)").slice(0, 1500)}\n\`\`\``,
            cardType: "tool_trace",
            cardPayload: { tool: "computer.terminal", exitCode: execRes.exitCode },
            mentions: [],
          });
          emitEvent("message.created", outMsg);
        }
      }
      emitEvent("approval.resolved", resolved);
      res.json(resolved);
    })
  );

  return router;
}
