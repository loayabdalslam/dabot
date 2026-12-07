// Manual check: npx tsx tests/agents-discovery-check.ts
// Prints how the ACP agents (Codex, Cursor, Antigravity, DeepSeek Harness, OpenCode) are found on this PC
// and what each would be launched as. Runs nothing except version probes.
import { discoverUserClis } from "../server/asp/cliDiscovery.ts";
import { resolveSpawnTarget } from "../server/asp/acpClient.ts";

async function main() {
  const clis = await discoverUserClis([]);
  for (const id of ["cli-opencode", "cli-codex-acp", "cli-cursor", "cli-antigravity", "cli-deepseek-harness"]) {
    const c = clis.find((x) => x.id === id);
    if (!c) {
      console.log(id, "-> missing from the list");
      continue;
    }
    const target = c.resolvedPath ? resolveSpawnTarget(c.resolvedPath, c.defaultArgs) : null;
    console.log(`${c.name}\n  installed=${c.installed} via=${c.foundVia ?? "-"} version=${c.version ?? "-"}`);
    console.log(`  path=${c.resolvedPath ?? "-"}`);
    console.log(`  args=${JSON.stringify(c.defaultArgs)}`);
    if (target) console.log(`  spawn=${target.bin}\n  spawnArgs=${JSON.stringify(target.args)} env=${JSON.stringify(target.env ?? {})}`);
    else console.log(`  hint=${c.installHint}`);
  }
}
void main();
