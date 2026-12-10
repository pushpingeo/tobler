// Anthropic's answers that mean "no more calls for now", in words a person can act on (the robustness pass, 9 Dec
// 2026: plain messages at the daily and spend caps, on the page and through MCP). One owner for the page (js/claude.js),
// tobler-api (worker/worker.js) and the MCP engine (mcp/server.mjs), so the three say the same thing.
//
// Tobler's own caps (calls per visitor and per day in tobler-api, screens and spend per day in tobler-mcp) are counted
// by Tobler and say so where they're counted. This is for the caps Anthropic enforces: the account's spending limit
// (set in the Anthropic Console as a guardrail, 4 Dec) or no credit left, a rate limit, and overload. Anthropic says
// "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC." for the
// first; the date is kept when it's there.

// status: the HTTP status Anthropic answered; body: its JSON ({ type: "error", error: { type, message } }).
// ownKey: the call used the visitor's own key, so the limit is theirs, not Tobler's.
// Returns null when the answer isn't a limit, else { code, retry, message, until? }:
//   spend_cap      Tobler's key: spending limit reached or no credit (retry: false)
//   own_key_spend  the visitor's key: the same, theirs to fix
//   own_key_bad    the visitor's key wasn't accepted
//   busy           rate-limited or overloaded: worth trying again in a minute (retry: true)
export function modelLimit(status, body, { ownKey = false } = {}) {
  const type = String(body?.error?.type || "");
  const msg = String(body?.error?.message || body?.message || "");
  const spend = type === "billing_error" || /usage limits?|credit balance|spend(ing)? limit|billing|purchase credits/i.test(msg);
  if (spend) {
    const until = (msg.match(/regain access on (\d{4}-\d{2}-\d{2})(?: at (\d{2}:\d{2}) UTC)?/) || []).slice(1).filter(Boolean).join(" ");
    const when = until ? ` until ${until}${/:/.test(until) ? " UTC" : ""}` : "";
    return ownKey
      ? { code: "own_key_spend", retry: false, ...(until ? { until } : {}),
          message: `Your Anthropic key has reached its spending limit or has no credit left${when}. Check its billing in the Anthropic Console, or remove the key in Settings to use Tobler's own allowance.` }
      : { code: "spend_cap", retry: false, ...(until ? { until } : {}),
          message: `Tobler's analyst has reached its spending limit${when}, so it can't take more requests for now.` };
  }
  if (ownKey && (status === 401 || status === 403 || type === "authentication_error" || type === "permission_error")) {
    return { code: "own_key_bad", retry: false, message: "Anthropic didn't accept your key. Check it in Settings, or remove it to use Tobler's own allowance." };
  }
  if (status === 429 || type === "rate_limit_error") return { code: "busy", retry: true, message: "The analyst has too many requests at once just now. Wait a minute and try again." };
  if (status === 529 || type === "overloaded_error") return { code: "busy", retry: true, message: "Anthropic's service is overloaded just now. Wait a minute and try again." };
  return null;
}

// What still works when the analyst can't be reached, for the reader in front of it.
export const STILL_WORKS = {
  page: "You can still draw and edit places and open earlier runs and their reports.",
  mcp: "plan_screen, find_place, the map and earlier runs still work.",
};

// A model call that ran past CONFIG.modelTimeoutMs (cold-eyes review, 10 Dec). Coded so a screen ends as the checks
// alone (js/ntrrun.js CAP_CODES) instead of hanging or losing them; elsewhere it's an ordinary error.
export function modelTimeout(ms) {
  const e = new Error(`The analyst didn't answer within ${Math.round(ms / 60000)} minutes, so it was stopped.`);
  e.code = "analyst_timeout";
  return e;
}
