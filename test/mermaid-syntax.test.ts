// @vitest-environment jsdom
/**
 * Validates generated Mermaid sources with the real Mermaid parser (jsdom),
 * so label-escaping regressions fail in CI rather than on the rendered site.
 */
import { describe, expect, it } from "vitest";
import mermaid from "mermaid";

import { buildDepGraphDiagram } from "../src/analyze/depgraph.js";
import { buildDirTree } from "../src/analyze/dirtree.js";
import { buildModuleDiagram } from "../src/site/module-diagram.js";
import type { FileInfo, ModuleInfo } from "../src/types.js";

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

describe("generated Mermaid parses", () => {
  it("dep graph with hostile labels", async () => {
    const modules = [
      makeModule({ name: 'a(b)[c]{d} "quoted" <tag>', importsFrom: ["end"] }),
      makeModule({ name: "end" }), // "end" is a Mermaid keyword — must survive quoting
      makeModule({ name: "src/deep-dir_v2.0" }),
    ];
    const diagram = buildDepGraphDiagram(modules)!;
    await expect(mermaid.parse(diagram.source)).resolves.toBeTruthy();
  });

  it("directory tree diagram", async () => {
    const files: FileInfo[] = [
      { path: "src (old)/a.ts", language: "typescript", loc: 1, size: 1 },
      { path: "src (old)/nested/b.ts", language: "typescript", loc: 1, size: 1 },
      { path: "test/c.ts", language: "typescript", loc: 1, size: 1 },
    ];
    const { diagram } = buildDirTree(files);
    await expect(mermaid.parse(diagram!.source)).resolves.toBeTruthy();
  });

  it("module-local neighborhood diagram with hostile labels", async () => {
    const diagram = buildModuleDiagram(
      makeModule({
        name: 'pkg(core) "q" <t>',
        importsFrom: ["end", "src/deep-dir_v2.0"],
        importedBy: ["a{b}[c]"],
      }),
    )!;
    await expect(mermaid.parse(diagram.source)).resolves.toBeTruthy();
  });
});
