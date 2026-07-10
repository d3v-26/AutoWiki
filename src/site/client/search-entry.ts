/**
 * Browser entry for the search bundle (dist/assets/search.js). Loads the
 * serialized MiniSearch index (lazily, on first focus) and renders results
 * under the sidebar search box. The MiniSearch runtime is bundled inline.
 */
import MiniSearch from "minisearch";
import { SEARCH_OPTIONS, SEARCH_QUERY_OPTIONS } from "../search-common.js";

const MAX_RESULTS = 8;

const root =
  document.querySelector('meta[name="autowiki-root"]')?.getAttribute("content") ?? "";
const input = document.getElementById("search-input") as HTMLInputElement | null;
const results = document.getElementById("search-results") as HTMLUListElement | null;

let index: MiniSearch | undefined;
let loading: Promise<void> | undefined;

function loadIndex(): Promise<void> {
  loading ??= fetch(`${root}search-index.json`)
    .then((response) => response.text())
    .then((text) => {
      index = MiniSearch.loadJSON(text, SEARCH_OPTIONS);
    })
    .catch(() => {
      // file:// or missing index: search quietly disabled.
    });
  return loading;
}

function renderResults(query: string): void {
  if (!results) return;
  if (!query.trim() || !index) {
    results.hidden = true;
    results.replaceChildren();
    return;
  }

  const hits = index.search(query, SEARCH_QUERY_OPTIONS).slice(0, MAX_RESULTS);
  results.replaceChildren();
  if (hits.length === 0) {
    const li = document.createElement("li");
    li.className = "no-results";
    li.textContent = "No results";
    results.append(li);
  }
  for (const hit of hits) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = `${root}${String(hit.href)}`;
    a.textContent = String(hit.title);
    li.append(a);
    results.append(li);
  }
  results.hidden = false;
}

if (input) {
  input.addEventListener("focus", () => void loadIndex());
  input.addEventListener("input", () => {
    void loadIndex().then(() => renderResults(input.value));
  });
  document.addEventListener("click", (event) => {
    if (results && event.target instanceof Node && !results.contains(event.target) && event.target !== input) {
      results.hidden = true;
    }
  });
}
