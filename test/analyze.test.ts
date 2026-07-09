import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { scan } from "../src/scan/index.js";
import { analyze } from "../src/analyze/index.js";
import { buildDepGraphDiagram } from "../src/analyze/depgraph.js";
import { buildDirTree, collectDirs } from "../src/analyze/dirtree.js";
import { buildStats } from "../src/analyze/stats.js";
import { blobUrlBase } from "../src/analyze/links.js";
import { buildSkeletons } from "../src/analyze/skeleton.js";
import type { FileInfo, ModuleInfo } from "../src/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => join(here, "fixtures", name);

function makeModule(overrides: Partial<ModuleInfo> & { name: string }): ModuleInfo {
  return {
    files: [],
    importsFrom: [],
    importedBy: [],
    loc: 0,
    languages: {},
    fanIn: 0,
    fanOut: 0,
    ...overrides,
  };
}

function makeFile(path: string, loc = 10): FileInfo {
  return { path, language: "typescript", loc, size: loc * 40 };
}

describe("depgraph", () => {
  it("emits one node per module and only scanned edges", () => {
    const modules = [
      makeModule({ name: "src", importsFrom: ["lib"], fanOut: 1 }),
      makeModule({ name: "lib", importedBy: ["src"], fanIn: 1 }),
      makeModule({ name: "docs" }),
    ];
    const diagram = buildDepGraphDiagram(modules);
    expect(diagram).toBeDefined();
    expect(diagram!.source).toContain("flowchart LR");
    expect(diagram!.source).toContain('m0["src"]');
    expect(diagram!.source).toContain('m1["lib"]');
    expect(diagram!.source).toContain("m0 --> m1");
    // docs has no edges: node present, no edge lines mention it
    expect(diagram!.source).toContain('m2["docs"]');
    expect(diagram!.source).not.toMatch(/m2 -->|--> m2/);
  });

  it("quotes labels so special characters cannot break Mermaid", () => {
    const modules = [
      makeModule({ name: 'pkg(core)[x]{y} "q"', importsFrom: ["b"] }),
      makeModule({ name: "b" }),
    ];
    const diagram = buildDepGraphDiagram(modules)!;
    expect(diagram.source).toContain('m0["pkg(core)[x]{y} #quot;q#quot;"]');
    expect(diagram.source).not.toContain('"q"'); // raw quotes never emitted
  });

  it("collapses beyond the node cap into an 'others' node without duplicate edges", () => {
    const modules: ModuleInfo[] = [];
    for (let i = 0; i < 35; i++) {
      // every module imports from module "hub" (index 0)
      modules.push(
        makeModule({
          name: i === 0 ? "hub" : `mod${i}`,
          importsFrom: i === 0 ? [] : ["hub"],
        }),
      );
    }
    const diagram = buildDepGraphDiagram(modules)!;
    expect(diagram.source).toContain('others["5 more modules"]');
    const collapsedEdges = diagram.source
      .split("\n")
      .filter((l) => l.trim() === "others --> m0");
    expect(collapsedEdges).toHaveLength(1); // 5 collapsed modules -> 1 merged edge
  });

  it("returns undefined for fewer than two modules", () => {
    expect(buildDepGraphDiagram([makeModule({ name: "only" })])).toBeUndefined();
  });
});

