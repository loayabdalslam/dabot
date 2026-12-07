import { RateLimiter } from "../asp/rateLimiter.js";
import { acpBridge } from "../asp/cliDiscovery.js";
import { DabotDatabase } from "../db/database.js";
import { seedDatabaseIfEmpty } from "../db/seed.js";
import { AutomationEngine } from "../engine/automationEngine.js";
import { Brain } from "../engine/brain.js";
import { BotComputerManager } from "../engine/computer.js";
import { DocumentStore } from "../engine/documents.js";
import { MeetingAndVoiceEngine } from "../engine/meetingEngine.js";
import { BotOrchestrator } from "../engine/orchestrator.js";
import { PermissionBroker } from "../engine/permissions.js";
import { ProactiveEngine } from "../engine/proactiveEngine.js";
import { RoutineScheduler } from "../engine/scheduler.js";
import { StandupEngine } from "../engine/standupEngine.js";
import { TtsManager } from "../engine/tts.js";
import { VoiceDirectory } from "../engine/voices.js";
import { EventBus } from "./eventBus.js";

export interface AppContainer {
  dataDir: string;
  eventBus: EventBus;
  emitEvent: (event: string, payload: unknown) => void;
  db: DabotDatabase;
  rateLimiter: RateLimiter;
  computer: BotComputerManager;
  permissions: PermissionBroker;
  orchestrator: BotOrchestrator;
  automationEngine: AutomationEngine;
  scheduler: RoutineScheduler;
  proactiveEngine: ProactiveEngine;
  meetingEngine: MeetingAndVoiceEngine;
  brain: Brain;
  docs: DocumentStore;
  tts: TtsManager;
  voices: VoiceDirectory;
  standup: StandupEngine;
  shutdown: () => Promise<void>;
}

/**
 * Dependency-injection container for all Dabot backend services and engines.
 * Centralizing service wiring here keeps server/index.ts minimal and makes it
 * straightforward to register new engines or swap implementations.
 */
export function createAppContainer(dataDir: string): AppContainer {
  const eventBus = new EventBus();
  const emitEvent = (event: string, payload: unknown) => eventBus.emit(event, payload);

  const db = new DabotDatabase(dataDir);
  seedDatabaseIfEmpty(db);

  const rateLimiter = new RateLimiter();
  const computer = new BotComputerManager(emitEvent);
  const permissions = new PermissionBroker(db, emitEvent);
  const orchestrator = new BotOrchestrator(db, computer, emitEvent, rateLimiter, permissions);

  const automationEngine = new AutomationEngine(db, orchestrator, emitEvent);
  const scheduler = new RoutineScheduler(db, orchestrator, emitEvent);
  scheduler.setAutomationEngine(automationEngine);
  scheduler.start();

  const proactiveEngine = new ProactiveEngine(db, orchestrator, emitEvent);
  proactiveEngine.start();

  const meetingEngine = new MeetingAndVoiceEngine(db, computer, orchestrator, emitEvent);
  meetingEngine.start();

  const brain = new Brain(db);
  orchestrator.setBrain(brain);
  const docs = new DocumentStore(db, brain);
  const tts = new TtsManager(dataDir);
  const voices = new VoiceDirectory(db);
  const standup = new StandupEngine(db, brain, tts, voices, emitEvent);
  standup.start();

  if (process.env.DABOT_TTS_AUTOSTART !== "0") {
    void tts.start().catch((e) => console.warn("[tts] not started:", e instanceof Error ? e.message : e));
  }

  const shutdown = async () => {
    scheduler.stop();
    proactiveEngine.stop();
    meetingEngine.stop();
    standup.stop();
    tts.stop();
    acpBridge.closeAll();
    permissions.cancelAll();
    await computer.closeAll();
    eventBus.closeAll();
    db.db.close();
  };

  return {
    dataDir,
    eventBus,
    emitEvent,
    db,
    rateLimiter,
    computer,
    permissions,
    orchestrator,
    automationEngine,
    scheduler,
    proactiveEngine,
    meetingEngine,
    brain,
    docs,
    tts,
    voices,
    standup,
    shutdown,
  };
}
