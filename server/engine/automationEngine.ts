import { DabotDatabase } from "../db/database.js";
import type { AutomationRule, AutomationTriggerType, DealStage } from "../types.js";
import { BotOrchestrator } from "./orchestrator.js";

export class AutomationEngine {
  private db: DabotDatabase;
  private orchestrator: BotOrchestrator;
  private emitEvent: (event: string, payload: unknown) => void;

  constructor(
    db: DabotDatabase,
    orchestrator: BotOrchestrator,
    emitEvent: (event: string, payload: unknown) => void
  ) {
    this.db = db;
    this.orchestrator = orchestrator;
    this.emitEvent = emitEvent;
  }

  async fireTrigger(
    companyId: string,
    triggerType: AutomationTriggerType,
    context: Record<string, unknown> = {}
  ) {
    const rules = this.db
      .listAutomations(companyId)
      .filter((r) => r.enabled && r.triggerType === triggerType);

    for (const rule of rules) {
      await this.executeRule(rule, context);
    }
  }

  async executeRule(rule: AutomationRule, context: Record<string, unknown> = {}): Promise<AutomationRule | null> {
    const bot =
      (rule.botId ? this.db.getBot(rule.botId) : null) ||
      this.db.listBots(rule.companyId)[0] ||
      null;

    let statusText = "completed";

    try {
      switch (rule.actionType) {
        case "run_bot_prompt": {
          if (!bot) {
            statusText = "skipped: no bot available";
            break;
          }
          const prompt = String(rule.actionConfig.prompt || rule.description || rule.name);
          const fullPrompt = Object.keys(context).length
            ? `[Automation: ${rule.name}] ${prompt}\nEvent Context: ${JSON.stringify(context)}`
            : `[Automation: ${rule.name}] ${prompt}`;
          const reply = await this.orchestrator.runSingleBotTurn(bot, "bot", bot.id, fullPrompt);
          statusText = `bot replied: ${reply.content.slice(0, 90)}`;
          break;
        }

        case "create_task_for_human": {
          const settings = this.db.getSettings();
          const taskTitle = String(rule.actionConfig.title || `Follow up: ${rule.name}`);
          const task = this.db.createTask({
            companyId: rule.companyId,
            title: taskTitle,
            description: String(rule.actionConfig.description || `Triggered by automation "${rule.name}"`),
            priority: (rule.actionConfig.priority as "low" | "medium" | "high" | "urgent") || "high",
            assignedToType: "human",
            assignedHuman: settings.userName || "Me",
            createdBy: bot?.name || "Automation",
            dueDate: rule.actionConfig.dueDate ? String(rule.actionConfig.dueDate) : null,
          });
          this.emitEvent("task.updated", task);
          statusText = `assigned task to ${task.assignedHuman}`;
          break;
        }

        case "create_task_for_bot": {
          const targetBot =
            (rule.actionConfig.targetBotId ? this.db.getBot(String(rule.actionConfig.targetBotId)) : null) || bot;
          const task = this.db.createTask({
            companyId: rule.companyId,
            title: String(rule.actionConfig.title || rule.name),
            description: String(rule.actionConfig.description || ""),
            priority: (rule.actionConfig.priority as "low" | "medium" | "high" | "urgent") || "medium",
            assignedToType: "bot",
            assignedBotId: targetBot?.id ?? null,
            createdBy: "Automation",
          });
          this.emitEvent("task.updated", task);
          statusText = `created task for ${targetBot?.name || "unassigned"}`;
          break;
        }

        case "send_proactive_message": {
          if (!bot) {
            statusText = "skipped: no bot";
            break;
          }
          const text = String(rule.actionConfig.message || `Automation "${rule.name}" ran.`);
          const msg = this.db.addMessage({
            targetType: "bot",
            targetId: bot.id,
            senderType: "bot",
            senderId: bot.id,
            senderName: bot.name,
            senderColor: bot.color,
            senderShape: bot.shape,
            content: text,
            cardType: "proactive_alert",
            cardPayload: { automationId: rule.id, automationName: rule.name },
            mentions: [],
          });
          this.db.updateBot(bot.id, { unreadCount: (bot.unreadCount || 0) + 1 });
          this.emitEvent("message.created", msg);
          this.emitEvent("bot.proactive", { botId: bot.id, message: msg });
          statusText = "sent proactive message";
          break;
        }

        case "move_deal_stage": {
          const dealId = String(rule.actionConfig.dealId || context.dealId || "");
          const stage = (rule.actionConfig.stage as DealStage) || "qualified";
          if (dealId) {
            this.db.updateDeal(dealId, { stage });
            statusText = `moved deal ${dealId} -> ${stage}`;
          } else {
            statusText = "skipped: no dealId";
          }
          break;
        }
      }
    } catch (err) {
      statusText = `error: ${err instanceof Error ? err.message : String(err)}`;
    }

    const updated = this.db.updateAutomation(rule.id, {
      runCount: rule.runCount + 1,
      lastRunAt: new Date().toISOString(),
      lastStatus: statusText,
    });
    this.db.logAudit(bot?.id ?? null, "automation", `automation.run:${rule.name}`, "completed", statusText);
    this.emitEvent("automation.ran", updated);
    return updated;
  }
}
