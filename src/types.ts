/**
 * Shared model types for AutoWiki Pages.
 *
 * These are minimal, reasonable shapes for Phase 1 scaffolding.
 * Later phases (scan/analyze/narrate/site) will extend and refine
 * these interfaces as real data flows through the pipeline.
 */

/** A single file discovered during the repo scan. */
export interface FileInfo {
  /** Path relative to the scan root. */
  path: string;
  /** Detected language/extension label, e.g. "typescript", "python". */
  language: string;
  /** Lines of code (best-effort count). */
  loc: number;
  /** File size in bytes. */
  size: number;
}

/** A logical grouping of files (typically a top-level directory). */
export interface ModuleInfo {
  /** Module identifier, usually a directory path (or "(root)" for top-level files). */
  name: string;
  /** Files that belong to this module. */
  files: FileInfo[];
  /** Names of modules this module imports from. */
  importsFrom: string[];
  /** Names of modules that import this module. */
  importedBy: string[];
  /** Total lines of code across the module's files. */
  loc: number;
  /** LOC broken down by detected language. */
  languages: Record<string, number>;
  /** Number of distinct modules that import this module (== importedBy.length). */
  fanIn: number;
  /** Number of distinct modules this module imports from (== importsFrom.length). */
  fanOut: number;
}

/** A file-level import edge discovered by the import scanners. */
export interface ImportEdge {
  /** Repo-relative path of the importing file. */
  from: string;
  /** Repo-relative path of the imported file. */
  to: string;
}

/** A TODO/FIXME/HACK/etc. comment extracted from source. */
export interface TodoItem {
  /** File path relative to the scan root. */
  file: string;
  /** 1-based line number. */
  line: number;
  /** Tag keyword, e.g. "TODO", "FIXME", "HACK", "XXX", "BUG", "NOTE". */
  tag: string;
  /** Comment text following the tag. */
  text: string;
  /** Optional author hint parsed from the comment, if present. */
  author?: string;
}

/** A Mermaid (or other) diagram to be embedded in the generated site. */
export interface Diagram {
  /** Diagram identifier/title. */
  id: string;
  /** Diagram type, e.g. "flowchart-lr", "flowchart-td". */
  type: string;
  /** Raw Mermaid source. */
  source: string;
}

/** Facts parsed from a project manifest file (package.json, go.mod, etc.). */
export interface ManifestInfo {
  /** Path to the manifest file, relative to scan root. */
  path: string;
  /** Manifest kind, e.g. "npm", "python-pyproject", "go", "cargo", "maven". */
  kind: string;
  /** Project/package name, if declared. */
  name?: string;
  /** Declared dependency names. */
  dependencies: string[];
  /** Declared script/task names, if applicable. */
  scripts?: string[];
  /** Declared dev-dependency names, if applicable (e.g. npm devDependencies). */
  devDependencies?: string[];
  /** Declared workspace globs, if applicable (e.g. npm/yarn workspaces). */
  workspaces?: string[];
}

/** A harvested README/doc summary (title + first paragraph) for the LLM fact pack. */
export interface DocSummary {
  /** Path to the doc file, relative to scan root. */
  path: string;
  /** First heading text, or filename if no heading found. */
  title: string;
  /** First non-empty paragraph following the heading. */
  excerpt: string;
}

/** Per-language aggregate counts for the stats panel. */
export interface LanguageStat {
  /** Language label as reported by the scanner, e.g. "typescript". */
  language: string;
  /** Number of files detected as this language. */
  files: number;
  /** Total lines of code across those files. */
  loc: number;
}

/** Repo-wide statistics panel derived from the scan (Phase 3). */
export interface StatsPanel {
  /** Total number of scanned files. */
  totalFiles: number;
  /** Total lines of code across all scanned files. */
  totalLoc: number;
  /** Per-language breakdown, sorted by LOC descending. */
  languages: LanguageStat[];
  /** Top-level dependency names declared across all manifests (deduped, sorted). */
  dependencies: string[];
}

/** Templated (non-LLM) architecture prose for one module — the no-API-key fallback. */
export interface ModuleSkeleton {
  /** Module name this skeleton describes. */
  module: string;
  /** Markdown fact sheet: files, LOC, languages, imports in/out, manifest role. */
  markdown: string;
}

/** Deterministic analysis outputs (Phase 3) consumed by the site generator. */
export interface Analysis {
  /** Repo-wide statistics panel. */
  stats: StatsPanel;
  /**
   * HTML nested-list directory tree, present only when the repo has too many
   * directories for a readable Mermaid diagram (> ~40 dirs).
   */
  dirTreeHtml?: string;
  /**
   * GitHub blob URL prefix ("https://github.com/{owner}/{repo}/blob/{sha}/")
   * for linking TODO rows to source; absent outside GitHub Actions.
   */
  blobUrlBase?: string;
  /** Per-module templated prose, in the same order as RepoModel.modules. */
  skeletons: ModuleSkeleton[];
}

/** LLM-generated prose (Phase 4) — present only when an API key was provided. */
export interface Narration {
  /** Whether narration ran (API key present and calls attempted). */
  enabled: boolean;
  /** Model ID used for generation. */
  model?: string;
  /** Repo-level architecture overview markdown, if generated. */
  overview?: string;
  /**
   * Per-module prose keyed by module name. Modules absent from this map
   * fall back to their Analysis.skeletons entry at render time.
   */
  moduleNotes: Record<string, string>;
}

/** Top-level model produced by the scan phase and consumed by later phases. */
export interface RepoModel {
  /** Root path that was scanned. */
  root: string;
  /** All discovered files. */
  files: FileInfo[];
  /** Files grouped into modules. */
  modules: ModuleInfo[];
  /** File-level intra-repo import edges (deduplicated, sorted). */
  edges: ImportEdge[];
  /** Extracted TODO/FIXME items. */
  todos: TodoItem[];
  /** Parsed manifests. */
  manifests: ManifestInfo[];
  /** Diagrams generated from the model (populated in later phases). */
  diagrams: Diagram[];
  /** Harvested README/docs summaries. */
  docs: DocSummary[];
  /** Deterministic analysis outputs (populated by the analyze phase). */
  analysis?: Analysis;
  /** LLM narration outputs (populated by the narrate phase when key-gated on). */
  narration?: Narration;
}
