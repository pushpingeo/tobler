// The one sender for calls that reach the model (js/askclaude.js; V1 and H17, 31 Dec 2026): what's retried, what isn't, and whose words
// the person reads. The analyst's and the reader's own words are held here, as they were before the two were joined.
import assert from "node:assert/strict";
import { askClaude, LimitReached } from "../js/askclaude.js";
import { readDocument } from "../js/docread.js";

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const J = (status, body) => () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const drop = () => { throw new TypeError("Failed to fetch"); };
const server = (...script) => { const sent = []; const fetchFn = async (url, o) => { if (url.endsWith("/skills")) return J(200, { skills: [{ name: "document-reading", version: "1" }] })(); sent.push({ url, body: JSON.parse(o.body), headers: o.headers }); return script[Math.min(sent.length, script.length) - 1](url, o); }; return { sent, fetchFn }; };
const ask = (s, more = {}) => askClaude({ proxyUrl: "https://api.test/", path: "/v1/x", body: { a: 1 }, timeoutMs: 1000, retryAfterMs: 1, fetchFn: s.fetchFn, ...more });

await t("a dropped connection is tried once more, quietly; twice is reported in the caller's words", async () => {
  const s = server(drop, J(200, { ok: 1 }));
  assert.deepEqual(await ask(s), { ok: 1 });
  assert.equal(s.sent.length, 2);
  const two = server(drop, drop, J(200, {}));
  await assert.rejects(ask(two, { words: { dropped: () => new Error("dropped twice") } }), /dropped twice/);
  assert.equal(two.sent.length, 2);
});
await t("a refusal or a timeout isn't tried again", async () => {
  for (const status of [400, 409, 413, 429, 500, 503]) { const s = server(J(status, { message: "No." })); await assert.rejects(ask(s), (e) => e.message === "No." && e.status === status); assert.equal(s.sent.length, 1); }
  const hold = setTimeout(() => {}, 2000), s = server((_, o) => new Promise((_ok, no) => o.signal.addEventListener("abort", () => no(o.signal.reason))));
  await assert.rejects(ask(s, { timeoutMs: 30 }), (e) => e.code === "analyst_timeout");
  assert.equal(s.sent.length, 1); clearTimeout(hold);
});
await t("a cap is LimitReached with its code; busy isn't; Tobler's own words are never swapped for a guess", async () => {
  await assert.rejects(ask(server(J(429, { code: "visitor_daily", message: "Used up." }))), (e) => e instanceof LimitReached && e.code === "visitor_daily" && e.message === "Used up.");
  await assert.rejects(ask(server(J(503, { code: "busy", message: "Wait." }))), (e) => !(e instanceof LimitReached) && e.message === "Wait.");
  await assert.rejects(ask(server(J(403, { message: "Only serves Tobler." })), { ownKey: "sk-ant-x" }), (e) => e.message === "Only serves Tobler." && !(e instanceof LimitReached));
  await assert.rejects(ask(server(J(401, { error: { type: "authentication_error", message: "bad" } })), { ownKey: "sk-ant-x" }), (e) => e.code === "own_key_bad");
  await assert.rejects(ask(server(J(429, "<html>"))), /too many requests/);
});
await t("the person's key goes in the body, only when there is one, and never in a header", async () => {
  const s = server(J(200, {})), k = server(J(200, {}));
  await ask(s); await ask(k, { ownKey: "sk-ant-mine" });
  assert.deepEqual(s.sent[0].body, { a: 1 }); assert.deepEqual(k.sent[0].body, { a: 1, own_key: "sk-ant-mine" });
  assert.equal(k.sent[0].url, "https://api.test/v1/x"); assert.ok(!JSON.stringify(k.sent[0].headers).includes("sk-ant"));
});
await t("the document reader: retries a drop, and words everything else as it did", async () => {
  const read = (...script) => { const s = server(...script); return { s, r: readDocument({ name: "n.pdf", pages: [{ page: 1, text: "t" }] }, { proxyUrl: "https://api.test", fetchFn: s.fetchFn }) }; };
  const good = J(200, { content: [{ type: "text", text: 'Fine.\n```json\n{"a":1}\n```' }] }), a = read(drop, good);
  assert.deepEqual((await a.r).data, { a: 1 }); assert.equal(a.s.sent.length, 2);
  await assert.rejects(read(drop, drop).r, /^TypeError: Failed to fetch$/);
  await assert.rejects(read(J(500, "<html>")).r, /^Error: The reading failed \(500\)\.$/);
  await assert.rejects(read(J(200, "<html>")).r, /came back without its list/);
});
console.log(`${passed} askclaude tests passed`);
