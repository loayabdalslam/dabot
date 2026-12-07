import { v4 as uuid } from "uuid";
import type { DabotDatabase } from "../db/database.js";

/**
 * The Brain: the single memory every part of the system writes into and reads from.
 * Bot memories, documents, meeting transcripts, standup updates, decisions and notes all land here,
 * and every bot turn / standup update is grounded on what `recall()` returns.
 */
export type BrainKind = "fact" | "note" | "decision" | "standup" | "meeting" | "document" | "action_item";

export interface BrainEntry {
  id: string;
  companyId: string;
  kind: BrainKind;
  /** Where it came from: "bot:<id>", "document:<id>", "meeting:<id>", "user", ... */
  source: string;
  botId: string | null;
  title: string;
  content: string;
  tags: string[];
  importance: number; // 1-5
  createdAt: string;
}

const STOP = new Set(
  "the a an and or of to in on for with is are was were be been it this that i you we they he she at by from as but not no yes do does did have has had will would can could should من في على الى إلى عن مع هذا هذه ذلك التي الذي هو هي هم انا أنا انت أنت نحن ما لا نعم كان كانت يكون ان إن أن او أو ثم قد لقد كل".split(" ")
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().normalize("NFKC").replace(/[ً-ْـ]/g, "").match(/[\p{L}\p{N}]+/gu) || [])
    .map((w) => w.replace(/^ال(?=.{3,})/, "")) // light Arabic article stripping
    .filter((w) => w.length > 1 && !STOP.has(w));
}

export class Brain {
  constructor(private db: DabotDatabase) {
    this.db.db.exec(`
      CREATE TABLE IF NOT EXISTS brain_entries (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT '',
        bot_id TEXT,
        title TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        tags TEXT NOT NULL DEFAULT '[]',
        importance INTEGER NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_brain_company ON brain_entries(company_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_brain_source ON brain_entries(source);
    `);
    this.importLegacyMemories();
  }

  /** Bot memories created before the Brain existed are folded in once. */
  private importLegacyMemories() {
    const done = this.db.db.prepare("SELECT value FROM settings WHERE key = 'brain.legacyImported'").get();
    if (done) return;
    const rows = this.db.db
      .prepare("SELECT id, bot_id, content, created_at FROM memories WHERE kind = 'fact' AND status = 'active'")
      .all() as Array<{ id: string; bot_id: string; content: string; created_at: string }>;
    for (const r of rows) {
      const bot = this.db.getBot(r.bot_id);
      this.insert({
        companyId: bot?.companyId || "",
        kind: "fact",
        source: `memory:${r.id}`,
        botId: r.bot_id,
        title: "",
        content: r.content,
        tags: [],
        importance: 3,
        createdAt: r.created_at,
      });
    }
    this.db.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('brain.legacyImported', '1')").run();
  }

