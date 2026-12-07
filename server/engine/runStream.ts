import { v4 as uuid } from "uuid";
import type { DabotDatabase } from "../db/database.js";
import type { Bot, Message, RunStep, RunStepKind, RunStepStatus } from "../types.js";

export type EmitFn = (event: string, payload: unknown) => void;

/**
 * Streaming events produced by providers / CLIs / ACP agents / computer-use loops.
 * Every engine reports through this one shape so the chat can render it live.
 */
export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "thinking"; delta: string }
  | {
      type: "step";
      /** Stable id so later updates (running -> done) patch the same row. */
      id?: string;
      kind: RunStepKind;
      title: string;
      detail?: string;
      status: RunStepStatus;
      meta?: Record<string, unknown>;
    }
  | { type: "replace_text"; text: string };

export type StreamSink = (event: StreamEvent) => void;

const FLUSH_MS = 60;

/**
 * Owns one streamed bot reply: creates a placeholder message, pushes text / thinking deltas
 * and step updates over the WebSocket (throttled), and persists the final state.
 */
export class RunStreamer {
  readonly runId = `run-${uuid().slice(0, 10)}`;
  readonly message: Message;
  private text = "";
  private thinking = "";
  private steps: RunStep[] = [];
  private pendingText = "";
  private pendingThinking = "";
  private flushTimer: NodeJS.Timeout | null = null;
  private finished = false;
  private readonly startedAt = Date.now();
  private thinkingStartedAt: number | null = null;
  private thinkingEndedAt: number | null = null;

  constructor(
    private db: DabotDatabase,
    private emit: EmitFn,
    bot: Bot,
    targetType: "bot" | "channel",
    targetId: string,
    extraPayload: Record<string, unknown> = {}
  ) {
    this.message = db.addMessage({
      targetType,
      targetId,
      senderType: "bot",
      senderId: bot.id,
      senderName: bot.name,
      senderColor: bot.color,
      senderShape: bot.shape,
      content: "",
      cardType: "text",
      cardPayload: { streaming: true, runId: this.runId, steps: [], thinking: "", startedAt: new Date().toISOString(), ...extraPayload },
      mentions: [],
    });
    this.emit("message.created", this.message);
  }

  get messageId() {
    return this.message.id;
  }

  get currentText() {
    return this.text;
  }

  get currentSteps() {
    return this.steps;
  }

  /** Sink to hand to providers / ACP / CUA. */
  readonly sink: StreamSink = (event) => {
    if (this.finished) return;
    switch (event.type) {
      case "text":
        if (!event.delta) return;
        if (this.thinkingStartedAt && !this.thinkingEndedAt) this.thinkingEndedAt = Date.now();
        this.text += event.delta;
        this.pendingText += event.delta;
        this.scheduleFlush();
        return;
      case "replace_text":
        this.text = event.text;
        this.pendingText = "";
        this.flush();
        this.emit("message.delta", { ...this.base(), replaceText: event.text });
        return;
      case "thinking":
        if (!event.delta) return;
        if (!this.thinkingStartedAt) this.thinkingStartedAt = Date.now();
        this.thinking += event.delta;
        this.pendingThinking += event.delta;
        this.scheduleFlush();
        return;
      case "step":
        this.upsertStep(event);
        return;
    }
  };

  /** Start (or update) a step and return its id. */
  step(kind: RunStepKind, title: string, status: RunStepStatus = "running", detail?: string, meta?: Record<string, unknown>, id?: string) {
    const stepId = id || `stp-${uuid().slice(0, 8)}`;
    this.upsertStep({ type: "step", id: stepId, kind, title, status, detail, meta });
    return stepId;
  }

  updateStep(id: string, patch: Partial<Omit<RunStep, "id">>) {
    const existing = this.steps.find((s) => s.id === id);
    if (!existing) return;
    this.upsertStep({
      type: "step",
      id,
      kind: patch.kind || existing.kind,
      title: patch.title || existing.title,
      detail: patch.detail ?? existing.detail,
      status: patch.status || existing.status,
      meta: { ...(existing.meta || {}), ...(patch.meta || {}) },
      ...(patch.approvalId !== undefined ? { approvalId: patch.approvalId } : {}),
    } as Extract<StreamEvent, { type: "step" }> & { approvalId?: string | null });
  }

