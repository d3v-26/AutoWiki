import { add } from "./math";
// ESM/NodeNext style: specifier names the emitted .js, source is util.ts.
import { slugify } from "./util.js";

export function summarize(a: number, b: number, title: string): string {
  return `${slugify(title)}: ${add(a, b)}`;
}
