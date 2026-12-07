import express, { Router } from "express";
import fs from "node:fs";
import type { DabotDatabase } from "../db/database.js";
import type { Brain, BrainKind } from "../engine/brain.js";
import type { DocumentStore } from "../engine/documents.js";
import type { StandupEngine } from "../engine/standupEngine.js";
import type { TtsManager } from "../engine/tts.js";
import { EN_VOICES, type VoiceDirectory } from "../engine/voices.js";

/** Brain, Documents, TTS/voices and Standup endpoints. Mounted before the main API router. */
export function createStandupRouter(deps: {
  db: DabotDatabase;
  brain: Brain;
  docs: DocumentStore;
  tts: TtsManager;
  voices: VoiceDirectory;
  standup: StandupEngine;
  emitEvent: (event: string, payload: unknown) => void;
}) {
  const { db, brain, docs, tts, voices, standup, emitEvent } = deps;
  const router = Router();
  const company = () => db.getSettings().activeCompanyId || undefined;
  const fail = (res: express.Response, err: unknown, code = 500) =>
    res.status(code).json({ error: err instanceof Error ? err.message : String(err) });

  // ---- Brain ----
  router.get("/brain", (req, res) => {
    const q = String(req.query.q || "").trim();
    const kind = req.query.kind ? (String(req.query.kind) as BrainKind) : undefined;
    const entries = q ? brain.recall(q, company(), 40).filter((e) => !kind || e.kind === kind) : brain.list(company(), { kind, limit: 200 });
    res.json({ entries, stats: brain.stats(company()) });
  });
  router.post("/brain", (req, res) => {
    const content = String(req.body?.content || "").trim();
    if (!content) return res.status(400).json({ error: "content is required" });
    const kind: BrainKind = ["fact", "note", "decision"].includes(req.body?.kind) ? req.body.kind : "note";
    const e = brain.remember({
      companyId: company() || "",
      kind,
      source: "user",
      title: String(req.body?.title || ""),
      content,
      importance: Number(req.body?.importance) || 4,
    });
    emitEvent("brain.updated", {});
    res.status(201).json(e);
  });
  router.delete("/brain/:id", (req, res) => {
    brain.remove(req.params.id);
    emitEvent("brain.updated", {});
    res.json({ ok: true });
  });

  // ---- Documents ----
  router.get("/documents", (_req, res) => res.json(docs.list(company())));
  router.post("/documents", express.json({ limit: "14mb" }), (req, res) => {
    try {
      const name = String(req.body?.name || "").trim();
      const b64 = String(req.body?.dataBase64 || "");
      if (!name || !b64) return res.status(400).json({ error: "name and dataBase64 are required" });
      const doc = docs.add({ companyId: company() || "", name, mime: String(req.body?.mime || ""), data: Buffer.from(b64, "base64") });
      emitEvent("brain.updated", {});
      emitEvent("documents.updated", {});
      res.status(201).json(doc);
    } catch (e) {
      fail(res, e, 400);
    }
  });
  router.get("/documents/:id/text", (req, res) => {
    const t = docs.readText(req.params.id);
    if (t === null) return res.status(404).json({ error: "No readable text for this file" });
    res.json({ text: t });
  });
  router.get("/documents/:id/download", (req, res) => {
    const d = docs.get(req.params.id);
    if (!d) return res.status(404).json({ error: "Not found" });
    res.download(d.filePath, d.name);
  });
  router.delete("/documents/:id", (req, res) => {
    docs.remove(req.params.id);
    emitEvent("brain.updated", {});
    emitEvent("documents.updated", {});
    res.json({ ok: true });
  });

  // ---- TTS ----
  router.get("/tts/status", (_req, res) => res.json(tts.status()));
  router.post("/tts/start", async (_req, res) => {
    try {
      await tts.start();
      res.json(tts.status());
    } catch (e) {
      fail(res, e);
    }
  });
  router.post("/tts/speak", async (req, res) => {
    try {
      const text = String(req.body?.text || "").trim();
      if (!text) return res.status(400).json({ error: "text required" });
      const r = await tts.speak(text, {
        lang: req.body?.lang === "ar" ? "ar" : "en",
        voice: req.body?.voice,
        speed: req.body?.speed,
        pitch: req.body?.pitch,
        pitchRange: req.body?.pitchRange,
      });
      res.type("audio/wav").send(r.bytes);
    } catch (e) {
      fail(res, e);
    }
  });
  router.get("/audio/:file", (req, res) => {
    const f = tts.filePath(req.params.file);
    if (!f) return res.status(404).end();
    res.type("audio/wav");
    fs.createReadStream(f).pipe(res);
  });

  // ---- Voices ----
  router.get("/voices", (_req, res) => {
    const bots = db.listBots(company());
    res.json({
      englishVoices: EN_VOICES,
      notes: {
        en: "tiny-voca-english: 8 voices, American English accent.",
        ar: "tiny-voca-arabic: one Modern Standard Arabic voice; bots are told apart by pitch, speed and intonation.",
      },
      bots: bots.map((b) => ({ botId: b.id, name: b.name, color: b.color, shape: b.shape, spokenArabic: voices.spokenName(b, "ar"), profile: voices.get(b) })),
    });
  });
  router.put("/voices/:botId", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    res.json(voices.set(bot, req.body || {}));
  });
  router.post("/voices/:botId/preview", async (req, res) => {
    try {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      const lang = req.body?.lang === "ar" ? "ar" : "en";
      const p = voices.get(bot);
      const text =
        String(req.body?.text || "").trim() ||
        (lang === "ar" ? `مرحبًا، أنا ${voices.spokenName(bot, "ar")}. هذا هو صوتي في الاجتماع اليومي.` : `Hi, I'm ${bot.name}. This is my voice in the daily standup.`);
      const r = await tts.speak(text, {
        lang,
        voice: p.enVoice,
        speed: lang === "ar" ? p.arSpeed : p.enSpeed,
        pitch: lang === "ar" ? p.arPitch : p.enPitch,
        pitchRange: lang === "ar" ? p.arRange : p.enRange,
      });
      res.json({ audioUrl: `/api/audio/${r.file}`, durationMs: r.durationMs });
    } catch (e) {
      fail(res, e);
    }
  });

  // Speak any text as a given bot, with its own voice. Language follows the text (Arabic script -> Arabic model).
  // Used by live voice calls so a call with any agent talks through the same two models.
  router.post("/bots/:botId/speak", async (req, res) => {
    try {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      const raw = String(req.body?.text || "")
        .replace(/\[DABOT_ACTION:[\s\S]*?\]/g, " ")
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/[*_`#>~|]/g, "")
        .replace(/\p{Extended_Pictographic}/gu, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!raw) return res.status(400).json({ error: "text required" });
      const arabicLetters = (raw.match(/[؀-ۿ]/g) || []).length;
      const lang = arabicLetters > raw.replace(/\s/g, "").length * 0.3 ? "ar" : "en";
      const p = voices.get(bot);
      const r = await tts.speak(raw.slice(0, 1200), {
        lang,
        voice: p.enVoice,
        speed: lang === "ar" ? p.arSpeed : p.enSpeed,
        pitch: lang === "ar" ? p.arPitch : p.enPitch,
        pitchRange: lang === "ar" ? p.arRange : p.enRange,
      });
      res.json({ audioUrl: `/api/audio/${r.file}`, durationMs: r.durationMs, lang });
    } catch (e) {
      fail(res, e);
    }
  });

  // ---- Standup ----
  router.get("/standup/config", (_req, res) => res.json(standup.getConfig()));
  router.put("/standup/config", (req, res) => res.json(standup.setConfig(req.body || {})));
  router.post("/standup/start", async (req, res) => {
    try {
      const lang = req.body?.lang === "ar" ? "ar" : "en";
      const m = await standup.run({ lang, botIds: req.body?.botIds, userJoined: Boolean(req.body?.userJoined) });
      res.status(201).json(m);
    } catch (e) {
      fail(res, e, 400);
    }
  });
  router.post("/standup/:id/stop", (req, res) => {
    standup.abort(req.params.id);
    res.json({ ok: true });
  });
  // The user speaks in a live standup: hand the words to the engine, then answer the request here
  // so bots do not also reply through the generic meeting route.
  router.post("/meetings/:id/utterance", (req, res, next) => {
    const text = String(req.body?.text || "").trim();
    if (text && standup.isRunning(req.params.id)) {
      const m = standup.userSpoke(req.params.id, text, String(req.body?.speaker || db.getSettings().userName || "You"));
      if (m) return res.json(m);
    }
    next();
  });
  // Any ended meeting is poured into the Brain.
  router.post("/meetings/:id/end", (req, res, next) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (m && m.kind !== "standup") {
      standup.abort(m.id);
      const said = m.transcript.map((t) => `${t.speaker}: ${t.text}`).join("\n");
      if (said.trim()) {
        brain.remember({
          companyId: m.companyId,
          kind: "meeting",
          source: `meeting:${m.id}`,
          title: m.title,
          content: said.slice(0, 2400),
          tags: [m.platform],
        });
      }
    } else if (m) {
      standup.abort(m.id);
    }
    next();
  });

  return router;
}
