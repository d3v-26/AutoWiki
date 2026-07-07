# AutoWiki Pages — Implementation Plan

A GitHub Action that scans any repository, generates an architecture wiki (docs, Mermaid diagrams, architecture notes, TODO/FIXME tables), and deploys it as a GitHub Pages site.

**Locked decisions:**
- **Engine:** Hybrid — deterministic static analysis produces facts + Mermaid diagrams; Claude API writes prose architecture notes from those facts. Degrades gracefully to static-only when `ANTHROPIC_API_KEY` is absent.
- **Stack:** TypeScript JavaScript action (`runs.using: node24`), bundled with esbuild to a single `dist/index.js`.
- **Output:** Self-contained static HTML (inlined CSS/JS, bundled Mermaid, client-side search). No site-build dependency in the consumer workflow.

Each phase is self-contained and executable in a fresh context. Follow the doc references; do not invent APIs.

---

## Phase 0 — Documentation Discovery (COMPLETE — findings below)

### Verified facts (sources cited)

**GitHub Actions runtime & metadata** (source: docs.github.com → workflows-and-actions/metadata-syntax, fetched 2026-07-07):
- JS actions support `runs.using: node20` or `node24`. Use **`node24`**.
- Required `action.yml` fields: `name`, `description`, `runs.main` (+ `runs.using`).
- `branding` optional: `icon` (Feather set), `color` (white/black/yellow/blue/green/orange/red/purple/gray-dark).

**Pages deployment** (source: github.com/actions/deploy-pages README, fetched 2026-07-07):
- `actions/deploy-pages@v4` is the documented major (v5.0.0 released 2026-03 — pin v4 in examples, note v5 in README).
- Required job permissions: `pages: write`, `id-token: write`.
- Companion actions: `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, `actions/checkout@v5`.

**Claude API** (source: `claude-api` skill, `typescript/claude-api/README.md` + `shared/prompt-caching.md`, cached 2026-06-24):
- SDK: `@anthropic-ai/sdk`. Client: `new Anthropic()` (reads `ANTHROPIC_API_KEY` env).
- Model: `claude-opus-4-8` (default per skill guidance; expose as action input).
- Thinking: `thinking: { type: "adaptive" }` — **never** `budget_tokens` (400 on Opus 4.8).
- **No** `temperature`/`top_p`/`top_k` (400 on Opus 4.8). No assistant prefill.
- Streaming for long outputs: `client.messages.stream(...)` + `await stream.finalMessage()`.
- Prompt caching: shared system prompt as `system: [{type:"text", text, cache_control:{type:"ephemeral"}}]` — stable prefix first, per-module facts in the user turn. Min cacheable prefix on Opus 4.8 is 4096 tokens.
- Response content is a discriminated union — narrow on `block.type === "text"` before reading `.text`.
- Errors: typed classes `Anthropic.RateLimitError`, `Anthropic.APIError`, etc. — catch most-specific first; never string-match messages.
- Types: use `Anthropic.MessageParam`, `Anthropic.Message` — do not redefine.

### Allowed dependency list

| Package | Purpose |
|---|---|
| `@actions/core` | inputs/outputs/logging/summary |
| `@actions/glob` | file globbing (hashFiles-compatible) |
| `@anthropic-ai/sdk` | Claude API |
| `ts-morph` | TS/JS import graph (wraps TypeScript compiler API — no native builds) |
| `minisearch` | client-side search index (small, inlinable) |
| `mermaid` | bundled into the HTML output for client-side rendering |
| `esbuild` | bundler (devDep) |
| `vitest` | tests (devDep) |

### Anti-patterns (DO NOT)
- No `tree-sitter` native modules — they break single-file bundling for JS actions.
- No `budget_tokens`, no `temperature` on Opus 4.8 calls (400).
- No `docker://` or composite steps in `action.yml` — pure `node24` JS action.
- No CDN references in generated HTML — everything inlined (site must work on any Pages origin, and consumer repos may have strict CSP).
- Don't call the API without checking key presence first — static-only mode is a first-class path, not an error path.
- Don't parse tool/LLM JSON with regex — `JSON.parse` only.

---

## Phase 1 — Scaffold & Action Skeleton

