/** TODO/FIXME/HACK/XXX/BUG comment-marker extraction. */
import type { TodoItem } from "../types.js";

/** Lines that look like comments in most common languages/markup. */
const COMMENT_HINT_RE = /(\/\/|#|\/\*|\*|<!--|--)/;

/** Tag + optional author + trailing text, e.g. `TODO(alice): fix this`. */
const TAG_RE = /\b(TODO|FIXME|HACK|XXX|BUG)\b(?:\(([^)]*)\))?\s*:?\s*(.*)$/i;

/**
 * Extracts TODO/FIXME/HACK/XXX/BUG markers from comment-looking lines of a
 * single file's content. Line numbers are 1-based.
 */
export function extractTodos(relPath: string, content: string): TodoItem[] {
  const items: TodoItem[] = [];
  const lines = content.split(/\r\n|\r|\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!COMMENT_HINT_RE.test(line)) continue;

    const match = TAG_RE.exec(line);
    if (!match) continue;

    const tag = match[1].toUpperCase();
    const author = match[2]?.trim() || undefined;
    const text = match[3]?.trim() ?? "";

    const item: TodoItem = {
      file: relPath,
      line: i + 1,
      tag,
      text,
    };
    if (author) item.author = author;
    items.push(item);
  }

  return items;
}
