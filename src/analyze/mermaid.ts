/**
 * Shared Mermaid helpers: label escaping and node id sanitization.
 *
 * Mermaid breaks on unquoted `(){}[]` in labels, so every label is emitted
 * inside double quotes with embedded quotes escaped via the `#quot;` entity.
 */

/** Escapes a label for use inside a Mermaid quoted string. */
export function escapeLabel(label: string): string {
  return label.replace(/"/g, "#quot;");
}

/** Emits a Mermaid node declaration with a safely quoted label. */
export function nodeDecl(id: string, label: string): string {
  return `${id}["${escapeLabel(label)}"]`;
}
