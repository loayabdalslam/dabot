import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Captions, Mic, MicOff, Phone, PhoneOff, Play, Send, Volume2, VolumeX, Users } from "lucide-react";
import { api, resolveUrl, subscribeEvents } from "../lib/api";
import type { Bot, MeetingSession, StandupConfig, TtsStatus, VoicesPayload } from "../types/dabot";
import { BotMark } from "./BotMark";

interface Props {
  language: "en" | "ar";
  meetings: MeetingSession[];
  bots: Bot[];
  userName: string;
  onRefresh: () => Promise<void>;
  /** Opens a normal two-way voice call with this bot (works any time, spoken through the local models). */
  onCallBot: (botId: string) => Promise<void>;
}

type Tab = "transcript" | "voices" | "schedule";
interface SpeakingPayload {
  meetingId: string;
  speakerId: string | null;
  waiting?: boolean;
  seconds?: number;
  turn?: MeetingSession["transcript"][number];
}
interface RecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYS_AR = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const StandupView: React.FC<Props> = ({ language, meetings, bots, userName, onRefresh, onCallBot }) => {
  const isAr = language === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);

  const standups = useMemo(() => meetings.filter((m) => m.kind === "standup"), [meetings]);
  const live = standups.find((m) => m.status === "live") || null;
  const [pickedId, setPickedId] = useState<string | null>(null);
  const meeting = (pickedId && standups.find((m) => m.id === pickedId)) || live || standups[0] || null;

  const [lang, setLang] = useState<"en" | "ar">(language);
  const [joinAsMe, setJoinAsMe] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [speakerId, setSpeakerId] = useState<string | null>(null);
  const [caption, setCaption] = useState<{ speaker: string; text: string } | null>(null);
  const [userWait, setUserWait] = useState<{ seconds: number; until: number } | null>(null);
  const [level, setLevel] = useState(0);
  const [tab, setTab] = useState<Tab>("transcript");
  const [tts, setTts] = useState<TtsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [typed, setTyped] = useState("");
  const [listening, setListening] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef(0);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
  const meetingIdRef = useRef<string | null>(null);
  meetingIdRef.current = meeting?.id ?? null;
  const recRef = useRef<RecLike | null>(null);
  const transcriptEnd = useRef<HTMLDivElement | null>(null);

  const participants = useMemo(() => {
    if (!meeting) return bots.slice(0, 8);
    const ids = meeting.botIds.length ? meeting.botIds : bots.map((b) => b.id);
    return ids.map((id) => bots.find((b) => b.id === id)).filter((b): b is Bot => Boolean(b));
  }, [meeting, bots]);

  const refreshTts = useCallback(() => void api.ttsStatus().then(setTts).catch(() => setTts(null)), []);
  useEffect(() => {
    refreshTts();
    const t = setInterval(refreshTts, 8000);
    return () => clearInterval(t);
  }, [refreshTts]);

  // ---- audio playback with a real level meter ----
  const startMeter = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const buf = new Uint8Array(analyser.fftSize);
    const loop = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += (v - 128) * (v - 128);
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) / 40));
      rafRef.current = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(rafRef.current);
    loop();
  }, []);

  const playTurn = useCallback(
    async (turn: NonNullable<SpeakingPayload["turn"]>, meetingLang: "en" | "ar") => {
      if (!soundRef.current) return;
      if (!turn.audioUrl) {
        // TTS sidecar was down for this line: fall back to the browser voice.
        if ("speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(turn.text);
          u.lang = meetingLang === "ar" ? "ar-EG" : "en-US";
          window.speechSynthesis.speak(u);
        }
        return;
      }
      let el = audioRef.current;
      if (!el) {
        el = new Audio();
        el.crossOrigin = "anonymous";
        audioRef.current = el;
      }
      if (!ctxRef.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctxRef.current = new Ctx();
        const src = ctxRef.current.createMediaElementSource(el);
        const an = ctxRef.current.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        an.connect(ctxRef.current.destination);
        analyserRef.current = an;
      }
      try {
        await ctxRef.current.resume();
        el.src = resolveUrl(turn.audioUrl);
        el.onended = () => {
          cancelAnimationFrame(rafRef.current);
          setLevel(0);
        };
        await el.play();
        setNeedsGesture(false);
        startMeter();
      } catch {
        setNeedsGesture(true);
      }
    },
    [startMeter]
  );

  useEffect(() => {
    return subscribeEvents((event, payload) => {
      if (event !== "meeting.speaking") return;
      const p = payload as SpeakingPayload;
      if (p.meetingId !== meetingIdRef.current) return;
      setSpeakerId(p.speakerId);
      if (p.speakerId === "user" && p.waiting) setUserWait({ seconds: p.seconds || 45, until: Date.now() + (p.seconds || 45) * 1000 });
      else setUserWait(null);
      if (p.turn) {
        setCaption({ speaker: p.turn.speaker, text: p.turn.text });
        void playTurn(p.turn, (meetingForLang() as "en" | "ar") || "en");
      }
      if (!p.speakerId) setCaption((c) => c); // keep the last caption visible until the next line
    });
    function meetingForLang() {
      return standups.find((m) => m.id === meetingIdRef.current)?.lang || lang;
    }
  }, [playTurn, standups, lang]);

  useEffect(() => {
    transcriptEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [meeting?.transcript.length]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      audioRef.current?.pause();
      recRef.current?.stop();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    []
  );

  const activeSpeaker = speakerId ?? (live ? live.currentSpeakerId ?? null : null);

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      // Unlock audio inside the click gesture.
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!ctxRef.current) ctxRef.current = new Ctx();
      await ctxRef.current.resume();
      const m = await api.startStandup({ lang, userJoined: joinAsMe });
      setPickedId(m.id);
      setCaption(null);
      setTab("transcript");
      await onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message.slice(0, 240) : String(e));
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    if (!meeting) return;
    await api.stopStandup(meeting.id);
    audioRef.current?.pause();
    await onRefresh();
  };

  const sendUser = async (text: string) => {
    const t = text.trim();
    if (!meeting || !t) return;
    setTyped("");
    await api.addMeetingUtterance(meeting.id, { speaker: userName || tr("You", "أنت"), text: t, askBots: false });
    await onRefresh();
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const Rec = (window as unknown as { SpeechRecognition?: new () => RecLike; webkitSpeechRecognition?: new () => RecLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => RecLike }).webkitSpeechRecognition;
    if (!Rec) {
      setError(tr("Speech recognition isn't available in this browser; type your update instead.", "التعرّف على الصوت غير متاح هنا، اكتب تحديثك بدلًا من ذلك."));
      return;
    }
    const r = new Rec();
    r.lang = (meeting?.lang || lang) === "ar" ? "ar-EG" : "en-US";
    r.continuous = false;
    r.interimResults = true;
    r.onresult = (ev) => {
      const parts = Array.from(ev.results);
      const text = parts.map((x) => x[0].transcript).join(" ");
      setTyped(text);
      if (parts[parts.length - 1]?.isFinal) void sendUser(text);
    };
    r.onend = () => setListening(false);
    recRef.current = r;
    setListening(true);
    r.start();
  };

  const secondsLeft = userWait ? Math.max(0, Math.ceil((userWait.until - Date.now()) / 1000)) : 0;
  const [, force] = useState(0);
  useEffect(() => {
    if (!userWait) return;
    const t = setInterval(() => force((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [userWait]);

  const running = Boolean(live);
  const userSpeaking = activeSpeaker === "user";
  const cols = participants.length + 1 <= 2 ? 2 : participants.length + 1 <= 4 ? 2 : participants.length + 1 <= 6 ? 3 : 4;

  return (
    <div className="flex min-h-0 flex-1 bg-[var(--bg-canvas)]" dir={isAr ? "rtl" : "ltr"}>
      {/* ---- Meet stage ---- */}
      <div className="flex min-w-0 flex-1 flex-col p-5">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              {tr("Dabot Meet · shared Brain", "Dabot Meet · العقل المشترك")}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">{meeting?.title || tr("Daily Standup", "الاجتماع اليومي")}</h1>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              running ? "bg-red-500/15 text-red-600 dark:text-red-300" : "bg-[var(--bg-hover,rgba(0,0,0,.06))] text-[var(--text-secondary)]"
            }`}
          >
            {running ? tr("● LIVE", "● مباشر") : meeting ? tr("Ended", "انتهى") : tr("Not started", "لم يبدأ")}
          </span>
          <TtsChip tts={tts} isAr={isAr} onStart={() => void api.ttsStart().then(setTts).catch(refreshTts)} />
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {!running && (
              <>
                <div className="flex overflow-hidden rounded-lg border border-[var(--border-hairline)] text-xs">
                  {(["en", "ar"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLang(l)}
                      className={`px-3 py-1.5 ${lang === l ? "bg-[var(--text-primary,#111)] text-[var(--bg-canvas,#fff)]" : ""}`}
                    >
                      {l === "en" ? "English" : "العربية"}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={joinAsMe} onChange={(e) => setJoinAsMe(e.target.checked)} />
                  {tr("I'm joining", "سأشارك أنا")}
                </label>
                <button
                  type="button"
                  disabled={busy || bots.length === 0}
                  onClick={() => void start()}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  {tr("Start standup now", "ابدأ الاجتماع الآن")}
                </button>
              </>
            )}
          </div>
        </div>
        {error && <div className="mb-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">{error}</div>}
        {bots.length === 0 && (
          <div className="mb-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs">{tr("Create at least one bot to hold a standup.", "أنشئ بوتًا واحدًا على الأقل لعقد الاجتماع.")}</div>
        )}

        {/* Tiles */}
        <div className="relative flex min-h-0 flex-1 flex-col rounded-2xl bg-[#202124] p-3" dir="ltr">
          <div className="grid min-h-0 flex-1 gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: "minmax(0, 1fr)" }}>
            {participants.map((b) => (
              <Tile
                key={b.id}
                name={b.name}
                sub={b.title}
                speaking={activeSpeaker === b.id}
                level={activeSpeaker === b.id ? level : 0}
                muted={activeSpeaker !== b.id}
                accent={b.color}
                label={activeSpeaker === b.id ? tr("Speaking", "يتحدث") : ""}
                onCall={() => void onCallBot(b.id)}
                callTitle={tr("Call " + b.name, "اتصل بـ " + b.name)}
              >
                <BotMark shape={b.shape} color={b.color} size={72} status={activeSpeaker === b.id ? "working" : "idle"} />
              </Tile>
            ))}
            <Tile
              name={userName || tr("You", "أنت")}
              sub={userName ? tr("You", "أنت") : ""}
              speaking={userSpeaking}
              level={userSpeaking ? 0.35 : 0}
              muted={!userSpeaking}
              accent="#60a5fa"
              label={userSpeaking ? (secondsLeft ? `${tr("Your turn", "دورك")} · ${secondsLeft}s` : tr("Speaking", "يتحدث")) : ""}
            >
              <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-sky-500 text-3xl font-semibold text-white">
                {(userName || "Y").slice(0, 1).toUpperCase()}
              </div>
            </Tile>
          </div>

          {/* Captions */}
          <div className="mx-auto mt-3 min-h-[3.2rem] w-full max-w-3xl rounded-xl bg-black/60 px-4 py-2.5 text-center text-white" dir={meeting?.lang === "ar" ? "rtl" : "ltr"}>
            {caption ? (
              <>
                <span className="me-2 text-xs font-semibold text-sky-300">{caption.speaker}</span>
                <span className="text-sm leading-relaxed">{caption.text}</span>
              </>
            ) : (
              <span className="flex items-center justify-center gap-1.5 text-xs text-white/50">
                <Captions className="h-4 w-4" /> {tr("Live captions appear here", "الترجمة الحية تظهر هنا")}
              </span>
            )}
          </div>

          {/* Controls */}
          <div className="mt-3 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              disabled={!running}
              title={tr("Speak your update", "تحدّث بتحديثك")}
              className={`flex h-11 w-11 items-center justify-center rounded-full text-white disabled:opacity-40 ${listening ? "bg-red-500" : "bg-white/15 hover:bg-white/25"}`}
            >
              {listening ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setSoundOn((s) => !s);
                if (soundOn) {
                  audioRef.current?.pause();
                  window.speechSynthesis?.cancel();
                }
              }}
              title={tr("Sound", "الصوت")}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              {soundOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </button>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void sendUser(typed)}
              disabled={!running}
              dir="auto"
              placeholder={userSpeaking ? tr("It's your turn — type or press the mic", "دورك الآن — اكتب أو اضغط الميكروفون") : tr("Type something to say…", "اكتب ما تريد قوله…")}
              className="h-11 w-72 rounded-full bg-white/10 px-4 text-sm text-white placeholder-white/40 outline-none disabled:opacity-40"
            />
            <button
              type="button"
              onClick={() => void sendUser(typed)}
              disabled={!running || !typed.trim()}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white disabled:opacity-40"
            >
              <Send className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => void end()}
              disabled={!running}
              title={tr("End call", "إنهاء")}
              className="flex h-11 w-14 items-center justify-center rounded-full bg-red-600 text-white disabled:opacity-40"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
          {needsGesture && (
            <button
              type="button"
              onClick={() => {
                setNeedsGesture(false);
                void audioRef.current?.play().then(startMeter);
              }}
              className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-amber-500 px-4 py-1.5 text-xs font-medium text-black"
            >
              {tr("Click to enable sound", "اضغط لتفعيل الصوت")}
            </button>
          )}
        </div>
      </div>

      {/* ---- Side panel ---- */}
      <aside className="flex w-[22rem] shrink-0 flex-col border-s border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex border-b border-[var(--border-hairline)] text-xs">
          {(
            [
              ["transcript", tr("Transcript", "النص"), <Users key="u" className="h-3.5 w-3.5" />],
              ["voices", tr("Voices", "الأصوات"), <Volume2 key="v" className="h-3.5 w-3.5" />],
              ["schedule", tr("Daily schedule", "الجدولة اليومية"), <CalendarClock key="c" className="h-3.5 w-3.5" />],
            ] as Array<[Tab, string, React.ReactNode]>
          ).map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`flex flex-1 items-center justify-center gap-1.5 px-2 py-3 ${tab === k ? "border-b-2 border-emerald-600 font-semibold" : "text-[var(--text-secondary)]"}`}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === "transcript" && (
            <div className="space-y-3">
              {standups.length > 1 && (
                <select
                  value={meeting?.id || ""}
                  onChange={(e) => setPickedId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-transparent px-2 py-1.5 text-xs"
                >
                  {standups.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} {m.status === "live" ? "●" : ""}
                    </option>
                  ))}
                </select>
              )}
              {!meeting && <p className="text-sm text-[var(--text-secondary)]">{tr("No standups yet. Start one, or schedule a daily run.", "لا توجد اجتماعات بعد. ابدأ واحدًا أو فعّل الجدولة اليومية.")}</p>}
              {meeting?.transcript.map((t) => (
                <div key={t.id} dir="auto" className={`rounded-xl px-3 py-2 text-sm ${t.botId && t.botId === activeSpeaker ? "bg-emerald-500/10 ring-1 ring-emerald-500/40" : "bg-[var(--bg-canvas)]"}`}>
                  <div className="mb-0.5 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary,inherit)]">{t.speaker}</span>
                    <span>{t.timestamp}</span>
                    {t.audioUrl && <Volume2 className="h-3 w-3" />}
                  </div>
                  {t.text}
                </div>
              ))}
              <div ref={transcriptEnd} />
              {meeting?.status === "ended" && meeting.transcript.length > 0 && (
                <p className="text-[11px] text-[var(--text-secondary)]">{tr("Saved to the Brain.", "تم الحفظ في الـ Brain.")}</p>
              )}
            </div>
          )}
          {tab === "voices" && <VoicesPanel isAr={isAr} />}
          {tab === "schedule" && <SchedulePanel isAr={isAr} bots={bots} />}
        </div>
      </aside>
    </div>
  );
};

const Tile: React.FC<{
  name: string;
  sub: string;
  speaking: boolean;
  level: number;
  muted: boolean;
  accent: string;
  label: string;
  onCall?: () => void;
  callTitle?: string;
  children: React.ReactNode;
}> = ({ name, sub, speaking, level, muted, accent, label, onCall, callTitle, children }) => (
  <div
    className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-[#3c4043] transition-all duration-150"
    style={{
      boxShadow: speaking ? `0 0 0 3px ${accent}, 0 0 ${12 + level * 40}px ${accent}` : "none",
      transform: speaking ? `scale(${1 + level * 0.015})` : "none",
    }}
  >
    <div style={{ transform: speaking ? `scale(${1 + level * 0.25})` : "scale(1)", transition: "transform 80ms" }}>{children}</div>
    {speaking && (
      <div className="absolute end-3 top-3 flex h-6 w-6 items-end justify-center gap-[2px] rounded-full bg-sky-500 p-1.5">
        {[0.5, 1, 0.65].map((k, i) => (
          <span key={i} className="w-[3px] rounded bg-white" style={{ height: `${30 + level * 70 * k}%`, transition: "height 70ms" }} />
        ))}
      </div>
    )}
    {muted && (
      <div className="absolute end-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white">
        <MicOff className="h-3.5 w-3.5" />
      </div>
    )}
    {onCall && (
      <button type="button" onClick={onCall} title={callTitle} className="absolute bottom-2 end-3 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white opacity-80 hover:opacity-100">
        <Phone className="h-3.5 w-3.5" />
      </button>
    )}
    {label && <div className="absolute start-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-emerald-300">{label}</div>}
    <div className="absolute bottom-2 start-3 end-12 flex min-w-0 items-center gap-1.5 rounded-md bg-black/50 px-2 py-0.5 text-xs text-white">
      <bdi dir="auto" className="min-w-0 max-w-[60%] shrink-0 truncate font-semibold" style={{ unicodeBidi: "isolate" }}>
        {name}
      </bdi>
      {sub && (
        <bdi dir="auto" className="min-w-0 flex-1 truncate text-white/55" style={{ unicodeBidi: "isolate" }}>
          {sub}
        </bdi>
      )}
    </div>
  </div>
);

const TtsChip: React.FC<{ tts: TtsStatus | null; isAr: boolean; onStart: () => void }> = ({ tts, isAr, onStart }) => {
  const state = tts?.state || "stopped";
  const color = state === "ready" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : state === "starting" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-red-500/15 text-red-600 dark:text-red-300";
  const text = state === "ready" ? (isAr ? "الصوت جاهز" : "Voices ready") : state === "starting" ? (isAr ? "تحميل الموديلات…" : "Loading models…") : isAr ? "الصوت متوقف" : "Voice engine off";
  return (
    <button type="button" onClick={state === "ready" ? undefined : onStart} title={tts?.error || tts?.models.map((m) => m.id).join(" · ")} className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${color}`}>
      {text}
    </button>
  );
};

const VoicesPanel: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const [data, setData] = useState<VoicesPayload | null>(null);
  const [playing, setPlaying] = useState("");
  const [err, setErr] = useState("");
  const load = () => void api.getVoices().then(setData).catch((e) => setErr(String(e)));
  useEffect(load, []);
  if (!data) return <p className="text-sm text-[var(--text-secondary)]">{err || "…"}</p>;
  const preview = async (botId: string, l: "en" | "ar") => {
    setPlaying(botId + l);
    setErr("");
    try {
      const r = await api.previewVoice(botId, l);
      const a = new Audio(resolveUrl(r.audioUrl));
      a.onended = () => setPlaying("");
      await a.play();
    } catch (e) {
      setErr(e instanceof Error ? e.message.slice(0, 200) : String(e));
      setPlaying("");
    }
  };
  const save = async (botId: string, patch: Parameters<typeof api.saveVoice>[1]) => {
    await api.saveVoice(botId, patch);
    load();
  };
  return (
    <div className="space-y-4">
      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
        {tr(data.notes.en, "tiny-voca-english: ٨ أصوات بلكنة أمريكية.")}
        <br />
        {tr(data.notes.ar, "tiny-voca-arabic: صوت واحد بالفصحى؛ نميّز بين البوتات بدرجة الصوت والسرعة والتنغيم.")}
      </p>
      {err && <div className="rounded-lg bg-red-500/10 px-2 py-1.5 text-[11px] text-red-600">{err}</div>}
      {data.bots.map((b) => (
        <div key={b.botId} className="space-y-2 rounded-xl border border-[var(--border-hairline)] p-3">
          <div className="flex items-center gap-2">
            <BotMark shape={b.shape} color={b.color} size={26} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{b.name}</div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">{b.spokenArabic}</div>
            </div>
          </div>
          <label className="block text-[11px] text-[var(--text-secondary)]">
            {tr("English voice", "الصوت الإنجليزي")}
            <select
              value={b.profile.enVoice}
              onChange={(e) => void save(b.botId, { enVoice: e.target.value })}
              className="mt-0.5 w-full rounded-md border border-[var(--border-hairline)] bg-transparent px-2 py-1 text-xs text-[var(--text-primary,inherit)]"
            >
              {data.englishVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id} · {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[11px] text-[var(--text-secondary)]">
            {tr("Arabic pitch", "درجة الصوت العربي")}: {b.profile.arPitch > 0 ? "+" : ""}
            {b.profile.arPitch.toFixed(1)} {tr("semitones", "نغمة")}
            <input type="range" min={-6} max={6} step={0.5} value={b.profile.arPitch} onChange={(e) => void save(b.botId, { arPitch: Number(e.target.value) })} className="w-full" />
          </label>
          <label className="block text-[11px] text-[var(--text-secondary)]">
            {tr("Arabic speed", "سرعة العربي")}: {b.profile.arSpeed.toFixed(2)}×
            <input type="range" min={0.8} max={1.3} step={0.05} value={b.profile.arSpeed} onChange={(e) => void save(b.botId, { arSpeed: Number(e.target.value) })} className="w-full" />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => void preview(b.botId, "en")} disabled={Boolean(playing)} className="flex-1 rounded-md border border-[var(--border-hairline)] px-2 py-1 text-xs disabled:opacity-50">
              {playing === b.botId + "en" ? "…" : "▶ EN"}
            </button>
            <button type="button" onClick={() => void preview(b.botId, "ar")} disabled={Boolean(playing)} className="flex-1 rounded-md border border-[var(--border-hairline)] px-2 py-1 text-xs disabled:opacity-50">
              {playing === b.botId + "ar" ? "…" : "▶ عربي"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};

const SchedulePanel: React.FC<{ isAr: boolean; bots: Bot[] }> = ({ isAr, bots }) => {
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const [cfg, setCfg] = useState<StandupConfig | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => void api.getStandupConfig().then(setCfg), []);
  if (!cfg) return <p className="text-sm">…</p>;
  const patch = (p: Partial<StandupConfig>) => {
    setCfg({ ...cfg, ...p });
    setSaved(false);
  };
  const days = isAr ? DAYS_AR : DAYS_EN;
  return (
    <div className="space-y-4 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={cfg.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />
        {tr("Hold the standup automatically every day", "عقد الاجتماع تلقائيًا كل يوم")}
      </label>
      <label className="block text-xs text-[var(--text-secondary)]">
        {tr("Time (24h, this computer's clock)", "الوقت (٢٤ ساعة، توقيت هذا الجهاز)")}
        <input type="time" value={cfg.time} onChange={(e) => patch({ time: e.target.value })} className="mt-1 block rounded-md border border-[var(--border-hairline)] bg-transparent px-2 py-1 text-sm text-[var(--text-primary,inherit)]" />
      </label>
      <div className="text-xs text-[var(--text-secondary)]">
        {tr("Language", "اللغة")}
        <div className="mt-1 flex gap-2">
          {(["en", "ar"] as const).map((l) => (
            <button key={l} type="button" onClick={() => patch({ lang: l })} className={`rounded-md border px-3 py-1 text-xs ${cfg.lang === l ? "border-emerald-600 bg-emerald-500/10" : "border-[var(--border-hairline)]"}`}>
              {l === "en" ? "English" : "العربية"}
            </button>
          ))}
        </div>
      </div>
      <div className="text-xs text-[var(--text-secondary)]">
        {tr("Days", "الأيام")}
        <div className="mt-1 flex flex-wrap gap-1.5">
          {days.map((d, i) => (
            <button
              key={i}
              type="button"
              onClick={() => patch({ days: cfg.days.includes(i) ? cfg.days.filter((x) => x !== i) : [...cfg.days, i].sort() })}
              className={`rounded-md border px-2 py-1 text-[11px] ${cfg.days.includes(i) ? "border-emerald-600 bg-emerald-500/10" : "border-[var(--border-hairline)]"}`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={cfg.userJoins} onChange={(e) => patch({ userJoins: e.target.checked })} />
        {tr("Give me a turn to speak", "امنحني دورًا للتحدث")}
      </label>
      <div className="text-xs text-[var(--text-secondary)]">
        {tr("Participants", "المشاركون")}
        <div className="mt-1 flex flex-wrap gap-1.5">
          {bots.map((b) => {
            const on = cfg.botIds.length === 0 || cfg.botIds.includes(b.id);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  const all = cfg.botIds.length ? cfg.botIds : bots.map((x) => x.id);
                  const next = all.includes(b.id) ? all.filter((x) => x !== b.id) : [...all, b.id];
                  patch({ botIds: next.length === bots.length ? [] : next });
                }}
                className={`rounded-md border px-2 py-1 text-[11px] ${on ? "border-emerald-600 bg-emerald-500/10" : "border-[var(--border-hairline)] opacity-60"}`}
              >
                {b.name}
              </button>
            );
          })}
        </div>
      </div>
      <button
        type="button"
        onClick={async () => {
          setCfg(await api.saveStandupConfig(cfg));
          setSaved(true);
        }}
        className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white"
      >
        {tr("Save schedule", "حفظ الجدولة")}
      </button>
      {saved && <span className="ms-2 text-xs text-emerald-600">{tr("Saved", "تم الحفظ")}</span>}
      <p className="text-[11px] text-[var(--text-secondary)]">
        {tr("Scheduled standups run while Dabot is open and the server is running.", "الاجتماعات المجدولة تعمل طالما Dabot مفتوح والسيرفر شغّال.")}
      </p>
    </div>
  );
};
