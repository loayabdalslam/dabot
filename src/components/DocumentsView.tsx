import React, { useCallback, useEffect, useRef, useState } from "react";
import { Brain, Download, FileText, Trash2, Upload } from "lucide-react";
import { api, resolveUrl, subscribeEvents } from "../lib/api";
import type { DocumentItem } from "../types/dabot";

const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export const DocumentsView: React.FC<{ language: "en" | "ar" }> = ({ language }) => {
  const isAr = language === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ doc: DocumentItem; text: string } | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  const load = useCallback(() => void api.listDocuments().then(setDocs).catch((e) => setError(String(e))), []);
  useEffect(() => {
    load();
    return subscribeEvents((ev) => ev === "documents.updated" && load());
  }, [load]);

  const upload = async (files: FileList | File[]) => {
    setBusy(true);
    setError("");
    try {
      for (const f of Array.from(files)) {
        if (f.size > 8 * 1024 * 1024) {
          setError(tr(`${f.name} is larger than 8 MB.`, `${f.name} أكبر من 8 ميجابايت.`));
          continue;
        }
        const buf = new Uint8Array(await f.arrayBuffer());
        let bin = "";
        for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        await api.uploadDocument({ name: f.name, mime: f.type, dataBase64: btoa(bin) });
      }
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message.slice(0, 200) : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-8" dir={isAr ? "rtl" : "ltr"}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <div className="text-xs font-medium text-[var(--text-secondary)]">{tr("Documents area · feeds the Brain", "منطقة المستندات · تغذّي الـ Brain")}</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{tr("Files your team can read.", "ملفات يقرؤها فريقك.")}</h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            {tr(
              "Drop text, Markdown, CSV, JSON, code or HTML files. They are split into sections and saved to the shared Brain, so every bot and every standup can use them. PDF/Word files are stored but not read yet.",
              "ارفع ملفات نصية أو Markdown أو CSV أو JSON أو كود أو HTML. تُقسَّم وتُحفظ في الـ Brain المشترك فيستفيد منها كل بوت وكل اجتماع. ملفات PDF وWord تُخزَّن لكن لا تُقرأ بعد."
            )}
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            if (e.dataTransfer.files.length) void upload(e.dataTransfer.files);
          }}
          onClick={() => input.current?.click()}
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center ${drag ? "border-emerald-500 bg-emerald-500/5" : "border-[var(--border-hairline)]"}`}
        >
          <Upload className="h-7 w-7 text-[var(--text-secondary)]" />
          <div className="text-sm font-medium">{busy ? tr("Uploading…", "جارٍ الرفع…") : tr("Drop files here or click to choose", "اسحب الملفات هنا أو اضغط للاختيار")}</div>
          <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && void upload(e.target.files)} />
        </div>
        {error && <div className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600">{error}</div>}

        <div className="space-y-2">
          {docs.length === 0 && <p className="text-sm text-[var(--text-secondary)]">{tr("No documents yet.", "لا توجد مستندات بعد.")}</p>}
          {docs.map((d) => (
            <div key={d.id} className="flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
              <FileText className="h-5 w-5 shrink-0 text-[var(--text-secondary)]" />
              <button
                type="button"
                className="min-w-0 flex-1 text-start"
                onClick={async () => {
                  if (!d.indexed) return;
                  const r = await api.getDocumentText(d.id);
                  setOpen({ doc: d, text: r.text });
                }}
              >
                <div className="truncate text-sm font-medium">{d.name}</div>
                <div className="truncate text-[11px] text-[var(--text-secondary)]">
                  {fmtSize(d.size)} · {new Date(d.createdAt).toLocaleString()}
                </div>
              </button>
              <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${d.indexed ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"}`}>
                <Brain className="h-3 w-3" />
                {d.indexed ? tr(`${d.chunks} in Brain`, `${d.chunks} في الـ Brain`) : tr("stored only", "مخزَّن فقط")}
              </span>
              <a href={resolveUrl(`/api/documents/${d.id}/download`)} className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary,inherit)]" title={tr("Download", "تنزيل")}>
                <Download className="h-4 w-4" />
              </a>
              <button
                type="button"
                title={tr("Delete (also removes it from the Brain)", "حذف (ويُزال من الـ Brain)")}
                onClick={async () => {
                  if (!confirm(tr(`Delete ${d.name}? Its Brain entries are removed too.`, `حذف ${d.name}؟ ستُحذف مدخلاتها من الـ Brain أيضًا.`))) return;
                  await api.deleteDocument(d.id);
                  load();
                }}
                className="p-1.5 text-red-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {open && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="mb-2 flex items-center justify-between text-sm font-semibold">
              {open.doc.name}
              <button type="button" className="text-xs font-normal text-[var(--text-secondary)]" onClick={() => setOpen(null)}>
                {tr("Close", "إغلاق")}
              </button>
            </div>
            <pre dir="auto" className="max-h-96 overflow-auto whitespace-pre-wrap text-xs">{open.text}</pre>
          </div>
        )}
      </div>
    </div>
  );
};
