import express, { type NextFunction, type Request, type Response, type Router } from "express";
import type { ApiRouteContext } from "./context.js";
import { createBotCapabilitiesRouter } from "./modules/botCapabilities.js";
import { createIntegrationsRouter } from "./modules/integrations.js";
import { createRuntimeRouter } from "./modules/runtime.js";
import { createSystemRouter } from "./modules/system.js";
import { createTasksCrmRouter } from "./modules/tasksCrm.js";
import { createWorkspaceRouter } from "./modules/workspace.js";

/**
 * Composes all domain API route modules under `/api`.
 * New domains can be registered here without bloating a single file.
 */
export function createApiRouter(ctx: ApiRouteContext): Router {
  const router = express.Router();

  router.use(createSystemRouter(ctx));
  router.use(createWorkspaceRouter(ctx));
  router.use(createTasksCrmRouter(ctx));
  router.use(createBotCapabilitiesRouter(ctx));
  router.use(createRuntimeRouter(ctx));
  router.use(createIntegrationsRouter(ctx));

  // Centralized fallback error handler for async route modules
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  });

  return router;
}