**Goal:** repo compiles, bundles, and runs as a no-op action.

1. `package.json` (`"type": "module"`), `tsconfig.json` (strict, `moduleResolution: bundler`), `vitest.config.ts`.
2. `action.yml`:
   ```yaml
   name: "AutoWiki Pages"
   description: "Turn any repository into a hosted architecture wiki on GitHub Pages"
   branding: { icon: book-open, color: blue }
   inputs:
     path:            { description: "Root to scan", default: "." }
     output-dir:      { description: "Site output dir", default: "autowiki-site" }
     anthropic-api-key: { description: "Enables AI architecture notes", required: false }
     model:           { description: "Claude model", default: "claude-opus-4-8" }
     include:         { description: "Extra glob includes", required: false }
     exclude:         { description: "Extra glob excludes", required: false }
     max-llm-files:   { description: "Cap on modules sent to Claude", default: "40" }
   outputs:
     site-dir: { description: "Path to generated site" }
     pages-artifact-ready: { description: "true when site dir is ready for upload-pages-artifact" }
   runs: { using: node24, main: dist/index.js }
   ```
3. `src/main.ts` entry: read inputs via `@actions/core`, orchestrate `scan → analyze → narrate → render`, write outputs, `core.setFailed` on error.
4. Build script: `esbuild src/main.ts --bundle --platform=node --format=cjs --outfile=dist/index.js` (CJS output — actions runner executes plain node; keep source ESM).
5. Layout:
   ```
   src/
     main.ts          # orchestrator
     scan/            # Phase 2
     analyze/         # Phase 3
     narrate/         # Phase 4 (LLM)
     site/            # Phase 5
     types.ts         # shared model: RepoModel, Module, TodoItem, Diagram
   templates/         # HTML/CSS/JS for the site
   test/
   ```

**Verify:** `npm run build` produces `dist/index.js`; `node dist/index.js` with `INPUT_PATH=.` env vars runs no-op cleanly; `npx vitest run` green.

**Anti-pattern guards:** no `runs.using: node20`; no unbundled `node_modules` shipped.

---

## Phase 2 — Scanner (facts, no interpretation)

**Goal:** deterministic `RepoModel` from any repo.

1. **File walk** (`src/scan/walk.ts`): `@actions/glob` with defaults excluding `node_modules`, `.git`, `dist`, `build`, `vendor`, lockfiles, binaries (extension + size heuristic, e.g. >1 MB skip content read). Merge user `include`/`exclude`.
2. **Language detection** (`src/scan/lang.ts`): extension map (ts/js/py/go/rs/java/rb/php/cs/etc.) + special files (Dockerfile, Makefile). Emit per-language LOC counts.
3. **TODO/FIXME extraction** (`src/scan/todos.ts`): regex over comment lines for `TODO|FIXME|HACK|XXX|BUG|NOTE` (word-boundary, case-insensitive), capture file, line, tag, text, and git blame-free author hint if present in the comment. Emit `TodoItem[]`.
4. **Manifest parsing** (`src/scan/manifests.ts`): read `package.json` (deps, scripts, workspaces), `pyproject.toml`/`requirements.txt`, `go.mod`, `Cargo.toml`, `pom.xml`/`build.gradle` — names + declared deps only; tolerate absence.
5. **Import graph** (`src/scan/imports.ts`):
   - TS/JS: `ts-morph` Project with `skipFileDependencyResolution`, collect import/export specifiers, resolve relative paths to files.
   - Python: line regex `^\s*(from|import)\s+([\w.]+)`, map dotted module → file path when it exists in repo.
   - Go: `import (...)` block regex, match module path prefix from `go.mod`.
   - Everything else: directory-level co-location only (no fake edges).
6. **Module grouping** (`src/scan/modules.ts`): fold files into modules by top-level directory (configurable depth 1–2); compute intra-repo edges from import graph; rank modules by fan-in/fan-out.
7. **README/doc harvest**: capture existing `README.md`, `docs/**/*.md` titles + first paragraph for the LLM fact pack.

**Verify:** unit tests with fixture mini-repos (one TS, one Python, one polyglot) asserting file counts, TODO rows, edges. Run scanner against AutoWiki's own repo — non-empty model, no throw.

