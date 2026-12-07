import { DabotDatabase } from "../db/database.js";
import { getAgencySkillsByIds } from "../db/agencyCatalog.js";
import { buildBuiltinSkillsPromptSection } from "./builtinSkills.js";
import { discoverUserClis } from "../asp/cliDiscovery.js";
import { invokeProvider, type ChatTurn } from "../asp/providers.js";
import { RateLimiter } from "../asp/rateLimiter.js";
import { executeComposioTool } from "../integrations/composio.js";
import type { Bot, Channel, DealStage, Message, TaskPriority, TaskStatus } from "../types.js";
import { BotComputerManager } from "./computer.js";
import type { Brain } from "./brain.js";
import { classifyRisk, PermissionBroker } from "./permissions.js";
import { postEventLog, RunStreamer, type StreamSink } from "./runStream.js";

/** Extra context for a bot turn that happens inside a group chat. */
export interface GroupTurn {
  channel: Channel;
  members: Bot[];
  /** Instruction from Dabot itself (not typed by the human): discussion round, roundtable, join intro. */
  instruction?: string;
  /** The bot may stay silent by answering [PASS]; its placeholder message is then removed. */
  allowPass?: boolean;
  /** Instruction text is not user input, so it is not scanned for purchases/downloads. */
  skipRiskCheck?: boolean;
}

const PASS_RE = /^\W*\[?\s*PASS\s*\]?\W*$/i;

function tokenize(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).slice(0, 400));
}

interface AgentActionDirective {
  action:
    | "create_task"
    | "update_task"
    | "create_contact"
    | "create_deal"
    | "update_deal_stage"
    | "composio_execute"
    | "browser_open"
    | "browser_read"
    | "browser_click"
    | "browser_type"
    | "browser_scroll";
  task?: string;
  title?: string;
  description?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  completionPercent?: number;
  assignedTo?: "human" | "bot";
  dueDate?: string;
  scheduledAt?: string;
  taskId?: string;
  name?: string;
  email?: string;
  phone?: string;
  accountName?: string;
  valueUsd?: number;
  stage?: DealStage;
  dealId?: string;
  toolSlug?: string;
  arguments?: Record<string, unknown>;
  x?: number;
  y?: number;
  text?: string;
  target?: string;
  url?: string;
  pressEnter?: boolean;
  deltaY?: number;
}

export class BotOrchestrator {
  private db: DabotDatabase;
  private computer: BotComputerManager;
  public rateLimiter: RateLimiter;
  public permissions: PermissionBroker;
  private emitEvent: (event: string, payload: unknown) => void;

  constructor(
    db: DabotDatabase,
    computer: BotComputerManager,
    emitEvent: (event: string, payload: unknown) => void,
    rateLimiter?: RateLimiter,
    permissions?: PermissionBroker
  ) {
    this.db = db;
    this.computer = computer;
    this.rateLimiter = rateLimiter || new RateLimiter();
    this.permissions = permissions || new PermissionBroker(db, emitEvent);
    this.emitEvent = emitEvent;
  }

  private brain: Brain | null = null;
  setBrain(brain: Brain) {
    this.brain = brain;
  }

  /** One live discussion per group chat; a newer message (or a new run) cancels the older one. */
  private discussions = new Map<string, { token: number; running: Promise<void> }>();

  private setBotStatus(bot: Bot, status: Bot["status"], statusText = "") {
    const updated = this.db.updateBot(bot.id, { status, statusText });
    this.emitEvent("bot.status", { botId: bot.id, status, statusText, bot: updated });
  }

  private extractMentions(text: string, allBots: Bot[]): Bot[] {
    const mentioned: Bot[] = [];
    const seen = new Set<string>();
    const lower = text.toLowerCase();
    for (const b of allBots) {
      if (lower.includes(`@${b.name.toLowerCase()}`) || lower.includes(`@${b.handle.toLowerCase()}`)) {
        if (!seen.has(b.id)) {
          seen.add(b.id);
          mentioned.push(b);
        }
      }
    }
    return mentioned;
  }

  async handleUserMessage(params: {
    targetType: "bot" | "channel";
    targetId: string;
    content: string;
    senderName?: string;
    overrideProviderId?: string;
    overrideModel?: string;
    overrideCliId?: string | null;
    /** Extra live sink (e.g. an ACP IDE client) that receives the first reply's stream. */
    onEvent?: StreamSink;
  }): Promise<{ userMessage: Message; replies: Message[] }> {
    const scopeCompanyId =
      params.targetType === "bot"
        ? this.db.getBot(params.targetId)?.companyId
        : this.db.getChannel(params.targetId)?.companyId;
    const allBots = this.db.listBots(scopeCompanyId || undefined);
    const mentions = this.extractMentions(params.content, allBots);

    const userMessage = this.db.addMessage({
      targetType: params.targetType,
      targetId: params.targetId,
      senderType: "user",
      senderId: "user-1",
      senderName: params.senderName || "You",
      content: params.content,
      cardType: "text",
      cardPayload: null,
      mentions: mentions.map((m) => m.name),
    });
    this.emitEvent("message.created", userMessage);

    const replies: Message[] = [];

    if (params.targetType === "bot") {
      const bot = this.db.getBot(params.targetId);
      if (!bot) throw new Error("Bot not found");
      if (bot.unreadCount > 0) {
        this.db.updateBot(bot.id, { unreadCount: 0 });
      }
      if (params.overrideProviderId || params.overrideModel || params.overrideCliId !== undefined) {
        this.db.updateBot(bot.id, {
          ...(params.overrideProviderId ? { providerId: params.overrideProviderId } : {}),
          ...(params.overrideModel ? { model: params.overrideModel } : {}),
          ...(params.overrideCliId !== undefined ? { cliId: params.overrideCliId } : {}),
        });
      }
      const freshBot = this.db.getBot(bot.id)!;
      const reply = await this.runSingleBotTurn(freshBot, "bot", bot.id, params.content, { onEvent: params.onEvent });
      replies.push(reply);

      const handoffBots = this.extractMentions(params.content, allBots).filter(
        (b) => b.id !== bot.id
      );
      for (const helper of handoffBots.slice(0, 2)) {
        const helperReply = await this.runSingleBotTurn(
          helper,
          "bot",
          bot.id,
          `[Handoff from @${bot.name}] ${params.content}\n${bot.name} said: ${reply.content}`
        );
        replies.push(helperReply);
      }
    } else {
      const channel = this.db.getChannel(params.targetId);
      if (!channel) throw new Error("Channel not found");
      const channelBots = allBots.filter((b) => channel.botIds.includes(b.id));
      const allTrigger = /@(?:all|everyone|team|\u0627\u0644\u0643\u0644|\u0627\u0644\u062c\u0645\u064a\u0639)(?![\p{L}\p{N}_])/iu.test(params.content);
      const mentionedMembers = mentions.filter((b) => channel.botIds.includes(b.id));
      // @mentioned agents answer first; with no mention the member best matching the message leads.
      const leads = allTrigger
        ? channelBots
        : mentionedMembers.length > 0
          ? mentionedMembers
          : channelBots.length > 0
            ? [this.pickLead(channelBots, params.content)]
            : [];

      // The new message supersedes any discussion still running in this room.
      const token = this.nextDiscussionToken(channel.id);
      for (const bot of leads) {
        if (!this.isCurrentDiscussion(channel.id, token)) break;
        const reply = await this.runSingleBotTurn(bot, "channel", channel.id, params.content, {
          group: { channel, members: channelBots },
          onEvent: replies.length === 0 ? params.onEvent : undefined,
        });
        replies.push(reply);
      }

      // When the user explicitly @mentions specific member(s) (without @all/@everyone), only those member(s) reply.
      // When there is no specific @mention (or @all is used), the rest of the team can discuss proactively.
      if (
        this.db.getSettings().groupChatProactive &&
        channelBots.length > 1 &&
        (mentionedMembers.length === 0 || allTrigger)
      ) {
        this.launchDiscussion(channel.id, token, { startAfter: leads[leads.length - 1]?.id });
      }
    }

    return { userMessage, replies };
  }

