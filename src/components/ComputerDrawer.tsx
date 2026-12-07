import React, { useEffect, useState } from "react";
import {
  Brain,
  Clock,
  FileText,
  FolderOpen,
  Globe,
  Hand,
  Play,
  Plus,
  RefreshCw,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { translations } from "../i18n/translations";
import type { Bot, MemoryItem, Routine, TaughtWorkflow } from "../types/dabot";

interface ComputerDrawerProps {
  language: "en" | "ar";
  bot: Bot;
  onClose: () => void;
  onUpdateBot: (id: string, patch: Partial<Bot>) => Promise<void>;
}

type DrawerTab = "browser" | "terminal" | "files" | "teach" | "routines";

export const ComputerDrawer: React.FC<ComputerDrawerProps> = ({
  language,
  bot,
  onClose,
  onUpdateBot,
}) => {
  const t = translations[language];
  const [tab, setTab] = useState<DrawerTab>("browser");

  // Browser state
  const [urlInput, setUrlInput] = useState("https://example.com");
  const [typeInput, setTypeInput] = useState("");
  const [frame, setFrame] = useState<{
    url: string;
    title: string;
    imageDataUrl: string;
    textPreview?: string;
    engine?: string;
    recording: boolean;
  } | null>(null);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [browserError, setBrowserError] = useState<string | null>(null);

  // Terminal state
  const [cmdInput, setCmdInput] = useState("");
  const [termLogs, setTermLogs] = useState<Array<{ cmd: string; out: string; code: number }>>([]);
  const [termBusy, setTermBusy] = useState(false);

  // Files state
  const [files, setFiles] = useState<Array<{ name: string; relPath: string; isDirectory: boolean; size: number }>>([]);
  const [openFile, setOpenFile] = useState<{ path: string; content: string } | null>(null);
  const [newFileName, setNewFileName] = useState("");

  // Teach state
  const [workflows, setWorkflows] = useState<TaughtWorkflow[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [wfName, setWfName] = useState("Weekly Reporting");

  // Routines & Memory state
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [newRoutineName, setNewRoutineName] = useState("");
  const [newRoutineSchedule, setNewRoutineSchedule] = useState("Every hour");
  const [newMemoryText, setNewMemoryText] = useState("");

  const loadBrowser = async () => {
    setBrowserBusy(true);
    setBrowserError(null);
    try {
      const f = await api.getBrowserFrame(bot.id);
      setFrame(f);
      if (f.url && !f.url.startsWith("data:") && f.url !== "about:blank") {
        setUrlInput(f.url);
      }
    } catch (err) {
      setBrowserError(err instanceof Error ? err.message : String(err));
    } finally {
      setBrowserBusy(false);
    }
  };

  const loadFiles = async () => {
    try {
      setFiles(await api.listFiles(bot.id));
    } catch {
      setFiles([]);
    }
  };

  const loadTeachAndRoutines = async () => {
    try {
      const [wfs, rts, mems] = await Promise.all([
        api.getWorkflows(bot.id),
        api.getRoutines(bot.id),
        api.getMemories(bot.id),
      ]);
      setWorkflows(wfs);
      setRoutines(rts);
      setMemories(mems);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setOpenFile(null);
    setTermLogs([]);
    if (tab === "browser") void loadBrowser();
    if (tab === "files") void loadFiles();
    if (tab === "teach" || tab === "routines") void loadTeachAndRoutines();
  }, [bot.id, tab]);

  useEffect(() => {
    if (!recording) {
      setRecordSeconds(0);
      return;
    }
    const id = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  const handleNavigate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!urlInput.trim()) return;
    setBrowserBusy(true);
    setBrowserError(null);
    try {
      const f = await api.navigateBrowser(bot.id, urlInput.trim());
      setFrame(f);
    } catch (err) {
      setBrowserError(err instanceof Error ? err.message : String(err));
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleImageClick = async (e: React.MouseEvent<HTMLImageElement>) => {
    if (bot.computerControl !== "user") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1200;
    const y = ((e.clientY - rect.top) / rect.height) * 760;
    setBrowserBusy(true);
    try {
      const f = await api.clickBrowser(bot.id, x, y);
      setFrame(f);
      if (f.url && f.url !== "about:blank") setUrlInput(f.url);
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleTerminalRun = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = cmdInput.trim();
    if (!cmd || termBusy) return;
    setCmdInput("");
    setTermBusy(true);
    try {
      const res = await api.runTerminal(bot.id, cmd);
      setTermLogs((prev) => [
        ...prev,
        { cmd, out: res.stdout || res.stderr || "(done)", code: res.exitCode },
      ]);
      void loadFiles();
    } finally {
      setTermBusy(false);
    }
  };

  const toggleTeachRecording = async () => {
    if (!recording) {
      await api.startTeachRecording(bot.id);
      setRecording(true);
    } else {
      await api.stopTeachRecording(bot.id, {
        name: wfName.trim() || "Recorded Workflow",
        description: `Recorded on ${bot.name}'s computer`,
      });
      setRecording(false);
      await loadTeachAndRoutines();
    }
  };

  const formatTimer = (sec: number) =>
    `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

  return (
    <aside className="flex h-full w-[380px] xl:w-[420px] shrink-0 flex-col border-s border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
      {/* Header: Computer · You're in control */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <Globe className="h-4 w-4 shrink-0 text-[var(--text-primary)]" />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold leading-none">{t.computer}</div>
            <div className="mt-0.5 truncate text-[10.5px] text-[var(--text-secondary)]">
              {bot.computerControl === "user" ? t.youControl : t.botWorking}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={() =>
              void onUpdateBot(bot.id, {
                computerControl: bot.computerControl === "user" ? "bot" : "user",
              })
            }
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              bot.computerControl === "user"
                ? "bg-emerald-600 text-white"
                : "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <Hand className="h-3 w-3 shrink-0" />
            <span>{bot.computerControl === "user" ? t.handBack : t.takeControl}</span>
          </button>
          <button
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="grid shrink-0 grid-cols-5 gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5">
        <DrawerTabBtn active={tab === "browser"} onClick={() => setTab("browser")} icon={<Globe className="h-3.5 w-3.5" />} label="Browser" />
        <DrawerTabBtn active={tab === "terminal"} onClick={() => setTab("terminal")} icon={<TerminalIcon className="h-3.5 w-3.5" />} label="Terminal" />
        <DrawerTabBtn active={tab === "files"} onClick={() => setTab("files")} icon={<FolderOpen className="h-3.5 w-3.5" />} label="Files" />
        <DrawerTabBtn active={tab === "teach"} onClick={() => setTab("teach")} icon={<Video className="h-3.5 w-3.5" />} label="Teach" />
        <DrawerTabBtn active={tab === "routines"} onClick={() => setTab("routines")} icon={<Clock className="h-3.5 w-3.5" />} label="Jobs" />
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {tab === "browser" && (
          <div className="flex h-full flex-col gap-2.5">
            <form onSubmit={(e) => void handleNavigate(e)} dir="ltr" className="flex items-center gap-1.5">
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://..."
                dir="ltr"
                className="min-w-0 flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs outline-none focus:border-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={browserBusy}
                className="shrink-0 whitespace-nowrap rounded-full bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
              >
                Go
              </button>
              <button
                type="button"
                onClick={() => void loadBrowser()}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                title="Refresh snapshot"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${browserBusy ? "animate-spin" : ""}`} />
              </button>
            </form>

            {browserError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
                {browserError}
              </div>
            )}

            <div className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xs">
              {frame?.imageDataUrl ? (
                <img
                  src={frame.imageDataUrl}
                  alt="Bot computer browser"
                  onClick={(e) => void handleImageClick(e)}
                  className={`w-full select-none ${
                    bot.computerControl === "user" ? "cursor-crosshair" : "cursor-default"
                  }`}
                />
              ) : frame && (frame.textPreview || (frame.url && frame.url !== "about:blank")) ? (
                <div className="space-y-2 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{frame.title || "Ego Lite Page"}</span>
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      {frame.engine === "ego-lite" ? "Ego Lite Live" : "Browser Live"}
                    </span>
                  </div>
                  <div dir="ltr" className="truncate font-mono text-[10.5px] text-[var(--text-secondary)]">
                    {frame.url}
                  </div>
                  {frame.textPreview && (
                    <div
                      dir="auto"
                      className="max-h-48 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap"
                    >
                      {frame.textPreview}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-56 items-center justify-center text-xs text-[var(--text-secondary)]">
                  Loading Bot Computer browser…
                </div>
              )}
              {recording && (
                <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                  <span>Recording {formatTimer(recordSeconds)}</span>
                </div>
              )}
            </div>

            {bot.computerControl === "user" ? (
              <div className="flex items-center gap-1.5">
                <input
                  value={typeInput}
                  onChange={(e) => setTypeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && typeInput) {
                      void api.typeBrowser(bot.id, typeInput, true).then(setFrame);
                      setTypeInput("");
                    }
                  }}
                  placeholder="Type into focused browser input + Enter…"
                  className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs outline-none"
                />
                <button
                  onClick={() => void api.scrollBrowser(bot.id, 360).then(setFrame)}
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px]"
                >
                  Scroll ↓
                </button>
              </div>
            ) : (
              <p className="text-center text-[11px] text-[var(--text-secondary)]">
                Click <strong>Take control</strong> above to click, type, or sign into tools inside this isolated session.
              </p>
            )}
          </div>
        )}

        {tab === "terminal" && (
          <div className="flex h-full flex-col gap-2">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-[10.5px] text-[var(--text-secondary)]">
              cwd: {bot.workspaceDir}
            </div>
            <div className="flex-1 overflow-y-auto rounded-xl bg-[#0D0D0C] p-3 font-mono text-xs text-neutral-100">
              {termLogs.length === 0 && (
                <div className="text-neutral-500">
                  Run any PowerShell, Node, Python, or user CLI command in {bot.name}'s workspace.
                </div>
              )}
              {termLogs.map((entry, idx) => (
                <div key={idx} className="mb-3">
                  <div className="text-emerald-400">$ {entry.cmd}</div>
                  <pre className="mt-1 whitespace-pre-wrap text-[11px] text-neutral-200">{entry.out}</pre>
                </div>
              ))}
            </div>
            <form onSubmit={(e) => void handleTerminalRun(e)} className="flex gap-1.5">
              <input
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder="e.g. dir, node -v, python --version"
                className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs outline-none"
              />
              <button
                type="submit"
                disabled={termBusy}
                className="rounded-full bg-[var(--text-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
              >
                Run
              </button>
            </form>
          </div>
        )}

        {tab === "files" && (
          <div className="space-y-3">
            <div className="flex gap-1.5">
              <input
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="notes.md"
                className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs outline-none"
              />
              <button
                onClick={async () => {
                  if (!newFileName.trim()) return;
                  await api.writeFile(bot.id, newFileName.trim(), `# ${newFileName.trim()}\n`);
                  setNewFileName("");
                  await loadFiles();
                }}
                className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>
            </div>

            <div className="space-y-1">
              {files.length === 0 && (
                <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--text-secondary)]">
                  Workspace is empty. Files created by {bot.name} appear here.
                </div>
              )}
              {files.map((f) => (
                <div
                  key={f.relPath}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                >
                  <button
                    onClick={async () => {
                      if (!f.isDirectory) {
                        setOpenFile(await api.readFile(bot.id, f.relPath));
                      }
                    }}
                    className="flex items-center gap-2 truncate text-left font-medium hover:underline"
                  >
                    <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span className="truncate">{f.relPath}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] text-[var(--text-secondary)]">{f.size} B</span>
                    <button
                      onClick={async () => {
                        await api.deleteFile(bot.id, f.relPath);
                        if (openFile?.path === f.relPath) setOpenFile(null);
                        await loadFiles();
                      }}
                      className="text-[var(--text-secondary)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {openFile && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                  <span>{openFile.path}</span>
                  <button
                    onClick={async () => {
                      await api.writeFile(bot.id, openFile.path, openFile.content);
                      await loadFiles();
                    }}
                    className="rounded-full bg-[var(--text-primary)] px-2.5 py-0.5 text-[11px] text-[var(--bg-surface)]"
                  >
                    Save
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={openFile.content}
                  onChange={(e) => setOpenFile({ ...openFile, content: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 font-mono text-[11.5px] outline-none"
                />
              </div>
            )}
          </div>
        )}

        {tab === "teach" && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold">{t.teachTask}</div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    Show {bot.name} a workflow once in its browser. It remembers the steps and replays them anytime.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
                  {formatTimer(recordSeconds)}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <input
                  value={wfName}
                  onChange={(e) => setWfName(e.target.value)}
                  placeholder="Workflow name"
                  className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
                />
                <button
                  onClick={() => void toggleTeachRecording()}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-white ${
                    recording ? "bg-red-600" : "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                  }`}
                >
                  {recording ? <Square className="h-3 w-3" /> : <Video className="h-3.5 w-3.5" />}
                  <span>{recording ? t.stopTeaching : t.teachTask}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {workflows.map((wf) => (
                <div
                  key={wf.id}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{wf.name}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => void api.replayWorkflow(wf.id).then(loadTeachAndRoutines)}
                        className="flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--bg-surface)]"
                      >
                        <Play className="h-3 w-3" />
                        Replay
                      </button>
                      <button
                        onClick={() => void api.deleteWorkflow(wf.id).then(loadTeachAndRoutines)}
                        className="text-[var(--text-secondary)] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{wf.description}</p>
                  <div className="mt-2 space-y-1 border-t border-[var(--border-hairline)] pt-2 font-mono text-[10.5px] text-[var(--text-secondary)]">
                    {wf.steps.map((s, i) => (
                      <div key={s.id}>
                        {i + 1}. {s.action} → {s.target}
                      </div>
                    ))}
                    {wf.steps.length === 0 && <div>0 steps recorded (interactive capture ready)</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "routines" && (
          <div className="space-y-4">
            {/* Routines Section */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5" />
                <span>Scheduled Routines</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={newRoutineName}
                  onChange={(e) => setNewRoutineName(e.target.value)}
                  placeholder="Routine prompt / task..."
                  className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
                />
                <input
                  value={newRoutineSchedule}
                  onChange={(e) => setNewRoutineSchedule(e.target.value)}
                  className="w-24 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs outline-none"
                />
                <button
                  onClick={async () => {
                    if (!newRoutineName.trim()) return;
                    await api.createRoutine({
                      botId: bot.id,
                      name: newRoutineName.trim().slice(0, 36),
                      prompt: newRoutineName.trim(),
                      scheduleLabel: newRoutineSchedule,
                      intervalMinutes: 60,
                    });
                    setNewRoutineName("");
                    await loadTeachAndRoutines();
                  }}
                  className="rounded-full bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
                >
                  Add
                </button>
              </div>

              <div className="mt-2.5 space-y-1.5">
                {routines.map((rt) => (
                  <div
                    key={rt.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="truncate font-semibold">{rt.name}</div>
                      <div className="text-[10.5px] text-[var(--text-secondary)]">{rt.scheduleLabel}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => void api.runRoutineNow(rt.id).then(loadTeachAndRoutines)}
                        className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10.5px] font-medium hover:bg-[var(--bg-subtle)]"
                      >
                        Run now
                      </button>
                      <button
                        onClick={() => void api.toggleRoutine(rt.id, !rt.enabled).then(loadTeachAndRoutines)}
                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                          rt.enabled ? "bg-emerald-500/15 text-emerald-700" : "bg-neutral-500/15 text-neutral-500"
                        }`}
                      >
                        {rt.enabled ? "On" : "Paused"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Memories Section */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                <Brain className="h-3.5 w-3.5" />
                <span>Bot Memory</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={newMemoryText}
                  onChange={(e) => setNewMemoryText(e.target.value)}
                  placeholder="Add fact to bot memory..."
                  className="flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none"
                />
                <button
                  onClick={async () => {
                    if (!newMemoryText.trim()) return;
                    await api.addMemory(bot.id, newMemoryText.trim());
                    setNewMemoryText("");
                    await loadTeachAndRoutines();
                  }}
                  className="rounded-full bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
                >
                  Save
                </button>
              </div>
              <div className="mt-2.5 space-y-1.5">
                {memories.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <span className="pr-2">{m.content}</span>
                    <button
                      onClick={() => void api.deleteMemory(m.id).then(loadTeachAndRoutines)}
                      className="text-[var(--text-secondary)] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

const DrawerTabBtn: React.FC<{
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ active, icon, label, onClick }) => (
  <button
    onClick={onClick}
    className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1.5 text-[11px] font-medium transition ${
      active
        ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);
