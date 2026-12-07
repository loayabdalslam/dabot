import { DabotDatabase } from "./database.js";
import type { BotShape } from "../types.js";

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
}

export const MARKETPLACE_TEMPLATES: BotTemplate[] = [
  {
    id: "tpl-chief-of-staff",
    name: "Chief of Staff",
    handle: "chief-of-staff",
    title: "Cross-workspace briefing & task coordinator",
    category: "Product",
    creator: "Dabot Blueprint",
    shape: "pill",
    color: "#111827",
    description:
      "Tracks company priorities, coordinates tasks across specialist bots, surfaces blockers, and follows up on open loops.",
    naturalRules: "Always ask for approval before sending external messages on behalf of the team.",
  },
  {
    id: "tpl-sales-outbound",
    name: "Sales Outbound",
    handle: "sales-outbound",
    title: "CRM pipeline researcher & outreach drafter",
    category: "Sales",
    creator: "Dabot Blueprint",
    shape: "circle",
    color: "#0F766E",
    description:
      "Researches CRM prospects and accounts, scores intent, drafts personalized email and LinkedIn outreach, and holds every send for your approval.",
    naturalRules: "Never send emails or messages automatically. Always create an approval request first.",
  },
  {
    id: "tpl-support-bot",
    name: "Support Bot",
    handle: "support-bot",
    title: "Support queue resolver & escalation learner",
    category: "Support",
    creator: "Dabot Blueprint",
    shape: "square",
    color: "#6366F1",
    description:
      "Monitors incoming support queues on its computer, prepares resolutions, and updates team memory from escalations.",
    naturalRules: "Ask before issuing refunds or changing account ownership.",
  },
  {
    id: "tpl-talent-scout",
    name: "Talent Scout",
    handle: "talent-scout",
    title: "Candidate sourcing & intro drafter",
    category: "Recruiting",
    creator: "Dabot Blueprint",
    shape: "cloud",
    color: "#8B5CF6",
    description:
      "Sources candidates matching open roles, avoids duplicates, drafts tailored intros, and schedules loops once approved.",
    naturalRules: "Always request approval before contacting candidates.",
  },
  {
    id: "tpl-paid-media",
    name: "Paid Media",
    handle: "paid-media",
    title: "Channel performance & budget optimizer",
    category: "Marketing",
    creator: "Dabot Blueprint",
    shape: "square",
    color: "#EC4899",
    description:
      "Audits live ad channel performance, recommends budget reallocations, and holds spend changes for human approval.",
    naturalRules: "Hold all bid and spend modifications behind a Spend approval card.",
  },
  {
    id: "tpl-expense-manager",
    name: "Expense Manager",
    handle: "expense-manager",
    title: "Receipt logger & weekly audit",
    category: "Finance & Ops",
    creator: "Dabot Blueprint",
    shape: "hex",
    color: "#EA580C",
    description:
      "Organizes receipts, categorizes expenses, prepares weekly summaries, and flags missing documentation.",
    naturalRules: "Ask before approving reimbursements or contacting external vendors.",
  },
  {
    id: "tpl-bug-repro",
    name: "Bug Reproduction",
    handle: "bug-repro",
    title: "Staging QA & repro pack builder",
    category: "Engineering",
    creator: "Dabot Blueprint",
    shape: "blob",
    color: "#2563EB",
    description:
      "Walks through reported user flows in its browser computer, captures screenshots and logs, and attaches repro steps to tasks.",
    naturalRules: "Only test against staging or local environments. Never mutate production.",
  },
  {
    id: "tpl-researchy",
    name: "Researchy",
    handle: "researchy",
    title: "Live web fact-check & synthesis desk",
    category: "Research",
    creator: "Dabot Blueprint",
    shape: "blob",
    color: "#F59E0B",
    description:
      "Runs multi-pass web research using the bot's browser, cross-checks claims with dated sources, and writes executive briefs.",
    naturalRules: "Always cite exact URLs and timestamps for factual claims.",
  },
];

export function seedDatabaseIfEmpty(db: DabotDatabase) {
  // Only ensure provider & plugin catalog definitions exist — ZERO dummy company/chat/CRM/task data.
  seedProviders(db);
  seedPlugins(db);
}

