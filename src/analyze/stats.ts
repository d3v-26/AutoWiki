/**
 * Repo-wide statistics panel: LOC by language, file counts, and the deduped
 * union of top-level dependencies declared across all manifests.
 */
import type { FileInfo, LanguageStat, ManifestInfo, StatsPanel } from "../types.js";

export function buildStats(files: FileInfo[], manifests: ManifestInfo[]): StatsPanel {
  const byLanguage = new Map<string, LanguageStat>();
  let totalLoc = 0;

  for (const file of files) {
    totalLoc += file.loc;
    let stat = byLanguage.get(file.language);
    if (!stat) {
      stat = { language: file.language, files: 0, loc: 0 };
      byLanguage.set(file.language, stat);
    }
    stat.files += 1;
    stat.loc += file.loc;
  }

  const languages = Array.from(byLanguage.values()).sort((a, b) => {
    if (a.loc !== b.loc) return b.loc - a.loc;
    return a.language.localeCompare(b.language);
  });

  const dependencies = Array.from(
    new Set(manifests.flatMap((m) => m.dependencies)),
  ).sort();

  return { totalFiles: files.length, totalLoc, languages, dependencies };
}
