import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export interface EgoActionLogItem {
  id: string;
  botId: string;
  action: string;
  detail: string;
  url?: string;
  timestamp: string;
}

export interface EgoFrameResult {
  url: string;
  title: string;
  imageDataUrl: string;
  textPreview?: string;
  recording: boolean;
  recordedSteps: unknown[];
  engine: "ego-lite";
}

function findEgoBrowserBinary(): string | null {
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  const candidates = [
    path.join(home, ".local", "share", "ego", "active_version_dir", "ego-browser.exe"),
    path.join(home, ".local", "share", "ego", "active_version_dir", "ego-browser"),
    "/usr/local/bin/ego-browser",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  try {
    const locator = process.platform === "win32" ? "where.exe" : "which";
    const out = execFileSync(locator, ["ego-browser"], { timeout: 2000, encoding: "utf8", windowsHide: true });
    const first = out.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    // not on PATH
  }
  return null;
}

export class EgoLiteManager {
  private binaryPath: string | null;
  private emitEvent: (event: string, payload: unknown) => void;
  private actions: EgoActionLogItem[] = [];
  private lastFrames = new Map<string, EgoFrameResult>();
  private queue = new Map<string, Promise<unknown>>();

  constructor(emitEvent: (event: string, payload: unknown) => void) {
    this.emitEvent = emitEvent;
    this.binaryPath = process.env.DABOT_DISABLE_EGO_LITE === "1" ? null : findEgoBrowserBinary();
  }

  isAvailable(): boolean {
    if (process.env.DABOT_DISABLE_EGO_LITE === "1") return false;
    if (!this.binaryPath) this.binaryPath = findEgoBrowserBinary();
    return Boolean(this.binaryPath);
  }

  getStatus() {
    const available = this.isAvailable();
    return {
      available,
      binaryPath: this.binaryPath,
      activeSpaces: Array.from(this.lastFrames.keys()),
      recentActions: this.actions.slice(-25).reverse(),
    };
  }

  getRecentActions(botId?: string): EgoActionLogItem[] {
    const list = botId ? this.actions.filter((a) => a.botId === botId) : this.actions;
    return list.slice(-30).reverse();
  }

  private recordAction(botId: string, action: string, detail: string, url?: string) {
    const item: EgoActionLogItem = {
      id: `ego-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      botId,
      action,
      detail,
      url,
      timestamp: new Date().toISOString(),
    };
    this.actions.push(item);
    if (this.actions.length > 100) this.actions.shift();
    this.emitEvent("ego.action", item);
  }

  /** Serialize Ego Lite invocations per botId so round scripts never race on the same TaskSpace. */
  private enqueue<T>(botId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queue.get(botId) || Promise.resolve();
    const next = prev.then(fn, fn);
    this.queue.set(botId, next.catch(() => {}));
    return next;
  }

  private async runEgoScript<T>(botId: string, body: string, timeoutMs = 45_000): Promise<T> {
    const bin = this.binaryPath || findEgoBrowserBinary();
    if (!bin) throw new Error("ego-browser is not installed on this machine");

    const scriptDir = path.join(os.tmpdir(), "dabot-ego", botId.replace(/[^a-zA-Z0-9_-]/g, "_"));
    fs.mkdirSync(scriptDir, { recursive: true });
    const scriptPath = path.join(scriptDir, `round-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mjs`);
    const marker = "__DABOT_EGO_JSON__";

    const wrapped = `
const spaceName = ${JSON.stringify(`outbox-${botId}`)};
const task = await taskSpace(spaceName);
const page = task.page("p1");
const __takeShot = async (p) => {
  try {
    return await Promise.race([
      page.screenshot({ path: p }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("shot timeout")), 3500)),
    ]);
  } catch {
    return "";
  }
};
const __readPreview = async () => {
  try {
    return await page.evaluate(() => (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 600));
  } catch {
    return "";
  }
};
const __run = async () => {
${body}
};
const __res = await __run();
console.log(${JSON.stringify(marker)} + JSON.stringify(__res));
`;

    fs.writeFileSync(scriptPath, wrapped, "utf8");
    const fileUrl = pathToFileURL(scriptPath).href;

    try {
      const stdout = await new Promise<string>((resolve, reject) => {
        const child = spawn(bin, ["nodejs", "-e", `await import('${fileUrl}')`], {
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        });
        let out = "";
        let err = "";
        const timer = setTimeout(() => {
          child.kill();
          reject(new Error(`Ego Lite script timed out after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
        child.stdout.on("data", (d: Buffer) => {
          out += d.toString("utf8");
        });
        child.stderr.on("data", (d: Buffer) => {
          err += d.toString("utf8");
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          const combined = `${out}\n${err}`;
          if (code !== 0 && !combined.includes(marker)) {
            reject(new Error(err.trim() || out.trim() || `ego-browser exited with code ${code}`));
            return;
          }
          resolve(combined);
        });
        child.on("error", (e) => {
          clearTimeout(timer);
          reject(e);
        });
      });

      const idx = stdout.lastIndexOf(marker);
      if (idx < 0) {
        throw new Error(`Ego Lite returned unexpected output: ${stdout.slice(0, 300)}`);
      }
      const jsonStr = stdout.slice(idx + marker.length).trim().split(/\r?\n/)[0];
      return JSON.parse(jsonStr) as T;
    } finally {
      try {
        fs.unlinkSync(scriptPath);
      } catch {
        // ignore cleanup failure
      }
    }
  }

  private screenshotToFrame(url: string, title: string, pngPath: string, textPreview?: string): EgoFrameResult {
    let imageDataUrl = "";
    if (pngPath && fs.existsSync(pngPath)) {
      const buf = fs.readFileSync(pngPath);
      imageDataUrl = `data:image/png;base64,${buf.toString("base64")}`;
      try {
        fs.unlinkSync(pngPath);
      } catch {
        // ignore
      }
    }
    return {
      url: url || "about:blank",
      title: title || url || "Ego Lite",
      imageDataUrl,
      ...(textPreview ? { textPreview } : {}),
      recording: false,
      recordedSteps: [],
      engine: "ego-lite",
    };
  }

  private emitFrame(botId: string, frame: EgoFrameResult) {
    this.lastFrames.set(botId, frame);
    this.emitEvent("ego.frame", { botId, ...frame });
    this.emitEvent("computer.frame", { botId, ...frame });
  }

  async getFrame(botId: string): Promise<EgoFrameResult> {
    return this.enqueue(botId, async () => {
      const shotPath = path.join(os.tmpdir(), `ego-shot-${botId}-${Date.now()}.png`).replace(/\\/g, "/");
      const res = await this.runEgoScript<{ url: string; title: string; shotPath: string; textPreview: string }>(
        botId,
        `
const curUrl = await page.url().catch(() => "about:blank");
if (!curUrl || curUrl === "about:blank") {
  await page.goto("data:text/html;charset=utf-8," + encodeURIComponent("<html><body style='font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;background:#f8f8f6;color:#111'><div style='text-align:center'><h2>Ego Lite Agentic Browser</h2><p>Ready for autonomous tasks &amp; live preview</p></div></body></html>"), { timeout: 10000 }).catch(() => {});
}
const [shot, textPreview] = await Promise.all([__takeShot(${JSON.stringify(shotPath)}), __readPreview()]);
return { url: await page.url().catch(() => "about:blank"), title: await page.title().catch(() => "Ego Lite"), shotPath: shot, textPreview };
`
      );
      const frame = this.screenshotToFrame(res.url, res.title, res.shotPath || "", res.textPreview);
      this.emitFrame(botId, frame);
      return frame;
    });
  }

  async navigate(botId: string, url: string): Promise<EgoFrameResult> {
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    return this.enqueue(botId, async () => {
      const shotPath = path.join(os.tmpdir(), `ego-nav-${botId}-${Date.now()}.png`).replace(/\\/g, "/");
      const res = await this.runEgoScript<{ url: string; title: string; shotPath: string; textPreview: string }>(
        botId,
        `
await page.goto(${JSON.stringify(normalized)}, { timeout: 25000 });
await page.waitForTimeout(400).catch(() => {});
const [shot, textPreview] = await Promise.all([__takeShot(${JSON.stringify(shotPath)}), __readPreview()]);
return { url: await page.url().catch(() => ${JSON.stringify(normalized)}), title: await page.title().catch(() => ${JSON.stringify(normalized)}), shotPath: shot, textPreview };
`
      );
      const frame = this.screenshotToFrame(res.url, res.title, res.shotPath || "", res.textPreview);
      this.recordAction(botId, "navigate", `Opened ${frame.url}`, frame.url);
      this.emitFrame(botId, frame);
      return frame;
    });
  }

  async clickAt(botId: string, x: number, y: number): Promise<EgoFrameResult> {
    return this.enqueue(botId, async () => {
      const shotPath = path.join(os.tmpdir(), `ego-click-${botId}-${Date.now()}.png`).replace(/\\/g, "/");
      const res = await this.runEgoScript<{ url: string; title: string; shotPath: string }>(
        botId,
        `
await page.mouse.click(${Math.round(x)}, ${Math.round(y)}, { label: "interactive click" });
await page.waitForTimeout(350);
const shot = await __takeShot(${JSON.stringify(shotPath)});
return { url: await page.url().catch(() => ""), title: await page.title().catch(() => ""), shotPath: shot };
`
      );
      const frame = this.screenshotToFrame(res.url, res.title, res.shotPath || "");
      this.recordAction(botId, "click", `Clicked (${Math.round(x)}, ${Math.round(y)})`, frame.url);
      this.emitFrame(botId, frame);
      return frame;
    });
  }

  async clickText(botId: string, label: string): Promise<EgoFrameResult> {
    return this.enqueue(botId, async () => {
      const shotPath = path.join(os.tmpdir(), `ego-clickt-${botId}-${Date.now()}.png`).replace(/\\/g, "/");
      const res = await this.runEgoScript<{ url: string; title: string; shotPath: string }>(
        botId,
        `
const lbl = ${JSON.stringify(label)};
try {
  await page.click("text=" + lbl, { label: ("click " + lbl).slice(0, 40) });
} catch {
  await page.click(lbl, { label: ("click " + lbl).slice(0, 40) });
}
await page.waitForTimeout(450);
const shot = await __takeShot(${JSON.stringify(shotPath)});
return { url: await page.url().catch(() => ""), title: await page.title().catch(() => ""), shotPath: shot };
`
      );
      const frame = this.screenshotToFrame(res.url, res.title, res.shotPath || "");
      this.recordAction(botId, "click_text", `Clicked "${label}"`, frame.url);
      this.emitFrame(botId, frame);
      return frame;
    });
  }

  async typeText(botId: string, text: string, pressEnter = false, field?: string): Promise<EgoFrameResult> {
    return this.enqueue(botId, async () => {
      const shotPath = path.join(os.tmpdir(), `ego-type-${botId}-${Date.now()}.png`).replace(/\\/g, "/");
      const res = await this.runEgoScript<{ url: string; title: string; shotPath: string }>(
        botId,
        `
const txt = ${JSON.stringify(text)};
const fld = ${JSON.stringify(field || "")};
if (fld) {
  const selectors = [
    fld,
    'input[placeholder*="' + fld.replace(/"/g, '') + '" i]',
    'textarea[placeholder*="' + fld.replace(/"/g, '') + '" i]',
    'input[aria-label*="' + fld.replace(/"/g, '') + '" i]'
  ];
  let filled = false;
  for (const s of selectors) {
    try {
      await page.fill(s, txt);
      filled = true;
      break;
    } catch {}
  }
  if (!filled) await page.keyboard.type(txt);
} else {
  await page.keyboard.type(txt);
}
if (${Boolean(pressEnter)}) {
  await page.keyboard.press("Enter");
}
await page.waitForTimeout(400);
const shot = await __takeShot(${JSON.stringify(shotPath)});
return { url: await page.url().catch(() => ""), title: await page.title().catch(() => ""), shotPath: shot };
`
      );
      const frame = this.screenshotToFrame(res.url, res.title, res.shotPath || "");
      this.recordAction(botId, "type", `Typed "${text.slice(0, 40)}"${field ? ` into ${field}` : ""}`, frame.url);
      this.emitFrame(botId, frame);
      return frame;
    });
  }

  async scroll(botId: string, deltaY: number): Promise<EgoFrameResult> {
    return this.enqueue(botId, async () => {
      const shotPath = path.join(os.tmpdir(), `ego-scroll-${botId}-${Date.now()}.png`).replace(/\\/g, "/");
      const res = await this.runEgoScript<{ url: string; title: string; shotPath: string }>(
        botId,
        `
await page.mouse.wheel(0, ${Math.round(deltaY)}, { label: "scroll page" });
await page.waitForTimeout(300);
const shot = await __takeShot(${JSON.stringify(shotPath)});
return { url: await page.url().catch(() => ""), title: await page.title().catch(() => ""), shotPath: shot };
`
      );
      const frame = this.screenshotToFrame(res.url, res.title, res.shotPath || "");
      this.recordAction(botId, "scroll", `Scrolled ${deltaY > 0 ? "down" : "up"} (${deltaY}px)`, frame.url);
      this.emitFrame(botId, frame);
      return frame;
    });
  }

  async readPage(botId: string, maxChars = 6000): Promise<{ url: string; title: string; text: string }> {
    return this.enqueue(botId, async () => {
      const res = await this.runEgoScript<{ url: string; title: string; text: string }>(
        botId,
        `
const data = await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  text: (document.body?.innerText || "").replace(/\\n{3,}/g, "\\n\\n").trim()
}));
return data;
`
      );
      const clean = res.text || "";
      this.recordAction(botId, "read", `Read page "${res.title}"`, res.url);
      return {
        url: res.url,
        title: res.title,
        text: clean.length > maxChars ? `${clean.slice(0, maxChars)}\n…(truncated)` : clean,
      };
    });
  }

  async snapshot(botId: string): Promise<{ url: string; title: string; snapshot: string }> {
    return this.enqueue(botId, async () => {
      const res = await this.runEgoScript<{ url: string; title: string; snapshot: string }>(
        botId,
        `
const snap = await page.snapshot();
return { url: await page.url(), title: await page.title(), snapshot: String(snap || "") };
`
      );
      this.recordAction(botId, "snapshot", `Captured DOM snapshot`, res.url);
      return res;
    });
  }
}