function seedProviders(db: DabotDatabase) {
  const existing = db.listProviders();
  const hasAny = existing.length > 0;

  const catalog: Array<{
    id: string;
    name: string;
    type: "local-demo" | "asp-cli" | "openai" | "anthropic" | "gemini" | "xai" | "deepseek" | "openrouter" | "groq" | "ollama" | "custom-openai";
    baseUrl: string;
    defaultModel: string;
    models: string[];
    isDefault: boolean;
  }> = [
    {
      id: "local-demo",
      name: "Dabot Built-in Engine",
      type: "local-demo",
      baseUrl: "",
      defaultModel: "dabot-auto",
      models: ["dabot-auto", "dabot-fast", "dabot-reasoning"],
      isDefault: true,
    },
    {
      id: "asp-cli",
      name: "ASP User CLI Bridge",
      type: "asp-cli",
      baseUrl: "",
      defaultModel: "auto-cli",
      models: ["auto-cli", "claude", "codex", "gemini", "opencode", "ollama", "aider"],
      isDefault: false,
    },
    {
      id: "openai",
      name: "OpenAI",
      type: "openai",
      baseUrl: "https://api.openai.com/v1",
      defaultModel: "gpt-6.2-sol",
      models: [
        "gpt-6.2-sol",
        "gpt-6.2-astra",
        "gpt-6.1-sol",
        "gpt-6-sol",
        "gpt-6-astra",
        "gpt-6-luna",
        "gpt-5.6-sol",
        "gpt-5.6-luna",
        "gpt-5.6-terra",
        "gpt-5.5-pro",
        "gpt-5.5",
        "gpt-5.4-pro",
        "gpt-5.4",
        "gpt-5.4-mini",
        "gpt-5.4-nano",
        "gpt-5.3-codex",
        "gpt-5.2-codex",
        "gpt-5.2",
        "gpt-5.1",
        "gpt-5",
        "o3-pro",
        "o3",
        "o4-mini",
        "gpt-4.1",
        "gpt-4o",
        "gpt-4o-mini",
      ],
      isDefault: false,
    },
    {
      id: "anthropic",
      name: "Anthropic Claude",
      type: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      defaultModel: "claude-sonnet-5-5",
      models: [
        "claude-opus-5-5",
        "claude-sonnet-5-5",
        "claude-haiku-5-5",
        "claude-fable-5-2",
        "claude-fable-5-1",
        "claude-opus-5",
        "claude-sonnet-5",
        "claude-opus-4-8",
        "claude-opus-4-7",
        "claude-opus-4-6",
        "claude-sonnet-4-6",
        "claude-sonnet-4-5",
        "claude-opus-4-5",
        "claude-haiku-4-5",
        "claude-sonnet-4-20250514",
        "claude-opus-4-20250514",
      ],
      isDefault: false,
    },
    {
      id: "gemini",
      name: "Google Gemini",
      type: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      defaultModel: "gemini-4-carbon",
      models: [
        "gemini-4-hydrogen-medium",
        "gemini-4-hydrogen-high",
        "gemini-4-hydrogen-low",
        "gemini-4-carbon",
        "gemini-4-neon",
        "gemini-4-argon",
        "gemini-4-hydrogen",
        "gemini-3.8-flash",
        "gemini-3.7-flash",
        "gemini-3.6-flash",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.1-pro-preview",
        "gemini-2.5-pro",
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
      ],
      isDefault: false,
    },
    {
      id: "xai",
      name: "xAI Grok",
      type: "xai",
      baseUrl: "https://api.x.ai/v1",
      defaultModel: "grok-4.7",
      models: [
        "grok-4.7",
        "grok-4.6",
        "grok-4.5",
        "grok-4-fast-reasoning",
        "grok-4-fast-non-reasoning",
        "grok-4",
        "grok-code-fast-1",
        "grok-4.3",
        "grok-4.20",
        "grok-3",
        "grok-3-mini",
      ],
      isDefault: false,
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      type: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      defaultModel: "deepseek-v4-pro",
      models: [
        "deepseek-v4-pro",
        "deepseek-v4.1-flash",
        "deepseek-reasoner",
        "deepseek-chat",
        "deepseek-r1",
      ],
      isDefault: false,
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      type: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      defaultModel: "anthropic/claude-sonnet-5-5",
      models: [
        "anthropic/claude-opus-5-5",
        "anthropic/claude-sonnet-5-5",
        "anthropic/claude-fable-5-2",
        "openai/gpt-6.2-sol",
        "openai/gpt-6.2-astra",
        "openai/gpt-5.5",
        "openai/gpt-5.4",
        "google/gemini-4-carbon",
        "google/gemini-4-neon",
        "google/gemini-3.8-flash",
        "x-ai/grok-4.7",
        "x-ai/grok-4.6",
        "deepseek/deepseek-v4-pro",
        "deepseek/deepseek-v4.1-flash",
        "deepseek/deepseek-v4.1-flash:free",
        "qwen/qwen3.8-max",
        "moonshotai/kimi-k3.1-pro",
        "mistralai/mistral-large-4",
        "minimax/minimax-m3",
        "z-ai/glm-5.3",
      ],
      isDefault: false,
    },
    {
      id: "groq",
      name: "Groq",
      type: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      defaultModel: "llama-3.3-70b-versatile",
      models: [
        "meta-llama/llama-4-maverick-17b-128e-instruct",
        "meta-llama/llama-4-scout-17b-16e-instruct",
        "llama-3.3-70b-versatile",
        "deepseek-r1-distill-llama-70b",
        "qwen-qwq-32b",
        "openai/gpt-oss-120b",
        "moonshotai/kimi-k2-instruct",
        "llama-3.1-8b-instant",
      ],
      isDefault: false,
    },
    {
      id: "ollama",
      name: "Ollama (Local)",
      type: "ollama",
      baseUrl: "http://127.0.0.1:11434",
      defaultModel: "gemma4:e4b",
      models: [
        "gemma4:e4b",
        "qwen3.5:8b",
        "qwen3-coder:30b",
        "deepseek-r1:8b",
        "gemma3:4b",
        "llama3.3",
        "phi4-mini",
        "mistral",
      ],
      isDefault: false,
    },
    {
      id: "custom-openai",
      name: "Custom OpenAI-Compatible",
      type: "custom-openai",
      baseUrl: "http://127.0.0.1:8000/v1",
      defaultModel: "custom-model",
      models: ["custom-model"],
      isDefault: false,
    },
  ];

  for (const item of catalog) {
    const cur = existing.find((e) => e.id === item.id);
    if (!cur) {
      db.upsertProvider({
        id: item.id,
        name: item.name,
        type: item.type,
        baseUrl: item.baseUrl,
        defaultModel: item.defaultModel,
        models: item.models,
        enabled: true,
        isDefault: !hasAny && item.isDefault,
      });
    } else {
      const mergedModels = Array.from(new Set([...item.models, ...cur.models]));
      if (mergedModels.length !== cur.models.length || item.models.some((m, idx) => cur.models[idx] !== m)) {
        db.upsertProvider({
          id: cur.id,
          name: cur.name,
          type: cur.type,
          baseUrl: cur.baseUrl || item.baseUrl,
          defaultModel: cur.defaultModel || item.defaultModel,
          models: mergedModels,
          enabled: cur.enabled,
          isDefault: cur.isDefault,
        });
      }
    }
  }
}

