import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createDabotServer, type DabotServerHandle } from "../server/index.ts";
import { AcpBridgeManager, matchModelChoice, resolveSpawnTarget } from "../server/asp/acpClient.ts";
import { discoverUserClis } from "../server/asp/cliDiscovery.ts";
import { classifyRisk } from "../server/engine/permissions.ts";

const MOCK_ACP_AGENT = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "mock-acp-agent.mjs");

async function waitFor<T>(fn: () => Promise<T | null | undefined>, timeoutMs = 10_000, everyMs = 50): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > until) throw new Error("waitFor timed out");
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

interface StepLite {
  id: string;
  kind: string;
  title: string;
  status: string;
  approvalId?: string | null;
  durationMs?: number;
}

let handle: DabotServerHandle;
let tmpDir: string;
let baseUrl: string;
let company1Id: string;
let bot1Id: string;

before(async () => {
  process.env.DABOT_DISABLE_EGO_LITE = "1";
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dabot-test-"));
  handle = await createDabotServer({ port: 0, dataDir: tmpDir });
  baseUrl = `http://127.0.0.1:${handle.port}`;
});

after(async () => {
  await handle.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Dabot Full-Stack: Clean Onboarding, Multi-Company, Tasks, CRM, ASP & Computer", () => {
  it("boots completely clean with zero dummy data", async () => {
    const res = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      companies: unknown[];
      bots: unknown[];
      tasks: unknown[];
      crmDeals: unknown[];
      crmContacts: unknown[];
      vaultEntries: unknown[];
      settings: { onboardingCompleted: boolean };
      providers: Array<{ id: string }>;
      templates: Array<{ id: string }>;
    };
    assert.equal(data.companies.length, 0);
    assert.equal(data.bots.length, 0);
    assert.equal(data.tasks.length, 0);
    assert.equal(data.crmDeals.length, 0);
    assert.equal(data.crmContacts.length, 0);
    assert.equal(data.vaultEntries.length, 0);
    assert.equal(data.settings.onboardingCompleted, false);
    assert.ok(data.providers.some((p) => p.id === "asp-cli"));
    assert.ok(data.templates.length >= 6);
  });

  it("completes onboarding to create Company #1 and starter Bot", async () => {
    const res = await fetch(`${baseUrl}/api/onboarding/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userName: "Omar",
        companyName: "Alpha Tech",
        industry: "SaaS",
        starterTemplateIds: ["tpl-chief-of-staff"],
      }),
    });
    assert.equal(res.status, 201);
    const json = (await res.json()) as {
      company: { id: string; name: string };
      bots: Array<{ id: string; name: string }>;
      settings: { onboardingCompleted: boolean; activeCompanyId: string };
    };
    assert.equal(json.company.name, "Alpha Tech");
    assert.equal(json.bots.length, 1);
    assert.equal(json.settings.onboardingCompleted, true);
    company1Id = json.company.id;
    bot1Id = json.bots[0].id;
  });

  it("supports multiple companies with isolated Bots, Tasks, and CRM", async () => {
    // Create Task & CRM in Company 1
    const tRes = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: company1Id,
        title: "Prepare Q1 roadmap",
        priority: "high",
        assignedBotId: bot1Id,
      }),
    });
    assert.equal(tRes.status, 201);
    const task = (await tRes.json()) as { id: string };

    // Run Bot on Task
    const runRes = await fetch(`${baseUrl}/api/tasks/${task.id}/run-bot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ botId: bot1Id }),
    });
    assert.equal(runRes.status, 200);
    const runJson = (await runRes.json()) as { task: { status: string; lastBotOutput: string } };
    assert.equal(runJson.task.status, "review");
    assert.ok(runJson.task.lastBotOutput.length > 0);

    // Create CRM Contact & Deal in Company 1
    const cRes = await fetch(`${baseUrl}/api/crm/contacts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyId: company1Id, name: "Karim", email: "karim@client.io", accountName: "Beta Corp" }),
    });
    assert.equal(cRes.status, 201);
    const contact = (await cRes.json()) as { id: string };

    const dRes = await fetch(`${baseUrl}/api/crm/deals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: company1Id,
        title: "Beta Annual License",
        accountName: "Beta Corp",
        contactId: contact.id,
        valueUsd: 18000,
        ownerBotId: bot1Id,
      }),
    });
    assert.equal(dRes.status, 201);
    const deal = (await dRes.json()) as { id: string };

    const askRes = await fetch(`${baseUrl}/api/crm/deals/${deal.id}/ask-bot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ botId: bot1Id }),
    });
    assert.equal(askRes.status, 200);

    // Create Company #2 and verify isolation
    const comp2Res = await fetch(`${baseUrl}/api/companies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Delta Logistics", industry: "Supply Chain" }),
    });
    assert.equal(comp2Res.status, 201);
    const comp2 = (await comp2Res.json()) as { id: string };

    const boot2 = (await (await fetch(`${baseUrl}/api/bootstrap?companyId=${comp2.id}`)).json()) as {
      companies: unknown[];
      bots: unknown[];
      tasks: unknown[];
      crmDeals: unknown[];
    };
    assert.equal(boot2.companies.length, 2);
    assert.equal(boot2.bots.length, 0);
    assert.equal(boot2.tasks.length, 0);
    assert.equal(boot2.crmDeals.length, 0);

    // Switch back to Company #1
    await fetch(`${baseUrl}/api/companies/${company1Id}/select`, { method: "POST" });
  });

  it("encrypts vault secrets, exposes ASP/1.0 CLI bridge, Reviewer gate, and Bot Computer", async () => {
    const vRes = await fetch(`${baseUrl}/api/vault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "Stripe",
        label: "Alpha Billing",
        username: "finance@alpha.io",
        secret: "rk_live_987654321secret",
      }),
    });
    assert.equal(vRes.status, 201);
    const entry = (await vRes.json()) as { secretMasked: string };
    assert.ok(!entry.secretMasked.includes("987654321secret"));

    const execRes = await fetch(`${baseUrl}/api/asp/rpc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "asp.cli.exec",
        params: { cliId: "cli-node", input: "console.log('asp-clean-ok')" },
      }),
    });
    const execJson = (await execRes.json()) as { result: { exitCode: number; stdout: string } };
    assert.equal(execJson.result.exitCode, 0);
    assert.match(execJson.result.stdout, /asp-clean-ok/);

    // Risky request: the run pauses on an inline permission step until the human decides.
    const sendPromise = fetch(`${baseUrl}/api/messages/bot/${bot1Id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "send emails to partners immediately" }),
    });
    const pending = await waitFor(async () => {
      const list = (await (await fetch(`${baseUrl}/api/approvals`)).json()) as Array<{
        id: string;
        status: string;
        actionType: string;
        botId: string;
      }>;
      return list.find((a) => a.status === "pending" && a.botId === bot1Id && a.actionType === "send");
    });
    const decide = await fetch(`${baseUrl}/api/approvals/${pending.id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "discarded" }),
    });
    assert.equal(decide.status, 200);
    const sendJson = (await (await sendPromise).json()) as {
      replies: Array<{ content: string; cardType: string; cardPayload: { streaming?: boolean; steps?: StepLite[] } }>;
    };
    const reply = sendJson.replies[0];
    assert.equal(reply.cardPayload.streaming, false);
    const permStep = reply.cardPayload.steps?.find((st) => st.kind === "permission");
    assert.ok(permStep, "permission step recorded on the run");
    assert.equal(permStep.status, "denied");
    assert.equal(permStep.approvalId, pending.id);

    const termRes = await fetch(`${baseUrl}/api/bots/${bot1Id}/computer/terminal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "node -e \"console.log(7*6)\"" }),
    });
    const termJson = (await termRes.json()) as { exitCode: number; stdout: string };
    assert.equal(termJson.exitCode, 0);
    assert.match(termJson.stdout, /42/);
  });

  it("supports Task priority/completion%/schedule, Bot assigning tasks to Human, Proactive chat, Rate Limit, Automations & no Computer Use", async () => {
    // 1. Task with priority, completionPercent, and dates
    const tRes = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: company1Id,
        title: "Timed audit",
        priority: "urgent",
        completionPercent: 40,
        startDate: "2026-12-02",
        dueDate: "2026-12-05",
        scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
        recurrence: "daily",
        autoRunAtSchedule: true,
        assignedBotId: bot1Id,
      }),
    });
    assert.equal(tRes.status, 201);
    const tCreated = (await tRes.json()) as { priority: string; completionPercent: number; recurrence: string };
    assert.equal(tCreated.priority, "urgent");
    assert.equal(tCreated.completionPercent, 40);
    assert.equal(tCreated.recurrence, "daily");

    // 2. Bot assigns a task directly to the human user
    const assignRes = await fetch(`${baseUrl}/api/messages/bot/${bot1Id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "assign me a task to sign the vendor MSA" }),
    });
    assert.equal(assignRes.status, 200);
    const assignJson = (await assignRes.json()) as { replies: Array<{ cardType: string }> };
    assert.equal(assignJson.replies[0].cardType, "agent_action");

    const tasksAfter = (await (await fetch(`${baseUrl}/api/tasks?companyId=${company1Id}`)).json()) as Array<{
      title: string;
      assignedToType: string;
      assignedHuman: string;
    }>;
    assert.ok(tasksAfter.some((t) => t.title.includes("sign the vendor MSA") && t.assignedToType === "human"));

    // 3. Proactive conversation initiated by Bot
    const proRes = await fetch(`${baseUrl}/api/bots/${bot1Id}/proactive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Overdue check" }),
    });
    assert.equal(proRes.status, 200);
    const proJson = (await proRes.json()) as { message: { cardType: string } };
    assert.equal(proJson.message.cardType, "proactive_alert");

    // 4. Automations: trigger on crm.deal_created -> assign task to human
    const autRes = await fetch(`${baseUrl}/api/automations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: company1Id,
        name: "Deal Follow-up Automation",
        triggerType: "crm.deal_created",
        actionType: "create_task_for_human",
        actionConfig: { title: "Review newly created deal", priority: "high" },
        botId: bot1Id,
      }),
    });
    assert.equal(autRes.status, 201);
    const aut = (await autRes.json()) as { id: string };
    const runAutRes = await fetch(`${baseUrl}/api/automations/${aut.id}/run`, { method: "POST" });
    assert.equal(runAutRes.status, 200);
    const autAfter = (await runAutRes.json()) as { runCount: number };
    assert.equal(autAfter.runCount, 1);

    // 5. Rate limiter enforcement
    await fetch(`${baseUrl}/api/bots/${bot1Id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rateLimitPerMinute: 1 }),
    });
    await fetch(`${baseUrl}/api/messages/bot/${bot1Id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "ping 1" }),
    });
    const rlRes = await fetch(`${baseUrl}/api/messages/bot/${bot1Id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "ping 2" }),
    });
    const rlJson = (await rlRes.json()) as { replies: Array<{ cardPayload: { rateLimited?: boolean } }> };
    assert.equal(rlJson.replies[0].cardPayload.rateLimited, true);

    // 6. Computer Use (Host PC / cua desktop) is removed; only Browser Use remains
    for (const route of ["/api/host/click", `/api/bots/${bot1Id}/cua/start`]) {
      const removed = await fetch(`${baseUrl}${route}`, { method: "POST" });
      assert.equal(removed.status, 404, `${route} should be gone`);
    }
  });

  it("exposes Dec 2026 models, Composio Hub config/docs, Multi-Agent Group Chat Roundtable & Voice Calls", async () => {
    // 1. Reset rate limit so subsequent bot calls succeed
    await fetch(`${baseUrl}/api/bots/${bot1Id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rateLimitPerMinute: 30 }),
    });

    // 2. Dec 2026 Models + Composio status & CEO toolkits
    const boot = (await (await fetch(`${baseUrl}/api/bootstrap?companyId=${company1Id}`)).json()) as {
      providers: Array<{ id: string; models: string[] }>;
      ceoToolkits: Array<{ slug: string }>;
    };
    const openai = boot.providers.find((p) => p.id === "openai");
    const anthropic = boot.providers.find((p) => p.id === "anthropic");
    const gemini = boot.providers.find((p) => p.id === "gemini");
    const xai = boot.providers.find((p) => p.id === "xai");
    assert.ok(openai?.models.includes("gpt-6.2-sol"));
    assert.ok(anthropic?.models.includes("claude-opus-5-5"));
    assert.ok(gemini?.models.includes("gemini-4-carbon"));
    assert.ok(xai?.models.includes("grok-4.7"));
    assert.ok(boot.ceoToolkits.length >= 25);

    // 3. Encrypt Composio API key cleanly & inspect docs
    const compSave = await fetch(`${baseUrl}/api/composio/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: "comp_test_secret_998877", userIdPrefix: "ceo_test" }),
    });
    assert.equal(compSave.status, 200);
    const compJson = (await compSave.json()) as { configured: boolean; apiKeyMasked: string; userIdPrefix: string };
    assert.equal(compJson.configured, true);
    assert.ok(!compJson.apiKeyMasked.includes("998877"));
    assert.equal(compJson.userIdPrefix, "ceo_test");

    // 4. Multi-Agent Group Chat + Roundtable
    const chRes = await fetch(`${baseUrl}/api/channels`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: company1Id,
        name: "ceo-war-room",
        topic: "Q4 Strategic Sync",
        botIds: [bot1Id],
      }),
    });
    assert.equal(chRes.status, 201);
    const ch = (await chRes.json()) as { id: string; name: string };
    assert.equal(ch.name, "ceo-war-room");

    const rtRes = await fetch(`${baseUrl}/api/channels/${ch.id}/discuss`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Align Q4 goals", rounds: 1 }),
    });
    assert.equal(rtRes.status, 200);
    const rtJson = (await rtRes.json()) as { replies: unknown[] };
    assert.ok(rtJson.replies.length >= 1);

    // 5. Two-way Bot Voice Call lifecycle
    const callRes = await fetch(`${baseUrl}/api/bots/${bot1Id}/call`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Executive sync", initiatedBy: "bot" }),
    });
    assert.equal(callRes.status, 201);
    const call = (await callRes.json()) as { id: string; status: string };
    assert.equal(call.status, "ringing");

    const accRes = await fetch(`${baseUrl}/api/calls/${call.id}/accept`, { method: "POST" });
    assert.equal(accRes.status, 200);
    const turnRes = await fetch(`${baseUrl}/api/calls/${call.id}/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Summarize today priorities" }),
    });
    assert.equal(turnRes.status, 200);
    const endRes = await fetch(`${baseUrl}/api/calls/${call.id}/end`, { method: "POST" });
    assert.equal(endRes.status, 200);

    // 6. Dual ACP + ASP Server & IDE Discovery
    const idesRes = await fetch(`${baseUrl}/api/ides`);
    assert.equal(idesRes.status, 200);
    const ides = (await idesRes.json()) as Array<{ id: string; name: string }>;
    assert.ok(ides.some((i) => i.id === "ide-vscode" || i.id === "ide-zed"));

    const acpInit = await (
      await fetch(`${baseUrl}/api/acp/rpc`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: 1 } }),
      })
    ).json() as { result: { protocolVersion: number; agentInfo: { name: string } } };
    assert.equal(acpInit.result.protocolVersion, 1);
    assert.match(acpInit.result.agentInfo.name, /Dabot/);

    const acpSess = await (
      await fetch(`${baseUrl}/api/acp/rpc`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "session/new", params: { botId: bot1Id } }),
      })
    ).json() as { result: { sessionId: string; configOptions: unknown[] } };
    assert.ok(acpSess.result.sessionId.startsWith("acp_ses_"));
    assert.ok(Array.isArray(acpSess.result.configOptions));

    const acpPrompt = await (
      await fetch(`${baseUrl}/api/acp/rpc`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "session/prompt",
          params: { sessionId: acpSess.result.sessionId, prompt: [{ type: "text", text: "Hello via ACP" }] },
        }),
      })
    ).json() as { result: { stopReason: string; text: string } };
    assert.equal(acpPrompt.result.stopReason, "end_turn");
    assert.ok(acpPrompt.result.text.length > 0);
  });
  it("streams replies over WebSocket: placeholder, deltas, steps with timing, final update", async () => {
    const wsUrl = baseUrl.replace("http://", "ws://") + "/ws";
    const ws = new WebSocket(wsUrl);
    const events: Array<{ event: string; payload: Record<string, unknown> }> = [];
    ws.onmessage = (evt) => {
      try {
        events.push(JSON.parse(String(evt.data)));
      } catch {
        // ignore
      }
    };
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("ws error"));
    });

    const res = await fetch(`${baseUrl}/api/messages/bot/${bot1Id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Give me a short status summary of my workspace" }),
    });
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      replies: Array<{ id: string; content: string; cardPayload: { streaming?: boolean; steps?: StepLite[]; totalMs?: number } }>;
    };
    const reply = json.replies[0];
    await waitFor(async () => events.some((e) => e.event === "message.updated" && e.payload.id === reply.id));
    ws.close();

    const created = events.find((e) => e.event === "message.created" && e.payload.id === reply.id);
    assert.ok(created, "placeholder message created before the reply finished");
    assert.equal((created.payload.cardPayload as { streaming?: boolean }).streaming, true);

    const deltas = events.filter((e) => e.event === "message.delta" && e.payload.messageId === reply.id);
    assert.ok(deltas.length >= 1, "at least one text delta streamed");
    const streamed = deltas.map((d) => String(d.payload.replaceText ?? "") + String(d.payload.textDelta ?? "")).join("");
    assert.ok(streamed.length > 0);

    const steps = events.filter((e) => e.event === "message.step" && e.payload.messageId === reply.id);
    assert.ok(steps.some((e) => (e.payload.step as StepLite).kind === "model"), "model-call step streamed");

    assert.equal(reply.cardPayload.streaming, false);
    assert.ok(reply.content.length > 0);
    const modelStep = reply.cardPayload.steps?.find((st) => st.kind === "model");
    assert.ok(modelStep && modelStep.status === "done" && typeof modelStep.durationMs === "number");
    assert.equal(typeof reply.cardPayload.totalMs, "number");
  });

  it("logs voice calls in chat with start time and duration", async () => {
    const start = (await (
      await fetch(`${baseUrl}/api/bots/${bot1Id}/call`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Quick sync", initiatedBy: "user" }),
      })
    ).json()) as { id: string };
    assert.ok(start.id);
    const end = await fetch(`${baseUrl}/api/calls/${start.id}/end`, { method: "POST" });
    assert.equal(end.status, 200);
    const msgs = (await (await fetch(`${baseUrl}/api/messages/bot/${bot1Id}`)).json()) as Array<{
      cardType: string;
      content: string;
      cardPayload: { logKind?: string; callId?: string; durationMs?: number };
    }>;
    const logs = msgs.filter((m) => m.cardType === "event_log" && m.cardPayload.callId === start.id);
    assert.ok(logs.some((m) => m.cardPayload.logKind === "call_started"));
    const ended = logs.find((m) => m.cardPayload.logKind === "call_ended");
    assert.ok(ended);
    assert.equal(typeof ended.cardPayload.durationMs, "number");
    assert.match(ended.content, /duration/);
  });

  it("classifies downloads, purchases and sends as needing permission", () => {
    assert.equal(classifyRisk("please download the installer").kind, "download");
    assert.equal(classifyRisk("buy me the blue headphones").kind, "purchase");
    assert.equal(classifyRisk("send emails to all partners").kind, "send");
    assert.equal(classifyRisk("\u0646\u0632\u0651\u0644 \u0627\u0644\u0628\u0631\u0646\u0627\u0645\u062c").kind, "download");
    assert.equal(classifyRisk("\u0627\u0634\u062a\u0631\u064a \u0627\u0644\u0643\u062a\u0627\u0628").kind, "purchase");
    assert.equal(classifyRisk("summarize my tasks").kind, null);
  });
});

describe("ACP client against a mock ACP agent (stdio JSON-RPC)", () => {
  const cwd = () => fs.mkdtempSync(path.join(os.tmpdir(), "dabot-acp-mock-"));

  it("streams thinking + text, applies the requested model and returns the reply", async () => {
    const bridge = new AcpBridgeManager();
    const seen: Array<Record<string, unknown>> = [];
    try {
      const res = await bridge.promptAcpAgent({
        command: process.execPath,
        args: [MOCK_ACP_AGENT],
        cwd: cwd(),
        prompt: "Reply with pong",
        model: "mock/smart",
        timeoutMs: 15_000,
        onEvent: (e) => seen.push(e as unknown as Record<string, unknown>),
      });
      assert.equal(res.text, "pong (mock/smart)");
      assert.equal(res.thinking, "Thinking about the request.");
      assert.equal(res.stopReason, "end_turn");
      assert.ok(seen.filter((e) => e.type === "text").length >= 2, "text arrived in several chunks");
      assert.ok(seen.some((e) => e.type === "thinking"));
    } finally {
      bridge.closeAll();
    }
  });

  it("routes session/request_permission to the permission handler (allow and deny)", async () => {
    const bridge = new AcpBridgeManager();
    try {
      const asked: string[] = [];
      const allowed = await bridge.promptAcpAgent({
        command: process.execPath,
        args: [MOCK_ACP_AGENT],
        cwd: cwd(),
        prompt: "TOOL please",
        timeoutMs: 15_000,
        requestPermission: async (r) => {
          asked.push(r.title);
          return true;
        },
      });
      assert.equal(allowed.text, "tool allowed");
      assert.deepEqual(asked, ["Write notes.txt"]);

      const steps: Array<Record<string, unknown>> = [];
      const denied = await bridge.promptAcpAgent({
        command: process.execPath,
        args: [MOCK_ACP_AGENT],
        cwd: cwd(),
        prompt: "TOOL again",
        timeoutMs: 15_000,
        onEvent: (e) => {
          if (e.type === "step") steps.push(e as unknown as Record<string, unknown>);
        },
        requestPermission: async () => false,
      });
      assert.equal(denied.text, "tool denied");
      const toolSteps = steps.filter((st) => String(st.id || "").startsWith("acp-call-1"));
      assert.ok(toolSteps.length >= 2, "tool call streamed as a step");
      assert.equal(toolSteps[toolSteps.length - 1].status, "failed");
    } finally {
      bridge.closeAll();
    }
  });

  it("handles grouped model lists, JSON-string values and maps reasoning effort (DeepSeek Harness style)", async () => {
    const bridge = new AcpBridgeManager();
    try {
      // Pick by display name, ask for the Dabot "xhigh" level -> nearest offered level is "max".
      const res = await bridge.promptAcpAgent({
        command: process.execPath,
        args: [MOCK_ACP_AGENT, "--grouped"],
        cwd: cwd(),
        prompt: "hello",
        model: "Pro-2",
        reasoningEffort: "xhigh",
        timeoutMs: 15_000,
      });
      assert.equal(res.text, 'pong ([\"route-b\",\"pro\"]|max)'.replace(/\\/g, ""));
      assert.match(res.modelUsed, /Pro-2/);
    } finally {
      bridge.closeAll();
    }

    const choices = [
      { value: '["route-a","fast"]', name: "Fast-1", group: "route-a" },
      { value: '["route-b","pro"]', name: "Pro-2", group: "route-b" },
    ];
    assert.equal(matchModelChoice("pro-2", choices)?.value, '["route-b","pro"]');
    assert.equal(matchModelChoice("route-a/Fast-1", choices)?.value, '["route-a","fast"]');
    assert.equal(matchModelChoice("pro", choices)?.value, '["route-b","pro"]');
    assert.equal(matchModelChoice("nope", choices), null);
  });

  it("launches Electron-based CLI shims (dsh.cmd style) through the app exe, not cmd.exe", { skip: process.platform !== "win32" }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dabot-shim-"));
    const appDir = path.join(dir, "My App");
    const binDir = path.join(appDir, "resources", "cli", "bin");
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, "My App.exe"), "");
    fs.mkdirSync(path.join(appDir, "resources", "app"), { recursive: true });
    fs.writeFileSync(path.join(appDir, "resources", "app", "cli.js"), "");
    fs.writeFileSync(
      path.join(binDir, "tool.cmd"),
      '@echo off\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"%~dp0..\\..\\..\\My App.exe" --expose-internals "%~dp0..\\..\\app\\cli.js" %*\r\nexit /b %errorlevel%\r\n'
    );
    const target = resolveSpawnTarget(path.join(binDir, "tool.cmd"), ["--profile", "acp"]);
    assert.equal(target.viaShell, false);
    assert.equal(path.basename(target.bin), "My App.exe");
    assert.equal(target.env?.ELECTRON_RUN_AS_NODE, "1");
    assert.deepEqual(target.args.slice(0, 1), ["--expose-internals"]);
    assert.equal(path.basename(target.args[1]), "cli.js");
    assert.deepEqual(target.args.slice(-2), ["--profile", "acp"]);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("lists Codex, Cursor, Antigravity and DeepSeek Harness as ACP agents", async () => {
    const clis = await discoverUserClis([]);
    const expected: Record<string, string[]> = {
      "cli-codex-acp": [],
      "cli-cursor": ["acp"],
      "cli-antigravity": ["acp"],
      "cli-deepseek-harness": ["--profile", "acp"],
    };
    for (const [id, tailArgs] of Object.entries(expected)) {
      const c = clis.find((x) => x.id === id);
      assert.ok(c, `${id} is listed`);
      assert.equal(c.aspMode, "acp");
      assert.deepEqual(c.defaultArgs.slice(c.defaultArgs.length - tailArgs.length), tailArgs);
      if (!c.installed) assert.ok(c.installHint, `${id} explains how to install it`);
    }
  });

  it("fails fast with the agent's provider error instead of hanging", async () => {
    const bridge = new AcpBridgeManager();
    const t0 = Date.now();
    try {
      await assert.rejects(
        bridge.promptAcpAgent({
          command: process.execPath,
          args: [MOCK_ACP_AGENT],
          cwd: cwd(),
          prompt: "FATAL",
          timeoutMs: 60_000,
        }),
        /Insufficient balance/
      );
      assert.ok(Date.now() - t0 < 15_000, "did not wait for the 60s timeout");
    } finally {
      bridge.closeAll();
    }
  });
});

describe("Group chat: members discuss proactively toward the goal", () => {
  const GROUP_AGENT = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "mock-group-agent.mjs");
  let gHandle: DabotServerHandle;
  let gDir: string;
  let gBase: string;
  let companyId: string;
  const bots: Record<string, { id: string; name: string }> = {};

  const post = async (url: string, body: unknown, method = "POST") =>
    fetch(`${gBase}/api${url}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const channelMessages = async (chId: string) =>
    (await (await fetch(`${gBase}/api/messages/channel/${chId}`)).json()) as Array<{
      id: string;
      senderId: string;
      senderName: string;
      senderType: string;
      content: string;
      cardType: string;
      cardPayload: Record<string, unknown> | null;
    }>;
  const newChannel = async (name: string, botNames: string[], topic = "Ship the launch plan") => {
    const res = await post("/channels", { companyId, name, topic, botIds: botNames.map((n) => bots[n].id) });
    assert.equal(res.status, 201);
    const ch = (await res.json()) as { id: string };
    await gHandle.orchestrator.waitForDiscussion(ch.id); // let the join intros finish
    return ch;
  };

  before(async () => {
    gDir = fs.mkdtempSync(path.join(os.tmpdir(), "dabot-group-"));
    gHandle = await createDabotServer({ port: 0, dataDir: gDir });
    gBase = `http://127.0.0.1:${gHandle.port}`;
    const onboard = await post("/onboarding/complete", {
      userName: "Omar",
      companyName: "Group Co",
      industry: "SaaS",
      starterTemplateIds: [],
    });
    companyId = ((await onboard.json()) as { company: { id: string } }).company.id;
    gHandle.db.addCustomCli({
      id: "cli-mockgroup",
      name: "Mock Group Agent",
      command: process.execPath,
      kind: "ai-agent",
      aspMode: "stdio-prompt",
      defaultArgs: [GROUP_AGENT],
      modelFlag: "",
      effortFlag: "",
      supportedModels: [],
      description: "test agent",
    });
    for (const [name, title] of [
      ["Lead", "Launch strategy planner"],
      ["Helper", "Marketing copywriter"],
      ["Quiet", "Silent observer"],
      ["Newbie", "Support specialist"],
    ]) {
      const b = gHandle.db.createBot({ name, title, companyId, providerId: "asp-cli", cliId: "cli-mockgroup" });
      bots[name] = { id: b.id, name };
    }
  });

  after(async () => {
    await gHandle.close();
    fs.rmSync(gDir, { recursive: true, force: true });
  });

  it("joining agents are logged and introduce themselves", async () => {
    const ch = await newChannel("launch-room", ["Lead", "Helper", "Quiet"]);
    const msgs = await channelMessages(ch.id);
    const joined = msgs.filter((m) => m.cardType === "event_log" && /joined/.test(m.content));
    assert.equal(joined.length, 3);
    const intros = msgs.filter((m) => m.senderType === "bot" && /I'll help the group/.test(m.content));
    // Quiet is silent only in discussion rounds; intros are mandatory for everyone who joins.
    assert.equal(intros.length, 3);
  });

  it("the best-matching member answers, teammates add to it, and silent ones leave no message", async () => {
    const ch = await newChannel("plan-room", ["Helper", "Lead", "Quiet"]);
    const before = (await channelMessages(ch.id)).length;
    const res = await post(`/messages/channel/${ch.id}`, { content: "Let's plan the launch strategy for next week" });
    assert.equal(res.status, 200);
    const out = (await res.json()) as { replies: Array<{ senderName: string; content: string }> };
    assert.equal(out.replies.length, 1);
    assert.equal(out.replies[0].senderName, "Lead", "the launch strategy planner leads");
    assert.match(out.replies[0].content, /answers the request/);

    await gHandle.orchestrator.waitForDiscussion(ch.id);
    const after = (await channelMessages(ch.id)).slice(before);
    const bySender = (n: string) => after.filter((m) => m.senderName === n && m.senderType === "bot");
    assert.ok(bySender("Helper").length >= 1, "a teammate jumped in on their own");
    assert.match(bySender("Helper")[0].content, /new point/);
    assert.equal(bySender("Quiet").length, 0, "a member with nothing to add posts nothing");
    assert.ok(after.every((m) => m.cardPayload?.streaming !== true), "no placeholder is left behind");
    assert.ok(after.every((m) => m.content.trim().length > 0));
  });

  it("an @mentioned member answers first", async () => {
    const ch = await newChannel("mention-room", ["Lead", "Helper"]);
    const res = await post(`/messages/channel/${ch.id}`, { content: "@Helper write the announcement" });
    const out = (await res.json()) as { replies: Array<{ senderName: string }> };
    assert.deepEqual(
      out.replies.map((r) => r.senderName),
      ["Helper"]
    );
    await gHandle.orchestrator.waitForDiscussion(ch.id);
  });

  it("members see teammates' words as teammates', not as their own", async () => {
    const ch = await newChannel("history-room", ["Lead", "Helper"]);
    const res = await post(`/messages/channel/${ch.id}`, { content: "@Lead say something" });
    assert.equal(res.status, 200);
    await gHandle.orchestrator.waitForDiscussion(ch.id);
    const history = (
      gHandle.orchestrator as unknown as {
        buildHistory: (b: unknown, t: string, id: string, ex: string) => Array<{ role: string; content: string }>;
      }
    ).buildHistory(gHandle.db.getBot(bots.Helper.id), "channel", ch.id, "none");
    const leadLine = history.find((h) => /Lead answers the request/.test(h.content));
    assert.ok(leadLine);
    assert.equal(leadLine.role, "user");
    assert.match(leadLine.content, /\[Lead \(teammate\)\]/);
    const own = history.find((h) => /Helper adds a new point/.test(h.content));
    if (own) assert.equal(own.role, "assistant");
  });

  it("proactive discussion can be switched off", async () => {
    const ch = await newChannel("quiet-room", ["Lead", "Helper"]);
    gHandle.db.updateSettings({ groupChatProactive: false });
    try {
      const before = (await channelMessages(ch.id)).length;
      await post(`/messages/channel/${ch.id}`, { content: "Plan the launch strategy" });
      await gHandle.orchestrator.waitForDiscussion(ch.id);
      const added = (await channelMessages(ch.id)).slice(before).filter((m) => m.senderType === "bot");
      assert.equal(added.length, 1, "only the lead answered");
    } finally {
      gHandle.db.updateSettings({ groupChatProactive: true });
    }
  });

  it("adding an agent to an existing group makes it introduce itself", async () => {
    const ch = await newChannel("grow-room", ["Lead", "Helper"]);
    const res = await post(`/channels/${ch.id}`, { botIds: [bots.Lead.id, bots.Helper.id, bots.Newbie.id] }, "PATCH");
    assert.equal(res.status, 200);
    await gHandle.orchestrator.waitForDiscussion(ch.id);
    const msgs = await channelMessages(ch.id);
    assert.ok(msgs.some((m) => m.cardType === "event_log" && /Newbie joined/.test(m.content)));
    assert.ok(msgs.some((m) => m.senderName === "Newbie" && /I'll help the group/.test(m.content)));
  });
});

describe("OutboxAgents: Agency Skills, Auto-Build Onboarding & Multi-Skill Bots", () => {
  it("exposes 200+ agency-agents skills and templates in bootstrap", async () => {
    const res = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      skills: Array<{ id: string; name: string; category: string }>;
      templates: Array<{ id: string }>;
    };
    assert.ok(data.skills.length >= 200, `expected >= 200 skills, got ${data.skills.length}`);
    assert.ok(data.templates.length >= 200);
  });

  it("auto-builds company with war room channel, kickoff tasks, and multi-skill bot", async () => {
    const onbRes = await fetch(`${baseUrl}/api/onboarding/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userName: "Sami",
        companyName: "Outbox Studio",
        industry: "SaaS & Software",
        autoBuildCompany: true,
        starterTemplateIds: [
          "skill-engineering-frontend-developer",
          "skill-sales-outbound-strategist",
        ],
      }),
    });
    assert.equal(onbRes.status, 201);
    const onb = (await onbRes.json()) as {
      company: { id: string; name: string };
      bots: Array<{ id: string; skillIds: string[] }>;
      channel: { id: string; name: string } | null;
    };
    assert.equal(onb.company.name, "Outbox Studio");
    assert.equal(onb.bots.length, 2);
    assert.deepEqual(onb.bots[0].skillIds, ["skill-engineering-frontend-developer"]);
    assert.ok(onb.channel && onb.channel.name === "hq-war-room");

    // Verify kickoff tasks and channel welcome message were created
    const bootRes = await fetch(`${baseUrl}/api/bootstrap?companyId=${onb.company.id}`);
    const boot = (await bootRes.json()) as { tasks: Array<{ title: string }> };
    assert.ok(boot.tasks.length >= 3);

    // Create a multi-skill bot combining 2 agency skills
    const multiRes = await fetch(`${baseUrl}/api/bots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: onb.company.id,
        name: "Fullstack Growth",
        title: "Engineering + Outbound",
        skillIds: ["skill-engineering-frontend-developer", "skill-sales-outbound-strategist"],
      }),
    });
    assert.equal(multiRes.status, 201);
    const multiBot = (await multiRes.json()) as { id: string; skillIds: string[] };
    assert.deepEqual(multiBot.skillIds, [
      "skill-engineering-frontend-developer",
      "skill-sales-outbound-strategist",
    ]);
  });

  it("exposes 6 built-in core skills and 1,000 forecasted prompts", async () => {
    const res = await fetch(`${baseUrl}/api/builtin-skills?q=CRM&limit=20`);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      skills: Array<{ id: string }>;
      prompts: { total: number; matched: number; domains: string[]; items: Array<{ id: string }> };
    };
    assert.equal(json.skills.length, 6);
    assert.equal(json.prompts.total, 1000);
    assert.equal(json.prompts.domains.length, 10);
    assert.ok(json.prompts.matched > 0);
  });
});
