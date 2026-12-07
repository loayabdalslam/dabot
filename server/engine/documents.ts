import fs from "node:fs";
import path from "node:path";
import { v4 as uuid } from "uuid";
import type { DabotDatabase } from "../db/database.js";
import type { Brain } from "./brain.js";

export interface DocumentItem {
  id: string;
  companyId: string;
  name: string;
  mime: string;
  size: number;
  /** Number of Brain chunks created from this file (0 = stored but not readable as text). */
  chunks: number;
  indexed: boolean;
  preview: string;
  createdAt: string;
}

const TEXT_EXT = new Set([
  ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".yaml", ".yml", ".xml", ".html", ".htm", ".log",
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".py", ".java", ".go", ".rs", ".c", ".cpp", ".cs", ".sql", ".sh", ".ini", ".toml", ".rtf",
]);
const MAX_BYTES = 8 * 1024 * 1024;

function safeName(name: string) {
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 120) || "file";
}

function chunkText(text: string, size = 900): string[] {
  const paras = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const out: string[] = [];
  let cur = "";
  for (const p of paras) {
    const part = p.trim();
    if (!part) continue;
    if (cur && cur.length + part.length + 2 > size) {
      out.push(cur);
      cur = "";
    }
    if (part.length > size) {
      for (let i = 0; i < part.length; i += size) out.push(part.slice(i, i + size));
    } else {
      cur = cur ? `${cur}\n\n${part}` : part;
    }
  }
  if (cur) out.push(cur);
  return out.slice(0, 250);
}

export class DocumentStore {
  readonly dir: string;

  constructor(private db: DabotDatabase, private brain: Brain) {
    this.dir = path.join(db.dataDir, "documents");
    fs.mkdirSync(this.dir, { recursive: true });
    this.db.db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        mime TEXT NOT NULL DEFAULT '',
        size INTEGER NOT NULL DEFAULT 0,
        file_name TEXT NOT NULL,
        chunks INTEGER NOT NULL DEFAULT 0,
        preview TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
    `);
  }

  private row(r: Record<string, unknown>): DocumentItem {
    return {
      id: String(r.id),
      companyId: String(r.company_id || ""),
      name: String(r.name),
      mime: String(r.mime || ""),
      size: Number(r.size || 0),
      chunks: Number(r.chunks || 0),
      indexed: Number(r.chunks || 0) > 0,
      preview: String(r.preview || ""),
      createdAt: String(r.created_at),
    };
  }

  list(companyId?: string): DocumentItem[] {
    const rows = (companyId
      ? this.db.db.prepare("SELECT * FROM documents WHERE company_id = ? ORDER BY created_at DESC").all(companyId)
      : this.db.db.prepare("SELECT * FROM documents ORDER BY created_at DESC").all()) as Record<string, unknown>[];
    return rows.map((r) => this.row(r));
  }

  get(id: string): (DocumentItem & { filePath: string }) | null {
    const r = this.db.db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return { ...this.row(r), filePath: path.join(this.dir, String(r.file_name)) };
  }

  add(input: { companyId: string; name: string; mime?: string; data: Buffer }): DocumentItem {
    if (input.data.length > MAX_BYTES) throw new Error(`File is larger than ${MAX_BYTES / 1024 / 1024} MB`);
    const id = `doc-${uuid().slice(0, 8)}`;
    const name = safeName(input.name);
    const fileName = `${id}-${name}`;
    fs.writeFileSync(path.join(this.dir, fileName), input.data);

    const ext = path.extname(name).toLowerCase();
    const looksText = TEXT_EXT.has(ext) || /^text\//.test(input.mime || "") || /json|xml/.test(input.mime || "");
    let text = "";
    if (looksText) {
      text = input.data.toString("utf8");
      if (ext === ".html" || ext === ".htm") text = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
      if (text.includes("\u0000")) text = ""; // binary after all
    }
    const chunks = text.trim() ? chunkText(text) : [];
    const createdAt = new Date().toISOString();
    this.db.db
      .prepare("INSERT INTO documents (id, company_id, name, mime, size, file_name, chunks, preview, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, input.companyId, name, input.mime || "", input.data.length, fileName, chunks.length, text.trim().slice(0, 600), createdAt);

    chunks.forEach((c, i) =>
      this.brain.remember({
        companyId: input.companyId,
        kind: "document",
        source: `document:${id}#${i}`,
        title: `${name} (${i + 1}/${chunks.length})`,
        content: c,
        tags: [name],
        importance: 3,
      })
    );
    if (chunks.length) {
      this.brain.remember({
        companyId: input.companyId,
        kind: "note",
        source: `document:${id}`,
        title: "Document added",
        content: `The document "${name}" was added to the Documents area (${chunks.length} readable sections).`,
        importance: 2,
      });
    }
    return this.get(id)!;
  }

  readText(id: string, maxChars = 60000): string | null {
    const d = this.get(id);
    if (!d || !d.indexed) return null;
    return fs.readFileSync(d.filePath, "utf8").slice(0, maxChars);
  }

  remove(id: string) {
    const d = this.get(id);
    if (!d) return;
    try {
      fs.unlinkSync(d.filePath);
    } catch {
      /* already gone */
    }
    this.db.db.prepare("DELETE FROM documents WHERE id = ?").run(id);
    this.brain.removeBySource(`document:${id}`);
  }
}
