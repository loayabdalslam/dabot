import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  Clock,
  Download,
  Hash,
  Mail,
  Mic,
  MicOff,
  Monitor,
  PhoneCall,
  Settings2,
  Share2,
  Sparkles,
  Terminal,
  Users,
  X,
  Globe,
} from "lucide-react";
import { translations } from "../i18n/translations";
import type {
  Bot,
  Channel,
  DiscoveredCli,
  Message,
  ProviderConfig,
  ReasoningEffort,
  RunStep,
} from "../types/dabot";
import { BotMark } from "./BotMark";
import { EventLogLine, StepsTimeline, ThinkingBlock, formatClock, formatDuration, stripDirectives } from "./RunTrace";
import { MemberStack } from "./MemberStack";
import { ModelPickerBar } from "./ModelPickerBar";

interface ChatStageProps {
  language: "en" | "ar";
  targetType: "bot" | "channel";
  bot: Bot | null;
  channel: Channel | null;
  allBots: Bot[];
  messages: Message[];
  providers: ProviderConfig[];
  clis: DiscoveredCli[];
  sending: boolean;
  computerOpen: boolean;
  onToggleComputer: () => void;
  onSendMessage: (text: string, opts?: { providerId?: string; model?: string; cliId?: string | null }) => Promise<void>;
  onResolveApproval: (approvalId: string, decision: "approved" | "discarded") => Promise<void>;
  onResolveMemory: (
    memoryId: string,
    status: "active" | "dismissed",
    messageId: string,
    cardPayload: Record<string, unknown>
  ) => Promise<void>;
  onExportTemplate: (botId: string) => Promise<void>;
  onEditBot: (bot: Bot) => void;
  onUpdateBotBinding: (botId: string, patch: Partial<Bot>) => Promise<void>;
  onTriggerProactive: (botId: string) => Promise<void>;
  onCallBot: (botId: string) => Promise<void>;
  onEditChannel: (channel: Channel) => void;
  onStartRoundtable: (channelId: string, topic: string) => Promise<void>;
}

const SLASH_HINTS = [
  { cmd: "/computer https://example.com", desc: "Open URL in Bot's browser" },
  { cmd: "/composio GMAIL_FETCH_EMAILS {}", desc: "Run a connected Composio tool" },
  { cmd: "/cli ls", desc: "Execute command on Bot's computer" },
  { cmd: "/routine Daily 9:00 AM | Check updates", desc: "Schedule recurring routine" },
  { cmd: "/memory Always use annual billing for Acme", desc: "Save fact & propose rule" },
];