  private upsertStep(ev: Extract<StreamEvent, { type: "step" }> & { approvalId?: string | null }) {
    const now = new Date();
    const id = ev.id || `stp-${uuid().slice(0, 8)}`;
    let step = this.steps.find((s) => s.id === id);
    const terminal = ev.status === "done" || ev.status === "failed" || ev.status === "denied" || ev.status === "skipped";
    if (!step) {
      step = {
        id,
        kind: ev.kind,
        title: ev.title,
        detail: ev.detail,
        status: ev.status,
        startedAt: now.toISOString(),
        endedAt: terminal ? now.toISOString() : null,
        durationMs: terminal ? 0 : null,
        approvalId: ev.approvalId ?? null,
        meta: ev.meta,
      };
      this.steps.push(step);
    } else {
      step.kind = ev.kind;
      step.title = ev.title || step.title;
      if (ev.detail !== undefined) step.detail = ev.detail;
      step.status = ev.status;
      if (ev.meta) step.meta = { ...(step.meta || {}), ...ev.meta };
      if (ev.approvalId !== undefined) step.approvalId = ev.approvalId;
      if (terminal && !step.endedAt) {
        step.endedAt = now.toISOString();
        step.durationMs = now.getTime() - new Date(step.startedAt).getTime();
      }
    }
    this.flush();
    this.emit("message.step", { ...this.base(), step });
  }

  private base() {
    return {
      messageId: this.message.id,
      runId: this.runId,
      targetType: this.message.targetType,
      targetId: this.message.targetId,
      botId: this.message.senderId,
    };
  }

  private scheduleFlush() {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, FLUSH_MS);
  }

  private flush() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (!this.pendingText && !this.pendingThinking) return;
    this.emit("message.delta", {
      ...this.base(),
      ...(this.pendingText ? { textDelta: this.pendingText } : {}),
      ...(this.pendingThinking ? { thinkingDelta: this.pendingThinking } : {}),
    });
    this.pendingText = "";
    this.pendingThinking = "";
  }

  /** Drop the placeholder entirely (a bot that chose not to speak leaves no trace in the chat). */
  discard(): Message {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.finished = true;
    this.db.deleteMessage(this.message.id);
    this.emit("message.deleted", {
      id: this.message.id,
      targetType: this.message.targetType,
      targetId: this.message.targetId,
    });
    return { ...this.message, cardPayload: { ...(this.message.cardPayload || {}), streaming: false, passed: true } };
  }

  /** Persist the final message and notify clients. */
  finish(final: {
    content?: string;
    cardType?: Message["cardType"];
    payload?: Record<string, unknown>;
    mentions?: string[];
    error?: boolean;
  } = {}): Message {
    this.flush();
    this.finished = true;
    // Close any step still running so the timeline never shows a dangling spinner.
    const now = new Date();
    for (const s of this.steps) {
      if (s.status === "running" || s.status === "pending" || s.status === "awaiting_permission") {
        s.status = final.error ? "failed" : "done";
        s.endedAt = now.toISOString();
        s.durationMs = now.getTime() - new Date(s.startedAt).getTime();
      }
    }
    const content = final.content ?? this.text;
    const cardPayload: Record<string, unknown> = {
      ...(this.message.cardPayload || {}),
      ...(final.payload || {}),
      streaming: false,
      runId: this.runId,
      steps: this.steps,
      thinking: this.thinking,
      thinkingMs:
        this.thinkingStartedAt != null ? (this.thinkingEndedAt ?? Date.now()) - this.thinkingStartedAt : null,
      totalMs: Date.now() - this.startedAt,
      ...(final.error ? { error: true } : {}),
    };
    const updated =
      this.db.updateMessage(this.message.id, {
        content: content || (final.error ? "⚠️ Error" : "(Empty response)"),
        cardType: final.cardType || "text",
        cardPayload,
        mentions: final.mentions,
      }) || this.message;
    this.emit("message.updated", updated);
    return updated;
  }
}

/** Small helper: post a one-line chat log entry (calls, tools, permissions). */
export function postEventLog(
  db: DabotDatabase,
  emit: EmitFn,
  params: {
    bot: Bot;
    targetType?: "bot" | "channel";
    targetId?: string;
    text: string;
    kind: "call_started" | "call_ended" | "tool_used" | "permission" | "computer" | "info";
    meta?: Record<string, unknown>;
  }
): Message {
  const msg = db.addMessage({
    targetType: params.targetType || "bot",
    targetId: params.targetId || params.bot.id,
    senderType: "system",
    senderId: params.bot.id,
    senderName: params.bot.name,
    senderColor: params.bot.color,
    senderShape: params.bot.shape,
    content: params.text,
    cardType: "event_log",
    cardPayload: { logKind: params.kind, at: new Date().toISOString(), ...(params.meta || {}) },
    mentions: [],
  });
  emit("message.created", msg);
  return msg;
}
