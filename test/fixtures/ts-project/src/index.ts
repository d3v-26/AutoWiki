import { add } from "./math";
import { slugify } from "./util";

export function summarize(a: number, b: number, title: string): string {
  return `${slugify(title)}: ${add(a, b)}`;
}