function seedPlugins(db: DabotDatabase) {
  const existing = db.listPlugins();

  const catalog = [
    { id: "plg-composio", name: "Composio Executive Hub", category: "Automation & AI", description: "Connect 250+ authenticated SaaS apps via Composio v3.1 API for CEO & team workflows.", iconText: "CP", iconColor: "#111827", transport: "builtin" },
    { id: "plg-gmail", name: "Gmail", category: "Inbox & Collaboration", description: "Search, read, triage executive inbox, draft and send approved emails.", iconText: "GM", iconColor: "#EA4335", transport: "builtin" },
    { id: "plg-outlook", name: "Microsoft Outlook", category: "Inbox & Collaboration", description: "Enterprise inbox, executive calendar holds, and automated reply drafts.", iconText: "OL", iconColor: "#0078D4", transport: "builtin" },
    { id: "plg-gcal", name: "Google Calendar", category: "Scheduling", description: "Manage CEO calendar, schedule board meetings, find mutual slots.", iconText: "GC", iconColor: "#4285F4", transport: "builtin" },
    { id: "plg-calendly", name: "Calendly", category: "Scheduling", description: "Sync booking links, inspect upcoming VIP calls, and reschedule invites.", iconText: "CL", iconColor: "#006BFF", transport: "builtin" },
    { id: "plg-zoom", name: "Zoom Meetings", category: "Meetings & Voice", description: "Join Zoom rooms via Bot browser, create links, listen live & extract action items.", iconText: "ZM", iconColor: "#2D8CFF", transport: "builtin" },
    { id: "plg-gmeet", name: "Google Meet", category: "Meetings & Voice", description: "Join Google Meet links on Bot Computer, transcribe speech & post summaries.", iconText: "MT", iconColor: "#00897B", transport: "builtin" },
    { id: "plg-slack", name: "Slack", category: "Inbox & Collaboration", description: "Read executive channels, send team standups & announcements via Slack.", iconText: "SL", iconColor: "#611F69", transport: "builtin" },
    { id: "plg-teams", name: "Microsoft Teams", category: "Inbox & Collaboration", description: "Monitor Teams channels, post updates & join scheduled org calls.", iconText: "TM", iconColor: "#6264A7", transport: "builtin" },
    { id: "plg-notion", name: "Notion", category: "Documents & Files", description: "Search company wiki, update OKR databases, create board memos.", iconText: "NO", iconColor: "#111827", transport: "builtin" },
    { id: "plg-gdrive", name: "Google Drive & Docs", category: "Documents & Files", description: "Read pitch decks, contracts, reports, and organize shared folders.", iconText: "GD", iconColor: "#0F9D58", transport: "builtin" },
    { id: "plg-gsheets", name: "Google Sheets", category: "Documents & Files", description: "Pull KPIs, financial models, burn-rate trackers & update pipeline tables.", iconText: "GS", iconColor: "#0F9D58", transport: "builtin" },
    { id: "plg-airtable", name: "Airtable", category: "Documents & Files", description: "Query ops bases, hiring trackers, and product launch roadmaps.", iconText: "AT", iconColor: "#FCB400", transport: "builtin" },
    { id: "plg-hubspot", name: "HubSpot CRM", category: "Sales", description: "Track deals, log CEO touchpoints, enrich leads & forecast quarterly ARR.", iconText: "HS", iconColor: "#FF7A59", transport: "builtin" },
    { id: "plg-salesforce", name: "Salesforce CRM", category: "Sales", description: "Enrich enterprise accounts, pull renewal dates, and update deal stages.", iconText: "SF", iconColor: "#00A1E0", transport: "builtin" },
    { id: "plg-linkedin", name: "LinkedIn", category: "Sales", description: "Executive social presence, prospect research, investor & candidate outreach.", iconText: "LI", iconColor: "#0A66C2", transport: "builtin" },
    { id: "plg-stripe", name: "Stripe Billing", category: "Finance & Legal", description: "Inspect MRR, invoices, failed charges, payouts, and refunds.", iconText: "ST", iconColor: "#635BFF", transport: "builtin" },
    { id: "plg-quickbooks", name: "QuickBooks & Xero", category: "Finance & Legal", description: "P&L snapshots, cash runway monitoring, vendor bills & approvals.", iconText: "QB", iconColor: "#2CA01C", transport: "builtin" },
    { id: "plg-docusign", name: "DocuSign", category: "Finance & Legal", description: "Check pending contract signatures, NDA status & send reminders.", iconText: "DS", iconColor: "#4C00FF", transport: "builtin" },
    { id: "plg-linear", name: "Linear", category: "Productivity", description: "Track sprint velocity, escalated bugs, and engineering roadmaps.", iconText: "LN", iconColor: "#5E6AD2", transport: "builtin" },
    { id: "plg-jira", name: "Jira & Confluence", category: "Productivity", description: "Audit release blockers, sprint burn-down, and product specs.", iconText: "JR", iconColor: "#0052CC", transport: "builtin" },
    { id: "plg-asana", name: "Asana & ClickUp", category: "Productivity", description: "Cross-department initiatives, executive OKRs, and deadline follow-ups.", iconText: "AS", iconColor: "#F06A6A", transport: "builtin" },
    { id: "plg-github", name: "GitHub (gh CLI)", category: "Engineering", description: "Watch PRs, deployment status, release notes & issues via local gh CLI.", iconText: "GH", iconColor: "#24292F", transport: "cli-bridge" },
    { id: "plg-figma", name: "Figma", category: "Design", description: "Inspect product mockups, review design handoffs, and export assets.", iconText: "FG", iconColor: "#F24E1E", transport: "builtin" },
    { id: "plg-zendesk", name: "Zendesk & Intercom", category: "Customer Support", description: "Monitor VIP escalations, churn risks, and CSAT trends.", iconText: "ZD", iconColor: "#03363D", transport: "builtin" },
    { id: "plg-posthog", name: "PostHog & Mixpanel", category: "Analytics", description: "Daily active users, funnel conversion, retention & feature telemetry.", iconText: "PH", iconColor: "#F54E00", transport: "builtin" },
    { id: "plg-granola", name: "Granola Meeting Notes", category: "Meetings & Voice", description: "Capture meeting transcripts, decisions, and action items automatically.", iconText: "GR", iconColor: "#16A34A", transport: "builtin" },
  ] as const;

  for (const item of catalog) {
    if (!existing.some((e) => e.id === item.id)) {
      db.upsertPlugin({
        id: item.id,
        name: item.name,
        category: item.category,
        description: item.description,
        iconText: item.iconText,
        iconColor: item.iconColor,
        transport: item.transport,
        commandOrUrl: "",
        installed: false,
        enabled: false,
        config: {},
      });
    }
  }
}
