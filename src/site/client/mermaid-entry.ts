/**
 * Browser entry for the Mermaid runtime bundle (dist/assets/mermaid.min.js).
 * Renders every <pre class="mermaid"> block; theme follows the color scheme.
 */
import mermaid from "mermaid";

function init(): void {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  mermaid.initialize({
    startOnLoad: false,
    theme: dark ? "dark" : "neutral",
    securityLevel: "strict",
  });
  void mermaid.run({ querySelector: "pre.mermaid" });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
