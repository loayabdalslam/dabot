import React, { useMemo, useState } from "react";
import { Play, Plus, Power, Trash2, Zap } from "lucide-react";
import type {
  AutomationActionType,
  AutomationRule,
  AutomationTriggerType,
  Bot,
  Company,
} from "../types/dabot";
import { BotMark } from "./BotMark";

interface AutomationsViewProps {
  company: Company | null;
  automations: AutomationRule[];
  bots: Bot[];
  onCreate: (body: Partial<AutomationRule>) => Promise<void>;
  onUpdate: (id: string, patch: Partial<AutomationRule>) => Promise<void>;
  onRun: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const TRIGGERS: Array<{ id: AutomationTriggerType; label: string }> = [
  { id: "manual", label: "Manual Trigger" },
  { id: "schedule", label: "Scheduled Interval" },
  { id: "task.created", label: "When Task Created" },
  { id: "task.completed", label: "When Task Completed (100%)" },
  { id: "crm.deal_created", label: "When CRM Deal Created" },
  { id: "crm.deal_stage_changed", label: "When Deal Stage Changes" },
  { id: "crm.contact_created", label: "When Contact Added" },
];

const ACTIONS: Array<{ id: AutomationActionType; label: string }> = [
  { id: "run_bot_prompt", label: "Run Bot Prompt / Workflow" },
  { id: "create_task_for_human", label: "Assign a Task to Me (Human)" },
  { id: "create_task_for_bot", label: "Assign a Task to a Bot" },
  { id: "send_proactive_message", label: "Bot Initiates Chat With Me" },
  { id: "move_deal_stage", label: "Move CRM Deal Stage" },
];

export const AutomationsView: React.FC<AutomationsViewProps> = ({
  company,
  automations,
  bots,
  onCreate,
  onUpdate,
  onRun,
  onDelete,
}) => {
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState("");
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>("crm.deal_stage_changed");
  const [actionType, setActionType] = useState<AutomationActionType>("create_task_for_human");
  const [botId, setBotId] = useState<string>(bots[0]?.id || "");
  const [intervalMinutes, setIntervalMinutes] = useState("60");
  const [actionText, setActionText] = useState("");
  const [runningId, setRunningId] = useState<string | null>(null);

  const botMap = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreate({
      name: name.trim(),
      description: `${triggerType} -> ${actionType}`,
      enabled: true,
      triggerType,
      triggerConfig: triggerType === "schedule" ? { intervalMinutes: Number(intervalMinutes || 60) } : {},
      actionType,
      actionConfig:
        actionType === "run_bot_prompt"
          ? { prompt: actionText.trim() || name.trim() }
          : actionType === "send_proactive_message"
          ? { message: actionText.trim() || `Automation "${name.trim()}" triggered.` }
          : { title: actionText.trim() || name.trim(), priority: "high" },
      botId: botId || null,
    });
    setName("");
    setActionText("");
    setShowNew(false);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4">
        <div>
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            {company?.name || "Company"} · Trigger → Action Engine
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Automations</h1>
        </div>
        <button
          onClick={() => setShowNew((s) => !s)}
          className="flex items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Automation
        </button>
      </div>

      {showNew && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4 text-xs"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Automation name (e.g. Proposal Review Alert)"
              className="sm:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            />
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            >
              {TRIGGERS.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  Trigger: {tr.label}
                </option>
              ))}
            </select>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as AutomationActionType)}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            >
              {ACTIONS.map((ac) => (
                <option key={ac.id} value={ac.id}>
                  Action: {ac.label}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <input
              value={actionText}
              onChange={(e) => setActionText(e.target.value)}
              placeholder="Task title, Bot prompt, or proactive message..."
              className="sm:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            />
            <select
              value={botId}
              onChange={(e) => setBotId(e.target.value)}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            >
              <option value="">Any / First Bot</option>
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  Bot: {b.name}
                </option>
              ))}
            </select>
            {triggerType === "schedule" ? (
              <input
                type="number"
                min={1}
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(e.target.value)}
                placeholder="Interval (mins)"
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
              />
            ) : (
              <div />
            )}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-full border border-[var(--border-hairline)] px-4 py-1.5"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 font-medium text-[var(--bg-surface)]"
            >
              Create Rule
            </button>
          </div>
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-6">
        {automations.length === 0 ? (
          <div className="mx-auto mt-12 max-w-md rounded-3xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <Zap className="mx-auto h-8 w-8 text-[var(--text-secondary)]" />
            <h3 className="mt-3 text-base font-semibold">No automations configured yet</h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Connect CRM events, Task completions, or Schedules to Bot prompts, Host PC actions, or tasks assigned to you.
            </p>
            <button
              onClick={() => setShowNew(true)}
              className="mt-4 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
            >
              + Create First Automation
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-3">
            {automations.map((rule) => {
              const bot = rule.botId ? botMap.get(rule.botId) : null;
              return (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[10.5px]">
                        {rule.triggerType}
                      </span>
                      <span>→</span>
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10.5px] text-emerald-700 dark:text-emerald-300">
                        {rule.actionType}
                      </span>
                      {bot && (
                        <span className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                          <BotMark shape={bot.shape} color={bot.color} size={16} />
                          {bot.name}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold">{rule.name}</h3>
                    <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      Runs: {rule.runCount} {rule.lastStatus ? `· Last: ${rule.lastStatus}` : ""}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      disabled={runningId === rule.id}
                      onClick={async () => {
                        setRunningId(rule.id);
                        try {
                          await onRun(rule.id);
                        } finally {
                          setRunningId(null);
                        }
                      }}
                      className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-3 py-1.5 font-medium text-[var(--bg-surface)]"
                    >
                      <Play className="h-3 w-3" />
                      {runningId === rule.id ? "Running..." : "Run Now"}
                    </button>
                    <button
                      onClick={() => void onUpdate(rule.id, { enabled: !rule.enabled })}
                      className={`flex items-center gap-1 rounded-full px-3 py-1.5 font-medium ${
                        rule.enabled
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-neutral-500/15 text-neutral-500"
                      }`}
                    >
                      <Power className="h-3 w-3" />
                      {rule.enabled ? "On" : "Paused"}
                    </button>
                    <button
                      onClick={() => void onDelete(rule.id)}
                      className="rounded-full p-1.5 text-[var(--text-secondary)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
