// Anthropic's limits in plain words (js/modellimit.js; robustness pass, 9 Dec 2026): the page, tobler-api and MCP say
// the same thing, and a rate limit never reads as the daily cap.
import assert from "node:assert/strict";
import { modelLimit } from "../js/modellimit.js";

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log("ok", name); };
const err = (type, message) => ({ type: "error", error: { type, message } });

t("the account's spending limit: Tobler's words, with the date it lifts", () => {
  const l = modelLimit(400, err("invalid_request_error", "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."));
  assert.equal(l.code, "spend_cap");
  assert.equal(l.retry, false);
  assert.equal(l.until, "2027-01-01 00:00");
  assert.equal(l.message, "Tobler's analyst has reached its spending limit until 2027-01-01 00:00 UTC, so it can't take more requests for now.");
  assert.doesNotMatch(l.message, /API|try again/);
});

t("no credit left; and on the visitor's own key, it's theirs to fix", () => {
  const body = err("invalid_request_error", "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.");
  assert.equal(modelLimit(400, body).code, "spend_cap");
  const own = modelLimit(400, body, { ownKey: true });
  assert.equal(own.code, "own_key_spend");
  assert.match(own.message, /^Your Anthropic key has reached its spending limit or has no credit left\. .*remove the key in Settings/);
  assert.equal(modelLimit(401, err("authentication_error", "invalid x-api-key"), { ownKey: true }).code, "own_key_bad");
  assert.equal(modelLimit(401, err("authentication_error", "invalid x-api-key")), null, "Tobler's own key refused is a fault, not a limit");
});

t("a rate limit or overload is 'busy', worth a retry; anything else isn't a limit", () => {
  const r = modelLimit(429, err("rate_limit_error", "Number of request tokens has exceeded your per-minute rate limit"));
  assert.equal(r.code, "busy");
  assert.equal(r.retry, true);
  assert.doesNotMatch(r.message, /daily/);
  assert.equal(modelLimit(529, err("overloaded_error", "Overloaded")).code, "busy");
  assert.equal(modelLimit(400, err("invalid_request_error", "messages: text content blocks must be non-empty")), null);
  assert.equal(modelLimit(500, null), null);
});

await (async (name, fn) => { await fn(); passed++; console.log("ok", name); })("a page call that never answers is stopped at the time limit, coded so a screen ends as checks only (10 Dec)", async () => {
  const { CONFIG } = await import("../js/config.js?v=m2b"); // the instance js/claude.js reads
  const { callClaude } = await import("../js/claude.js");
  const was = [CONFIG.modelTimeoutMs, globalThis.fetch];
  CONFIG.modelTimeoutMs = 50;
  globalThis.fetch = (url, opts) => new Promise((_, no) => opts.signal.addEventListener("abort", () => no(opts.signal.reason)));
  const hold = setTimeout(() => {}, 2000); // AbortSignal.timeout doesn't keep Node alive on its own
  try { await assert.rejects(callClaude({ prompt: "screen", messages: [] }), (e) => e.code === "analyst_timeout"); }
  finally { clearTimeout(hold); [CONFIG.modelTimeoutMs, globalThis.fetch] = was; }
});

console.log(`${passed} model-limit tests passed`);
