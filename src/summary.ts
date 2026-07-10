/**
 * Phase 6: GitHub job summary — stats and site info written to
 * GITHUB_STEP_SUMMARY via core.summary. No-op outside GitHub Actions
 * (core.summary.write throws without the env var).
 */
import * as core from "@actions/core";
import type { RepoModel } from "./types.js";

export async function writeJobSummary(
  model: RepoModel,
  siteDir: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  if (!env.GITHUB_STEP_SUMMARY) return;

  const stats = model.analysis?.stats;
  const narration = model.narration;

  const summary = core.summary
    .addHeading("AutoWiki Pages", 2)
    .addTable([
      [
        { data: "Files", header: true },
        { data: "LOC", header: true },
        { data: "Modules", header: true },
        { data: "Languages", header: true },
        { data: "TODOs", header: true },
      ],
      [
        String(stats?.totalFiles ?? model.files.length),
        (stats?.totalLoc ?? 0).toLocaleString("en-US"),
        String(model.modules.length),
        String(stats?.languages.length ?? 0),
        String(model.todos.length),
      ],
    ])
    .addRaw(
      narration?.enabled
        ? `AI architecture notes: **on** (${narration.model ?? "unknown model"}, ` +
            `${Object.keys(narration.moduleNotes).length} module notes` +
            `${narration.overview ? " + overview" : ""}).`
        : "AI architecture notes: **off** (no `anthropic-api-key`) — templated prose used.",
      true,
    )
    .addRaw(`Site generated in \`${siteDir}\` — ready for \`actions/upload-pages-artifact\`.`, true);

  if (stats && stats.languages.length > 0) {
    const top = stats.languages
      .slice(0, 5)
      .map((l) => `${l.language} (${l.loc.toLocaleString("en-US")} LOC)`)
      .join(", ");
    summary.addRaw(`Top languages: ${top}.`, true);
  }

  await summary.write();
}
