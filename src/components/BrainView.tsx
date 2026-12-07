import React, { useCallback, useEffect, useState } from "react";
import { Brain as BrainIcon, Plus, Search, Trash2 } from "lucide-react";
import { api, subscribeEvents } from "../lib/api";
import type { BrainEntry, BrainKind } from "../types/dabot";

const KINDS: BrainKind[] = ["fact", "note", "decision", "standup", "meeting", "document"];
const COLORS: Record<string, string> = {
  fact: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  note: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  decision: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  standup: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  meeting: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  document: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

export const BrainView: React.FC<{ language: "en" | "ar" }> = ({ language }) => {
  const isAr = language === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const [entries, setEntries] = useState<BrainEntry[]>([]);
  const [stats, setStats] = useState<{ total: number; byKind: Record<string, number> }>({ total: 0, byKind: {} });
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [note, setNote] = useState("");
  const [noteKind, setNoteKind] = useState<"note" | "fact" | "decision">("note");

  const load = useCallback(() => {
    void api.getBrain(q, kind).then((r) => {
      setEntries(r.entries);
      setStats(r.stats);
    });
  }, [q, kind]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => subscribeEvents((ev) => ev === "brain.updated" && load()), [load]);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-8" dir={isAr ? "rtl" : "ltr"}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <BrainIcon className="h-4 w-4" />
            {tr("One Brain for the whole system", "Brain واحد للنظام كله")}
          </div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{tr("Everything the team knows.", "كل ما يعرفه الفريق.")}</h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            {tr(
              "Bot memories, documents, meeting transcripts, standup updates and your own notes all flow in here, and every bot answer is grounded on it.",
              "ذاكرة البوتات والمستندات ونصوص الاجتماعات وتحديثات الاستاند أب وملاحظاتك كلها تصب هنا، وكل رد من أي بوت يعتمد عليها."
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <button type="button" onClick={() => setKind("")} className={`rounded-full border px-3 py-1 ${kind === "" ? "border-emerald-600 bg-emerald-500/10" : "border-[var(--border-hairline)]"}`}>
            {tr("All", "الكل")} · {stats.total}
          </button>
          {KINDS.map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`rounded-full border px-3 py-1 ${kind === k ? "border-emerald-600 bg-emerald-500/10" : "border-[var(--border-hairline)]"}`}>
              {k} · {stats.byKind[k] || 0}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2">
          <Search className="h-4 w-4 text-[var(--text-secondary)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} dir="auto" placeholder={tr("Ask the Brain… (search)", "اسأل الـ Brain… (بحث)")} className="flex-1 bg-transparent text-sm outline-none" />
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} dir="auto" rows={2} placeholder={tr("Teach the Brain something: a fact, decision or note…", "علّم الـ Brain شيئًا: حقيقة أو قرار أو ملاحظة…")} className="w-full resize-none bg-transparent text-sm outline-none" />
          <div className="mt-2 flex items-center gap-2">
            <select value={noteKind} onChange={(e) => setNoteKind(e.target.value as typeof noteKind)} className="rounded-md border border-[var(--border-hairline)] bg-transparent px-2 py-1 text-xs">
              <option value="note">note</option>
              <option value="fact">fact</option>
              <option value="decision">decision</option>
            </select>
            <button
              type="button"
              disabled={!note.trim()}
              onClick={async () => {
                await api.addBrain({ content: note, kind: noteKind });
                setNote("");
                load();
              }}
              className="ms-auto flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {tr("Save to Brain", "احفظ في الـ Brain")}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {entries.length === 0 && <p className="text-sm text-[var(--text-secondary)]">{tr("Nothing here yet.", "لا شيء هنا بعد.")}</p>}
          {entries.map((e) => (
            <div key={e.id} className="group rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
              <div className="mb-1 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                <span className={`rounded-full px-2 py-0.5 font-medium ${COLORS[e.kind] || ""}`}>{e.kind}</span>
                {e.title && <span className="truncate font-medium text-[var(--text-primary,inherit)]">{e.title}</span>}
                <span className="ms-auto">{new Date(e.createdAt).toLocaleString()}</span>
                <button type="button" onClick={async () => { await api.deleteBrain(e.id); load(); }} className="text-red-500 opacity-0 group-hover:opacity-100">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div dir="auto" className="line-clamp-4 whitespace-pre-wrap text-sm">{e.content}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
