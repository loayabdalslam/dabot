import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, Send, Volume2, VolumeX } from "lucide-react";
import { api, resolveUrl } from "../lib/api";
import type { VoiceCallSession } from "../types/dabot";
import { BotMark } from "./BotMark";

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

interface VoiceCallOverlayProps {
  call: VoiceCallSession;
  language: "en" | "ar";
  onUpdateCall: (call: VoiceCallSession) => void;
  onClose: () => void;
}

export const VoiceCallOverlay: React.FC<VoiceCallOverlayProps> = ({
  call,
  language,
  onUpdateCall,
  onClose,
}) => {
  const [micOn, setMicOn] = useState(false);
  const [ttsOn, setTtsOn] = useState(true);
  const [textInput, setTextInput] = useState("");
  const [busy, setBusy] = useState(false);
  const recRef = useRef<SpeechRecLike | null>(null);
  const callAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenIdRef = useRef<string>("");

  // Ringtone beep while ringing
  useEffect(() => {
    if (call.status !== "ringing") return;
    let alive = true;
    const interval = setInterval(() => {
      if (!alive) return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 520;
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } catch {
        // Ignore audio context block
      }
    }, 1800);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [call.status]);

  // Auto-speak latest Bot turn when active & TTS enabled
  useEffect(() => {
    if (call.status !== "active" || !ttsOn) return;
    const latestBot = [...call.turns].reverse().find((t) => t.speaker === "bot");
    if (!latestBot || latestBot.id === lastSpokenIdRef.current) return;
    lastSpokenIdRef.current = latestBot.id;
    const fallback = () => {
      if (!("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(latestBot.text.replace(/[*_`#]/g, ""));
      utt.lang = /[؀-ۿ]/.test(latestBot.text) ? "ar-EG" : "en-US";
      utt.rate = 1.04;
      window.speechSynthesis.speak(utt);
    };
    // Speak through the local tiny-voca models in this bot's own voice; browser voice only if they are unavailable.
    void api
      .speakAsBot(call.botId, latestBot.text)
      .then(async (r) => {
        callAudioRef.current?.pause();
        const a = new Audio(resolveUrl(r.audioUrl));
        callAudioRef.current = a;
        await a.play();
      })
      .catch(fallback);
  }, [call.status, call.turns, ttsOn]);

  // Stop speech recognition & synthesis on unmount
  useEffect(() => {
    return () => {
      recRef.current?.stop();
      callAudioRef.current?.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  const sendUserTurn = async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned || busy) return;
    setBusy(true);
    try {
      const res = await api.sendVoiceCallMessage(call.id, cleaned);
      onUpdateCall(res.call);
    } finally {
      setBusy(false);
    }
  };

  const toggleMic = () => {
    if (micOn) {
      recRef.current?.stop();
      recRef.current = null;
      setMicOn(false);
      return;
    }
    const SR =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecLike; webkitSpeechRecognition?: new () => SpeechRecLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecLike }).webkitSpeechRecognition;

    if (!SR) {
      alert(
        language === "ar"
          ? "متصفح النظام لا يدعم التعرف الصوتي المباشر، يمكنك الكتابة بالأسفل وسيرد البوت صوتياً."
          : "Live SpeechRecognition is unavailable here — type below and the Bot will still reply aloud."
      );
      return;
    }

    const rec = new SR();
    rec.lang = language === "ar" ? "ar-EG" : "en-US";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          const spoken = ev.results[i][0]?.transcript?.trim();
          if (spoken) void sendUserTurn(spoken);
        }
      }
    };
    rec.onend = () => {
      setMicOn(false);
    };
    rec.onerror = () => {
      setMicOn(false);
    };
    rec.start();
    recRef.current = rec;
    setMicOn(true);
  };

  const handleAccept = async () => {
    const updated = await api.acceptVoiceCall(call.id);
    onUpdateCall(updated);
  };

  const handleEnd = async () => {
    recRef.current?.stop();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    await api.endVoiceCall(call.id);
    onClose();
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[370px] overflow-hidden rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-neutral-950 px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className={call.status === "ringing" ? "animate-bounce" : ""}>
            <BotMark shape={call.botShape} color={call.botColor} size={36} status="in_meeting" />
          </div>
          <div>
            <div className="text-sm font-semibold">{call.botName}</div>
            <div className="text-[11px] text-emerald-400">
              {call.status === "ringing"
                ? language === "ar"
                  ? "يتصل بك الآن..."
                  : "Calling you live..."
                : language === "ar"
                ? "مكالمة صوتية نشطة"
                : "Voice Call Active"}
            </div>
          </div>
        </div>

        <button
          onClick={() => setTtsOn((v) => !v)}
          className="rounded-full bg-white/10 p-1.5 text-white hover:bg-white/20"
          title={ttsOn ? "Mute Bot voice" : "Enable Bot voice"}
        >
          {ttsOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
      </div>

      {/* Ringing Prompt */}
      {call.status === "ringing" ? (
        <div className="p-5 text-center">
          <p className="text-xs text-[var(--text-secondary)]">{call.reason}</p>
          {call.turns[0] && (
            <div className="mt-3 rounded-2xl bg-[var(--bg-canvas)] p-3 text-xs italic text-[var(--text-primary)]">
              "{call.turns[0].text}"
            </div>
          )}
          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              onClick={() => void handleAccept()}
              className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-500"
            >
              <Phone className="h-3.5 w-3.5" />
              <span>{language === "ar" ? "رد وتحدث" : "Answer Voice"}</span>
            </button>
            <button
              onClick={() => void handleEnd()}
              className="flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              <span>{language === "ar" ? "رفض" : "Decline"}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Active Voice Call Transcript + Mic */
        <div className="flex flex-col">
          <div className="max-h-56 space-y-2 overflow-y-auto bg-[var(--bg-canvas)] p-3 text-xs">
            {call.turns.map((turn) => (
              <div
                key={turn.id}
                className={`rounded-2xl px-3 py-2 ${
                  turn.speaker === "user"
                    ? "ml-6 bg-[var(--text-primary)] text-[var(--bg-surface)]"
                    : "mr-6 border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                }`}
              >
                <div className="mb-0.5 text-[10px] opacity-60">
                  {turn.speaker === "user" ? (language === "ar" ? "أنت" : "You") : call.botName} · {turn.timestamp}
                </div>
                <div>{turn.text}</div>
              </div>
            ))}
          </div>

          <div className="space-y-2 border-t border-[var(--border-hairline)] p-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!textInput.trim()) return;
                const val = textInput;
                setTextInput("");
                void sendUserTurn(val);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={language === "ar" ? "تحدث بالميكروفون أو اكتب هنا..." : "Speak via mic or type reply..."}
                className="min-w-0 flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
              />
              <button
                type="submit"
                disabled={busy || !textInput.trim()}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--text-primary)] text-[var(--bg-surface)] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleMic}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-xs font-medium transition ${
                  micOn
                    ? "bg-emerald-600 text-white"
                    : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                }`}
              >
                {micOn ? <Mic className="h-3.5 w-3.5 animate-pulse" /> : <MicOff className="h-3.5 w-3.5" />}
                <span>
                  {micOn
                    ? language === "ar"
                      ? "الميكروفون مفتوح — استماع..."
                      : "Mic Listening..."
                    : language === "ar"
                    ? "تشغيل الميكروفون"
                    : "Start Mic"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleEnd()}
                className="flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span>{language === "ar" ? "إنهاء" : "Hang Up"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
