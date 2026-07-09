/**
 * Manual live smoke test for Phase 4 narration. Not run in CI.
 *
 * Usage: ANTHROPIC_API_KEY=sk-... npm run smoke:llm
 *
 * Scans this repo, narrates the two highest-ranked modules, and reports
 * cache_read_input_tokens on the second call to verify prompt-cache reuse.
 * Note: the Opus 4.8 minimum cacheable prefix is 4096 tokens — if the system
 * prompt is below that, cache reads legitimately stay 0 (warned, not failed).
 */
import Anthropic from "@anthropic-ai/sdk";
import { resolve } from "node:path";
import { scan } from "../src/scan/index.js";
import { buildFactPack } from "../src/narrate/facts.js";
import { SYSTEM_PROMPT } from "../src/narrate/generate.js";

async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("ANTHROPIC_API_KEY not set");
    process.exit(1);
  }
  const client = new Anthropic({ apiKey });
  const modelName = process.env.AUTOWIKI_MODEL || "claude-opus-4-8";

  const repo = await scan(resolve(__dirname, ".."));
  const mods = repo.modules.slice(0, 2);
  if (mods.length < 2) throw new Error("need at least 2 modules for the cache check");

  let secondUsage: Anthropic.Usage | undefined;
  for (const [i, mod] of mods.entries()) {
    const pack = await buildFactPack(repo.root, mod, repo.manifests, repo.docs);
    const stream = client.messages.stream({
      model: modelName,
      max_tokens: 4000,
      thinking: { type: "adaptive" },
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      messages: [
        { role: "user", content: `Write the architecture notes for this module.\n\n${pack.text}` },
      ],
    });
    const message = await stream.finalMessage();
    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) throw new Error(`empty narration for module ${mod.name}`);
    console.log(`--- ${mod.name} (${text.length} chars) ---`);
    console.log(text.slice(0, 400), "…\n");
    console.log("usage:", JSON.stringify(message.usage));
    if (i === 1) secondUsage = message.usage;
  }

  const cacheRead = secondUsage?.cache_read_input_tokens ?? 0;
  if (cacheRead > 0) {
    console.log(`OK: second call read ${cacheRead} cached tokens.`);
  } else {
    console.warn(
      "WARN: cache_read_input_tokens = 0 on second call. " +
        "Likely below the 4096-token minimum cacheable prefix on Opus 4.8.",
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
