import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Eye,
  Globe,
  MousePointerClick,
  Radio,
  RefreshCw,
  Send,
  Terminal,
} from "lucide-react";
import { api, connectWebSocket } from "../lib/api";
import type { Bot } from "../types/dabot";

interface EgoActionItem {
  id: string;
  botId: string;
  action: string;
  detail: string;
  url?: string;
  timestamp: string;
}

interface EgoLiteViewProps {
  language: "en" | "ar";
  bots: Bot[];
}

export const EgoLiteView: React.FC<EgoLiteViewProps> = ({ language, bots }) => {
  const isAr = language === "ar";
  const [selectedBotId, setSelectedBotId] = useState<string>(bots[0]?.id || "shared");
  const [available, setAvailable] = useState<boolean>(true);
  const [binaryPath, setBinaryPath] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("https://example.com");
  const [typeInput, setTypeInput] = useState("");
  const [frame, setFrame] = useState<{ url: string; title: string; imageDataUrl: string; textPreview?: string; engine?: string } | null>(
    null
  );
  const [actions, setActions] = useState<EgoActionItem[]>([]);
  const [snapshotText, setSnapshotText] = useState<string | null>(null);
  const [liveSync, setLiveSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const st = await api.egoLiteStatus();
      setAvailable(st.available);
      setBinaryPath(st.binaryPath);
      setActions(st.recentActions || []);
    } catch {
      // ignore
    }
  }, []);

  const refreshFrame = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const f = await api.getEgoLiteFrame(selectedBotId);
      setFrame(f);
      if (f.url && f.url !== "about:blank") setUrlInput(f.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [selectedBotId]);

  useEffect(() => {
    void loadStatus();
    void refreshFrame();
  }, [loadStatus, refreshFrame]);

  // Listen to real-time WebSocket updates from bots operating Ego Lite
  useEffect(() => {
    const ws = connectWebSocket((event, payload) => {
      if (event === "ego.frame") {
        const p = payload as { botId: string; url: string; title: string; imageDataUrl: string; textPreview?: string; engine?: string };
        if (p.botId === selectedBotId) {
          setFrame({ url: p.url, title: p.title, imageDataUrl: p.imageDataUrl, textPreview: p.textPreview, engine: p.engine });
          if (p.url && p.url !== "about:blank") setUrlInput(p.url);
        }
      } else if (event === "ego.action") {
        const a = payload as EgoActionItem;
        setActions((prev) => [a, ...prev.filter((x) => x.id !== a.id)].slice(0, 40));
      }
    });
    return () => ws.close();
  }, [selectedBotId]);

  // Periodic live-preview refresh while Live Sync is enabled
  useEffect(() => {
    if (!liveSync) return;
    const id = setInterval(() => {
      if (!busy) void refreshFrame();
    }, 3500);
    return () => clearInterval(id);
  }, [liveSync, busy, refreshFrame]);

  const handleNavigate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const f = await api.egoLiteNavigate(selectedBotId, urlInput.trim());
      setFrame(f);
      if (f.url) setUrlInput(f.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImageClick = async (e: React.MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1280;
    const y = ((e.clientY - rect.top) / rect.height) * 800;
    setBusy(true);
    setError(null);
    try {
      const f = await api.egoLiteClick(selectedBotId, { x, y });
      setFrame(f);
      if (f.url) setUrlInput(f.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typeInput.trim()) return;
    setBusy(true);
    try {
      const f = await api.egoLiteType(selectedBotId, typeInput, true);
      setFrame(f);
      setTypeInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSnapshot = async () => {
    setBusy(true);
    try {
      const res = await api.egoLiteSnapshot(selectedBotId);
      setSnapshotText(res.snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const selectedBot = bots.find((b) => b.id === selectedBotId);

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex flex-1 overflow-hidden bg-[var(--bg-canvas)]">
      {/* Main Live Browser Stage */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="outbox-gradient-bg flex h-9 w-9 items-center justify-center rounded-xl text-white">
              <Globe className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-bold">
                <span>Ego Lite Agentic Browser</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                    available
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  <Radio className={`h-2.5 w-2.5 ${liveSync && available ? "animate-pulse" : ""}`} />
                  {available ? (isAr ? "متصل مباشر" : "Live Connected") : "Playwright Fallback"}
                </span>
              </div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                {binaryPath
                  ? binaryPath
                  : isAr
                  ? "أي مهمة متصفح من البوتات بتتنفذ هنا مع لايف بريفيو"
                  : "All bot browser tasks route through Ego Lite with live preview"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedBotId}
              onChange={(e) => setSelectedBotId(e.target.value)}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium outline-none"
            >
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.category})
                </option>
              ))}
              <option value="shared">{isAr ? "مساحة مشتركة (Shared)" : "Shared Ego Space"}</option>
            </select>

            <button
              type="button"
              onClick={() => setLiveSync((v) => !v)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                liveSync
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{liveSync ? (isAr ? "بث مباشر ON" : "Live Sync ON") : isAr ? "بث مباشر OFF" : "Live Sync OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSnapshot()}
              disabled={busy}
              className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Snapshot</span>
            </button>
          </div>
        </div>

        {/* Browser Address Bar */}
        <form
          onSubmit={(e) => void handleNavigate(e)}
          dir="ltr"
          className="flex items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-2.5"
        >
          <button
            type="button"
            onClick={() => void refreshFrame()}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]"
            title="Refresh live frame"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
          </button>
          <input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://..."
            className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-1.5 font-mono text-xs outline-none focus:border-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
          >
            Go
          </button>
        </form>

        {/* Live Preview Viewport */}
        <div className="flex flex-1 flex-col overflow-hidden p-4">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-sm">
            {frame?.imageDataUrl ? (
              <img
                src={frame.imageDataUrl}
                alt={frame.title || "Ego Lite Live Preview"}
                onClick={(e) => void handleImageClick(e)}
                className="max-h-full max-w-full cursor-crosshair object-contain"
                title={isAr ? "اضغط في أي مكان للتفاعل المباشر مع Ego Lite" : "Click anywhere to interact directly with Ego Lite"}
              />
            ) : frame && (frame.textPreview || (frame.url && frame.url !== "about:blank")) ? (
              <div className="flex h-full w-full flex-col gap-3 overflow-y-auto p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-bold">{frame.title || "Ego Lite Page"}</div>
                    <div dir="ltr" className="font-mono text-xs text-[var(--text-secondary)]">
                      {frame.url}
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Ego Lite Live DOM
                  </span>
                </div>
                {frame.textPreview && (
                  <div
                    dir="auto"
                    className="flex-1 overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-xs leading-relaxed whitespace-pre-wrap"
                  >
                    {frame.textPreview}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 p-8 text-center text-xs text-[var(--text-secondary)]">
                <Globe className="h-8 w-8 opacity-40" />
                <div>
                  {busy
                    ? isAr
                      ? "جاري الاتصال بمتصفح Ego Lite..."
                      : "Connecting to Ego Lite browser..."
                    : isAr
                    ? "أدخل أي رابط أو اطلب من البوت فتح موقع لتظهر المعاينة الحية هنا."
                    : "Enter a URL above or ask a Bot to browse to see the live Ego Lite preview here."}
                </div>
              </div>
            )}

            {frame?.title && (
              <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-[11px] text-white backdrop-blur-xs">
                <MousePointerClick className="h-3 w-3 text-cyan-300" />
                <span className="max-w-[280px] truncate">{frame.title}</span>
              </div>
            )}
          </div>

          {/* Bottom Quick Controls */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <form onSubmit={(e) => void handleType(e)} className="flex flex-1 items-center gap-2">
              <input
                value={typeInput}
                onChange={(e) => setTypeInput(e.target.value)}
                placeholder={isAr ? "اكتب نصاً لإرساله للمتصفح واضغط Enter..." : "Type text into active Ego Lite field & press Enter..."}
                className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
              >
                <Send className="h-3 w-3" />
                <span>{isAr ? "إرسال" : "Send"}</span>
              </button>
            </form>

            <button
              type="button"
              onClick={() => void api.egoLiteScroll(selectedBotId, -450).then(setFrame)}
              className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              <span>Up</span>
            </button>
            <button
              type="button"
              onClick={() => void api.egoLiteScroll(selectedBotId, 450).then(setFrame)}
              className="flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Down</span>
            </button>
          </div>

          {snapshotText !== null && (
            <div className="mt-3 max-h-40 overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] whitespace-pre-wrap">
              <div className="mb-1 flex items-center justify-between font-sans text-xs font-semibold">
                <span>Ego Lite Semantic Snapshot</span>
                <button type="button" onClick={() => setSnapshotText(null)} className="text-[var(--text-secondary)]">
                  Close
                </button>
              </div>
              {snapshotText || "(empty snapshot)"}
            </div>
          )}
        </div>
      </div>

      {/* Right Panel: Live Agent Browser Actions Feed */}
      <aside className="hidden w-76 shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:flex">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Activity className="h-3.5 w-3.5 text-emerald-600" />
            <span>{isAr ? "تحركات البوتات المباشرة" : "Live Browser Activity"}</span>
          </div>
          {selectedBot && (
            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
              {selectedBot.name}
            </span>
          )}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {actions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] p-4 text-center text-[11px] text-[var(--text-secondary)]">
              {isAr
                ? "ستظهر هنا كل خطوة ينفذها أي بوت داخل Ego Lite لحظة بلحظة."
                : "Every navigation, click, type, and read executed by bots in Ego Lite will stream here."}
            </div>
          ) : (
            actions.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-[var(--text-primary)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--bg-surface)]">
                    {a.action}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    {new Date(a.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <div className="mt-1 font-medium">{a.detail}</div>
                {a.url && <div className="mt-0.5 truncate font-mono text-[10px] text-[var(--text-secondary)]">{a.url}</div>}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
