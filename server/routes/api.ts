import fs from "node:fs";
import path from "node:path";
import express, { type Router } from "express";
import { v4 as uuid } from "uuid";
import { acpBridge, discoverUserClis, executeCliPromptOrCommand, probeAcpCliModels } from "../asp/cliDiscovery.js";
import { discoverUserIdes } from "../asp/ideDiscovery.js";
import { testProviderConnection } from "../asp/providers.js";
import { getAspManifest, handleAspRpc, probeAspEndpoint } from "../asp/protocol.js";
import { DabotDatabase } from "../db/database.js";
import {
  findTemplateOrSkillById,
  getAgencySkillById,
  getAllTemplates,
  listAgencySkillsLight,
} from "../db/agencyCatalog.js";
import { BotComputerManager } from "../engine/computer.js";
import type { PermissionBroker } from "../engine/permissions.js";
import { AutomationEngine } from "../engine/automationEngine.js";
import { BUILTIN_CORE_SKILLS, searchForecastedPrompts } from "../engine/builtinSkills.js";
import { BotOrchestrator } from "../engine/orchestrator.js";
import { MeetingAndVoiceEngine } from "../engine/meetingEngine.js";
import { ProactiveEngine } from "../engine/proactiveEngine.js";
import { RoutineScheduler } from "../engine/scheduler.js";
import {
  CEO_DAILY_TOOLKITS,
  COMPOSIO_SETUP_DOCS,
  createComposioConnectLink,
  executeComposioTool,
  listComposioConnectedAccounts,
  listComposioToolkits,
  listComposioTools,
} from "../integrations/composio.js";

