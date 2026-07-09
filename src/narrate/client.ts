/**
 * Anthropic client construction, gated on API key presence. The orchestrator
 * skips narration cleanly when no key input is provided — a missing key is a
 * supported configuration (static fallback prose ships instead), not an error.
 */
import Anthropic from "@anthropic-ai/sdk";

export function createClient(apiKey: string | undefined): Anthropic | undefined {
  if (!apiKey) return undefined;
  // SDK default max_retries=2 already covers 429/5xx with backoff.
  return new Anthropic({ apiKey });
}
