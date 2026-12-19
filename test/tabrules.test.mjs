// Which screen the tabs beside the map show (js/tabrules.js runForTabs; Rob, 18 Dec ~16:13): only a screen of the site
// being worked on. A new site, or another site's card chosen, leaves only Map; there's no "newest screen of any site".
import assert from "node:assert/strict";
import { test } from "node:test";
import { runForTabs } from "../js/tabrules.js";
import { runKey, runKeyOf } from "../js/runkey.js";
// The tabs are told the run on the map by its key (js/runkey.js, 19 Dec): the key of the entry with that number, or of
// a number nobody holds.
const K = (entries, id) => { const e = [...entries].find((x) => x.record.tobler_run.id === id); return e ? runKey(e.record) : runKeyOf("none", id); };

const run = (id, place, { interim = false } = {}) => ({ record: { tobler_run: { id, place_id: place, ...(interim ? { interim: true } : { flags: [] }) } } });
const R1 = run("R1", "a"), R2 = run("R2", "a"), R3 = run("R3", "b");
const all = [R1, R2, R3];

test("the run on the map, when its site is the one in focus", () => {
  assert.equal(runForTabs(all, K(all, "R1"), "a"), R1);
  assert.equal(runForTabs(all, K(all, "R3"), "b"), R3);
});

test("a different site in focus (a new site drawn): no run, so only Map", () => {
  assert.equal(runForTabs(all, K(all, "R2"), "c"), null);
  assert.equal(runForTabs(all, K(all, "R3"), "a"), null);
});

test("nothing on the map (cleared): no run, never the newest of any site", () => {
  assert.equal(runForTabs(all, null, "a"), null);
  assert.equal(runForTabs(all, null, null), null);
  assert.equal(runForTabs(all, K(all, "R9"), "a"), null);
});

test("no site in focus, or a run from before places had ids: the run on the map", () => {
  assert.equal(runForTabs(all, K(all, "R2"), null), R2);
  const old = run("R0", null);
  assert.equal(runForTabs([old, ...all], K([old, ...all], "R0"), "a"), old);
});

test("a re-run still being judged keeps its site's newest finished screen", () => {
  const R4 = run("R4", "a", { interim: true });
  assert.equal(runForTabs([...all, R4], K([...all, R4], "R4"), "a"), R2);
  assert.equal(runForTabs([...all, R4], K([...all, R4], "R4"), "b"), null);
  assert.equal(runForTabs([run("R5", "z", { interim: true })], K([run("R5", "z", { interim: true })], "R5"), "z"), null);
});

test("Figures (U8, 19 Dec): a finished screen with a presentation CRS; not an area budget, not one without a CRS", async () => {
  const { tabsFor } = await import("../js/tabrules.js");
  const rec = (extra) => ({ tobler_run: { id: "R1", flags: [], checked: [], ...extra } });
  assert.equal(tabsFor(rec({ presentation_crs: { code: 27700 } })).figures, true);
  assert.equal(tabsFor(rec({ presentation_crs: { code: 27700 }, kind: "budget" })).figures, false);
  assert.equal(tabsFor(rec({})).figures, false);
  assert.equal(tabsFor({ tobler_run: { id: "R1", interim: true, presentation_crs: { code: 27700 } } }).figures, false);
  assert.equal(tabsFor(null).figures, false);
});

test("a held screen (slim-first: no card, no link) is never the tabs' run (the health review, 19 Dec)", () => {
  const H = { ...run("H1", "d"), held: true }, I = run("I1", "d", { interim: true });
  assert.equal(runForTabs([H, I], K([H, I], "I1"), "d"), null, "a re-run being judged whose only earlier screen is held: Map only");
  const F = run("F1", "d");
  assert.equal(runForTabs([F, H, I], K([F, H, I], "I1"), "d"), F, "the newest full screen of the site instead");
});

test("two sites each with R1 (the working set, 19 Dec): the one on the map, never the other's", () => {
  const A = run("R1", "a"), B = run("R1", "b");
  assert.equal(runForTabs([A, B], runKey(B.record), "b"), B);
  assert.equal(runForTabs([A, B], runKey(A.record), "a"), A);
  assert.equal(runForTabs([A, B], runKey(A.record), "b"), null, "a's R1 on the map with b in focus: Map only");
});
