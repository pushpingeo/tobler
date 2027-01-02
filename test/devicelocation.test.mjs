// "Use my location" (Rob, 2 Jan 2027, U29): which of the phone's answers is kept, what the site records, and that no
// session log, the page's or MCP's, says where the person is.
import assert from "node:assert/strict";
import { bestFix, deviceOrigin, deviceOriginText, fromDevice } from "../js/devicelocation.js";
import { siteAccuracy } from "../js/relation.js";
import { rateConfidence } from "../js/confidence.js";
import { createLogSharer, placeEntry, privateTurn } from "../js/sharelog.js";
import { siteRow } from "../js/sitespack.js";
import { loggedDeskCall } from "../mcp/desk.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
// A phone that gives these answers, [ms after the ask, accuracy or an error code].
const phone = (answers) => { const g = { cleared: 0, options: null,
  watchPosition(ok, no, o) { g.options = o; for (const [ms, a] of answers) setTimeout(() => (a < 0 ? no({ code: -a }) : ok({ coords: { longitude: -3.6, latitude: 55.97, accuracy: a }, timestamp: 1.8e12 })), ms); return 7; },
  clearWatch(id) { assert.equal(id, 7); g.cleared++; } }; return g; };

await test("the best answer is kept, not the first, and the watch stops", async () => {
  const geo = phone([[1, 900], [5, 45], [10, 60]]);
  const f = await bestFix({ geo, settleMs: 40 });
  assert.equal(f.accuracy_m, 45);
  assert.equal(geo.cleared, 1);
  assert.deepEqual([geo.options.enableHighAccuracy, geo.options.maximumAge], [true, 0], "never an old position");
});
await test("a good one ends the wait", async () => {
  const t = Date.now(), f = await bestFix({ geo: phone([[1, 400], [5, 12.2]]), settleMs: 5000 });
  assert.equal(f.accuracy_m, 13, "rounded up, never down");
  assert.ok(Date.now() - t < 1000);
});
await test("a refusal, a failure and a time-out are told apart; a failure after an answer keeps the answer", async () => {
  for (const [code, why] of [[1, "denied"], [2, "unavailable"], [3, "timeout"]]) await assert.rejects(bestFix({ geo: phone([[1, -code]]) }), (e) => e.reason === why);
  assert.equal((await bestFix({ geo: phone([[1, 300], [5, -2]]), settleMs: 5000 })).accuracy_m, 300);
});

const FIX = { lon: -3.60123, lat: 55.97456, accuracy_m: 38, at: "2027-01-02T13:00:00.000Z" };
const mine = { id: "p1", name: "Point near Linlithgow", alias: "Point 1", status: "drawn", origin: deviceOrigin(FIX), feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [FIX.lon, FIX.lat] } } };

await test("the site is held to the phone's own accuracy, not the 2 m a drawn one gets", () => {
  assert.equal(siteAccuracy(mine.origin).m, 38);
  assert.equal(siteAccuracy({ method: "words", device: mine.origin.device }).m, 38, "so is a shape built on it");
  assert.equal(siteAccuracy({ method: "drawn" }).m, 2, "a drawn site is as it was");
  assert.match(deviceOriginText(mine.origin), /38 m/);
  const row = siteRow(mine).props;
  assert.deepEqual([row.how_made, row.accuracy_m], ["From a phone's location", 38]);
  assert.match(rateConfidence({ inherit: { name: "X", confidence: "high", drawn: true, how: deviceOriginText(mine.origin) } }).rules[0], /a phone's location/, "never called drawn");
});

const GIVES_AWAY = /55\.9|-3\.6|Linlithgow|Palace|M9/;
await test("the page's log: what ran, never where", async () => {
  const sent = [];
  let here = true;
  const s = createLogSharer({ url: "/x", enabled: () => true, personal: () => here, fetchFn: async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; } });
  const turn = { at: "t", ms: 5, user: "what's near Linlithgow?", usage: { input_tokens: 9 }, reply: "The Palace is 300 m away", error: "no M9",
    events: [{ tool: "find_features_near", input: { anchor: mine.name }, output: { at: [-3.6, 55.9] } }, { location: { outcome: "used", accuracy_m: 38 } }] };
  await s.share(turn);
  await s.share({ at: "t", feedback: { on: "reply", rating: "down", note: "the Palace is wrong", about: "The Palace" } });
  assert.equal(s.sharePlaces([placeEntry(mine), placeEntry({ ...mine, origin: { method: "drawn" } })]).length, 0, "nor a site drawn beside it");
  assert.equal(sent.length, 2);
  assert.doesNotMatch(JSON.stringify(sent), GIVES_AWAY);
  assert.deepEqual(sent[0].log.tools, ["find_features_near"]);
  assert.deepEqual(sent[0].log.location, { outcome: "used", accuracy_m: 38 });
  assert.equal(sent[1].log.feedback.rating, "down");
  assert.ok(privateTurn(turn).left_out);
  here = false;
  await s.share(turn);
  assert.match(JSON.stringify(sent[2]), /Linlithgow/, "any other session is logged as before");
});
await test("a place entry for one says only that it was", () => {
  for (const o of [mine.origin, { method: "words", device: mine.origin.device }]) {
    assert.ok(fromDevice(o));
    const e = placeEntry({ ...mine, origin: o });
    assert.equal(e.geometry, null);
    assert.doesNotMatch(JSON.stringify(e), GIVES_AWAY);
  }
});
await test("MCP's log of a call on one: the tool and whether it worked", async () => {
  const logs = [], deps = (places, name) => ({ log: async (e) => logs.push(e.body), count: async () => 1, loadDesk: async () => ({ places }), saveDesk: async () => {},
    engine: async (_, a) => { if (name === "boom") throw new Error(`no ${a.place}`); return { result: { place: a.place }, desk: { places: [...places, { ...mine, id: "p2" }] } }; } });
  const key = { id: "k", calls_per_day: 9 };
  await loggedDeskCall("measure", { from: "point near linlithgow" }, key, deps([mine])).catch(() => {});
  await loggedDeskCall("measure", { from: mine.name, place: mine.name }, key, deps([mine], "boom")).catch(() => {});
  assert.ok(logs.length >= 2);
  assert.doesNotMatch(logs.join(), GIVES_AWAY);
  await loggedDeskCall("measure", { from: "Kirkton" }, key, deps([mine])).catch(() => {});
  assert.match(logs.join(), /Kirkton/, "a call on another site is logged as before");
});
console.log(`${n} tests`);
