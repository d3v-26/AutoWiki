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
  /** Module identifier, usually a directory path. */
  name: string;
  /** Files that belong to this module. */
  files: FileInfo[];
  /** Names of modules this module imports from. */
  importsFrom: string[];
  /** Names of modules that import this module. */
  importedBy: string[];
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
}

/** Top-level model produced by the scan phase and consumed by later phases. */
export interface RepoModel {
  /** Root path that was scanned. */
  root: string;
  /** All discovered files. */
  files: FileInfo[];
  /** Files grouped into modules. */
  modules: ModuleInfo[];
  /** Extracted TODO/FIXME items. */
  todos: TodoItem[];
  /** Parsed manifests. */
  manifests: ManifestInfo[];
  /** Diagrams generated from the model (populated in later phases). */
  diagrams: Diagram[];
}