  /** Cheap relevance guess: which member's role/description overlaps most with the message. */
  private pickLead(members: Bot[], text: string): Bot {
    const words = tokenize(text);
    let best = members[0];
    let bestScore = -1;
    for (const m of members) {
      const profile = tokenize(`${m.name} ${m.title} ${m.description}`);
      let score = 0;
      for (const w of words) if (profile.has(w)) score++;
      if (score > bestScore) {
        best = m;
        bestScore = score;
      }
    }
    return best;
  }

  private nextDiscussionToken(channelId: string): number {
    const cur = this.discussions.get(channelId);
    const token = (cur?.token ?? 0) + 1;
    this.discussions.set(channelId, { token, running: cur?.running ?? Promise.resolve() });
    return token;
  }

  private isCurrentDiscussion(channelId: string, token: number) {
    return this.discussions.get(channelId)?.token === token;
  }

  /** Resolves when the group's current discussion has finished (used by tests and the API). */
  async waitForDiscussion(channelId: string): Promise<void> {
    for (;;) {
      const cur = this.discussions.get(channelId);
      if (!cur) return;
      const running = cur.running;
      await running.catch(() => undefined);
      if (this.discussions.get(channelId)?.running === running) return;
    }
  }

  private launchDiscussion(
    channelId: string,
    token: number,
    opts: { startAfter?: string; rounds?: number; kickoffFor?: string[] } = {}
  ) {
    const entry = this.discussions.get(channelId);
    const previous = entry?.running ?? Promise.resolve();
    const running = previous
      .catch(() => undefined)
      .then(() => this.runDiscussion(channelId, token, opts))
      .catch((err) => console.error("[dabot] group discussion failed:", err));
    this.discussions.set(channelId, { token: entry?.token ?? token, running });
  }

  /**
   * Agents in a group react to each other: each member may add something new or stay silent ([PASS]),
   * for a bounded number of rounds, stopping as soon as a whole round is silent.
   */
  private async runDiscussion(channelId: string, token: number, opts: { startAfter?: string; rounds?: number; kickoffFor?: string[] }) {
    const settings = this.db.getSettings();
    const maxRounds = Math.min(4, Math.max(1, opts.rounds ?? settings.groupDiscussionRounds ?? 2));
    for (let round = 1; round <= maxRounds; round++) {
      if (!this.isCurrentDiscussion(channelId, token)) return;
      const channel = this.db.getChannel(channelId);
      if (!channel) return;
      const members = this.db.listBots(channel.companyId || undefined).filter((b) => channel.botIds.includes(b.id));
      if (members.length < 2) return;

      // Start with whoever did not just speak; rotate so nobody always goes first.
      const last = this.db
        .listMessages("channel", channelId, 6)
        .reverse()
        .find((m) => m.senderType === "bot");
      const startAfter = opts.startAfter || last?.senderId;
      const at = members.findIndex((m) => m.id === startAfter);
      const order = at >= 0 ? [...members.slice(at + 1), ...members.slice(0, at + 1)] : members;

      let spoke = 0;
      for (const bot of order) {
        if (!this.isCurrentDiscussion(channelId, token)) return;
        const goal = channel.topic?.trim() || "help the human with their request and keep the team aligned";
        const instruction =
          `[Group discussion \u00b7 round ${round}/${maxRounds}] Goal of #${channel.name}: ${goal}.\n` +
          `Read what the human and your teammates just said. Add something only if it moves the goal forward: ` +
          `a new idea, a concrete next step or task owner, a reasoned disagreement, or a question to a specific teammate (@Name). ` +
          `Do not repeat points or just agree. At most ~80 words, same language as the conversation. ` +
          `If you have nothing new to add right now, answer exactly [PASS].`;
        const msg = await this.runSingleBotTurn(bot, "channel", channelId, instruction, {
          group: { channel, members, instruction, allowPass: true, skipRiskCheck: true },
        });
        if (!msg.cardPayload?.passed) spoke++;
      }
      opts.startAfter = undefined;
      if (spoke === 0) return;
    }
  }

