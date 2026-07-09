/** Language detection and LOC counting from extension/filename heuristics. */
import * as path from "node:path";

export const EXTENSION_LANGUAGE: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  rb: "ruby",
  php: "php",
  cs: "csharp",
  c: "c",
  cpp: "cpp",
  cc: "cpp",
  h: "c",
  hpp: "cpp",
  swift: "swift",
  sh: "shell",
  bash: "shell",
  sql: "sql",
  html: "html",
  css: "css",
  scss: "scss",
  md: "markdown",
  yml: "yaml",
  yaml: "yaml",
  json: "json",
  toml: "toml",
};

const SPECIAL_FILENAMES: Record<string, string> = {
  Dockerfile: "docker",
  Makefile: "makefile",
};

/** Detects a coarse language label from a file's extension or well-known filename. */
export function detectLanguage(relPath: string): string {
  const base = path.basename(relPath);
  if (SPECIAL_FILENAMES[base]) return SPECIAL_FILENAMES[base];

  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "other";
  const ext = base.slice(dot + 1).toLowerCase();
  return EXTENSION_LANGUAGE[ext] ?? "other";
}

/** Counts non-empty lines in file content (best-effort LOC). */
export function countLoc(content: string): number {
  if (content.length === 0) return 0;
  const lines = content.split(/\r\n|\r|\n/);
  let count = 0;
  for (const line of lines) {
    if (line.trim().length > 0) count++;
  }
  return count;
}
