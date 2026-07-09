/**
 * Phase 4: optional Claude-powered prose architecture notes, gated on the
 * presence of an Anthropic API key. Degrades gracefully — without a key (or
 * on any API failure) the site renders Phase 3 templated prose instead.
 */
import * as core from "@actions/core";
import { basename } from "node:path";
import type { RepoModel } from "../types.js";
import { createClient } from "./client.js";
import { buildFactPack, KEY_FILES_PER_MODULE, type FactPack } from "./facts.js";
import { narrateModules, narrateOverview } from "./generate.js";

export async function narrate(
  model: RepoModel,
  apiKey: string | undefined,
  modelName: string,
  maxLlmFiles: number,
): Promise<RepoModel> {
  const client = createClient(apiKey);
  if (!client) {
    core.info("No anthropic-api-key provided — skipping LLM narration (templated prose will be used).");
    return { ...model, narration: { enabled: false, moduleNotes: {} } };
  }

  // Rank by fan-in (buildModules already orders by fan-in + fan-out); admit
  // modules until their sampled key files would exceed the max-llm-files cap.
  const ranked = [...model.modules].sort((a, b) => {
    if (a.fanIn !== b.fanIn) return b.fanIn - a.fanIn;
    return a.name.localeCompare(b.name);
  });

  const packs: FactPack[] = [];
  let fileBudget = Number.isFinite(maxLlmFiles) && maxLlmFiles > 0 ? maxLlmFiles : 40;
  for (const mod of ranked) {
    if (fileBudget < Math.min(KEY_FILES_PER_MODULE, mod.files.length)) break;
    const pack = await buildFactPack(model.root, mod, model.manifests, model.docs);
    packs.push(pack);
    fileBudget -= pack.sampledFiles;
  }

  core.info(
    `Narrating ${packs.length}/${model.modules.length} modules with ${modelName} ` +
      `(max-llm-files=${maxLlmFiles}).`,
  );

  const moduleNotes = await narrateModules(client, modelName, packs);
  const overview = await narrateOverview(
    client,
    modelName,
    basename(model.root),
    moduleNotes,
  );

  core.info(
    `Narration complete: ${moduleNotes.size}/${packs.length} module notes` +
      `${overview ? " + repo overview" : ""}.`,
  );

  return {
    ...model,
    narration: {
      enabled: true,
      model: modelName,
      overview,
      moduleNotes: Object.fromEntries(moduleNotes),
    },
  };
}