export const ChatStage: React.FC<ChatStageProps> = ({
  language,
  targetType,
  bot,
  channel,
  allBots,
  messages,
  providers,
  clis,
  sending,
  computerOpen,
  onToggleComputer,
  onSendMessage,
  onResolveApproval,
  onResolveMemory,
  onExportTemplate,
  onEditBot,
  onUpdateBotBinding,
  onTriggerProactive,
  onCallBot,
  onEditChannel,
  onStartRoundtable,
}) => {
  const t = translations[language];
  const [input, setInput] = useState("");
  const [showMentions, setShowMentions] = useState(false);
  const [showSlash, setShowSlash] = useState(false);
  const [listening, setListening] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const lastMsg = messages[messages.length - 1];
  const lastLen =
    (lastMsg?.content.length || 0) +
    String(lastMsg?.cardPayload?.thinking || "").length +
    (Array.isArray(lastMsg?.cardPayload?.steps) ? (lastMsg?.cardPayload?.steps as unknown[]).length : 0);
  const streamingNow = messages.some((m) => m.cardPayload?.streaming === true);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: streamingNow ? "auto" : "smooth", block: "end" });
  }, [messages.length, lastLen, sending, bot?.id, channel?.id, streamingNow]);

  const channelBots = useMemo(() => {
    if (!channel) return [];
    return allBots.filter((b) => channel.botIds.includes(b.id));
  }, [channel, allBots]);

  const handleInputChange = (val: string) => {
    setInput(val);
    const lastWord = val.split(/\s/).pop() || "";
    setShowMentions(lastWord.startsWith("@"));
    setShowSlash(val.startsWith("/") && !val.includes(" "));
  };

  const insertMention = (name: string) => {
    const parts = input.split(/\s/);
    parts[parts.length - 1] = `@${name} `;
    setInput(parts.join(" "));
    setShowMentions(false);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput("");
    setShowMentions(false);
    setShowSlash(false);
    await onSendMessage(text);
  };

  const toggleVoice = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setInput((prev) => (prev ? prev + " " : "") + "Prep the morning launch briefing");
      return;
    }
    const rec = new SpeechRec() as {
      lang: string;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = language === "ar" ? "ar-EG" : "en-US";
    setListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript || "";
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const titleName = targetType === "bot" ? bot?.name || "Bot" : `#${channel?.name || "channel"}`;

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-[var(--bg-surface)]">
      {/* Top Header + Model/ASP Bar */}
      <header className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex min-h-[52px] items-center justify-between gap-2 px-4 py-2">
          {/* Active Bot or Channel Identity */}
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 shadow-2xs">
              {bot ? (
                <>
                  <BotMark shape={bot.shape} color={bot.color} size={20} status={bot.status} />
                  <span className="whitespace-nowrap text-[13px] font-semibold">{bot.name}</span>
                </>
              ) : (
                <>
                  <Hash className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  <span className="whitespace-nowrap text-[13px] font-semibold">{channel?.name}</span>
                </>
              )}
            </div>

            {channel && (
              <div className="flex min-w-0 items-center gap-2">
                <MemberStack members={channelBots} max={3} size={22} />
                <span className="hidden truncate text-xs text-[var(--text-secondary)] sm:inline">{channel.topic}</span>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex shrink-0 items-center gap-1.5">
            {bot && (
              <>
                <button
                  onClick={() => void onCallBot(bot.id)}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                  title={t.callMe}
                >
                  <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden xl:inline">{t.callMe}</span>
                </button>
                <button
                  onClick={() => void onTriggerProactive(bot.id)}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
                  title={t.proactivePing}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span className="hidden md:inline">{t.proactivePing}</span>
                </button>
                <button
                  onClick={onToggleComputer}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition ${
                    computerOpen
                      ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-surface)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.computer}</span>
                </button>
                <button
                  onClick={() => void onExportTemplate(bot.id)}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
                  title={t.exportRecipe}
                >
                  <Share2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden lg:inline">{t.share}</span>
                </button>
                <button
                  onClick={() => onEditBot(bot)}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  title="Bot Settings & Guardrails"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {channel && (
              <>
                <button
                  onClick={() =>
                    void onStartRoundtable(
                      channel.id,
                      channel.topic || "Coordinate team priorities and next tasks"
                    )
                  }
                  disabled={sending || channelBots.length === 0}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--text-primary)] px-3 py-1 text-xs font-medium text-[var(--bg-surface)] transition hover:opacity-90 disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.roundtable}</span>
                </button>
                <button
                  onClick={() => onEditChannel(channel)}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>{channelBots.length}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Dedicated ASP / CLI / Model / Effort Control Strip with Brand Icons */}
        {bot && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 px-4 py-1.5">
            <ModelPickerBar
              providerId={bot.providerId}
              cliId={bot.cliId}
              model={bot.model}
              reasoningEffort={bot.reasoningEffort || "medium"}
              providers={providers}
              clis={clis}
              onChange={(patch) => void onUpdateBotBinding(bot.id, patch)}
            />

            {bot.title && (
              <span className="hidden max-w-[260px] truncate text-[11px] text-[var(--text-secondary)] lg:inline">
                {bot.title}
              </span>
            )}
          </div>
        )}
      </header>

      {/* Messages Timeline */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-3xl space-y-4">
          {messages.map((msg, idx) => {
            const isUser = msg.senderType === "user";
            const prev = messages[idx - 1];
            const showDate =
              idx === 0 ||
              new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() > 30 * 60_000;
            const payload = msg.cardPayload || {};
            const isStreaming = payload.streaming === true;
            const groupBot = targetType === "channel" && !isUser;
            const runSteps = Array.isArray(payload.steps) ? (payload.steps as RunStep[]) : [];
            const thinking = typeof payload.thinking === "string" ? payload.thinking : "";
            const shownText = isUser ? msg.content : stripDirectives(msg.content);

            if (msg.cardType === "event_log") {
              return (
                <React.Fragment key={msg.id}>
                  {showDate && (
                    <div className="py-1 text-center text-[11px] font-medium text-[var(--text-secondary)]">
                      {formatTimestamp(msg.createdAt)}
                    </div>
                  )}
                  <EventLogLine msg={msg} />
                </React.Fragment>
              );
            }

            return (
              <React.Fragment key={msg.id}>
                {showDate && (
                  <div className="py-1 text-center text-[11px] font-medium text-[var(--text-secondary)]">
                    {formatTimestamp(msg.createdAt)}
                  </div>
                )}

                <div
                  className={`flex ${
                    isUser ? "flex-col items-end" : groupBot ? "items-start gap-2.5" : "flex-col items-start"
                  }`}
                >
                  {/* Group chat: every reply carries its author's own icon, so answers never blur together. */}
                  {groupBot && (
                    <div className="mt-0.5 shrink-0" title={msg.senderName}>
                      <BotMark
                        shape={msg.senderShape || "circle"}
                        color={msg.senderColor || "#4DB8A7"}
                        size={30}
                        status={isStreaming ? "thinking" : "idle"}
                      />
                    </div>
                  )}
                  <div className={groupBot ? "flex min-w-0 max-w-[82%] flex-col items-start" : "contents"}>
                  {groupBot && (
                    <div className="mb-1 flex items-center gap-1.5 pl-0.5">
                      <span className="text-[12px] font-semibold" style={{ color: msg.senderColor || undefined }}>
                        {msg.senderName}
                      </span>
                      <span className="rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[9px] font-semibold uppercase text-[var(--text-secondary)]">
                        APP
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-secondary)]">{formatClock(msg.createdAt)}</span>
                    </div>
                  )}

                  <div
                    style={groupBot && msg.senderColor ? { borderInlineStart: `3px solid ${msg.senderColor}` } : undefined}
                    className={`${groupBot ? "max-w-full" : "max-w-[82%]"} rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed ${
                      isUser
                        ? "rounded-br-md bg-[var(--bubble-user)] text-[var(--bubble-user-text)]"
                        : "rounded-bl-md bg-[var(--bubble-bot)] text-[var(--text-primary)]"
                    }`}
                  >
                    {!isUser && (
                      <ThinkingBlock
                        thinking={thinking}
                        streaming={isStreaming && !shownText}
                        thinkingMs={typeof payload.thinkingMs === "number" ? payload.thinkingMs : undefined}
                      />
                    )}
                    {!isUser && runSteps.length > 0 && (
                      <StepsTimeline
                        steps={runSteps}
                        streaming={isStreaming}
                        totalMs={typeof payload.totalMs === "number" ? payload.totalMs : undefined}
                        onResolveApproval={onResolveApproval}
                      />
                    )}
                    {shownText ? (
                      <RichMessageText text={shownText} />
                    ) : isStreaming ? (
                      <span className="inline-flex items-center gap-1 py-1 text-[var(--text-secondary)]">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current" />
                      </span>
                    ) : null}
                    {isStreaming && shownText && (
                      <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-[var(--text-primary)]" />
                    )}

                    {/* Card: Routine Created */}
                    {msg.cardType === "routine_created" && msg.cardPayload && (
                      <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
                        <Clock className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="font-medium text-[var(--text-secondary)]">Created routine</span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {String(msg.cardPayload.routineName || "")}
                        </span>
                        <span className="ml-auto text-[11px] text-[var(--text-secondary)]">
                          {String(msg.cardPayload.scheduleLabel || "")}
                        </span>
                      </div>
                    )}

                    {/* Card: Tool Trace */}
                    {msg.cardType === "tool_trace" && msg.cardPayload && (
                      <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11.5px] text-[var(--text-secondary)]">
                        <Terminal className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="font-mono font-medium">{String(msg.cardPayload.tool || "tool")}</span>
                        {msg.cardPayload.url ? (
                          <span className="truncate opacity-80">{String(msg.cardPayload.url)}</span>
                        ) : null}
                        {msg.cardPayload.exitCode !== undefined ? (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px]">
                            exit {String(msg.cardPayload.exitCode)}
                          </span>
                        ) : null}
                        <span className="ml-auto whitespace-nowrap font-mono text-[10px]">
                          ✓ used
                          {typeof msg.cardPayload.durationMs === "number"
                            ? ` · ${formatDuration(msg.cardPayload.durationMs)}`
                            : ""}
                          {` · ${formatClock(String(msg.cardPayload.usedAt || msg.createdAt))}`}
                        </span>
                      </div>
                    )}

                    {/* Card: Email Draft Approval (Sales Outbound style) */}
                    {msg.cardType === "email_draft" && msg.cardPayload && (
                      <EmailApprovalCard
                        payload={msg.cardPayload}
                        onResolve={onResolveApproval}
                      />
                    )}

                    {/* Card: Generic Approval Gate */}
                    {msg.cardType === "approval" && msg.cardPayload && (
                      <GenericApprovalCard
                        payload={msg.cardPayload}
                        t={t}
                        onResolve={onResolveApproval}
                      />
                    )}

                    {/* Card: Memory Self-Improvement Suggestion */}
                    {msg.cardType === "memory_suggestion" && msg.cardPayload && (
                      <MemorySuggestionCard
                        messageId={msg.id}
                        payload={msg.cardPayload}
                        t={t}
                        onResolve={onResolveMemory}
                      />
                    )}

                    {/* Card: Proactive Alert */}
                    {msg.cardType === "proactive_alert" && (
                      <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <Sparkles className="h-3 w-3" />
                        <span>Proactive outreach initiated by {msg.senderName}</span>
                      </div>
                    )}

                    {/* Card: Autonomous Task / CRM / Host Action */}
                    {msg.cardType === "agent_action" && msg.cardPayload && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Autonomous workspace action executed</span>
                        {msg.cardPayload.modelUsed ? (
                          <span className="ml-auto font-mono text-[10px]">
                            {String(msg.cardPayload.modelUsed)} · {String(msg.cardPayload.reasoningEffort || "medium")}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })}

          {/* Live Status Indicator — matching Grok Bot Hero ("Exploring") */}
          {!streamingNow && (sending || (bot && bot.status !== "idle")) && (
            <div className="flex items-center gap-2 pl-1 pt-1 text-xs font-medium text-[var(--text-secondary)]">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-teal-500" />
              </span>
              <span>
                {sending
                  ? bot?.statusText || "Thinking..."
                  : bot?.statusText || bot?.status}
              </span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Composer */}
      <div className="relative shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-3">
        {/* @Mention Popover */}
        {showMentions && (
          <div className="absolute bottom-full left-6 mb-2 w-64 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-lg">
            <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Loop in a teammate
            </div>
            {allBots.map((b) => (
              <button
                key={b.id}
                onClick={() => insertMention(b.name)}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs hover:bg-[var(--bg-subtle)]"
              >
                <BotMark shape={b.shape} color={b.color} size={20} />
                <span className="font-medium">{b.name}</span>
                <span className="ml-auto truncate text-[10.5px] text-[var(--text-secondary)]">{b.category}</span>
              </button>
            ))}
          </div>
        )}

        {/* /Slash Command Popover */}
        {showSlash && (
          <div className="absolute bottom-full left-6 mb-2 w-80 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-lg">
            <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Bot Commands
            </div>
            {SLASH_HINTS.map((h) => (
              <button
                key={h.cmd}
                onClick={() => {
                  setInput(h.cmd);
                  setShowSlash(false);
                }}
                className="flex w-full flex-col rounded-xl px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
              >
                <span className="font-mono text-xs font-medium">{h.cmd}</span>
                <span className="text-[11px] text-[var(--text-secondary)]">{h.desc}</span>
              </button>
            ))}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mx-auto flex max-w-3xl items-end gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 focus-within:border-[var(--text-primary)]">
            <textarea
              dir={HAS_ARABIC_RE.test(input) ? "rtl" : "auto"}
              rows={1}
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={t.sendPlaceholder.replace("{name}", titleName)}
              className="max-h-32 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-[var(--text-secondary)]"
            />
            <button
              type="button"
              onClick={toggleVoice}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                listening
                  ? "bg-red-500 text-white"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
              title="Voice Dictation"
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--text-primary)] text-[var(--bg-surface)] transition hover:opacity-90 disabled:opacity-35"
            title={t.send}
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};

// ---- Helper Subcomponents ----

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

const HAS_ARABIC_RE = /[\u0600-\u06FF]/;

const RichMessageText: React.FC<{ text: string }> = ({ text }) => {
  // Highlight @mentions in blue, render code blocks cleanly, and give mixed Arabic/English lines proper RTL flow
  const blocks = text.split(/```([\s\S]*?)```/g);
  return (
    <div className="space-y-2 break-words">
      {blocks.map((block, i) => {
        if (i % 2 === 1) {
          return (
            <pre
              key={i}
              dir="ltr"
              className="overflow-x-auto rounded-xl bg-black/85 p-3 font-mono text-xs text-neutral-100"
            >
              {block.trim()}
            </pre>
          );
        }
        const lines = block.split(/\r?\n/);
        return (
          <div key={i} className="space-y-1">
            {lines.map((line, li) => {
              if (!line.trim()) return <div key={li} className="h-2" />;
              const isRtl = HAS_ARABIC_RE.test(line);
              const tokens = line.split(/(@[A-Za-z0-9_-]+(?:\sBot)?|\*\*[^*]+\*\*|`[^`]+`)/g);
              return (
                <div
                  key={li}
                  dir={isRtl ? "rtl" : "ltr"}
                  className={isRtl ? "text-right" : "text-left"}
                  style={{ unicodeBidi: "isolate" }}
                >
                  {tokens.map((tok, j) => {
                    if (tok.startsWith("@")) {
                      return (
                        <bdi key={j} className="font-medium text-blue-500">
                          {tok}
                        </bdi>
                      );
                    }
                    if (tok.startsWith("**") && tok.endsWith("**")) {
                      const inner = tok.slice(2, -2);
                      return (
                        <bdi key={j}>
                          <strong className="font-semibold">{inner}</strong>
                        </bdi>
                      );
                    }
                    if (tok.startsWith("`") && tok.endsWith("`")) {
                      return (
                        <code key={j} dir="ltr" className="rounded bg-black/10 px-1 py-0.5 font-mono text-[12px]">
                          {tok.slice(1, -1)}
                        </code>
                      );
                    }
                    return <React.Fragment key={j}>{tok}</React.Fragment>;
                  })}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

const EmailApprovalCard: React.FC<{
  payload: Record<string, unknown>;
  onResolve: (id: string, d: "approved" | "discarded") => Promise<void>;
}> = ({ payload, onResolve }) => {
  const status = String(payload.status || "pending");
  const approvalId = String(payload.approvalId || "");

  return (
    <div dir="ltr" className="mt-3 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] text-[var(--text-primary)] shadow-xs">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2">
        <div className="flex items-center gap-2 font-medium">
          <Mail className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span>New email</span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
            status === "approved"
              ? "bg-emerald-500/15 text-emerald-700"
              : status === "discarded"
              ? "bg-neutral-500/15 text-neutral-500"
              : "bg-amber-500/15 text-amber-700"
          }`}
        >
          {status === "pending" ? "Ready to send" : status}
        </span>
      </div>
      <div className="space-y-1.5 border-b border-[var(--border-hairline)] px-3.5 py-2.5 text-xs">
        <div className="flex gap-2">
          <span className="w-12 text-[var(--text-secondary)]">From</span>
          <span>{String(payload.from || "")}</span>
        </div>
        <div className="flex gap-2">
          <span className="w-12 text-[var(--text-secondary)]">To</span>
          <span>{String(payload.to || "")}</span>
        </div>
        <div className="flex gap-2">
          <span className="w-12 text-[var(--text-secondary)]">Subject</span>
          <span className="font-medium">{String(payload.subject || "")}</span>
        </div>
      </div>
      <div className="whitespace-pre-wrap px-3.5 py-3 text-[12.5px] leading-relaxed">
        {String(payload.body || "")}
      </div>
      {status === "pending" && approvalId && (
        <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] px-3.5 py-2.5">
          <button
            onClick={() => void onResolve(approvalId, "approved")}
            className="rounded-full bg-[var(--text-primary)] px-3.5 py-1 text-xs font-medium text-[var(--bg-surface)] transition hover:opacity-90"
          >
            Send email
          </button>
          <button
            onClick={() => void onResolve(approvalId, "discarded")}
            className="rounded-full border border-[var(--border-hairline)] px-3.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)]"
          >
            Discard
          </button>
        </div>
      )}
    </div>
  );
};

const GenericApprovalCard: React.FC<{
  payload: Record<string, unknown>;
  t: (typeof translations)["en"] | (typeof translations)["ar"];
  onResolve: (id: string, d: "approved" | "discarded") => Promise<void>;
}> = ({ payload, t, onResolve }) => {
  const status = String(payload.status || "pending");
  const approvalId = String(payload.approvalId || "");
  return (
    <div className="mt-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-primary)]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{String(payload.title || t.needsYes)}</span>
        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">
          {status}
        </span>
      </div>
      <p className="mt-1 font-mono text-[11.5px] text-[var(--text-secondary)]">
        {String(payload.summary || "")}
      </p>
      {status === "pending" && approvalId && (
        <div className="mt-2.5 flex items-center gap-2">
          <button
            onClick={() => void onResolve(approvalId, "approved")}
            className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-3 py-1 text-xs font-medium text-[var(--bg-surface)]"
          >
            <Check className="h-3 w-3" />
            {t.approve}
          </button>
          <button
            onClick={() => void onResolve(approvalId, "discarded")}
            className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]"
          >
            <X className="h-3 w-3" />
            {t.discard}
          </button>
        </div>
      )}
    </div>
  );
};

const MemorySuggestionCard: React.FC<{
  messageId: string;
  payload: Record<string, unknown>;
  t: (typeof translations)["en"] | (typeof translations)["ar"];
  onResolve: (
    memoryId: string,
    status: "active" | "dismissed",
    messageId: string,
    cardPayload: Record<string, unknown>
  ) => Promise<void>;
}> = ({ messageId, payload, t, onResolve }) => {
  const status = String(payload.status || "pending");
  const memoryId = String(payload.memoryId || "");
  return (
    <div className="mt-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-primary)]">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <Sparkles className="h-3.5 w-3.5" />
        <span>Saved to memory:</span>
        <span className="text-[var(--text-primary)]">{String(payload.savedFact || "")}</span>
      </div>
      <div className="mt-2 border-t border-[var(--border-hairline)] pt-2">
        <div className="text-[11px] text-[var(--text-secondary)]">Suggestion</div>
        <div className="mt-0.5 font-semibold">{String(payload.question || "")}</div>
        {status === "pending" && memoryId ? (
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={() => void onResolve(memoryId, "active", messageId, payload)}
              className="rounded-full bg-[var(--text-primary)] px-3 py-1 text-[11px] font-medium text-[var(--bg-surface)]"
            >
              {t.update}
            </button>
            <button
              onClick={() => void onResolve(memoryId, "dismissed", messageId, payload)}
              className="rounded-full border border-[var(--border-hairline)] px-3 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
            >
              {t.notNow}
            </button>
          </div>
        ) : (
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
            <Download className="h-3 w-3" />
            <span>{status === "active" ? "Rule updated" : "Dismissed"}</span>
          </div>
        )}
      </div>
    </div>
  );
};
