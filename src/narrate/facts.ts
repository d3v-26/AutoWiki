/**
 * Per-module fact packs for LLM narration. Serialization is deterministic
 * (sorted keys, stable ordering) so the request prefix stays byte-identical
 * across runs — cache hygiene. Key-file excerpts are sampled from the largest
 * files and the total excerpt budget is capped per module.
 */
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { DocSummary, ManifestInfo, ModuleInfo } from "../types.js";
import { moduleNameFor } from "../scan/modules.js";

/** Total excerpt bytes allowed per module across all sampled files. */
const EXCERPT_BUDGET_BYTES = 6 * 1024;
/** Max files sampled per module (largest by LOC first). */
export const KEY_FILES_PER_MODULE = 5;
/** Lines taken from the head of each sampled file (imports + top-level decls). */
const EXCERPT_HEAD_LINES = 60;

export interface FactPack {
  /** Module this pack describes. */
  module: string;
  /** Number of key files actually sampled (counts against max-llm-files). */
  sampledFiles: number;
  /** Deterministic markdown fact pack — the user-turn content. */
  text: string;
}

async function readExcerpt(
  root: string,
  relPath: string,
  budgetLeft: number,
): Promise<string | undefined> {
  if (budgetLeft <= 0) return undefined;
  try {
    const content = await fs.readFile(join(root, relPath), "utf8");
    const head = content.split("\n").slice(0, EXCERPT_HEAD_LINES).join("\n");
    return head.slice(0, budgetLeft);
  } catch {
    return undefined; // unreadable — skip the excerpt, keep the fact pack
  }
}

export async function buildFactPack(
  root: string,
  mod: ModuleInfo,
  manifests: ManifestInfo[],
  docs: DocSummary[],
): Promise<FactPack> {
  const lines: string[] = [
    `# Module: ${mod.name}`,
    "",
    `- Files: ${mod.files.length}, LOC: ${mod.loc}`,
    `- Languages: ${Object.keys(mod.languages).sort().join(", ") || "none"}`,
    `- Imports from modules: ${mod.importsFrom.join(", ") || "none"}`,
    `- Imported by modules: ${mod.importedBy.join(", ") || "none"}`,
  ];

  const ownManifests = manifests
    .filter((m) => moduleNameFor(m.path) === mod.name)
    .sort((a, b) => a.path.localeCompare(b.path));
  for (const m of ownManifests) {
    lines.push(
      `- Manifest ${m.path} (${m.kind}${m.name ? `, name=${m.name}` : ""}): ` +
        `deps=[${[...m.dependencies].sort().join(", ")}]`,
    );
  }

  const ownDocs = docs
    .filter((d) => moduleNameFor(d.path) === mod.name)
    .sort((a, b) => a.path.localeCompare(b.path));
  for (const d of ownDocs) {
    lines.push("", `## Doc: ${d.path} — ${d.title}`, d.excerpt);
  }

  lines.push("", "## File list", ...mod.files.map((f) => `- ${f.path} (${f.loc} LOC)`));

  const keyFiles = [...mod.files]
    .sort((a, b) => (a.loc === b.loc ? a.path.localeCompare(b.path) : b.loc - a.loc))
    .slice(0, KEY_FILES_PER_MODULE);

  let budget = EXCERPT_BUDGET_BYTES;
  let sampledFiles = 0;
  for (const file of keyFiles) {
    const excerpt = await readExcerpt(root, file.path, budget);
    if (!excerpt) continue;
    budget -= excerpt.length;
    sampledFiles += 1;
    lines.push("", `## Excerpt: ${file.path} (first ${EXCERPT_HEAD_LINES} lines, truncated)`);
    lines.push("```", excerpt, "```");
  }

  return { module: mod.name, sampledFiles, text: lines.join("\n") };
}
