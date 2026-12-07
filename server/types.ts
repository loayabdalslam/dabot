export type BotStatus =
  | "idle"
  | "exploring"
  | "thinking"
  | "working"
  | "waiting_approval"
  | "in_meeting"
  | "scheduled";

export type BotShape =
  | "circle"
  | "square"
  | "cloud"
  | "pill"
  | "blob"
  | "hex";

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
  skillIds: string[];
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

export type MessageCardType =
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

export interface RunStep {
  id: string;
  kind: RunStepKind;
  title: string;
  detail?: string;
  status: RunStepStatus;
  startedAt: string;
  endedAt?: string | null;
  durationMs?: number | null;
  approvalId?: string | null;
  meta?: Record<string, unknown>;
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
  cardType: MessageCardType;
  cardPayload: Record<string, unknown> | null;
  mentions: string[];
  createdAt: string;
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
  /** Shown when the agent is not found (how to install / log in). */
  installHint?: string;
  /** How it was found: on PATH, at a known install path, or launched on demand through npx. */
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
  /** Agents in a group chat talk to each other and join in on their own (not only when @mentioned). */
  groupChatProactive: boolean;
  /** How many discussion rounds the agents may run after each message (1-4). */
  groupDiscussionRounds: number;
  toolPermissionMode: "ask_all" | "ask_risky" | "auto";
  permissionTimeoutSeconds: number;
  userName: string;
  userEmail: string;
  onboardingCompleted: boolean;
  activeCompanyId: string;
}
