import { v4 as uuid } from "uuid";
import { invokeProvider } from "../asp/providers.js";
import type { DabotDatabase } from "../db/database.js";
import type { Bot, MeetingSession } from "../types.js";
import type { Brain } from "./brain.js";
import type { TtsManager, TtsLang } from "./tts.js";
import type { VoiceDirectory } from "./voices.js";

export interface StandupConfig {
  enabled: boolean;
  /** 24h "HH:MM", server local time */
  time: string;
  lang: TtsLang;
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
  /** Empty = every bot in the active company (max 8). */
  botIds: string[];
  /** The user is a participant and gets a turn (waits up to userTurnSeconds). */
  userJoins: boolean;
  userTurnSeconds: number;
  lastRunDate: string;
}

export const DEFAULT_STANDUP: StandupConfig = {
  enabled: false,
  time: "09:30",
  lang: "en",
  days: [0, 1, 2, 3, 4],
  botIds: [],
  userJoins: true,
  userTurnSeconds: 45,
  lastRunDate: "",
};

const KEY = "standup.config";
const MAX_BOTS = 8;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowLabel = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

interface RunState {
  meeting: MeetingSession;
  aborted: boolean;
  userWaiter: ((text: string) => void) | null;
}

export class StandupEngine {
  private timer: NodeJS.Timeout | null = null;
  private runs = new Map<string, RunState>();

  constructor(
    private db: DabotDatabase,
    private brain: Brain,
    private tts: TtsManager,
    private voices: VoiceDirectory,
    private emit: (event: string, payload: unknown) => void
  ) {}

  // ---- schedule -------------------------------------------------------------
  getConfig(): StandupConfig {
    return { ...DEFAULT_STANDUP, ...this.db.getKv<Partial<StandupConfig>>(KEY, {}) };
  }

