import React, { useMemo, useState } from "react";
import {
  Calendar,
  CheckSquare,
  Clock,
  LayoutGrid,
  List,
  Play,
  Plus,
  Trash2,
  User,
} from "lucide-react";
import type {
  Bot,
  Company,
  CrmDeal,
  TaskItem,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
} from "../types/dabot";
import { BotMark } from "./BotMark";

interface TasksViewProps {
  company: Company | null;
  userName: string;
  tasks: TaskItem[];
  bots: Bot[];
  deals: CrmDeal[];
  onCreateTask: (body: Partial<TaskItem>) => Promise<void>;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onRunBotOnTask: (id: string, botId?: string) => Promise<void>;
}

const COLUMNS: Array<{ id: TaskStatus; label: string }> = [
  { id: "backlog", label: "Backlog" },
  { id: "todo", label: "To Do" },
  { id: "in_progress", label: "In Progress" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
];

const PRIORITY_COLORS: Record<TaskPriority, string> = {
  low: "bg-neutral-500/15 text-neutral-600 dark:text-neutral-300",
  medium: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  high: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  urgent: "bg-red-500/15 text-red-700 dark:text-red-300",
};

export const TasksView: React.FC<TasksViewProps> = ({
  company,
  userName,
  tasks,
  bots,
  deals,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onRunBotOnTask,
}) => {
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [filterTab, setFilterTab] = useState<"all" | "mine" | "bots" | "scheduled">("all");
  const [showNew, setShowNew] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [completionPercent, setCompletionPercent] = useState(0);
  const [assignedToType, setAssignedToType] = useState<"bot" | "human">("bot");
  const [assignedBotId, setAssignedBotId] = useState<string>(bots[0]?.id || "");
  const [assignedHuman, setAssignedHuman] = useState(userName || "Me");
  const [dealId, setDealId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [recurrence, setRecurrence] = useState<TaskRecurrence>("once");
  const [autoRunAtSchedule, setAutoRunAtSchedule] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);

  const botMap = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots]);

  const filteredTasks = useMemo(() => {
    if (filterTab === "mine") {
      return tasks.filter((t) => t.assignedToType === "human" || t.assignedToType === "both");
    }
    if (filterTab === "bots") {
      return tasks.filter((t) => t.assignedToType === "bot" || Boolean(t.assignedBotId));
    }
    if (filterTab === "scheduled") {
      return tasks.filter((t) => Boolean(t.scheduledAt) || t.autoRunAtSchedule);
    }
    return tasks;
  }, [tasks, filterTab]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateTask({
      title: title.trim(),
      description: description.trim(),
      priority,
      completionPercent,
      status: completionPercent === 100 ? "done" : "todo",
      assignedToType,
      assignedBotId: assignedToType === "bot" ? assignedBotId || null : null,
      assignedHuman: assignedToType === "human" ? assignedHuman.trim() || userName || "Me" : "",
      dealId: dealId || null,
      startDate: startDate || null,
      dueDate: dueDate || null,
      scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
      recurrence,
      autoRunAtSchedule: Boolean(scheduledAt && autoRunAtSchedule && assignedToType === "bot"),
    });
    setTitle("");
    setDescription("");
    setCompletionPercent(0);
    setScheduledAt("");
    setShowNew(false);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4">
        <div>
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            {company?.name || "Company"} · Task Management
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Tasks, Schedules & Progress</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-xs">
            {(
              [
                ["all", `All (${tasks.length})`],
                ["mine", "Assigned to Me"],
                ["bots", "AI Agents"],
                ["scheduled", "Scheduled"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setFilterTab(id)}
                className={`rounded-full px-3 py-1 font-medium ${
                  filterTab === id ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
            <button
              onClick={() => setViewMode("board")}
              className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${
                viewMode === "board" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Board
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${
                viewMode === "list" ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>

          <button
            onClick={() => setShowNew((s) => !s)}
            className="flex items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Task
          </button>
        </div>
      </div>

      {/* Create Task Form */}
      {showNew && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4 text-xs"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title..."
              className="sm:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            >
              <option value="low">Priority: Low</option>
              <option value="medium">Priority: Medium</option>
              <option value="high">Priority: High</option>
              <option value="urgent">Priority: Urgent</option>
            </select>
            <select
              value={assignedToType}
              onChange={(e) => setAssignedToType(e.target.value as "bot" | "human")}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            >
              <option value="bot">Assign to: AI Agent</option>
              <option value="human">Assign to: Me (Human)</option>
            </select>
            {assignedToType === "bot" ? (
              <select
                value={assignedBotId}
                onChange={(e) => setAssignedBotId(e.target.value)}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
              >
                <option value="">Select Bot</option>
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={assignedHuman}
                onChange={(e) => setAssignedHuman(e.target.value)}
                placeholder="Your name"
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
              />
            )}
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-5">
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details / instructions for Agent..."
              className="sm:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            />
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5">
              <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">Done {completionPercent}%</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={completionPercent}
                onChange={(e) => setCompletionPercent(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                title="Start Date"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 outline-none"
              />
            </div>
            <div>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                title="Due Date"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 outline-none"
              />
            </div>
          </div>

          {/* Timed Agent Execution */}
          <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2">
            <div className="flex items-center gap-1.5 font-medium">
              <Clock className="h-3.5 w-3.5 text-emerald-600" />
              <span>Schedule AI Agent Run:</span>
            </div>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 outline-none"
            />
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 outline-none"
            >
              <option value="once">Run Once</option>
              <option value="hourly">Repeat Hourly</option>
              <option value="daily">Repeat Daily</option>
              <option value="weekly">Repeat Weekly</option>
            </select>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={autoRunAtSchedule}
                onChange={(e) => setAutoRunAtSchedule(e.target.checked)}
              />
              <span>Auto-execute by Bot at scheduled time</span>
            </label>
            <select
              value={dealId}
              onChange={(e) => setDealId(e.target.value)}
              className="ml-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 outline-none"
            >
              <option value="">Link CRM Deal (optional)</option>
              {deals.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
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
              Add Task
            </button>
          </div>
        </form>
      )}

      {/* Body */}
      <div className="flex-1 overflow-auto p-6">
        {filteredTasks.length === 0 ? (
          <div className="mx-auto mt-12 max-w-md rounded-3xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <CheckSquare className="mx-auto h-8 w-8 text-[var(--text-secondary)]" />
            <h3 className="mt-3 text-base font-semibold">No matching tasks in {company?.name}</h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Create tasks with Priority, Completion %, Due Dates, and Scheduled AI Agent runs — or ask any Bot to assign tasks to you.
            </p>
            <button
              onClick={() => setShowNew(true)}
              className="mt-4 rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
            >
              + Create First Task
            </button>
          </div>
        ) : viewMode === "board" ? (
          <div className="grid min-w-[1040px] grid-cols-5 gap-3">
            {COLUMNS.map((col) => {
              const colTasks = filteredTasks.filter((t) => t.status === col.id);
              return (
                <div
                  key={col.id}
                  className="flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="mb-2.5 flex items-center justify-between px-1">
                    <span className="text-xs font-semibold">{col.label}</span>
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-medium">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {colTasks.map((task) => {
                      const bot = task.assignedBotId ? botMap.get(task.assignedBotId) : null;
                      return (
                        <div
                          key={task.id}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs shadow-2xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <select
                              value={task.priority}
                              onChange={(e) =>
                                void onUpdateTask(task.id, { priority: e.target.value as TaskPriority })
                              }
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase outline-none ${PRIORITY_COLORS[task.priority]}`}
                            >
                              <option value="low">low</option>
                              <option value="medium">medium</option>
                              <option value="high">high</option>
                              <option value="urgent">urgent</option>
                            </select>
                            <button
                              onClick={() => void onDeleteTask(task.id)}
                              className="text-[var(--text-secondary)] hover:text-red-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="mt-2 font-semibold leading-snug">{task.title}</div>
                          {task.description && (
                            <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                              {task.description}
                            </p>
                          )}

                          {/* Task Level Completion % */}
                          <div className="mt-2.5">
                            <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--text-secondary)]">
                              <span>Completion</span>
                              <span className="font-semibold text-[var(--text-primary)]">{task.completionPercent}%</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={task.completionPercent}
                              onChange={(e) =>
                                void onUpdateTask(task.id, { completionPercent: Number(e.target.value) })
                              }
                              className="h-1.5 w-full accent-[var(--text-primary)]"
                            />
                          </div>

                          {/* Dates & Schedule */}
                          {(task.dueDate || task.scheduledAt) && (
                            <div className="mt-2 space-y-0.5 text-[10.5px] text-[var(--text-secondary)]">
                              {task.dueDate && (
                                <div className="flex items-center gap-1">
                                  <Calendar className="h-3 w-3" />
                                  <span>Due: {task.dueDate}</span>
                                </div>
                              )}
                              {task.scheduledAt && (
                                <div className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                  <Clock className="h-3 w-3" />
                                  <span>
                                    {new Date(task.scheduledAt).toLocaleString([], {
                                      month: "short",
                                      day: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}{" "}
                                    ({task.recurrence})
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

                          {task.lastBotOutput && (
                            <div className="mt-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 text-[10.5px] text-[var(--text-secondary)] line-clamp-3">
                              {task.lastBotOutput}
                            </div>
                          )}

                          <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-[var(--border-hairline)] pt-2">
                            {task.assignedToType === "human" ? (
                              <span className="flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10.5px] font-medium text-blue-700 dark:text-blue-300">
                                <User className="h-3 w-3" />
                                {task.assignedHuman || "Me"}
                              </span>
                            ) : bot ? (
                              <div className="flex items-center gap-1.5 truncate">
                                <BotMark shape={bot.shape} color={bot.color} size={18} />
                                <span className="truncate text-[11px] font-medium">{bot.name}</span>
                              </div>
                            ) : (
                              <span className="text-[10.5px] text-[var(--text-secondary)]">Unassigned</span>
                            )}

                            {bots.length > 0 && (
                              <button
                                disabled={runningTaskId === task.id}
                                onClick={async () => {
                                  setRunningTaskId(task.id);
                                  try {
                                    await onRunBotOnTask(task.id, bot?.id || bots[0].id);
                                  } finally {
                                    setRunningTaskId(null);
                                  }
                                }}
                                className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-2 py-0.5 text-[10px] font-medium text-[var(--bg-surface)] disabled:opacity-40"
                              >
                                <Play className="h-2.5 w-2.5" />
                                {runningTaskId === task.id ? "Running..." : "Run Bot"}
                              </button>
                            )}
                          </div>

                          <select
                            value={task.status}
                            onChange={(e) => void onUpdateTask(task.id, { status: e.target.value as TaskStatus })}
                            className="mt-2 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[10.5px] outline-none"
                          >
                            {COLUMNS.map((c) => (
                              <option key={c.id} value={c.id}>
                                Move to: {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {filteredTasks.map((task) => {
              const bot = task.assignedBotId ? botMap.get(task.assignedBotId) : null;
              return (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-4 py-3 text-xs last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${PRIORITY_COLORS[task.priority]}`}>
                        {task.priority}
                      </span>
                      <span className="font-semibold">{task.title}</span>
                      <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px]">
                        {task.completionPercent}%
                      </span>
                      {task.dueDate && (
                        <span className="text-[10.5px] text-[var(--text-secondary)]">Due {task.dueDate}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {task.assignedToType === "human" ? (
                      <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10.5px] text-blue-700">
                        {task.assignedHuman || "Me"}
                      </span>
                    ) : bot ? (
                      <div className="flex items-center gap-1.5">
                        <BotMark shape={bot.shape} color={bot.color} size={20} />
                        <span>{bot.name}</span>
                      </div>
                    ) : null}
                    <select
                      value={task.status}
                      onChange={(e) => void onUpdateTask(task.id, { status: e.target.value as TaskStatus })}
                      className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px]"
                    >
                      {COLUMNS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    {bots.length > 0 && (
                      <button
                        onClick={() => void onRunBotOnTask(task.id, bot?.id || bots[0].id)}
                        className="rounded-full bg-[var(--text-primary)] px-3 py-1 text-[11px] font-medium text-[var(--bg-surface)]"
                      >
                        Run Bot
                      </button>
                    )}
                    <button
                      onClick={() => void onDeleteTask(task.id)}
                      className="text-[var(--text-secondary)] hover:text-red-600"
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
