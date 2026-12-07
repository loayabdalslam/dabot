export type BotStatus =
  | "idle"
  | "exploring"
  | "thinking"
  | "working"
  | "waiting_approval"
  | "in_meeting"
  | "scheduled";

export type BotShape = "circle" | "square" | "cloud" | "pill" | "blob" | "hex";

export type ProviderType =
  | "local-demo"
  | "openai"
  | "anthropic"
  | "gemini"
  | "xai"
  | "deepseek"
  | "openrouter"
  | "groq"
  | "ollama"
  | "custom-openai"
  | "asp-cli"
  | "asp-remote";

export type ReasoningEffort = "minimal" | "low" | "medium" | "high" | "xhigh";

export interface Company {
  id: string;
  name: string;
  industry: string;
  website: string;
  color: string;
  description: string;
  createdAt: string;
}

export interface Bot {
  id: string;
  companyId: string;
  name: string;
  handle: string;
  title: string;
  description: string;
  category: string;
  shape: BotShape;
  color: string;
  pinned: boolean;
  status: BotStatus;
  statusText: string;
  providerId: string;
  model: string;
  cliId: string | null;
  aspEndpointId: string | null;
  reasoningEffort: ReasoningEffort;
  timeoutSeconds: number;
  rateLimitPerMinute: number;
  allowHostComputerUse: boolean;
  proactiveEnabled: boolean;
  proactiveIntervalMinutes: number;
  unreadCount: number;
  naturalRules: string;
  skillIds?: string[];
  allowList: string[];
  blockList: string[];
  workspaceDir: string;
  computerControl: "bot" | "user";
  createdAt: string;
  updatedAt: string;
}

export interface Channel {
  id: string;
  companyId: string;
  name: string;
  topic: string;
  botIds: string[];
  createdAt: string;
}

export interface Message {
  id: string;
  targetType: "bot" | "channel";
  targetId: string;
  senderType: "user" | "bot" | "system";
  senderId: string;
  senderName: string;
  senderColor?: string;
  senderShape?: BotShape;
  content: string;
  cardType:
    | "text"
    | "approval"
    | "memory_suggestion"
    | "routine_created"
    | "handoff"
    | "tool_trace"
    | "email_draft"
    | "secure_form"
    | "repro_pack"
    | "quote_card"
    | "agent_action"
    | "proactive_alert"
    | "event_log";
  cardPayload: Record<string, unknown> | null;
  mentions: string[];
  createdAt: string;
}

export type RunStepKind =
  | "model"
  | "thinking"
  | "tool"
  | "permission"
  | "acp_tool"
  | "plan"
  | "computer"
  | "call"
  | "log"
  | "error";

export type RunStepStatus = "pending" | "running" | "awaiting_permission" | "done" | "failed" | "denied" | "skipped";

/** One live step of a bot run (model call, tool use, permission prompt, computer action...). */
export interface RunStep {
  id: string;
  kind: RunStepKind;
  title: string;
  detail?: string;
  status: RunStepStatus;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  approvalId?: string | null;
  meta?: Record<string, unknown>;
}

export interface MessageDeltaEvent {
  messageId: string;
  runId: string;
  targetType: "bot" | "channel";
  targetId: string;
  botId: string;
  textDelta?: string;
  thinkingDelta?: string;
  replaceText?: string;
}

export interface MessageStepEvent {
  messageId: string;
  runId: string;
  targetType: "bot" | "channel";
  targetId: string;
  botId: string;
  step: RunStep;
}

export type CuaStatus = "stopped" | "starting" | "running" | "error";

export interface CuaSandbox {
  botId: string;
  provider: "docker" | "host";
  engine: "dabot" | "cua-agent";
  agentModel?: string;
  image: string;
  apiPort: number;
  vncPort: number | null;
  containerName: string | null;
  resolution: string;
  status: CuaStatus;
  lastError?: string | null;
  startedAt?: string | null;
  osType?: string | null;
  note?: string;
}

export interface CuaRequirements {
  docker: { installed: boolean; running: boolean; version: string | null };
  python: { path: string | null; version: string | null; supported: boolean };
  computerServer: { installed: boolean; version: string | null };
  hostServer: { running: boolean; port: number };
  platform: string;
}

