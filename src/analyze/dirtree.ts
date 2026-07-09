/**
 * Directory structure view: Mermaid `flowchart TD` for repos with a modest
 * number of directories (≤ MAX_DIAGRAM_DIRS), otherwise a nested HTML list —
 * deep trees make unreadable diagrams.
 */
import type { Diagram, FileInfo } from "../types.js";
import { nodeDecl } from "./mermaid.js";

const MAX_DIAGRAM_DIRS = 40;
const ROOT_LABEL = "(root)";

export interface DirTreeResult {
  /** Present when the tree is small enough to diagram. */
  diagram?: Diagram;
  /** Present instead when the tree is too deep/wide: nested <ul> markup. */
  html?: string;
}

/** Collects every ancestor directory path from the scanned file list, sorted. */
export function collectDirs(files: FileInfo[]): string[] {
  const dirs = new Set<string>();
  for (const file of files) {
    const parts = file.path.split("/");
    for (let depth = 1; depth < parts.length; depth++) {
      dirs.add(parts.slice(0, depth).join("/"));
    }
  }
  return Array.from(dirs).sort();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildDiagram(dirs: string[]): Diagram {
  const lines: string[] = ["flowchart TD", `  ${nodeDecl("root", ROOT_LABEL)}`];
  const idByDir = new Map<string, string>();
  dirs.forEach((dir, i) => idByDir.set(dir, `d${i}`));

  for (const dir of dirs) {
    const id = idByDir.get(dir)!;
    const parts = dir.split("/");
    lines.push(`  ${nodeDecl(id, parts[parts.length - 1])}`);
    const parent = parts.slice(0, -1).join("/");
    const parentId = parent ? idByDir.get(parent)! : "root";
    lines.push(`  ${parentId} --> ${id}`);
  }

  return { id: "directory-structure", type: "flowchart-td", source: lines.join("\n") };
}

function buildHtmlTree(dirs: string[]): string {
  // dirs is sorted, so children always follow their parent; emit a nested <ul>
  // by tracking depth transitions.
  const lines: string[] = ['<ul class="dir-tree">'];
  let prevDepth = 0;
  for (const dir of dirs) {
    const parts = dir.split("/");
    const depth = parts.length - 1;
    if (depth > prevDepth) {
      lines.push("<ul>".repeat(depth - prevDepth));
    } else if (depth < prevDepth) {
      lines.push("</li></ul>".repeat(prevDepth - depth) + "</li>");
    } else if (lines.length > 1) {
      lines.push("</li>");
    }
    lines.push(`<li><code>${escapeHtml(parts[parts.length - 1])}/</code>`);
    prevDepth = depth;
  }
  lines.push("</li>" + "</ul></li>".repeat(prevDepth));
  lines.push("</ul>");
  return lines.join("\n");
}

/** Builds the directory view: diagram when small, HTML tree otherwise. */
export function buildDirTree(files: FileInfo[]): DirTreeResult {
  const dirs = collectDirs(files);
  if (dirs.length === 0) return {};
  if (dirs.length <= MAX_DIAGRAM_DIRS) return { diagram: buildDiagram(dirs) };
  return { html: buildHtmlTree(dirs) };
}
