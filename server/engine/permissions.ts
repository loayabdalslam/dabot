import type { DabotDatabase } from "../db/database.js";
import type { ApprovalRequest, Bot } from "../types.js";
import type { EmitFn, RunStreamer } from "./runStream.js";

export type PermissionKind = ApprovalRequest["actionType"];

export interface PermissionRequest {
  bot: Bot;
  kind: PermissionKind;
  title: string;
  summary: string;
  payload?: Record<string, unknown>;
  reviewerNote?: string;
  /** Live run the request belongs to: the permission shows up as an inline step there. */
  stream?: RunStreamer | null;
  /** Risk drives whether "ask_risky" mode asks. Read-only tools are "low". */
  risk?: "low" | "medium" | "high";
}

export interface PermissionDecision {
  allowed: boolean;
  approvalId: string | null;
  reason: "approved" | "denied" | "timeout" | "auto";
}

const DOWNLOAD_RE =
  /\b(download|install|pip\s+install|npm\s+i(nstall)?|winget|choco|curl\s+-o|wget|save\s+file|setup\.exe|\.msi\b|\.exe\b)|تحميل|حمّل|حمل\s|نزّل|نزل\s|تنزيل|ثبت|تثبيت/i;
const PURCHASE_RE =
  /\b(buy(ing)?|purchas(e|ing)|checkout|check\s*out|place\s+(an?\s+)?order|order\s+now|pay(ing|ment)?|subscribe|add\s+to\s+cart|credit\s+card|billing|top\s*up)\b|اشتري|اشتر\s|شراء|ادفع|دفع\s|طلب\s+شراء|اشترك|اشتراك|سلة\s+المشتريات|فيزا/i;
const SEND_RE =
  /\b(send(ing)?\s+(an?\s+|the\s+|all\s+)?(e-?mails?|messages?|dms?|sms|texts?)|e-?mail\s+(them|him|her|everyone|all)|publish|post\s+(it\s+)?(to|on)|tweet|delete\s+all|drop\s+table|rm\s+-rf|format\s+[a-z]:)\b|ابعت|ارسل|أرسل|انشر|احذف/i;

/** Classify free text (a prompt, a command, a tool argument) for side effects that always need a yes. */
export function classifyRisk(text: string): { kind: PermissionKind | null; label: string | null } {
  if (PURCHASE_RE.test(text)) return { kind: "purchase", label: "Purchase / payment" };
  if (DOWNLOAD_RE.test(text)) return { kind: "download", label: "Download / install" };
  if (SEND_RE.test(text)) return { kind: "send", label: "Send / publish / delete" };
  return { kind: null, label: null };
}

interface Pending {
  resolve: (d: PermissionDecision) => void;
  timer: NodeJS.Timeout;
  stepId: string | null;
  stream: RunStreamer | null;
}

/**
 * Central "ask the human first" gate used by every engine (model tool calls, ACP agents,
 * CLI commands, computer-use actions, downloads, purchases).
 * Creates an approval (visible in Approvals + inline in the streaming message) and waits.
 */
export class PermissionBroker {
  private pending = new Map<string, Pending>();

  constructor(private db: DabotDatabase, private emit: EmitFn) {}

  needsPermission(req: Pick<PermissionRequest, "kind" | "risk">): boolean {
    const mode = this.db.getSettings().toolPermissionMode || "ask_all";
    // Money and downloads always need an explicit yes, whatever the mode.
    if (req.kind === "purchase" || req.kind === "spend" || req.kind === "download") return true;
    // low = read-only, medium = writes inside Dabot (tasks/CRM), high = external side effects.
    if (mode === "auto") return false;
    if (mode === "ask_risky") return req.risk === "high";
    return req.risk !== "low";
  }

  async request(req: PermissionRequest): Promise<PermissionDecision> {
    const risk = req.risk ?? "medium";
    const stream = req.stream ?? null;
    if (!this.needsPermission({ kind: req.kind, risk })) {
      return { allowed: true, approvalId: null, reason: "auto" };
    }

    const settings = this.db.getSettings();
    const timeoutMs = Math.max(15, settings.permissionTimeoutSeconds || 300) * 1000;
    const apr = this.db.createApproval({
      botId: req.bot.id,
      botName: req.bot.name,
      messageId: null,
      actionType: req.kind,
      title: req.title,
      summary: req.summary.slice(0, 2000),
      payload: { ...(req.payload || {}), runMessageId: stream?.messageId ?? null, inline: true },
      reviewerNote: req.reviewerNote || `Permission required (${req.kind}).`,
    });

    const stepId = stream
      ? stream.step("permission", req.title, "awaiting_permission", req.summary.slice(0, 600), {
          permissionKind: req.kind,
          risk,
        })
      : null;
    if (stream && stepId) stream.updateStep(stepId, { approvalId: apr.id });

    this.db.updateBot(req.bot.id, { status: "waiting_approval", statusText: "Needs your permission" });
    this.emit("bot.status", { botId: req.bot.id, status: "waiting_approval", statusText: "Needs your permission" });
    this.emit("approval.created", apr);
    this.emit("permission.requested", { approval: apr, messageId: stream?.messageId ?? null, stepId });

    return await new Promise<PermissionDecision>((resolve) => {
      const timer = setTimeout(() => {
        this.db.resolveApproval(apr.id, "discarded");
        this.finish(apr.id, false, "timeout");
        this.emit("approval.resolved", { ...apr, status: "discarded" });
      }, timeoutMs);
      this.pending.set(apr.id, { resolve, timer, stepId, stream });
    });
  }

  /** Called by the approvals route. Returns true when a live run was waiting on it. */
  resolve(approvalId: string, decision: "approved" | "discarded"): boolean {
    return this.finish(approvalId, decision === "approved", decision === "approved" ? "approved" : "denied");
  }

  isPending(approvalId: string) {
    return this.pending.has(approvalId);
  }

  private finish(approvalId: string, allowed: boolean, reason: PermissionDecision["reason"]): boolean {
    const p = this.pending.get(approvalId);
    if (!p) return false;
    this.pending.delete(approvalId);
    clearTimeout(p.timer);
    if (p.stream && p.stepId) {
      p.stream.updateStep(p.stepId, {
        status: allowed ? "done" : "denied",
        meta: { decision: reason, decidedAt: new Date().toISOString() },
      });
    }
    p.resolve({ allowed, approvalId, reason });
    return true;
  }

  cancelAll() {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.resolve({ allowed: false, approvalId: id, reason: "denied" });
    }
    this.pending.clear();
  }
}