export interface CuaFrame {
  imageDataUrl: string;
  width: number;
  height: number;
  capturedAt: string;
}

export interface CuaAction {
  type:
    | "click"
    | "double_click"
    | "right_click"
    | "move"
    | "drag"
    | "type"
    | "key"
    | "hotkey"
    | "scroll"
    | "wait"
    | "open"
    | "run_command"
    | "screenshot";
  x?: number;
  y?: number;
  to_x?: number;
  to_y?: number;
  text?: string;
  key?: string;
  keys?: string[];
  direction?: "up" | "down";
  amount?: number;
  target?: string;
  command?: string;
}

export interface ApprovalRequest {
  id: string;
  companyId: string;
  botId: string;
  botName: string;
  messageId: string | null;
  actionType:
    | "send"
    | "spend"
    | "delete"
    | "publish"
    | "cli_exec"
    | "browser_submit"
    | "host_computer"
    | "tool_call"
    | "download"
    | "purchase"
    | "computer_use";
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  reviewerNote: string;
  status: "pending" | "approved" | "discarded";
  createdAt: string;
  resolvedAt: string | null;
}

export interface MemoryItem {
  id: string;
  botId: string;
  kind: "fact" | "suggestion";
  content: string;
  proposedRule?: string;
  status: "active" | "pending" | "dismissed";
  createdAt: string;
}

export interface Routine {
  id: string;
  companyId: string;
  botId: string;
  name: string;
  prompt: string;
  scheduleLabel: string;
  intervalMinutes: number;
  triggerType: "cron" | "event" | "manual";
  eventSource?: string;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastResult: string | null;
  createdAt: string;
}

export interface RecordedStep {
  id: string;
  action: "navigate" | "click" | "type" | "wait" | "extract" | "cli";
  target: string;
  value?: string;
  timestampMs: number;
}

export interface TaughtWorkflow {
  id: string;
  botId: string;
  name: string;
  description: string;
  steps: RecordedStep[];
  runCount: number;
  lastRunAt: string | null;
  createdAt: string;
}

export type TaskStatus = "backlog" | "todo" | "in_progress" | "review" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskRecurrence = "once" | "hourly" | "daily" | "weekly";

