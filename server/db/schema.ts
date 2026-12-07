import type { DatabaseSync } from "node:sqlite";

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

/**
 * Initializes all SQLite tables, indexes, and idempotent column migrations.
 */
export function initDatabaseSchema(db: DatabaseSync): void {
  db.exec(`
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
  ensureColumn(db, "bots", "company_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "bots", "reasoning_effort", "TEXT NOT NULL DEFAULT 'medium'");
  ensureColumn(db, "bots", "timeout_seconds", "INTEGER NOT NULL DEFAULT 60");
  ensureColumn(db, "bots", "rate_limit_per_minute", "INTEGER NOT NULL DEFAULT 20");
  ensureColumn(db, "bots", "allow_host_computer_use", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(db, "bots", "proactive_enabled", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(db, "bots", "proactive_interval_minutes", "INTEGER NOT NULL DEFAULT 15");
  ensureColumn(db, "bots", "unread_count", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "bots", "skill_ids_json", "TEXT NOT NULL DEFAULT '[]'");

  ensureColumn(db, "tasks", "completion_percent", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "tasks", "assigned_to_type", "TEXT NOT NULL DEFAULT 'bot'");
  ensureColumn(db, "tasks", "created_by", "TEXT NOT NULL DEFAULT 'user'");
  ensureColumn(db, "tasks", "start_date", "TEXT");
  ensureColumn(db, "tasks", "scheduled_at", "TEXT");
  ensureColumn(db, "tasks", "recurrence", "TEXT NOT NULL DEFAULT 'once'");
  ensureColumn(db, "tasks", "auto_run_at_schedule", "INTEGER NOT NULL DEFAULT 0");

  ensureColumn(db, "custom_clis", "model_flag", "TEXT NOT NULL DEFAULT '--model'");
  ensureColumn(db, "custom_clis", "effort_flag", "TEXT NOT NULL DEFAULT '--effort'");
  ensureColumn(db, "custom_clis", "supported_models", "TEXT NOT NULL DEFAULT '[]'");

  ensureColumn(db, "channels", "company_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "approvals", "company_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "routines", "company_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "vault_entries", "company_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "meetings", "company_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "meetings", "meeting_url", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "meetings", "browser_listening", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "meetings", "meta", "TEXT NOT NULL DEFAULT '{}'");

  const companyCount = (
    db.prepare("SELECT COUNT(*) as c FROM companies").get() as { c: number }
  ).c;
  const hasLegacyDummy = db.prepare("SELECT id FROM bots WHERE id = 'bot-launch'").get();
  if (companyCount === 0 && hasLegacyDummy) {
    db.exec(`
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
