import { DabotDatabase } from "../db/database.js";
import type { Bot, Message } from "../types.js";
import { BotOrchestrator } from "./orchestrator.js";

/**
 * Proactive Agent Engine:
 * Allows Bots to initiate conversations with the user at any time —
 * surfacing overdue tasks, stalled CRM deals, or autonomous check-ins
 * without waiting for the user to speak first.
 */
export class ProactiveEngine {
  private db: DabotDatabase;
  private orchestrator: BotOrchestrator;
  private emitEvent: (event: string, payload: unknown) => void;
  private lastCheckInByBot = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    db: DabotDatabase,
    orchestrator: BotOrchestrator,
    emitEvent: (event: string, payload: unknown) => void
  ) {
    this.db = db;
    this.orchestrator = orchestrator;
    this.emitEvent = emitEvent;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, 60_000);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick() {
    const settings = this.db.getSettings();
    if (!settings.proactiveGlobalEnabled) return;
    const now = Date.now();
    const bots = this.db.listBots().filter((b) => b.proactiveEnabled);

    for (const bot of bots) {
      const intervalMs = Math.max(2, bot.proactiveIntervalMinutes || 15) * 60_000;
      const last = this.lastCheckInByBot.get(bot.id) ?? new Date(bot.updatedAt).getTime();
      if (now - last < intervalMs) continue;

      const tasks = this.db.listTasks(bot.companyId).filter((t) => t.status !== "done");
      const deals = this.db
        .listDeals(bot.companyId)
        .filter((d) => d.stage !== "won" && d.stage !== "lost");

      if (tasks.length === 0 && deals.length === 0) {
        this.lastCheckInByBot.set(bot.id, now);
        continue;
      }

      await this.initiateConversation(bot, "Scheduled proactive check-in based on live tasks & CRM.");
    }
  }

  async initiateConversation(bot: Bot, reason?: string): Promise<Message> {
    this.lastCheckInByBot.set(bot.id, Date.now());
    const settings = this.db.getSettings();
    const tasks = this.db.listTasks(bot.companyId).filter((t) => t.status !== "done");
    const urgentOrOverdue = tasks.filter(
      (t) => t.priority === "urgent" || t.priority === "high" || (t.dueDate && new Date(t.dueDate).getTime() < Date.now())
    );
    const deals = this.db
      .listDeals(bot.companyId)
      .filter((d) => d.stage !== "won" && d.stage !== "lost");

    const contextLines: string[] = [];
    if (urgentOrOverdue.length > 0) {
      contextLines.push(
        `Open high-priority/due tasks (${urgentOrOverdue.length}): ${urgentOrOverdue
          .slice(0, 3)
          .map((t) => `"${t.title}" (${t.completionPercent}%)`)
          .join(", ")}`
      );
    } else if (tasks.length > 0) {
      contextLines.push(`Open tasks (${tasks.length}): ${tasks.slice(0, 3).map((t) => t.title).join(", ")}`);
    }
    if (deals.length > 0) {
      contextLines.push(
        `Active CRM deals (${deals.length}): ${deals
          .slice(0, 3)
          .map((d) => `${d.title} [$${d.valueUsd.toLocaleString()} · ${d.stage}]`)
          .join(", ")}`
      );
    }

    const userLabel = settings.userName || "there";
    let text: string;

    if (bot.providerId !== "local-demo") {
      try {
        const reply = await this.orchestrator.runSingleBotTurn(
          bot,
          "bot",
          bot.id,
          `[PROACTIVE CHECK-IN INITIATED BY YOU] Greet ${userLabel} proactively without waiting to be asked. Reason: ${
            reason || "Proactive check-in"
          }. Live workspace snapshot: ${contextLines.join(" | ") || "Clean workspace"}. Suggest one concrete next action or ask if you should take over a task.`
        );
        this.db.updateBot(bot.id, { unreadCount: (bot.unreadCount || 0) + 1 });
        this.emitEvent("bot.proactive", { botId: bot.id, message: reply });
        return reply;
      } catch {
        // fall through to clean concise proactive ping
      }
    }

    const isAr = settings.language === "ar";
    text = isAr
      ? `مرحباً ${userLabel}! بدأت هذه المحادثة معك للمتابعة (${reason || "مراجعة استباقية"}):\n${
          contextLines.length ? contextLines.map((l) => `• ${l}`).join("\n") : "• مساحة العمل جاهزة — هل تريد أن أتولى مهمة جديدة الآن؟"
        }`
      : `Hey ${userLabel} — checking in proactively${reason ? ` (${reason})` : ""}:\n${
          contextLines.length
            ? contextLines.map((l) => `• ${l}`).join("\n")
            : "• Workspace is clear — want me to pick up a new task or scan CRM prospects?"
        }`;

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
      cardPayload: { reason: reason || "Proactive check-in", snapshot: contextLines },
      mentions: [],
    });

    this.db.updateBot(bot.id, { unreadCount: (bot.unreadCount || 0) + 1 });
    this.emitEvent("message.created", msg);
    this.emitEvent("bot.proactive", { botId: bot.id, message: msg });
    return msg;
  }
}
