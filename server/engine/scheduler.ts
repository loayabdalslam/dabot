import { DabotDatabase } from "../db/database.js";
import type { Routine, TaskItem } from "../types.js";
import { AutomationEngine } from "./automationEngine.js";
import { BotOrchestrator } from "./orchestrator.js";

export class RoutineScheduler {
  private timer: NodeJS.Timeout | null = null;
  private db: DabotDatabase;
  private orchestrator: BotOrchestrator;
  private automationEngine: AutomationEngine | null = null;
  private emitEvent: (event: string, payload: unknown) => void;
  private running = new Set<string>();

  constructor(
    db: DabotDatabase,
    orchestrator: BotOrchestrator,
    emitEvent: (event: string, payload: unknown) => void
  ) {
    this.db = db;
    this.orchestrator = orchestrator;
    this.emitEvent = emitEvent;
  }

  setAutomationEngine(engine: AutomationEngine) {
    this.automationEngine = engine;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, 15_000);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick() {
    const now = Date.now();

    // 1. Due Routines
    const routines = this.db.listRoutines().filter((r) => r.enabled);
    for (const r of routines) {
      if (!r.nextRunAt) continue;
      if (new Date(r.nextRunAt).getTime() <= now && !this.running.has(r.id)) {
        await this.runRoutineNow(r.id);
      }
    }

    // 2. Due Scheduled Tasks assigned to AI Agents
    const companies = this.db.listCompanies();
    for (const comp of companies) {
      const tasks = this.db.listTasks(comp.id);
      for (const task of tasks) {
        if (
          task.autoRunAtSchedule &&
          task.scheduledAt &&
          task.status !== "done" &&
          new Date(task.scheduledAt).getTime() <= now &&
          !this.running.has(task.id)
        ) {
          await this.runScheduledTask(task);
        }
      }

      // 3. Due Schedule-Triggered Automations
      if (this.automationEngine) {
        const rules = this.db
          .listAutomations(comp.id)
          .filter((a) => a.enabled && a.triggerType === "schedule");
        for (const rule of rules) {
          const intervalMins = Math.max(1, Number(rule.triggerConfig.intervalMinutes || 60));
          const lastMs = rule.lastRunAt ? new Date(rule.lastRunAt).getTime() : 0;
          if (now - lastMs >= intervalMins * 60_000 && !this.running.has(rule.id)) {
            this.running.add(rule.id);
            try {
              await this.automationEngine.executeRule(rule, { scheduledAt: new Date(now).toISOString() });
            } finally {
              this.running.delete(rule.id);
            }
          }
        }
      }
    }
  }

  async runScheduledTask(task: TaskItem) {
    const bot =
      (task.assignedBotId ? this.db.getBot(task.assignedBotId) : null) ||
      this.db.listBots(task.companyId)[0];
    if (!bot) return;

    this.running.add(task.id);
    try {
      this.db.updateTask(task.id, { status: "in_progress", completionPercent: Math.max(25, task.completionPercent) });
      const prompt = `[Scheduled Task Due: ${task.title}]\nPriority: ${task.priority}\nDue Date: ${task.dueDate || "none"}\nDetails: ${task.description || "Execute and report results."}`;
      const reply = await this.orchestrator.runSingleBotTurn(bot, "bot", bot.id, prompt);

      let nextSchedule: string | null = null;
      let nextAutoRun = false;
      if (task.recurrence !== "once" && task.scheduledAt) {
        const base = Math.max(Date.now(), new Date(task.scheduledAt).getTime());
        const deltaMs =
          task.recurrence === "hourly"
            ? 3600_000
            : task.recurrence === "weekly"
            ? 7 * 86400_000
            : 86400_000;
        nextSchedule = new Date(base + deltaMs).toISOString();
        nextAutoRun = true;
      }

      const updated = this.db.updateTask(task.id, {
        status: task.recurrence === "once" ? "review" : "todo",
        completionPercent: task.recurrence === "once" ? 90 : task.completionPercent,
        lastBotOutput: reply.content,
        scheduledAt: nextSchedule,
        autoRunAtSchedule: nextAutoRun,
      });

      this.db.logAudit(bot.id, "scheduler", `task.scheduled:${task.title}`, "completed", reply.content.slice(0, 120));
      this.emitEvent("task.updated", updated);
    } finally {
      this.running.delete(task.id);
    }
  }

  async runRoutineNow(routineId: string): Promise<Routine | null> {
    const routine = this.db.listRoutines().find((r) => r.id === routineId);
    if (!routine) return null;
    const bot = this.db.getBot(routine.botId);
    if (!bot) return null;

    this.running.add(routineId);
    try {
      const reply = await this.orchestrator.runSingleBotTurn(
        bot,
        "bot",
        bot.id,
        `[Scheduled Routine: ${routine.name}] ${routine.prompt}`
      );
      const nowIso = new Date().toISOString();
      const nextIso = new Date(Date.now() + Math.max(1, routine.intervalMinutes) * 60_000).toISOString();
      const updated = this.db.updateRoutine(routineId, {
        lastRunAt: nowIso,
        nextRunAt: nextIso,
        lastResult: reply.content.slice(0, 140),
      });
      this.db.logAudit(bot.id, "scheduler", `routine.run:${routine.name}`, "completed", reply.content.slice(0, 140));
      this.emitEvent("routine.ran", { routine: updated, message: reply });
      return updated;
    } finally {
      this.running.delete(routineId);
    }
  }
}
