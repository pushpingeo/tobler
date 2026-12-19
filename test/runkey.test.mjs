// Screens known by site and number (js/runkey.js; the working set, 19 Dec; architect review ~13:30): two open sites
// can each have an R1. The key, version against clash, one resolver, and the session holding both.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runKey, runKeyOf, siblingKey, sameKeyKind, resolveRun } from "../js/runkey.js";
import { createScreening } from "../js/run/session.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const rec = (id, place, started = "2026-12-19T10:00:00Z") => ({ tobler_run: { id, place_id: place, started_at: started, site: { name: place } } });

await test("the key: site and number, opaque; no site shares one bucket; a sibling is the same site's", () => {
  assert.notEqual(runKey(rec("R1", "a")), runKey(rec("R1", "b")));
  assert.equal(runKey(rec("r1", "a")), runKeyOf("a", "R1"), "numbers are compared upper case");
  assert.equal(runKey(rec("R1", null)), runKeyOf(undefined, "R1"));
  assert.equal(siblingKey(rec("R3", "a"), "R4"), runKeyOf("a", "R4"));
});

await test("same key: the same screen saved again (same start) is a version; a different start is a clash", () => {
  assert.equal(sameKeyKind(rec("R1", "a"), { ...rec("R1", "a"), extra: 1 }), "version");
  assert.equal(sameKeyKind(rec("R1", "a"), rec("R1", "a", "2026-12-19T11:00:00Z")), "clash");
  assert.equal(sameKeyKind({ tobler_run: { id: "R1" } }, rec("R1", "a")), "version", "no time to tell by: not called a clash");
});

const two = [rec("R1", "a"), rec("R2", "a"), rec("R1", "b")];
const names = { a: "Area 1", b: "Philpstoun" };
const opts = (o = {}) => ({ siteName: (id) => names[id], ...o });

await test("resolve: one match; the site named; the focus for reads only; otherwise a question naming both", () => {
  assert.equal(resolveRun(two, "R2", opts()).record, two[1], "only one R2");
  assert.equal(resolveRun(two, "R1", opts({ site: "b" })).record, two[2]);
  assert.equal(resolveRun(two, "R1", opts({ focus: "a" })).record, two[0], "a read follows the focus");
  const w = resolveRun(two, "R1", opts({ focus: "a", write: true }));
  assert.match(w.error, /R1 could mean R1 of Area 1 or R1 of Philpstoun: say which site/, "a write never guesses from focus");
  assert.match(resolveRun(two, "R1", opts()).error, /say which site/);
  assert.match(resolveRun(two, "R9", opts()).error, /No screen called R9/);
  assert.match(resolveRun(two, "R2", opts({ site: "b" })).error, /Philpstoun has no screen called R2/);
});

await test("resolve without a name: the one site's latest, the focused site's, never the newest of any site", () => {
  assert.equal(resolveRun([rec("R1", "a"), rec("R2", "a")], "", opts()).record.tobler_run.id, "R2");
  assert.equal(resolveRun(two, "", opts({ focus: "b" })).record, two[2]);
  assert.match(resolveRun(two, "", opts()).error, /The latest screen could mean R2 of Area 1 or R1 of Philpstoun/);
});

// The session (js/run/session.js) with two sites each holding R1: get_run asks which, takes a site, follows the focus;
// the next number is past both; a put-away site's screens leave.
const fx = JSON.parse(readFileSync(new URL("./fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8"));
const base = fx.record || fx;
const held = (id, place) => { const r = structuredClone(base); r.tobler_run.id = id; r.tobler_run.place_id = place; r.tobler_run.site.name = names[place]; r.tobler_run.replaced_by = undefined; return r; };
let focus = null;
const places = [{ id: "a", name: "Area 1" }, { id: "b", name: "Philpstoun" }];
const host = { places: () => places, findPlace: (n) => places.find((p) => p.name === n), focusedPlaceId: () => focus };

await test("the session holds two R1s; get_run asks, takes a site or the focus; numbering goes on past both", async () => {
  const s = createScreening({ host, table: {}, skill: null, callClaude: async () => { throw new Error("no model"); } });
  s.restore(held("R1", "a")); s.restore(held("R3", "a")); s.restore(held("R1", "b"));
  assert.equal(s.runs.size, 3, "both R1s held");
  assert.throws(() => s.getRun("R1"), /R1 could mean R1 of Area 1 or R1 of Philpstoun/);
  assert.equal(s.getRun("R1", { site: "Philpstoun" }).site, "Philpstoun");
  assert.equal(s.getRun("R1", { placeId: "a" }).site, "Area 1");
  focus = "b";
  assert.equal(s.getRun("R1").site, "Philpstoun", "a read follows the focus");
  assert.throws(() => s.getRun("R1", { site: "Nowhere" }), /No site called "Nowhere" is open/);
  s.reserve("R7");
  assert.equal(s.resolve("R3").record.tobler_run.place_id, "a");
  s.forgetPlace("a");
  assert.equal(s.runs.size, 1, "a put-away site's screens leave the session");
  assert.equal(s.getRun("R1").site, "Philpstoun", "one R1 left: no question");
});

console.log(`${n} run key tests passed`);
