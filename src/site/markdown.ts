/**
 * Markdown → HTML for skeleton facts and LLM narration. Raw HTML embedded in
 * the markdown is escaped (never passed through), and link hrefs are limited
 * to http(s)/relative/anchor targets — LLM prose is untrusted input.
 */
import { Marked, type Tokens } from "marked";
import { escapeHtml } from "./html.js";

const SAFE_HREF = /^(https?:\/\/|#|\.{0,2}\/|[a-z0-9_-])/i;
const UNSAFE_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function safeHref(href: string): string | undefined {
  if (!SAFE_HREF.test(href)) return undefined;
  // Relative-looking hrefs with an explicit non-http scheme (javascript:,
  // data:, vbscript:) are the XSS vector — reject them.
  if (UNSAFE_SCHEME.test(href) && !/^https?:/i.test(href)) return undefined;
  return href;
}

const marked = new Marked({
  gfm: true,
  renderer: {
    html(token: Tokens.HTML | Tokens.Tag): string {
      return escapeHtml(token.text);
    },
    link(token: Tokens.Link): string {
      const href = safeHref(token.href);
      const text = this.parser.parseInline(token.tokens);
      if (!href) return text;
      const title = token.title ? ` title="${escapeHtml(token.title)}"` : "";
      return `<a href="${escapeHtml(href)}"${title}>${text}</a>`;
    },
  },
});

/** Renders untrusted markdown to HTML with raw HTML escaped. */
export function mdToHtml(markdown: string): string {
  return marked.parse(markdown, { async: false });
}