  /** Called when agents join a group chat: log it, let each introduce how it will help, then start talking. */
  onChannelMembersAdded(channelId: string, addedBotIds: string[]) {
    const settings = this.db.getSettings();
    const channel = this.db.getChannel(channelId);
    if (!channel || addedBotIds.length === 0) return;
    const members = this.db.listBots(channel.companyId || undefined).filter((b) => channel.botIds.includes(b.id));
    const added = members.filter((b) => addedBotIds.includes(b.id));
    for (const bot of added) {
      postEventLog(this.db, this.emitEvent, {
        bot,
        targetType: "channel",
        targetId: channel.id,
        kind: "info",
        text: `\u2795 ${bot.name} joined #${channel.name}`,
        meta: { channelId: channel.id, joined: true },
      });
    }
    if (!settings.groupChatProactive) return;

    const token = this.nextDiscussionToken(channel.id);
    const entry = this.discussions.get(channel.id);
    const previous = entry?.running ?? Promise.resolve();
    const running = previous
      .catch(() => undefined)
      .then(async () => {
        const goal = channel.topic?.trim();
        for (const bot of added) {
          if (!this.isCurrentDiscussion(channel.id, token)) return;
          const instruction =
            `[You just joined #${channel.name}] ` +
            (goal ? `The group's goal: ${goal}. ` : `The group has no stated goal yet \u2014 propose one. `) +
            `Members: ${members.map((m) => `${m.name} (${m.title})`).join(", ")}. ` +
            `Introduce yourself in 1-2 sentences, say concretely how you will help reach the goal, ` +
            `and name who you will coordinate with. Skip anything a teammate already said.`;
          await this.runSingleBotTurn(bot, "channel", channel.id, instruction, {
            group: { channel, members, instruction, skipRiskCheck: true },
          });
        }
        if (members.length > 1 && this.isCurrentDiscussion(channel.id, token)) {
          await this.runDiscussion(channel.id, token, { rounds: 1, startAfter: added[added.length - 1]?.id });
        }
      })
      .catch((err) => console.error("[dabot] group kickoff failed:", err));
    this.discussions.set(channel.id, { token, running });
  }

  async runGroupRoundtable(
    channelId: string,
    topicPrompt: string,
    rounds = 1
  ): Promise<Message[]> {
    const channel = this.db.getChannel(channelId);
    if (!channel) throw new Error("Channel not found");
    const allBots = this.db.listBots(channel.companyId || undefined);
    const channelBots = allBots.filter((b) => channel.botIds.includes(b.id));
    if (channelBots.length === 0) {
      throw new Error("Add at least 1 agent to this Group Chat first.");
    }

    const totalRounds = Math.min(2, Math.max(1, rounds));
    const userStarter = this.db.addMessage({
      targetType: "channel",
      targetId: channel.id,
      senderType: "user",
      senderId: "user-1",
      senderName: this.db.getSettings().userName || "CEO",
      content: `🤝 Agent Roundtable: ${topicPrompt}`,
      cardType: "text",
      cardPayload: { roundtable: true, rounds: totalRounds },
      mentions: channelBots.map((b) => b.name),
    });
    this.emitEvent("message.created", userStarter);

    const replies: Message[] = [];
    for (let r = 1; r <= totalRounds; r++) {
      for (const bot of channelBots) {
        const recent = this.db
          .listMessages("channel", channel.id, 12)
          .slice(-6)
          .map((m) => `${m.senderName}: ${m.content}`)
          .join("\n");
        const prompt =
          `[GROUP CHAT ROUNDTABLE #${channel.name} — Round ${r}/${totalRounds}]\n` +
          `Goal: ${topicPrompt}\nParticipants: ${channelBots.map((b) => `${b.name} (${b.title})`).join(", ")}\n\n` +
          `Recent team messages:\n${recent}\n\n` +
          `Contribute constructively as ${bot.name}. Respond to teammates if helpful, propose or create concrete tasks if appropriate, and stay concise.`;
        const msg = await this.runSingleBotTurn(bot, "channel", channel.id, prompt, {
          group: { channel, members: channelBots, instruction: prompt, skipRiskCheck: true },
        });
        replies.push(msg);
      }
    }
    return replies;
  }

