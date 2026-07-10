import { describe, expect, it } from "vitest";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { scan } from "../src/scan/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(__dirname, "fixtures");
const REPO_ROOT = path.resolve(__dirname, "..");

describe("scan: ts-project fixture", () => {
  it("detects files, languages, TODOs, imports, and modules", async () => {
    const root = path.join(FIXTURES, "ts-project");
    const model = await scan(root);

    const paths = model.files.map((f) => f.path).sort();
    expect(paths).toEqual([
      "README.md",
      "package.json",
      "src/index.ts",
      "src/math.ts",
      "src/util.ts",
    ]);

    const indexFile = model.files.find((f) => f.path === "src/index.ts");
    expect(indexFile?.language).toBe("typescript");
    expect(indexFile?.loc).toBeGreaterThan(0);

    // TODO extraction
    expect(model.todos).toHaveLength(1);
    expect(model.todos[0]).toMatchObject({
      file: "src/util.ts",
      tag: "TODO",
      author: "nik",
    });
    expect(model.todos[0].text).toMatch(/slugify/i);

    // manifest
    expect(model.manifests).toHaveLength(1);
    expect(model.manifests[0]).toMatchObject({ path: "package.json", kind: "npm", name: "ts-fixture" });
    expect(model.manifests[0].dependencies).toContain("left-pad");
    expect(model.manifests[0].devDependencies).toContain("vitest");
    expect(model.manifests[0].scripts).toContain("build");

    // import edges -> module grouping: "(root)" and "src"
    const srcModule = model.modules.find((m) => m.name === "src");
    expect(srcModule).toBeDefined();
    expect(srcModule?.files.map((f) => f.path)).toEqual(["src/index.ts", "src/math.ts", "src/util.ts"]);
    // all imports are intra-module (src -> src), so no cross-module edges expected
    expect(srcModule?.importsFrom).toEqual([]);
    expect(srcModule?.importedBy).toEqual([]);

    // file-level edges resolve both extensionless and ESM ".js" specifiers to .ts sources
    expect(model.edges).toContainEqual({ from: "src/index.ts", to: "src/math.ts" });
    expect(model.edges).toContainEqual({ from: "src/index.ts", to: "src/util.ts" });

    // docs harvest
    expect(model.docs).toHaveLength(1);
    expect(model.docs[0]).toMatchObject({ path: "README.md", title: "TS Fixture" });
    expect(model.docs[0].excerpt).toMatch(/tiny fixture project/i);
  });
});

describe("scan: py-project fixture", () => {
  it("detects Python files, FIXME markers, requirements, and import edges", async () => {
    const root = path.join(FIXTURES, "py-project");
    const model = await scan(root);

    const paths = model.files.map((f) => f.path).sort();
    expect(paths).toEqual(["main.py", "pkg/helpers.py", "requirements.txt"]);

    expect(model.todos).toHaveLength(1);
    expect(model.todos[0]).toMatchObject({
      file: "pkg/helpers.py",
      tag: "FIXME",
      author: "nik",
    });

    expect(model.manifests).toHaveLength(1);
    expect(model.manifests[0]).toMatchObject({ path: "requirements.txt", kind: "python-requirements" });
    expect(model.manifests[0].dependencies.sort()).toEqual(["click", "requests"]);

    // main.py (root module) imports pkg.helpers -> pkg/helpers.py (pkg module)
    const rootModule = model.modules.find((m) => m.name === "(root)");
    const pkgModule = model.modules.find((m) => m.name === "pkg");
    expect(rootModule).toBeDefined();
    expect(pkgModule).toBeDefined();
    expect(rootModule?.importsFrom).toEqual(["pkg"]);
    expect(pkgModule?.importedBy).toEqual(["(root)"]);
    expect(rootModule?.fanOut).toBe(1);
    expect(pkgModule?.fanIn).toBe(1);
  });
});

describe("scan: polyglot-go fixture", () => {
  it("detects Go files, XXX marker, go.mod, and module-prefixed import edges", async () => {
    const root = path.join(FIXTURES, "polyglot-go");
    const model = await scan(root);

    const paths = model.files.map((f) => f.path).sort();
    expect(paths).toEqual(["cmd/main.go", "go.mod", "internal/util/util.go"]);

    expect(model.todos).toHaveLength(1);
    expect(model.todos[0]).toMatchObject({ file: "internal/util/util.go", tag: "XXX" });

    expect(model.manifests).toHaveLength(1);
    expect(model.manifests[0]).toMatchObject({
      path: "go.mod",
      kind: "go",
      name: "example.com/polyglot",
    });
    expect(model.manifests[0].dependencies).toContain("github.com/stretchr/testify");

    const cmdModule = model.modules.find((m) => m.name === "cmd");
    const internalModule = model.modules.find((m) => m.name === "internal");
    expect(cmdModule).toBeDefined();
    expect(internalModule).toBeDefined();
    expect(cmdModule?.importsFrom).toEqual(["internal"]);
    expect(internalModule?.importedBy).toEqual(["cmd"]);
  });
});

describe("scan: AutoWiki repo itself", () => {
  it("produces a non-empty model without throwing", async () => {
    const model = await scan(REPO_ROOT);

    expect(model.files.length).toBeGreaterThan(0);
    expect(model.modules.length).toBeGreaterThan(0);
    // The scanner's own source should not pick up node_modules/dist/.git files.
    expect(model.files.some((f) => f.path.startsWith("node_modules/"))).toBe(false);
    expect(model.files.some((f) => f.path.startsWith("dist/"))).toBe(false);
    expect(model.files.some((f) => f.path.startsWith(".git/"))).toBe(false);
    // Deterministic ordering (scanner sorts with localeCompare).
    const paths = model.files.map((f) => f.path);
    const sorted = [...paths].sort((a, b) => a.localeCompare(b));
    expect(paths).toEqual(sorted);
  });
});
