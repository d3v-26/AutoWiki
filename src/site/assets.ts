/**
 * Copies the pre-built browser bundles (Mermaid runtime, search UI) from the
 * action's dist/assets/ into the generated site. The bundles are produced at
 * action build time by esbuild sub-bundles (see package.json build:assets) so
 * the site never references a CDN.
 */
import * as core from "@actions/core";
import { copyFile, mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

export const ASSET_FILES = ["mermaid.min.js", "search.js"] as const;

async function isDir(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Locates the built assets directory: next to the bundled action entry
 * (dist/assets) at runtime, or ./dist/assets when running from source.
 */
export async function findAssetsDir(): Promise<string | undefined> {
  const candidates: string[] = [];
  // Bundled CJS action: __dirname is dist/. Guarded so ESM (tests) don't throw.
  if (typeof __dirname !== "undefined") candidates.push(join(__dirname, "assets"));
  candidates.push(resolve("dist/assets"));

  for (const candidate of candidates) {
    if (await isDir(candidate)) return candidate;
  }
  return undefined;
}

/** Copies the browser bundles into outputDir/assets; warns if not built. */
export async function copyAssets(outputDir: string): Promise<void> {
  const sourceDir = await findAssetsDir();
  if (!sourceDir) {
    core.warning(
      "Browser asset bundles not found (dist/assets missing) — diagrams and search " +
        "will not render. Run `npm run build` to produce them.",
    );
    return;
  }

  const targetDir = join(outputDir, "assets");
  await mkdir(targetDir, { recursive: true });
  for (const file of ASSET_FILES) {
    try {
      await copyFile(join(sourceDir, file), join(targetDir, file));
    } catch {
      core.warning(`Asset bundle missing: ${join(sourceDir, file)}`);
    }
  }
}