**Anti-pattern guards:** no execution of repo code; no native parsers; unknown languages degrade to file-tree facts, never crash.

---

## Phase 3 — Static Analyzers → Diagrams & Tables

**Goal:** Mermaid + tables from `RepoModel`, zero LLM.

1. **Module dependency diagram** (`src/analyze/depgraph.ts`): emit Mermaid `flowchart LR` from module edges. Cap nodes (~30) by fan-in rank; collapse the rest into `others`. Escape node labels (Mermaid breaks on `(){}[]` — quote labels).
2. **Directory structure diagram**: Mermaid `flowchart TD` or simple nested list for deep trees (diagram only when ≤ ~40 dirs; else HTML tree).
3. **Language/stats panel**: LOC by language, file counts, top-level dep list from manifests.
4. **TODO/FIXME table**: sortable columns tag/file/line/text; link each row to blob URL `https://github.com/{owner}/{repo}/blob/{sha}/{path}#L{line}` (owner/repo/sha from `GITHUB_REPOSITORY`/`GITHUB_SHA` env, fallback to plain text outside Actions).
5. **Templated architecture skeleton** (static fallback prose): per-module page with facts — files, LOC, imports in/out, manifest role. This is what ships when no API key.

**Verify:** snapshot tests of Mermaid output for fixtures; paste generated Mermaid into `mermaid.live` syntax check (or unit test via `mermaid.parse` in jsdom); labels with special chars don't break parse.

**Anti-pattern guards:** never emit a Mermaid edge not backed by a scanned import; no unescaped labels.

---

## Phase 4 — LLM Narration (Claude API)

**Goal:** prose architecture notes per module + repo overview. Optional, key-gated.

**Doc references:** `claude-api` skill `typescript/claude-api/README.md` (client, streaming, caching), `shared/prompt-caching.md` (breakpoint placement), Phase 0 Allowed APIs above.

1. `src/narrate/client.ts`: construct `new Anthropic({ apiKey })` only when key input present. Export `narrationEnabled` flag; orchestrator skips cleanly otherwise and logs a one-line notice.
2. **Fact packs** (`src/narrate/facts.ts`): per module, serialize deterministic facts (sorted keys — cache hygiene): file list, imports in/out, manifest deps, harvested README snippets, sampled key-file excerpts (public signatures/headers, capped ~6 KB/module).
3. **Calls** (`src/narrate/generate.ts`):
   - Stable system prompt (frozen string, no timestamps) with `cache_control: {type: "ephemeral"}` on the last system block; per-module fact pack in the user turn — prefix cache hits across the module loop.
   - `client.messages.stream({ model, max_tokens: 4000, thinking: {type:"adaptive"}, system, messages })` → `await stream.finalMessage()`; extract text via `content.filter(b => b.type === "text")`.
   - Repo-level overview call last, fed module summaries.
   - Concurrency 2–3; respect `max-llm-files` cap ranked by module fan-in.
4. **Resilience:** catch `Anthropic.RateLimitError` (respect retry, SDK retries 429/5xx twice already), then `Anthropic.APIError` → log warning, fall back to Phase 3 templated prose for that module. A narration failure never fails the action.
5. **Output contract:** markdown prose only; render through the site's markdown pipeline; never `eval` or inject raw model output as HTML without escaping/sanitizing.

**Verify:** unit tests with mocked SDK client (inject fake transport); one live smoke test script (`scripts/smoke-llm.ts`, run manually with real key) asserting non-empty note + `usage.cache_read_input_tokens > 0` on the second module call.

**Anti-pattern guards:** no `budget_tokens`/`temperature` (400 on Opus 4.8); no assistant prefill; no `output_format` top-level param; no custom message interfaces — SDK types only; no key logged (mask via `core.setSecret`).

---

## Phase 5 — Site Generator (self-contained HTML)

**Goal:** static site in `output-dir`, zero external requests.

