import { describe, expect, it, beforeAll } from "vitest";
import { mkdtemp, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import MiniSearch from "minisearch";

import { render } from "../src/site/index.js";
import { buildSite, moduleHrefs } from "../src/site/pages.js";
import { buildModuleDiagram } from "../src/site/module-diagram.js";
import { mdToHtml } from "../src/site/markdown.js";
import { escapeHtml, slugify } from "../src/site/html.js";
import { SEARCH_OPTIONS } from "../src/site/search-common.js";
import type { FileInfo, ModuleInfo, RepoModel } from "../src/types.js";

function makeFile(path: string, loc = 10): FileInfo {
  return { path, language: "typescript", loc, size: loc * 40 };
}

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

function makeModel(): RepoModel {
  const modules = [
    makeModule({
      name: "src/core",
      files: [makeFile("src/core/index.ts", 120)],
      loc: 120,
      languages: { typescript: 120 },
      importedBy: ["src/cli"],
      fanIn: 1,
    }),
    makeModule({
      name: "src/cli",
      files: [makeFile("src/cli/main.ts", 40)],
      loc: 40,
      languages: { typescript: 40 },
      importsFrom: ["src/core"],
      fanOut: 1,
    }),
  ];
  return {
    root: "/repos/demo-project",
    files: modules.flatMap((m) => m.files),
    modules,
    edges: [{ from: "src/cli/main.ts", to: "src/core/index.ts" }],
    todos: [{ file: "src/core/index.ts", line: 7, tag: "TODO", text: "tighten types" }],
    manifests: [
      { path: "package.json", kind: "npm", name: "demo", dependencies: ["left-pad"] },
    ],
    diagrams: [
      { id: "module-dependencies", type: "flowchart-lr", source: "flowchart LR\n  a --> b" },
    ],
    docs: [{ path: "README.md", title: "Demo", excerpt: "A demo repository." }],
    analysis: {
      stats: {
        totalFiles: 2,
        totalLoc: 160,
        languages: [{ language: "typescript", files: 2, loc: 160 }],
        dependencies: ["left-pad"],
      },
      blobUrlBase: "https://github.com/acme/demo/blob/abc123/",
      skeletons: [
        { module: "src/core", markdown: "## src/core\n\n- **Files:** 1 (120 LOC)" },
        { module: "src/cli", markdown: "## src/cli\n\n- **Files:** 1 (40 LOC)" },
      ],
    },
    narration: {
      enabled: true,
      model: "claude-opus-4-8",
      overview: "The **demo** repo has two modules.\n\n<script>alert(1)</script>",
      moduleNotes: {
        "src/core": "Core logic. <img src=x onerror=alert(1)> See [docs](javascript:alert(1)).",
      },
    },
  };
}

describe("markdown rendering", () => {
  it("escapes raw HTML from untrusted prose", () => {
    const html = mdToHtml("hello <script>alert(1)</script> **bold**");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>bold</strong>");
  });

  it("drops javascript: link targets but keeps safe ones", () => {
    expect(mdToHtml("[x](javascript:alert(1))")).not.toContain("javascript:");
    expect(mdToHtml("[x](https://github.com/a/b)")).toContain('href="https://github.com/a/b"');
    expect(mdToHtml("[x](modules/index.html)")).toContain('href="modules/index.html"');
  });

  it("still escapes code blocks correctly", () => {
    const html = mdToHtml("```ts\nconst a: Array<string> = [];\n```");
    expect(html).toContain("Array&lt;string&gt;");
  });
});

describe("html primitives", () => {
  it("slugifies module names", () => {
    expect(slugify("src/scan")).toBe("src-scan");
    expect(slugify("(root)")).toBe("root");
    expect(slugify("___")).toBe("module");
  });

  it("assigns unique hrefs on slug collisions", () => {
    const hrefs = moduleHrefs([
      makeModule({ name: "src/scan" }),
      makeModule({ name: "src.scan" }),
    ]);
    expect(hrefs.get("src/scan")).not.toBe(hrefs.get("src.scan"));
  });

  it("escapes html special characters", () => {
    expect(escapeHtml('<a b="c">&')).toBe("&lt;a b=&quot;c&quot;&gt;&amp;");
  });
});

describe("module-diagram", () => {
  it("draws the module with import/imported-by neighbors", () => {
    const diagram = buildModuleDiagram(
      makeModule({ name: "src/cli", importsFrom: ["src/core"], importedBy: ["test"] }),
    )!;
    expect(diagram.source).toContain('self["src/cli"]');
    expect(diagram.source).toContain("self --> ");
    expect(diagram.source).toContain(" --> self");
  });

  it("returns undefined for isolated modules", () => {
    expect(buildModuleDiagram(makeModule({ name: "docs" }))).toBeUndefined();
  });
});

describe("buildSite", () => {
  const build = buildSite(makeModel());
  const byPath = new Map(build.pages.map((p) => [p.path, p.html]));

  it("emits all top-level pages plus one page per module", () => {
    for (const path of [
      "index.html",
      "architecture.html",
      "modules/index.html",
      "modules/src-core.html",
      "modules/src-cli.html",
      "diagrams.html",
      "todos.html",
      "stats.html",
    ]) {
      expect(byPath.has(path), path).toBe(true);
    }
  });

  it("uses only relative links (subpath-safe)", () => {
    for (const [path, html] of byPath) {
      expect(html, path).not.toMatch(/(href|src)="\//);
    }
  });

  it("references no external assets besides github.com source links", () => {
    for (const [path, html] of byPath) {
      const external = [...html.matchAll(/https?:\/\/[^"'\s<)]+/g)].map((m) => m[0]);
      for (const url of external) {
        expect(url, `${path}: ${url}`).toContain("github.com");
      }
    }
  });

  it("escapes LLM narration HTML on overview and module pages", () => {
    const overview = byPath.get("index.html")!;
    expect(overview).not.toContain("<script>alert(1)");
    expect(overview).toContain("&lt;script&gt;");
    const modulePage = byPath.get("modules/src-core.html")!;
    expect(modulePage).not.toContain("<img src=x");
    expect(modulePage).not.toContain("javascript:");
  });

  it("links TODO rows to the blob URL with line anchors", () => {
    const todos = byPath.get("todos.html")!;
    expect(todos).toContain(
      "https://github.com/acme/demo/blob/abc123/src/core/index.ts#L7",
    );
  });

  it("includes the mermaid bundle only on diagram pages", () => {
    expect(byPath.get("architecture.html")).toContain("assets/mermaid.min.js");
    expect(byPath.get("todos.html")).not.toContain("assets/mermaid.min.js");
  });

  it("uses ../ roots on module pages", () => {
    const page = byPath.get("modules/src-core.html")!;
    expect(page).toContain('href="../index.html"');
    expect(page).toContain('content="../"');
  });

  it("builds search docs loadable with the shared options", () => {
    const index = new MiniSearch(SEARCH_OPTIONS);
    index.addAll(build.searchDocs);
    const serialized = JSON.stringify(index);
    const loaded = MiniSearch.loadJSON(serialized, SEARCH_OPTIONS);
    const hits = loaded.search("core", { prefix: true });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]).toHaveProperty("href");
  });
});

describe("render", () => {
  let outDir: string;

  beforeAll(async () => {
    outDir = await mkdtemp(join(tmpdir(), "autowiki-site-"));
    await render(makeModel(), outDir);
  });

  it("writes pages, search index, and .nojekyll", async () => {
    const entries = await readdir(outDir);
    expect(entries).toContain("index.html");
    expect(entries).toContain("search-index.json");
    expect(entries).toContain(".nojekyll");
    expect(entries).toContain("modules");
  });

  it("copies browser asset bundles when dist is built", async () => {
    // dist/assets is produced by `npm run build`; skip quietly if absent.
    const built = await stat("dist/assets/mermaid.min.js").then(
      () => true,
      () => false,
    );
    if (!built) return;
    const assets = await readdir(join(outDir, "assets"));
    expect(assets).toContain("mermaid.min.js");
    expect(assets).toContain("search.js");
  });

  it("writes a search index MiniSearch can load", async () => {
    const raw = await readFile(join(outDir, "search-index.json"), "utf8");
    const loaded = MiniSearch.loadJSON(raw, SEARCH_OPTIONS);
    expect(loaded.search("demo", { prefix: true }).length).toBeGreaterThan(0);
  });
});
