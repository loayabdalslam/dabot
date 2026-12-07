// Minimal ACP agent (JSON-RPC 2.0 over stdio) used by the tests in place of opencode.
// Prompt contains:
//   "FATAL"  -> prints a provider error on stderr and never answers (client must fail fast)
//   "TOOL"   -> asks session/request_permission before a tool call, reports the outcome
//   anything else -> streams a thought + "pong" in chunks
import readline from "node:readline";

let nextId = 1000;
const waiting = new Map();
const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
const update = (sessionId, u) => send({ method: "session/update", params: { sessionId, update: u } });
const request = (method, params) =>
  new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    send({ id, method, params });
  });

const GROUPED = process.argv.includes("--grouped");
let currentModel = GROUPED ? '["route-a","fast"]' : "mock/default";
let currentEffort = "high";

async function handle(msg) {
  if (msg.id !== undefined && msg.method === undefined) {
    const r = waiting.get(msg.id);
    if (r) {
      waiting.delete(msg.id);
      r(msg.result ?? { error: msg.error });
    }
    return;
  }
  const { id, method, params } = msg;
  switch (method) {
    case "initialize":
      return send({ id, result: { protocolVersion: 1, agentCapabilities: {} } });
    case "session/new":
      return send({
        id,
        result: {
          sessionId: "mock-session-1",
          configOptions: GROUPED
            ? [
                {
                  id: "model",
                  category: "model",
                  type: "select",
                  currentValue: currentModel,
                  options: [
                    { group: "route-a", name: "Route A", options: [{ value: '["route-a","fast"]', name: "Fast-1" }] },
                    {
                      group: "route-b",
                      name: "Route B",
                      options: [
                        { value: '["route-b","pro"]', name: "Pro-2" },
                        { value: '["route-b","lite"]', name: "Lite-3" },
                      ],
                    },
                  ],
                },
                {
                  id: "reasoning_effort",
                  category: "thought_level",
                  type: "select",
                  currentValue: currentEffort,
                  options: [{ value: "off" }, { value: "low" }, { value: "high" }, { value: "max" }],
                },
              ]
            : [
                {
                  id: "model",
                  type: "select",
                  currentValue: currentModel,
                  options: [{ value: "mock/default" }, { value: "mock/smart" }],
                },
              ],
        },
      });
    case "session/set_config_option":
      if (params.configId === "reasoning_effort") currentEffort = params.value;
      else currentModel = params.value;
      return send({ id, result: {} });
    case "session/cancel":
      return;
    case "session/prompt": {
      const sid = params.sessionId;
      const text = (params.prompt || []).map((b) => b.text || "").join("");
      if (text.includes("FATAL")) {
        process.stderr.write("Error: Insufficient balance. Please top up your credits.\n");
        return; // never answers
      }
      update(sid, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Thinking about " } });
      update(sid, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "the request." } });
      if (text.includes("TOOL")) {
        update(sid, {
          sessionUpdate: "tool_call",
          toolCallId: "call-1",
          title: "Write notes.txt",
          kind: "edit",
          status: "pending",
          rawInput: { path: "notes.txt" },
        });
        const res = await request("session/request_permission", {
          sessionId: sid,
          toolCall: { toolCallId: "call-1", title: "Write notes.txt", kind: "edit", rawInput: { path: "notes.txt" } },
          options: [
            { optionId: "allow", name: "Allow once", kind: "allow_once" },
            { optionId: "reject", name: "Reject", kind: "reject_once" },
          ],
        });
        const allowed = res?.outcome?.outcome === "selected" && res.outcome.optionId === "allow";
        update(sid, {
          sessionUpdate: "tool_call_update",
          toolCallId: "call-1",
          status: allowed ? "completed" : "failed",
        });
        update(sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: allowed ? "tool allowed" : "tool denied" } });
        return send({ id, result: { stopReason: "end_turn" } });
      }
      const tail = GROUPED ? ` (${currentModel}|${currentEffort})` : ` (${currentModel})`;
      for (const chunk of ["po", "ng", tail]) {
        update(sid, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: chunk } });
        await new Promise((r) => setTimeout(r, 5));
      }
      return send({ id, result: { stopReason: "end_turn" } });
    }
    default:
      if (id !== undefined) send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

readline.createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  try {
    void handle(JSON.parse(line));
  } catch {
    // ignore garbage
  }
});
