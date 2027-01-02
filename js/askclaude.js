// The one sender for every call that reaches the model (V1 and H17, 31 Dec 2026): the analyst's (js/claude.js), a document's reading
// (js/docread.js) and a figure's copy (js/figurecopy.js). It owns the address, the visitor's own key, the time limit, one quiet retry
// of a dropped connection, and turning a refusal into words. What's asked and what the answer means are the caller's.
// The key goes in the body, never a header, so Workers Logs can't record it (worker/worker.js).
import { modelLimit, modelTimeout } from "./modellimit.js";

// A cap the person can't retry past today: Tobler's own (code visitor_daily, total_daily) or Anthropic's spending limit
// (spend_cap, own_key_spend, own_key_bad; js/modellimit.js, worded by tobler-api). code says which.
export class LimitReached extends Error {
  constructor(message, code = null) { super(message); this.code = code; }
}
const RETRY_AFTER_MS = 1500;

// words: the caller's own, where they differ. dropped(e) and timedOut(e, ms) return the error to throw; failed(status) returns a sentence
// for an answer that says nothing itself.
const WORDS = { dropped: (e) => e, timedOut: (_, ms) => modelTimeout(ms), failed: (status) => `The AI's answer didn't come (${status}).` };

// retry: false where what's sent may go only once for each yes (a figure's picture): a drop can come after it arrived.
// askClaude({ proxyUrl, path, body, … }) → the reply's JSON, or throws. Only a dropped connection is tried again: a timeout or a refusal isn't.
export async function askClaude({ proxyUrl, path, body, ownKey = null, timeoutMs, fetchFn = globalThis.fetch, words = {}, retry = true, retryAfterMs = RETRY_AFTER_MS }) {
  const say = { ...WORDS, ...words };
  const once = async () => {
    try {
      const res = await fetchFn(proxyUrl.replace(/\/$/, "") + path, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ownKey ? { ...body, own_key: ownKey } : body), signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return await res.json();
      throw refused(res.status, await res.json().catch(() => ({})), ownKey, say);
    } catch (e) {
      if (e?.name === "TimeoutError" || e?.name === "AbortError") throw say.timedOut(e, timeoutMs);
      throw e;
    }
  };
  // The browser says a dropped connection as a TypeError (Safari: "Load failed"). One quiet retry before it's reported.
  try { return await once(); }
  catch (e) {
    if (!(e instanceof TypeError)) throw e;
    if (!retry) throw say.dropped(e);
    await new Promise((ok) => setTimeout(ok, retryAfterMs));
    try { return await once(); }
    catch (e2) { throw e2 instanceof TypeError ? say.dropped(e2) : e2; }
  }
}

// tobler-api words its own refusals ({ message }) and its caps ({ code, message }), and those words are used as they are. Anthropic's own
// answer passed on ({ error }), or one that says nothing, is worded here from what came back, so a rate limit never reads as the daily cap.
function refused(status, j, ownKey, say) {
  const own = j.message && !j.error, limit = j.code ? { code: j.code, message: j.message, retry: j.code === "busy" } : own ? null : modelLimit(status, j, { ownKey: !!ownKey });
  const e = limit && !limit.retry ? new LimitReached(limit.message || say.failed(status), limit.code) : new Error(limit?.message || j.error?.message || j.message || say.failed(status));
  e.status = status;
  return e;
}
