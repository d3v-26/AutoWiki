import { promises as fs } from "node:fs";
import type { FileInfo, RepoModel, TodoItem } from "../types.js";
import { walk, isBinaryExt, MAX_TEXT_READ_BYTES, type WalkOptions } from "./walk.js";
import { detectLanguage, countLoc } from "./lang.js";
import { extractTodos } from "./todos.js";
import { parseManifests } from "./manifests.js";
import { collectImportEdges } from "./imports.js";
import { buildModules } from "./modules.js";
import { harvestDocs } from "./docs.js";

export type ScanOptions = WalkOptions;

/**
 * Scans a repo root and produces a deterministic RepoModel: files, languages,
 * LOC, TODOs, manifests, import-derived module graph, and doc summaries.
 * Never executes repo code; unknown languages degrade to file-tree facts.
 */
export async function scan(root: string, opts: ScanOptions = {}): Promise<RepoModel> {
  const { files: walkedFiles } = await walk(root, opts);

  const files: FileInfo[] = [];
  const todos: TodoItem[] = [];
  const contentCache = new Map<string, string>();

  for (const wf of walkedFiles) {
    const language = detectLanguage(wf.relPath);
    let loc = 0;

    const readable = !isBinaryExt(wf.relPath) && wf.size <= MAX_TEXT_READ_BYTES;
    if (readable) {
      try {
        const content = await fs.readFile(wf.absPath, "utf8");
        contentCache.set(wf.relPath, content);
        loc = countLoc(content);
        todos.push(...extractTodos(wf.relPath, content));
      } catch {
        // Unreadable (permissions, race, binary sniffing miss) — count as 0 LOC.
      }
    }

    files.push({ path: wf.relPath, language, loc, size: wf.size });
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  todos.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file.localeCompare(b.file)));

  const manifests = await parseManifests(walkedFiles);
  const edges = collectImportEdges(root, walkedFiles, contentCache, manifests);
  const modules = buildModules(files, edges);
  const docs = harvestDocs(walkedFiles, contentCache);

  return {
    root,
    files,
    modules,
    edges,
    todos,
    manifests,
    diagrams: [],
    docs,
  };
}
