import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type TtsLang = "en" | "ar";
export interface SpeakOptions {
  lang: TtsLang;
  voice?: string;
  speed?: number;
  pitch?: number;
  pitchRange?: number;
}
export type TtsState = "stopped" | "starting" | "ready" | "error";

function findProjectRoot(): string {
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, "tts", "server.py"))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

/** Runs the local Python TTS sidecar (tiny-voca-english + tiny-voca-arabic, ONNX on CPU) and talks to it over HTTP. */
export class TtsManager {
  private proc: ChildProcess | null = null;
  private state: TtsState = "stopped";
  private lastError = "";
  private startPromise: Promise<void> | null = null;
  readonly port = Number(process.env.DABOT_TTS_PORT || 43111);
  readonly audioDir: string;
  private root = findProjectRoot();

  constructor(dataDir: string) {
    this.audioDir = path.join(dataDir, "audio");
    fs.mkdirSync(this.audioDir, { recursive: true });
  }

  get base() {
    return `http://127.0.0.1:${this.port}`;
  }

  status() {
    return {
      state: this.state,
      error: this.lastError,
      port: this.port,
      models: [
        { id: "oddadmix/tiny-voca-neural-egyptian-code-switching", lang: "arz-en", voices: 2 },
        { id: "oddadmix/tiny-voca-english", lang: "en", voices: 8 },
        { id: "oddadmix/tiny-voca-arabic", lang: "ar", voices: 1 },
      ],
    };
  }

  private async healthy(): Promise<boolean> {
    try {
      const r = await fetch(`${this.base}/health`, { signal: AbortSignal.timeout(1500) });
      return r.ok;
    } catch {
      return false;
    }
  }

  /** Starts the sidecar once (or adopts one that is already running). Resolves when it answers /health. */
  start(): Promise<void> {
    if (this.startPromise) return this.startPromise;
    this.startPromise = (async () => {
      this.state = "starting";
      this.lastError = "";
      if (await this.healthy()) {
        this.state = "ready";
        return;
      }
      const script = path.join(this.root, "tts", "server.py");
      if (!fs.existsSync(script)) {
        this.state = "error";
        this.lastError = `tts/server.py not found under ${this.root}`;
        throw new Error(this.lastError);
      }
      const python = process.env.DABOT_PYTHON || (process.platform === "win32" ? "python" : "python3");
      this.proc = spawn(python, [script], {
        cwd: this.root,
        env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", DABOT_TTS_PORT: String(this.port) },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
      let tail = "";
      const keep = (b: Buffer) => {
        tail = (tail + b.toString("utf8")).slice(-1500);
      };
      this.proc.stdout?.on("data", keep);
      this.proc.stderr?.on("data", keep);
      this.proc.on("exit", (code) => {
        this.proc = null;
        this.startPromise = null;
        if (this.state !== "stopped") {
          this.state = "error";
          this.lastError = `TTS process exited (${code}). ${tail.slice(-400)}`;
        }
      });
      this.proc.on("error", (err) => {
        this.state = "error";
        this.lastError = `Could not start "${python}": ${err.message}`;
      });
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        if ((this.state as TtsState) === "error") throw new Error(this.lastError);
        if (await this.healthy()) {
          this.state = "ready";
          return;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      this.state = "error";
      this.lastError = "TTS did not become ready within 120s";
      throw new Error(this.lastError);
    })().catch((e) => {
      this.startPromise = null;
      throw e;
    });
    return this.startPromise;
  }

  stop() {
    this.state = "stopped";
    this.startPromise = null;
    this.proc?.kill();
    this.proc = null;
  }

  /** Synthesizes (with an on-disk cache) and returns the wav file name + duration. */
  async speak(text: string, opts: SpeakOptions): Promise<{ file: string; durationMs: number; bytes: Buffer }> {
    const key = crypto.createHash("sha1").update(JSON.stringify([text, opts])).digest("hex").slice(0, 20);
    const file = `${key}.wav`;
    const full = path.join(this.audioDir, file);
    if (fs.existsSync(full)) {
      const bytes = fs.readFileSync(full);
      return { file, durationMs: wavDurationMs(bytes), bytes };
    }
    if (this.state !== "ready") await this.start();
    const res = await fetch(`${this.base}/speak`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        text,
        lang: opts.lang,
        voice: opts.voice ?? "a000",
        speed: opts.speed ?? 1,
        pitch: opts.pitch ?? 0,
        pitch_range: opts.pitchRange ?? 1,
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new Error(`TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(full, bytes);
    return { file, durationMs: wavDurationMs(bytes), bytes };
  }

  filePath(file: string): string | null {
    if (!/^[a-f0-9]{20}\.wav$/.test(file)) return null;
    const full = path.join(this.audioDir, file);
    return fs.existsSync(full) ? full : null;
  }
}

function wavDurationMs(b: Buffer): number {
  // 24 kHz mono 16-bit PCM from the sidecar: 44-byte header.
  return Math.round(((b.length - 44) / 2 / 24000) * 1000);
}
