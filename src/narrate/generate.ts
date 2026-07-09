/**
 * Claude API calls for narration. The system prompt is a frozen string (no
 * timestamps, no interpolation) with a cache_control breakpoint on its last
 * block, so the module loop gets prefix cache hits; per-module fact packs go
 * in the user turn. Streaming keeps long generations under HTTP timeouts.
 *
 * A narration failure never fails the action: errors are logged as warnings
 * and the affected module falls back to Phase 3 templated prose.
 */
import * as core from "@actions/core";
import Anthropic from "@anthropic-ai/sdk";
import type { FactPack } from "./facts.js";

const MAX_TOKENS = 4000;
const CONCURRENCY = 3;

/**
 * Frozen system prompt — must stay byte-identical across calls and runs for
 * prompt-cache hits. Do not interpolate anything into it.
 */
export const SYSTEM_PROMPT = `You are AutoWiki, a senior software architect writing an architecture wiki for a code repository. You receive a deterministic fact pack about one module (or summaries of all modules for a repo overview) and write clear, accurate prose architecture notes.

Rules:
- Output plain markdown prose only. No HTML, no code fences around the whole answer, no front matter.
- Ground every claim in the provided facts. Never invent files, dependencies, or behavior that is not evidenced in the fact pack.
- Structure: a short paragraph on the module's purpose and role, then a paragraph on its key files and internal structure, then a paragraph on its relationships (what it imports, what imports it) and any notable dependencies.
- Aim for 150-300 words per module. Be specific: name files and dependencies rather than speaking generically.
- If the facts are too thin to say something meaningful, say less rather than padding or speculating.`;

function systemParam(): Anthropic.TextBlockParam[] {
  return [
    {
      type: "text",
      text: SYSTEM_PROMPT,
      cache_control: { type: "ephemeral" },
    },
  ];
}

function extractText(message: Anthropic.Message): string {
  return message.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

function warnFailure(scope: string, error: unknown): void {
  // Most-specific first; SDK already retried 429/5xx twice before we see this.
  if (error instanceof Anthropic.RateLimitError) {
    core.warning(`Narration rate-limited for ${scope} after SDK retries; using templated prose.`);
  } else if (error instanceof Anthropic.APIConnectionError) {
    core.warning(`Narration connection error for ${scope}: ${error.message}; using templated prose.`);
  } else if (error instanceof Anthropic.APIError) {
    core.warning(`Narration API error for ${scope} (${error.status}): ${error.message}; using templated prose.`);
  } else {
    const message = error instanceof Error ? error.message : String(error);
    core.warning(`Narration failed for ${scope}: ${message}; using templated prose.`);
  }
}

async function callClaude(
  client: Anthropic,
  model: string,
  userContent: string,
): Promise<string> {
  const stream = client.messages.stream({
    model,
    max_tokens: MAX_TOKENS,
    thinking: { type: "adaptive" },
    system: systemParam(),
    messages: [{ role: "user", content: userContent }],
  });
  const message = await stream.finalMessage();
  return extractText(message);
}

/** Narrates one module; returns undefined on failure (caller falls back). */
export async function narrateModule(
  client: Anthropic,
  model: string,
  pack: FactPack,
): Promise<string | undefined> {
  try {
    const text = await callClaude(
      client,
      model,
      `Write the architecture notes for this module.\n\n${pack.text}`,
    );
    return text || undefined;
  } catch (error) {
    warnFailure(`module ${pack.module}`, error);
    return undefined;
  }
}

/** Narrates all packs with bounded concurrency, preserving input order. */
export async function narrateModules(
  client: Anthropic,
  model: string,
  packs: FactPack[],
): Promise<Map<string, string>> {
  const notes = new Map<string, string>();
  let next = 0;

  async function worker(): Promise<void> {
    while (next < packs.length) {
      const pack = packs[next++];
      const note = await narrateModule(client, model, pack);
      if (note) notes.set(pack.module, note);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, packs.length) }, () => worker()),
  );
  return notes;
}

/** Repo-level overview, fed the per-module notes; undefined on failure. */
export async function narrateOverview(
  client: Anthropic,
  model: string,
  repoName: string,
  moduleNotes: Map<string, string>,
): Promise<string | undefined> {
  if (moduleNotes.size === 0) return undefined;
  const summaries = Array.from(moduleNotes.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, note]) => `## ${name}\n${note}`)
    .join("\n\n");
  try {
    const text = await callClaude(
      client,
      model,
      `Write a repository-level architecture overview for "${repoName}" (2-4 paragraphs), ` +
        `synthesizing these per-module notes. Focus on how the modules fit together.\n\n${summaries}`,
    );
    return text || undefined;
  } catch (error) {
    warnFailure("repo overview", error);
    return undefined;
  }
}
