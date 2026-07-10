import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "@actions/core";

import { writeJobSummary } from "../src/summary.js";
import type { RepoModel } from "../src/types.js";

function makeModel(narrationEnabled: boolean): RepoModel {
  return {
    root: "/repos/demo",
    files: [{ path: "a.ts", language: "typescript", loc: 10, size: 100 }],
    modules: [],
    edges: [],
    todos: [],
    manifests: [],
    diagrams: [],
    docs: [],
    analysis: {
      stats: {
        totalFiles: 1,
        totalLoc: 10,
        languages: [{ language: "typescript", files: 1, loc: 10 }],
        dependencies: [],
      },
      skeletons: [],
    },
    narration: narrationEnabled
      ? { enabled: true, model: "claude-opus-4-8", overview: "x", moduleNotes: { m: "note" } }
      : { enabled: false, moduleNotes: {} },
  };
}

const originalEnv = process.env.GITHUB_STEP_SUMMARY;

// core.summary memoizes its file path on first write, so every test shares
// one summary file and truncates it between writes.
let summaryFile: string;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "autowiki-summary-"));
  summaryFile = join(dir, "summary.md");
  await writeFile(summaryFile, "");
});

afterEach(() => {
  if (originalEnv === undefined) delete process.env.GITHUB_STEP_SUMMARY;
  else process.env.GITHUB_STEP_SUMMARY = originalEnv;
  core.summary.emptyBuffer();
});

describe("writeJobSummary", () => {
  it("no-ops outside GitHub Actions", async () => {
    delete process.env.GITHUB_STEP_SUMMARY;
    await expect(writeJobSummary(makeModel(false), "/out")).resolves.toBeUndefined();
  });

  it("writes stats table and narration-off note", async () => {
    await writeFile(summaryFile, "");
    process.env.GITHUB_STEP_SUMMARY = summaryFile;

    await writeJobSummary(makeModel(false), "/out/site");
    const content = await readFile(summaryFile, "utf8");
    expect(content).toContain("AutoWiki Pages");
    expect(content).toContain("<table>");
    expect(content).toContain("typescript");
    expect(content).toContain("**off**");
    expect(content).toContain("/out/site");
  });

  it("reports the model and note count when narration ran", async () => {
    await writeFile(summaryFile, "");
    process.env.GITHUB_STEP_SUMMARY = summaryFile;

    await writeJobSummary(makeModel(true), "/out/site");
    const content = await readFile(summaryFile, "utf8");
    expect(content).toContain("**on**");
    expect(content).toContain("claude-opus-4-8");
    expect(content).toContain("1 module notes");
  });
});
