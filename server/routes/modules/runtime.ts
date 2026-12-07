import path from "node:path";
import express, { type Router } from "express";
import { v4 as uuid } from "uuid";
import { asyncHandler, type ApiRouteContext } from "../context.js";

export function createRuntimeRouter(ctx: ApiRouteContext): Router {
  const { db, computer, orchestrator, proactiveEngine, meetingEngine, emitEvent } = ctx;
  const router = express.Router();

  // ---- Bot Computer ----
  router.get("/bots/:botId/computer/files", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const rel = typeof req.query.path === "string" ? req.query.path : "";
    res.json(computer.listFiles(bot.workspaceDir, rel));
  });
  router.get("/bots/:botId/computer/file", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const rel = String(req.query.path || "");
    try {
      res.json({ path: rel, content: computer.readFile(bot.workspaceDir, rel) });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post("/bots/:botId/computer/file", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    const entry = computer.writeFile(
      bot.workspaceDir,
      String(req.body.path),
      String(req.body.content || "")
    );
    res.json(entry);
  });
  router.delete("/bots/:botId/computer/file", (req, res) => {
    const bot = db.getBot(req.params.botId);
    if (!bot) return res.status(404).json({ error: "Bot not found" });
    computer.deleteFile(bot.workspaceDir, String(req.query.path || ""));
    res.json({ ok: true });
  });
  router.post(
    "/bots/:botId/computer/terminal",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      const out = await computer.runTerminal(
        bot.id,
        bot.workspaceDir,
        String(req.body.command || "")
      );
      db.logAudit(
        bot.id,
        "user",
        "computer.terminal",
        "allowed",
        String(req.body.command || "")
      );
      res.json(out);
    })
  );
  router.get(
    "/bots/:botId/computer/browser",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      try {
        res.json(await computer.getSnapshotFrame(bot.id, bot.workspaceDir));
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post(
    "/bots/:botId/computer/browser/navigate",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      try {
        res.json(
          await computer.navigate(bot.id, bot.workspaceDir, String(req.body.url || ""))
        );
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post(
    "/bots/:botId/computer/browser/click",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      try {
        res.json(
          await computer.clickAt(
            bot.id,
            bot.workspaceDir,
            Number(req.body.x),
            Number(req.body.y)
          )
        );
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post(
    "/bots/:botId/computer/browser/type",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      try {
        res.json(
          await computer.typeText(
            bot.id,
            bot.workspaceDir,
            String(req.body.text || ""),
            Boolean(req.body.pressEnter)
          )
        );
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post(
    "/bots/:botId/computer/browser/scroll",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.botId);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      try {
        res.json(
          await computer.scroll(
            bot.id,
            bot.workspaceDir,
            Number(req.body.deltaY || 300)
          )
        );
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  // ---- Ego Lite Agentic Browser Live Preview & Control ----
  router.get("/ego-lite/status", (_req, res) => {
    res.json(computer.egoLite.getStatus());
  });

  const resolveWsDir = (botId: string) => {
    const bot = db.getBot(botId);
    return bot?.workspaceDir || path.join(db.dataDir, "workspaces", "shared");
  };

  router.get(
    "/ego-lite/frame",
    asyncHandler(async (req, res) => {
      const botId = String(req.query.botId || "shared");
      try {
        if (computer.egoLite.isAvailable()) {
          res.json(await computer.egoLite.getFrame(botId));
        } else {
          res.json(await computer.getSnapshotFrame(botId, resolveWsDir(botId)));
        }
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  router.post(
    "/ego-lite/navigate",
    asyncHandler(async (req, res) => {
      const botId = String(req.body.botId || "shared");
      const url = String(req.body.url || "https://example.com");
      try {
        if (computer.egoLite.isAvailable()) {
          res.json(await computer.egoLite.navigate(botId, url));
        } else {
          res.json(await computer.navigate(botId, resolveWsDir(botId), url));
        }
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  router.post(
    "/ego-lite/click",
    asyncHandler(async (req, res) => {
      const botId = String(req.body.botId || "shared");
      try {
        if (computer.egoLite.isAvailable()) {
          if (typeof req.body.text === "string" && req.body.text.trim()) {
            res.json(await computer.egoLite.clickText(botId, req.body.text.trim()));
          } else {
            res.json(
              await computer.egoLite.clickAt(
                botId,
                Number(req.body.x || 0),
                Number(req.body.y || 0)
              )
            );
          }
        } else {
          res.json(
            await computer.clickAt(
              botId,
              resolveWsDir(botId),
              Number(req.body.x || 0),
              Number(req.body.y || 0)
            )
          );
        }
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  router.post(
    "/ego-lite/type",
    asyncHandler(async (req, res) => {
      const botId = String(req.body.botId || "shared");
      try {
        if (computer.egoLite.isAvailable()) {
          res.json(
            await computer.egoLite.typeText(
              botId,
              String(req.body.text || ""),
              Boolean(req.body.pressEnter),
              typeof req.body.target === "string" ? req.body.target : undefined
            )
          );
        } else {
          res.json(
            await computer.typeText(
              botId,
              resolveWsDir(botId),
              String(req.body.text || ""),
              Boolean(req.body.pressEnter)
            )
          );
        }
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  router.post(
    "/ego-lite/scroll",
    asyncHandler(async (req, res) => {
      const botId = String(req.body.botId || "shared");
      try {
        if (computer.egoLite.isAvailable()) {
          res.json(await computer.egoLite.scroll(botId, Number(req.body.deltaY || 400)));
        } else {
          res.json(
            await computer.scroll(botId, resolveWsDir(botId), Number(req.body.deltaY || 400))
          );
        }
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  router.post(
    "/ego-lite/snapshot",
    asyncHandler(async (req, res) => {
      const botId = String(req.body.botId || "shared");
      try {
        if (!computer.egoLite.isAvailable()) {
          return res.status(400).json({ error: "Ego Lite binary is not installed" });
        }
        res.json(await computer.egoLite.snapshot(botId));
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  // ---- Meetings & Browser Listening ----
  router.get("/meetings", (_req, res) => {
    const companyId = db.getSettings().activeCompanyId;
    res.json(db.listMeetings(companyId || undefined));
  });
  router.post(
    "/meetings",
    asyncHandler(async (req, res) => {
      const meetingUrl = String(req.body.meetingUrl || "").trim();
      const detectedPlatform = /zoom\.us/i.test(meetingUrl)
        ? "Zoom"
        : /meet\.google\.com/i.test(meetingUrl)
        ? "Google Meet"
        : /teams\.microsoft|teams\.live/i.test(meetingUrl)
        ? "Microsoft Teams"
        : req.body.platform || "Google Meet";

      const m = {
        id: `mtg-${uuid().slice(0, 8)}`,
        companyId: req.body.companyId || db.getSettings().activeCompanyId || "",
        title: String(req.body.title || (meetingUrl ? `${detectedPlatform} Room` : "Team Sync")),
        platform: detectedPlatform,
        meetingUrl,
        browserListening: false,
        botIds: req.body.botIds || [],
        status: "live" as const,
        transcript: [],
        actionItems: [],
        startedAt: new Date().toISOString(),
        endedAt: null,
      };
      db.saveMeeting(m);

      if (meetingUrl && req.body.joinViaBrowser !== false) {
        try {
          const joined = await meetingEngine.joinMeetingViaBrowser(m, meetingUrl);
          return res.status(201).json(joined.meeting);
        } catch (err) {
          return res
            .status(201)
            .json({ ...m, joinError: err instanceof Error ? err.message : String(err) });
        }
      }

      res.status(201).json(m);
    })
  );

  router.post(
    "/meetings/:id/join-browser",
    asyncHandler(async (req, res) => {
      const m = db.listMeetings().find((x) => x.id === req.params.id);
      if (!m) return res.status(404).json({ error: "Meeting not found" });
      const url = String(req.body.url || m.meetingUrl || "").trim();
      if (!url)
        return res
          .status(400)
          .json({ error: "Meeting URL required (Zoom / Google Meet / Teams)" });
      try {
        const joined = await meetingEngine.joinMeetingViaBrowser(m, url);
        res.json(joined);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  router.get(
    "/meetings/:id/browser-frame",
    asyncHandler(async (req, res) => {
      const m = db.listMeetings().find((x) => x.id === req.params.id);
      if (!m) return res.status(404).json({ error: "Meeting not found" });
      try {
        const frame = await meetingEngine.getMeetingBrowserFrame(m);
        res.json(frame || { url: m.meetingUrl || "", title: m.title, imageDataUrl: "" });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );

  router.post("/meetings/:id/toggle-listen", (req, res) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: "Meeting not found" });
    m.browserListening =
      req.body.enabled !== undefined ? Boolean(req.body.enabled) : !m.browserListening;
    db.saveMeeting(m);
    emitEvent("meeting.updated", m);
    res.json(m);
  });

  router.post(
    "/meetings/:id/utterance",
    asyncHandler(async (req, res) => {
      const m = db.listMeetings().find((x) => x.id === req.params.id);
      if (!m) return res.status(404).json({ error: "Meeting not found" });
      const nowTime = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      m.transcript.push({
        id: `tr-${uuid().slice(0, 6)}`,
        speaker: req.body.speaker || db.getSettings().userName || "You",
        isBot: false,
        text: String(req.body.text || ""),
        timestamp: nowTime,
      });
      const bots = db
        .listBots(m.companyId || undefined)
        .filter((b) => m.botIds.includes(b.id));
      if (bots.length > 0 && req.body.askBots !== false) {
        const lead = bots[0];
        const reply = await orchestrator.runSingleBotTurn(
          lead,
          "bot",
          lead.id,
          `[Live Meeting "${m.title}" on ${m.platform}] ${req.body.speaker || "User"} said: "${req.body.text}". Reply concisely in 1-2 spoken sentences and propose any follow-up.`
        );
        m.transcript.push({
          id: `tr-${uuid().slice(0, 6)}`,
          speaker: lead.name,
          isBot: true,
          text: reply.content,
          timestamp: nowTime,
        });
        if (
          /follow|draft|send|schedule|update|prep|check|task|مهمة|ابعث|جهز/i.test(
            String(req.body.text)
          )
        ) {
          m.actionItems.push({
            id: `act-${uuid().slice(0, 6)}`,
            title: String(req.body.text).slice(0, 80),
            assignedBotId: lead.id,
            status: "queued",
          });
        }
      }
      db.saveMeeting(m);
      emitEvent("meeting.updated", m);
      res.json(m);
    })
  );

  router.post("/meetings/:id/end", (req, res) => {
    const m = db.listMeetings().find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ error: "Meeting not found" });
    m.status = "ended";
    m.browserListening = false;
    m.endedAt = new Date().toISOString();
    db.saveMeeting(m);
    for (const bid of m.botIds) {
      db.updateBot(bid, { status: "idle", statusText: "" });
    }
    emitEvent("meeting.updated", m);
    res.json(m);
  });

  // ---- Two-Way Bot Voice Calls ----
  router.get("/calls", (req, res) => {
    const companyId =
      typeof req.query.companyId === "string"
        ? req.query.companyId
        : db.getSettings().activeCompanyId;
    res.json(meetingEngine.listCalls(companyId || undefined));
  });
  router.post(
    "/bots/:id/call",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.id);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      try {
        const call = await meetingEngine.startCall(bot, {
          reason: req.body?.reason,
          initiatedBy: req.body?.initiatedBy || "bot",
        });
        res.status(201).json(call);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post("/calls/:id/accept", (req, res) => {
    try {
      res.json(meetingEngine.acceptCall(req.params.id));
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  router.post(
    "/calls/:id/message",
    asyncHandler(async (req, res) => {
      try {
        const text = String(req.body?.text || "").trim();
        if (!text) return res.status(400).json({ error: "Voice text required" });
        res.json(await meetingEngine.sendCallTurn(req.params.id, text));
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    })
  );
  router.post("/calls/:id/end", (req, res) => {
    try {
      res.json(meetingEngine.endCall(req.params.id));
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ---- Proactive Bots & Unread ----
  router.post(
    "/bots/:id/proactive",
    asyncHandler(async (req, res) => {
      const bot = db.getBot(req.params.id);
      if (!bot) return res.status(404).json({ error: "Bot not found" });
      const msg = await proactiveEngine.initiateConversation(bot, req.body?.reason);
      res.json({ message: msg });
    })
  );

  router.post("/bots/:id/mark-read", (req, res) => {
    const updated = db.updateBot(req.params.id, { unreadCount: 0 });
    res.json(updated || { ok: true });
  });

  return router;
}
