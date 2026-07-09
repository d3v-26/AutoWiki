/**
 * Phase 3: deterministic analyzers — Mermaid diagrams, stats panel, blob-URL
 * base for TODO links, and templated per-module prose. Zero LLM involvement;
 * every diagram edge is backed by a scanned import.
 */
import type { Diagram, RepoModel } from "../types.js";
import { buildDepGraphDiagram } from "./depgraph.js";
import { buildDirTree } from "./dirtree.js";
import { buildStats } from "./stats.js";
import { blobUrlBase } from "./links.js";
import { buildSkeletons } from "./skeleton.js";

export async function analyze(model: RepoModel): Promise<RepoModel> {
  const diagrams: Diagram[] = [];

  const depGraph = buildDepGraphDiagram(model.modules);
  if (depGraph) diagrams.push(depGraph);

  const dirTree = buildDirTree(model.files);
  if (dirTree.diagram) diagrams.push(dirTree.diagram);

  return {
    ...model,
    diagrams,
    analysis: {
      stats: buildStats(model.files, model.manifests),
      dirTreeHtml: dirTree.html,
      blobUrlBase: blobUrlBase(),
      skeletons: buildSkeletons(model.modules, model.manifests),
    },
  };
}