describe("dirtree", () => {
  it("diagrams small trees with parent -> child edges", () => {
    const files = [
      makeFile("src/a.ts"),
      makeFile("src/scan/b.ts"),
      makeFile("test/c.ts"),
      makeFile("root.ts"),
    ];
    expect(collectDirs(files)).toEqual(["src", "src/scan", "test"]);
    const { diagram, html } = buildDirTree(files);
    expect(html).toBeUndefined();
    expect(diagram!.source).toContain("flowchart TD");
    expect(diagram!.source).toContain("root --> d0"); // src
    expect(diagram!.source).toContain("d0 --> d1"); // src -> src/scan
    expect(diagram!.source).toContain('d1["scan"]');
  });

  it("falls back to an HTML tree beyond 40 directories", () => {
    const files: FileInfo[] = [];
    for (let i = 0; i < 45; i++) files.push(makeFile(`dir${String(i).padStart(2, "0")}/f.ts`));
    const { diagram, html } = buildDirTree(files);
    expect(diagram).toBeUndefined();
    expect(html).toContain('<ul class="dir-tree">');
    expect(html).toContain("<code>dir00/</code>");
  });

  it("escapes HTML in directory names", () => {
    const files: FileInfo[] = [makeFile("<script>/f.ts")];
    for (let i = 0; i < 44; i++) files.push(makeFile(`d${i}/f.ts`));
    const { html } = buildDirTree(files);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("returns empty result for a flat repo", () => {
    expect(buildDirTree([makeFile("a.ts"), makeFile("b.ts")])).toEqual({});
  });
});

describe("stats", () => {
  it("aggregates LOC by language and dedupes manifest dependencies", () => {
    const files: FileInfo[] = [
      { path: "a.ts", language: "typescript", loc: 100, size: 1 },
      { path: "b.ts", language: "typescript", loc: 50, size: 1 },
      { path: "c.py", language: "python", loc: 200, size: 1 },
    ];
    const manifests = [
      { path: "package.json", kind: "npm", dependencies: ["react", "zod"] },
      { path: "sub/package.json", kind: "npm", dependencies: ["zod", "aaa"] },
    ];
    const stats = buildStats(files, manifests);
    expect(stats.totalFiles).toBe(3);
    expect(stats.totalLoc).toBe(350);
    expect(stats.languages).toEqual([
      { language: "python", files: 1, loc: 200 },
      { language: "typescript", files: 2, loc: 150 },
    ]);
    expect(stats.dependencies).toEqual(["aaa", "react", "zod"]);
  });
});

describe("links", () => {
  it("builds a blob URL base from Actions env", () => {
    expect(
      blobUrlBase({ GITHUB_REPOSITORY: "acme/widgets", GITHUB_SHA: "abc123" }),
    ).toBe("https://github.com/acme/widgets/blob/abc123/");
  });

  it("honors GITHUB_SERVER_URL for GHES", () => {
    expect(
      blobUrlBase({
        GITHUB_REPOSITORY: "acme/widgets",
        GITHUB_SHA: "abc123",
        GITHUB_SERVER_URL: "https://ghe.example.com",
      }),
    ).toBe("https://ghe.example.com/acme/widgets/blob/abc123/");
  });

  it("returns undefined outside Actions", () => {
    expect(blobUrlBase({})).toBeUndefined();
  });
});

describe("skeletons", () => {
  it("renders facts for every module including manifest role", () => {
    const mod = makeModule({
      name: "src",
      files: [makeFile("src/big.ts", 500), makeFile("src/small.ts", 5)],
      loc: 505,
      languages: { typescript: 505 },
      importsFrom: ["lib"],
      importedBy: [],
      fanOut: 1,
    });
    const rootMod = makeModule({ name: "(root)", files: [makeFile("package.json", 20)] });
    const skeletons = buildSkeletons(
      [mod, rootMod],
      [{ path: "package.json", kind: "npm", name: "widgets", dependencies: ["zod"] }],
    );
    expect(skeletons).toHaveLength(2);
    const src = skeletons[0];
    expect(src.module).toBe("src");
    expect(src.markdown).toContain("## src");
    expect(src.markdown).toContain("**Files:** 2 (505 LOC)");
    expect(src.markdown).toContain("**Imports from:** `lib`");
    expect(src.markdown).toContain("`src/big.ts` (500 LOC)");
    const root = skeletons[1];
    expect(root.markdown).toContain("**Manifest:** `package.json` (npm for `widgets`), 1 dependencies");
  });
});

describe("analyze: end-to-end on fixtures", () => {
  it("populates diagrams and analysis for the TS fixture", async () => {
    const model = await analyze(await scan(fixture("ts-project")));
    expect(model.diagrams.length).toBeGreaterThan(0);
    const dep = model.diagrams.find((d) => d.id === "module-dependencies");
    expect(dep?.source).toContain("flowchart LR");
    expect(model.analysis).toBeDefined();
    expect(model.analysis!.stats.totalFiles).toBe(model.files.length);
    expect(model.analysis!.skeletons.map((s) => s.module)).toEqual(
      model.modules.map((m) => m.name),
    );
  });

  it("does not mutate its input model", async () => {
    const scanned = await scan(fixture("py-project"));
    const before = JSON.stringify(scanned);
    await analyze(scanned);
    expect(JSON.stringify(scanned)).toBe(before);
  });
});
