// Calls Claude through the Worker. The page names a prompt and its skills; tobler-api adds the text (B3, 5 Dec 2026).
// A visitor's own key (kept for this tab only) goes to the Worker in the body, used for that call alone and never
// stored there; it can't go straight to Anthropic any more, since only the Worker has the prompts.
import { CONFIG } from "./config.js?v=m2b";
import { modelLimit, modelTimeout, STILL_WORKS } from "./modellimit.js";

const KEY_STORE = "gisanalyst.anthropicKey";
let memKey = "";

export function getUserKey() {
  try { return sessionStorage.getItem(KEY_STORE) || memKey; } catch { return memKey; }
}
export function setUserKey(k) {
  memKey = k;
  try { k ? sessionStorage.setItem(KEY_STORE, k) : sessionStorage.removeItem(KEY_STORE); } catch { /* storage blocked */ }
}

// A cap the person can't retry past today: Tobler's own (code visitor_daily, total_daily) or Anthropic's spending limit
// (spend_cap, own_key_spend, own_key_bad; js/modellimit.js, worded by tobler-api). code says which.
export { STILL_WORKS };
export class LimitReached extends Error {
  constructor(message, code = null) { super(message); this.code = code; }
}

export async function callClaude(args) {
  // A dropped connection (Safari says "Load failed") gets one quiet retry before it's reported.
  try { return await callOnce(args); }
  catch (e) {
    if (!(e instanceof TypeError)) throw e;
    await new Promise((ok) => setTimeout(ok, 1500));
    try { return await callOnce(args); }
    catch (e2) {
      if (e2 instanceof TypeError) throw new Error("the connection to the analyst dropped (twice). Check your connection, keep this tab in front, and try again");
      throw e2;
    }
  }
}

async function callOnce({ prompt, messages, tools, maxTokens }) {
  // Cache the tool definitions: every round of a turn sends them unchanged. The Worker caches the system prompt.
  const cachedTools = tools?.length ? tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: "ephemeral" } } : t)) : tools;
  const key = getUserKey();
  const body = { model: CONFIG.model, max_tokens: maxTokens || CONFIG.maxTokens, prompt, messages, tools: cachedTools, ...(key ? { own_key: key } : {}) };
  const size = JSON.stringify(body).length;
  if (size > 100000) console.warn(`Claude request is ${Math.round(size / 1000)} kB; the Worker refuses over 120 kB.`);
  const ms = CONFIG.modelTimeoutMs || 180000;
  let res;
  try {
    res = await fetch(CONFIG.proxyUrl.replace(/\/$/, "") + "/v1/messages", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms),
    });
    if (res.ok) return await res.json();
  } catch (e) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") throw modelTimeout(ms);
    throw e;
  }
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    // tobler-api words its caps and Anthropic's limits (js/modellimit.js); an older Worker or an odd answer is worded
    // here from what came back, so a rate limit never reads as the daily cap.
    const limit = j.code ? { code: j.code, message: j.message, retry: j.code === "busy" } : modelLimit(res.status, j, { ownKey: !!key });
    if (limit && !limit.retry) throw new LimitReached(limit.message, limit.code);
    if (limit) throw new Error(limit.message);
    if (res.status === 429) throw new LimitReached(j.message || "The analyst's daily limit has been reached.", "daily");
    throw new Error((j.error && j.error.message) || j.message || `Claude request failed (${res.status})`);
  }
}
