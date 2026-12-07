import express, { type Router } from "express";
import { discoverUserClis } from "../../asp/cliDiscovery.js";
import { discoverUserIdes } from "../../asp/ideDiscovery.js";
import {
  findTemplateOrSkillById,
  getAllTemplates,
  listAgencySkillsLight,
} from "../../db/agencyCatalog.js";
import { CEO_DAILY_TOOLKITS } from "../../integrations/composio.js";
import { asyncHandler, type ApiRouteContext } from "../context.js";

export function createSystemRouter(ctx: ApiRouteContext): Router {
  const { db, meetingEngine, emitEvent } = ctx;
  const router = express.Router();

  router.get("/health", (_req, res) => {
    res.json({ ok: true, service: "dabot-backend", protocol: "ASP/1.0" });
  });

  // ---- Bootstrap State (Multi-Company Scoped) ----
  router.get(
    "/bootstrap",
    asyncHandler(async (req, res) => {
      const [clis, ides] = await Promise.all([
        discoverUserClis(db.listCustomClis()),
        discoverUserIdes(db.getSettings().aspPort || 43110),
      ]);
      const ollamaCli = clis.find(
        (c) => c.command === "ollama" && c.installed && c.supportedModels.length > 0
      );
      if (ollamaCli) {
        const curOllama = db.getProviderSecret("ollama");
        if (curOllama) {
          const merged = Array.from(
            new Set([...ollamaCli.supportedModels, ...curOllama.config.models])
          );
          if (
            merged.length !== curOllama.config.models.length ||
            ollamaCli.supportedModels[0] !== curOllama.config.models[0]
          ) {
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
      const requestedCompany =
        typeof req.query.companyId === "string" ? req.query.companyId : "";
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
        activeCalls: meetingEngine
          .listCalls(activeCompanyId || undefined)
          .filter((c) => c.status !== "ended"),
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
    })
  );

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

    db.logAudit(
      null,
      userName || "user",
      "onboarding.complete",
      "allowed",
      `Created company ${company.name}`
    );
    emitEvent("company.created", company);
    res.status(201).json({ company, bots: createdBots, channel: createdChannel, settings });
  });

  // ---- Settings & Audit ----
  router.get("/settings", (_req, res) => res.json(db.getSettings()));
  router.patch("/settings", (req, res) => res.json(db.updateSettings(req.body)));
  router.get("/audit", (_req, res) => res.json(db.listAuditLogs(100)));

  return router;
}
