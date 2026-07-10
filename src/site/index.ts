/**
 * Phase 5: render a self-contained static HTML site from a (scanned,
 * analyzed, narrated) RepoModel into outputDir. Zero external requests:
 * inline CSS, bundled Mermaid + search runtimes, relative links only, and a
 * .nojekyll marker so GitHub Pages serves everything as-is.
 */
import * as core from "@actions/core";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { RepoModel } from "../types.js";
import { buildSite } from "./pages.js";
import { buildSearchIndex } from "./search.js";
import { copyAssets } from "./assets.js";

export async function render(model: RepoModel, outputDir: string): Promise<void> {
  const { pages, searchDocs } = buildSite(model);

  for (const page of pages) {
    const target = join(outputDir, page.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, page.html, "utf8");
  }

  await writeFile(join(outputDir, "search-index.json"), buildSearchIndex(searchDocs), "utf8");
  await writeFile(join(outputDir, ".nojekyll"), "", "utf8");
  await copyAssets(outputDir);

  core.info(`Site rendered: ${pages.length} pages, ${searchDocs.length} search documents.`);
}
