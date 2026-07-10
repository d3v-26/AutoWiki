# AutoWiki Pages

Turn any repository into a hosted architecture wiki on GitHub Pages.

One workflow file gets you a self-contained static site with module
dependency diagrams, per-module fact sheets, TODO tracking with source
links, repo statistics, and full-text search. Add an Anthropic API key
and Claude writes the architecture prose; without one, the wiki ships
with templated fact-based prose instead — the action never fails for
lack of a key.

## Quickstart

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

Enable GitHub Pages for the repository (Settings → Pages → Source:
GitHub Actions) and push. The wiki appears at
`https://<owner>.github.io/<repo>/`.

`anthropic-api-key` is optional — omit the line entirely for a
static-analysis-only wiki.

## Inputs

| Input | Default | Description |
|---|---|---|
| `path` | `.` | Root directory to scan |
| `output-dir` | `autowiki-site` | Where the site is written |
| `anthropic-api-key` | — | Enables AI architecture notes (optional) |
| `model` | `claude-opus-4-8` | Claude model for narration |
| `include` | — | Extra glob patterns to include |
| `exclude` | — | Extra glob patterns to exclude |
| `max-llm-files` | `40` | Cap on source files sampled for Claude context |

## Outputs

| Output | Description |
|---|---|
| `site-dir` | Absolute path to the generated site |
| `pages-artifact-ready` | `"true"` when the site dir is ready for `upload-pages-artifact` |

## What you get

- **Overview** — repo stats at a glance plus an architecture overview
  (Claude-written when a key is provided, doc excerpts otherwise).
- **Architecture** — module dependency diagram (Mermaid) where every
  edge is backed by a scanned import; never invented.
- **Modules** — one page per top-level module: fact sheet (files, LOC,
  languages, fan-in/out, manifests), AI notes when enabled, and a
  module-local neighborhood diagram.
- **Diagrams** — dependency graph and directory structure.
- **TODOs** — every `TODO`/`FIXME`/`HACK`/`XXX`/`BUG` comment, linked to
  the exact source line at the scanned commit.
- **Stats** — LOC by language, file counts, declared dependencies.
- **Search** — client-side full-text search across all pages.

Languages scanned for imports: TypeScript/JavaScript (via ts-morph),
Python, and Go. Other languages still contribute files, LOC, TODOs, and
stats.

The site is fully self-contained: inline CSS, bundled Mermaid and
search runtimes, relative links only (works under the `/{repo}/` Pages
subpath), no CDN or external requests. LLM prose is rendered with raw
HTML escaped.

## AI narration

With `anthropic-api-key` set, the action sends each top-ranked module a
deterministic fact pack (manifest facts, import graph, sampled key
files) and asks Claude for short architecture notes plus a repo
overview. Prompt caching keeps token costs low across modules. Any API
failure falls back to the templated prose for that module — narration
can never fail the build.

## Development

```bash
npm install
npm run build       # dist/index.js + dist/assets/ (Mermaid + search bundles)
npm test            # vitest
npm run typecheck   # tsc (node + browser bundles)
```

`dist/` is committed (JS-action convention). CI verifies it is in sync
with `src/` by rebuilding and diffing.
