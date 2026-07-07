import type { RepoModel } from "../types.js";

/**
 * Phase 2 stub: walk the repo, detect languages, extract TODOs,
 * parse manifests, and build the import graph into a RepoModel.
 *
 * TODO(phase-2): implement walk.ts, lang.ts, todos.ts, manifests.ts,
 * imports.ts, modules.ts per IMPLEMENTATION_PLAN.md Phase 2.
 */
export async function scan(root: string): Promise<RepoModel> {
  return {
    root,
    files: [],
    modules: [],
    todos: [],
    manifests: [],
    diagrams: [],
  };
}
