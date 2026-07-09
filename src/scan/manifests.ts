/**
 * Manifest parsing: package.json, requirements.txt, pyproject.toml, go.mod,
 * Cargo.toml. Tolerant of absence/malformed content — never throws, just
 * skips the manifest on failure.
 */
import { promises as fs } from "node:fs";
import type { ManifestInfo } from "../types.js";
import type { WalkedFile } from "./walk.js";

async function readText(absPath: string): Promise<string | undefined> {
  try {
    return await fs.readFile(absPath, "utf8");
  } catch {
    return undefined;
  }
}

function stripVersionSpecifier(spec: string): string {
  // requirements.txt style: name==1.0, name>=1.0, name~=1.0, name[extra]>=1.0
  const m = /^([A-Za-z0-9_.\-]+)/.exec(spec.trim());
  return m ? m[1] : spec.trim();
}

function parsePackageJson(relPath: string, text: string): ManifestInfo | undefined {
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    const deps = json.dependencies && typeof json.dependencies === "object"
      ? Object.keys(json.dependencies as Record<string, unknown>)
      : [];
    const devDeps = json.devDependencies && typeof json.devDependencies === "object"
      ? Object.keys(json.devDependencies as Record<string, unknown>)
      : [];
    const scripts = json.scripts && typeof json.scripts === "object"
      ? Object.keys(json.scripts as Record<string, unknown>)
      : [];
    let workspaces: string[] | undefined;
    if (Array.isArray(json.workspaces)) {
      workspaces = json.workspaces.filter((w): w is string => typeof w === "string");
    } else if (
      json.workspaces &&
      typeof json.workspaces === "object" &&
      Array.isArray((json.workspaces as Record<string, unknown>).packages)
    ) {
      workspaces = ((json.workspaces as Record<string, unknown>).packages as unknown[]).filter(
        (w): w is string => typeof w === "string",
      );
    }

    const info: ManifestInfo = {
      path: relPath,
      kind: "npm",
      dependencies: deps.sort(),
    };
    if (typeof json.name === "string") info.name = json.name;
    if (scripts.length > 0) info.scripts = scripts.sort();
    if (devDeps.length > 0) info.devDependencies = devDeps.sort();
    if (workspaces && workspaces.length > 0) info.workspaces = workspaces;
    return info;
  } catch {
    return undefined;
  }
}

function parseRequirementsTxt(relPath: string, text: string): ManifestInfo | undefined {
  const deps: string[] = [];
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("-")) continue;
    const name = stripVersionSpecifier(line.split(";")[0]);
    if (name) deps.push(name);
  }
  if (deps.length === 0) return { path: relPath, kind: "python-requirements", dependencies: [] };
  return { path: relPath, kind: "python-requirements", dependencies: Array.from(new Set(deps)).sort() };
}

function extractTomlSection(text: string, header: string): string | undefined {
  const headerRe = new RegExp(`^\\s*\\[${header.replace(/[.[\]]/g, "\\$&")}\\]\\s*$`, "m");
  const match = headerRe.exec(text);
  if (!match) return undefined;
  const start = match.index + match[0].length;
  const rest = text.slice(start);
  const nextHeader = /^\s*\[/m.exec(rest);
  return nextHeader ? rest.slice(0, nextHeader.index) : rest;
}

function parsePyprojectToml(relPath: string, text: string): ManifestInfo | undefined {
  try {
    const nameMatch = /^\s*name\s*=\s*"([^"]+)"/m.exec(text);
    const deps: string[] = [];

    // PEP 621: [project] dependencies = ["foo>=1.0", "bar"]
    const projectSection = extractTomlSection(text, "project");
    if (projectSection) {
      const depsArrayMatch = /dependencies\s*=\s*\[([^\]]*)\]/s.exec(projectSection);
      if (depsArrayMatch) {
        const items = depsArrayMatch[1].match(/"([^"]+)"/g) ?? [];
        for (const raw of items) {
          const inner = raw.slice(1, -1);
          const name = stripVersionSpecifier(inner);
          if (name) deps.push(name);
        }
      }
    }

    // Poetry: [tool.poetry.dependencies] name = "^1.0"
    const poetrySection = extractTomlSection(text, "tool\\.poetry\\.dependencies");
    if (poetrySection) {
      for (const rawLine of poetrySection.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const kv = /^([A-Za-z0-9_.\-]+)\s*=/.exec(line);
        if (kv && kv[1].toLowerCase() !== "python") deps.push(kv[1]);
      }
    }

    let name: string | undefined = nameMatch?.[1];
    if (!name) {
      const poetryNameMatch = extractTomlSection(text, "tool\\.poetry");
      const poetryName = poetryNameMatch ? /^\s*name\s*=\s*"([^"]+)"/m.exec(poetryNameMatch) : undefined;
      name = poetryName?.[1];
    }

    const info: ManifestInfo = {
      path: relPath,
      kind: "python-pyproject",
      dependencies: Array.from(new Set(deps)).sort(),
    };
    if (name) info.name = name;
    return info;
  } catch {
    return undefined;
  }
}

