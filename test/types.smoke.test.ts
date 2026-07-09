import { describe, expect, it } from "vitest";
import type { RepoModel } from "../src/types.js";

describe("types smoke test", () => {
  it("constructs a minimal RepoModel with empty collections", () => {
    const model: RepoModel = {
      root: ".",
      files: [],
      modules: [],
      edges: [],
      todos: [],
      manifests: [],
      diagrams: [],
      docs: [],
    };

    expect(model.root).toBe(".");
    expect(model.files).toHaveLength(0);
    expect(model.modules).toHaveLength(0);
  });
});
