import * as core from "@actions/core";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

import { scan } from "./scan/index.js";
import { analyze } from "./analyze/index.js";
import { narrate } from "./narrate/index.js";
import { render } from "./site/index.js";

async function run(): Promise<void> {
  const path = core.getInput("path") || ".";
  const outputDir = core.getInput("output-dir") || "autowiki-site";
  const anthropicApiKey = core.getInput("anthropic-api-key") || undefined;
  const model = core.getInput("model") || "claude-opus-4-8";
  const include = core.getInput("include") || undefined;
  const exclude = core.getInput("exclude") || undefined;
  const maxLlmFilesRaw = core.getInput("max-llm-files") || "40";
  const maxLlmFiles = Number.parseInt(maxLlmFilesRaw, 10);

  if (anthropicApiKey) {
    core.setSecret(anthropicApiKey);
  }

  core.info(
    `AutoWiki Pages starting: scanning "${path}" -> "${outputDir}" (model=${model}, max-llm-files=${maxLlmFiles})`,
  );

  const resolvedOutputDir = resolve(outputDir);
  await mkdir(resolvedOutputDir, { recursive: true });

  // Orchestration: scan -> analyze -> narrate -> render.
  // TODO(phase-4..5): narrate/render are still stubs; real implementations
  // land in later phases per IMPLEMENTATION_PLAN.md.
  let repoModel = await scan(resolve(path), { include, exclude });
  core.info(
    `Scan complete: ${repoModel.files.length} files, ${repoModel.modules.length} modules, ` +
      `${repoModel.todos.length} TODOs, ${repoModel.manifests.length} manifests, ${repoModel.docs.length} docs.`,
  );
  repoModel = await analyze(repoModel);
  core.info(
    `Analyze complete: ${repoModel.diagrams.length} diagrams, ` +
      `${repoModel.analysis?.skeletons.length ?? 0} module skeletons, ` +
      `${repoModel.analysis?.stats.languages.length ?? 0} languages.`,
  );
  repoModel = await narrate(repoModel, anthropicApiKey, model, maxLlmFiles);
  await render(repoModel, resolvedOutputDir);

  core.setOutput("site-dir", resolvedOutputDir);
  core.setOutput("pages-artifact-ready", "true");

  core.info("AutoWiki Pages finished.");
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  core.setFailed(message);
});