function parseGoMod(relPath: string, text: string): ManifestInfo | undefined {
  try {
    const moduleMatch = /^\s*module\s+(\S+)/m.exec(text);
    const deps: string[] = [];

    const blockMatch = /require\s*\(([^)]*)\)/s.exec(text);
    if (blockMatch) {
      for (const rawLine of blockMatch[1].split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("//")) continue;
        const m = /^(\S+)\s+\S+/.exec(line);
        if (m) deps.push(m[1]);
      }
    }
    const singleRe = /^\s*require\s+(\S+)\s+\S+/gm;
    let m: RegExpExecArray | null;
    while ((m = singleRe.exec(text))) {
      deps.push(m[1]);
    }

    const info: ManifestInfo = {
      path: relPath,
      kind: "go",
      dependencies: Array.from(new Set(deps)).sort(),
    };
    if (moduleMatch) info.name = moduleMatch[1];
    return info;
  } catch {
    return undefined;
  }
}

function parseCargoToml(relPath: string, text: string): ManifestInfo | undefined {
  try {
    const packageSection = extractTomlSection(text, "package");
    const nameMatch = packageSection ? /^\s*name\s*=\s*"([^"]+)"/m.exec(packageSection) : undefined;

    const deps: string[] = [];
    const depsSection = extractTomlSection(text, "dependencies");
    if (depsSection) {
      for (const rawLine of depsSection.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const kv = /^([A-Za-z0-9_.\-]+)\s*=/.exec(line);
        if (kv) deps.push(kv[1]);
      }
    }

    const info: ManifestInfo = {
      path: relPath,
      kind: "cargo",
      dependencies: Array.from(new Set(deps)).sort(),
    };
    if (nameMatch) info.name = nameMatch[1];
    return info;
  } catch {
    return undefined;
  }
}

/** Parses all known manifest files found during the walk. Never throws. */
export async function parseManifests(files: WalkedFile[]): Promise<ManifestInfo[]> {
  const manifests: ManifestInfo[] = [];

  for (const f of files) {
    const base = f.relPath.split("/").pop() ?? f.relPath;
    let parser: ((relPath: string, text: string) => ManifestInfo | undefined) | undefined;

    if (base === "package.json") parser = parsePackageJson;
    else if (base === "requirements.txt") parser = parseRequirementsTxt;
    else if (base === "pyproject.toml") parser = parsePyprojectToml;
    else if (base === "go.mod") parser = parseGoMod;
    else if (base === "Cargo.toml") parser = parseCargoToml;
    else continue;

    const text = await readText(f.absPath);
    if (text === undefined) continue;

    try {
      const info = parser(f.relPath, text);
      if (info) manifests.push(info);
    } catch {
      // Tolerant: malformed manifest is skipped, never throws.
    }
  }

  return manifests.sort((a, b) => a.path.localeCompare(b.path));
}
