import { describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";

import { scan } from "../src/scan/index.js";
import { narrate } from "../src/narrate/index.js";
import { buildFactPack } from "../src/narrate/facts.js";
import {
  narrateModule,
  narrateModules,
  narrateOverview,
  SYSTEM_PROMPT,
} from "../src/narrate/generate.js";
import type { FactPack } from "../src/narrate/facts.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => join(here, "fixtures", name);

/** Minimal fake of the SDK surface generate.ts uses: messages.stream().finalMessage(). */
function fakeClient(
  handler: (params: Record<string, unknown>) => string | Error,
  calls?: Record<string, unknown>[],
): Anthropic {
  return {
    messages: {
      stream: (params: Record<string, unknown>) => ({
        finalMessage: async () => {
          calls?.push(params);
          const result = handler(params);
          if (result instanceof Error) throw result;
          return {
            content: [
              { type: "thinking", thinking: "" },
              { type: "text", text: result },
            ],
          };
        },
      }),
    },
  } as unknown as Anthropic;
}

function pack(module: string, text = `# Module: ${module}`): FactPack {
  return { module, sampledFiles: 1, text };
}

describe("fact packs", () => {
  it("is deterministic across repeated builds", async () => {
    const model = await scan(fixture("ts-project"));
    const mod = model.modules.find((m) => m.name === "src")!;
    const a = await buildFactPack(model.root, mod, model.manifests, model.docs);
    const b = await buildFactPack(model.root, mod, model.manifests, model.docs);
    expect(a.text).toBe(b.text);
    expect(a.text).toContain("# Module: src");
    expect(a.text).toContain("## File list");
    expect(a.sampledFiles).toBeGreaterThan(0);
  });

  it("caps total excerpt size per module", async () => {
    const model = await scan(fixture("ts-project"));
    const mod = model.modules.find((m) => m.name === "src")!;
    const result = await buildFactPack(model.root, mod, model.manifests, model.docs);
    expect(result.text.length).toBeLessThan(10 * 1024); // budget 6KB + facts overhead
  });
});

describe("generate", () => {
  it("sends frozen cached system prompt with adaptive thinking", async () => {
    const calls: Record<string, unknown>[] = [];
    const client = fakeClient(() => "Prose about the module.", calls);
    const note = await narrateModule(client, "claude-opus-4-8", pack("src"));
    expect(note).toBe("Prose about the module.");
    expect(calls).toHaveLength(1);
    const params = calls[0] as {
      model: string;
      thinking: { type: string };
      system: { type: string; text: string; cache_control?: { type: string } }[];
      messages: { role: string; content: string }[];
    };
    expect(params.model).toBe("claude-opus-4-8");
    expect(params.thinking).toEqual({ type: "adaptive" });
    expect(params.system[params.system.length - 1].cache_control).toEqual({
      type: "ephemeral",
    });
    expect(params.system[0].text).toBe(SYSTEM_PROMPT);
    expect(params.messages[0].content).toContain("# Module: src");
  });

  it("extracts only text blocks (thinking blocks ignored)", async () => {
    const client = fakeClient(() => "final text");
    const note = await narrateModule(client, "m", pack("a"));
    expect(note).toBe("final text");
  });

  it("falls back per module on API failure without throwing", async () => {
    const client = fakeClient((params) => {
      const content = (params.messages as { content: string }[])[0].content;
      return content.includes("# Module: bad") ? new Error("boom") : "ok prose";
    });
    const notes = await narrateModules(client, "m", [pack("good"), pack("bad")]);
    expect(notes.get("good")).toBe("ok prose");
    expect(notes.has("bad")).toBe(false); // failed module omitted -> skeleton fallback
  });

  it("overview synthesizes module notes and skips when there are none", async () => {
    const client = fakeClient(() => "The repo overview.");
    const notes = new Map([["src", "src notes"]]);
    await expect(narrateOverview(client, "m", "repo", notes)).resolves.toBe(
      "The repo overview.",
    );
    await expect(narrateOverview(client, "m", "repo", new Map())).resolves.toBeUndefined();
  });

  it("overview failure returns undefined, never throws", async () => {
    const client = fakeClient(() => new Error("overloaded"));
    const notes = new Map([["src", "src notes"]]);
    await expect(narrateOverview(client, "m", "repo", notes)).resolves.toBeUndefined();
  });
});

describe("narrate orchestrator", () => {
  it("skips cleanly without an API key", async () => {
    const model = await scan(fixture("py-project"));
    const result = await narrate(model, undefined, "claude-opus-4-8", 40);
    expect(result.narration).toEqual({ enabled: false, moduleNotes: {} });
    // must not mutate other model fields
    expect(result.files).toBe(model.files);
    expect(result.modules).toBe(model.modules);
  });
});
