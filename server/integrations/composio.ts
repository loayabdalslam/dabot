export interface CeoToolkitCatalogItem {
  slug: string;
  name: string;
  category: string;
  description: string;
  iconText: string;
  iconColor: string;
  sampleActions: string[];
  ceoUseCases: string[];
}

export const COMPOSIO_BASE_URL = "https://backend.composio.dev/api/v3.1";

export const CEO_DAILY_TOOLKITS: CeoToolkitCatalogItem[] = [
  {
    slug: "gmail",
    name: "Gmail",
    category: "Email & Executive Comms",
    description: "Read VIP threads, draft investor updates, label urgent mail & send approved replies.",
    iconText: "GM",
    iconColor: "#EA4335",
    sampleActions: ["GMAIL_FETCH_EMAILS", "GMAIL_CREATE_EMAIL_DRAFT", "GMAIL_SEND_EMAIL"],
    ceoUseCases: ["Morning inbox triage brief", "Draft replies to board & customers", "Extract commitments to Tasks"],
  },
  {
    slug: "outlook",
    name: "Microsoft Outlook",
    category: "Email & Executive Comms",
    description: "Enterprise mail search, calendar conflict checks & leadership follow-up drafts.",
    iconText: "OL",
    iconColor: "#0078D4",
    sampleActions: ["OUTLOOK_LIST_MESSAGES", "OUTLOOK_CREATE_DRAFT", "OUTLOOK_CREATE_EVENT"],
    ceoUseCases: ["Enterprise mail summary", "Schedule exec reviews"],
  },
  {
    slug: "googlecalendar",
    name: "Google Calendar",
    category: "Calendar & Scheduling",
    description: "Check today's meetings, book board slots, move 1:1s & prep pre-call briefs.",
    iconText: "GC",
    iconColor: "#4285F4",
    sampleActions: ["GOOGLECALENDAR_FIND_EVENT", "GOOGLECALENDAR_CREATE_EVENT", "GOOGLECALENDAR_FREE_BUSY_QUERY"],
    ceoUseCases: ["Daily CEO agenda brief", "Auto-prep dossier before each call", "Reschedule conflicting slots"],
  },
  {
    slug: "calendly",
    name: "Calendly",
    category: "Calendar & Scheduling",
    description: "Inspect scheduled founder/sales calls and pull invitee context into CRM.",
    iconText: "CL",
    iconColor: "#006BFF",
    sampleActions: ["CALENDLY_LIST_EVENTS", "CALENDLY_GET_EVENT_INVITEES"],
    ceoUseCases: ["Enrich upcoming demo attendees", "Track VIP call cancellations"],
  },
  {
    slug: "slack",
    name: "Slack",
    category: "Team Messaging & Ops",
    description: "Summarize #executive & #incidents channels, run standups & ping team owners.",
    iconText: "SL",
    iconColor: "#611F69",
    sampleActions: ["SLACK_LIST_CHANNELS", "SLACK_FETCH_CONVERSATION_HISTORY", "SLACK_SEND_MESSAGE"],
    ceoUseCases: ["End-of-day company pulse across channels", "Escalate blockers to department leads"],
  },
  {
    slug: "microsoft_teams",
    name: "Microsoft Teams",
    category: "Team Messaging & Ops",
    description: "Post leadership digests, read channel threads & coordinate cross-functional teams.",
    iconText: "TM",
    iconColor: "#6264A7",
    sampleActions: ["MICROSOFT_TEAMS_LIST_CHATS", "MICROSOFT_TEAMS_SEND_MESSAGE"],
    ceoUseCases: ["Cross-team status updates", "Monitor customer support escalations"],
  },
  {
    slug: "zoom",
    name: "Zoom",
    category: "Meetings & Voice",
    description: "Create instant meeting rooms, fetch recordings/transcripts & inspect registrants.",
    iconText: "ZM",
    iconColor: "#2D8CFF",
    sampleActions: ["ZOOM_CREATE_A_MEETING", "ZOOM_LIST_MEETINGS", "ZOOM_GET_MEETING_RECORDINGS"],
    ceoUseCases: ["Spin up instant investor/team calls", "Turn Zoom recordings into tasks & CRM notes"],
  },
  {
    slug: "notion",
    name: "Notion",
    category: "Docs, OKRs & Knowledge",
    description: "Read/update CEO OKRs, board decks, strategy wikis, and meeting action databases.",
    iconText: "NO",
    iconColor: "#111827",
    sampleActions: ["NOTION_SEARCH_NOTION_PAGE", "NOTION_CREATE_NOTION_PAGE", "NOTION_QUERY_DATABASE"],
    ceoUseCases: ["Weekly OKR scorecard update", "Publish executive memos from chat"],
  },
  {
    slug: "googledrive",
    name: "Google Drive",
    category: "Docs, OKRs & Knowledge",
    description: "Find pitch decks, contracts, investor updates & organize company folders.",
    iconText: "GD",
    iconColor: "#0F9D58",
    sampleActions: ["GOOGLEDRIVE_FIND_FILE", "GOOGLEDRIVE_GET_FILE_METADATA"],
    ceoUseCases: ["Locate latest financial model", "Audit shared investor data room"],
  },
  {
    slug: "googlesheets",
    name: "Google Sheets",
    category: "Docs, OKRs & Knowledge",
    description: "Read financial forecasts, KPI dashboards & append revenue or hiring rows.",
    iconText: "GS",
    iconColor: "#0F9D58",
    sampleActions: ["GOOGLESHEETS_BATCH_GET", "GOOGLESHEETS_BATCH_UPDATE"],
    ceoUseCases: ["Weekly burn & MRR summary", "Sync CRM won deals to revenue sheet"],
  },
  {
    slug: "googledocs",
    name: "Google Docs",
    category: "Docs, OKRs & Knowledge",
    description: "Draft board reports, PRDs, and partnership proposals directly in Drive.",
    iconText: "DO",
    iconColor: "#2563EB",
    sampleActions: ["GOOGLEDOCS_CREATE_DOCUMENT", "GOOGLEDOCS_GET_DOCUMENT_BY_ID"],
    ceoUseCases: ["Generate quarterly board memo", "Review contract redlines"],
  },
  {
    slug: "airtable",
    name: "Airtable",
    category: "Docs, OKRs & Knowledge",
    description: "Query ops trackers, content calendars, vendor lists & recruiting pipelines.",
    iconText: "AT",
    iconColor: "#FCB400",
    sampleActions: ["AIRTABLE_LIST_RECORDS", "AIRTABLE_CREATE_RECORD"],
    ceoUseCases: ["Audit hiring pipeline bottlenecks", "Track marketing campaign launches"],
  },
  {
    slug: "hubspot",
    name: "HubSpot",
    category: "CRM & Revenue",
    description: "Sync contacts, log CEO call notes, audit stalled deals & forecast Q4 revenue.",
    iconText: "HS",
    iconColor: "#FF7A59",
    sampleActions: ["HUBSPOT_GET_DEALS", "HUBSPOT_CREATE_CONTACT", "HUBSPOT_UPDATE_DEAL"],
    ceoUseCases: ["Surface top 10 closing deals this month", "Auto-log meeting summaries to CRM"],
  },
  {
    slug: "salesforce",
    name: "Salesforce",
    category: "CRM & Revenue",
    description: "Enterprise account intelligence, renewal tracking, and pipeline inspection.",
    iconText: "SF",
    iconColor: "#00A1E0",
    sampleActions: ["SALESFORCE_QUERY", "SALESFORCE_CREATE_OPPORTUNITY", "SALESFORCE_UPDATE_ACCOUNT"],
    ceoUseCases: ["Executive renewal risk alert", "Inspect enterprise deal velocity"],
  },
  {
    slug: "pipedrive",
    name: "Pipedrive",
    category: "CRM & Revenue",
    description: "Manage outbound pipelines, deal stages, and rep follow-up accountability.",
    iconText: "PD",
    iconColor: "#15803D",
    sampleActions: ["PIPEDRIVE_GET_DEALS", "PIPEDRIVE_ADD_A_DEAL"],
    ceoUseCases: ["Pipeline coverage review", "Follow up on stale proposals"],
  },
  {
    slug: "apollo",
    name: "Apollo.io",
    category: "CRM & Revenue",
    description: "Enrich decision-makers, companies & verify executive outbound contact data.",
    iconText: "AP",
    iconColor: "#EAB308",
    sampleActions: ["APOLLO_PEOPLE_SEARCH", "APOLLO_ORGANIZATION_ENRICHMENT"],
    ceoUseCases: ["Research prospect CEOs before calls", "Build targeted enterprise lead lists"],
  },
  {
    slug: "linkedin",
    name: "LinkedIn",
    category: "CRM & Revenue",
    description: "Publish founder thought-leadership posts & research candidates/partners.",
    iconText: "LI",
    iconColor: "#0A66C2",
    sampleActions: ["LINKEDIN_CREATE_POST", "LINKEDIN_GET_PROFILE"],
    ceoUseCases: ["Draft weekly founder posts (with approval)", "Research key hires"],
  },
  {
    slug: "stripe",
    name: "Stripe",
    category: "Finance & Legal",
    description: "Track MRR, recent charges, failed subscriptions, payouts & invoice status.",
    iconText: "ST",
    iconColor: "#635BFF",
    sampleActions: ["STRIPE_LIST_INVOICES", "STRIPE_LIST_CHARGES", "STRIPE_GET_BALANCE"],
    ceoUseCases: ["Daily cash & revenue pulse", "Flag churned or past-due VIP customers"],
  },
  {
    slug: "quickbooks",
    name: "QuickBooks",
    category: "Finance & Legal",
    description: "Audit P&L reports, unpaid vendor bills, cash flow & monthly close status.",
    iconText: "QB",
    iconColor: "#2CA01C",
    sampleActions: ["QUICKBOOKS_QUERY_INVOICES", "QUICKBOOKS_READ_PROFIT_AND_LOSS"],
    ceoUseCases: ["Monthly P&L executive summary", "Review overdue invoices"],
  },
  {
    slug: "docusign",
    name: "DocuSign",
    category: "Finance & Legal",
    description: "Check which NDAs, MSAs, or offer letters are awaiting signature.",
    iconText: "DS",
    iconColor: "#4C00FF",
    sampleActions: ["DOCUSIGN_LIST_ENVELOPES", "DOCUSIGN_SEND_ENVELOPE"],
    ceoUseCases: ["Follow up on unsigned customer contracts", "Track offer letter acceptances"],
  },
  {
    slug: "linear",
    name: "Linear",
    category: "Product & Engineering",
    description: "Monitor sprint velocity, P0 bugs, customer-requested features & cycle health.",
    iconText: "LN",
    iconColor: "#5E6AD2",
    sampleActions: ["LINEAR_LIST_ISSUES", "LINEAR_CREATE_LINEAR_ISSUE"],
    ceoUseCases: ["Weekly product shipment brief", "Assign urgent bug escalations"],
  },
  {
    slug: "jira",
    name: "Jira",
    category: "Product & Engineering",
    description: "Audit release blockers, cross-team sprint status & QA sign-offs.",
    iconText: "JR",
    iconColor: "#0052CC",
    sampleActions: ["JIRA_SEARCH_ISSUES", "JIRA_CREATE_ISSUE"],
    ceoUseCases: ["Executive launch readiness check", "Track enterprise bug SLAs"],
  },
  {
    slug: "asana",
    name: "Asana",
    category: "Product & Engineering",
    description: "Follow company-wide initiatives, GTM launches & executive project milestones.",
    iconText: "AS",
    iconColor: "#F06A6A",
    sampleActions: ["ASANA_GET_TASKS_FROM_A_PROJECT", "ASANA_CREATE_A_TASK"],
    ceoUseCases: ["Cross-department launch tracking", "Check overdue executive goals"],
  },
  {
    slug: "github",
    name: "GitHub",
    category: "Product & Engineering",
    description: "Inspect merged PRs, release velocity, open security alerts & CI status.",
    iconText: "GH",
    iconColor: "#24292F",
    sampleActions: ["GITHUB_LIST_PULL_REQUESTS", "GITHUB_LIST_REPOSITORY_ISSUES"],
    ceoUseCases: ["Engineering changelog digest", "Review major architectural PRs"],
  },
  {
    slug: "figma",
    name: "Figma",
    category: "Product & Engineering",
    description: "Review latest design specs, comments & brand assets.",
    iconText: "FG",
    iconColor: "#F24E1E",
    sampleActions: ["FIGMA_GET_FILE", "FIGMA_GET_COMMENTS"],
    ceoUseCases: ["Respond to product design reviews", "Audit UI updates before launch"],
  },
  {
    slug: "zendesk",
    name: "Zendesk",
    category: "Support & Analytics",
    description: "Track VIP ticket SLA, urgent customer complaints & support backlog trends.",
    iconText: "ZD",
    iconColor: "#03363D",
    sampleActions: ["ZENDESK_SEARCH_ZENDESK_TICKETS", "ZENDESK_CREATE_ZENDESK_TICKET"],
    ceoUseCases: ["Alert CEO on VIP account escalation", "Weekly support theme analysis"],
  },
  {
    slug: "intercom",
    name: "Intercom",
    category: "Support & Analytics",
    description: "Monitor live onboarding conversations & high-value trial questions.",
    iconText: "IC",
    iconColor: "#1F8DED",
    sampleActions: ["INTERCOM_LIST_CONVERSATIONS", "INTERCOM_SEARCH_CONTACTS"],
    ceoUseCases: ["Spot friction in customer onboarding", "Follow up with VIP signups"],
  },
  {
    slug: "posthog",
    name: "PostHog",
    category: "Support & Analytics",
    description: "Query product analytics, DAU/WAU funnels & feature flag rollouts.",
    iconText: "PH",
    iconColor: "#F54E00",
    sampleActions: ["POSTHOG_RETRIEVE_INSIGHTS", "POSTHOG_LIST_FEATURE_FLAGS"],
    ceoUseCases: ["Morning product growth snapshot", "Track feature adoption after launch"],
  },
  {
    slug: "dropbox",
    name: "Dropbox",
    category: "Docs, OKRs & Knowledge",
    description: "Search shared executive folders, media kits, and legal archives.",
    iconText: "DB",
    iconColor: "#0061FF",
    sampleActions: ["DROPBOX_LIST_FOLDER", "DROPBOX_SEARCH_FILES"],
    ceoUseCases: ["Find board & legal documents", "Organize investor materials"],
  },
  {
    slug: "trello",
    name: "Trello / ClickUp",
    category: "Product & Engineering",
    description: "Sync kanban cards, ops checklists, and department sprints.",
    iconText: "TR",
    iconColor: "#0079BF",
    sampleActions: ["TRELLO_GET_BOARD_CARDS", "TRELLO_CREATE_CARD"],
    ceoUseCases: ["Track marketing & ops boards", "Convert meeting items to cards"],
  },
];

