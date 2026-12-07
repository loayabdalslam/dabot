import type { NextFunction, Request, Response } from "express";
import type { DabotDatabase } from "../db/database.js";
import type { AutomationEngine } from "../engine/automationEngine.js";
import type { BotComputerManager } from "../engine/computer.js";
import type { MeetingAndVoiceEngine } from "../engine/meetingEngine.js";
import type { BotOrchestrator } from "../engine/orchestrator.js";
import type { PermissionBroker } from "../engine/permissions.js";
import type { ProactiveEngine } from "../engine/proactiveEngine.js";
import type { RoutineScheduler } from "../engine/scheduler.js";

export interface ApiRouteContext {
  db: DabotDatabase;
  computer: BotComputerManager;
  permissions: PermissionBroker;
  orchestrator: BotOrchestrator;
  scheduler: RoutineScheduler;
  automationEngine: AutomationEngine;
  proactiveEngine: ProactiveEngine;
  meetingEngine: MeetingAndVoiceEngine;
  emitEvent: (event: string, payload: unknown) => void;
}

export type AsyncRouteHandler = (
  req: Request<Record<string, string>>,
  res: Response,
  next: NextFunction
) => Promise<unknown> | unknown;

export function asyncHandler(fn: AsyncRouteHandler) {
  return (req: Request<Record<string, string>>, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
