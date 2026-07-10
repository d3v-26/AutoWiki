---
name: verify
description: Build, run, and browser-verify the AutoWiki Pages action end-to-end — generates the site for this repo and drives it in headless Chrome.
---

# Verify AutoWiki Pages

## Build + run the action locally

```bash
npm run build          # dist/index.js + dist/assets/{mermaid.min.js,search.js}
SITE=$(mktemp -d)/site
env GITHUB_OUTPUT=/dev/null INPUT_PATH=. "INPUT_OUTPUT-DIR=$SITE" node dist/index.js
```

Hyphenated action inputs need `env` (zsh can't prefix-assign `INPUT_OUTPUT-DIR`).
Add `INPUT_ANTHROPIC-API-KEY=...` to exercise the LLM narration path.
Expected log lines: "Scan complete", "Analyze complete", "Site rendered: N pages".

## Serve under a Pages-like subpath (required — relative links are the risk)

```bash
mkdir -p /tmp/webroot && ln -sfn "$SITE" /tmp/webroot/autowiki
(cd /tmp/webroot && python3 -m http.server 8477 &)
# site at http://127.0.0.1:8477/autowiki/
```

## Drive in a real browser

System Chrome + playwright-core works without downloading browsers:

```bash
npm i playwright-core   # in a scratch dir, not the repo
# chromium.launch({ channel: "chrome", headless: true })
```

Flows worth driving: sidebar nav from root and from `modules/*.html`
(the `../` prefix), Mermaid SVG presence (`pre.mermaid svg`), search
(focus → type → results dropdown → click a hit), dark mode via
`colorScheme: "dark"`, deep-link a nested module page directly.

Invariants to assert: zero requests off 127.0.0.1 (self-contained site),
no `href/src="/..."` (subpath-safe), no page errors, hostile search
input injects no nodes into `#search-results`.

## Gotchas

- Module pages for isolated modules (no import edges) have no
  Neighborhood diagram — pick `src` (has fan-in) when asserting SVGs.
- Fuzzy search matches broadly ("script" hits "typescript") — test the
  empty state with true nonsense like "zzqxvw".
- `dist/assets` missing → render warns and site loses diagrams/search;
  always `npm run build` before an e2e run.
