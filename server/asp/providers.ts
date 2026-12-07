import type { AspEndpoint, Bot, DiscoveredCli, ProviderConfig, ReasoningEffort } from "../types.js";
import type { StreamSink } from "../engine/runStream.js";
import type { AcpPermissionHandler } from "./acpClient.js";
import { executeCliPromptOrCommand } from "./cliDiscovery.js";

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ProviderResponse {
  text: string;
  providerUsed: string;
  modelUsed: string;
  reasoningEffort?: ReasoningEffort;
  raw?: unknown;
}

export interface InvokeParams {
  bot: Bot;
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
  timeoutSeconds?: number;
  messages: ChatTurn[];
  cli?: DiscoveredCli | null;
  aspEndpoint?: { endpoint: AspEndpoint; authToken: string } | null;
  /** Live stream sink: text / thinking deltas and steps. Optional — non-streaming callers just await the result. */
  onEvent?: StreamSink;
  /** ACP agents ask the human through this before running their own tools. */
  requestPermission?: AcpPermissionHandler;
  signal?: AbortSignal;
}

/** Read an HTTP body as Server-Sent Events, yielding each `data:` payload. */
export async function* readSse(res: Response): AsyncGenerator<string> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.search(/\r?\n\r?\n/)) >= 0) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx).replace(/^\r?\n\r?\n/, "");
      const data = raw
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
        .join("\n");
      if (data) yield data;
    }
  }
  const tail = buf
    .split(/\r?\n/)
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .join("\n");
  if (tail) yield tail;
}

/** Read an HTTP body as newline-delimited JSON (Ollama). */
async function* readNdjson(res: Response): AsyncGenerator<Record<string, unknown>> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        yield JSON.parse(line) as Record<string, unknown>;
      } catch {
        // skip partial / malformed line
      }
    }
  }
  if (buf.trim()) {
    try {
      yield JSON.parse(buf.trim()) as Record<string, unknown>;
    } catch {
      // ignore
    }
  }
}

/** Split inline <think>…</think> reasoning (DeepSeek-R1 / Qwen style) out of a text stream. */
class InlineThinkSplitter {
  private inThink = false;
  private carry = "";
  constructor(private emit: (kind: "text" | "thinking", delta: string) => void) {}
  push(chunk: string) {
    let s = this.carry + chunk;
    this.carry = "";
    while (s.length) {
      const tag = this.inThink ? "</think>" : "<think>";
      const i = s.indexOf(tag);
      if (i === -1) {
        // keep a possible partial tag for the next chunk
        const partial = Math.min(tag.length - 1, s.length);
        let keep = 0;
        for (let k = partial; k > 0; k--) {
          if (tag.startsWith(s.slice(-k))) {
            keep = k;
            break;
          }
        }
        const out = keep ? s.slice(0, -keep) : s;
        if (out) this.emit(this.inThink ? "thinking" : "text", out);
        this.carry = keep ? s.slice(-keep) : "";
        return;
      }
      const before = s.slice(0, i);
      if (before) this.emit(this.inThink ? "thinking" : "text", before);
      this.inThink = !this.inThink;
      s = s.slice(i + tag.length);
    }
  }
  flush() {
    if (this.carry) this.emit(this.inThink ? "thinking" : "text", this.carry);
    this.carry = "";
  }
}

/** Current Claude models use adaptive thinking; older ones need an explicit budget. */
function anthropicThinkingConfig(model: string, effort: ReasoningEffort): Record<string, unknown> {
  const m = model.toLowerCase();
  const legacy = /claude-(3|instant)|claude-(sonnet|opus)-4-(0|1|5)\b|claude-(sonnet|opus)-4-20|claude-haiku-4-5|claude-3-7/.test(m);
  const effortLevel = effort === "minimal" ? "low" : effort;
  if (legacy) {
    if (effort === "minimal" || effort === "low") return {};
    const budget = effort === "xhigh" ? 12000 : effort === "high" ? 8000 : 4000;
    return { thinking: { type: "enabled", budget_tokens: budget } };
  }
  return {
    thinking: { type: "adaptive", display: "summarized" },
    output_config: { effort: effortLevel },
  };
}

