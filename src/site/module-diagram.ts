/**
 * Module-local Mermaid subgraph: the module plus its direct neighbors
 * (importsFrom / importedBy), every edge backed by scanned imports.
 */
import type { Diagram, ModuleInfo } from "../types.js";
import { nodeDecl } from "../analyze/mermaid.js";

/** Builds the neighborhood diagram, or undefined for an isolated module. */
export function buildModuleDiagram(mod: ModuleInfo): Diagram | undefined {
  if (mod.importsFrom.length === 0 && mod.importedBy.length === 0) return undefined;

  const ids = new Map<string, string>([[mod.name, "self"]]);
  const idFor = (name: string): string => {
    let id = ids.get(name);
    if (!id) {
      id = `n${ids.size}`;
      ids.set(name, id);
    }
    return id;
  };

  const lines: string[] = ["flowchart LR", `  ${nodeDecl("self", mod.name)}:::self`];
  for (const name of [...mod.importsFrom, ...mod.importedBy]) {
    if (name !== mod.name && !lines.includes(`  ${nodeDecl(idFor(name), name)}`)) {
      lines.push(`  ${nodeDecl(idFor(name), name)}`);
    }
  }
  for (const name of mod.importedBy) {
    if (name !== mod.name) lines.push(`  ${idFor(name)} --> self`);
  }
  for (const name of mod.importsFrom) {
    if (name !== mod.name) lines.push(`  self --> ${idFor(name)}`);
  }
  lines.push("  classDef self stroke-width:3px;");

  return {
    id: `module-${mod.name}`,
    type: "flowchart-lr",
    source: lines.join("\n"),
  };
}