  setConfig(patch: Partial<StandupConfig>): StandupConfig {
    const cur = this.getConfig();
    const next: StandupConfig = {
      ...cur,
      ...patch,
      time: /^\d{2}:\d{2}$/.test(String(patch.time ?? cur.time)) ? String(patch.time ?? cur.time) : cur.time,
      lang: (patch.lang ?? cur.lang) === "ar" ? "ar" : "en",
      days: Array.isArray(patch.days) ? patch.days.filter((d) => d >= 0 && d <= 6) : cur.days,
      userTurnSeconds: Math.min(180, Math.max(10, Number(patch.userTurnSeconds ?? cur.userTurnSeconds))),
    };
    this.db.setKv(KEY, next);
    return next;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), 30_000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const r of this.runs.values()) r.aborted = true;
  }

  private async tick() {
    const cfg = this.getConfig();
    if (!cfg.enabled) return;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (cfg.lastRunDate === today || !cfg.days.includes(now.getDay())) return;
    const [h, m] = cfg.time.split(":").map(Number);
    if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
    this.setConfig({ lastRunDate: today });
    try {
      await this.run({ lang: cfg.lang, botIds: cfg.botIds, userJoined: false });
    } catch (e) {
      console.error("[standup] scheduled run failed:", e);
    }
  }

  // ---- user participation --------------------------------------------------
  /** Called when the user says something in a live standup (typed or from the mic). */
  userSpoke(meetingId: string, text: string, speaker: string): MeetingSession | null {
    const r = this.runs.get(meetingId);
    if (!r) return null;
    // The engine owns the live meeting object, so the user's line must be added here or the next save would drop it.
    this.addTurn(r.meeting, null, speaker, text, undefined, 0);
    this.db.saveMeeting(r.meeting);
    this.emit("meeting.updated", r.meeting);
    if (r.userWaiter) {
      const w = r.userWaiter;
      r.userWaiter = null;
      w(text);
    }
    return r.meeting;
  }

  abort(meetingId: string) {
    const r = this.runs.get(meetingId);
    if (r) {
      r.aborted = true;
      r.userWaiter?.("");
    }
  }

  isRunning(meetingId: string) {
    return this.runs.has(meetingId);
  }

  // ---- the standup itself ----------------------------------------------------
  /** Creates the meeting and starts running it in the background. Returns the live meeting immediately. */
  async run(opts: { lang: TtsLang; botIds?: string[]; userJoined: boolean; companyId?: string }): Promise<MeetingSession> {
    const settings = this.db.getSettings();
    const companyId = opts.companyId || settings.activeCompanyId || "";
    let bots = this.db.listBots(companyId || undefined);
    if (opts.botIds?.length) bots = bots.filter((b) => opts.botIds!.includes(b.id));
    bots = bots.slice(0, MAX_BOTS);
    if (!bots.length) throw new Error("No bots available for the standup.");
    // Facilitator first: the Chief of Staff if present.
    bots.sort((a, b) => (b.handle === "chief-of-staff" ? 1 : 0) - (a.handle === "chief-of-staff" ? 1 : 0));

    const day = new Date().toLocaleDateString(opts.lang === "ar" ? "ar-EG" : "en-US", { weekday: "long", month: "short", day: "numeric" });
    const meeting: MeetingSession = {
      id: `mtg-${uuid().slice(0, 8)}`,
      companyId,
      title: opts.lang === "ar" ? `الاجتماع اليومي — ${day}` : `Daily Standup — ${day}`,
      platform: "Dabot Meet",
      meetingUrl: "",
      browserListening: false,
      botIds: bots.map((b) => b.id),
      status: "live",
      transcript: [],
      actionItems: [],
      startedAt: new Date().toISOString(),
      endedAt: null,
      kind: "standup",
      lang: opts.lang,
      currentSpeakerId: null,
      userJoined: opts.userJoined,
    };
    this.db.saveMeeting(meeting);
    this.emit("meeting.updated", meeting);

    const state: RunState = { meeting, aborted: false, userWaiter: null };
    this.runs.set(meeting.id, state);
    void this.script(meeting, bots, state).finally(() => this.runs.delete(meeting.id));
    return meeting;
  }

  private async script(meeting: MeetingSession, bots: Bot[], state: RunState) {
    const lang = meeting.lang || "en";
    const settings = this.db.getSettings();
    const userName = settings.userName || "";
    const spokenUser = lang === "ar" && /[A-Za-z]/.test(userName) ? "" : userName;
    const updates: Array<{ bot: Bot; text: string }> = [];
    const facilitator = bots[0];

    try {
      // Let the front end render the room before anyone talks.
      await sleep(1500);

      const intro =
        lang === "ar"
          ? `صباح الخير يا فريق. نبدأ الاجتماع اليومي الآن. اليوم معنا ${bots.length} من الزملاء${meeting.userJoined ? (spokenUser ? ` وبالطبع ${spokenUser}` : " وبالطبع أنت") : ""}. سأبدأ أنا بتحديثي ثم نكمل بالترتيب.`
          : `Good morning, team. Let's start the daily standup. We have ${bots.length} of us here${meeting.userJoined ? (userName ? ` plus ${userName}` : " plus you") : ""}. I'll go first, then we'll go around in order.`;
      await this.say(meeting, facilitator, intro, state);

      for (let i = 0; i < bots.length && !state.aborted; i++) {
        const bot = bots[i];
        const text = await this.composeUpdate(bot, lang, updates, i === 0);
        updates.push({ bot, text });
        await this.say(meeting, bot, text, state);
      }

      let userSaid = "";
      if (meeting.userJoined && !state.aborted) {
        const cue =
          lang === "ar"
            ? `شكرًا لكم جميعًا. ${spokenUser ? spokenUser + "، " : ""}تفضّل بتحديثك، أو أخبرنا إن كان لديك أي أولويات لنا اليوم.`
            : `Thanks, everyone. ${userName ? userName + ", over to you" : "Over to you"}: any update, priorities, or blockers you want us to hear?`;
        await this.say(meeting, facilitator, cue, state);
        userSaid = await this.waitForUser(meeting, state);
        if (userSaid && !state.aborted) {
          const ack =
            lang === "ar" ? "علم وسيتم أخذ ذلك في الاعتبار. سنسجله في الذاكرة المشتركة." : "Noted. We'll take that into account, and I'm saving it to our shared brain.";
          await this.say(meeting, facilitator, ack, state);
        }
      }

      if (!state.aborted) {
        const wrap = await this.wrapUp(meeting, bots, updates, userSaid);
        meeting.summary = wrap.summary;
        await this.say(meeting, facilitator, wrap.spoken, state);
      }
    } catch (e) {
      console.error("[standup] failed:", e);
      this.addTurn(meeting, null, "System", `Standup stopped: ${e instanceof Error ? e.message : String(e)}`, undefined, 0);
    } finally {
      meeting.status = "ended";
      meeting.endedAt = new Date().toISOString();
      meeting.currentSpeakerId = null;
      this.db.saveMeeting(meeting);
      for (const b of bots) this.db.updateBot(b.id, { status: "idle", statusText: "" });
      this.emit("meeting.updated", meeting);
      this.toBrain(meeting, updates, state.aborted);
    }
  }

  // ---- speaking -----------------------------------------------------------------
  private addTurn(meeting: MeetingSession, bot: Bot | null, speaker: string, text: string, audioUrl: string | undefined, durationMs: number) {
    meeting.transcript.push({
      id: `tr-${uuid().slice(0, 6)}`,
      speaker,
      isBot: Boolean(bot),
      text,
      timestamp: nowLabel(),
      botId: bot?.id,
      audioUrl,
      durationMs,
    });
  }

  /** Synthesize the line, announce who is speaking, and hold the floor for as long as the audio lasts. */
  private async say(meeting: MeetingSession, bot: Bot, text: string, state: RunState) {
    if (state.aborted) return;
    const lang = meeting.lang || "en";
    const profile = this.voices.get(bot);
    let audioUrl: string | undefined;
    let durationMs = Math.max(2500, text.length * (lang === "ar" ? 75 : 62));
    try {
      const r = await this.tts.speak(text, {
        lang,
        voice: profile.enVoice,
        speed: lang === "ar" ? profile.arSpeed : profile.enSpeed,
        pitch: lang === "ar" ? profile.arPitch : profile.enPitch,
        pitchRange: lang === "ar" ? profile.arRange : profile.enRange,
      });
      audioUrl = `/api/audio/${r.file}`;
      durationMs = r.durationMs;
    } catch (e) {
      console.warn("[standup] TTS unavailable, falling back to text only:", e instanceof Error ? e.message : e);
    }
    this.db.updateBot(bot.id, { status: "in_meeting", statusText: "Speaking in standup" });
    this.addTurn(meeting, bot, bot.name, text, audioUrl, durationMs);
    meeting.currentSpeakerId = bot.id;
    this.db.saveMeeting(meeting);
    const turn = meeting.transcript[meeting.transcript.length - 1];
    this.emit("meeting.speaking", { meetingId: meeting.id, speakerId: bot.id, turn });
    this.emit("meeting.updated", meeting);
    await sleep(durationMs + 500);
    meeting.currentSpeakerId = null;
    this.db.updateBot(bot.id, { status: "in_meeting", statusText: "In standup" });
    this.db.saveMeeting(meeting);
    this.emit("meeting.speaking", { meetingId: meeting.id, speakerId: null });
    this.emit("meeting.updated", meeting);
    await sleep(350);
  }

  private async waitForUser(meeting: MeetingSession, state: RunState): Promise<string> {
    const secs = this.getConfig().userTurnSeconds;
    meeting.currentSpeakerId = "user";
    this.db.saveMeeting(meeting);
    this.emit("meeting.speaking", { meetingId: meeting.id, speakerId: "user", waiting: true, seconds: secs });
    const text = await new Promise<string>((resolve) => {
      const t = setTimeout(() => {
        state.userWaiter = null;
        resolve("");
      }, secs * 1000);
      state.userWaiter = (v) => {
        clearTimeout(t);
        resolve(v);
      };
    });
    meeting.currentSpeakerId = null;
    this.db.saveMeeting(meeting);
    this.emit("meeting.speaking", { meetingId: meeting.id, speakerId: null });
    return text.trim();
  }

  // ---- content ------------------------------------------------------------------
  private clean(text: string, lang: TtsLang): string {
    let t = text
      .replace(/\[DABOT_ACTION:[\s\S]*?\]\s*/g, " ")
      .replace(/<think>[\s\S]*?<\/think>/g, " ")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*_`#>~|]/g, "")
      .replace(/^\s*[-•\d.)]+\s+/gm, "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/\b(tsk|dl|mtg|doc|brn|bot)-[a-z0-9]+\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (lang === "ar") t = t.replace(/[A-Za-z][A-Za-z0-9_.-]*/g, " ").replace(/\s+/g, " ").trim(); // the Arabic model skips Latin
    // Keep standup updates short: at most 3 sentences.
    const sentences = t.match(/[^.!?؟…]+[.!?؟…]+|[^.!?؟…]+$/g) || [t];
    return sentences.slice(0, 3).join(" ").trim().slice(0, 520);
  }

  private async composeUpdate(bot: Bot, lang: TtsLang, previous: Array<{ bot: Bot; text: string }>, isFacilitator: boolean): Promise<string> {
    const tasks = this.db.listTasks(bot.companyId).filter((t) => t.assignedBotId === bot.id);
    const secret = this.db.getProviderSecret(bot.providerId);
    const brainCtx = this.brain.contextFor(`${bot.name} ${bot.title} standup ${tasks.map((t) => t.title).join(" ")}`, bot.companyId, 6, 1500);

    if (secret && secret.config.type !== "local-demo") {
      try {
        const system = [
          `You are ${bot.name} (${bot.title}), an AI teammate speaking aloud in the team's daily standup call.`,
          `Role: ${bot.description}`,
          `Your tasks: ${tasks.map((t) => `${t.title} (${t.status}, ${t.completionPercent}%)`).join("; ") || "none assigned"}`,
          brainCtx,
          previous.length ? `What teammates already said:\n${previous.slice(-3).map((p) => `${p.bot.name}: ${p.text}`).join("\n")}` : "",
          lang === "ar"
            ? "Speak in clear Modern Standard Arabic written ONLY in Arabic script. Never write Latin letters, digits or symbols; spell numbers out in words."
            : "Speak in natural conversational English.",
          "Output exactly 2 or 3 short spoken sentences: what you did yesterday, what you will do today, and a blocker only if you really have one. No markdown, no lists, no emojis, no IDs, no stage directions. Do not use any tools or actions.",
        ]
          .filter(Boolean)
          .join("\n\n");
        const res = await invokeProvider({
          bot,
          provider: secret.config,
          apiKey: secret.apiKey,
          model: bot.model || secret.config.defaultModel,
          reasoningEffort: "minimal",
          timeoutSeconds: 45,
          messages: [
            { role: "system", content: system },
            { role: "user", content: isFacilitator ? "Give your standup update now (you are the facilitator, keep it brief)." : "Give your standup update now." },
          ],
        });
        const out = this.clean(res.text || "", lang);
        if (out.length > 12) return out;
      } catch (e) {
        console.warn(`[standup] ${bot.name} model call failed, using template:`, e instanceof Error ? e.message : e);
      }
    }
    return this.templateUpdate(bot, lang, tasks);
  }

  private templateUpdate(bot: Bot, lang: TtsLang, tasks: ReturnType<DabotDatabase["listTasks"]>): string {
    const done = tasks.filter((t) => t.status === "done" || t.status === "review");
    const doing = tasks.filter((t) => t.status === "in_progress" || t.status === "todo");
    const blocked = tasks.filter((t) => t.priority === "urgent" && t.status !== "done");
    const clip = (s: string) => (lang === "ar" ? s : s).slice(0, 70);
    const arTitle = (t: { title: string }) => (/[؀-ۿ]/.test(t.title) ? t.title : "");
    if (lang === "ar") {
      const y = done.length ? `بالأمس أنجزت ${done.length === 1 ? "مهمة واحدة" : done.length + " مهام"}${arTitle(done[0]) ? ` منها ${clip(arTitle(done[0]))}` : ""}.` : "بالأمس تابعت أعمالي الجارية وراجعت الذاكرة المشتركة.";
      const td = doing.length ? `واليوم سأعمل على ${doing.length === 1 ? "مهمة واحدة" : doing.length + " مهام"}${arTitle(doing[0]) ? ` أهمها ${clip(arTitle(doing[0]))}` : ""}.` : "واليوم لا توجد مهام مسندة إليّ، وأنا جاهز لأي طلب.";
      const bl = blocked.length ? "ولدي عائق وأحتاج إلى مساعدة في مهمة عاجلة." : "ولا توجد عوائق.";
      return `${y} ${td} ${bl}`;
    }
    const recentDoc = this.brain.list(bot.companyId, { kind: "document", limit: 1 })[0];
    const docName = recentDoc ? recentDoc.tags[0] || "" : "";
    const role = bot.title.replace(/[^A-Za-z0-9 ,&'-]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    const y = done.length ? `Yesterday I finished ${done.length === 1 ? "one task" : done.length + " tasks"}${done[0] ? `, including ${clip(done[0].title)}` : ""}.` : `Yesterday I kept up with my ongoing work${role ? ` on ${role}` : ""}.`;
    const td = doing.length ? `Today I'm working on ${doing.length === 1 ? "one task" : doing.length + " tasks"}${doing[0] ? `, mainly ${clip(doing[0].title)}` : ""}.` : docName ? `Today I'll go through the new document ${docName.replace(/\.[a-z0-9]+$/i, "")} from our shared brain.` : "Today I have nothing assigned, so I'm free to pick up anything.";
    const bl = blocked.length ? "I do have a blocker: an urgent item needs a decision." : "No blockers on my side.";
    return `${y} ${td} ${bl}`;
  }

  private async wrapUp(meeting: MeetingSession, bots: Bot[], updates: Array<{ bot: Bot; text: string }>, userSaid: string) {
    const lang = meeting.lang || "en";
    const lines = updates.map((u) => `${u.bot.name}: ${u.text}`);
    if (userSaid) lines.push(`${this.db.getSettings().userName || "User"}: ${userSaid}`);
    const summary = lines.join("\n");
    const blockers = updates.filter((u) => /blocker|blocked|عائق|عوائق/i.test(u.text) && !/no blockers|no blocker|لا توجد عوائق/i.test(u.text));
    const spoken =
      lang === "ar"
        ? `شكرًا للجميع. انتهى الاجتماع اليومي. ${blockers.length ? `لدينا ${blockers.length === 1 ? "عائق واحد" : blockers.length + " عوائق"} نحتاج إلى متابعتها.` : "لا توجد عوائق مفتوحة."} تم حفظ كل شيء في الذاكرة المشتركة. نراكم غدًا.`
        : `Thanks, everyone. That's the standup. ${blockers.length ? `We have ${blockers.length} blocker${blockers.length > 1 ? "s" : ""} to follow up on.` : "No open blockers."} Everything is saved to our shared brain. See you tomorrow.`;
    void bots;
    return { summary, spoken };
  }

  private toBrain(meeting: MeetingSession, updates: Array<{ bot: Bot; text: string }>, aborted: boolean) {
    const date = meeting.startedAt.slice(0, 10);
    for (const u of updates) {
      this.brain.remember({
        companyId: meeting.companyId,
        kind: "standup",
        source: `meeting:${meeting.id}#${u.bot.id}`,
        botId: u.bot.id,
        title: `${u.bot.name} standup ${date}`,
        content: u.text,
        tags: ["standup", date],
        importance: 3,
      });
    }
    const user = meeting.transcript.find((t) => !t.isBot && t.speaker !== "System" && t.text.trim());
    if (user) {
      this.brain.remember({
        companyId: meeting.companyId,
        kind: "decision",
        source: `meeting:${meeting.id}#user`,
        title: `User direction in standup ${date}`,
        content: `${user.speaker} said in the ${date} standup: ${user.text}`,
        tags: ["standup", "user", date],
        importance: 4,
      });
    }
    this.brain.remember({
      companyId: meeting.companyId,
      kind: "meeting",
      source: `meeting:${meeting.id}`,
      title: meeting.title,
      content: `${aborted ? "(stopped early) " : ""}${meeting.summary || meeting.transcript.map((t) => `${t.speaker}: ${t.text}`).join(" ")}`.slice(0, 2400),
      tags: ["standup", date],
      importance: 3,
    });
  }
}
