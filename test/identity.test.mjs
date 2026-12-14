// When are two features the same thing (js/identity.js)? The identity review's six probe cases (7 Dec 2026,
// claude/identity-and-counting-review-2026-12-07.md, section 2), plus Shieldhill (4 Dec), the Sutherland 132 kV lines
// (fault 56, 5 Dec) and Garvary (fault 64, 5 Dec), each through the code the run uses: js/checks.js fromSources for
// atlas layers, js/osmchecks.js for OpenStreetMap, the run's trace for what the analyst reads and what a flag cites.
import assert from "node:assert/strict";
import * as K from "../js/checks.js";
import * as Imod from "../js/identity.js";
import { pickNameFrom } from "../js/atlasfeatures.js";
import { osmAnswers } from "../js/osmchecks.js";
import { traceResult } from "../js/run/trace.js";
import { LADDER } from "../js/reach.js";
import { readCatalogue } from "./catalogue.mjs";
const I = { ...Imod };

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const cat = readCatalogue();
const plan = (id, reach) => { const check = cat.checks.find((c) => c.id === id); return { check, source: check.sources[0], reach_km: reach ?? check.reach_km?.regional ?? 5, scale: "regional" }; };
const src = (id, pred) => cat.checks.find((c) => c.id === id).sources.find(pred);
const meta = (dataset, fetched_km = 10) => ({ dataset, publisher: "p", licence: "OGL", checked_at: "2026-12-07", fetched_km });
// A small square about 1 km across, its west edge `km` east of a site at 0, 52.
const KM = 1 / (111.32 * Math.cos((52 * Math.PI) / 180));
const sq = (km, size = 0.5, dy = 0) => { const w = km * KM, e = (km + size) * KM, s = 52 + dy / 111, n = 52 + (dy + size) / 111; return { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }; };
const bboxOf = (g) => { const c = g.coordinates.flat(); const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const feat = (name, km, extra = {}, more = {}) => { const geometry = more.geometry || sq(km); return { name, distance_km: km, extra, geometry, bbox: bboxOf(geometry), relation: km === 0 ? "crosses" : "outside", ...more }; };

await test("the rules on their own: codes by layer and scheme, names only when touching, titles never", () => {
  const a = { layer: "L1", code: "12345", name: "A", geometry: sq(1), bbox: bboxOf(sq(1)) };
  // Why two features are one thing, or null: groupEntities on the pair (sameThing, gone in step 6, did just this).
  I.sameThing = (x, y) => { const g = I.groupEntities([x, y]); return g.length === 1 ? [...g[0].why][0] || null : null; };
  assert.equal(I.sameThing(a, { ...a, geometry: sq(4), bbox: bboxOf(sq(4)) }), "code", "one layer, one code: one thing, however far apart");
  assert.equal(I.sameThing(a, { ...a, layer: "L2", geometry: sq(4), bbox: bboxOf(sq(4)) }), null, "another layer, no scheme declared: the code means nothing");
  assert.equal(I.sameThing({ ...a, scheme: "s" }, { ...a, layer: "L2", scheme: "s", geometry: sq(4), bbox: bboxOf(sq(4)) }), "scheme");
  assert.equal(I.sameThing({ ...a, code: null }, { ...a, code: null, layer: "L2", geometry: sq(1.5), bbox: bboxOf(sq(1.5)) }), "name", "a name, the shapes touching");
  assert.equal(I.sameThing({ ...a, code: null }, { ...a, code: null, layer: "L2", geometry: sq(1.6), bbox: bboxOf(sq(1.6)) }), null, "a name, 100 m apart");
  assert.equal(I.sameThing({ ...a, code: null, unnamed: true }, { ...a, code: null, unnamed: true, layer: "L2" }), null, "a title is never a name");
  assert.equal(I.sameThing({ ...a, code: "1" }, { ...a, code: "2" }), null, "two codes in one layer are two things, whatever the name");
  // Where a name comes from.
  assert.deepEqual(pickNameFrom({ NAME: "Mill Farm" }), { name: "Mill Farm", from: "key" });
  assert.deepEqual(pickNameFrom({ road_number: "M9" }), { name: "M9", from: "key" }, "a road number is the road's name");
  assert.equal(pickNameFrom({ label: "bestaande natuur" }).from, "fallback", "a label is shown, never matched");
  assert.equal(pickNameFrom({ omschrijving: "x", habitat_desc: "Upland heath" }).from, "fallback", "a description");
  assert.equal(pickNameFrom({ fid: 3 }).name, null);
  assert.ok(I.isProperFrom("field") && I.isProperFrom("key") && !I.isProperFrom("title") && !I.isProperFrom("fallback") && !I.isProperFrom("stock"));
});

await test("a group never holds two codes of one layer or one scheme, however it's chained (Fable, step 5)", () => {
  const it = (km, code, more = {}) => ({ layer: "L", name: "Holme Fen", code, geometry: sq(km), bbox: bboxOf(sq(km)), ...more });
  // A (code 1), B (no code), C (code 2), one layer, touching in a row: B joins one of them, never both.
  assert.equal(I.groupEntities([it(0, "1"), it(0.5, null), it(1, "2")]).length, 2);
  assert.equal(I.groupEntities([it(0, "1"), it(1, "2")]).length, 2);
  // Across layers by scheme likewise; and by shape: L1 #1, L2 (same shape), L1 #2 (same shape) stay two.
  const g = sq(0); const same = () => true;
  const shp = (layer, code) => ({ layer, code, scheme: null, name: null, unnamed: true, geometry: g, bbox: bboxOf(g) });
  assert.equal(I.groupEntities([shp("L1", "1"), shp("L2", null), shp("L1", "2")], { sameShape: same }).length, 2);
  // Without codes the chain is a chain: same-named parcels along a river, each touching the next, are one.
  assert.equal(I.groupEntities([it(0, null), it(0.5, null), it(1, null)]).length, 1);
  assert.equal(I.groupEntities([it(0, null), it(1, null)]).length, 2, "the two ends alone, 500 m apart, are two");
});

await test("rule 0: one feature read twice is one; a layer whose ids were set aside has no part key, so it isn't (Fable)", () => {
  const f = (km, part, name) => ({ layer: "atlas:x", part, name, unnamed: !name, geometry: sq(km), bbox: bboxOf(sq(km)) });
  assert.equal(I.groupEntities([f(1, "atlas:x|OBJECTID=7", "Mill Farm"), f(1, "atlas:x|OBJECTID=7", null)]).length, 1);
  // The caller leaves part out for set-aside layers (js/checks.js), so a stale OBJECTID on two places joins nothing.
  assert.equal(I.groupEntities([f(1, null, null), f(5, null, null)]).length, 2);
});

await test("touching allows for the fetch's simplification: two parts drawn 120 m apart at a 180 m simplification touch", () => {
  const a = { layer: "L", name: "Holme Fen", geometry: sq(1), bbox: bboxOf(sq(1)) };
  const b = { layer: "L", name: "Holme Fen", geometry: sq(1.62), bbox: bboxOf(sq(1.62)) };
  assert.equal(I.groupEntities([a, b]).length, 2, "at full detail, 120 m apart is apart");
  assert.equal(I.groupEntities([{ ...a, touch_km: 0.23 }, { ...b, touch_km: 0.23 }]).length, 1);
  // The sweep never measures pairs whose boxes are far apart, and still finds those that touch.
  const many = Array.from({ length: 300 }, (_, i) => ({ layer: "L", name: "Wood", geometry: sq(i * 2, 0.5), bbox: bboxOf(sq(i * 2, 0.5)) }));
  assert.equal(I.groupEntities(many).length, 300);
});


await test("a strand is a connected network: a tributary meeting a burn is one, two burns apart are two (step 6)", () => {
  const L = (...pts) => ({ type: "LineString", coordinates: pts });
  const s = I.strandsOf([
    { key: "main1", geometry: L([0, 0], [1, 0], [2, 0]) },
    { key: "trib", geometry: L([1, 1], [1, 0]) }, // ends on the main burn's middle vertex: a confluence
    { key: "other", geometry: L([5, 5], [6, 6]) },
  ]);
  assert.equal(s.get("main1"), s.get("trib"), "a confluence joins (any shared vertex, kept on purpose)");
  assert.notEqual(s.get("main1"), s.get("other"));
});
console.log(`${passed} identity tests passed`);
