import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Plus,
  Send,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api } from "../lib/api";
import type { Bot, MeetingSession } from "../types/dabot";
import { BotMark } from "./BotMark";
import { BrandIcon, detectModelBrand } from "./BrandIcons";

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface MeetingsViewProps {
  language: "en" | "ar";
  meetings: MeetingSession[];
  bots: Bot[];
  onCreateMeeting: (body: {
    title: string;
    platform: string;
    meetingUrl?: string;
    joinViaBrowser?: boolean;
    botIds: string[];
  }) => Promise<void>;
  onSendUtterance: (meetingId: string, text: string) => Promise<void>;
  onEndMeeting: (meetingId: string) => Promise<void>;
  onCallBot: (botId: string, reason?: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const MeetingsView: React.FC<MeetingsViewProps> = ({
  language,
  meetings,
  bots,
  onCreateMeeting,
  onSendUtterance,
  onEndMeeting,
  onCallBot,
  onRefresh,
}) => {
  const isAr = language === "ar";
  const [selectedId, setSelectedId] = useState<string>(meetings[0]?.id || "");
  const [utterance, setUtterance] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newPlatform, setNewPlatform] = useState("Dabot Meet");
  const [joinBotIds, setJoinBotIds] = useState<string[]>(bots.slice(0, 1).map((b) => b.id));
  const [joining, setJoining] = useState(false);

  const [micListening, setMicListening] = useState(false);
  const [ttsReplies, setTtsReplies] = useState(true);
  const recRef = useRef<SpeechRecLike | null>(null);
  const lastBotMsgRef = useRef<string>("");

  const active = meetings.find((m) => m.id === selectedId) || meetings[0];
  const invitedBots = active ? bots.filter((b) => active.botIds.includes(b.id)) : [];

  // Speak new Bot meeting chime-ins aloud when enabled
  useEffect(() => {
    if (!active || !ttsReplies) return;
    const latestBot = [...active.transcript].reverse().find((t) => t.isBot);
    if (!latestBot || latestBot.id === lastBotMsgRef.current) return;
    lastBotMsgRef.current = latestBot.id;
    try {
      if ("speechSynthesis" in window) {
        const utt = new SpeechSynthesisUtterance(latestBot.text.replace(/[*_`#]/g, ""));
        utt.lang = /[\u0600-\u06FF]/.test(latestBot.text) ? "ar-EG" : "en-US";
        window.speechSynthesis.speak(utt);
      }
    } catch {
      // Ignore
    }
  }, [active?.transcript, ttsReplies]);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
    };
  }, []);

  const toggleMicListener = () => {
    if (!active) return;
    if (micListening) {
      recRef.current?.stop();
      recRef.current = null;
      setMicListening(false);
      return;
    }

    const SR =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecLike; webkitSpeechRecognition?: new () => SpeechRecLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecLike }).webkitSpeechRecognition;

    if (!SR) {
      alert(isAr ? "الميكروفون غير متاح في هذه البيئة، اكتب النص بالأسفل." : "SpeechRecognition unavailable here; type notes below.");
      return;
    }

    const rec = new SR();
    rec.lang = isAr ? "ar-EG" : "en-US";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          const text = ev.results[i][0]?.transcript?.trim();
          if (text) void onSendUtterance(active.id, text);
        }
      }
    };
    rec.onend = () => setMicListening(false);
    rec.onerror = () => setMicListening(false);
    rec.start();
    recRef.current = rec;
    setMicListening(true);
  };

  return (
    <div className="flex flex-1 overflow-hidden bg-[var(--bg-canvas)]">
      {/* Sidebar: Create / Join Meeting + Direct Voice Call */}
      <div className="w-80 shrink-0 overflow-y-auto border-e border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          {isAr ? "اجتماعات ومكالمات السيستم" : "System Meetings & Voice Calls"}
        </div>

        {/* Start In-System Meeting (Dabot Meet / Audio) */}
        <div className="mt-3 space-y-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={isAr ? "عنوان الاجتماع..." : "Meeting title..."}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 outline-none"
          />
          <div className="flex gap-1.5">
            <select
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value)}
              className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 outline-none"
            >
              <option value="Dabot Meet">{isAr ? "اجتماع داخلي (Outbox Meet)" : "Outbox Meet"}</option>
              <option value="Dabot Audio">{isAr ? "مكالمة صوتية (Outbox Audio)" : "Outbox Audio"}</option>
            </select>
            <button
              disabled={joining || bots.length === 0}
              onClick={async () => {
                setJoining(true);
                try {
                  await onCreateMeeting({
                    title: newTitle.trim() || (isAr ? "اجتماع مباشر مع الفريق" : "Live Team Sync"),
                    platform: newPlatform,
                    joinViaBrowser: false,
                    botIds: joinBotIds.length ? joinBotIds : bots.slice(0, 1).map((b) => b.id),
                  });
                  setNewTitle("");
                } finally {
                  setJoining(false);
                }
              }}
              className="flex items-center gap-1 whitespace-nowrap rounded-xl bg-[var(--text-primary)] px-3 py-1.5 font-medium text-[var(--bg-surface)] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{joining ? "..." : (isAr ? "بدء" : "Start")}</span>
            </button>
          </div>

          {/* Select Bots to send into meeting */}
          {bots.length > 0 && (
            <div>
              <div className="mb-1 text-[10.5px] font-medium text-[var(--text-secondary)]">
                {isAr ? "البوتات الحاضرة للاجتماع:" : "Bots joining & listening:"}
              </div>
              <div className="flex flex-wrap gap-1">
                {bots.map((b) => {
                  const picked = joinBotIds.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        setJoinBotIds((prev) => (prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id]))
                      }
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium transition ${
                        picked
                          ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                          : "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Direct Voice Calls Launcher */}
        {bots.length > 0 && (
          <div className="mt-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
              <PhoneCall className="h-3.5 w-3.5" />
              <span>{isAr ? "مكالمة صوتية فورية مع البوت" : "Instant Bot Voice Call"}</span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {isAr ? "دع أي بوت يتصل بك ويتكلم معك مباشرة:" : "Have a Bot call you right now for hands-free voice chat:"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {bots.slice(0, 4).map((b) => (
                <button
                  key={b.id}
                  onClick={() => void onCallBot(b.id, "Executive voice check-in")}
                  className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium hover:bg-emerald-500/15"
                >
                  <PhoneCall className="h-3 w-3 text-emerald-500" />
                  <span>{b.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Saved Meetings List */}
        <div className="mt-4 space-y-1.5">
          {meetings.map((m) => (
            <button
              key={m.id}
              onClick={() => setSelectedId(m.id)}
              className={`w-full rounded-2xl p-3 text-left transition ${
                active?.id === m.id ? "bg-[var(--bg-subtle)]" : "hover:bg-[var(--bg-canvas)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold">{m.title}</span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                    m.status === "live" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-neutral-500/15 text-neutral-500"
                  }`}
                >
                  {m.status}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                {m.platform}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Meeting Studio */}
      {active ? (
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Video className="h-3.5 w-3.5" />
                <span>{active.platform}</span>
              </div>
              <h1 className="mt-0.5 text-2xl font-semibold">{active.title}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {active.status === "live" && (
                <>
                  <button
                    onClick={toggleMicListener}
                    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                      micListening
                        ? "bg-emerald-600 text-white"
                        : "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    }`}
                  >
                    {micListening ? <Mic className="h-3.5 w-3.5 animate-pulse" /> : <MicOff className="h-3.5 w-3.5" />}
                    <span>{micListening ? (isAr ? "يستمع للمايك..." : "Listening to Mic...") : (isAr ? "تفعيل الاستماع للصوت" : "Listen to Audio")}</span>
                  </button>

                  <button
                    onClick={() => setTtsReplies((v) => !v)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                    title="Speak Bot replies aloud"
                  >
                    {ttsReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  </button>

                  <button
                    onClick={() => void onEndMeeting(active.id)}
                    className="flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-1.5 text-xs font-medium text-white"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                    <span>{isAr ? "مغادرة" : "Leave"}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Participating Listening Bots + Live Browser View */}
          <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 lg:col-span-2">
              {invitedBots.length === 0 ? (
                <span className="text-xs text-[var(--text-secondary)]">No bots assigned to this meeting.</span>
              ) : (
                invitedBots.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-[var(--bg-canvas)] px-3 py-2"
                  >
                    <BotMark shape={b.shape} color={b.color} size={36} status="in_meeting" />
                    <div>
                      <div className="text-xs font-semibold">{b.name}</div>
                      <div className="flex items-center gap-1 text-[10.5px] text-emerald-600 dark:text-emerald-400">
                        <BrandIcon brand={detectModelBrand(b.model)} size={12} />
                        <span className="font-mono">{b.model}</span>
                        <span>• {active.status === "live" ? "Listening" : "Ended"}</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* In-System Audio & Call Status */}
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs">
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <Volume2 className="h-4 w-4 text-emerald-600" />
                <span>
                  {isAr
                    ? "اجتماع داخلي عبر السيستم (صوت + نص)"
                    : "In-System Meeting (Voice + Transcript)"}
                </span>
              </div>
              {active.status === "live" && invitedBots[0] && (
                <button
                  onClick={() => void onCallBot(invitedBots[0].id, active.title)}
                  className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:opacity-90"
                >
                  {isAr ? "مكالمة صوتية" : "Voice Call"}
                </button>
              )}
            </div>
          </div>

          {/* Live Transcript + Extracted Action Items */}
          <div className="mt-4 grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-3">
            <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-2">
              <div className="border-b border-[var(--border-hairline)] px-4 py-2.5 text-xs font-semibold">
                {isAr ? "النص المباشر للاجتماع ومداخلات البوتات" : "Live Meeting Transcript & Bot Chime-ins"}
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {active.transcript.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
                    {isAr
                      ? "فعّل الميكروفون أو انضم لرابط Zoom/Meet ليبدأ البوت بالاستماع وتسجيل الكلام تلقائياً."
                      : "Turn on Listen to Audio or join a Zoom / Meet URL — spoken words stream here live."}
                  </div>
                ) : (
                  active.transcript.map((item) => (
                    <div key={item.id} className="text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`font-semibold ${item.isBot ? "text-emerald-600 dark:text-emerald-400" : ""}`}>
                          {item.speaker}
                        </span>
                        <span className="text-[10.5px] text-[var(--text-secondary)]">{item.timestamp}</span>
                      </div>
                      <p className="mt-0.5 leading-relaxed text-[var(--text-primary)]">{item.text}</p>
                    </div>
                  ))
                )}
              </div>
              {active.status === "live" && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!utterance.trim()) return;
                    const txt = utterance.trim();
                    setUtterance("");
                    await onSendUtterance(active.id, txt);
                  }}
                  className="flex items-center gap-2 border-t border-[var(--border-hairline)] p-3"
                >
                  <Mic className="h-4 w-4 text-[var(--text-secondary)]" />
                  <input
                    value={utterance}
                    onChange={(e) => setUtterance(e.target.value)}
                    placeholder={isAr ? "تحدث أو اسأل البوت داخل الاجتماع..." : "Speak or ask a Bot in the meeting..."}
                    className="flex-1 bg-transparent text-xs outline-none"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-3 py-1 text-xs font-medium text-[var(--bg-surface)]"
                  >
                    <Send className="h-3 w-3" />
                    <span>{isAr ? "إرسال" : "Send"}</span>
                  </button>
                </form>
              )}
            </div>

            <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="text-xs font-semibold">{isAr ? "مهام ومتابعات مستخرجة" : "Follow-through Actions"}</div>
              <div className="mt-3 flex-1 space-y-2 overflow-y-auto">
                {active.actionItems.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Action items mentioned during the call appear here automatically.
                  </p>
                ) : (
                  active.actionItems.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs"
                    >
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <div>
                        <div className="font-medium">{act.title}</div>
                        <div className="mt-0.5 text-[10.5px] text-[var(--text-secondary)]">{act.status}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--text-secondary)]">
          {isAr ? "ابدأ اجتماعاً أو الصق رابط Zoom / Google Meet من القائمة الجانبية." : "Start a meeting or paste a Zoom / Meet URL on the side."}
        </div>
      )}
    </div>
  );
};
