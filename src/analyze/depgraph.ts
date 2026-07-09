/**
 * Module dependency diagram: Mermaid `flowchart LR` from module-level edges.
 *
 * Nodes are capped (top modules by fan-in/fan-out rank, which is the order
 * `buildModules` already returns); the remainder collapse into a single
 * "others" node so large repos stay readable. Every emitted edge is backed by
 * a scanned import — collapsed edges are merged and deduplicated, never
 * invented.
 */
import type { Diagram, ModuleInfo } from "../types.js";
import { nodeDecl } from "./mermaid.js";

const MAX_NODES = 30;
const OTHERS_ID = "others";

/**
 * Builds the module dependency Diagram, or undefined when the repo has fewer
 * than two modules (nothing to draw).
 */
export function buildDepGraphDiagram(modules: ModuleInfo[]): Diagram | undefined {
  if (modules.length < 2) return undefined;

  const kept = modules.slice(0, MAX_NODES);
  const collapsedCount = modules.length - kept.length;

  const idByModule = new Map<string, string>();
  kept.forEach((mod, i) => idByModule.set(mod.name, `m${i}`));

  const lines: string[] = ["flowchart LR"];
  for (const mod of kept) {
    lines.push(`  ${nodeDecl(idByModule.get(mod.name)!, mod.name)}`);
  }
  if (collapsedCount > 0) {
    lines.push(`  ${nodeDecl(OTHERS_ID, `${collapsedCount} more modules`)}`);
  }

  const idFor = (name: string): string => idByModule.get(name) ?? OTHERS_ID;
  const seen = new Set<string>();
  const edgeLines: string[] = [];
  for (const mod of modules) {
    for (const target of mod.importsFrom) {
      const from = idFor(mod.name);
      const to = idFor(target);
      if (from === to) continue; // collapsed self-edges add no information
      const key = `${from}->${to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edgeLines.push(`  ${from} --> ${to}`);
    }
  }
  edgeLines.sort();
  lines.push(...edgeLines);

  return {
    id: "module-dependencies",
    type: "flowchart-lr",
    source: lines.join("\n"),
  };
}
