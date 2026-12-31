// Calls Claude through the Worker. The page names a prompt and its skills; tobler-api adds the text (B3, 5 Dec 2026).
// A visitor's own key (kept for this tab only) goes to the Worker in the body, used for that call alone and never
// stored there; it can't go straight to Anthropic any more, since only the Worker has the prompts.
import { CONFIG } from "./config.js?v=m2b";
import { askClaude, LimitReached } from "./askclaude.js";
import { STILL_WORKS } from "./modellimit.js";

const KEY_STORE = "gisanalyst.anthropicKey";
let memKey = "";

export function getUserKey() {
  try { return sessionStorage.getItem(KEY_STORE) || memKey; } catch { return memKey; }
}
export function setUserKey(k) {
  memKey = k;
  try { k ? sessionStorage.setItem(KEY_STORE, k) : sessionStorage.removeItem(KEY_STORE); } catch { /* storage blocked */ }
}

export { STILL_WORKS, LimitReached };

export async function callClaude({ prompt, messages, tools, maxTokens }) {
  // Cache the tool definitions: every round of a turn sends them unchanged. The Worker caches the system prompt.
  const cachedTools = tools?.length ? tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: "ephemeral" } } : t)) : tools;
  const body = { model: CONFIG.model, max_tokens: maxTokens || CONFIG.maxTokens, prompt, messages, tools: cachedTools };
  const size = JSON.stringify(body).length;
  if (size > 100000) console.warn(`Claude request is ${Math.round(size / 1000)} kB; the Worker refuses over 120 kB.`);
  return askClaude({
    proxyUrl: CONFIG.proxyUrl, path: "/v1/messages", body, ownKey: getUserKey(), timeoutMs: CONFIG.modelTimeoutMs || 180000,
    words: { dropped: () => new Error("the connection to the analyst dropped (twice). Check your connection, keep this tab in front, and try again"),
      failed: (status) => `Claude request failed (${status})` },
  });
}
