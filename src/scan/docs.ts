/** README/docs harvest: title (first heading) + first paragraph, for Phase 4's fact pack. */
import type { DocSummary } from "../types.js";
import type { WalkedFile } from "./walk.js";

const MAX_EXCERPT_CHARS = 600;

function isDocFile(relPath: string): boolean {
  if (relPath === "README.md") return true;
  return relPath.startsWith("docs/") && relPath.endsWith(".md");
}

/** Extracts a title (first heading, else filename) and first paragraph from markdown content. */
export function summarizeMarkdown(relPath: string, content: string): DocSummary {
  const lines = content.split(/\r\n|\r|\n/);

  let title: string | undefined;
  let titleLineIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*#{1,6}\s+(.+?)\s*#*\s*$/.exec(lines[i]);
    if (m) {
      title = m[1].trim();
      titleLineIdx = i;
      break;
    }
  }
  if (!title) {
    const base = relPath.split("/").pop() ?? relPath;
    title = base.replace(/\.md$/i, "");
  }

  const paragraphLines: string[] = [];
  for (let i = titleLineIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().length === 0) {
      if (paragraphLines.length > 0) break;
      continue;
    }
    if (/^\s*#{1,6}\s+/.test(line)) break; // stop at next heading
    paragraphLines.push(line.trim());
  }

  let excerpt = paragraphLines.join(" ").trim();
  if (excerpt.length > MAX_EXCERPT_CHARS) {
    excerpt = excerpt.slice(0, MAX_EXCERPT_CHARS).trimEnd() + "…";
  }

  return { path: relPath, title, excerpt };
}

/** Harvests README.md and docs/**\/*.md summaries from already-read file content. */
export function harvestDocs(files: WalkedFile[], contentCache: Map<string, string>): DocSummary[] {
  const summaries: DocSummary[] = [];
  for (const f of files) {
    if (!isDocFile(f.relPath)) continue;
    const content = contentCache.get(f.relPath);
    if (content === undefined) continue;
    summaries.push(summarizeMarkdown(f.relPath, content));
  }
  summaries.sort((a, b) => a.path.localeCompare(b.path));
  return summaries;
}
