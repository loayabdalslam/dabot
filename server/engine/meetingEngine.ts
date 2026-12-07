import { v4 as uuid } from "uuid";
import { postEventLog } from "./runStream.js";
import { DabotDatabase } from "../db/database.js";
import type { Bot, MeetingSession, VoiceCallSession } from "../types.js";
import { BotComputerManager } from "./computer.js";
import { BotOrchestrator } from "./orchestrator.js";

export class MeetingAndVoiceEngine {
  private db: DabotDatabase;
  private computer: BotComputerManager;
  private orchestrator: BotOrchestrator;
  private emitEvent: (event: string, payload: unknown) => void;
  private timer: NodeJS.Timeout | null = null;
  private seenCaptions = new Map<string, Set<string>>();
  private calls = new Map<string, VoiceCallSession>();

  constructor(
    db: DabotDatabase,
    computer: BotComputerManager,
    orchestrator: BotOrchestrator,
    emitEvent: (event: string, payload: unknown) => void
  ) {
    this.db = db;
    this.computer = computer;
    this.orchestrator = orchestrator;
    this.emitEvent = emitEvent;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.pollListeningMeetings();
    }, 4500);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  // ---- Browser Meeting Listener ----
  async joinMeetingViaBrowser(meeting: MeetingSession, url: string): Promise<{
    meeting: MeetingSession;
    frame: Awaited<ReturnType<BotComputerManager["getSnapshotFrame"]>>;
  }> {
    const bots = this.db.listBots(meeting.companyId || undefined).filter((b) => meeting.botIds.includes(b.id));
    const leadBot = bots[0] || this.db.listBots(meeting.companyId || undefined)[0];
    if (!leadBot) {
      throw new Error("No Bot available to join the meeting.");
    }

    if (!meeting.botIds.includes(leadBot.id)) {
      meeting.botIds = [leadBot.id, ...meeting.botIds];
    }

    const joined = await this.computer.joinMeetingInBrowser(
      leadBot.id,
      leadBot.workspaceDir,
      url,
      `${leadBot.name} (Dabot AI)`
    );

    this.db.updateBot(leadBot.id, { status: "in_meeting", statusText: `Listening: ${meeting.title}` });
    meeting.meetingUrl = joined.targetUrl;
    meeting.browserListening = true;
    meeting.transcript.push({
      id: `tr-${uuid().slice(0, 6)}`,
      speaker: leadBot.name,
      isBot: true,
      text: `Joined ${meeting.platform} room via Bot Browser (${joined.targetUrl}). Listening for live speech and captions.`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });
    this.db.saveMeeting(meeting);
    this.emitEvent("meeting.updated", meeting);
    this.db.logAudit(leadBot.id, leadBot.name, "meeting.browser_join", "allowed", joined.targetUrl);
    return { meeting, frame: joined.frame };
  }

  async getMeetingBrowserFrame(meeting: MeetingSession) {
    const leadBotId = meeting.botIds[0];
    const leadBot = leadBotId ? this.db.getBot(leadBotId) : null;
    if (!leadBot) return null;
    return await this.computer.getSnapshotFrame(leadBot.id, leadBot.workspaceDir);
  }

  private async pollListeningMeetings() {
    const liveMeetings = this.db.listMeetings().filter((m) => m.status === "live" && m.browserListening && m.botIds.length > 0);
    for (const m of liveMeetings) {
      try {
        const leadBotId = m.botIds[0];
        const captions = await this.computer.extractMeetingCaptions(leadBotId);
        if (!captions.length) continue;

        let seen = this.seenCaptions.get(m.id);
        if (!seen) {
          seen = new Set(m.transcript.map((t) => t.text));
          this.seenCaptions.set(m.id, seen);
        }

        const fresh = captions.filter((c) => !seen!.has(c.text));
        if (!fresh.length) continue;

        const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        for (const item of fresh) {
          seen.add(item.text);
          m.transcript.push({
            id: `tr-${uuid().slice(0, 6)}`,
            speaker: item.speaker,
            isBot: false,
            text: item.text,
            timestamp: nowTime,
          });
        }
        this.db.saveMeeting(m);
        this.emitEvent("meeting.updated", m);
      } catch {
        // Ignore transient poll failure
      }
    }
  }

  // ---- Two-Way Bot Voice Calls ----
  listCalls(companyId?: string): VoiceCallSession[] {
    const all = Array.from(this.calls.values());
    return companyId ? all.filter((c) => c.companyId === companyId) : all;
  }

  getCall(id: string): VoiceCallSession | undefined {
    return this.calls.get(id);
  }

  async startCall(bot: Bot, params: { reason?: string; initiatedBy?: "bot" | "user" }): Promise<VoiceCallSession> {
    const initiatedBy = params.initiatedBy || "bot";
    const reason =
      params.reason?.trim() ||
      (initiatedBy === "bot"
        ? "Executive check-in & live voice sync"
        : "Direct CEO voice conversation");

    const prompt =
      `You are starting a live VOICE CALL with the user (${this.db.getSettings().userName || "CEO"}). ` +
      `Reason: "${reason}". ` +
      `Greet them naturally in 1–2 short spoken sentences (Arabic if their company/tasks are Arabic, otherwise concise English) and ask how they want to proceed.`;

    const reply = await this.orchestrator.runSingleBotTurn(bot, "bot", bot.id, prompt);

    const call: VoiceCallSession = {
      id: `call-${uuid().slice(0, 8)}`,
      companyId: bot.companyId,
      botId: bot.id,
      botName: bot.name,
      botColor: bot.color,
      botShape: bot.shape,
      reason,
      initiatedBy,
      status: initiatedBy === "bot" ? "ringing" : "active",
      turns: [
        {
          id: `turn-${uuid().slice(0, 6)}`,
          speaker: "bot",
          text: reply.content,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ],
      startedAt: new Date().toISOString(),
      endedAt: null,
    };

    this.calls.set(call.id, call);
    this.db.updateBot(bot.id, { status: "in_meeting", statusText: "On Voice Call" });
    this.db.logAudit(bot.id, bot.name, "voice_call.start", "allowed", reason);
    postEventLog(this.db, this.emitEvent, {
      bot,
      kind: "call_started",
      text:
        initiatedBy === "bot"
          ? `📞 ${bot.name} is calling you - ${reason}`
          : `📞 Voice call started with ${bot.name} - ${reason}`,
      meta: { callId: call.id, startedAt: call.startedAt, initiatedBy },
    });
    this.emitEvent(initiatedBy === "bot" ? "call.incoming" : "call.updated", call);
    return call;
  }

  acceptCall(callId: string): VoiceCallSession {
    const call = this.calls.get(callId);
    if (!call) throw new Error("Call not found");
    const wasRinging = call.status === "ringing";
    call.status = "active";
    if (wasRinging) {
      const bot = this.db.getBot(call.botId);
      if (bot) {
        postEventLog(this.db, this.emitEvent, {
          bot,
          kind: "call_started",
          text: `📞 Call answered`,
          meta: { callId: call.id, answeredAt: new Date().toISOString(), startedAt: call.startedAt },
        });
      }
    }
    this.emitEvent("call.updated", call);
    return call;
  }

  async sendCallTurn(callId: string, text: string): Promise<{ call: VoiceCallSession; botReply: string }> {
    const call = this.calls.get(callId);
    if (!call) throw new Error("Call not found");
    const bot = this.db.getBot(call.botId);
    if (!bot) throw new Error("Bot not found");

    call.status = "active";
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    call.turns.push({
      id: `turn-${uuid().slice(0, 6)}`,
      speaker: "user",
      text,
      timestamp: nowTime,
    });

    const recentTurns = call.turns
      .slice(-6)
      .map((t) => `${t.speaker === "bot" ? bot.name : "User"}: ${t.text}`)
      .join("\n");

    const prompt =
      `[LIVE VOICE CALL — keep response brief, natural for Text-to-Speech, max 2-3 sentences. Execute any requested Task/CRM/Host/Composio actions immediately.]\n` +
      `Transcript:\n${recentTurns}\n\nUser just said aloud: "${text}"`;

    const msg = await this.orchestrator.runSingleBotTurn(bot, "bot", bot.id, prompt);
    call.turns.push({
      id: `turn-${uuid().slice(0, 6)}`,
      speaker: "bot",
      text: msg.content,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });

    this.emitEvent("call.updated", call);
    return { call, botReply: msg.content };
  }

  endCall(callId: string): VoiceCallSession {
    const call = this.calls.get(callId);
    if (!call) throw new Error("Call not found");
    call.status = "ended";
    call.endedAt = new Date().toISOString();
    const bot = this.db.getBot(call.botId);
    if (bot) {
      this.db.updateBot(bot.id, { status: "idle", statusText: "" });
      const durationMs = new Date(call.endedAt || Date.now()).getTime() - new Date(call.startedAt).getTime();
      const mins = Math.floor(durationMs / 60000);
      const secs = Math.round((durationMs % 60000) / 1000);
      postEventLog(this.db, this.emitEvent, {
        bot,
        kind: "call_ended",
        text: `📴 Call ended · duration ${mins > 0 ? `${mins}m ` : ""}${secs}s · ${call.turns.length} turns`,
        meta: { callId: call.id, startedAt: call.startedAt, endedAt: call.endedAt, durationMs, turns: call.turns.length },
      });
    }
    this.emitEvent("call.updated", call);
    return call;
  }
}