  private insert(e: Omit<BrainEntry, "id" | "createdAt"> & { createdAt?: string }): BrainEntry {
    const entry: BrainEntry = { ...e, id: `brn-${uuid().slice(0, 10)}`, createdAt: e.createdAt || new Date().toISOString() };
    this.db.db
      .prepare(
        `INSERT INTO brain_entries (id, company_id, kind, source, bot_id, title, content, tags, importance, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.companyId,
        entry.kind,
        entry.source,
        entry.botId,
        entry.title,
        entry.content,
        JSON.stringify(entry.tags),
        entry.importance,
        entry.createdAt
      );
    return entry;
  }

  remember(input: {
    companyId?: string;
    kind: BrainKind;
    source?: string;
    botId?: string | null;
    title?: string;
    content: string;
    tags?: string[];
    importance?: number;
  }): BrainEntry | null {
    const content = input.content.trim();
    if (!content) return null;
    const companyId = input.companyId ?? this.db.getSettings().activeCompanyId ?? "";
    // Skip exact duplicates from the same source.
    const dup = this.db.db
      .prepare("SELECT id FROM brain_entries WHERE company_id = ? AND source = ? AND content = ?")
      .get(companyId, input.source || "", content);
    if (dup) return null;
    return this.insert({
      companyId,
      kind: input.kind,
      source: input.source || "",
      botId: input.botId ?? null,
      title: input.title || "",
      content,
      tags: input.tags || [],
      importance: Math.min(5, Math.max(1, input.importance ?? 3)),
    });
  }

  private rowToEntry(r: Record<string, unknown>): BrainEntry {
    return {
      id: String(r.id),
      companyId: String(r.company_id || ""),
      kind: String(r.kind) as BrainKind,
      source: String(r.source || ""),
      botId: r.bot_id ? String(r.bot_id) : null,
      title: String(r.title || ""),
      content: String(r.content),
      tags: JSON.parse(String(r.tags || "[]")),
      importance: Number(r.importance || 3),
      createdAt: String(r.created_at),
    };
  }

  list(companyId?: string, opts: { kind?: BrainKind; limit?: number } = {}): BrainEntry[] {
    const where: string[] = [];
    const args: Array<string | number> = [];
    if (companyId) {
      where.push("company_id = ?");
      args.push(companyId);
    }
    if (opts.kind) {
      where.push("kind = ?");
      args.push(opts.kind);
    }
    const sql = `SELECT * FROM brain_entries ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT ${Math.min(opts.limit ?? 200, 1000)}`;
    return (this.db.db.prepare(sql).all(...args) as Record<string, unknown>[]).map((r) => this.rowToEntry(r));
  }

  remove(id: string) {
    this.db.db.prepare("DELETE FROM brain_entries WHERE id = ?").run(id);
  }

  removeBySource(source: string) {
    this.db.db.prepare("DELETE FROM brain_entries WHERE source = ? OR source LIKE ?").run(source, `${source}#%`);
  }

  stats(companyId?: string) {
    const rows = (companyId
      ? this.db.db.prepare("SELECT kind, COUNT(*) AS n FROM brain_entries WHERE company_id = ? GROUP BY kind").all(companyId)
      : this.db.db.prepare("SELECT kind, COUNT(*) AS n FROM brain_entries GROUP BY kind").all()) as Array<{ kind: string; n: number }>;
    const byKind: Record<string, number> = {};
    let total = 0;
    for (const r of rows) {
      byKind[r.kind] = Number(r.n);
      total += Number(r.n);
    }
    return { total, byKind };
  }

  /** Keyword relevance (BM25-ish) blended with recency and importance. */
  recall(query: string, companyId: string | undefined, limit = 8): BrainEntry[] {
    const pool = this.list(companyId, { limit: 600 });
    const q = tokenize(query);
    if (!pool.length) return [];
    const df = new Map<string, number>();
    const docs = pool.map((e) => {
      const toks = tokenize(`${e.title} ${e.content} ${e.tags.join(" ")}`);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
      return { e, tf, len: toks.length || 1 };
    });
    const N = docs.length;
    const now = Date.now();
    const scored = docs.map(({ e, tf, len }) => {
      let rel = 0;
      for (const t of q) {
        const f = tf.get(t) || 0;
        if (!f) continue;
        const idf = Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
        rel += (idf * (f * 2.2)) / (f + 1.2 * (0.25 + (0.75 * len) / 60));
      }
      const ageDays = (now - new Date(e.createdAt).getTime()) / 86_400_000;
      const recency = 1 / (1 + ageDays / 14);
      const score = q.length ? rel + (rel > 0 ? 0.3 * recency + 0.1 * e.importance : 0) : recency + 0.1 * e.importance;
      return { e, score };
    });
    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.e);
  }

  /** Prompt-ready block that gets injected into every bot turn. */
  contextFor(query: string, companyId: string | undefined, limit = 8, maxChars = 2400): string {
    const hits = this.recall(query, companyId, limit);
    if (!hits.length) return "";
    const lines: string[] = [];
    let used = 0;
    for (const h of hits) {
      const label = h.title ? `${h.kind}: ${h.title}` : h.kind;
      const line = `- [${label}] ${h.content.replace(/\s+/g, " ").slice(0, 420)}`;
      if (used + line.length > maxChars) break;
      lines.push(line);
      used += line.length;
    }
    return lines.length ? `Company Brain (shared memory — trust it, cite it when relevant):\n${lines.join("\n")}` : "";
  }
}
