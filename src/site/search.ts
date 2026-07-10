/**
 * Generate-time search index: one document per page, serialized to
 * search-index.json for the browser bundle to load.
 */
import MiniSearch from "minisearch";
import { SEARCH_OPTIONS } from "./search-common.js";

export interface SearchDoc {
  /** Unique id (the page href works). */
  id: string;
  /** Page title shown in results. */
  title: string;
  /** Searchable body text (markdown/plain, not HTML). */
  text: string;
  /** Root-relative href the result links to, e.g. "modules/src-scan.html". */
  href: string;
}

/** Serializes a MiniSearch index over the given docs. */
export function buildSearchIndex(docs: SearchDoc[]): string {
  const index = new MiniSearch<SearchDoc>(SEARCH_OPTIONS);
  index.addAll(docs);
  return JSON.stringify(index);
}