1. **Templates** (`templates/`): base layout with sidebar nav (Overview / Architecture / Modules / Diagrams / TODOs / Stats), light+dark via `prefers-color-scheme`. Inline CSS.
2. **Renderer** (`src/site/render.ts`): tiny string-template or tagged-template rendering (no heavy template engine); markdown → HTML via a small bundled renderer (`marked` acceptable — add to allowed deps) with HTML escaping of code/prose from the LLM.
3. **Mermaid:** bundle `mermaid` ESM into a single `assets/mermaid.min.js` at action build time (esbuild sub-bundle), emit alongside pages; init on `DOMContentLoaded`, render `<pre class="mermaid">` blocks. Theme follows color scheme.
4. **Search:** build `minisearch` index at generate time, serialize to `search-index.json`, inline a small search UI script. Inline minisearch runtime.
5. **Pages plumbing:** emit `.nojekyll` in output dir (underscore-safe); relative links only (site must work under `/{repo}/` subpath — no leading-`/` URLs).
6. Per-module pages: facts panel (Phase 3) + narration (Phase 4) + module-local Mermaid subgraph.

**Verify:** `npx http-server autowiki-site` locally — nav, search, Mermaid render, dark mode; grep output for `https://` asset refs (must be none except source links to github.com anchors); open from a subpath to confirm relative links.

**Anti-pattern guards:** no CDN `<script src>`; no absolute-root URLs; no unsanitized LLM HTML.

---

## Phase 6 — Workflow Integration & Packaging

**Goal:** consumers add one workflow file and get a live site.

1. README with the canonical consumer workflow (versions verified in Phase 0):
   ```yaml
   name: AutoWiki
   on:
     push: { branches: [main] }
     workflow_dispatch:
   permissions:
     contents: read
     pages: write
     id-token: write
   concurrency: { group: pages, cancel-in-progress: true }
   jobs:
     build:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v5
         - uses: <owner>/autowiki-pages@v1
           with:
             anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
         - uses: actions/configure-pages@v5
         - uses: actions/upload-pages-artifact@v3
           with: { path: autowiki-site }
     deploy:
       needs: build
       runs-on: ubuntu-latest
       environment:
         name: github-pages
         url: ${{ steps.deployment.outputs.page_url }}
       steps:
         - id: deployment
           uses: actions/deploy-pages@v4
   ```
2. Job summary: write stats + site preview info to `GITHUB_STEP_SUMMARY` via `core.summary`.
3. `dist/` committed (JS-action convention); CI check that `dist` is in sync: rebuild + `git diff --exit-code dist`.
4. Release flow: tag `v1.0.0`, maintain floating `v1` tag.

**Verify:** `act` local run or a scratch repo run; Pages site live at `https://<owner>.github.io/<repo>/`; action works with and without the API key secret.

---

## Phase 7 — Dogfood CI & Final Verification

1. `.github/workflows/autowiki.yml` in this repo using `uses: ./` — the project documents itself. This is the end-to-end test on every push.
2. `.github/workflows/ci.yml`: lint (eslint), typecheck (`tsc --noEmit`), `vitest run`, dist-sync check.
3. **Final verification checklist:**
   - [ ] `grep -rn "budget_tokens\|temperature" src/` → no API-call hits
   - [ ] `grep -rn "node20" action.yml` → none; `using: node24` present
   - [ ] `grep -rn "cdn\.\|unpkg\|jsdelivr" templates/ src/site/` → none
   - [ ] Fixture-repo e2e: scan → site → open in browser, all sections populated
   - [ ] Static-only run (no key): action succeeds, templated prose present
   - [ ] LLM run: notes present, second-module call shows `cache_read_input_tokens > 0`
   - [ ] Pages deploy green on dogfood repo; site loads under repo subpath
   - [ ] All vitest suites green

---

## Risks / open items

- **deploy-pages v5:** v5.0.0 released 2026-03; README examples still pin v4. Ship examples on v4, revisit at release.
- **Mermaid bundle size** (~2–3 MB): acceptable for a docs site; if it matters later, pre-render SVG at build time with `@mermaid-js/mermaid-cli` in a follow-up (adds puppeteer — deliberately out of v1 scope).
- **Monorepos:** module grouping depth may need a `module-depth` input; deferred until a real monorepo fixture demands it.
- **LLM cost control:** `max-llm-files` cap + fact-pack size cap are the levers; documented in README.
