// Manual live check: [CLI_ID=cli-deepseek-harness] npx tsx tests/acp-live-check.ts [model]
// Talks to the real `opencode acp` through Dabot's ACP client and prints every streamed event.
import os from "node:os";
import path from "node:path";
import { AcpBridgeManager } from "../server/asp/acpClient.ts";
import { discoverUserClis } from "../server/asp/cliDiscovery.ts";

async function main() {
const model = process.argv[2];
const clis = await discoverUserClis([]);
const oc = clis.find((c) => c.id === (process.env.CLI_ID || "cli-opencode"));
if (!oc?.installed || !oc.resolvedPath) {
  console.log("opencode not installed");
  process.exit(0);
  return;
}
const bridge = new AcpBridgeManager();
const t0 = Date.now();
try {
  const res = await bridge.promptAcpAgent({
    command: oc.resolvedPath,
    args: oc.defaultArgs,
    cwd: path.join(os.tmpdir(), "dabot-acp-live"),
    prompt: "Reply with exactly: pong",
    model,
    timeoutMs: 60_000,
    onEvent: (e) => console.log(`[${Date.now() - t0}ms]`, JSON.stringify(e).slice(0, 220)),
    requestPermission: async (r) => {
      console.log("PERMISSION", r.title, r.toolKind);
      return false;
    },
  });
  console.log(`OK in ${Date.now() - t0}ms:`, JSON.stringify(res.text), res.modelUsed, res.stopReason);
} catch (err) {
  console.log(`FAILED in ${Date.now() - t0}ms:`, (err as Error).message);
}
bridge.closeAll();
setTimeout(() => process.exit(0), 500);
}
void main();