export const COMPOSIO_SETUP_DOCS = {
  en: {
    title: "How Composio Works Inside Dabot (v3.1 REST API)",
    steps: [
      "1. Get a Composio Project API Key from app.composio.dev (Settings -> API Keys).",
      "2. Paste your key below (encrypted at rest in Dabot's AES-256-GCM Vault) and set a Company/CEO User ID prefix.",
      "3. Click 'Connect' on any CEO tool (Gmail, Google Calendar, Slack, Notion, HubSpot, Stripe, Linear, Zoom...). Dabot calls POST /api/v3.1/connected_accounts/link to generate an official OAuth Connect Link.",
      "4. Once authorized, your AI Agents automatically see connected toolkits and execute tools safely via POST /api/v3.1/tools/execute/{tool_slug} (or via [DABOT_ACTION: {\"action\":\"composio_execute\", ...}] and /composio commands).",
    ],
    endpoints: [
      "GET  https://backend.composio.dev/api/v3.1/toolkits",
      "GET  https://backend.composio.dev/api/v3.1/connected_accounts",
      "POST https://backend.composio.dev/api/v3.1/connected_accounts/link",
      "GET  https://backend.composio.dev/api/v3.1/tools",
      "POST https://backend.composio.dev/api/v3.1/tools/execute/{tool_slug}",
    ],
  },
  ar: {
    title: "طريقة تركيب وتشغيل Composio داخل نظام Dabot (API v3.1)",
    steps: [
      "١. احصل على مفتاح API الخاص بمشروعك من منصة app.composio.dev (قسم API Keys).",
      "٢. الصق المفتاح بالأسفل — يتم تشفيره محلياً داخل خزنة Dabot بتشفير AES-256-GCM ولا يخرج كنص مكشوف.",
      "٣. اضغط (Connect) بجانب أي أداة يومية (Gmail, Google Calendar, Slack, Notion, HubSpot, Stripe, Linear, Zoom...) ليقوم النظام بإنشاء رابط ربط آمن عبر POST /api/v3.1/connected_accounts/link.",
      "٤. بمجرد التفعيل، يتعرف كل الـ AI Agents تلقائياً على الأدوات المتصلة ويمكنهم تنفيذ المهام مباشرة أو عبر الأمر /composio مع الالتزام بقواعد الموافقة البشرية.",
    ],
    endpoints: [
      "GET  https://backend.composio.dev/api/v3.1/toolkits",
      "GET  https://backend.composio.dev/api/v3.1/connected_accounts",
      "POST https://backend.composio.dev/api/v3.1/connected_accounts/link",
      "GET  https://backend.composio.dev/api/v3.1/tools",
      "POST https://backend.composio.dev/api/v3.1/tools/execute/{tool_slug}",
    ],
  },
};

