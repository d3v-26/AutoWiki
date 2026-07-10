/**
 * MiniSearch options shared by the index builder (node, generate time) and
 * the browser search bundle. MiniSearch.loadJSON requires the exact options
 * the index was serialized with, so they live in this one module.
 *
 * NOTE: imported by the browser bundle — keep free of node-only imports.
 */
export const SEARCH_OPTIONS = {
  idField: "id",
  fields: ["title", "text"],
  storeFields: ["title", "href"],
};

export const SEARCH_QUERY_OPTIONS = {
  prefix: true,
  fuzzy: 0.2,
  boost: { title: 3 },
};
