import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { v4 as uuid } from "uuid";
import { LocalVault } from "../engine/vault.js";
import type {
  AppSettings,
  ApprovalRequest,
  AspEndpoint,
  AutomationRule,
  Bot,
  Channel,
  Company,
  CrmActivity,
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
} from "../types.js";

export class DabotDatabase {
  public db: DatabaseSync;
  public vault: LocalVault;
  public dataDir: string;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(path.join(dataDir, "workspaces"), { recursive: true });
    this.vault = new LocalVault(dataDir);
    this.db = new DatabaseSync(path.join(dataDir, "dabot.db"));
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
  }

  private ensureColumn(table: string, column: string, definition: string) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        industry TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '#0A0A0A',
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bots (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        handle TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'General',
        shape TEXT NOT NULL DEFAULT 'circle',
        color TEXT NOT NULL DEFAULT '#48B5A3',
        pinned INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'idle',
        status_text TEXT NOT NULL DEFAULT '',
        provider_id TEXT NOT NULL DEFAULT 'local-demo',
        model TEXT NOT NULL DEFAULT 'dabot-auto',
        cli_id TEXT,
        asp_endpoint_id TEXT,
        natural_rules TEXT NOT NULL DEFAULT '',
        allow_list TEXT NOT NULL DEFAULT '[]',
        block_list TEXT NOT NULL DEFAULT '[]',
        workspace_dir TEXT NOT NULL,
        computer_control TEXT NOT NULL DEFAULT 'bot',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS channels (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        topic TEXT NOT NULL DEFAULT '',
        bot_ids TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        sender_type TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_color TEXT,
        sender_shape TEXT,
        content TEXT NOT NULL,
        card_type TEXT NOT NULL DEFAULT 'text',
        card_payload TEXT,
        mentions TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_messages_target ON messages(target_type, target_id, created_at);

      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        bot_id TEXT NOT NULL,
        bot_name TEXT NOT NULL,
        message_id TEXT,
        action_type TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        payload TEXT NOT NULL DEFAULT '{}',
        reviewer_note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        bot_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        content TEXT NOT NULL,
        proposed_rule TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS routines (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        bot_id TEXT NOT NULL,
        name TEXT NOT NULL,
        prompt TEXT NOT NULL,
        schedule_label TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL DEFAULT 60,
        trigger_type TEXT NOT NULL DEFAULT 'cron',
        event_source TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_at TEXT,
        next_run_at TEXT,
        last_result TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        bot_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        steps TEXT NOT NULL DEFAULT '[]',
        run_count INTEGER NOT NULL DEFAULT 0,
        last_run_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'todo',
        priority TEXT NOT NULL DEFAULT 'medium',
        assigned_bot_id TEXT,
        assigned_human TEXT NOT NULL DEFAULT '',
        deal_id TEXT,
        contact_id TEXT,
        due_date TEXT,
        last_bot_output TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_company ON tasks(company_id, status);

      CREATE TABLE IF NOT EXISTS crm_contacts (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT '',
        account_name TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'prospect',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_crm_contacts_company ON crm_contacts(company_id);

      CREATE TABLE IF NOT EXISTS crm_deals (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        title TEXT NOT NULL,
        account_name TEXT NOT NULL DEFAULT '',
        contact_id TEXT,
        value_usd REAL NOT NULL DEFAULT 0,
        stage TEXT NOT NULL DEFAULT 'lead',
        owner_bot_id TEXT,
        expected_close_date TEXT,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_crm_deals_company ON crm_deals(company_id, stage);

      CREATE TABLE IF NOT EXISTS crm_activities (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        actor TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS providers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        base_url TEXT NOT NULL DEFAULT '',
        api_key_enc TEXT NOT NULL DEFAULT '',
        default_model TEXT NOT NULL,
        models TEXT NOT NULL DEFAULT '[]',
        enabled INTEGER NOT NULL DEFAULT 1,
        is_default INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS custom_clis (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        command TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'custom',
        asp_mode TEXT NOT NULL DEFAULT 'stdio-prompt',
        default_args TEXT NOT NULL DEFAULT '[]',
        model_flag TEXT NOT NULL DEFAULT '--model',
        effort_flag TEXT NOT NULL DEFAULT '--effort',
        supported_models TEXT NOT NULL DEFAULT '[]',
        description TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS automations (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        trigger_type TEXT NOT NULL,
        trigger_config TEXT NOT NULL DEFAULT '{}',
        action_type TEXT NOT NULL,
        action_config TEXT NOT NULL DEFAULT '{}',
        bot_id TEXT,
        run_count INTEGER NOT NULL DEFAULT 0,
        last_run_at TEXT,
        last_status TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS asp_endpoints (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        protocol TEXT NOT NULL DEFAULT 'asp-http',
        auth_token_enc TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'disconnected',
        capabilities TEXT NOT NULL DEFAULT '[]',
        last_checked_at TEXT
      );

      CREATE TABLE IF NOT EXISTS vault_entries (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        service TEXT NOT NULL,
        label TEXT NOT NULL,
        username TEXT NOT NULL DEFAULT '',
        secret_enc TEXT NOT NULL DEFAULT '',
        session_status TEXT NOT NULL DEFAULT 'active',
        allowed_bot_ids TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plugins (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        icon_text TEXT NOT NULL,
        icon_color TEXT NOT NULL,
        transport TEXT NOT NULL DEFAULT 'builtin',
        command_or_url TEXT NOT NULL DEFAULT '',
        installed INTEGER NOT NULL DEFAULT 0,
        enabled INTEGER NOT NULL DEFAULT 0,
        config TEXT NOT NULL DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS meetings (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        platform TEXT NOT NULL,
        bot_ids TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'live',
        transcript TEXT NOT NULL DEFAULT '[]',
        action_items TEXT NOT NULL DEFAULT '[]',
        started_at TEXT NOT NULL,
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        bot_id TEXT,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        decision TEXT NOT NULL,
        details TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    // Migrate older DB schemas safely
    this.ensureColumn("bots", "company_id", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("bots", "reasoning_effort", "TEXT NOT NULL DEFAULT 'medium'");
    this.ensureColumn("bots", "timeout_seconds", "INTEGER NOT NULL DEFAULT 60");
    this.ensureColumn("bots", "rate_limit_per_minute", "INTEGER NOT NULL DEFAULT 20");
    this.ensureColumn("bots", "allow_host_computer_use", "INTEGER NOT NULL DEFAULT 1");
    this.ensureColumn("bots", "proactive_enabled", "INTEGER NOT NULL DEFAULT 1");
    this.ensureColumn("bots", "proactive_interval_minutes", "INTEGER NOT NULL DEFAULT 15");
    this.ensureColumn("bots", "unread_count", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("bots", "skill_ids_json", "TEXT NOT NULL DEFAULT '[]'");

    this.ensureColumn("tasks", "completion_percent", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("tasks", "assigned_to_type", "TEXT NOT NULL DEFAULT 'bot'");
    this.ensureColumn("tasks", "created_by", "TEXT NOT NULL DEFAULT 'user'");
    this.ensureColumn("tasks", "start_date", "TEXT");
    this.ensureColumn("tasks", "scheduled_at", "TEXT");
    this.ensureColumn("tasks", "recurrence", "TEXT NOT NULL DEFAULT 'once'");
    this.ensureColumn("tasks", "auto_run_at_schedule", "INTEGER NOT NULL DEFAULT 0");

    this.ensureColumn("custom_clis", "model_flag", "TEXT NOT NULL DEFAULT '--model'");
    this.ensureColumn("custom_clis", "effort_flag", "TEXT NOT NULL DEFAULT '--effort'");
    this.ensureColumn("custom_clis", "supported_models", "TEXT NOT NULL DEFAULT '[]'");

    this.ensureColumn("channels", "company_id", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("approvals", "company_id", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("routines", "company_id", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("vault_entries", "company_id", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("meetings", "company_id", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("meetings", "meeting_url", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("meetings", "browser_listening", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("meetings", "meta", "TEXT NOT NULL DEFAULT '{}'");

    // Purge any legacy dummy data from earlier builds if no real companies exist yet
    const companyCount = (this.db.prepare("SELECT COUNT(*) as c FROM companies").get() as { c: number }).c;
    const hasLegacyDummy = this.db.prepare("SELECT id FROM bots WHERE id = 'bot-launch'").get();
    if (companyCount === 0 && hasLegacyDummy) {
      this.db.exec(`
        DELETE FROM bots;
        DELETE FROM channels;
        DELETE FROM messages;
        DELETE FROM approvals;
        DELETE FROM memories;
        DELETE FROM routines;
        DELETE FROM workflows;
        DELETE FROM vault_entries;
        DELETE FROM meetings;
        DELETE FROM audit_logs;
      `);
    }
  }

  // ---- Companies ----
  listCompanies(): Company[] {
    const rows = this.db.prepare("SELECT * FROM companies ORDER BY created_at ASC").all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      industry: String(r.industry || ""),
      website: String(r.website || ""),
      color: String(r.color || "#0A0A0A"),
      description: String(r.description || ""),
      createdAt: String(r.created_at),
    }));
  }

  getCompany(id: string): Company | null {
    const r = this.db.prepare("SELECT * FROM companies WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      name: String(r.name),
      industry: String(r.industry || ""),
      website: String(r.website || ""),
      color: String(r.color || "#0A0A0A"),
      description: String(r.description || ""),
      createdAt: String(r.created_at),
    };
  }

  createCompany(input: {
    id?: string;
    name: string;
    industry?: string;
    website?: string;
    color?: string;
    description?: string;
  }): Company {
    const comp: Company = {
      id: input.id || `comp-${uuid().slice(0, 8)}`,
      name: input.name,
      industry: input.industry || "",
      website: input.website || "",
      color: input.color || "#0A0A0A",
      description: input.description || "",
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare("INSERT INTO companies (id, name, industry, website, color, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(comp.id, comp.name, comp.industry, comp.website, comp.color, comp.description, comp.createdAt);
    return comp;
  }

  updateCompany(id: string, patch: Partial<Company>): Company | null {
    const cur = this.getCompany(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id };
    this.db
      .prepare("UPDATE companies SET name = ?, industry = ?, website = ?, color = ?, description = ? WHERE id = ?")
      .run(next.name, next.industry, next.website, next.color, next.description, id);
    return next;
  }

  deleteCompany(id: string) {
    const bots = this.listBots(id);
    for (const b of bots) this.deleteBot(b.id);
    this.db.prepare("DELETE FROM channels WHERE company_id = ?").run(id);
    this.db.prepare("DELETE FROM tasks WHERE company_id = ?").run(id);
    this.db.prepare("DELETE FROM crm_contacts WHERE company_id = ?").run(id);
    this.db.prepare("DELETE FROM crm_deals WHERE company_id = ?").run(id);
    this.db.prepare("DELETE FROM crm_activities WHERE company_id = ?").run(id);
    this.db.prepare("DELETE FROM vault_entries WHERE company_id = ?").run(id);
    this.db.prepare("DELETE FROM meetings WHERE company_id = ?").run(id);
    this.db.prepare("DELETE FROM companies WHERE id = ?").run(id);
  }

  // ---- Bots ----
  listBots(companyId?: string): Bot[] {
    const rows = (companyId
      ? this.db.prepare("SELECT * FROM bots WHERE company_id = ? ORDER BY pinned DESC, created_at ASC").all(companyId)
      : this.db.prepare("SELECT * FROM bots ORDER BY pinned DESC, created_at ASC").all()) as Record<string, unknown>[];
    return rows.map((r) => this.mapBot(r));
  }

  getBot(id: string): Bot | null {
    const row = this.db.prepare("SELECT * FROM bots WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return row ? this.mapBot(row) : null;
  }

  createBot(input: Partial<Bot> & { name: string; title: string }): Bot {
    const now = new Date().toISOString();
    const id = input.id || `bot-${uuid().slice(0, 8)}`;
    const companyId = input.companyId || this.getSettings().activeCompanyId || "";
    const workspaceDir = input.workspaceDir || path.join(this.dataDir, "workspaces", companyId || "default", id);
    fs.mkdirSync(workspaceDir, { recursive: true });
    const handle = input.handle || input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || id;
    const settings = this.getSettings();
    const bot: Bot = {
      id,
      companyId,
      name: input.name,
      handle,
      title: input.title,
      description: input.description || input.title,
      category: input.category || "General",
      shape: input.shape || "circle",
      color: input.color || "#48B5A3",
      pinned: Boolean(input.pinned),
      status: input.status || "idle",
      statusText: input.statusText || "",
      providerId: input.providerId || "local-demo",
      model: input.model || "dabot-auto",
      cliId: input.cliId ?? null,
      aspEndpointId: input.aspEndpointId ?? null,
      reasoningEffort: input.reasoningEffort || settings.defaultReasoningEffort || "medium",
      timeoutSeconds: input.timeoutSeconds ?? settings.defaultTimeoutSeconds ?? 60,
      rateLimitPerMinute: input.rateLimitPerMinute ?? settings.defaultRateLimitPerMinute ?? 20,
      allowHostComputerUse: input.allowHostComputerUse !== false,
      proactiveEnabled: input.proactiveEnabled !== false,
      proactiveIntervalMinutes: input.proactiveIntervalMinutes ?? 15,
      unreadCount: input.unreadCount ?? 0,
      naturalRules:
        input.naturalRules ||
        "Ask for approval before sending external messages, spending money, deleting files, or publishing.",
      skillIds: Array.isArray(input.skillIds) ? input.skillIds : [],
      allowList: input.allowList || ["read_files", "browse_web", "draft_messages"],
      blockList: input.blockList || ["delete_system_files", "transfer_funds_without_approval"],
      workspaceDir,
      computerControl: input.computerControl || "bot",
      createdAt: input.createdAt || now,
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO bots (id, company_id, name, handle, title, description, category, shape, color, pinned, status, status_text, provider_id, model, cli_id, asp_endpoint_id, reasoning_effort, timeout_seconds, rate_limit_per_minute, allow_host_computer_use, proactive_enabled, proactive_interval_minutes, unread_count, natural_rules, skill_ids_json, allow_list, block_list, workspace_dir, computer_control, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        bot.id,
        bot.companyId,
        bot.name,
        bot.handle,
        bot.title,
        bot.description,
        bot.category,
        bot.shape,
        bot.color,
        bot.pinned ? 1 : 0,
        bot.status,
        bot.statusText,
        bot.providerId,
        bot.model,
        bot.cliId,
        bot.aspEndpointId,
        bot.reasoningEffort,
        bot.timeoutSeconds,
        bot.rateLimitPerMinute,
        bot.allowHostComputerUse ? 1 : 0,
        bot.proactiveEnabled ? 1 : 0,
        bot.proactiveIntervalMinutes,
        bot.unreadCount,
        bot.naturalRules,
        JSON.stringify(bot.skillIds),
        JSON.stringify(bot.allowList),
        JSON.stringify(bot.blockList),
        bot.workspaceDir,
        bot.computerControl,
        bot.createdAt,
        bot.updatedAt
      );
    return bot;
  }

  updateBot(id: string, patch: Partial<Bot>): Bot | null {
    const existing = this.getBot(id);
    if (!existing) return null;
    const merged: Bot = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE bots SET
          name = ?, handle = ?, title = ?, description = ?, category = ?,
          shape = ?, color = ?, pinned = ?, status = ?, status_text = ?,
          provider_id = ?, model = ?, cli_id = ?, asp_endpoint_id = ?,
          reasoning_effort = ?, timeout_seconds = ?, rate_limit_per_minute = ?,
          allow_host_computer_use = ?, proactive_enabled = ?, proactive_interval_minutes = ?, unread_count = ?,
          natural_rules = ?, skill_ids_json = ?, allow_list = ?, block_list = ?,
          workspace_dir = ?, computer_control = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        merged.name,
        merged.handle,
        merged.title,
        merged.description,
        merged.category,
        merged.shape,
        merged.color,
        merged.pinned ? 1 : 0,
        merged.status,
        merged.statusText,
        merged.providerId,
        merged.model,
        merged.cliId,
        merged.aspEndpointId,
        merged.reasoningEffort,
        merged.timeoutSeconds,
        merged.rateLimitPerMinute,
        merged.allowHostComputerUse ? 1 : 0,
        merged.proactiveEnabled ? 1 : 0,
        merged.proactiveIntervalMinutes,
        merged.unreadCount,
        merged.naturalRules,
        JSON.stringify(merged.skillIds || []),
        JSON.stringify(merged.allowList),
        JSON.stringify(merged.blockList),
        merged.workspaceDir,
        merged.computerControl,
        merged.updatedAt,
        id
      );
    return merged;
  }

  deleteBot(id: string) {
    this.db.prepare("DELETE FROM bots WHERE id = ?").run(id);
    this.db.prepare("DELETE FROM messages WHERE target_type = 'bot' AND target_id = ?").run(id);
    this.db.prepare("DELETE FROM memories WHERE bot_id = ?").run(id);
    this.db.prepare("DELETE FROM routines WHERE bot_id = ?").run(id);
    this.db.prepare("DELETE FROM workflows WHERE bot_id = ?").run(id);
    this.db.prepare("DELETE FROM approvals WHERE bot_id = ?").run(id);
  }

  private mapBot(r: Record<string, unknown>): Bot {
    return {
      id: String(r.id),
      companyId: String(r.company_id || ""),
      name: String(r.name),
      handle: String(r.handle),
      title: String(r.title),
      description: String(r.description),
      category: String(r.category),
      shape: String(r.shape) as Bot["shape"],
      color: String(r.color),
      pinned: Boolean(r.pinned),
      status: String(r.status) as Bot["status"],
      statusText: String(r.status_text || ""),
      providerId: String(r.provider_id || "local-demo"),
      model: String(r.model || "dabot-auto"),
      cliId: r.cli_id ? String(r.cli_id) : null,
      aspEndpointId: r.asp_endpoint_id ? String(r.asp_endpoint_id) : null,
      reasoningEffort: (String(r.reasoning_effort || "medium") as ReasoningEffort),
      timeoutSeconds: Number(r.timeout_seconds || 60),
      rateLimitPerMinute: Number(r.rate_limit_per_minute || 20),
      allowHostComputerUse: r.allow_host_computer_use === undefined ? true : Boolean(r.allow_host_computer_use),
      proactiveEnabled: r.proactive_enabled === undefined ? true : Boolean(r.proactive_enabled),
      proactiveIntervalMinutes: Number(r.proactive_interval_minutes || 15),
      unreadCount: Number(r.unread_count || 0),
      naturalRules: String(r.natural_rules || ""),
      skillIds: JSON.parse(String(r.skill_ids_json || "[]")),
      allowList: JSON.parse(String(r.allow_list || "[]")),
      blockList: JSON.parse(String(r.block_list || "[]")),
      workspaceDir: String(r.workspace_dir),
      computerControl: String(r.computer_control || "bot") as "bot" | "user",
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  // ---- Channels ----
  listChannels(companyId?: string): Channel[] {
    const rows = (companyId
      ? this.db.prepare("SELECT * FROM channels WHERE company_id = ? ORDER BY created_at ASC").all(companyId)
      : this.db.prepare("SELECT * FROM channels ORDER BY created_at ASC").all()) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      companyId: String(r.company_id || ""),
      name: String(r.name),
      topic: String(r.topic || ""),
      botIds: JSON.parse(String(r.bot_ids || "[]")),
      createdAt: String(r.created_at),
    }));
  }

  getChannel(id: string): Channel | null {
    const r = this.db.prepare("SELECT * FROM channels WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      companyId: String(r.company_id || ""),
      name: String(r.name),
      topic: String(r.topic || ""),
      botIds: JSON.parse(String(r.bot_ids || "[]")),
      createdAt: String(r.created_at),
    };
  }

  createChannel(input: { id?: string; companyId?: string; name: string; topic?: string; botIds: string[] }): Channel {
    const ch: Channel = {
      id: input.id || `ch-${uuid().slice(0, 8)}`,
      companyId: input.companyId || this.getSettings().activeCompanyId || "",
      name: input.name.replace(/^#/, ""),
      topic: input.topic || "",
      botIds: input.botIds,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare("INSERT INTO channels (id, company_id, name, topic, bot_ids, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(ch.id, ch.companyId, ch.name, ch.topic, JSON.stringify(ch.botIds), ch.createdAt);
    return ch;
  }

  updateChannel(id: string, patch: { name?: string; topic?: string; botIds?: string[] }): Channel | null {
    const cur = this.getChannel(id);
    if (!cur) return null;
    const next: Channel = {
      ...cur,
      ...(patch.name !== undefined ? { name: patch.name.replace(/^#/, "") } : {}),
      ...(patch.topic !== undefined ? { topic: patch.topic } : {}),
      ...(patch.botIds !== undefined ? { botIds: patch.botIds } : {}),
    };
    this.db
      .prepare("UPDATE channels SET name = ?, topic = ?, bot_ids = ? WHERE id = ?")
      .run(next.name, next.topic, JSON.stringify(next.botIds), id);
    return next;
  }

  deleteChannel(id: string) {
    this.db.prepare("DELETE FROM channels WHERE id = ?").run(id);
    this.db.prepare("DELETE FROM messages WHERE target_type = 'channel' AND target_id = ?").run(id);
  }

  // ---- Messages ----
  listMessages(targetType: "bot" | "channel", targetId: string, limit = 150): Message[] {
    const rows = this.db
      .prepare("SELECT * FROM messages WHERE target_type = ? AND target_id = ? ORDER BY created_at ASC LIMIT ?")
      .all(targetType, targetId, limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapMessage(r));
  }

  getLastMessagePerBot(): Record<string, Message> {
    const rows = this.db
      .prepare(
        `SELECT m.* FROM messages m
         INNER JOIN (
           SELECT target_id, MAX(created_at) AS max_at
           FROM messages WHERE target_type = 'bot' GROUP BY target_id
         ) latest ON m.target_id = latest.target_id AND m.created_at = latest.max_at
         WHERE m.target_type = 'bot'`
      )
      .all() as Record<string, unknown>[];
    const out: Record<string, Message> = {};
    for (const r of rows) {
      const m = this.mapMessage(r);
      out[m.targetId] = m;
    }
    return out;
  }

  addMessage(msg: Omit<Message, "id" | "createdAt"> & { id?: string; createdAt?: string }): Message {
    const full: Message = {
      ...msg,
      id: msg.id || `msg-${uuid().slice(0, 10)}`,
      createdAt: msg.createdAt || new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO messages (id, target_type, target_id, sender_type, sender_id, sender_name, sender_color, sender_shape, content, card_type, card_payload, mentions, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        full.id,
        full.targetType,
        full.targetId,
        full.senderType,
        full.senderId,
        full.senderName,
        full.senderColor ?? null,
        full.senderShape ?? null,
        full.content,
        full.cardType,
        full.cardPayload ? JSON.stringify(full.cardPayload) : null,
        JSON.stringify(full.mentions || []),
        full.createdAt
      );
    return full;
  }

  getMessage(id: string): Message | null {
    const row = this.db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return row ? this.mapMessage(row) : null;
  }

  updateMessage(id: string, patch: { content?: string; cardType?: Message["cardType"]; cardPayload?: Record<string, unknown> | null; mentions?: string[] }) {
    const current = this.getMessage(id);
    if (!current) return null;
    const next: Message = {
      ...current,
      ...(patch.content !== undefined ? { content: patch.content } : {}),
      ...(patch.cardType !== undefined ? { cardType: patch.cardType } : {}),
      ...(patch.cardPayload !== undefined ? { cardPayload: patch.cardPayload } : {}),
      ...(patch.mentions !== undefined ? { mentions: patch.mentions } : {}),
    };
    this.db
      .prepare("UPDATE messages SET content = ?, card_type = ?, card_payload = ?, mentions = ? WHERE id = ?")
      .run(next.content, next.cardType, next.cardPayload ? JSON.stringify(next.cardPayload) : null, JSON.stringify(next.mentions || []), id);
    return next;
  }

  deleteMessage(id: string) {
    this.db.prepare("DELETE FROM messages WHERE id = ?").run(id);
  }

  updateMessageCard(id: string, cardPayload: Record<string, unknown>) {
    this.db.prepare("UPDATE messages SET card_payload = ? WHERE id = ?").run(JSON.stringify(cardPayload), id);
  }

  private mapMessage(r: Record<string, unknown>): Message {
    return {
      id: String(r.id),
      targetType: String(r.target_type) as "bot" | "channel",
      targetId: String(r.target_id),
      senderType: String(r.sender_type) as "user" | "bot" | "system",
      senderId: String(r.sender_id),
      senderName: String(r.sender_name),
      senderColor: r.sender_color ? String(r.sender_color) : undefined,
      senderShape: r.sender_shape ? (String(r.sender_shape) as Bot["shape"]) : undefined,
      content: String(r.content),
      cardType: String(r.card_type) as Message["cardType"],
      cardPayload: r.card_payload ? JSON.parse(String(r.card_payload)) : null,
      mentions: JSON.parse(String(r.mentions || "[]")),
      createdAt: String(r.created_at),
    };
  }

  // ---- Approvals ----
  listApprovals(status?: string, companyId?: string): ApprovalRequest[] {
    let rows: Record<string, unknown>[];
    if (companyId && status) {
      rows = this.db.prepare("SELECT * FROM approvals WHERE company_id = ? AND status = ? ORDER BY created_at DESC").all(companyId, status) as Record<string, unknown>[];
    } else if (companyId) {
      rows = this.db.prepare("SELECT * FROM approvals WHERE company_id = ? ORDER BY created_at DESC").all(companyId) as Record<string, unknown>[];
    } else if (status) {
      rows = this.db.prepare("SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC").all(status) as Record<string, unknown>[];
    } else {
      rows = this.db.prepare("SELECT * FROM approvals ORDER BY created_at DESC").all() as Record<string, unknown>[];
    }
    return rows.map((r) => this.mapApproval(r));
  }

  createApproval(input: Omit<ApprovalRequest, "id" | "status" | "createdAt" | "resolvedAt" | "companyId"> & { id?: string; companyId?: string }): ApprovalRequest {
    const bot = this.getBot(input.botId);
    const req: ApprovalRequest = {
      ...input,
      companyId: input.companyId ?? bot?.companyId ?? this.getSettings().activeCompanyId ?? "",
      id: input.id || `apr-${uuid().slice(0, 8)}`,
      status: "pending",
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };
    this.db
      .prepare(
        `INSERT INTO approvals (id, company_id, bot_id, bot_name, message_id, action_type, title, summary, payload, reviewer_note, status, created_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.id,
        req.companyId,
        req.botId,
        req.botName,
        req.messageId,
        req.actionType,
        req.title,
        req.summary,
        JSON.stringify(req.payload),
        req.reviewerNote,
        req.status,
        req.createdAt,
        req.resolvedAt
      );
    return req;
  }

  resolveApproval(id: string, decision: "approved" | "discarded"): ApprovalRequest | null {
    const resolvedAt = new Date().toISOString();
    this.db.prepare("UPDATE approvals SET status = ?, resolved_at = ? WHERE id = ?").run(decision, resolvedAt, id);
    const row = this.db.prepare("SELECT * FROM approvals WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const apr = this.mapApproval(row);
    if (apr.messageId) {
      const msgRow = this.db.prepare("SELECT card_payload FROM messages WHERE id = ?").get(apr.messageId) as Record<string, unknown> | undefined;
      if (msgRow?.card_payload) {
        const payload = JSON.parse(String(msgRow.card_payload));
        payload.status = decision;
        payload.resolvedAt = resolvedAt;
        this.updateMessageCard(apr.messageId, payload);
      }
    }
    this.logAudit(apr.botId, "user", `approval.${apr.actionType}`, decision, `${apr.title}: ${apr.summary}`);
    return apr;
  }

  private mapApproval(r: Record<string, unknown>): ApprovalRequest {
    return {
      id: String(r.id),
      companyId: String(r.company_id || ""),
      botId: String(r.bot_id),
      botName: String(r.bot_name),
      messageId: r.message_id ? String(r.message_id) : null,
      actionType: String(r.action_type) as ApprovalRequest["actionType"],
      title: String(r.title),
      summary: String(r.summary),
      payload: JSON.parse(String(r.payload || "{}")),
      reviewerNote: String(r.reviewer_note || ""),
      status: String(r.status) as ApprovalRequest["status"],
      createdAt: String(r.created_at),
      resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
    };
  }

  // ---- Memories ----
  listMemories(botId: string): MemoryItem[] {
    const rows = this.db.prepare("SELECT * FROM memories WHERE bot_id = ? ORDER BY created_at DESC").all(botId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      botId: String(r.bot_id),
      kind: String(r.kind) as "fact" | "suggestion",
      content: String(r.content),
      proposedRule: r.proposed_rule ? String(r.proposed_rule) : undefined,
      status: String(r.status) as MemoryItem["status"],
      createdAt: String(r.created_at),
    }));
  }

  addMemory(input: Omit<MemoryItem, "id" | "createdAt"> & { id?: string }): MemoryItem {
    const m: MemoryItem = {
      ...input,
      id: input.id || `mem-${uuid().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare("INSERT INTO memories (id, bot_id, kind, content, proposed_rule, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(m.id, m.botId, m.kind, m.content, m.proposedRule ?? null, m.status, m.createdAt);
    return m;
  }

  updateMemoryStatus(id: string, status: MemoryItem["status"]) {
    this.db.prepare("UPDATE memories SET status = ? WHERE id = ?").run(status, id);
  }

  deleteMemory(id: string) {
    this.db.prepare("DELETE FROM memories WHERE id = ?").run(id);
  }

  // ---- Routines ----
  listRoutines(botId?: string, companyId?: string): Routine[] {
    let rows: Record<string, unknown>[];
    if (botId) {
      rows = this.db.prepare("SELECT * FROM routines WHERE bot_id = ? ORDER BY created_at DESC").all(botId) as Record<string, unknown>[];
    } else if (companyId) {
      rows = this.db.prepare("SELECT * FROM routines WHERE company_id = ? ORDER BY created_at DESC").all(companyId) as Record<string, unknown>[];
    } else {
      rows = this.db.prepare("SELECT * FROM routines ORDER BY created_at DESC").all() as Record<string, unknown>[];
    }
    return rows.map((r) => this.mapRoutine(r));
  }

  createRoutine(input: Omit<Routine, "id" | "createdAt" | "lastRunAt" | "lastResult" | "companyId"> & { companyId?: string }): Routine {
    const bot = this.getBot(input.botId);
    const rt: Routine = {
      ...input,
      companyId: input.companyId ?? bot?.companyId ?? this.getSettings().activeCompanyId ?? "",
      id: `rt-${uuid().slice(0, 8)}`,
      lastRunAt: null,
      lastResult: null,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO routines (id, company_id, bot_id, name, prompt, schedule_label, interval_minutes, trigger_type, event_source, enabled, last_run_at, next_run_at, last_result, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        rt.id,
        rt.companyId,
        rt.botId,
        rt.name,
        rt.prompt,
        rt.scheduleLabel,
        rt.intervalMinutes,
        rt.triggerType,
        rt.eventSource ?? null,
        rt.enabled ? 1 : 0,
        rt.lastRunAt,
        rt.nextRunAt,
        rt.lastResult,
        rt.createdAt
      );
    return rt;
  }

  updateRoutine(id: string, patch: Partial<Routine>) {
    const existing = this.db.prepare("SELECT * FROM routines WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!existing) return null;
    const cur = this.mapRoutine(existing);
    const next = { ...cur, ...patch };
    this.db
      .prepare(
        `UPDATE routines SET name = ?, prompt = ?, schedule_label = ?, interval_minutes = ?, enabled = ?, last_run_at = ?, next_run_at = ?, last_result = ? WHERE id = ?`
      )
      .run(
        next.name,
        next.prompt,
        next.scheduleLabel,
        next.intervalMinutes,
        next.enabled ? 1 : 0,
        next.lastRunAt,
        next.nextRunAt,
        next.lastResult,
        id
      );
    return next;
  }

  deleteRoutine(id: string) {
    this.db.prepare("DELETE FROM routines WHERE id = ?").run(id);
  }

  private mapRoutine(r: Record<string, unknown>): Routine {
    return {
      id: String(r.id),
      companyId: String(r.company_id || ""),
      botId: String(r.bot_id),
      name: String(r.name),
      prompt: String(r.prompt),
      scheduleLabel: String(r.schedule_label),
      intervalMinutes: Number(r.interval_minutes),
      triggerType: String(r.trigger_type) as Routine["triggerType"],
      eventSource: r.event_source ? String(r.event_source) : undefined,
      enabled: Boolean(r.enabled),
      lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
      nextRunAt: r.next_run_at ? String(r.next_run_at) : null,
      lastResult: r.last_result ? String(r.last_result) : null,
      createdAt: String(r.created_at),
    };
  }

  // ---- Taught Workflows ----
  listWorkflows(botId: string): TaughtWorkflow[] {
    const rows = this.db.prepare("SELECT * FROM workflows WHERE bot_id = ? ORDER BY created_at DESC").all(botId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      botId: String(r.bot_id),
      name: String(r.name),
      description: String(r.description || ""),
      steps: JSON.parse(String(r.steps || "[]")),
      runCount: Number(r.run_count || 0),
      lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
      createdAt: String(r.created_at),
    }));
  }

  createWorkflow(input: Omit<TaughtWorkflow, "id" | "runCount" | "lastRunAt" | "createdAt">): TaughtWorkflow {
    const wf: TaughtWorkflow = {
      ...input,
      id: `wf-${uuid().slice(0, 8)}`,
      runCount: 0,
      lastRunAt: null,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare("INSERT INTO workflows (id, bot_id, name, description, steps, run_count, last_run_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(wf.id, wf.botId, wf.name, wf.description, JSON.stringify(wf.steps), wf.runCount, wf.lastRunAt, wf.createdAt);
    return wf;
  }

  markWorkflowRun(id: string) {
    this.db.prepare("UPDATE workflows SET run_count = run_count + 1, last_run_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  }

  deleteWorkflow(id: string) {
    this.db.prepare("DELETE FROM workflows WHERE id = ?").run(id);
  }

  // ---- Task Management ----
  listTasks(companyId: string): TaskItem[] {
    const rows = this.db
      .prepare("SELECT * FROM tasks WHERE company_id = ? ORDER BY updated_at DESC")
      .all(companyId) as Record<string, unknown>[];
    return rows.map((r) => this.mapTask(r));
  }

  createTask(input: Partial<TaskItem> & { companyId: string; title: string }): TaskItem {
    const now = new Date().toISOString();
    const status = input.status || "todo";
    const completionPercent =
      input.completionPercent !== undefined
        ? Math.max(0, Math.min(100, Number(input.completionPercent)))
        : status === "done"
        ? 100
        : status === "review"
        ? 85
        : status === "in_progress"
        ? 45
        : 0;
    const t: TaskItem = {
      id: input.id || `tsk-${uuid().slice(0, 8)}`,
      companyId: input.companyId,
      title: input.title,
      description: input.description || "",
      status,
      priority: input.priority || "medium",
      completionPercent,
      assignedToType: input.assignedToType || (input.assignedHuman && !input.assignedBotId ? "human" : "bot"),
      assignedBotId: input.assignedBotId ?? null,
      assignedHuman: input.assignedHuman || "",
      createdBy: input.createdBy || "user",
      dealId: input.dealId ?? null,
      contactId: input.contactId ?? null,
      startDate: input.startDate ?? null,
      dueDate: input.dueDate ?? null,
      scheduledAt: input.scheduledAt ?? null,
      recurrence: input.recurrence || "once",
      autoRunAtSchedule: Boolean(input.autoRunAtSchedule),
      lastBotOutput: input.lastBotOutput ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO tasks (id, company_id, title, description, status, priority, completion_percent, assigned_to_type, assigned_bot_id, assigned_human, created_by, deal_id, contact_id, start_date, due_date, scheduled_at, recurrence, auto_run_at_schedule, last_bot_output, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        t.id,
        t.companyId,
        t.title,
        t.description,
        t.status,
        t.priority,
        t.completionPercent,
        t.assignedToType,
        t.assignedBotId,
        t.assignedHuman,
        t.createdBy,
        t.dealId,
        t.contactId,
        t.startDate,
        t.dueDate,
        t.scheduledAt,
        t.recurrence,
        t.autoRunAtSchedule ? 1 : 0,
        t.lastBotOutput,
        t.createdAt,
        t.updatedAt
      );
    return t;
  }

  updateTask(id: string, patch: Partial<TaskItem>): TaskItem | null {
    const row = this.db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const cur = this.mapTask(row);
    const next: TaskItem = { ...cur, ...patch, id: cur.id, updatedAt: new Date().toISOString() };
    if (patch.completionPercent !== undefined) {
      next.completionPercent = Math.max(0, Math.min(100, Number(patch.completionPercent)));
      if (next.completionPercent === 100 && patch.status === undefined) {
        next.status = "done";
      }
    } else if (patch.status === "done") {
      next.completionPercent = 100;
    }
    this.db
      .prepare(
        `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, completion_percent = ?, assigned_to_type = ?, assigned_bot_id = ?, assigned_human = ?, deal_id = ?, contact_id = ?, start_date = ?, due_date = ?, scheduled_at = ?, recurrence = ?, auto_run_at_schedule = ?, last_bot_output = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        next.title,
        next.description,
        next.status,
        next.priority,
        next.completionPercent,
        next.assignedToType,
        next.assignedBotId,
        next.assignedHuman,
        next.dealId,
        next.contactId,
        next.startDate,
        next.dueDate,
        next.scheduledAt,
        next.recurrence,
        next.autoRunAtSchedule ? 1 : 0,
        next.lastBotOutput,
        next.updatedAt,
        id
      );
    return next;
  }

  deleteTask(id: string) {
    this.db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
  }

  private mapTask(r: Record<string, unknown>): TaskItem {
    return {
      id: String(r.id),
      companyId: String(r.company_id),
      title: String(r.title),
      description: String(r.description || ""),
      status: String(r.status) as TaskItem["status"],
      priority: String(r.priority) as TaskItem["priority"],
      completionPercent: Number(r.completion_percent ?? 0),
      assignedToType: String(r.assigned_to_type || "bot") as TaskItem["assignedToType"],
      assignedBotId: r.assigned_bot_id ? String(r.assigned_bot_id) : null,
      assignedHuman: String(r.assigned_human || ""),
      createdBy: String(r.created_by || "user"),
      dealId: r.deal_id ? String(r.deal_id) : null,
      contactId: r.contact_id ? String(r.contact_id) : null,
      startDate: r.start_date ? String(r.start_date) : null,
      dueDate: r.due_date ? String(r.due_date) : null,
      scheduledAt: r.scheduled_at ? String(r.scheduled_at) : null,
      recurrence: String(r.recurrence || "once") as TaskItem["recurrence"],
      autoRunAtSchedule: Boolean(r.auto_run_at_schedule),
      lastBotOutput: r.last_bot_output ? String(r.last_bot_output) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  // ---- Small CRM ----
  listContacts(companyId: string): CrmContact[] {
    const rows = this.db
      .prepare("SELECT * FROM crm_contacts WHERE company_id = ? ORDER BY created_at DESC")
      .all(companyId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      companyId: String(r.company_id),
      name: String(r.name),
      email: String(r.email || ""),
      phone: String(r.phone || ""),
      role: String(r.role || ""),
      accountName: String(r.account_name || ""),
      status: String(r.status) as CrmContact["status"],
      notes: String(r.notes || ""),
      createdAt: String(r.created_at),
    }));
  }

  createContact(input: Partial<CrmContact> & { companyId: string; name: string }): CrmContact {
    const c: CrmContact = {
      id: input.id || `ctc-${uuid().slice(0, 8)}`,
      companyId: input.companyId,
      name: input.name,
      email: input.email || "",
      phone: input.phone || "",
      role: input.role || "",
      accountName: input.accountName || "",
      status: input.status || "prospect",
      notes: input.notes || "",
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO crm_contacts (id, company_id, name, email, phone, role, account_name, status, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(c.id, c.companyId, c.name, c.email, c.phone, c.role, c.accountName, c.status, c.notes, c.createdAt);
    return c;
  }

  updateContact(id: string, patch: Partial<CrmContact>): CrmContact | null {
    const row = this.db.prepare("SELECT * FROM crm_contacts WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const cur: CrmContact = {
      id: String(row.id),
      companyId: String(row.company_id),
      name: String(row.name),
      email: String(row.email || ""),
      phone: String(row.phone || ""),
      role: String(row.role || ""),
      accountName: String(row.account_name || ""),
      status: String(row.status) as CrmContact["status"],
      notes: String(row.notes || ""),
      createdAt: String(row.created_at),
    };
    const next = { ...cur, ...patch, id: cur.id };
    this.db
      .prepare("UPDATE crm_contacts SET name = ?, email = ?, phone = ?, role = ?, account_name = ?, status = ?, notes = ? WHERE id = ?")
      .run(next.name, next.email, next.phone, next.role, next.accountName, next.status, next.notes, id);
    return next;
  }

  deleteContact(id: string) {
    this.db.prepare("DELETE FROM crm_contacts WHERE id = ?").run(id);
  }

  listDeals(companyId: string): CrmDeal[] {
    const rows = this.db
      .prepare("SELECT * FROM crm_deals WHERE company_id = ? ORDER BY updated_at DESC")
      .all(companyId) as Record<string, unknown>[];
    return rows.map((r) => this.mapDeal(r));
  }

  createDeal(input: Partial<CrmDeal> & { companyId: string; title: string }): CrmDeal {
    const now = new Date().toISOString();
    const d: CrmDeal = {
      id: input.id || `dl-${uuid().slice(0, 8)}`,
      companyId: input.companyId,
      title: input.title,
      accountName: input.accountName || "",
      contactId: input.contactId ?? null,
      valueUsd: Number(input.valueUsd || 0),
      stage: input.stage || "lead",
      ownerBotId: input.ownerBotId ?? null,
      expectedCloseDate: input.expectedCloseDate ?? null,
      notes: input.notes || "",
      createdAt: now,
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO crm_deals (id, company_id, title, account_name, contact_id, value_usd, stage, owner_bot_id, expected_close_date, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.id,
        d.companyId,
        d.title,
        d.accountName,
        d.contactId,
        d.valueUsd,
        d.stage,
        d.ownerBotId,
        d.expectedCloseDate,
        d.notes,
        d.createdAt,
        d.updatedAt
      );
    return d;
  }

  updateDeal(id: string, patch: Partial<CrmDeal>): CrmDeal | null {
    const row = this.db.prepare("SELECT * FROM crm_deals WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const cur = this.mapDeal(row);
    const next: CrmDeal = { ...cur, ...patch, id: cur.id, updatedAt: new Date().toISOString() };
    this.db
      .prepare(
        `UPDATE crm_deals SET title = ?, account_name = ?, contact_id = ?, value_usd = ?, stage = ?, owner_bot_id = ?, expected_close_date = ?, notes = ?, updated_at = ? WHERE id = ?`
      )
      .run(
        next.title,
        next.accountName,
        next.contactId,
        next.valueUsd,
        next.stage,
        next.ownerBotId,
        next.expectedCloseDate,
        next.notes,
        next.updatedAt,
        id
      );
    return next;
  }

  deleteDeal(id: string) {
    this.db.prepare("DELETE FROM crm_deals WHERE id = ?").run(id);
  }

  private mapDeal(r: Record<string, unknown>): CrmDeal {
    return {
      id: String(r.id),
      companyId: String(r.company_id),
      title: String(r.title),
      accountName: String(r.account_name || ""),
      contactId: r.contact_id ? String(r.contact_id) : null,
      valueUsd: Number(r.value_usd || 0),
      stage: String(r.stage) as CrmDeal["stage"],
      ownerBotId: r.owner_bot_id ? String(r.owner_bot_id) : null,
      expectedCloseDate: r.expected_close_date ? String(r.expected_close_date) : null,
      notes: String(r.notes || ""),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  listCrmActivities(companyId: string): CrmActivity[] {
    const rows = this.db
      .prepare("SELECT * FROM crm_activities WHERE company_id = ? ORDER BY created_at DESC LIMIT 80")
      .all(companyId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      companyId: String(r.company_id),
      entityType: String(r.entity_type) as "contact" | "deal",
      entityId: String(r.entity_id),
      actor: String(r.actor),
      summary: String(r.summary),
      createdAt: String(r.created_at),
    }));
  }

  addCrmActivity(input: Omit<CrmActivity, "id" | "createdAt">): CrmActivity {
    const act: CrmActivity = {
      ...input,
      id: `cact-${uuid().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare("INSERT INTO crm_activities (id, company_id, entity_type, entity_id, actor, summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(act.id, act.companyId, act.entityType, act.entityId, act.actor, act.summary, act.createdAt);
    return act;
  }

  // ---- Providers ----
  listProviders(): ProviderConfig[] {
    const rows = this.db.prepare("SELECT * FROM providers").all() as Record<string, unknown>[];
    return rows.map((r) => {
      const dec = r.api_key_enc ? this.vault.decrypt(String(r.api_key_enc)) : "";
      return {
        id: String(r.id),
        name: String(r.name),
        type: String(r.type) as ProviderConfig["type"],
        baseUrl: String(r.base_url || ""),
        apiKeyMasked: dec ? LocalVault.mask(dec) : "",
        hasApiKey: Boolean(dec),
        defaultModel: String(r.default_model),
        models: JSON.parse(String(r.models || "[]")),
        enabled: Boolean(r.enabled),
        isDefault: Boolean(r.is_default),
      };
    });
  }

  getProviderSecret(id: string): { config: ProviderConfig; apiKey: string } | null {
    const r = this.db.prepare("SELECT * FROM providers WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    const dec = r.api_key_enc ? this.vault.decrypt(String(r.api_key_enc)) : "";
    return {
      apiKey: dec,
      config: {
        id: String(r.id),
        name: String(r.name),
        type: String(r.type) as ProviderConfig["type"],
        baseUrl: String(r.base_url || ""),
        apiKeyMasked: dec ? LocalVault.mask(dec) : "",
        hasApiKey: Boolean(dec),
        defaultModel: String(r.default_model),
        models: JSON.parse(String(r.models || "[]")),
        enabled: Boolean(r.enabled),
        isDefault: Boolean(r.is_default),
      },
    };
  }

  upsertProvider(input: {
    id: string;
    name: string;
    type: ProviderConfig["type"];
    baseUrl?: string;
    apiKey?: string;
    defaultModel: string;
    models: string[];
    enabled?: boolean;
    isDefault?: boolean;
  }) {
    const existing = this.db.prepare("SELECT api_key_enc FROM providers WHERE id = ?").get(input.id) as Record<string, unknown> | undefined;
    let enc = existing ? String(existing.api_key_enc || "") : "";
    if (input.apiKey !== undefined && input.apiKey !== "" && !input.apiKey.includes("••••")) {
      enc = this.vault.encrypt(input.apiKey);
    } else if (input.apiKey === "") {
      enc = "";
    }
    if (input.isDefault) {
      this.db.prepare("UPDATE providers SET is_default = 0").run();
    }
    this.db
      .prepare(
        `INSERT INTO providers (id, name, type, base_url, api_key_enc, default_model, models, enabled, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           type = excluded.type,
           base_url = excluded.base_url,
           api_key_enc = excluded.api_key_enc,
           default_model = excluded.default_model,
           models = excluded.models,
           enabled = excluded.enabled,
           is_default = excluded.is_default`
      )
      .run(
        input.id,
        input.name,
        input.type,
        input.baseUrl ?? "",
        enc,
        input.defaultModel,
        JSON.stringify(input.models),
        input.enabled === false ? 0 : 1,
        input.isDefault ? 1 : 0
      );
  }

  // ---- Custom CLIs & ASP Endpoints ----
  listCustomClis(): DiscoveredCli[] {
    const rows = this.db.prepare("SELECT * FROM custom_clis").all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      command: String(r.command),
      resolvedPath: String(r.command),
      installed: true,
      kind: String(r.kind) as DiscoveredCli["kind"],
      aspMode: String(r.asp_mode) as DiscoveredCli["aspMode"],
      defaultArgs: JSON.parse(String(r.default_args || "[]")),
      modelFlag: String(r.model_flag || "--model"),
      effortFlag: String(r.effort_flag || "--effort"),
      supportedModels: JSON.parse(String(r.supported_models || "[]")),
      version: "custom",
      description: String(r.description || ""),
    }));
  }

  addCustomCli(cli: Omit<DiscoveredCli, "id" | "resolvedPath" | "installed" | "version"> & { id?: string }) {
    const id = cli.id || `cli-${uuid().slice(0, 8)}`;
    this.db
      .prepare(
        "INSERT OR REPLACE INTO custom_clis (id, name, command, kind, asp_mode, default_args, model_flag, effort_flag, supported_models, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(
        id,
        cli.name,
        cli.command,
        cli.kind,
        cli.aspMode,
        JSON.stringify(cli.defaultArgs || []),
        cli.modelFlag || "--model",
        cli.effortFlag || "--effort",
        JSON.stringify(cli.supportedModels || []),
        cli.description
      );
    return id;
  }

  // ---- Automations ----
  listAutomations(companyId?: string): AutomationRule[] {
    const rows = (companyId
      ? this.db.prepare("SELECT * FROM automations WHERE company_id = ? ORDER BY created_at DESC").all(companyId)
      : this.db.prepare("SELECT * FROM automations ORDER BY created_at DESC").all()) as Record<string, unknown>[];
    return rows.map((r) => this.mapAutomation(r));
  }

  createAutomation(input: Omit<AutomationRule, "id" | "runCount" | "lastRunAt" | "lastStatus" | "createdAt">): AutomationRule {
    const rule: AutomationRule = {
      ...input,
      id: `aut-${uuid().slice(0, 8)}`,
      runCount: 0,
      lastRunAt: null,
      lastStatus: null,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO automations (id, company_id, name, description, enabled, trigger_type, trigger_config, action_type, action_config, bot_id, run_count, last_run_at, last_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        rule.id,
        rule.companyId,
        rule.name,
        rule.description,
        rule.enabled ? 1 : 0,
        rule.triggerType,
        JSON.stringify(rule.triggerConfig || {}),
        rule.actionType,
        JSON.stringify(rule.actionConfig || {}),
        rule.botId,
        0,
        null,
        null,
        rule.createdAt
      );
    return rule;
  }

  updateAutomation(id: string, patch: Partial<AutomationRule>): AutomationRule | null {
    const row = this.db.prepare("SELECT * FROM automations WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const cur = this.mapAutomation(row);
    const next: AutomationRule = { ...cur, ...patch, id: cur.id };
    this.db
      .prepare(
        `UPDATE automations SET name = ?, description = ?, enabled = ?, trigger_type = ?, trigger_config = ?, action_type = ?, action_config = ?, bot_id = ?, run_count = ?, last_run_at = ?, last_status = ? WHERE id = ?`
      )
      .run(
        next.name,
        next.description,
        next.enabled ? 1 : 0,
        next.triggerType,
        JSON.stringify(next.triggerConfig || {}),
        next.actionType,
        JSON.stringify(next.actionConfig || {}),
        next.botId,
        next.runCount,
        next.lastRunAt,
        next.lastStatus,
        id
      );
    return next;
  }

  deleteAutomation(id: string) {
    this.db.prepare("DELETE FROM automations WHERE id = ?").run(id);
  }

  private mapAutomation(r: Record<string, unknown>): AutomationRule {
    return {
      id: String(r.id),
      companyId: String(r.company_id),
      name: String(r.name),
      description: String(r.description || ""),
      enabled: Boolean(r.enabled),
      triggerType: String(r.trigger_type) as AutomationRule["triggerType"],
      triggerConfig: JSON.parse(String(r.trigger_config || "{}")),
      actionType: String(r.action_type) as AutomationRule["actionType"],
      actionConfig: JSON.parse(String(r.action_config || "{}")),
      botId: r.bot_id ? String(r.bot_id) : null,
      runCount: Number(r.run_count || 0),
      lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
      lastStatus: r.last_status ? String(r.last_status) : null,
      createdAt: String(r.created_at),
    };
  }

  deleteCustomCli(id: string) {
    this.db.prepare("DELETE FROM custom_clis WHERE id = ?").run(id);
  }

  listAspEndpoints(): AspEndpoint[] {
    const rows = this.db.prepare("SELECT * FROM asp_endpoints").all() as Record<string, unknown>[];
    return rows.map((r) => {
      const dec = r.auth_token_enc ? this.vault.decrypt(String(r.auth_token_enc)) : "";
      return {
        id: String(r.id),
        name: String(r.name),
        url: String(r.url),
        protocol: String(r.protocol) as AspEndpoint["protocol"],
        authTokenMasked: dec ? LocalVault.mask(dec) : "",
        status: String(r.status) as AspEndpoint["status"],
        capabilities: JSON.parse(String(r.capabilities || "[]")),
        lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
      };
    });
  }

  getAspEndpointSecret(id: string): { endpoint: AspEndpoint; authToken: string } | null {
    const r = this.db.prepare("SELECT * FROM asp_endpoints WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    const dec = r.auth_token_enc ? this.vault.decrypt(String(r.auth_token_enc)) : "";
    return {
      authToken: dec,
      endpoint: {
        id: String(r.id),
        name: String(r.name),
        url: String(r.url),
        protocol: String(r.protocol) as AspEndpoint["protocol"],
        authTokenMasked: dec ? LocalVault.mask(dec) : "",
        status: String(r.status) as AspEndpoint["status"],
        capabilities: JSON.parse(String(r.capabilities || "[]")),
        lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
      },
    };
  }

  upsertAspEndpoint(input: {
    id?: string;
    name: string;
    url: string;
    protocol: AspEndpoint["protocol"];
    authToken?: string;
    status?: AspEndpoint["status"];
    capabilities?: string[];
  }): AspEndpoint {
    const id = input.id || `asp-${uuid().slice(0, 8)}`;
    const enc = input.authToken ? this.vault.encrypt(input.authToken) : "";
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO asp_endpoints (id, name, url, protocol, auth_token_enc, status, capabilities, last_checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           url = excluded.url,
           protocol = excluded.protocol,
           auth_token_enc = CASE WHEN excluded.auth_token_enc = '' THEN asp_endpoints.auth_token_enc ELSE excluded.auth_token_enc END,
           status = excluded.status,
           capabilities = excluded.capabilities,
           last_checked_at = excluded.last_checked_at`
      )
      .run(id, input.name, input.url, input.protocol, enc, input.status || "connected", JSON.stringify(input.capabilities || ["chat", "tools", "computer"]), now);
    return this.listAspEndpoints().find((e) => e.id === id)!;
  }

  deleteAspEndpoint(id: string) {
    this.db.prepare("DELETE FROM asp_endpoints WHERE id = ?").run(id);
  }

  // ---- Vault Entries ----
  listVaultEntries(companyId?: string): VaultEntry[] {
    const rows = (companyId
      ? this.db.prepare("SELECT * FROM vault_entries WHERE company_id = ? ORDER BY updated_at DESC").all(companyId)
      : this.db.prepare("SELECT * FROM vault_entries ORDER BY updated_at DESC").all()) as Record<string, unknown>[];
    return rows.map((r) => {
      const dec = r.secret_enc ? this.vault.decrypt(String(r.secret_enc)) : "";
      return {
        id: String(r.id),
        companyId: String(r.company_id || ""),
        service: String(r.service),
        label: String(r.label),
        username: String(r.username || ""),
        secretMasked: dec ? LocalVault.mask(dec) : "••••••••",
        sessionStatus: String(r.session_status) as VaultEntry["sessionStatus"],
        allowedBotIds: JSON.parse(String(r.allowed_bot_ids || "[]")),
        updatedAt: String(r.updated_at),
      };
    });
  }

  upsertVaultEntry(input: {
    id?: string;
    companyId?: string;
    service: string;
    label: string;
    username?: string;
    secret?: string;
    sessionStatus?: VaultEntry["sessionStatus"];
    allowedBotIds?: string[];
  }): VaultEntry {
    const id = input.id || `vlt-${uuid().slice(0, 8)}`;
    const companyId = input.companyId ?? this.getSettings().activeCompanyId ?? "";
    const now = new Date().toISOString();
    const existing = this.db.prepare("SELECT secret_enc FROM vault_entries WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    let enc = existing ? String(existing.secret_enc || "") : "";
    if (input.secret && !input.secret.includes("••••")) {
      enc = this.vault.encrypt(input.secret);
    }
    this.db
      .prepare(
        `INSERT INTO vault_entries (id, company_id, service, label, username, secret_enc, session_status, allowed_bot_ids, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           service = excluded.service,
           label = excluded.label,
           username = excluded.username,
           secret_enc = excluded.secret_enc,
           session_status = excluded.session_status,
           allowed_bot_ids = excluded.allowed_bot_ids,
           updated_at = excluded.updated_at`
      )
      .run(id, companyId, input.service, input.label, input.username || "", enc, input.sessionStatus || "active", JSON.stringify(input.allowedBotIds || []), now);
    return this.listVaultEntries().find((v) => v.id === id)!;
  }

  deleteVaultEntry(id: string) {
    this.db.prepare("DELETE FROM vault_entries WHERE id = ?").run(id);
  }

  // ---- Plugins ----
  listPlugins(): PluginItem[] {
    const rows = this.db.prepare("SELECT * FROM plugins ORDER BY installed DESC, name ASC").all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      category: String(r.category),
      description: String(r.description),
      iconText: String(r.icon_text),
      iconColor: String(r.icon_color),
      transport: String(r.transport) as PluginItem["transport"],
      commandOrUrl: String(r.command_or_url || ""),
      installed: Boolean(r.installed),
      enabled: Boolean(r.enabled),
      config: JSON.parse(String(r.config || "{}")),
    }));
  }

  upsertPlugin(p: PluginItem) {
    this.db
      .prepare(
        `INSERT INTO plugins (id, name, category, description, icon_text, icon_color, transport, command_or_url, installed, enabled, config)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           installed = excluded.installed,
           enabled = excluded.enabled,
           command_or_url = excluded.command_or_url,
           config = excluded.config`
      )
      .run(p.id, p.name, p.category, p.description, p.iconText, p.iconColor, p.transport, p.commandOrUrl, p.installed ? 1 : 0, p.enabled ? 1 : 0, JSON.stringify(p.config || {}));
  }

  // ---- Meetings ----
  listMeetings(companyId?: string): MeetingSession[] {
    const rows = (companyId
      ? this.db.prepare("SELECT * FROM meetings WHERE company_id = ? ORDER BY started_at DESC").all(companyId)
      : this.db.prepare("SELECT * FROM meetings ORDER BY started_at DESC").all()) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      companyId: String(r.company_id || ""),
      title: String(r.title),
      platform: String(r.platform) as MeetingSession["platform"],
      meetingUrl: String(r.meeting_url || ""),
      browserListening: Boolean(r.browser_listening),
      botIds: JSON.parse(String(r.bot_ids || "[]")),
      status: String(r.status) as MeetingSession["status"],
      transcript: JSON.parse(String(r.transcript || "[]")),
      actionItems: JSON.parse(String(r.action_items || "[]")),
      startedAt: String(r.started_at),
      endedAt: r.ended_at ? String(r.ended_at) : null,
      ...(JSON.parse(String(r.meta || "{}")) as Partial<MeetingSession>),
    }));
  }

  saveMeeting(m: MeetingSession) {
    this.db
      .prepare(
        `INSERT INTO meetings (id, company_id, title, platform, meeting_url, browser_listening, bot_ids, status, transcript, action_items, started_at, ended_at, meta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           meeting_url = excluded.meeting_url,
           browser_listening = excluded.browser_listening,
           bot_ids = excluded.bot_ids,
           status = excluded.status,
           transcript = excluded.transcript,
           action_items = excluded.action_items,
           ended_at = excluded.ended_at,
           meta = excluded.meta`
      )
      .run(
        m.id,
        m.companyId,
        m.title,
        m.platform,
        m.meetingUrl || "",
        m.browserListening ? 1 : 0,
        JSON.stringify(m.botIds),
        m.status,
        JSON.stringify(m.transcript),
        JSON.stringify(m.actionItems),
        m.startedAt,
        m.endedAt,
        JSON.stringify({ kind: m.kind, lang: m.lang, summary: m.summary, currentSpeakerId: m.currentSpeakerId ?? null, userJoined: m.userJoined })
      );
  }

  // ---- Generic key/value (voice profiles, standup schedule, ...) ----
  getKv<T>(key: string, fallback: T): T {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
    if (!row) return fallback;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return fallback;
    }
  }

  setKv(key: string, value: unknown) {
    this.db
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, JSON.stringify(value));
  }

  // ---- Encrypted Composio Config ----
  getComposioSecret(): { apiKey: string; apiKeyMasked: string; userIdPrefix: string } {
    const rows = this.db
      .prepare("SELECT key, value FROM settings WHERE key IN ('composio_api_key_enc', 'composio_user_prefix')")
      .all() as Array<{ key: string; value: string }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const enc = map.get("composio_api_key_enc") || "";
    const apiKey = enc ? this.vault.decrypt(enc) : process.env.COMPOSIO_API_KEY || "";
    return {
      apiKey,
      apiKeyMasked: apiKey ? LocalVault.mask(apiKey) : "",
      userIdPrefix: map.get("composio_user_prefix") || "dabot_ceo",
    };
  }

  setComposioConfig(input: { apiKey?: string; userIdPrefix?: string }) {
    const stmt = this.db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    );
    if (input.apiKey !== undefined && !input.apiKey.includes("••••")) {
      stmt.run("composio_api_key_enc", input.apiKey ? this.vault.encrypt(input.apiKey.trim()) : "");
    }
    if (input.userIdPrefix !== undefined) {
      stmt.run("composio_user_prefix", input.userIdPrefix.trim() || "dabot_ceo");
    }
    return this.getComposioSecret();
  }

  // ---- Audit Log ----
  logAudit(botId: string | null, actor: string, action: string, decision: string, details: string) {
    this.db
      .prepare("INSERT INTO audit_logs (id, bot_id, actor, action, decision, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(`aud-${uuid().slice(0, 8)}`, botId, actor, action, decision, details, new Date().toISOString());
  }

  listAuditLogs(limit = 80) {
    return this.db.prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?").all(limit) as Record<string, unknown>[];
  }

  // ---- Settings ----
  getSettings(): AppSettings {
    const rows = this.db.prepare("SELECT key, value FROM settings").all() as Array<{ key: string; value: string }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      language: (map.get("language") as "en" | "ar") || "en",
      theme: (map.get("theme") as "light" | "dark") || "light",
      reviewerMode: (map.get("reviewerMode") as AppSettings["reviewerMode"]) || "balanced",
      globalGuardrails:
        map.get("globalGuardrails") ||
        "Never send external emails, spend money, delete production data, or publish changes without explicit user approval. Never expose raw passwords or 2FA codes in chat.",
      aspServerEnabled: map.get("aspServerEnabled") !== "false",
      protocolPreference: (map.get("protocolPreference") as AppSettings["protocolPreference"]) || "dual",
      aspPort: Number(map.get("aspPort") || 43110),
      aspToken: map.get("aspToken") || "dabot-asp-local-token",
      defaultTimeoutSeconds: Number(map.get("defaultTimeoutSeconds") || 60),
      defaultRateLimitPerMinute: Number(map.get("defaultRateLimitPerMinute") || 20),
      defaultReasoningEffort: (map.get("defaultReasoningEffort") as ReasoningEffort) || "medium",
      proactiveGlobalEnabled: map.get("proactiveGlobalEnabled") !== "false",
      hostComputerUsePolicy: (map.get("hostComputerUsePolicy") as AppSettings["hostComputerUsePolicy"]) || "balanced",
      groupChatProactive: map.get("groupChatProactive") !== "false",
      groupDiscussionRounds: Math.min(4, Math.max(1, Number(map.get("groupDiscussionRounds") || 2))),
      toolPermissionMode: (map.get("toolPermissionMode") as AppSettings["toolPermissionMode"]) || "ask_all",
      permissionTimeoutSeconds: Number(map.get("permissionTimeoutSeconds") || 300),
      userName: map.get("userName") || "",
      userEmail: map.get("userEmail") || "",
      onboardingCompleted: map.get("onboardingCompleted") === "true",
      activeCompanyId: map.get("activeCompanyId") || "",
    };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const stmt = this.db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    );
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) {
        stmt.run(k, String(v));
      }
    }
    return this.getSettings();
  }
}
