import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  ListChecks,
  Loader2,
  Monitor,
  PhoneCall,
  PhoneOff,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import type { Message, RunStep } from "../types/dabot";

/** Hide raw action directives the model emits; they show up as steps instead. */
export function stripDirectives(text: string): string {
  return text
    .replace(/\[DABOT_ACTION:\s*\{[\s\S]*?\}\s*\]/g, "")
    .replace(/\[DABOT_ACTION:[^\]\n]*$/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function formatDuration(ms: number | undefined | null): string {
  if (ms === undefined || ms === null || !Number.isFinite(ms)) return "";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${Math.round(s % 60)}s`;
}

export function formatClock(iso: string | undefined | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** Re-render every second while something is still running, so live durations tick. */
function useTicker(active: boolean) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
}

const KIND_ICON: Record<RunStep["kind"], React.FC<{ className?: string }>> = {
  model: Cpu,
  thinking: Brain,
  tool: Wrench,
  permission: ShieldAlert,
  acp_tool: Terminal,
  plan: ListChecks,
  computer: Monitor,
  call: PhoneCall,
  log: Clock,
  error: AlertTriangle,
};

function StatusBadge({ step }: { step: RunStep }) {
  switch (step.status) {
    case "running":
    case "pending":
      return <Loader2 className="h-3 w-3 animate-spin text-teal-600" />;
    case "awaiting_permission":
      return <ShieldAlert className="h-3 w-3 text-amber-600" />;
    case "done":
      return step.kind === "permission" ? (
        <ShieldCheck className="h-3 w-3 text-emerald-600" />
      ) : (
        <Check className="h-3 w-3 text-emerald-600" />
      );
    case "denied":
      return <ShieldX className="h-3 w-3 text-rose-600" />;
    case "failed":
      return <X className="h-3 w-3 text-rose-600" />;
    case "skipped":
      return <span className="text-[10px] text-[var(--text-secondary)]">skipped</span>;
    default:
      return null;
  }
}

export const ThinkingBlock: React.FC<{
  thinking: string;
  streaming: boolean;
  thinkingMs?: number;
}> = ({ thinking, streaming, thinkingMs }) => {
  const [open, setOpen] = useState(streaming || thinking.trim().length > 0);
  const [userToggled, setUserToggled] = useState(false);
  useEffect(() => {
    if (streaming && !userToggled) setOpen(true);
  }, [streaming, userToggled]);
  if (!thinking.trim()) return null;
  const preview = thinking.trim().replace(/\s+/g, " ").slice(0, 72);
  return (
    <div className="mb-2 rounded-xl border border-violet-500/25 bg-[var(--bg-surface)] text-[12px]">
      <button
        type="button"
        onClick={() => {
          setUserToggled(true);
          setOpen((o) => !o);
        }}
        className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-[var(--text-secondary)]"
      >
        {open ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
        <Brain className={`h-3.5 w-3.5 shrink-0 ${streaming ? "animate-pulse text-violet-500" : "text-violet-500"}`} />
        <span className="shrink-0">
          {streaming ? "Thinking…" : `Thought${thinkingMs ? ` for ${formatDuration(thinkingMs)}` : ""}`}
        </span>
        {!open && preview && (
          <span className="truncate text-[11px] font-normal opacity-70">· {preview}</span>
        )}
      </button>
      {open && (
        <div
          dir={/[\u0600-\u06FF]/.test(thinking) ? "rtl" : "ltr"}
          className={`max-h-64 overflow-y-auto whitespace-pre-wrap border-t border-[var(--border-hairline)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--text-secondary)] ${
            /[\u0600-\u06FF]/.test(thinking) ? "text-right" : "text-left"
          }`}
        >
          {thinking}
        </div>
      )}
    </div>
  );
};

export const StepsTimeline: React.FC<{
  steps: RunStep[];
  streaming: boolean;
  totalMs?: number;
  onResolveApproval: (approvalId: string, decision: "approved" | "discarded") => Promise<void>;
}> = ({ steps, streaming, totalMs, onResolveApproval }) => {
  const anyRunning = steps.some((s) => s.status === "running" || s.status === "awaiting_permission");
  const needsYou = steps.some((s) => s.status === "awaiting_permission");
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  useTicker(streaming && anyRunning);
  useEffect(() => {
    if (needsYou) setOpen(true);
  }, [needsYou]);
  if (steps.length === 0) return null;

  const toolCount = steps.filter((s) => s.kind === "tool" || s.kind === "acp_tool" || s.kind === "computer").length;

  return (
    <div className="mb-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11.5px]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-[var(--text-secondary)]"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <ListChecks className="h-3.5 w-3.5 text-teal-600" />
        <span>
          {steps.length} step{steps.length === 1 ? "" : "s"}
          {toolCount ? ` · ${toolCount} tool${toolCount === 1 ? "" : "s"}` : ""}
        </span>
        {needsYou && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
            Needs your permission
          </span>
        )}
        <span className="ml-auto font-mono text-[10px]">
          {streaming ? <Loader2 className="inline h-3 w-3 animate-spin" /> : formatDuration(totalMs)}
        </span>
      </button>
      {open && (
        <ol className="space-y-0.5 border-t border-[var(--border-hairline)] px-2 py-1.5">
          {steps.map((step) => {
            const Icon = KIND_ICON[step.kind] || Wrench;
            const live = step.status === "running" || step.status === "awaiting_permission";
            const ms = step.durationMs ?? (live ? Date.now() - new Date(step.startedAt).getTime() : undefined);
            return (
              <li key={step.id} className="rounded-lg px-1.5 py-1 hover:bg-[var(--bg-subtle)]">
                <div className="flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  <span dir="auto" className="min-w-0 flex-1 truncate text-[var(--text-primary)]" title={step.title}>
                    {step.title}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-[var(--text-secondary)]" title={step.startedAt}>
                    {formatClock(step.startedAt)}
                    {ms !== undefined ? ` · ${formatDuration(ms)}` : ""}
                  </span>
                  <StatusBadge step={step} />
                </div>
                {step.detail && (
                  <div
                    dir="auto"
                    className="ml-5 mt-0.5 line-clamp-3 whitespace-pre-wrap break-words font-mono text-[10.5px] text-[var(--text-secondary)]"
                  >
                    {step.detail}
                  </div>
                )}
                {step.status === "awaiting_permission" && step.approvalId && (
                  <div className="ml-5 mt-1 flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy === step.id}
                      onClick={async () => {
                        setBusy(step.id);
                        try {
                          await onResolveApproval(step.approvalId as string, "approved");
                        } finally {
                          setBusy(null);
                        }
                      }}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Allow
                    </button>
                    <button
                      type="button"
                      disabled={busy === step.id}
                      onClick={async () => {
                        setBusy(step.id);
                        try {
                          await onResolveApproval(step.approvalId as string, "discarded");
                        } finally {
                          setBusy(null);
                        }
                      }}
                      className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                    >
                      Deny
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

/** A centred chat log line: call started/ended with timing, tool used, permission decisions. */
export const EventLogLine: React.FC<{ msg: Message }> = ({ msg }) => {
  const p = (msg.cardPayload || {}) as Record<string, unknown>;
  const kind = String(p.logKind || p.kind || "info");
  const Icon =
    kind === "call_started"
      ? PhoneCall
      : kind === "call_ended"
        ? PhoneOff
        : kind === "tool_used"
          ? Wrench
          : kind === "permission"
            ? ShieldCheck
            : kind === "computer"
              ? Monitor
              : Clock;
  return (
    <div className="flex justify-center">
      <div
        dir="auto"
        className="flex max-w-[90%] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] text-[var(--text-secondary)]"
      >
        <Icon className="h-3 w-3 shrink-0" />
        <span className="truncate">{msg.content}</span>
        <span className="shrink-0 font-mono text-[10px] opacity-80">{formatClock(msg.createdAt)}</span>
      </div>
    </div>
  );
};