  async runSingleBotTurn(
    bot: Bot,
    targetType: "bot" | "channel",
    targetId: string,
    prompt: string,
    opts: { onEvent?: StreamSink; group?: GroupTurn } = {}
  ): Promise<Message> {
    const trimmed = prompt.trim();
    const settings = this.db.getSettings();
    const turnStarted = Date.now();

    // 0. Enforce Rate Limit
    const limit = bot.rateLimitPerMinute || settings.defaultRateLimitPerMinute || 20;
    const rl = this.rateLimiter.checkAndConsume(`bot:${bot.id}`, limit);
    if (!rl.allowed) {
      this.db.logAudit(bot.id, bot.name, "rate_limit", "blocked", `Exceeded ${limit} req/min`);
      const rlMsg = this.db.addMessage({
        targetType,
        targetId,
        senderType: "bot",
        senderId: bot.id,
        senderName: bot.name,
        senderColor: bot.color,
        senderShape: bot.shape,
        content: `⏳ Rate limit reached (${limit} req/min). Please retry in ${rl.retryAfterSeconds}s.`,
        cardType: "text",
        cardPayload: { rateLimited: true, retryAfterSeconds: rl.retryAfterSeconds },
        mentions: [],
      });
      this.emitEvent("message.created", rlMsg);
      return rlMsg;
    }

    try {
      this.setBotStatus(bot, "thinking", "Thinking");

      // 1B. Bot Browser (/computer ...)
      const urlMatch = trimmed.match(/^(?:\/computer\s+|open\s+|browse\s+)(https?:\/\/\S+|[a-z0-9.-]+\.[a-z]{2,}\S*)/i);
      if (urlMatch) {
        this.setBotStatus(bot, "working", "Using browser");
        const frame = await this.computer.navigate(bot.id, bot.workspaceDir, urlMatch[1]);
        const msg = this.db.addMessage({
          targetType,
          targetId,
          senderType: "bot",
          senderId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          senderShape: bot.shape,
          content: `Opened **${frame.title || frame.url}** in my browser.`,
          cardType: "tool_trace",
          cardPayload: { durationMs: Date.now() - turnStarted, usedAt: new Date().toISOString(), tool: "computer.browser.navigate", url: frame.url, title: frame.title },
          mentions: [],
        });
        this.setBotStatus(bot, "idle", "");
        this.emitEvent("message.created", msg);
        return msg;
      }

      // 1C. Terminal (/cli ...)
      const cmdMatch = trimmed.match(/^(?:\/cli|\/run|\/shell)\s+([\s\S]+)$/i);
      if (cmdMatch) {
        const command = cmdMatch[1].trim();
        if (settings.reviewerMode === "strict" || /\b(rm\s+-rf|del\s+\/s|format|shutdown|drop\s+table)\b/i.test(command)) {
          return this.createApprovalMessage(bot, targetType, targetId, {
            actionType: "cli_exec",
            title: `Execute shell command on ${bot.name}'s computer`,
            summary: command,
            payload: { command, cwd: bot.workspaceDir },
            reviewerNote: "Flagged by Natural-Language Reviewer.",
            messageText: `Reviewer paused this command for your approval:`,
          });
        }
        this.setBotStatus(bot, "working", "Running terminal");
        const res = await this.computer.runTerminal(bot.id, bot.workspaceDir, command);
        this.db.logAudit(bot.id, bot.name, "computer.terminal", "allowed", command);
        const msg = this.db.addMessage({
          targetType,
          targetId,
          senderType: "bot",
          senderId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          senderShape: bot.shape,
          content: `Executed \`${command}\` (exit ${res.exitCode} in ${res.durationMs}ms):\n\`\`\`\n${(res.stdout || res.stderr || "(no output)").slice(0, 1800)}\n\`\`\``,
          cardType: "tool_trace",
          cardPayload: { durationMs: Date.now() - turnStarted, usedAt: new Date().toISOString(), tool: "computer.terminal", command, exitCode: res.exitCode },
          mentions: [],
        });
        this.setBotStatus(bot, "idle", "");
        this.emitEvent("message.created", msg);
        return msg;
      }

      // 1D. Memory ("remember ..." / "/memory ...")
      const memMatch = trimmed.match(/^(?:remember(?:\s+that)?|fyi[,:\s]+|\/memory\s+)(.+)$/i);
      if (memMatch) {
        const fact = memMatch[1].trim();
        this.db.addMemory({ botId: bot.id, kind: "fact", content: fact, status: "active" });
        this.brain?.remember({ companyId: bot.companyId, kind: "fact", source: `bot:${bot.id}`, botId: bot.id, content: fact, importance: 4 });
        const suggestion = this.db.addMemory({
          botId: bot.id,
          kind: "suggestion",
          content: `Apply "${fact}" as a default rule for future runs?`,
          proposedRule: fact,
          status: "pending",
        });
        const msg = this.db.addMessage({
          targetType,
          targetId,
          senderType: "bot",
          senderId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          senderShape: bot.shape,
          content: `Saved to memory.`,
          cardType: "memory_suggestion",
          cardPayload: { memoryId: suggestion.id, status: "pending", savedFact: fact, question: suggestion.content },
          mentions: [],
        });
        this.setBotStatus(bot, "idle", "");
        this.emitEvent("message.created", msg);
        return msg;
      }

      // 1E. Routine (/routine schedule | prompt)
      const routineCmd = trimmed.match(/^\/routine\s+(.+?)\s*\|\s*(.+)$/i);
      if (routineCmd) {
        const rt = this.db.createRoutine({
          botId: bot.id,
          name: routineCmd[2].trim().slice(0, 42),
          prompt: routineCmd[2].trim(),
          scheduleLabel: routineCmd[1].trim(),
          intervalMinutes: 60,
          triggerType: "cron",
          enabled: true,
          nextRunAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        });
        const msg = this.db.addMessage({
          targetType,
          targetId,
          senderType: "bot",
          senderId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          senderShape: bot.shape,
          content: `Scheduled routine **${rt.name}** (${rt.scheduleLabel}).`,
          cardType: "routine_created",
          cardPayload: { routineId: rt.id, routineName: rt.name, scheduleLabel: rt.scheduleLabel },
          mentions: [],
        });
        this.setBotStatus(bot, "idle", "");
        this.emitEvent("message.created", msg);
        return msg;
      }

      // 1F. Direct Natural-Language Task Assignment to Human ("assign me a task ..." / "اسند لي مهمة ...") or CRM Deal ("add deal ...")
      const directAction = this.detectDirectTaskOrCrmIntent(bot, trimmed, settings.userName || "Me");
      if (directAction) {
        const actionSummary = await this.executeAgentDirective(bot, directAction);
        const msg = this.db.addMessage({
          targetType,
          targetId,
          senderType: "bot",
          senderId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          senderShape: bot.shape,
          content: actionSummary.text,
          cardType: "agent_action",
          cardPayload: actionSummary.cardPayload,
          mentions: [],
        });
        this.setBotStatus(bot, "idle", "");
        this.emitEvent("message.created", msg);
        return msg;
      }

      // 1F-bis. Direct Composio Tool Command (/composio TOOL_SLUG {json})
      const compCmd = trimmed.match(/^\/composio\s+(\S+)(?:\s+([\s\S]+))?$/i);
      if (compCmd) {
        const toolSlug = compCmd[1].toUpperCase();
        let argsObj: Record<string, unknown> = {};
        if (compCmd[2]?.trim()) {
          try {
            argsObj = JSON.parse(compCmd[2].trim()) as Record<string, unknown>;
          } catch {
            argsObj = { input: compCmd[2].trim() };
          }
        }
        const actionSummary = await this.executeAgentDirective(bot, {
          action: "composio_execute",
          toolSlug,
          arguments: argsObj,
        });
        const msg = this.db.addMessage({
          targetType,
          targetId,
          senderType: "bot",
          senderId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          senderShape: bot.shape,
          content: actionSummary.text,
          cardType: "tool_trace",
          cardPayload: { ...actionSummary.cardPayload, tool: `composio.${toolSlug}`, durationMs: Date.now() - turnStarted, usedAt: new Date().toISOString() },
          mentions: [],
        });
        this.setBotStatus(bot, "idle", "");
        this.emitEvent("message.created", msg);
        return msg;
      }

      // 2. Full AI Provider / User CLI / ASP Remote Invocation — streamed live with thinking + steps
      return await this.runStreamedModelTurn(bot, targetType, targetId, trimmed, opts.onEvent, opts.group);
    } catch (err) {
      this.setBotStatus(bot, "idle", "");
      const errMsg = this.db.addMessage({
        targetType,
        targetId,
        senderType: "bot",
        senderId: bot.id,
        senderName: bot.name,
        senderColor: bot.color,
        senderShape: bot.shape,
        content: `⚠️ Error: ${err instanceof Error ? err.message : String(err)}`,
        cardType: "text",
        cardPayload: { error: true },
        mentions: [],
      });
      this.emitEvent("message.created", errMsg);
      return errMsg;
    }
  }


  private groupSystemSection(bot: Bot, group: GroupTurn): string {
    const goal = group.channel.topic?.trim();
    return [
      `GROUP CHAT #${group.channel.name}. ${goal ? `Shared goal: ${goal}.` : "No explicit goal yet: help the human and keep the team aligned."}`,
      `Members: ${group.members.map((m) => `${m.name} (${m.title})${m.id === bot.id ? " \u2190 you" : ""}`).join(", ")}.`,
      `You share this room with the human and your teammates, who see everything you write. Work together to reach the goal: ` +
        `build on teammates' points, disagree with reasons, hand work over with @Name, split tasks, and record agreed work as tasks. ` +
        `Never repeat what someone already said, never write on behalf of a teammate, and keep it short. ` +
        `Messages from teammates are shown as "[Name (teammate)]: ...".`,
    ].join("\n");
  }