export async function composioFetch(
  apiKey: string,
  path: string,
  init: RequestInit = {}
): Promise<unknown> {
  if (!apiKey) {
    throw new Error("Composio API Key is not configured yet.");
  }
  const url = path.startsWith("http") ? path : `${COMPOSIO_BASE_URL}${path}`;
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(15_000),
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const errMsg =
      (parsed as { message?: string; error?: { message?: string } })?.message ||
      (parsed as { error?: { message?: string } })?.error?.message ||
      `Composio HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return parsed;
}

export async function listComposioToolkits(apiKey: string, search = "", category = "") {
  const qs = new URLSearchParams();
  if (search) qs.set("search", search);
  if (category) qs.set("category", category);
  qs.set("limit", "60");
  return (await composioFetch(apiKey, `/toolkits?${qs.toString()}`)) as {
    items?: Array<Record<string, unknown>>;
  };
}

export async function listComposioConnectedAccounts(apiKey: string, userId: string) {
  const qs = new URLSearchParams();
  if (userId) qs.set("user_ids", userId);
  return (await composioFetch(apiKey, `/connected_accounts?${qs.toString()}`)) as {
    items?: Array<Record<string, unknown>>;
  };
}

export async function listComposioTools(apiKey: string, toolkitSlug = "", search = "") {
  const qs = new URLSearchParams();
  if (toolkitSlug) qs.set("toolkit_slug", toolkitSlug);
  if (search) qs.set("search", search);
  qs.set("limit", "40");
  return (await composioFetch(apiKey, `/tools?${qs.toString()}`)) as {
    items?: Array<Record<string, unknown>>;
  };
}

export async function createComposioConnectLink(
  apiKey: string,
  params: { toolkitSlug: string; userId: string; authConfigId?: string; callbackUrl?: string }
) {
  let authConfigId = params.authConfigId;
  if (!authConfigId) {
    const cfgs = (await composioFetch(
      apiKey,
      `/auth_configs?toolkit_slug=${encodeURIComponent(params.toolkitSlug)}`
    )) as { items?: Array<{ id?: string }> };
    authConfigId = cfgs.items?.[0]?.id;
  }
  if (!authConfigId) {
    // Attempt creating managed auth config cleanly if none exists yet
    const created = (await composioFetch(apiKey, `/auth_configs`, {
      method: "POST",
      body: JSON.stringify({
        toolkit: { slug: params.toolkitSlug },
        auth_config: { type: "use_composio_managed_auth" },
      }),
    })) as { id?: string; auth_config?: { id?: string } };
    authConfigId = created.id || created.auth_config?.id;
  }
  if (!authConfigId) {
    throw new Error(`No auth_config found for toolkit "${params.toolkitSlug}". Create one in app.composio.dev or pass auth_config_id.`);
  }

  return (await composioFetch(apiKey, `/connected_accounts/link`, {
    method: "POST",
    body: JSON.stringify({
      auth_config_id: authConfigId,
      user_id: params.userId,
      ...(params.callbackUrl ? { callback_url: params.callbackUrl } : {}),
    }),
  })) as {
    link_token?: string;
    redirect_url?: string;
    connected_account_id?: string;
    expires_at?: string;
  };
}

export async function executeComposioTool(
  apiKey: string,
  params: {
    toolSlug: string;
    userId: string;
    connectedAccountId?: string;
    arguments?: Record<string, unknown>;
  }
) {
  return await composioFetch(apiKey, `/tools/execute/${encodeURIComponent(params.toolSlug)}`, {
    method: "POST",
    body: JSON.stringify({
      user_id: params.userId,
      ...(params.connectedAccountId ? { connected_account_id: params.connectedAccountId } : {}),
      arguments: params.arguments || {},
    }),
  });
}
