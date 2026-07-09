/**
 * Templated per-module architecture prose — the static fallback that ships
 * when no Anthropic API key is provided. Pure facts from the RepoModel:
 * files, LOC, languages, imports in/out, manifest role, largest files.
 */
import type { ManifestInfo, ModuleInfo, ModuleSkeleton } from "../types.js";
import { moduleNameFor } from "../scan/modules.js";

const MAX_KEY_FILES = 5;

function formatList(items: string[]): string {
  return items.length > 0 ? items.map((i) => `\`${i}\``).join(", ") : "_none_";
}

function buildOne(mod: ModuleInfo, manifests: ManifestInfo[]): ModuleSkeleton {
  const languages = Object.entries(mod.languages)
    .sort((a, b) => b[1] - a[1])
    .map(([lang, loc]) => `${lang} (${loc.toLocaleString("en-US")} LOC)`);

  const keyFiles = [...mod.files]
    .sort((a, b) => b.loc - a.loc)
    .slice(0, MAX_KEY_FILES)
    .map((f) => `\`${f.path}\` (${f.loc.toLocaleString("en-US")} LOC)`);

  const ownManifests = manifests.filter((m) => moduleNameFor(m.path) === mod.name);

  const lines: string[] = [
    `## ${mod.name}`,
    "",
    `- **Files:** ${mod.files.length} (${mod.loc.toLocaleString("en-US")} LOC)`,
    `- **Languages:** ${languages.length > 0 ? languages.join(", ") : "_none detected_"}`,
    `- **Imports from:** ${formatList(mod.importsFrom)}`,
    `- **Imported by:** ${formatList(mod.importedBy)}`,
  ];

  for (const manifest of ownManifests) {
    const name = manifest.name ? ` for \`${manifest.name}\`` : "";
    lines.push(
      `- **Manifest:** \`${manifest.path}\` (${manifest.kind}${name}), ` +
        `${manifest.dependencies.length} dependencies`,
    );
  }

  if (keyFiles.length > 0) {
    lines.push("", `**Key files:** ${keyFiles.join(", ")}`);
  }

  return { module: mod.name, markdown: lines.join("\n") };
}

export function buildSkeletons(
  modules: ModuleInfo[],
  manifests: ManifestInfo[],
): ModuleSkeleton[] {
  return modules.map((mod) => buildOne(mod, manifests));
}
