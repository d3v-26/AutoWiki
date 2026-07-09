/**
 * Module grouping: fold files into modules by top-level directory (depth 1).
 * Root-level files land in the synthetic "(root)" module. Aggregates
 * file/LOC/language stats and derives module-level edges from file-level
 * import edges (deduped, no self-edges), ranked by fan-in + fan-out.
 */
import type { FileInfo, ModuleInfo } from "../types.js";
import type { ImportEdge } from "./imports.js";

const MODULE_DEPTH = 1;

/** Determines the module name for a repo-relative file path (depth-1 top-level directory). */
export function moduleNameFor(relPath: string): string {
  const parts = relPath.split("/");
  if (parts.length <= MODULE_DEPTH) return "(root)";
  return parts.slice(0, MODULE_DEPTH).join("/");
}

export function buildModules(files: FileInfo[], edges: ImportEdge[]): ModuleInfo[] {
  const byName = new Map<string, ModuleInfo>();

  for (const file of files) {
    const name = moduleNameFor(file.path);
    let mod = byName.get(name);
    if (!mod) {
      mod = {
        name,
        files: [],
        importsFrom: [],
        importedBy: [],
        loc: 0,
        languages: {},
        fanIn: 0,
        fanOut: 0,
      };
      byName.set(name, mod);
    }
    mod.files.push(file);
    mod.loc += file.loc;
    mod.languages[file.language] = (mod.languages[file.language] ?? 0) + file.loc;
  }

  const importsFrom = new Map<string, Set<string>>();
  const importedBy = new Map<string, Set<string>>();

  for (const edge of edges) {
    const fromMod = moduleNameFor(edge.from);
    const toMod = moduleNameFor(edge.to);
    if (fromMod === toMod) continue; // no self-edges

    if (!importsFrom.has(fromMod)) importsFrom.set(fromMod, new Set());
    importsFrom.get(fromMod)!.add(toMod);

    if (!importedBy.has(toMod)) importedBy.set(toMod, new Set());
    importedBy.get(toMod)!.add(fromMod);
  }

  for (const [name, mod] of byName) {
    mod.files.sort((a, b) => a.path.localeCompare(b.path));
    mod.importsFrom = Array.from(importsFrom.get(name) ?? []).sort();
    mod.importedBy = Array.from(importedBy.get(name) ?? []).sort();
    mod.fanOut = mod.importsFrom.length;
    mod.fanIn = mod.importedBy.length;
  }

  const modules = Array.from(byName.values());
  modules.sort((a, b) => {
    const rankA = a.fanIn + a.fanOut;
    const rankB = b.fanIn + b.fanOut;
    if (rankA !== rankB) return rankB - rankA;
    return a.name.localeCompare(b.name);
  });

  return modules;
}
