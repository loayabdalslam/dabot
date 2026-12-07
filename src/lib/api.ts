import type {
  AgencySkill,
  AppSettings,
  ApprovalRequest,
  AspEndpoint,
  AutomationRule,
  BootstrapData,
  Bot,
  CeoToolkitItem,
  Channel,
  Company,
  CrmContact,
  CrmDeal,
  DiscoveredCli,
  MeetingSession,
  MemoryItem,
  Message,
  PluginItem,
  ProviderConfig,
  ReasoningEffort,
  Routine,
  TaskItem,
  TaughtWorkflow,
  VaultEntry,
  VoiceCallSession,
  BrainEntry,
  DocumentItem,
  StandupConfig,
  TtsStatus,
  VoiceProfile,
  VoicesPayload,
} from "../types/dabot";

function getBaseUrl(): string {
  if (typeof window !== "undefined") {
    if (window.location.protocol === "file:") {
      return "http://127.0.0.1:43110";
    }
    if (window.location.port === "5173") {
      return "";
    }
  }
  return "http://127.0.0.1:43110";
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getBaseUrl();
  const res = await fetch(`${base}/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  bootstrap: (companyId?: string) =>
    req<BootstrapData>(companyId ? `/bootstrap?companyId=${encodeURIComponent(companyId)}` : "/bootstrap"),

  // Onboarding
  completeOnboarding: (body: {
    userName?: string;
    userEmail?: string;
    language?: "en" | "ar";
    companyName: string;
    industry?: string;
    website?: string;
    companyColor?: string;
    companyDescription?: string;
    starterTemplateIds?: string[];
    customBot?: { name: string; title: string; description?: string; skillIds?: string[] };
    autoBuildCompany?: boolean;
    providerId?: string;
    apiKey?: string;
    cliId?: string | null;
  }) => req<{ company: Company; bots: Bot[]; channel?: Channel | null; settings: AppSettings }>("/onboarding/complete", { method: "POST", body: JSON.stringify(body) }),

  // Skills & Built-in 1,000 Prompt Playbooks
  listSkills: () => req<AgencySkill[]>("/skills"),
  getSkill: (id: string) => req<AgencySkill>(`/skills/${encodeURIComponent(id)}`),
  getBuiltinSkills: (q = "", domain = "All", limit = 60) =>
    req<{
      skills: Array<{
        id: string;
        name: string;
        nameAr: string;
        category: string;
        description: string;
        descriptionAr: string;
        playbook: string;
      }>;
      prompts: {
        total: number;
        matched: number;
        domains: string[];
        items: Array<{
          id: string;
          domain: string;
          prompt: string;
          builtinSkillId: string;
          recommendedActions: string[];
          antiDriftRule: string;
        }>;
      };
    }>(`/builtin-skills?q=${encodeURIComponent(q)}&domain=${encodeURIComponent(domain)}&limit=${limit}`),

  // Companies
  createCompany: (body: { name: string; industry?: string; website?: string; color?: string; description?: string }) =>
    req<Company>("/companies", { method: "POST", body: JSON.stringify(body) }),
  updateCompany: (id: string, patch: Partial<Company>) =>
    req<Company>(`/companies/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  selectCompany: (id: string) =>
    req<{ company: Company; settings: AppSettings }>(`/companies/${id}/select`, { method: "POST" }),
  deleteCompany: (id: string) => req<{ ok: boolean; remaining: Company[] }>(`/companies/${id}`, { method: "DELETE" }),

  // Bots
  createBot: (body: Partial<Bot>) => req<Bot>("/bots", { method: "POST", body: JSON.stringify(body) }),
  updateBot: (id: string, body: Partial<Bot>) =>
    req<Bot>(`/bots/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteBot: (id: string) => req<{ ok: boolean }>(`/bots/${id}`, { method: "DELETE" }),
  exportTemplate: (id: string) => req<Record<string, unknown>>(`/bots/${id}/export-template`),

  // Channels (Group Chats)
  createChannel: (body: { name: string; topic?: string; botIds: string[] }) =>
    req<Channel>("/channels", { method: "POST", body: JSON.stringify(body) }),
  updateChannel: (id: string, body: { name?: string; topic?: string; botIds?: string[] }) =>
    req<Channel>(`/channels/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteChannel: (id: string) => req<{ ok: boolean }>(`/channels/${id}`, { method: "DELETE" }),
  discussChannel: (id: string, body: { topic: string; rounds?: number }) =>
    req<{ replies: Message[] }>(`/channels/${id}/discuss`, { method: "POST", body: JSON.stringify(body) }),

  // Messages
  getMessages: (targetType: "bot" | "channel", targetId: string) =>
    req<Message[]>(`/messages/${targetType}/${targetId}`),
  sendMessage: (
    targetType: "bot" | "channel",
    targetId: string,
    body: { content: string; providerId?: string; model?: string; cliId?: string | null }
  ) =>
    req<{ userMessage: Message; replies: Message[] }>(`/messages/${targetType}/${targetId}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Task Management
  createTask: (body: Partial<TaskItem>) =>
    req<TaskItem>("/tasks", { method: "POST", body: JSON.stringify(body) }),
  updateTask: (id: string, patch: Partial<TaskItem>) =>
    req<TaskItem>(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteTask: (id: string) => req<{ ok: boolean }>(`/tasks/${id}`, { method: "DELETE" }),
  runBotOnTask: (id: string, botId?: string) =>
    req<{ task: TaskItem; message: Message }>(`/tasks/${id}/run-bot`, {
      method: "POST",
      body: JSON.stringify({ botId }),
    }),

  // Small CRM
  createContact: (body: Partial<CrmContact>) =>
    req<CrmContact>("/crm/contacts", { method: "POST", body: JSON.stringify(body) }),
  updateContact: (id: string, patch: Partial<CrmContact>) =>
    req<CrmContact>(`/crm/contacts/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteContact: (id: string) => req<{ ok: boolean }>(`/crm/contacts/${id}`, { method: "DELETE" }),
  createDeal: (body: Partial<CrmDeal>) =>
    req<CrmDeal>("/crm/deals", { method: "POST", body: JSON.stringify(body) }),
  updateDeal: (id: string, patch: Partial<CrmDeal>) =>
    req<CrmDeal>(`/crm/deals/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteDeal: (id: string) => req<{ ok: boolean }>(`/crm/deals/${id}`, { method: "DELETE" }),
  askBotOnDeal: (id: string, body: { botId?: string; instruction?: string }) =>
    req<{ message: Message }>(`/crm/deals/${id}/ask-bot`, { method: "POST", body: JSON.stringify(body) }),

  // Approvals
  resolveApproval: (id: string, decision: "approved" | "discarded") =>
    req<ApprovalRequest>(`/approvals/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    }),

  // Memories
  getMemories: (botId: string) => req<MemoryItem[]>(`/bots/${botId}/memories`),
  addMemory: (botId: string, content: string) =>
    req<MemoryItem>(`/bots/${botId}/memories`, {
      method: "POST",
      body: JSON.stringify({ content, kind: "fact", status: "active" }),
    }),
  updateMemory: (id: string, status: "active" | "dismissed", messageId?: string, cardPayload?: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/memories/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, messageId, cardPayload }),
    }),
  deleteMemory: (id: string) => req<{ ok: boolean }>(`/memories/${id}`, { method: "DELETE" }),

  // Routines
  getRoutines: (botId?: string) => req<Routine[]>(botId ? `/routines?botId=${botId}` : "/routines"),
  createRoutine: (body: Partial<Routine>) =>
    req<Routine>("/routines", { method: "POST", body: JSON.stringify(body) }),
  toggleRoutine: (id: string, enabled: boolean) =>
    req<Routine>(`/routines/${id}`, { method: "PATCH", body: JSON.stringify({ enabled }) }),
  runRoutineNow: (id: string) => req<Routine>(`/routines/${id}/run`, { method: "POST" }),
  deleteRoutine: (id: string) => req<{ ok: boolean }>(`/routines/${id}`, { method: "DELETE" }),

  // Workflows
  getWorkflows: (botId: string) => req<TaughtWorkflow[]>(`/bots/${botId}/workflows`),
  startTeachRecording: (botId: string) =>
    req<{ recording: boolean }>(`/bots/${botId}/workflows/record/start`, { method: "POST" }),
  stopTeachRecording: (botId: string, body: { name: string; description?: string; steps?: unknown[] }) =>
    req<TaughtWorkflow>(`/bots/${botId}/workflows/record/stop`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  replayWorkflow: (id: string) => req<{ ok: boolean; message: Message }>(`/workflows/${id}/replay`, { method: "POST" }),
  deleteWorkflow: (id: string) => req<{ ok: boolean }>(`/workflows/${id}`, { method: "DELETE" }),

  // Computer
  listFiles: (botId: string, relPath = "") =>
    req<Array<{ name: string; relPath: string; isDirectory: boolean; size: number; updatedAt: string }>>(
      `/bots/${botId}/computer/files?path=${encodeURIComponent(relPath)}`
    ),
  readFile: (botId: string, relPath: string) =>
    req<{ path: string; content: string }>(`/bots/${botId}/computer/file?path=${encodeURIComponent(relPath)}`),
  writeFile: (botId: string, path: string, content: string) =>
    req<unknown>(`/bots/${botId}/computer/file`, { method: "POST", body: JSON.stringify({ path, content }) }),
  deleteFile: (botId: string, relPath: string) =>
    req<{ ok: boolean }>(`/bots/${botId}/computer/file?path=${encodeURIComponent(relPath)}`, { method: "DELETE" }),
  runTerminal: (botId: string, command: string) =>
    req<{ exitCode: number; stdout: string; stderr: string; durationMs: number }>(
      `/bots/${botId}/computer/terminal`,
      { method: "POST", body: JSON.stringify({ command }) }
    ),
  getBrowserFrame: (botId: string) =>
    req<{ url: string; title: string; imageDataUrl: string; recording: boolean; recordedSteps: unknown[] }>(
      `/bots/${botId}/computer/browser`
    ),
  navigateBrowser: (botId: string, url: string) =>
    req<{ url: string; title: string; imageDataUrl: string; recording: boolean; recordedSteps: unknown[] }>(
      `/bots/${botId}/computer/browser/navigate`,
      { method: "POST", body: JSON.stringify({ url }) }
    ),
  clickBrowser: (botId: string, x: number, y: number) =>
    req<{ url: string; title: string; imageDataUrl: string; recording: boolean; recordedSteps: unknown[] }>(
      `/bots/${botId}/computer/browser/click`,
      { method: "POST", body: JSON.stringify({ x, y }) }
    ),
  typeBrowser: (botId: string, text: string, pressEnter = false) =>
    req<{ url: string; title: string; imageDataUrl: string; recording: boolean; recordedSteps: unknown[] }>(
      `/bots/${botId}/computer/browser/type`,
      { method: "POST", body: JSON.stringify({ text, pressEnter }) }
    ),
  scrollBrowser: (botId: string, deltaY: number) =>
    req<{ url: string; title: string; imageDataUrl: string; recording: boolean }>(
      `/bots/${botId}/computer/browser/scroll`,
      { method: "POST", body: JSON.stringify({ deltaY }) }
    ),

  // Ego Lite Live Browser
  egoLiteStatus: () =>
    req<{
      available: boolean;
      binaryPath: string | null;
      activeSpaces: string[];
      recentActions: Array<{ id: string; botId: string; action: string; detail: string; url?: string; timestamp: string }>;
    }>("/ego-lite/status"),
  getEgoLiteFrame: (botId: string) =>
    req<{ url: string; title: string; imageDataUrl: string; engine?: string }>(
      `/ego-lite/frame?botId=${encodeURIComponent(botId)}`
    ),
  egoLiteNavigate: (botId: string, url: string) =>
    req<{ url: string; title: string; imageDataUrl: string; engine?: string }>("/ego-lite/navigate", {
      method: "POST",
      body: JSON.stringify({ botId, url }),
    }),
  egoLiteClick: (botId: string, payload: { x?: number; y?: number; text?: string }) =>
    req<{ url: string; title: string; imageDataUrl: string; engine?: string }>("/ego-lite/click", {
      method: "POST",
      body: JSON.stringify({ botId, ...payload }),
    }),
  egoLiteType: (botId: string, text: string, pressEnter = true) =>
    req<{ url: string; title: string; imageDataUrl: string; engine?: string }>("/ego-lite/type", {
      method: "POST",
      body: JSON.stringify({ botId, text, pressEnter }),
    }),
  egoLiteScroll: (botId: string, deltaY: number) =>
    req<{ url: string; title: string; imageDataUrl: string; engine?: string }>("/ego-lite/scroll", {
      method: "POST",
      body: JSON.stringify({ botId, deltaY }),
    }),
  egoLiteSnapshot: (botId: string) =>
    req<{ url: string; title: string; snapshot: string }>("/ego-lite/snapshot", {
      method: "POST",
      body: JSON.stringify({ botId }),
    }),

  // Marketplace & Plugins
  installTemplate: (templateId: string, companyId?: string) =>
    req<Bot>(`/marketplace/templates/${templateId}/install`, {
      method: "POST",
      body: JSON.stringify({ companyId }),
    }),
  togglePlugin: (id: string, body?: { installed?: boolean; enabled?: boolean; commandOrUrl?: string }) =>
    req<PluginItem>(`/plugins/${id}/toggle`, { method: "POST", body: JSON.stringify(body || {}) }),
  addCustomPlugin: (body: { name: string; category: string; description: string; transport: string; commandOrUrl: string }) =>
    req<PluginItem>("/plugins/custom", { method: "POST", body: JSON.stringify(body) }),

  // Vault
  upsertVault: (body: { id?: string; service: string; label: string; username: string; secret?: string; sessionStatus?: string; allowedBotIds?: string[] }) =>
    req<VaultEntry>("/vault", { method: "POST", body: JSON.stringify(body) }),
  deleteVault: (id: string) => req<{ ok: boolean }>(`/vault/${id}`, { method: "DELETE" }),

  // Meetings & Browser Listening & Voice Calls
  createMeeting: (body: { title: string; platform: string; meetingUrl?: string; joinViaBrowser?: boolean; botIds: string[] }) =>
    req<MeetingSession & { joinError?: string }>("/meetings", { method: "POST", body: JSON.stringify(body) }),
  joinMeetingBrowser: (id: string, url?: string) =>
    req<{ meeting: MeetingSession; frame: { url: string; title: string; imageDataUrl: string } }>(
      `/meetings/${id}/join-browser`,
      { method: "POST", body: JSON.stringify({ url }) }
    ),
  getMeetingBrowserFrame: (id: string) =>
    req<{ url: string; title: string; imageDataUrl: string }>(`/meetings/${id}/browser-frame`),
  toggleMeetingListen: (id: string, enabled?: boolean) =>
    req<MeetingSession>(`/meetings/${id}/toggle-listen`, { method: "POST", body: JSON.stringify({ enabled }) }),
  addMeetingUtterance: (id: string, body: { speaker?: string; text: string; askBots?: boolean }) =>
    req<MeetingSession>(`/meetings/${id}/utterance`, { method: "POST", body: JSON.stringify(body) }),
  endMeeting: (id: string) => req<MeetingSession>(`/meetings/${id}/end`, { method: "POST" }),

  startVoiceCall: (botId: string, body?: { reason?: string; initiatedBy?: "bot" | "user" }) =>
    req<VoiceCallSession>(`/bots/${botId}/call`, { method: "POST", body: JSON.stringify(body || {}) }),
  acceptVoiceCall: (callId: string) => req<VoiceCallSession>(`/calls/${callId}/accept`, { method: "POST" }),
  sendVoiceCallMessage: (callId: string, text: string) =>
    req<{ call: VoiceCallSession; botReply: string }>(`/calls/${callId}/message`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  endVoiceCall: (callId: string) => req<VoiceCallSession>(`/calls/${callId}/end`, { method: "POST" }),

  // Providers, Live Model Sync, User CLIs & ASP Protocol
  upsertProvider: (body: Partial<ProviderConfig> & { apiKey?: string }) =>
    req<ProviderConfig[]>("/providers", { method: "POST", body: JSON.stringify(body) }),
  testProvider: (id: string) =>
    req<{ ok: boolean; message: string; discoveredModels?: string[] }>(`/providers/${id}/test`, { method: "POST" }),
  syncProviderModels: (id: string) =>
    req<{ ok: boolean; message: string; discoveredModels?: string[]; providers: ProviderConfig[] }>(
      `/providers/${id}/sync-models`,
      { method: "POST" }
    ),

  // Composio Hub
  getComposioStatus: () =>
    req<{
      configured: boolean;
      apiKeyMasked: string;
      userIdPrefix: string;
      endpoint: string;
      docs: Record<string, { title: string; steps: string[]; endpoints: string[] }>;
      ceoToolkits: CeoToolkitItem[];
    }>("/composio/status"),
  saveComposioConfig: (body: { apiKey?: string; userIdPrefix?: string }) =>
    req<{ configured: boolean; apiKeyMasked: string; userIdPrefix: string }>("/composio/config", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getComposioToolkits: (search = "", category = "") =>
    req<{ source: string; items: Array<Record<string, unknown>>; ceoToolkits?: CeoToolkitItem[]; error?: string }>(
      `/composio/toolkits?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}`
    ),
  getComposioConnections: () => req<{ items: Array<Record<string, unknown>> }>("/composio/connections"),
  createComposioConnectLink: (toolkitSlug: string, authConfigId?: string) =>
    req<{ redirect_url?: string; link_token?: string; connected_account_id?: string }>("/composio/connect-link", {
      method: "POST",
      body: JSON.stringify({ toolkitSlug, authConfigId }),
    }),
  executeComposioTool: (toolSlug: string, args: Record<string, unknown>) =>
    req<unknown>("/composio/execute", { method: "POST", body: JSON.stringify({ toolSlug, arguments: args }) }),
  discoverClis: () => req<DiscoveredCli[]>("/asp/clis"),
  addCustomCli: (body: { name: string; command: string; kind: string; aspMode: string; defaultArgs: string[]; modelFlag?: string; effortFlag?: string; supportedModels?: string[]; description: string }) =>
    req<DiscoveredCli[]>("/asp/clis/custom", { method: "POST", body: JSON.stringify(body) }),
  deleteCustomCli: (id: string) => req<DiscoveredCli[]>(`/asp/clis/custom/${id}`, { method: "DELETE" }),
  execCli: (
    cliId: string,
    input: string,
    opts?: { cwd?: string; model?: string; reasoningEffort?: ReasoningEffort; timeoutSeconds?: number }
  ) =>
    req<{ exitCode: number; stdout: string; stderr: string; durationMs: number; commandLine: string }>(
      "/asp/clis/exec",
      { method: "POST", body: JSON.stringify({ cliId, input, ...opts }) }
    ),

  // Proactive Bots
  triggerProactive: (botId: string, reason?: string) =>
    req<{ message: Message }>(`/bots/${botId}/proactive`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  markBotRead: (botId: string) => req<unknown>(`/bots/${botId}/mark-read`, { method: "POST" }),

  // Automations
  createAutomation: (body: Partial<AutomationRule>) =>
    req<AutomationRule>("/automations", { method: "POST", body: JSON.stringify(body) }),
  updateAutomation: (id: string, patch: Partial<AutomationRule>) =>
    req<AutomationRule>(`/automations/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  runAutomation: (id: string) => req<AutomationRule>(`/automations/${id}/run`, { method: "POST" }),
  deleteAutomation: (id: string) => req<{ ok: boolean }>(`/automations/${id}`, { method: "DELETE" }),
  upsertAspEndpoint: (body: Partial<AspEndpoint> & { authToken?: string }) =>
    req<AspEndpoint[]>("/asp/endpoints", { method: "POST", body: JSON.stringify(body) }),
  deleteAspEndpoint: (id: string) => req<{ ok: boolean }>(`/asp/endpoints/${id}`, { method: "DELETE" }),

  // Brain, Documents, voices, standup
  getBrain: (q = "", kind = "") =>
    req<{ entries: BrainEntry[]; stats: { total: number; byKind: Record<string, number> } }>(
      `/brain?q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ""}`
    ),
  addBrain: (body: { content: string; kind?: "fact" | "note" | "decision"; title?: string }) =>
    req<BrainEntry>("/brain", { method: "POST", body: JSON.stringify(body) }),
  deleteBrain: (id: string) => req<{ ok: boolean }>(`/brain/${id}`, { method: "DELETE" }),
  listDocuments: () => req<DocumentItem[]>("/documents"),
  uploadDocument: (body: { name: string; mime: string; dataBase64: string }) =>
    req<DocumentItem>("/documents", { method: "POST", body: JSON.stringify(body) }),
  getDocumentText: (id: string) => req<{ text: string }>(`/documents/${id}/text`),
  deleteDocument: (id: string) => req<{ ok: boolean }>(`/documents/${id}`, { method: "DELETE" }),
  ttsStatus: () => req<TtsStatus>("/tts/status"),
  ttsStart: () => req<TtsStatus>("/tts/start", { method: "POST" }),
  getVoices: () => req<VoicesPayload>("/voices"),
  saveVoice: (botId: string, patch: Partial<VoiceProfile>) =>
    req<VoiceProfile>(`/voices/${botId}`, { method: "PUT", body: JSON.stringify(patch) }),
  previewVoice: (botId: string, lang: "en" | "ar") =>
    req<{ audioUrl: string; durationMs: number }>(`/voices/${botId}/preview`, { method: "POST", body: JSON.stringify({ lang }) }),
  speakAsBot: (botId: string, text: string) =>
    req<{ audioUrl: string; durationMs: number; lang: "en" | "ar" }>(`/bots/${botId}/speak`, { method: "POST", body: JSON.stringify({ text }) }),
  getStandupConfig: () => req<StandupConfig>("/standup/config"),
  saveStandupConfig: (patch: Partial<StandupConfig>) =>
    req<StandupConfig>("/standup/config", { method: "PUT", body: JSON.stringify(patch) }),
  startStandup: (body: { lang: "en" | "ar"; userJoined: boolean; botIds?: string[] }) =>
    req<MeetingSession>("/standup/start", { method: "POST", body: JSON.stringify(body) }),
  stopStandup: (id: string) => req<{ ok: boolean }>(`/standup/${id}/stop`, { method: "POST" }),

  // Settings & ACP+ASP IDE Bridge
  updateSettings: (patch: Partial<AppSettings>) =>
    req<AppSettings>("/settings", { method: "PATCH", body: JSON.stringify(patch) }),
  syncIdeConfig: (ideId: string) =>
    req<{ ok: boolean; path: string; ide: string }>(`/ides/${ideId}/write-config`, { method: "POST" }),
};

type EventListener_ = (event: string, payload: unknown) => void;
const eventListeners = new Set<EventListener_>();
/** Lets any view listen to server events (the app keeps a single WebSocket). */
export function subscribeEvents(fn: EventListener_): () => void {
  eventListeners.add(fn);
  return () => eventListeners.delete(fn);
}

/** Server-relative URLs (like /api/audio/x.wav) need the backend origin when not served by Vite. */
export function resolveUrl(path: string): string {
  return /^https?:/.test(path) ? path : `${getBaseUrl()}${path}`;
}

export function connectWebSocket(onEvent: (event: string, payload: unknown) => void): WebSocket {
  const isDevVite = typeof window !== "undefined" && window.location.port === "5173";
  const wsUrl = isDevVite ? `ws://${window.location.host}/ws` : "ws://127.0.0.1:43110/ws";
  const ws = new WebSocket(wsUrl);
  ws.onmessage = (evt) => {
    try {
      const data = JSON.parse(evt.data);
      if (data?.event) {
        onEvent(data.event, data.payload);
        for (const fn of eventListeners) fn(data.event, data.payload);
      }
    } catch {
      // Ignore
    }
  };
  return ws;
}
