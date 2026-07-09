/**
 * File walk: discovers repo files via @actions/glob, applying sane defaults
 * (skip node_modules/.git/dist/build/vendor/coverage, lockfiles, binaries)
 * merged with user-supplied include/exclude globs.
 */
import * as glob from "@actions/glob";
import { promises as fs } from "node:fs";
import * as path from "node:path";

/** Max file size (bytes) for which content is read (LOC/TODO/import parsing). */
export const MAX_TEXT_READ_BYTES = 1024 * 1024; // 1 MB

export interface WalkOptions {
  /** Extra include globs (newline or comma separated), relative to root unless absolute. */
  include?: string;
  /** Extra exclude globs (newline or comma separated), relative to root unless absolute. */
  exclude?: string;
}

export interface WalkedFile {
  /** POSIX-style path relative to the scan root. */
  relPath: string;
  /** Absolute path on disk. */
  absPath: string;
  /** File size in bytes. */
  size: number;
}

export interface WalkResult {
  root: string;
  files: WalkedFile[];
}

const DEFAULT_EXCLUDE_DIRS = [
  "node_modules",
  ".git",
  "dist",
  "build",
  "vendor",
  "coverage",
];

const LOCKFILE_NAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "Cargo.lock",
  "poetry.lock",
  "go.sum",
]);

const BINARY_EXTENSIONS = new Set([
  // images
  "png",
  "jpg",
  "jpeg",
  "gif",
  "bmp",
  "ico",
  "webp",
  "svg",
  "tiff",
  // fonts
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  // archives
  "zip",
  "tar",
  "gz",
  "tgz",
  "bz2",
  "7z",
  "rar",
  "xz",
  // executables / native binaries
  "exe",
  "dll",
  "so",
  "dylib",
  "bin",
  "class",
  "jar",
  "wasm",
  "pdf",
  // media
  "mp3",
  "mp4",
  "mov",
  "avi",
  "wav",
  "flac",
  "ogg",
  // misc binary/data
  "db",
  "sqlite",
  "pyc",
]);

function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

/** True when the file's extension marks it as binary content (skip content reads). */
export function isBinaryExt(relPath: string): boolean {
  const base = path.basename(relPath);
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return false;
  const ext = base.slice(dot + 1).toLowerCase();
  return BINARY_EXTENSIONS.has(ext);
}

/** True when the filename is a known dependency lockfile (excluded from scanning). */
export function isLockfile(relPath: string): boolean {
  return LOCKFILE_NAMES.has(path.basename(relPath));
}

function splitPatternList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export async function walk(root: string, opts: WalkOptions = {}): Promise<WalkResult> {
  const patterns: string[] = [path.join(root, "**", "*")];

  for (const dir of DEFAULT_EXCLUDE_DIRS) {
    patterns.push(`!${path.join(root, "**", dir, "**")}`);
  }
  for (const lock of LOCKFILE_NAMES) {
    patterns.push(`!${path.join(root, "**", lock)}`);
  }

  for (const inc of splitPatternList(opts.include)) {
    patterns.push(path.isAbsolute(inc) ? inc : path.join(root, inc));
  }
  for (const exc of splitPatternList(opts.exclude)) {
    const resolved = path.isAbsolute(exc) ? exc : path.join(root, exc);
    patterns.push(`!${resolved}`);
  }

  const globber = await glob.create(patterns.join("\n"), {
    followSymbolicLinks: false,
    matchDirectories: false,
    implicitDescendants: true,
  });

  const files: WalkedFile[] = [];
  for await (const absPath of globber.globGenerator()) {
    let stat;
    try {
      stat = await fs.stat(absPath);
    } catch {
      continue; // race: file removed between glob match and stat
    }
    if (!stat.isFile()) continue;

    const relPath = toPosix(path.relative(root, absPath));
    if (relPath.startsWith("..") || relPath === "") continue;
    // Defensive re-check in case a glob pattern edge case let an excluded dir through.
    const segments = relPath.split("/");
    if (segments.some((seg) => DEFAULT_EXCLUDE_DIRS.includes(seg))) continue;
    if (isLockfile(relPath)) continue;

    files.push({ relPath, absPath, size: stat.size });
  }

  files.sort((a, b) => a.relPath.localeCompare(b.relPath));

  return { root, files };
}
