import React from "react";
import { Check, History, ShieldAlert, X } from "lucide-react";
import { translations } from "../i18n/translations";
import type { ApprovalRequest } from "../types/dabot";

interface ApprovalsViewProps {
  language: "en" | "ar";
  approvals: ApprovalRequest[];
  auditLogs: Array<Record<string, unknown>>;
  onResolve: (id: string, decision: "approved" | "discarded") => Promise<void>;
}

export const ApprovalsView: React.FC<ApprovalsViewProps> = ({
  language,
  approvals,
  auditLogs,
  onResolve,
}) => {
  const t = translations[language];
  const pending = approvals.filter((a) => a.status === "pending");
  const resolved = approvals.filter((a) => a.status !== "pending");

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <div>
          <div className="text-xs font-medium text-[var(--text-secondary)]">Security & Controls</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Approval before it ships.</h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            You choose which actions need a yes, like sending, spending, deleting, publishing, or sensitive CLI runs.
          </p>
        </div>

        {/* Pending Queue */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <span>
              {t.needsYes} ({pending.length})
            </span>
          </div>

          {pending.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
              All clear! No actions waiting on your approval right now.
            </div>
          ) : (
            pending.map((apr) => (
              <div
                key={apr.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-2xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-amber-700 dark:text-amber-300">
                      {apr.actionType}
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      {apr.botName} asks
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold">{apr.title}</h3>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{apr.summary}</p>
                  {apr.reviewerNote && (
                    <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                      Reviewer: {apr.reviewerNote}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void onResolve(apr.id, "approved")}
                    className="flex items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)] hover:opacity-90"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {t.approve}
                  </button>
                  <button
                    onClick={() => void onResolve(apr.id, "discarded")}
                    className="flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-4 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t.discard}
                  </button>
                </div>
              </div>
            ))
          )}
        </section>

        {/* History */}
        {resolved.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[var(--text-secondary)]">Recent Decisions</h2>
            {resolved.slice(0, 8).map((apr) => (
              <div
                key={apr.id}
                className="flex items-center justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-semibold">{apr.title}</span>
                  <span className="ml-2 text-[var(--text-secondary)]">({apr.botName})</span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-medium ${
                    apr.status === "approved"
                      ? "bg-emerald-500/15 text-emerald-700"
                      : "bg-neutral-500/15 text-neutral-500"
                  }`}
                >
                  {apr.status}
                </span>
              </div>
            ))}
          </section>
        )}

        {/* Security Audit Log */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <History className="h-4 w-4 text-[var(--text-secondary)]" />
            <span>Security & ASP Audit Trail</span>
          </div>
          <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {auditLogs.slice(0, 15).map((log, i) => (
              <div
                key={String(log.id || i)}
                className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-2 text-xs last:border-b-0"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="font-mono text-[11px] font-semibold">{String(log.action)}</span>
                  <span className="truncate text-[var(--text-secondary)]">{String(log.details)}</span>
                </div>
                <span className="ml-2 shrink-0 rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px]">
                  {String(log.decision)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