export interface TaskItem {
  id: string;
  companyId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  completionPercent: number;
  assignedToType: "bot" | "human" | "both";
  assignedBotId: string | null;
  assignedHuman: string;
  createdBy: string;
  dealId: string | null;
  contactId: string | null;
  startDate: string | null;
  dueDate: string | null;
  scheduledAt: string | null;
  recurrence: TaskRecurrence;
  autoRunAtSchedule: boolean;
  lastBotOutput: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DealStage = "lead" | "qualified" | "proposal" | "negotiation" | "won" | "lost";

export interface CrmContact {
  id: string;
  companyId: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  accountName: string;
  status: "prospect" | "active" | "customer" | "churned";
  notes: string;
  createdAt: string;
}

export interface CrmDeal {
  id: string;
  companyId: string;
  title: string;
  accountName: string;
  contactId: string | null;
  valueUsd: number;
  stage: DealStage;
  ownerBotId: string | null;
  expectedCloseDate: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrmActivity {
  id: string;
  companyId: string;
  entityType: "contact" | "deal";
  entityId: string;
  actor: string;
  summary: string;
  createdAt: string;
}

export type AutomationTriggerType =
  | "manual"
  | "schedule"
  | "task.created"
  | "task.completed"
  | "crm.deal_created"
  | "crm.deal_stage_changed"
  | "crm.contact_created";

export type AutomationActionType =
  | "run_bot_prompt"
  | "create_task_for_human"
  | "create_task_for_bot"
  | "send_proactive_message"
  | "move_deal_stage";

export interface AutomationRule {
  id: string;
  companyId: string;
  name: string;
  description: string;
  enabled: boolean;
  triggerType: AutomationTriggerType;
  triggerConfig: Record<string, unknown>;
  actionType: AutomationActionType;
  actionConfig: Record<string, unknown>;
  botId: string | null;
  runCount: number;
  lastRunAt: string | null;
  lastStatus: string | null;
  createdAt: string;
}

export interface ProviderConfig {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  defaultModel: string;
  models: string[];
  enabled: boolean;
  isDefault: boolean;
}

export interface DiscoveredCli {
  id: string;
  name: string;
  command: string;
  resolvedPath: string | null;
  installed: boolean;
  kind: "ai-agent" | "runtime" | "devtools" | "custom";
  aspMode: "stdio-prompt" | "json-rpc" | "acp" | "shell";
  defaultArgs: string[];
  modelFlag: string;
  effortFlag: string;
  supportedModels: string[];
  version: string | null;
  description: string;
  installHint?: string;
  foundVia?: "path" | "known-location" | "npx";
}

export interface DiscoveredIde {
  id: string;
  name: string;
  command: string;
  installed: boolean;
  resolvedPath: string | null;
  protocolSupport: "acp" | "mcp+asp" | "acp+asp";
  configTargetPath: string;
  description: string;
  sampleConfig: string;
}

export interface AspEndpoint {
  id: string;
  name: string;
  url: string;
  protocol: "asp-http" | "asp-ws" | "acp-stdio";
  authTokenMasked: string;
  status: "connected" | "disconnected" | "error";
  capabilities: string[];
  lastCheckedAt: string | null;
}

export interface VaultEntry {
  id: string;
  companyId: string;
  service: string;
  label: string;
  username: string;
  secretMasked: string;
  sessionStatus: "active" | "expired" | "none";
  allowedBotIds: string[];
  updatedAt: string;
}

export interface PluginItem {
  id: string;
  name: string;
  category: string;
  description: string;
  iconText: string;
  iconColor: string;
  transport: "builtin" | "mcp-stdio" | "mcp-http" | "cli-bridge";
  commandOrUrl: string;
  installed: boolean;
  enabled: boolean;
  config: Record<string, unknown>;
}

export interface AgencySkill {
  id: string;
  handle: string;
  name: string;
  category: string;
  department: string;
  description: string;
  vibe?: string;
  emoji?: string;
  color: string;
  shape: BotShape;
  instructions?: string;
}

export interface BotTemplate {
  id: string;
  name: string;
  handle: string;
  title: string;
  category: string;
  creator: string;
  shape: BotShape;
  color: string;
  description: string;
  naturalRules: string;
  emoji?: string;
  vibe?: string;
  skillIds?: string[];
}

export interface MeetingSession {
  id: string;
  companyId: string;
  title: string;
  platform: "Google Meet" | "Zoom" | "Microsoft Teams" | "Dabot Audio" | "Dabot Meet";
  meetingUrl?: string;
  browserListening?: boolean;
  botIds: string[];
  status: "live" | "ended";
  transcript: Array<{
    id: string;
    speaker: string;
    isBot: boolean;
    text: string;
    timestamp: string;
    botId?: string;
    audioUrl?: string;
    durationMs?: number;
  }>;
  actionItems: Array<{
    id: string;
    title: string;
    assignedBotId: string;
    status: "queued" | "done";
  }>;
  startedAt: string;
  endedAt: string | null;
  /** "standup" meetings are run by the standup engine with spoken, synthesized turns. */
  kind?: "meeting" | "standup";
  lang?: "en" | "ar";
  summary?: string;
  /** Bot id (or "user") that is speaking right now; null when nobody is. */
  currentSpeakerId?: string | null;
  userJoined?: boolean;
}

export interface VoiceCallSession {
  id: string;
  companyId: string;
  botId: string;
  botName: string;
  botColor: string;
  botShape: BotShape;
  reason: string;
  initiatedBy: "bot" | "user";
  status: "ringing" | "active" | "ended";
  turns: Array<{
    id: string;
    speaker: "bot" | "user";
    text: string;
    timestamp: string;
  }>;
  startedAt: string;
  endedAt: string | null;
}

export interface ComposioStatus {
  configured: boolean;
  apiKeyMasked: string;
  userIdPrefix: string;
  endpoint: string;
  connectedAccountsCount: number;
}

export interface CeoToolkitItem {
  slug: string;
  name: string;
  category: string;
  description: string;
  iconText: string;
  iconColor: string;
  sampleActions: string[];
  ceoUseCases: string[];
}

export interface AppSettings {
  language: "en" | "ar";
  theme: "light" | "dark";
  reviewerMode: "strict" | "balanced" | "autonomous";
  globalGuardrails: string;
  aspServerEnabled: boolean;
  protocolPreference?: "dual" | "acp" | "asp";
  aspPort: number;
  aspToken: string;
  defaultTimeoutSeconds: number;
  defaultRateLimitPerMinute: number;
  defaultReasoningEffort: ReasoningEffort;
  proactiveGlobalEnabled: boolean;
  hostComputerUsePolicy: "ask_strict" | "balanced" | "allowed";
  /** ask_all: every tool call that changes something; ask_risky: only external side effects; auto: never (downloads/purchases always ask). */
  groupChatProactive?: boolean;
  groupDiscussionRounds?: number;
  toolPermissionMode?: "ask_all" | "ask_risky" | "auto";
  permissionTimeoutSeconds?: number;
  userName: string;
  userEmail: string;
  onboardingCompleted: boolean;
  activeCompanyId: string;
}

export interface BootstrapData {
  companies: Company[];
  activeCompanyId: string;
  bots: Bot[];
  lastMessages: Record<string, Message>;
  channels: Channel[];
  approvals: ApprovalRequest[];
  routines: Routine[];
  tasks: TaskItem[];
  automations: AutomationRule[];
  crmContacts: CrmContact[];
  crmDeals: CrmDeal[];
  crmActivities: CrmActivity[];
  providers: ProviderConfig[];
  clis: DiscoveredCli[];
  ides?: DiscoveredIde[];
  aspEndpoints: AspEndpoint[];
  plugins: PluginItem[];
  templates: BotTemplate[];
  skills?: AgencySkill[];
  vaultEntries: VaultEntry[];
  meetings: MeetingSession[];
  activeCalls?: VoiceCallSession[];
  composioStatus?: ComposioStatus;
  ceoToolkits?: CeoToolkitItem[];
  settings: AppSettings;
  auditLogs: Array<Record<string, unknown>>;
}

declare global {
  interface Window {
    dabotDesktop?: {
      isElectron: boolean;
      platform: string;
      minimize: () => Promise<void>;
      maximize: () => Promise<boolean>;
      close: () => Promise<void>;
      isMaximized: () => Promise<boolean>;
      getBackendUrl: () => Promise<string>;
    };
  }
}

export type BrainKind = "fact" | "note" | "decision" | "standup" | "meeting" | "document" | "action_item";
export interface BrainEntry {
  id: string;
  companyId: string;
  kind: BrainKind;
  source: string;
  botId: string | null;
  title: string;
  content: string;
  tags: string[];
  importance: number;
  createdAt: string;
}
export interface DocumentItem {
  id: string;
  companyId: string;
  name: string;
  mime: string;
  size: number;
  chunks: number;
  indexed: boolean;
  preview: string;
  createdAt: string;
}
export interface VoiceProfile {
  enVoice: string;
  enSpeed: number;
  enPitch: number;
  enRange: number;
  arSpeed: number;
  arPitch: number;
  arRange: number;
}
export interface VoicesPayload {
  englishVoices: Array<{ id: string; style: string; gender: string; label: string }>;
  notes: { en: string; ar: string };
  bots: Array<{ botId: string; name: string; color: string; shape: BotShape; spokenArabic: string; profile: VoiceProfile }>;
}
export interface StandupConfig {
  enabled: boolean;
  time: string;
  lang: "en" | "ar";
  days: number[];
  botIds: string[];
  userJoins: boolean;
  userTurnSeconds: number;
  lastRunDate: string;
}
export interface TtsStatus {
  state: "stopped" | "starting" | "ready" | "error";
  error: string;
  port: number;
  models: Array<{ id: string; lang: "en" | "ar"; voices: number }>;
}