export async function invokeProvider(params: InvokeParams): Promise<ProviderResponse> {
  const { bot, provider, apiKey, model, messages, cli, aspEndpoint } = params;
  const emit: StreamSink = params.onEvent || (() => {});
  const effort = params.reasoningEffort || bot.reasoningEffort || "medium";
  const timeoutMs = Math.max(3000, (params.timeoutSeconds ?? bot.timeoutSeconds ?? 60) * 1000);
  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user")?.content || "";
  const signal = params.signal ? AbortSignal.any([params.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);

  // 1. ASP Remote Agent Endpoint
  if (provider.type === "asp-remote" && aspEndpoint) {
    emit({ type: "step", id: "model-call", kind: "model", title: `Calling ASP endpoint ${aspEndpoint.endpoint.name}`, status: "running" });
    const res = await fetch(aspEndpoint.endpoint.url, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        ...(aspEndpoint.authToken ? { Authorization: `Bearer ${aspEndpoint.authToken}` } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "asp.session.prompt",
        params: {
          botId: bot.id,
          botName: bot.name,
          model,
          reasoningEffort: effort,
          messages,
          workspaceDir: bot.workspaceDir,
        },
      }),
    });
    if (!res.ok) throw new Error(`ASP Remote error (${res.status}): ${await res.text()}`);
    const json = (await res.json()) as { result?: { text?: string; thinking?: string }; text?: string; error?: { message?: string } };
    if (json.error) throw new Error(json.error.message || "ASP Remote JSON-RPC error");
    const text = json.result?.text || json.text || JSON.stringify(json);
    if (json.result?.thinking) emit({ type: "thinking", delta: json.result.thinking });
    emit({ type: "text", delta: text });
    emit({ type: "step", id: "model-call", kind: "model", title: `ASP endpoint ${aspEndpoint.endpoint.name} replied`, status: "done" });
    return {
      text,
      providerUsed: `ASP (${aspEndpoint.endpoint.name})`,
      modelUsed: model,
      reasoningEffort: effort,
      raw: json,
    };
  }

  // 2. ASP Local User CLI Bridge (with full model + reasoning effort flags + timeout)
  if (provider.type === "asp-cli") {
    if (!cli || !cli.installed) {
      throw new Error("No installed user CLI bound to this Bot. Choose an installed CLI in Settings > ASP & CLIs.");
    }
    const sys = messages.find((m) => m.role === "system")?.content || "";
    const composedPrompt =
      cli.aspMode === "shell"
        ? lastUserMsg
        : cli.aspMode === "acp"
        ? `${sys ? `${sys}\n\n` : ""}User request: ${lastUserMsg}`
        : `[Role: ${bot.name} — ${bot.title} | Thinking Effort: ${effort}]\n${sys ? `Context: ${sys.slice(0, 800)}\n` : ""}User request: ${lastUserMsg}`;
    const result = await executeCliPromptOrCommand(cli, composedPrompt, bot.workspaceDir, {
      model: model || cli.supportedModels[0],
      reasoningEffort: effort,
      timeoutMs,
      onEvent: emit,
      requestPermission: params.requestPermission,
      // Stream plain CLI stdout into the chat as it arrives (ACP streams its own events).
      onChunk: cli.aspMode === "acp" ? undefined : (chunk, stream) => {
        if (stream === "stdout") emit({ type: "text", delta: chunk });
      },
    });
    if (result.exitCode !== 0 && !result.stdout.trim()) {
      throw new Error(result.stderr.trim().slice(0, 1500) || `CLI exited with code ${result.exitCode}`);
    }
    const combined = result.stdout || result.stderr || `(CLI exited with code ${result.exitCode})`;
    return {
      text: combined,
      providerUsed: `CLI (${cli.name})`,
      modelUsed: model || cli.command,
      reasoningEffort: effort,
      raw: result,
    };
  }

  // 3. Ollama Local REST (NDJSON streaming, native `thinking` field + inline <think> tags)
  if (provider.type === "ollama") {
    const base = (provider.baseUrl || "http://127.0.0.1:11434").replace(/\/$/, "");
    const targetModel = model || provider.defaultModel || "llama3.2";
    emit({ type: "step", id: "model-call", kind: "model", title: `Calling ${provider.name} · ${targetModel}`, status: "running" });
    const wantsThinking = effort !== "minimal" && effort !== "low";
    const doFetch = (think: boolean) =>
      fetch(`${base}/api/chat`, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: targetModel, messages, stream: true, ...(think ? { think: true } : {}) }),
      });
    let res = await doFetch(wantsThinking);
    // Models without thinking support reject `think: true` — retry plainly.
    if (!res.ok && wantsThinking) res = await doFetch(false);
    if (!res.ok) throw new Error(`Ollama error (${res.status}): ${await res.text()}`);
    let text = "";
    const splitter = new InlineThinkSplitter((kind, delta) => {
      if (kind === "text") text += delta;
      emit({ type: kind, delta });
    });
    for await (const chunk of readNdjson(res)) {
      const msg = chunk.message as { content?: string; thinking?: string } | undefined;
      if (msg?.thinking) emit({ type: "thinking", delta: msg.thinking });
      if (msg?.content) splitter.push(msg.content);
      if (chunk.error) throw new Error(`Ollama error: ${String(chunk.error)}`);
    }
    splitter.flush();
    emit({ type: "step", id: "model-call", kind: "model", title: `${provider.name} · ${targetModel} replied`, status: "done" });
    return { text, providerUsed: provider.name, modelUsed: targetModel, reasoningEffort: effort };
  }

  // 4. Google Gemini REST (streamGenerateContent SSE, thought summaries)
  if (provider.type === "gemini") {
    if (!apiKey) throw new Error("Gemini API key not configured. Add it in Settings > AI Providers.");
    const base = (provider.baseUrl || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
    const targetModel = model || provider.defaultModel || "gemini-2.5-flash";
    const sysMsg = messages.find((m) => m.role === "system")?.content;
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
    const thinkingBudget = effort === "minimal" ? 0 : effort === "low" ? 1024 : effort === "high" ? 8192 : effort === "xhigh" ? 16384 : 4096;
    const supportsThinking = /(?:2\.5|3\.|4-)/.test(targetModel);
    emit({ type: "step", id: "model-call", kind: "model", title: `Calling ${provider.name} · ${targetModel}`, status: "running" });
    const res = await fetch(
      `${base}/models/${encodeURIComponent(targetModel)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(sysMsg ? { systemInstruction: { parts: [{ text: sysMsg }] } } : {}),
          contents,
          ...(supportsThinking
            ? { generationConfig: { thinkingConfig: { thinkingBudget, includeThoughts: thinkingBudget > 0 } } }
            : {}),
        }),
      }
    );
    if (!res.ok) throw new Error(`Gemini error (${res.status}): ${await res.text()}`);
    let text = "";
    for await (const data of readSse(res)) {
      let chunk: { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>; error?: { message?: string } };
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      if (chunk.error) throw new Error(`Gemini error: ${chunk.error.message}`);
      for (const part of chunk.candidates?.[0]?.content?.parts || []) {
        if (!part.text) continue;
        if (part.thought) emit({ type: "thinking", delta: part.text });
        else {
          text += part.text;
          emit({ type: "text", delta: part.text });
        }
      }
    }
    emit({ type: "step", id: "model-call", kind: "model", title: `${provider.name} · ${targetModel} replied`, status: "done" });
    return { text, providerUsed: provider.name, modelUsed: targetModel, reasoningEffort: effort };
  }

  // 5. Anthropic Messages API (SSE streaming with thinking blocks)
  if (provider.type === "anthropic") {
    if (!apiKey) throw new Error("Anthropic API key not configured. Add it in Settings > AI Providers.");
    const base = (provider.baseUrl || "https://api.anthropic.com/v1").replace(/\/$/, "");
    const targetModel = model || provider.defaultModel || "claude-opus-5-5";
    const sysMsg = messages.find((m) => m.role === "system")?.content || "";
    const turns = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
    emit({ type: "step", id: "model-call", kind: "model", title: `Calling ${provider.name} · ${targetModel}`, status: "running" });
    const res = await fetch(`${base}/messages`, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: targetModel,
        max_tokens: 32000,
        stream: true,
        system: sysMsg,
        messages: turns,
        ...anthropicThinkingConfig(targetModel, effort),
      }),
    });
    if (!res.ok) throw new Error(`Anthropic error (${res.status}): ${await res.text()}`);
    let text = "";
    let stopReason = "";
    for await (const data of readSse(res)) {
      let ev: {
        type?: string;
        delta?: { type?: string; text?: string; thinking?: string; stop_reason?: string };
        error?: { message?: string };
      };
      try {
        ev = JSON.parse(data);
      } catch {
        continue;
      }
      if (ev.type === "error") throw new Error(`Anthropic stream error: ${ev.error?.message || data}`);
      if (ev.type === "content_block_delta") {
        if (ev.delta?.type === "text_delta" && ev.delta.text) {
          text += ev.delta.text;
          emit({ type: "text", delta: ev.delta.text });
        } else if (ev.delta?.type === "thinking_delta" && ev.delta.thinking) {
          emit({ type: "thinking", delta: ev.delta.thinking });
        }
      } else if (ev.type === "message_delta" && ev.delta?.stop_reason) {
        stopReason = ev.delta.stop_reason;
      }
    }
    if (stopReason === "refusal" && !text) text = "(The model declined this request.)";
    emit({ type: "step", id: "model-call", kind: "model", title: `${provider.name} · ${targetModel} replied`, status: "done", meta: { stopReason } });
    return { text, providerUsed: provider.name, modelUsed: targetModel, reasoningEffort: effort };
  }

  // 6. OpenAI / xAI Grok / DeepSeek / OpenRouter / Groq / Custom OpenAI-compatible (SSE streaming)
  if (
    provider.type === "openai" ||
    provider.type === "xai" ||
    provider.type === "deepseek" ||
    provider.type === "openrouter" ||
    provider.type === "groq" ||
    provider.type === "custom-openai"
  ) {
    if (!apiKey && provider.type !== "custom-openai") {
      throw new Error(`${provider.name} API key not configured. Add it in Settings > AI Providers.`);
    }
    const base = (provider.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
    const targetModel = model || provider.defaultModel;
    const isReasoningModel = /^(o1|o3|o4|gpt-5|gpt-6|grok-3-mini|grok-4|deepseek-r1|deepseek-v4|deepseek-reasoner)/i.test(targetModel);
    const mappedEffort = effort === "xhigh" ? "high" : effort === "minimal" ? "low" : effort;
    emit({ type: "step", id: "model-call", kind: "model", title: `Calling ${provider.name} · ${targetModel}`, status: "running" });

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: targetModel,
        messages,
        stream: true,
        ...(isReasoningModel ? { reasoning_effort: mappedEffort } : {}),
        ...(provider.type === "openrouter" ? { include_reasoning: true } : {}),
      }),
    });
    if (!res.ok) throw new Error(`${provider.name} error (${res.status}): ${await res.text()}`);

    let text = "";
    const splitter = new InlineThinkSplitter((kind, delta) => {
      if (kind === "text") text += delta;
      emit({ type: kind, delta });
    });
    const isSse = (res.headers.get("content-type") || "").includes("event-stream");
    if (!isSse) {
      // Some OpenAI-compatible servers ignore `stream` — fall back to a whole JSON body.
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string; reasoning_content?: string } }> };
      const msg = data.choices?.[0]?.message;
      if (msg?.reasoning_content) emit({ type: "thinking", delta: msg.reasoning_content });
      splitter.push(msg?.content || "");
    } else {
      for await (const data of readSse(res)) {
        if (data === "[DONE]") break;
        let chunk: {
          choices?: Array<{ delta?: { content?: string; reasoning_content?: string; reasoning?: string } }>;
          error?: { message?: string };
        };
        try {
          chunk = JSON.parse(data);
        } catch {
          continue;
        }
        if (chunk.error) throw new Error(`${provider.name} stream error: ${chunk.error.message}`);
        const delta = chunk.choices?.[0]?.delta;
        const reasoning = delta?.reasoning_content || delta?.reasoning;
        if (reasoning) emit({ type: "thinking", delta: reasoning });
        if (delta?.content) splitter.push(delta.content);
      }
    }
    splitter.flush();
    emit({ type: "step", id: "model-call", kind: "model", title: `${provider.name} · ${targetModel} replied`, status: "done" });
    return { text, providerUsed: provider.name, modelUsed: targetModel, reasoningEffort: effort };
  }

  // 7. Local Built-in Smart Engine (simulated word streaming so the UI behaves the same)
  const localModel = model || "dabot-auto";
  emit({ type: "step", id: "model-call", kind: "model", title: `Dabot Built-in Engine · ${localModel}`, status: "running" });
  const localText = generateLocalSmartReply(bot, lastUserMsg, effort);
  emit({ type: "thinking", delta: `Reading the request and matching it to ${bot.name}'s role (${bot.title}).` });
  for (const word of localText.split(/(\s+)/)) {
    emit({ type: "text", delta: word });
    if (params.onEvent) await new Promise((r) => setTimeout(r, 8));
  }
  emit({ type: "step", id: "model-call", kind: "model", title: `Dabot Built-in Engine · ${localModel} replied`, status: "done" });
  return {
    text: localText,
    providerUsed: "Dabot Built-in Engine",
    modelUsed: model || "dabot-auto",
    reasoningEffort: effort,
  };
}

export async function testProviderConnection(
  provider: ProviderConfig,
  apiKey: string
): Promise<{ ok: boolean; message: string; discoveredModels?: string[] }> {
  try {
    if (provider.type === "local-demo") {
      return { ok: true, message: "Built-in Dabot engine ready.", discoveredModels: provider.models };
    }
    if (provider.type === "asp-cli") {
      return { ok: true, message: "ASP CLI bridge active." };
    }
    if (provider.type === "ollama") {
      const base = (provider.baseUrl || "http://127.0.0.1:11434").replace(/\/$/, "");
      const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { ok: false, message: `Ollama HTTP ${res.status}` };
      const data = (await res.json()) as { models?: Array<{ name: string }> };
      const names = data.models?.map((m) => m.name) || [];
      return { ok: true, message: `Connected (${names.length} local models)`, discoveredModels: names };
    }
    if (provider.type === "gemini") {
      if (!apiKey) return { ok: false, message: "Missing Gemini API key" };
      const base = (provider.baseUrl || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
      const res = await fetch(`${base}/models?key=${encodeURIComponent(apiKey)}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return { ok: false, message: `Gemini HTTP ${res.status}` };
      const data = (await res.json()) as { models?: Array<{ name: string }> };
      const names = (data.models || []).map((m) => m.name.replace(/^models\//, "")).slice(0, 25);
      return { ok: true, message: `Gemini connected (${names.length} models)`, discoveredModels: names };
    }
    if (provider.type === "anthropic") {
      if (!apiKey) return { ok: false, message: "Missing Anthropic API key" };
      const base = (provider.baseUrl || "https://api.anthropic.com/v1").replace(/\/$/, "");
      const res = await fetch(`${base}/models`, {
        signal: AbortSignal.timeout(8000),
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      });
      if (!res.ok) return { ok: false, message: `Anthropic HTTP ${res.status}` };
      const data = (await res.json()) as { data?: Array<{ id: string }> };
      const names = (data.data || []).map((m) => m.id).slice(0, 40);
      return { ok: true, message: `Anthropic connected (${names.length} models)`, discoveredModels: names };
    }
    const base = (provider.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
    const res = await fetch(`${base}/models`, {
      signal: AbortSignal.timeout(8000),
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    });
    if (!res.ok) return { ok: false, message: `${provider.name} HTTP ${res.status}` };
    const data = (await res.json()) as { data?: Array<{ id: string }> };
    const names = (data.data || []).map((m) => m.id).slice(0, 60);
    return { ok: true, message: `Connected (${names.length} models)`, discoveredModels: names };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

function generateLocalSmartReply(bot: Bot, userText: string, effort: ReasoningEffort): string {
  const isArabic = /[\u0600-\u06FF]/.test(userText);
  if (isArabic) {
    return `تم استلام رسالتك بصفتي **${bot.name}** (${bot.title}) بمستوى تفكير \`${effort}\`.\n\nيمكنني التحكم في كمبيوتر البوت أو الكمبيوتر الشخصي (Host Computer Use)، إدارة المهام والـ CRM وإسناد مهام لك، أو التنفيذ عبر أي أداة CLI أو مزود AI مربوط عبر **ASP**.`;
  }
  return `Received as **${bot.name}** (${bot.title}) with thinking effort \`${effort}\`.\n\nI can manage Tasks & CRM, assign follow-ups to you, control the Host PC or my isolated browser/terminal, or delegate through any configured AI provider / local CLI via **ASP**.`;
}
