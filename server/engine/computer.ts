import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { BrowserContext, Page } from "playwright-core";
import { chromium } from "playwright-core";
import type { RecordedStep } from "../types.js";
import { EgoLiteManager } from "./egoLite.js";

function findChromiumExecutable(): string | undefined {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

export interface BotBrowserSession {
  botId: string;
  context: BrowserContext;
  page: Page;
  currentUrl: string;
  title: string;
  recording: boolean;
  recordedSteps: RecordedStep[];
  recordingStartedAt: number;
}

export interface FileEntry {
  name: string;
  relPath: string;
  isDirectory: boolean;
  size: number;
  updatedAt: string;
}

export class BotComputerManager {
  private sessions = new Map<string, BotBrowserSession>();
  private emitEvent: (event: string, payload: unknown) => void;
  public egoLite: EgoLiteManager;

  constructor(emitEvent: (event: string, payload: unknown) => void) {
    this.emitEvent = emitEvent;
    this.egoLite = new EgoLiteManager(emitEvent);
  }

  // ---- Safe Workspace Filesystem ----
  private resolveSafePath(workspaceDir: string, relPath = ""): string {
    fs.mkdirSync(workspaceDir, { recursive: true });
    const cleaned = relPath.replace(/^[/\\]+/, "");
    const target = path.resolve(workspaceDir, cleaned);
    const root = path.resolve(workspaceDir);
    if (!target.startsWith(root)) {
      throw new Error("Access denied: path outside bot computer workspace");
    }
    return target;
  }

  listFiles(workspaceDir: string, relPath = ""): FileEntry[] {
    const dir = this.resolveSafePath(workspaceDir, relPath);
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.name !== ".browser-profile")
      .map((e) => {
        const full = path.join(dir, e.name);
        const stat = fs.statSync(full);
        return {
          name: e.name,
          relPath: path.relative(workspaceDir, full).replace(/\\/g, "/"),
          isDirectory: e.isDirectory(),
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
  }

  readFile(workspaceDir: string, relPath: string): string {
    const target = this.resolveSafePath(workspaceDir, relPath);
    if (!fs.existsSync(target)) throw new Error("File not found");
    return fs.readFileSync(target, "utf8");
  }

  writeFile(workspaceDir: string, relPath: string, content: string): FileEntry {
    const target = this.resolveSafePath(workspaceDir, relPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
    const stat = fs.statSync(target);
    return {
      name: path.basename(target),
      relPath: path.relative(workspaceDir, target).replace(/\\/g, "/"),
      isDirectory: false,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
    };
  }

  deleteFile(workspaceDir: string, relPath: string) {
    const target = this.resolveSafePath(workspaceDir, relPath);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  }

  // ---- Real Terminal Execution ----
  async runTerminal(
    botId: string,
    workspaceDir: string,
    command: string
  ): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> {
    fs.mkdirSync(workspaceDir, { recursive: true });
    const started = Date.now();
    const shell = process.platform === "win32" ? "powershell" : "bash";
    const args = process.platform === "win32" ? ["-NoProfile", "-Command", command] : ["-lc", command];

    return await new Promise((resolve) => {
      const child = spawn(shell, args, {
        cwd: workspaceDir,
        windowsHide: true,
        env: { ...process.env, DABOT_BOT_ID: botId, DABOT_WORKSPACE: workspaceDir },
      });

      let stdout = "";
      let stderr = "";
      let done = false;

      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          child.kill();
          resolve({
            exitCode: 124,
            stdout,
            stderr: stderr + "\n[Timed out after 30s]",
            durationMs: Date.now() - started,
          });
        }
      }, 30_000);

      child.stdout.on("data", (d: Buffer) => {
        const chunk = d.toString("utf8");
        stdout += chunk;
        this.emitEvent("terminal.output", { botId, stream: "stdout", chunk });
      });

      child.stderr.on("data", (d: Buffer) => {
        const chunk = d.toString("utf8");
        stderr += chunk;
        this.emitEvent("terminal.output", { botId, stream: "stderr", chunk });
      });

      child.on("close", (code) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve({
            exitCode: code ?? 0,
            stdout,
            stderr,
            durationMs: Date.now() - started,
          });
        }
      });

      child.on("error", (err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve({
            exitCode: 1,
            stdout,
            stderr: err.message,
            durationMs: Date.now() - started,
          });
        }
      });
    });
  }

  // ---- Persistent Browser Computer (Playwright Core) ----
  async ensureBrowser(botId: string, workspaceDir: string): Promise<BotBrowserSession> {
    const existing = this.sessions.get(botId);
    if (existing) {
      try {
        existing.title = await existing.page.title();
        existing.currentUrl = existing.page.url();
        return existing;
      } catch {
        this.sessions.delete(botId);
      }
    }

    const profileDir = path.join(workspaceDir, ".browser-profile");
    fs.mkdirSync(profileDir, { recursive: true });
    const executablePath = findChromiumExecutable();

    const context = await chromium.launchPersistentContext(profileDir, {
      headless: true,
      executablePath,
      viewport: { width: 1200, height: 760 },
      args: [
        "--disable-blink-features=AutomationControlled",
        "--no-sandbox",
        "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    });

    const page = context.pages()[0] || (await context.newPage());
    await page.setContent(`
      <html>
        <head><title>Dabot Computer · Ready</title></head>
        <body style="margin:0;font-family:Inter,system-ui,sans-serif;background:#F8F8F6;color:#0A0A0A;display:flex;align-items:center;justify-content:center;height:100vh;">
          <div style="text-align:center;max-width:460px;padding:32px;background:#fff;border:1px solid rgba(10,10,10,0.08);border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,0.04);">
            <div style="width:44px;height:44px;border-radius:50%;background:#4DB8A7;margin:0 auto 16px;"></div>
            <h2 style="margin:0 0 8px;font-size:20px;font-weight:600;">Persistent Bot Computer</h2>
            <p style="margin:0;color:#696968;font-size:14px;line-height:1.5;">
              Enter any URL above or ask the Bot to open a web app, sign in once, and let it work 24/7 inside this isolated session.
            </p>
          </div>
        </body>
      </html>
    `);

    const session: BotBrowserSession = {
      botId,
      context,
      page,
      currentUrl: page.url(),
      title: "Dabot Computer · Ready",
      recording: false,
      recordedSteps: [],
      recordingStartedAt: 0,
    };

    this.sessions.set(botId, session);
    return session;
  }

  async getSnapshotFrame(botId: string, workspaceDir: string) {
    const existing = this.sessions.get(botId);
    if (this.egoLite.isAvailable() && !existing?.recording) {
      try {
        return await this.egoLite.getFrame(botId);
      } catch {
        // Fallback to Playwright if Ego Lite isn't reachable
      }
    }
    const session = await this.ensureBrowser(botId, workspaceDir);
    const buffer = await session.page.screenshot({ type: "jpeg", quality: 75 });
    session.currentUrl = session.page.url();
    session.title = await session.page.title().catch(() => session.currentUrl);
    return {
      url: session.currentUrl,
      title: session.title,
      imageDataUrl: `data:image/jpeg;base64,${buffer.toString("base64")}`,
      recording: session.recording,
      recordedSteps: session.recordedSteps,
      engine: "playwright" as const,
    };
  }

  async navigate(botId: string, workspaceDir: string, url: string) {
    const existing = this.sessions.get(botId);
    if (this.egoLite.isAvailable() && !existing?.recording) {
      try {
        return await this.egoLite.navigate(botId, url);
      } catch {
        // Fallback to Playwright
      }
    }
    const session = await this.ensureBrowser(botId, workspaceDir);
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    await session.page.goto(normalized, { waitUntil: "domcontentloaded", timeout: 25_000 });
    await session.page.waitForTimeout(400);
    if (session.recording) {
      session.recordedSteps.push({
        id: `step-${Date.now()}`,
        action: "navigate",
        target: normalized,
        timestampMs: Date.now() - session.recordingStartedAt,
      });
    }
    const frame = await this.getSnapshotFrame(botId, workspaceDir);
    this.emitEvent("computer.frame", { botId, ...frame });
    return frame;
  }

  async clickAt(botId: string, workspaceDir: string, x: number, y: number) {
    const existing = this.sessions.get(botId);
    if (this.egoLite.isAvailable() && !existing?.recording) {
      try {
        return await this.egoLite.clickAt(botId, x, y);
      } catch {
        // Fallback
      }
    }
    const session = await this.ensureBrowser(botId, workspaceDir);
    await session.page.mouse.click(x, y);
    await session.page.waitForTimeout(350);
    if (session.recording) {
      const label = await session.page
        .evaluate(({ cx, cy }) => {
          const el = document.elementFromPoint(cx, cy);
          return el ? (el.textContent?.trim().slice(0, 40) || el.tagName.toLowerCase()) : `(${cx}, ${cy})`;
        }, { cx: x, cy: y })
        .catch(() => `(${x}, ${y})`);
      session.recordedSteps.push({
        id: `step-${Date.now()}`,
        action: "click",
        target: `${label} @ (${Math.round(x)}, ${Math.round(y)})`,
        timestampMs: Date.now() - session.recordingStartedAt,
      });
    }
    const frame = await this.getSnapshotFrame(botId, workspaceDir);
    this.emitEvent("computer.frame", { botId, ...frame });
    return frame;
  }

  async typeText(botId: string, workspaceDir: string, text: string, pressEnter = false, field?: string) {
    const existing = this.sessions.get(botId);
    if (this.egoLite.isAvailable() && !existing?.recording) {
      try {
        return await this.egoLite.typeText(botId, text, pressEnter, field);
      } catch {
        // Fallback
      }
    }
    const session = await this.ensureBrowser(botId, workspaceDir);
    if (field) {
      const page = session.page;
      const candidates = [page.getByLabel(field), page.getByPlaceholder(field), page.getByRole("textbox", { name: field })];
      let filled = false;
      for (const loc of candidates) {
        if ((await loc.count().catch(() => 0)) > 0) {
          await loc.first().fill(text, { timeout: 8_000 });
          filled = true;
          break;
        }
      }
      if (!filled) throw new Error(`No input field matching "${field}" on this page`);
    } else {
      await session.page.keyboard.type(text, { delay: 15 });
    }
    if (pressEnter) await session.page.keyboard.press("Enter");
    await session.page.waitForTimeout(300);
    if (session.recording) {
      session.recordedSteps.push({
        id: `step-${Date.now()}`,
        action: "type",
        target: "Active element",
        value: text,
        timestampMs: Date.now() - session.recordingStartedAt,
      });
    }
    const frame = await this.getSnapshotFrame(botId, workspaceDir);
    this.emitEvent("computer.frame", { botId, ...frame });
    return frame;
  }

  /** Clicks the first link/button/element whose text matches `label`. */
  async clickText(botId: string, workspaceDir: string, label: string) {
    const existing = this.sessions.get(botId);
    if (this.egoLite.isAvailable() && !existing?.recording) {
      try {
        return await this.egoLite.clickText(botId, label);
      } catch {
        // Fallback
      }
    }
    const session = await this.ensureBrowser(botId, workspaceDir);
    const page = session.page;
    const candidates = [
      page.getByRole("link", { name: label }),
      page.getByRole("button", { name: label }),
      page.getByText(label),
    ];
    let clicked = false;
    for (const loc of candidates) {
      if ((await loc.count().catch(() => 0)) > 0) {
        await loc.first().click({ timeout: 8_000 });
        clicked = true;
        break;
      }
    }
    if (!clicked) throw new Error(`Nothing matching "${label}" to click on this page`);
    await page.waitForLoadState("domcontentloaded", { timeout: 15_000 }).catch(() => undefined);
    await page.waitForTimeout(350);
    if (session.recording) {
      session.recordedSteps.push({
        id: `step-${Date.now()}`,
        action: "click",
        target: label,
        timestampMs: Date.now() - session.recordingStartedAt,
      });
    }
    const frame = await this.getSnapshotFrame(botId, workspaceDir);
    this.emitEvent("computer.frame", { botId, ...frame });
    return frame;
  }

  /** Title, URL and visible text of the current page (trimmed for the model). */
  async readPage(botId: string, workspaceDir: string, maxChars = 6000) {
    const existing = this.sessions.get(botId);
    if (this.egoLite.isAvailable() && !existing?.recording) {
      try {
        return await this.egoLite.readPage(botId, maxChars);
      } catch {
        // Fallback
      }
    }
    const session = await this.ensureBrowser(botId, workspaceDir);
    const page = session.page;
    const text = await page.evaluate(() => document.body?.innerText || "").catch(() => "");
    const clean = text.replace(/\n{3,}/g, "\n\n").trim();
    return {
      url: page.url(),
      title: await page.title().catch(() => page.url()),
      text: clean.length > maxChars ? `${clean.slice(0, maxChars)}\n…(truncated)` : clean,
    };
  }

  async scroll(botId: string, workspaceDir: string, deltaY: number) {
    const existing = this.sessions.get(botId);
    if (this.egoLite.isAvailable() && !existing?.recording) {
      try {
        return await this.egoLite.scroll(botId, deltaY);
      } catch {
        // Fallback
      }
    }
    const session = await this.ensureBrowser(botId, workspaceDir);
    await session.page.mouse.wheel(0, deltaY);
    await session.page.waitForTimeout(250);
    const frame = await this.getSnapshotFrame(botId, workspaceDir);
    this.emitEvent("computer.frame", { botId, ...frame });
    return frame;
  }

  async startRecording(botId: string, workspaceDir: string) {
    const session = await this.ensureBrowser(botId, workspaceDir);
    session.recording = true;
    session.recordedSteps = [];
    session.recordingStartedAt = Date.now();
    return { recording: true };
  }

  stopRecording(botId: string): RecordedStep[] {
    const session = this.sessions.get(botId);
    if (!session) return [];
    session.recording = false;
    return session.recordedSteps;
  }

  // ---- Live Meeting Browser Join & Caption Listener ----
  static normalizeMeetingUrl(rawUrl: string): string {
    const trimmed = rawUrl.trim();
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const u = new URL(normalized);
      // Convert standard zoom.us/j/<id> desktop invite into Zoom Web Client URL so Bot Browser can join directly
      const zoomMatch = u.pathname.match(/\/j\/(\d+)/);
      if (u.hostname.includes("zoom.us") && zoomMatch) {
        const pwd = u.searchParams.get("pwd");
        const webUrl = new URL(`${u.origin}/wc/${zoomMatch[1]}/join`);
        if (pwd) webUrl.searchParams.set("pwd", pwd);
        return webUrl.toString();
      }
    } catch {
      // Keep original normalized URL
    }
    return normalized;
  }

  async joinMeetingInBrowser(botId: string, workspaceDir: string, rawUrl: string, botDisplayName: string) {
    const targetUrl = BotComputerManager.normalizeMeetingUrl(rawUrl);
    const session = await this.ensureBrowser(botId, workspaceDir);
    await session.page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25_000 }).catch(() => {});
    await session.page.waitForTimeout(1200);

    // Best-effort automation to enter Bot name / click "Join from browser" / enable captions if present
    await session.page
      .evaluate((displayName) => {
        const nameInputs = Array.from(
          document.querySelectorAll<HTMLInputElement>(
            'input[placeholder*="name" i], input[aria-label*="name" i], input#input-for-name, input[name="name"]'
          )
        );
        for (const inp of nameInputs) {
          inp.focus();
          inp.value = displayName;
          inp.dispatchEvent(new Event("input", { bubbles: true }));
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        }
        const clickable = Array.from(document.querySelectorAll<HTMLElement>("button, a"));
        const joinBrowser = clickable.find((el) =>
          /join from your browser|join from browser|continue without|dismiss|got it/i.test(el.textContent || "")
        );
        if (joinBrowser) joinBrowser.click();
      }, botDisplayName)
      .catch(() => {});

    await session.page.waitForTimeout(700);
    const frame = await this.getSnapshotFrame(botId, workspaceDir);
    this.emitEvent("computer.frame", { botId, ...frame });
    return { targetUrl, frame };
  }

  async extractMeetingCaptions(botId: string): Promise<Array<{ speaker: string; text: string }>> {
    const session = this.sessions.get(botId);
    if (!session) return [];
    try {
      return await session.page.evaluate(() => {
        const lines: Array<{ speaker: string; text: string }> = [];
        // Common caption/chat selectors across Zoom Web, Google Meet, MS Teams, and Jitsi
        const selectors = [
          '[aria-live="polite"]',
          '[aria-live="assertive"]',
          ".caption-container",
          ".live-transcription-subtitle",
          '[data-self-name]',
          ".a4cQT",
          ".iOzk7",
          ".chat-message__text-content",
        ];
        const seen = new Set<string>();
        for (const sel of selectors) {
          document.querySelectorAll(sel).forEach((el) => {
            const raw = (el.textContent || "").trim().replace(/\s+/g, " ");
            if (raw.length >= 4 && raw.length <= 500 && !seen.has(raw)) {
              seen.add(raw);
              lines.push({ speaker: "Meeting Audio", text: raw });
            }
          });
        }
        return lines.slice(-6);
      });
    } catch {
      return [];
    }
  }

  async closeAll() {
    for (const s of this.sessions.values()) {
      await s.context.close().catch(() => {});
    }
    this.sessions.clear();
  }
}