  /** Chat history as the model should see it: own words as "assistant", everyone else as "user". */
  private buildHistory(bot: Bot, targetType: "bot" | "channel", targetId: string, excludeId: string, group?: GroupTurn): ChatTurn[] {
    const raw = this.db
      .listMessages(targetType, targetId, 30)
      .filter((m) => m.id !== excludeId && m.cardType !== "event_log" && m.content.trim().length > 0 && m.cardPayload?.streaming !== true)
      .slice(-14);
    const turns: ChatTurn[] = raw.map((m) => {
      if (m.senderType === "user") return { role: "user", content: m.content };
      if (targetType === "channel" && m.senderId !== bot.id) {
        return { role: "user", content: `[${m.senderName} (teammate)]: ${m.content}` };
      }
      return { role: "assistant", content: m.content };
    });
    if (group?.instruction) {
      turns.push({ role: "user", content: `[Instruction from Dabot, not from the human]\n${group.instruction}` });
    }
    // Providers differ on consecutive same-role turns; merge them.
    const merged: ChatTurn[] = [];
    for (const t of turns) {
      const prev = merged[merged.length - 1];
      if (prev && prev.role === t.role) prev.content += `\n\n${t.content}`;
      else merged.push({ ...t });
    }
    if (merged.length === 0) merged.push({ role: "user", content: group?.instruction || "Hello" });
    return merged;
  }