export function createApiRouter(deps: {
  db: DabotDatabase;
  computer: BotComputerManager;
  permissions: PermissionBroker;
  orchestrator: BotOrchestrator;
  scheduler: RoutineScheduler;
  automationEngine: AutomationEngine;
  proactiveEngine: ProactiveEngine;
  meetingEngine: MeetingAndVoiceEngine;
  emitEvent: (event: string, payload: unknown) => void;
}): Router {
  const {
    db,
    computer,
    permissions,
    orchestrator,
    scheduler,
    automationEngine,
    proactiveEngine,
    meetingEngine,
    emitEvent,
  } = deps;
  const router = express.Router();

  router.get("/health", (_req, res) => {
    res.json({ ok: true, service: "dabot-backend", protocol: "ASP/1.0" });
  });

  // ---- Bootstrap State (Multi-Company Scoped) ----
  router.get("/bootstrap", async (req, res) => {
    const [clis, ides] = await Promise.all([
      discoverUserClis(db.listCustomClis()),
      discoverUserIdes(db.getSettings().aspPort || 43110),
    ]);
    const ollamaCli = clis.find((c) => c.command === "ollama" && c.installed && c.supportedModels.length > 0);
    if (ollamaCli) {
      const curOllama = db.getProviderSecret("ollama");
      if (curOllama) {
        const merged = Array.from(new Set([...ollamaCli.supportedModels, ...curOllama.config.models]));
        if (merged.length !== curOllama.config.models.length || ollamaCli.supportedModels[0] !== curOllama.config.models[0]) {
          db.upsertProvider({
            ...curOllama.config,
            defaultModel: ollamaCli.supportedModels[0] || curOllama.config.defaultModel,
            models: merged,
          });
        }
      }
    }

    const companies = db.listCompanies();
    let settings = db.getSettings();
    const requestedCompany = typeof req.query.companyId === "string" ? req.query.companyId : "";
    let activeCompanyId = requestedCompany || settings.activeCompanyId;
    if (!companies.some((c) => c.id === activeCompanyId)) {
      activeCompanyId = companies[0]?.id || "";
      if (activeCompanyId !== settings.activeCompanyId) {
        settings = db.updateSettings({ activeCompanyId });
      }
    }

    const composioSec = db.getComposioSecret();

    res.json({
      companies,
      activeCompanyId,
      bots: activeCompanyId ? db.listBots(activeCompanyId) : [],
      lastMessages: db.getLastMessagePerBot(),
      channels: activeCompanyId ? db.listChannels(activeCompanyId) : [],
      approvals: activeCompanyId ? db.listApprovals(undefined, activeCompanyId) : [],
      routines: activeCompanyId ? db.listRoutines(undefined, activeCompanyId) : [],
      tasks: activeCompanyId ? db.listTasks(activeCompanyId) : [],
      automations: activeCompanyId ? db.listAutomations(activeCompanyId) : [],
      crmContacts: activeCompanyId ? db.listContacts(activeCompanyId) : [],
      crmDeals: activeCompanyId ? db.listDeals(activeCompanyId) : [],
      crmActivities: activeCompanyId ? db.listCrmActivities(activeCompanyId) : [],
      providers: db.listProviders(),
      clis,
      ides,
      aspEndpoints: db.listAspEndpoints(),
      plugins: db.listPlugins(),
      templates: getAllTemplates(),
      skills: listAgencySkillsLight(),
      vaultEntries: activeCompanyId ? db.listVaultEntries(activeCompanyId) : [],
      meetings: activeCompanyId ? db.listMeetings(activeCompanyId) : [],
      activeCalls: meetingEngine.listCalls(activeCompanyId || undefined).filter((c) => c.status !== "ended"),
      composioStatus: {
        configured: Boolean(composioSec.apiKey),
        apiKeyMasked: composioSec.apiKeyMasked,
        userIdPrefix: composioSec.userIdPrefix,
        endpoint: "https://backend.composio.dev/api/v3.1",
        connectedAccountsCount: 0,
      },
      ceoToolkits: CEO_DAILY_TOOLKITS,
      settings,
      auditLogs: db.listAuditLogs(60),
    });
  });

  // ---- Onboarding Wizard ----
  router.post("/onboarding/complete", (req, res) => {
    const {
      userName,
      userEmail,
      language,
      companyName,
      industry,
      website,
      companyColor,
      companyDescription,
      starterTemplateIds,
      customBot,
      autoBuildCompany,
      providerId,
      apiKey,
      cliId,
    } = req.body as {
      userName?: string;
      userEmail?: string;
      language?: "en" | "ar";
      companyName: string;
      industry?: string;
      website?: string;
      companyColor?: string;
      companyDescription?: string;
      starterTemplateIds?: string[];
      customBot?: { name: string; title: string; description?: string; skillIds?: string[] };
      autoBuildCompany?: boolean;
      providerId?: string;
      apiKey?: string;
      cliId?: string | null;
    };

    if (!companyName?.trim()) {
      return res.status(400).json({ error: "Company name is required" });
    }

    const company = db.createCompany({
      name: companyName.trim(),
      industry: industry?.trim() || "",
      website: website?.trim() || "",
      color: companyColor || "#0A0A0A",
      description: companyDescription?.trim() || "",
    });

    if (providerId && apiKey?.trim()) {
      const existing = db.getProviderSecret(providerId);
      if (existing) {
        db.upsertProvider({
          ...existing.config,
          apiKey: apiKey.trim(),
          isDefault: true,
        });
      }
    }

    const chosenProvId = providerId || "local-demo";
    const provConfig = db.getProviderSecret(chosenProvId)?.config;

    const createdBots: ReturnType<typeof db.createBot>[] = [];
    if (Array.isArray(starterTemplateIds)) {
      for (let i = 0; i < starterTemplateIds.length; i++) {
        const tpl = findTemplateOrSkillById(starterTemplateIds[i]);
        if (!tpl) continue;
        const bot = db.createBot({
          companyId: company.id,
          name: tpl.name,
          handle: `${tpl.handle}-${Math.floor(Math.random() * 900 + 100)}`,
          title: tpl.title,
          description: tpl.description,
          category: tpl.category,
          shape: tpl.shape,
          color: tpl.color,
          pinned: i < 4,
          providerId: chosenProvId,
          model: provConfig?.defaultModel || "dabot-auto",
          cliId: chosenProvId === "asp-cli" ? cliId || null : null,
          naturalRules: tpl.naturalRules,
          skillIds: tpl.skillIds || [],
        });
        createdBots.push(bot);
      }
    }

    if (customBot?.name?.trim()) {
      const bot = db.createBot({
        companyId: company.id,
        name: customBot.name.trim(),
        title: customBot.title?.trim() || "AI Teammate",
        description: customBot.description?.trim() || `Helps ${company.name} get work done.`,
        pinned: createdBots.length < 4,
        providerId: chosenProvId,
        model: provConfig?.defaultModel || "dabot-auto",
        cliId: chosenProvId === "asp-cli" ? cliId || null : null,
        skillIds: Array.isArray(customBot.skillIds) ? customBot.skillIds : [],
      });
      createdBots.push(bot);
    }

    let createdChannel = null;
    if (autoBuildCompany && createdBots.length > 0) {
      const isArabic = language === "ar";
      createdChannel = db.createChannel({
        companyId: company.id,
        name: isArabic ? "غرفة-العمليات" : "hq-war-room",
        topic: isArabic
          ? `غرفة القيادة المشتركة لفريق ${company.name}`
          : `Shared command room for ${company.name} AI teammates`,
        botIds: createdBots.map((b) => b.id),
      });

      const leadBot = createdBots[0];
      const teamList = createdBots.map((b) => `• **${b.name}** (${b.category})`).join("\n");
      db.addMessage({
        targetType: "channel",
        targetId: createdChannel.id,
        senderType: "bot",
        senderId: leadBot.id,
        senderName: leadBot.name,
        senderColor: leadBot.color,
        senderShape: leadBot.shape,
        cardType: "text",
        cardPayload: null,
        mentions: [],
        content: isArabic
          ? `أهلاً ${userName?.trim() || "بك"}! تم تأسيس مساحة عمل **${company.name}** بنجاح وتجهيز فريقك:\n${teamList}\n\nأضفنا لك 3 مهام مبدئية للانطلاق. اكتب هنا أي هدف وسيبدأ الفريق بالعمل فوراً!`
          : `Welcome ${userName?.trim() || "aboard"}! **${company.name}** HQ is live and your AI team is assembled:\n${teamList}\n\nWe've queued 3 kickoff tasks to get started. Drop any goal here and we'll coordinate!`,
      });

      db.addMessage({
        targetType: "bot",
        targetId: leadBot.id,
        senderType: "bot",
        senderId: leadBot.id,
        senderName: leadBot.name,
        senderColor: leadBot.color,
        senderShape: leadBot.shape,
        cardType: "text",
        cardPayload: null,
        mentions: [],
        content: isArabic
          ? `مرحباً! أنا **${leadBot.name}** في فريق **${company.name}**. جاهز لبدء العمل معك — قل لي أول أولوية عندك اليوم.`
          : `Hi! I'm **${leadBot.name}** at **${company.name}**. Ready to execute — what's our top priority today?`,
      });

      const kickoffTitles = isArabic
        ? [
            `وضع خطة إطلاق ${company.name} لأول 30 يوم`,
            `تحديد الجمهور المستهدف وبناء قائمة العملاء الأولى`,
            `مراجعة مهارات الفريق وتوصيل الأدوات اللازمة`,
          ]
        : [
            `Draft ${company.name} 30-day execution roadmap`,
            `Define ICP & build initial target pipeline`,
            `Review team skills & connect workspace tools`,
          ];

      kickoffTitles.forEach((title, idx) => {
        const assignee = createdBots[idx % createdBots.length];
        db.createTask({
          companyId: company.id,
          title,
          description: isArabic
            ? `مهمة تأسيسية تم إنشاؤها تلقائياً عند بناء شركة ${company.name}.`
            : `Auto-generated kickoff task for ${company.name}.`,
          priority: idx === 0 ? "high" : "medium",
          status: "todo",
          assignedBotId: assignee.id,
          assignedToType: "bot",
          createdBy: "system",
        });
      });
    }

    const settings = db.updateSettings({
      ...(userName !== undefined ? { userName: userName.trim() } : {}),
      ...(userEmail !== undefined ? { userEmail: userEmail.trim() } : {}),
      ...(language ? { language } : {}),
      activeCompanyId: company.id,
      onboardingCompleted: true,
    });

    db.logAudit(null, userName || "user", "onboarding.complete", "allowed", `Created company ${company.name}`);
    emitEvent("company.created", company);
    res.status(201).json({ company, bots: createdBots, channel: createdChannel, settings });
  });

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
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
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
      workflows: workflows.map((w) => ({ name: w.name, description: w.description, steps: w.steps })),
      routines: routines.map((r) => ({ name: r.name, scheduleLabel: r.scheduleLabel, prompt: r.prompt })),
      note: "Personal credentials, vault secrets, and browser sessions are stripped automatically.",
    });
  });

  // ---- Channels (Group Chats) ----
  router.get("/channels", (req, res) => {
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
    res.json(db.listChannels(companyId || undefined));
  });
  router.post("/channels", (req, res) => {
    const ch = db.createChannel({ ...req.body, companyId: req.body.companyId || db.getSettings().activeCompanyId });
    emitEvent("channel.created", ch);
    res.status(201).json(ch);
    // Agents that are in the group from the start introduce themselves and begin working toward its goal.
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
  router.post("/channels/:id/discuss", async (req, res) => {
    try {
      const topic = String(req.body?.topic || "Coordinate priorities, assign tasks, and agree on next steps.");
      const rounds = Number(req.body?.rounds || 1);
      const replies = await orchestrator.runGroupRoundtable(req.params.id, topic, rounds);
      res.json({ replies });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ---- Messages ----
  router.get("/messages/:targetType/:targetId", (req, res) => {
    const tt = req.params.targetType === "channel" ? "channel" : "bot";
    res.json(db.listMessages(tt, req.params.targetId));
  });

  router.post("/messages/:targetType/:targetId", async (req, res) => {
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
  });

  // ---- Task Management ----
  router.get("/tasks", (req, res) => {
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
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
    void automationEngine.fireTrigger(companyId, "task.created", { taskId: task.id, title: task.title, priority: task.priority });
    res.status(201).json(task);
  });

  router.patch("/tasks/:id", (req, res) => {
    const updated = db.updateTask(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Task not found" });
    emitEvent("task.updated", updated);
    if (updated.status === "done" || updated.completionPercent === 100) {
      void automationEngine.fireTrigger(updated.companyId, "task.completed", { taskId: updated.id, title: updated.title });
    }
    res.json(updated);
  });

  router.delete("/tasks/:id", (req, res) => {
    db.deleteTask(req.params.id);
    res.json({ ok: true });
  });

  router.post("/tasks/:id/run-bot", async (req, res) => {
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
  });

  // ---- Small CRM ----
  router.get("/crm/contacts", (req, res) => {
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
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
    void automationEngine.fireTrigger(companyId, "crm.contact_created", { contactId: contact.id, name: contact.name });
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
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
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
    void automationEngine.fireTrigger(companyId, "crm.deal_created", { dealId: deal.id, title: deal.title, valueUsd: deal.valueUsd });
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
      void automationEngine.fireTrigger(updated.companyId, "crm.deal_stage_changed", { dealId: updated.id, title: updated.title, stage: updated.stage });
    }
    res.json(updated);
  });

  router.delete("/crm/deals/:id", (req, res) => {
    db.deleteDeal(req.params.id);
    res.json({ ok: true });
  });

  router.get("/crm/activities", (req, res) => {
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
    res.json(companyId ? db.listCrmActivities(companyId) : []);
  });

  router.post("/crm/deals/:id/ask-bot", async (req, res) => {
    const companyId = db.getSettings().activeCompanyId;
    const deal = db.listDeals(companyId).find((d) => d.id === req.params.id);
    if (!deal) return res.status(404).json({ error: "Deal not found" });
    const bot = (req.body.botId ? db.getBot(req.body.botId) : null) || (deal.ownerBotId ? db.getBot(deal.ownerBotId) : null) || db.listBots(deal.companyId)[0];
    if (!bot) return res.status(400).json({ error: "Create or assign a Bot first." });

    const contact = deal.contactId ? db.listContacts(deal.companyId).find((c) => c.id === deal.contactId) : null;
    const prompt = `[CRM Deal Action]\nDeal: ${deal.title} ($${deal.valueUsd}, Stage: ${deal.stage})\nAccount: ${deal.accountName}\n${contact ? `Contact: ${contact.name} (${contact.email})\n` : ""}Instruction: ${req.body.instruction || "Research this account and draft a tailored next-step follow-up."}`;
    const reply = await orchestrator.runSingleBotTurn(bot, "bot", bot.id, prompt);
    db.addCrmActivity({
      companyId: deal.companyId,
      entityType: "deal",
      entityId: deal.id,
      actor: bot.name,
      summary: reply.content.slice(0, 140),
    });
    res.json({ message: reply });
  });

  // ---- Approvals ----
  router.get("/approvals", (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
    res.json(db.listApprovals(status, companyId || undefined));
  });

  router.post("/approvals/:id/resolve", async (req, res) => {
    const decision = req.body.decision === "discarded" ? "discarded" : "approved";
    const resolved = db.resolveApproval(req.params.id, decision);
    if (!resolved) return res.status(404).json({ error: "Approval not found" });
    // A live run is waiting on this permission: it continues (or skips) inside the same streamed message.
    if (permissions.resolve(resolved.id, decision)) {
      const b = db.getBot(resolved.botId);
      if (b) {
        db.updateBot(b.id, { status: "working", statusText: decision === "approved" ? "Continuing" : "Skipping" });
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
      if (decision === "approved" && resolved.actionType === "cli_exec" && resolved.payload.command) {
        const execRes = await computer.runTerminal(bot.id, bot.workspaceDir, String(resolved.payload.command));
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
  });

  // ---- Memories ----
  router.get("/bots/:botId/memories", (req, res) => res.json(db.listMemories(req.params.botId)));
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
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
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
      nextRunAt: new Date(Date.now() + Number(req.body.intervalMinutes || 60) * 60_000).toISOString(),
    });
    res.status(201).json(rt);
  });
  router.patch("/routines/:id", (req, res) => {
    const updated = db.updateRoutine(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Routine not found" });
    res.json(updated);
  });
  router.post("/routines/:id/run", async (req, res) => {
    const updated = await scheduler.runRoutineNow(req.params.id);
    if (!updated) return res.status(404).json({ error: "Routine not found" });
    res.json(updated);
  });
  router.delete("/routines/:id", (req, res) => {
    db.deleteRoutine(req.params.id);
    res.json({ ok: true });
  });

  // ---- Taught Workflows ----
  router.get("/bots/:botId/workflows", (req, res) => res.json(db.listWorkflows(req.params.botId)));
  router.post("/bots/:botId/workflows/record/start", async (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    try {
      const r = await computer.startRecording(bot.id, bot.workspaceDir);
      res.json(r);
    } catch (err) {
      res.json({ recording: true, fallback: true, note: err instanceof Error ? err.message : String(err) });
    }
  });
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
  router.post("/workflows/:id/replay", async (req, res) => {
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
    if (!targetWf || !ownerBot) return res.status(404).json({ error: "Workflow not found" });
    db.markWorkflowRun(targetWf.id);
    for (const st of targetWf.steps) {
      if (st.action === "navigate") {
        await computer.navigate(ownerBot.id, ownerBot.workspaceDir, st.target).catch(() => {});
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
      cardPayload: { tool: "workflow.replay", workflowId: targetWf.id, steps: targetWf.steps.length },
      mentions: [],
    });
    emitEvent("message.created", msg);
    res.json({ ok: true, message: msg });
  });
  router.delete("/workflows/:id", (req, res) => {
    db.deleteWorkflow(req.params.id);
    res.json({ ok: true });
  });

  // ---- Bot Computer ----
  router.get("/bots/:botId/computer/files", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const rel = typeof req.query.path === "string" ? req.query.path : "";
    res.json(computer.listFiles(bot.workspaceDir, rel));
  });
  router.get("/bots/:botId/computer/file", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const rel = String(req.query.path || "");
    try {
      res.json({ path: rel, content: computer.readFile(bot.workspaceDir, rel) });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/bots/:botId/computer/file", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const entry = computer.writeFile(bot.workspaceDir, String(req.body.path), String(req.body.content || ""));
    res.json(entry);
  });
  router.delete("/bots/:botId/computer/file", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    computer.deleteFile(bot.workspaceDir, String(req.query.path || ""));
    res.json({ ok: true });
  });
  router.post("/bots/:botId/computer/terminal", async (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const out = await computer.runTerminal(bot.id, bot.workspaceDir, String(req.body.command || ""));
    db.logAudit(bot.id, "user", "computer.terminal", "allowed", String(req.body.command || ""));
    res.json(out);
  });
  router.get("/bots/:botId/computer/browser", async (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    try {
      res.json(await computer.getSnapshotFrame(bot.id, bot.workspaceDir));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/bots/:botId/computer/browser/navigate", async (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    try {
      res.json(await computer.navigate(bot.id, bot.workspaceDir, String(req.body.url || "")));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/bots/:botId/computer/browser/click", async (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    try {
      res.json(await computer.clickAt(bot.id, bot.workspaceDir, Number(req.body.x), Number(req.body.y)));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/bots/:botId/computer/browser/type", async (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    try {
      res.json(await computer.typeText(bot.id, bot.workspaceDir, String(req.body.text || ""), Boolean(req.body.pressEnter)));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/bots/:botId/computer/browser/scroll", async (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    try {
      res.json(await computer.scroll(bot.id, bot.workspaceDir, Number(req.body.deltaY || 300)));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ---- Ego Lite Agentic Browser Live Preview & Control ----
  router.get("/ego-lite/status", (_req, res) => {
    res.json(computer.egoLite.getStatus());
  });

  router.get("/ego-lite/frame", async (req, res) => {
    const botId = String(req.query.botId || "shared");
    try {
      if (computer.egoLite.isAvailable()) {
        res.json(await computer.egoLite.getFrame(botId));
      } else {
        const bot = db.getBot(botId);
        const wsDir = bot?.workspaceDir || path.join(db.dataDir, "workspaces", "shared");
        res.json(await computer.getSnapshotFrame(botId, wsDir));
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/ego-lite/navigate", async (req, res) => {
    const botId = String(req.body.botId || "shared");
    const url = String(req.body.url || "https://example.com");
    try {
      if (computer.egoLite.isAvailable()) {
        res.json(await computer.egoLite.navigate(botId, url));
      } else {
        const bot = db.getBot(botId);
        const wsDir = bot?.workspaceDir || path.join(db.dataDir, "workspaces", "shared");
        res.json(await computer.navigate(botId, wsDir, url));
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/ego-lite/click", async (req, res) => {
    const botId = String(req.body.botId || "shared");
    try {
      if (computer.egoLite.isAvailable()) {
        if (typeof req.body.text === "string" && req.body.text.trim()) {
          res.json(await computer.egoLite.clickText(botId, req.body.text.trim()));
        } else {
          res.json(await computer.egoLite.clickAt(botId, Number(req.body.x || 0), Number(req.body.y || 0)));
        }
      } else {
        const bot = db.getBot(botId);
        const wsDir = bot?.workspaceDir || path.join(db.dataDir, "workspaces", "shared");
        res.json(await computer.clickAt(botId, wsDir, Number(req.body.x || 0), Number(req.body.y || 0)));
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/ego-lite/type", async (req, res) => {
    const botId = String(req.body.botId || "shared");
    try {
      if (computer.egoLite.isAvailable()) {
        res.json(
          await computer.egoLite.typeText(
            botId,
            String(req.body.text || ""),
            Boolean(req.body.pressEnter),
            typeof req.body.target === "string" ? req.body.target : undefined
          )
        );
      } else {
        const bot = db.getBot(botId);
        const wsDir = bot?.workspaceDir || path.join(db.dataDir, "workspaces", "shared");
        res.json(await computer.typeText(botId, wsDir, String(req.body.text || ""), Boolean(req.body.pressEnter)));
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/ego-lite/scroll", async (req, res) => {
    const botId = String(req.body.botId || "shared");
    try {
      if (computer.egoLite.isAvailable()) {
        res.json(await computer.egoLite.scroll(botId, Number(req.body.deltaY || 400)));
      } else {
        const bot = db.getBot(botId);
        const wsDir = bot?.workspaceDir || path.join(db.dataDir, "workspaces", "shared");
        res.json(await computer.scroll(botId, wsDir, Number(req.body.deltaY || 400)));
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/ego-lite/snapshot", async (req, res) => {
    const botId = String(req.body.botId || "shared");
    try {
      if (!computer.egoLite.isAvailable()) {
        return res.status(400).json({ error: "Ego Lite binary is not installed" });
      }
      res.json(await computer.egoLite.snapshot(botId));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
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
    const entry = db.upsertVaultEntry({ ...req.body, companyId: req.body.companyId || db.getSettings().activeCompanyId });
    db.logAudit(null, "user", "vault.upsert", "allowed", `Updated session/secret for ${entry.service}`);
    res.status(201).json(entry);
  });
  router.delete("/vault/:id", (req, res) => {
    db.deleteVaultEntry(req.params.id);
    res.json({ ok: true });
  });

  // ---- Meetings & Browser Listening & Voice Calls ----
  router.get("/meetings", (_req, res) => {
    const companyId = db.getSettings().activeCompanyId;
    res.json(db.listMeetings(companyId || undefined));
  });
  router.post("/meetings", async (req, res) => {
    const meetingUrl = String(req.body.meetingUrl || "").trim();
    const detectedPlatform = /zoom\.us/i.test(meetingUrl)
      ? "Zoom"
      : /meet\.google\.com/i.test(meetingUrl)
      ? "Google Meet"
      : /teams\.microsoft|teams\.live/i.test(meetingUrl)
      ? "Microsoft Teams"
      : req.body.platform || "Google Meet";

    const m = {
      id: `mtg-${uuid().slice(0, 8)}`,
      companyId: req.body.companyId || db.getSettings().activeCompanyId || "",
      title: String(req.body.title || (meetingUrl ? `${detectedPlatform} Room` : "Team Sync")),
      platform: detectedPlatform,
      meetingUrl,
      browserListening: false,
      botIds: req.body.botIds || [],
      status: "live" as const,
      transcript: [],
      actionItems: [],
      startedAt: new Date().toISOString(),
      endedAt: null,
    };
    db.saveMeeting(m);

    if (meetingUrl && req.body.joinViaBrowser !== false) {
      try {
        const joined = await meetingEngine.joinMeetingViaBrowser(m, meetingUrl);
        return res.status(201).json(joined.meeting);
      } catch (err) {
        return res.status(201).json({ ...m, joinError: err instanceof Error ? err.message : String(err) });
      }
    }

    res.status(201).json(m);
  });

  router.post("/meetings/:id/join-browser", async (req, res) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: "Meeting not found" });
    const url = String(req.body.url || m.meetingUrl || "").trim();
    if (!url) return res.status(400).json({ error: "Meeting URL required (Zoom / Google Meet / Teams)" });
    try {
      const joined = await meetingEngine.joinMeetingViaBrowser(m, url);
      res.json(joined);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.get("/meetings/:id/browser-frame", async (req, res) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: "Meeting not found" });
    try {
      const frame = await meetingEngine.getMeetingBrowserFrame(m);
      res.json(frame || { url: m.meetingUrl || "", title: m.title, imageDataUrl: "" });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post("/meetings/:id/toggle-listen", (req, res) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: "Meeting not found" });
    m.browserListening = req.body.enabled !== undefined ? Boolean(req.body.enabled) : !m.browserListening;
    db.saveMeeting(m);
    emitEvent("meeting.updated", m);
    res.json(m);
  });

  router.post("/meetings/:id/utterance", async (req, res) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: "Meeting not found" });
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    m.transcript.push({
      id: `tr-${uuid().slice(0, 6)}`,
      speaker: req.body.speaker || db.getSettings().userName || "You",
      isBot: false,
      text: String(req.body.text || ""),
      timestamp: nowTime,
    });
    const bots = db.listBots(m.companyId || undefined).filter((b) => m.botIds.includes(b.id));
    if (bots.length > 0 && req.body.askBots !== false) {
      const lead = bots[0];
      const reply = await orchestrator.runSingleBotTurn(
        lead,
        "bot",
        lead.id,
        `[Live Meeting "${m.title}" on ${m.platform}] ${req.body.speaker || "User"} said: "${req.body.text}". Reply concisely in 1-2 spoken sentences and propose any follow-up.`
      );
      m.transcript.push({
        id: `tr-${uuid().slice(0, 6)}`,
        speaker: lead.name,
        isBot: true,
        text: reply.content,
        timestamp: nowTime,
      });
      if (/follow|draft|send|schedule|update|prep|check|task|مهمة|ابعث|جهز/i.test(String(req.body.text))) {
        m.actionItems.push({
          id: `act-${uuid().slice(0, 6)}`,
          title: String(req.body.text).slice(0, 80),
          assignedBotId: lead.id,
          status: "queued",
        });
      }
    }
    db.saveMeeting(m);
    emitEvent("meeting.updated", m);
    res.json(m);
  });

  router.post("/meetings/:id/end", (req, res) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: "Meeting not found" });
    m.status = "ended";
    m.browserListening = false;
    m.endedAt = new Date().toISOString();
    db.saveMeeting(m);
    for (const bid of m.botIds) {
      db.updateBot(bid, { status: "idle", statusText: "" });
    }
    emitEvent("meeting.updated", m);
    res.json(m);
  });

  // ---- Two-Way Bot Voice Calls ----

  router.get("/calls", (req, res) => {
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
    res.json(meetingEngine.listCalls(companyId || undefined));
  });
  router.post("/bots/:id/call", async (req, res) => {
    const bot = db.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    try {
      const call = await meetingEngine.startCall(bot, {
        reason: req.body?.reason,
        initiatedBy: req.body?.initiatedBy || "bot",
      });
      res.status(201).json(call);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/calls/:id/accept", (req, res) => {
    try {
      res.json(meetingEngine.acceptCall(req.params.id));
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/calls/:id/message", async (req, res) => {
    try {
      const text = String(req.body?.text || "").trim();
      if (!text) return res.status(400).json({ error: "Voice text required" });
      res.json(await meetingEngine.sendCallTurn(req.params.id, text));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/calls/:id/end", (req, res) => {
    try {
      res.json(meetingEngine.endCall(req.params.id));
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ---- Providers, Live Model Sync, User CLIs & ASP Protocol Hub ----
  router.get("/providers", (_req, res) => res.json(db.listProviders()));
  router.post("/providers", (req, res) => {
    db.upsertProvider(req.body);
    res.json(db.listProviders());
  });
  router.post("/providers/:id/test", async (req, res) => {
    const secret = db.getProviderSecret(req.params.id);
    if (!secret) return res.status(404).json({ error: "Provider not found" });
    const result = await testProviderConnection(secret.config, secret.apiKey);
    if (result.ok && result.discoveredModels?.length) {
      const merged = Array.from(new Set([...result.discoveredModels, ...secret.config.models]));
      db.upsertProvider({ ...secret.config, models: merged });
    }
    res.json(result);
  });
  router.post("/providers/:id/sync-models", async (req, res) => {
    const secret = db.getProviderSecret(req.params.id);
    if (!secret) return res.status(404).json({ error: "Provider not found" });
    const result = await testProviderConnection(secret.config, secret.apiKey);
    if (result.ok && result.discoveredModels?.length) {
      const merged = Array.from(new Set([...result.discoveredModels, ...secret.config.models]));
      db.upsertProvider({ ...secret.config, models: merged });
    }
    res.json({ ...result, providers: db.listProviders() });
  });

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
    db.logAudit(null, "composio", "composio.config", "allowed", "Updated Composio API configuration");
    res.json({
      configured: Boolean(sec.apiKey),
      apiKeyMasked: sec.apiKeyMasked,
      userIdPrefix: sec.userIdPrefix,
      endpoint: "https://backend.composio.dev/api/v3.1",
    });
  });
  router.get("/composio/toolkits", async (req, res) => {
    const sec = db.getComposioSecret();
    const search = typeof req.query.search === "string" ? req.query.search : "";
    const category = typeof req.query.category === "string" ? req.query.category : "";
    if (!sec.apiKey) {
      return res.json({ source: "curated-ceo-catalog", items: CEO_DAILY_TOOLKITS });
    }
    try {
      const remote = await listComposioToolkits(sec.apiKey, search, category);
      res.json({ source: "composio-live", items: remote.items || [], ceoToolkits: CEO_DAILY_TOOLKITS });
    } catch (err) {
      res.json({
        source: "curated-fallback",
        error: err instanceof Error ? err.message : String(err),
        items: CEO_DAILY_TOOLKITS,
      });
    }
  });
  router.get("/composio/connections", async (_req, res) => {
    const sec = db.getComposioSecret();
    if (!sec.apiKey) return res.json({ items: [] });
    const companyId = db.getSettings().activeCompanyId || "default";
    try {
      res.json(await listComposioConnectedAccounts(sec.apiKey, `${sec.userIdPrefix}_${companyId}`));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.get("/composio/tools", async (req, res) => {
    const sec = db.getComposioSecret();
    if (!sec.apiKey) return res.status(400).json({ error: "Configure Composio API Key first." });
    try {
      const toolkitSlug = typeof req.query.toolkitSlug === "string" ? req.query.toolkitSlug : "";
      const search = typeof req.query.search === "string" ? req.query.search : "";
      res.json(await listComposioTools(sec.apiKey, toolkitSlug, search));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/composio/connect-link", async (req, res) => {
    const sec = db.getComposioSecret();
    if (!sec.apiKey) return res.status(400).json({ error: "Configure Composio API Key first." });
    const toolkitSlug = String(req.body?.toolkitSlug || "").trim();
    if (!toolkitSlug) return res.status(400).json({ error: "toolkitSlug is required" });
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
  });
  router.post("/composio/execute", async (req, res) => {
    const sec = db.getComposioSecret();
    if (!sec.apiKey) return res.status(400).json({ error: "Configure Composio API Key first." });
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
      db.logAudit(null, "composio", `composio.${toolSlug}`, "allowed", JSON.stringify(req.body?.arguments || {}).slice(0, 120));
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.get("/asp/clis", async (_req, res) => res.json(await discoverUserClis(db.listCustomClis())));
  router.post("/asp/clis/:id/probe", async (req, res) => {
    const clis = await discoverUserClis(db.listCustomClis());
    const cli = clis.find((c) => c.id === req.params.id);
    if (!cli || !cli.installed) return res.status(404).json({ error: "CLI not found or not installed" });
    try {
      const models = await probeAcpCliModels(cli);
      res.json({ id: cli.id, models });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/asp/clis/custom", async (req, res) => {
    db.addCustomCli(req.body);
    res.json(await discoverUserClis(db.listCustomClis()));
  });
  router.delete("/asp/clis/custom/:id", async (req, res) => {
    db.deleteCustomCli(req.params.id);
    res.json(await discoverUserClis(db.listCustomClis()));
  });
  router.post("/asp/clis/exec", async (req, res) => {
    const clis = await discoverUserClis(db.listCustomClis());
    const cli = clis.find((c) => c.id === req.body.cliId || c.command === req.body.cliId);
    if (!cli || !cli.installed) return res.status(404).json({ error: "CLI not found or not installed" });
    const cwd = req.body.cwd || db.dataDir;
    const settings = db.getSettings();
    const timeoutMs = Number(req.body.timeoutSeconds || settings.defaultTimeoutSeconds || 60) * 1000;
    const result = await executeCliPromptOrCommand(cli, String(req.body.input || ""), cwd, {
      model: req.body.model ? String(req.body.model) : undefined,
      reasoningEffort: req.body.reasoningEffort || settings.defaultReasoningEffort,
      timeoutMs,
    });
    db.logAudit(null, "asp-cli", `cli.exec:${cli.command}`, "allowed", String(req.body.input || "").slice(0, 120));
    res.json(result);
  });

  // ---- Proactive Bots & Unread ----
  router.post("/bots/:id/proactive", async (req, res) => {
    const bot = db.getBot(req.params.id);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const msg = await proactiveEngine.initiateConversation(bot, req.body?.reason);
    res.json({ message: msg });
  });

  router.post("/bots/:id/mark-read", (req, res) => {
    const updated = db.updateBot(req.params.id, { unreadCount: 0 });
    res.json(updated || { ok: true });
  });

  // ---- Automations ----
  router.get("/automations", (req, res) => {
    const companyId = typeof req.query.companyId === "string" ? req.query.companyId : db.getSettings().activeCompanyId;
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
  router.post("/automations/:id/run", async (req, res) => {
    const rule = db.listAutomations().find((a) => a.id === req.params.id);
    if (!rule) return res.status(404).json({ error: "Automation not found" });
    const updated = await automationEngine.executeRule(rule, { manual: true });
    res.json(updated);
  });
  router.delete("/automations/:id", (req, res) => {
    db.deleteAutomation(req.params.id);
    res.json({ ok: true });
  });

  router.get("/asp/endpoints", (_req, res) => res.json(db.listAspEndpoints()));
  router.post("/asp/endpoints", async (req, res) => {
    const saved = db.upsertAspEndpoint(req.body);
    const secret = db.getAspEndpointSecret(saved.id);
    if (secret && req.body.probe !== false) {
      const probe = await probeAspEndpoint(secret.endpoint, secret.authToken);
      db.upsertAspEndpoint({ ...saved, status: probe.status, capabilities: probe.capabilities });
    }
    res.json(db.listAspEndpoints());
  });
  router.delete("/asp/endpoints/:id", (req, res) => {
    db.deleteAspEndpoint(req.params.id);
    res.json({ ok: true });
  });

  router.get("/asp/manifest", (_req, res) => res.json(getAspManifest()));
  router.post("/asp/rpc", async (req, res) => {
    const result = await handleAspRpc(db, req.body, async (botId, prompt) =>
      orchestrator.handleUserMessage({
        targetType: "bot",
        targetId: botId,
        content: prompt,
        senderName: "ASP Client",
      })
    );
    res.json(result);
  });

  // ---- Real ACP (Agent Client Protocol) Server & IDE Bridge ----
  router.get("/acp/manifest", (_req, res) => {
    res.json({
      protocol: "ACP/1.0 (Agent Client Protocol)",
      transport: ["http-jsonrpc", "websocket", "stdio-bridge"],
      methods: ["initialize", "session/new", "session/set_config_option", "session/prompt"],
      bridgeMode: db.getSettings().protocolPreference || "dual",
    });
  });

  router.post("/acp/rpc", async (req, res) => {
    const result = await acpBridge.handleIncomingAcpRpc(db, req.body, async (botId, prompt, overrides) => {
      const reply = await orchestrator.handleUserMessage({
        targetType: "bot",
        targetId: botId,
        content: prompt,
        senderName: "ACP IDE Client",
        overrideModel: overrides?.model,
      });
      return { content: reply.replies[0]?.content || "" };
    });
    res.json(result);
  });

  router.get("/ides", async (_req, res) => {
    res.json(await discoverUserIdes(db.getSettings().aspPort || 43110));
  });

  router.post("/ides/:id/write-config", async (req, res) => {
    const ides = await discoverUserIdes(db.getSettings().aspPort || 43110);
    const ide = ides.find((x) => x.id === req.params.id);
    if (!ide) return res.status(404).json({ error: "IDE not found" });
    try {
      const target = ide.configTargetPath;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      let nextJson: Record<string, unknown> = JSON.parse(ide.sampleConfig) as Record<string, unknown>;
      if (fs.existsSync(target)) {
        try {
          const existing = JSON.parse(fs.readFileSync(target, "utf8")) as Record<string, unknown>;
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
          // Backup non-JSON file before overwriting cleanly
          fs.copyFileSync(target, `${target}.bak`);
        }
      }
      fs.writeFileSync(target, JSON.stringify(nextJson, null, 2), "utf8");
      db.logAudit(null, "ide-bridge", "ide.sync_config", "allowed", `${ide.name} -> ${target}`);
      res.json({ ok: true, path: target, ide: ide.name });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ---- Settings & Audit ----
  router.get("/settings", (_req, res) => res.json(db.getSettings()));
  router.patch("/settings", (req, res) => res.json(db.updateSettings(req.body)));
  router.get("/audit", (_req, res) => res.json(db.listAuditLogs(100)));

  return router;
}
