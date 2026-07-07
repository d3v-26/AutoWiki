import type { RepoModel } from "../types.js";

/**
 * Phase 4 stub: optional Claude-powered prose architecture notes,
 * gated on presence of an Anthropic API key. Degrades gracefully
 * (no-op) when the key is absent.
 *
 * TODO(phase-4): implement client.ts, facts.ts, generate.ts per
 * IMPLEMENTATION_PLAN.md Phase 4.
 */
export async function narrate(
  model: RepoModel,
  _apiKey: string | undefined,
  _modelName: string,
  _maxLlmFiles: number,
): Promise<RepoModel> {
  return model;
}