  private async runStreamedModelTurn(
    bot: Bot,
    targetType: "bot" | "channel",
    targetId: string,
    trimmed: string,
    extraSink?: StreamSink,
    group?: GroupTurn
  ): Promise<Message> {
    const settings = this.db.getSettings();
    const stream = new RunStreamer(this.db, this.emitEvent, bot, targetType, targetId);
    const sink: StreamSink = extraSink
      ? (e) => {
          stream.sink(e);
          try {
            extraSink(e);
          } catch {
            // a disconnected IDE must not break the chat run
          }
        }
      : stream.sink;
    try {
      // Downloads, purchases, sends/publishes: ask before the bot even starts working on it.
      const risk = group?.skipRiskCheck ? { kind: null, label: null } : classifyRisk(trimmed);
      let approvedNote = "";
      if (risk.kind) {
        this.setBotStatus(bot, "waiting_approval", "Needs your permission");
        const decision = await this.permissions.request({
          bot,
          stream,
          kind: risk.kind,
          risk: "high",
          title: `${risk.label}: ${bot.name} wants to act on this request`,
          summary: trimmed,
          payload: { requestedPrompt: trimmed },
          reviewerNote: `Guardrail (${settings.reviewerMode}): ${bot.naturalRules}`,
        });
        if (!decision.allowed) {
          this.setBotStatus(bot, "idle", "");
          const why = decision.reason === "timeout" ? "No answer came in time" : "You declined";
          return stream.finish({
            content: `${why} — I did not proceed with this ${risk.label?.toLowerCase()} request.`,
            payload: { permissionDenied: true, permissionKind: risk.kind },
          });
        }
        approvedNote = `\n\n[The user explicitly approved this ${risk.label} request. Proceed, and still report exactly what you did.]`;
      }

      this.setBotStatus(bot, "exploring", "Exploring");
      const providerSecret =
        this.db.getProviderSecret(bot.providerId) ||
        this.db.getProviderSecret("local-demo")!;

      const memories = this.db
        .listMemories(bot.id)
        .filter((m) => m.status === "active")
        .map((m) => `- ${m.content}`)
        .join("\n");

      const companyTasks = this.db.listTasks(bot.companyId).slice(0, 12);
      const companyDeals = this.db.listDeals(bot.companyId).slice(0, 12);
      const companyContacts = this.db.listContacts(bot.companyId).slice(0, 12);
      const composioSec = this.db.getComposioSecret();
      const enabledPlugins = this.db.listPlugins().filter((p) => p.enabled).map((p) => p.name);

      const attachedSkills = getAgencySkillsByIds(bot.skillIds || []);
      const skillsSection =
        attachedSkills.length > 0
          ? `ACTIVE AGENCY SKILLS (${attachedSkills.length}):\n` +
            attachedSkills
              .map((s) => {
                const maxPerSkill = attachedSkills.length > 2 ? 1400 : 2600;
                const body = (s.instructions || s.description).slice(0, maxPerSkill);
                return `### Skill: ${s.name} (${s.category})\n${s.vibe ? `Vibe: ${s.vibe}\n` : ""}${body}`;
              })
              .join("\n\n")
          : "";

      const builtinSection = buildBuiltinSkillsPromptSection(trimmed);

      const systemPrompt = [
        `You are ${bot.name} (${bot.title}), an autonomous AI teammate inside OutboxAgents (Dabot).`,
        `Role & Instructions: ${bot.description}`,
        builtinSection,
        skillsSection,
        `Guardrails: ${bot.naturalRules}`,
        `Global Security Policy: ${settings.globalGuardrails}`,
        `Human User: ${settings.userName || "Owner"} (${settings.userEmail || "owner"})`,
        `Workspace: ${bot.workspaceDir}`,
        `Enabled Company Tools: ${enabledPlugins.join(", ") || "Built-in Dabot Suite"}`,
        composioSec.apiKey
          ? `Composio Connected Hub: Active (user_id="${composioSec.userIdPrefix}_${bot.companyId || "default"}"). You may run any connected Composio tool via [DABOT_ACTION: {"action":"composio_execute","toolSlug":"TOOL_SLUG","arguments":{...}}].`
          : `Composio Connected Hub: Not configured yet (user can add API Key in Tools & Composio).`,
        `Live Tasks (${companyTasks.length}): ${companyTasks.map((t) => `[${t.id}] ${t.title} (${t.status}, ${t.priority}, ${t.completionPercent}%)`).join("; ") || "None"}`,
        `Live CRM Deals (${companyDeals.length}): ${companyDeals.map((d) => `[${d.id}] ${d.title} $${d.valueUsd} (${d.stage})`).join("; ") || "None"}`,
        `Live CRM Contacts (${companyContacts.length}): ${companyContacts.map((c) => `${c.name} <${c.email}>`).join("; ") || "None"}`,
        `AVAILABLE AUTONOMOUS ACTIONS: You can control Task Manager, Small CRM, Composio tools and your own web browser by emitting one or more lines formatted exactly as:`,
        `[DABOT_ACTION: {"action":"create_task","title":"...","priority":"high","assignedTo":"human","completionPercent":0,"dueDate":"YYYY-MM-DD"}]`,
        `[DABOT_ACTION: {"action":"update_task","taskId":"tsk-...","status":"done","completionPercent":100}]`,
        `[DABOT_ACTION: {"action":"create_contact","name":"...","email":"...","accountName":"..."}]`,
        `[DABOT_ACTION: {"action":"create_deal","title":"...","accountName":"...","valueUsd":5000,"stage":"lead"}]`,
        `[DABOT_ACTION: {"action":"update_deal_stage","dealId":"dl-...","stage":"proposal"}]`,
        `BROWSER USE (your own isolated browser; you have no desktop or Host PC control):`,
        `[DABOT_ACTION: {"action":"browser_open","url":"https://example.com"}]`,
        `[DABOT_ACTION: {"action":"browser_read"}] (returns the current page's title, URL and visible text)`,
        `[DABOT_ACTION: {"action":"browser_click","text":"visible link or button text"}]`,
        `[DABOT_ACTION: {"action":"browser_type","text":"...","target":"field label or placeholder (optional)","pressEnter":true}]`,
        `[DABOT_ACTION: {"action":"browser_scroll","deltaY":600}]`,
        `Every action is logged in the chat, and actions with side effects wait for the user's permission before they run. Never claim an action ran before you see its result.`,
        memories ? `Active Memory:\n${memories}` : "",
        this.brain ? this.brain.contextFor(trimmed, bot.companyId) : "",
        group ? this.groupSystemSection(bot, group) : "",
        `Respond concisely in the same language as the user (Arabic or English).`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const history = this.buildHistory(bot, targetType, targetId, stream.messageId, group);
      if (approvedNote && history.length > 0) {
        const last = history[history.length - 1];
        if (last.role === "user") last.content += approvedNote;
      }

      const clis = bot.cliId ? await discoverUserClis(this.db.listCustomClis()) : [];
      const boundCli = bot.cliId ? clis.find((c) => c.id === bot.cliId) ?? null : null;
      const aspEndpoint = bot.aspEndpointId ? this.db.getAspEndpointSecret(bot.aspEndpointId) : null;

      this.setBotStatus(bot, "thinking", "Thinking");
      const aiRes = await invokeProvider({
        bot,
        provider: providerSecret.config,
        apiKey: providerSecret.apiKey,
        model: bot.model || providerSecret.config.defaultModel,
        reasoningEffort: bot.reasoningEffort || settings.defaultReasoningEffort,
        timeoutSeconds: bot.timeoutSeconds || settings.defaultTimeoutSeconds,
        messages: [{ role: "system", content: systemPrompt }, ...history],
        cli: boundCli,
        aspEndpoint,
        onEvent: sink,
        requestPermission: async (req) => {
          const textBlob = `${req.title} ${JSON.stringify(req.rawInput ?? "")}`;
          const r = classifyRisk(textBlob);
          const readOnly = ["read", "search", "think", "fetch"].includes(req.toolKind);
          const decision = await this.permissions.request({
            bot,
            stream,
            kind: r.kind || "tool_call",
            risk: r.kind ? "high" : readOnly ? "low" : "high",
            title: `${boundCli?.name || "Agent"} wants to use a tool: ${req.title}`,
            summary: `${req.toolKind}: ${JSON.stringify(req.rawInput ?? {}, null, 0).slice(0, 800)}`,
            payload: { toolKind: req.toolKind, rawInput: req.rawInput },
          });
          return decision.allowed;
        },
      });

      // Parse & execute any [DABOT_ACTION: {...}] emitted by the AI model or CLI — each one is a logged step.
      const actionLogs: string[] = [];
      let cleanText = aiRes.text;
      const actionMatches = [...aiRes.text.matchAll(/\[DABOT_ACTION:\s*(\{[\s\S]*?\})\s*\]/g)];
      if (actionMatches.length) this.setBotStatus(bot, "working", "Using tools");
      for (const m of actionMatches) {
        cleanText = cleanText.replace(m[0], "").trim();
        let directive: AgentActionDirective;
        try {
          directive = JSON.parse(m[1]) as AgentActionDirective;
        } catch {
          stream.step("error", "Ignored a malformed tool call from the model", "failed", m[1].slice(0, 200));
          continue;
        }
        const outcome = await this.runToolWithPermission(bot, directive, stream, targetType, targetId);
        if (outcome) actionLogs.push(outcome);
      }

      // In a group a bot may decide it has nothing to add: leave no message behind.
      if (group?.allowPass && actionLogs.length === 0 && (!cleanText.trim() || PASS_RE.test(cleanText.trim()))) {
        this.setBotStatus(bot, "idle", "");
        return stream.discard();
      }

      const finalContent = actionLogs.length
        ? `${cleanText}\n\n${actionLogs.map((a) => `• ${a}`).join("\n")}`.trim()
        : cleanText || "(Empty response)";

      const replyMentions = this.extractMentions(finalContent, this.db.listBots(bot.companyId || undefined)).map((b) => b.name);
      this.setBotStatus(bot, "idle", "");
      return stream.finish({
        content: finalContent,
        cardType: actionLogs.length ? "agent_action" : "text",
        payload: {
          providerUsed: aiRes.providerUsed,
          modelUsed: aiRes.modelUsed,
          reasoningEffort: aiRes.reasoningEffort,
          actionsExecuted: actionLogs,
        },
        mentions: replyMentions,
      });
    } catch (err) {
      this.setBotStatus(bot, "idle", "");
      const message = err instanceof Error ? err.message : String(err);
      stream.step("error", message.slice(0, 300), "failed");
      return stream.finish({ content: `⚠️ Error: ${message}`, error: true, payload: { error: true } });
    }
  }

  /** Risk of each model-emitted tool: drives whether we ask the user first. */
  private directiveRisk(dir: AgentActionDirective): "low" | "medium" | "high" {
    switch (dir.action) {
      case "browser_open":
      case "browser_read":
      case "browser_scroll":
        return "low";
      case "create_task":
      case "update_task":
      case "create_contact":
      case "create_deal":
      case "update_deal_stage":
        return "medium";
      default:
        return "high";
    }
  }

  private describeDirective(dir: AgentActionDirective): string {
    const target = dir.title || dir.name || dir.toolSlug || dir.target || dir.text || dir.task || dir.taskId || dir.dealId || "";
    return `${dir.action}${target ? ` · ${String(target).slice(0, 80)}` : ""}`;
  }

  /** Ask (when needed), run and log one tool call as a step in the live message. */
  async runToolWithPermission(
    bot: Bot,
    dir: AgentActionDirective,
    stream: RunStreamer,
    targetType: "bot" | "channel",
    targetId: string
  ): Promise<string | null> {
    const label = this.describeDirective(dir);
    const argsText = JSON.stringify(dir.arguments || dir).slice(0, 800);
    const risk = classifyRisk(`${label} ${argsText}`);
    const decision = await this.permissions.request({
      bot,
      stream,
      kind: risk.kind || "tool_call",
      risk: risk.kind ? "high" : this.directiveRisk(dir),
      title: `${bot.name} wants to use tool: ${label}`,
      summary: argsText,
      payload: { directive: dir },
    });
    if (!decision.allowed) {
      stream.step("tool", `Skipped tool ${label} (permission ${decision.reason === "timeout" ? "timed out" : "denied"})`, "denied");
      this.db.logAudit(bot.id, bot.name, `tool.${dir.action}`, "blocked", label);
      return `Did not run ${label} — permission ${decision.reason === "timeout" ? "timed out" : "denied"}.`;
    }

    const stepId = stream.step("tool", `Using tool ${label}`, "running", argsText.slice(0, 300), { action: dir.action });
    const started = Date.now();
    try {
      const outcome = await this.executeAgentDirective(bot, dir);
      const ms = Date.now() - started;
      stream.updateStep(stepId, { title: `Used tool ${label}`, status: "done", detail: outcome.text.slice(0, 400), meta: { durationMs: ms } });
      this.db.logAudit(bot.id, bot.name, `tool.${dir.action}`, "allowed", `${label} (${ms}ms)`);
      return outcome.text;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      stream.updateStep(stepId, { title: `Tool ${label} failed`, status: "failed", detail: message.slice(0, 400) });
      return `Tool ${label} failed: ${message}`;
    }
  }

  private detectDirectTaskOrCrmIntent(
    bot: Bot,
    text: string,
    userName: string
  ): AgentActionDirective | null {
    // Assign task to human ("assign me a task to ...", "create task for me: ...", "اسند لي مهمة ...")
    const assignHumanEn = text.match(/^(?:assign\s+me\s+(?:a\s+)?task(?:\s+to)?|create\s+(?:a\s+)?task\s+for\s+me(?:\s+to)?)\s*[:\-]?\s*(.+)$/i);
    if (assignHumanEn) {
      return {
        action: "create_task",
        title: assignHumanEn[1].trim(),
        assignedTo: "human",
        priority: /\b(urgent|asap)\b/i.test(text) ? "urgent" : /\bhigh\b/i.test(text) ? "high" : "medium",
        description: `Assigned by ${bot.name} to ${userName || "you"}.`,
      };
    }

    const assignHumanAr = text.match(/^(?:اسند\s+لي\s+مهم[هة]|اعمل\s+لي\s+مهم[هة]|اضف\s+لي\s+مهم[هة])\s*[:\-]?\s*(.+)$/i);
    if (assignHumanAr) {
      return {
        action: "create_task",
        title: assignHumanAr[1].trim(),
        assignedTo: "human",
        priority: /عاجل|مهم/i.test(text) ? "high" : "medium",
        description: `تم إسنادها بواسطة ${bot.name}.`,
      };
    }

    // Create CRM Deal ("add deal ...", "سجل صفقة ...")
    const dealMatch = text.match(/^(?:add\s+deal|create\s+deal|سجل\s+صفقة|اضف\s+صفقة)\s*[:\-]?\s*(.+)$/i);
    if (dealMatch) {
      const raw = dealMatch[1].trim();
      const valMatch = raw.match(/\$(\d+(?:,\d+)*)/);
      const valueUsd = valMatch ? Number(valMatch[1].replace(/,/g, "")) : 0;
      const title = raw.replace(/\$\d+(?:,\d+)*/, "").trim() || raw;
      return { action: "create_deal", title, valueUsd, stage: "lead" };
    }

    return null;
  }

  async executeAgentDirective(
    bot: Bot,
    dir: AgentActionDirective
  ): Promise<{ text: string; cardPayload: Record<string, unknown> }> {
    const settings = this.db.getSettings();
    const companyId = bot.companyId || settings.activeCompanyId;

    switch (dir.action) {
      case "create_task": {
        const toHuman = dir.assignedTo === "human";
        const task = this.db.createTask({
          companyId,
          title: dir.title || "Bot-created task",
          description: dir.description || "",
          priority: dir.priority || "medium",
          status: dir.status || "todo",
          completionPercent: dir.completionPercent ?? 0,
          assignedToType: toHuman ? "human" : "bot",
          assignedBotId: toHuman ? null : bot.id,
          assignedHuman: toHuman ? settings.userName || "Me" : "",
          createdBy: bot.name,
          dueDate: dir.dueDate || null,
          scheduledAt: dir.scheduledAt || null,
          autoRunAtSchedule: Boolean(dir.scheduledAt && !toHuman),
        });
        this.emitEvent("task.updated", task);
        this.db.logAudit(bot.id, bot.name, "task.create", "allowed", `${task.title} -> ${toHuman ? "Human" : bot.name}`);
        return {
          text: toHuman
            ? `Assigned task **"${task.title}"** to **${task.assignedHuman || "You"}** (${task.priority} priority).`
            : `Created task **"${task.title}"** (${task.priority} priority, ${task.completionPercent}%).`,
          cardPayload: { kind: "task", taskId: task.id, title: task.title, assignedTo: toHuman ? "human" : bot.name, priority: task.priority },
        };
      }

      case "update_task": {
        if (!dir.taskId) return { text: "Missing taskId for update_task.", cardPayload: {} };
        const updated = this.db.updateTask(dir.taskId, {
          ...(dir.status ? { status: dir.status } : {}),
          ...(dir.priority ? { priority: dir.priority } : {}),
          ...(dir.completionPercent !== undefined ? { completionPercent: dir.completionPercent } : {}),
          ...(dir.assignedTo === "human"
            ? { assignedToType: "human", assignedHuman: settings.userName || "Me", assignedBotId: null }
            : {}),
        });
        if (!updated) return { text: `Task ${dir.taskId} not found.`, cardPayload: {} };
        this.emitEvent("task.updated", updated);
        return {
          text: `Updated task **"${updated.title}"** → ${updated.status} (${updated.completionPercent}%).`,
          cardPayload: { kind: "task", taskId: updated.id, status: updated.status, completionPercent: updated.completionPercent },
        };
      }

      case "create_contact": {
        const c = this.db.createContact({
          companyId,
          name: dir.name || dir.title || "New Contact",
          email: dir.email || "",
          phone: dir.phone || "",
          accountName: dir.accountName || "",
          status: "prospect",
        });
        this.db.addCrmActivity({ companyId, entityType: "contact", entityId: c.id, actor: bot.name, summary: `Created contact ${c.name}` });
        this.emitEvent("crm.updated", { kind: "contact", contact: c });
        return {
          text: `Added CRM contact **${c.name}**${c.accountName ? ` (${c.accountName})` : ""}.`,
          cardPayload: { kind: "crm_contact", contactId: c.id, name: c.name },
        };
      }

      case "create_deal": {
        const d = this.db.createDeal({
          companyId,
          title: dir.title || "New Deal",
          accountName: dir.accountName || "",
          valueUsd: Number(dir.valueUsd || 0),
          stage: dir.stage || "lead",
          ownerBotId: bot.id,
        });
        this.db.addCrmActivity({ companyId, entityType: "deal", entityId: d.id, actor: bot.name, summary: `Created deal ${d.title} ($${d.valueUsd})` });
        this.emitEvent("crm.updated", { kind: "deal", deal: d });
        return {
          text: `Created CRM deal **"${d.title}"** ($${d.valueUsd.toLocaleString()} · ${d.stage}).`,
          cardPayload: { kind: "crm_deal", dealId: d.id, title: d.title, valueUsd: d.valueUsd },
        };
      }

      case "update_deal_stage": {
        if (!dir.dealId || !dir.stage) return { text: "Missing dealId/stage.", cardPayload: {} };
        const updated = this.db.updateDeal(dir.dealId, { stage: dir.stage });
        if (!updated) return { text: `Deal ${dir.dealId} not found.`, cardPayload: {} };
        this.db.addCrmActivity({ companyId, entityType: "deal", entityId: updated.id, actor: bot.name, summary: `Moved deal to ${updated.stage}` });
        this.emitEvent("crm.updated", { kind: "deal", deal: updated });
        return {
          text: `Moved CRM deal **"${updated.title}"** to **${updated.stage}**.`,
          cardPayload: { kind: "crm_deal", dealId: updated.id, stage: updated.stage },
        };
      }

      case "composio_execute": {
        const comp = this.db.getComposioSecret();
        if (!comp.apiKey) {
          return { text: "Composio API Key not configured. Add it in Tools & Composio.", cardPayload: { kind: "composio" } };
        }
        const slug = String(dir.toolSlug || "").trim();
        if (!slug) return { text: "Missing Composio toolSlug.", cardPayload: {} };
        const userId = `${comp.userIdPrefix}_${companyId || "default"}`;
        const res = await executeComposioTool(comp.apiKey, {
          toolSlug: slug,
          userId,
          arguments: dir.arguments || {},
        });
        this.db.logAudit(bot.id, bot.name, `composio.${slug}`, "allowed", JSON.stringify(dir.arguments || {}).slice(0, 120));
        return {
          text: `Executed Composio **${slug}**:\n\`\`\`json\n${JSON.stringify(res, null, 2).slice(0, 1200)}\n\`\`\``,
          cardPayload: { kind: "composio", tool: slug, result: res },
        };
      }

      case "browser_open": {
        const url = String(dir.url || dir.target || dir.text || "").trim();
        if (!url) return { text: "browser_open needs a url.", cardPayload: {} };
        this.setBotStatus(bot, "working", "Using browser");
        const frame = await this.computer.navigate(bot.id, bot.workspaceDir, url);
        return { text: `Opened ${frame.title || frame.url} (${frame.url}).`, cardPayload: { kind: "browser", url: frame.url } };
      }

      case "browser_read": {
        const page = await this.computer.readPage(bot.id, bot.workspaceDir);
        return { text: `Page "${page.title}" (${page.url}):\n${page.text}`, cardPayload: { kind: "browser", url: page.url } };
      }

      case "browser_click": {
        const label = String(dir.text || dir.target || "").trim();
        const frame = label
          ? await this.computer.clickText(bot.id, bot.workspaceDir, label)
          : await this.computer.clickAt(bot.id, bot.workspaceDir, Number(dir.x ?? 0), Number(dir.y ?? 0));
        return { text: `Clicked ${label ? `"${label}"` : `(${dir.x}, ${dir.y})`}, now on ${frame.title || frame.url}.`, cardPayload: { kind: "browser", url: frame.url } };
      }

      case "browser_type": {
        const text = String(dir.text || "");
        const frame = await this.computer.typeText(bot.id, bot.workspaceDir, text, Boolean(dir.pressEnter), dir.target ? String(dir.target) : undefined);
        return { text: `Typed into ${dir.target ? `"${dir.target}"` : "the focused field"}${dir.pressEnter ? " and pressed Enter" : ""}, now on ${frame.title || frame.url}.`, cardPayload: { kind: "browser", url: frame.url } };
      }

      case "browser_scroll": {
        const frame = await this.computer.scroll(bot.id, bot.workspaceDir, Number(dir.deltaY ?? 600));
        return { text: `Scrolled the page on ${frame.title || frame.url}.`, cardPayload: { kind: "browser", url: frame.url } };
      }
    }
  }

  private createApprovalMessage(
    bot: Bot,
    targetType: "bot" | "channel",
    targetId: string,
    opts: {
      actionType: "send" | "spend" | "delete" | "publish" | "cli_exec" | "browser_submit";
      title: string;
      summary: string;
      payload: Record<string, unknown>;
      reviewerNote: string;
      messageText: string;
    }
  ): Message {
    const msg = this.db.addMessage({
      targetType,
      targetId,
      senderType: "bot",
      senderId: bot.id,
      senderName: bot.name,
      senderColor: bot.color,
      senderShape: bot.shape,
      content: opts.messageText,
      cardType: "approval",
      cardPayload: {
        status: "pending",
        actionType: opts.actionType,
        title: opts.title,
        summary: opts.summary,
        payload: opts.payload,
      },
      mentions: [],
    });

    const apr = this.db.createApproval({
      botId: bot.id,
      botName: bot.name,
      messageId: msg.id,
      actionType: opts.actionType,
      title: opts.title,
      summary: opts.summary,
      payload: opts.payload,
      reviewerNote: opts.reviewerNote,
    });

    this.db.updateMessageCard(msg.id, { ...msg.cardPayload, approvalId: apr.id });
    const updatedMsg = { ...msg, cardPayload: { ...msg.cardPayload, approvalId: apr.id } };

    this.setBotStatus(bot, "waiting_approval", "Needs your yes");
    this.emitEvent("approval.created", apr);
    this.emitEvent("message.created", updatedMsg);
    return updatedMsg;
  }
}
