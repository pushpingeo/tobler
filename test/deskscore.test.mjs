// The desk study's scoring (scripts/desk-score.mjs), on made-up sheets and records. The real answers are private.
import assert from "node:assert/strict";
import { classOf, matches, scoreDesk, totals, deskReport } from "../scripts/desk-score.mjs";
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const reach = { "ground.gb-land-use": 0.5, "ground.landfill": 0.25 };
const src = (o) => ({ id: "S1", what: "x", kind: "gas_works", where: "off_site", distance_m: 100, first_shown: 1890, last_shown: 1930, evidence: ["old_map"], named_in_model: true, ...o });
const cls = (o, country = "England") => { const c = classOf(src(o), { country, reach }); return c.cls + (c.why ? `:${c.why}` : ""); };

test("the class rule: old maps by years, kind and distance", () => {
  assert.equal(cls({}), "A");
  assert.equal(cls({ first_shown: 1864, last_shown: 1888 }), "A", "touches the first year");
  assert.equal(cls({ first_shown: 1915, last_shown: 1960 }), "C:later_map");
  assert.equal(cls({ first_shown: 1863, last_shown: 1867 }), "C:earlier_map");
  assert.equal(cls({ kind: "railway" }), "C:kind_not_labelled");
  assert.equal(cls({ distance_m: 501 }), "C:too_far");
  assert.equal(cls({ where: "adjacent", distance_m: null }), "A");
});
test("the class rule: open records by nation; what the sheet can't settle is a maybe", () => {
  const tip = { kind: "landfill_or_tip", evidence: ["public_record"], first_shown: null, last_shown: 1979, distance_m: 200 };
  assert.equal(cls(tip), "B");
  assert.equal(cls(tip, "Wales"), "C:no_layer");
  assert.equal(cls({ ...tip, distance_m: 426 }), "C:too_far");
  assert.equal(cls({ kind: "permit_or_incident", evidence: ["public_record"], first_shown: null }), "M");
  assert.equal(cls({ kind: "tank_or_fuel", evidence: ["walkover"], first_shown: null }), "C:walkover");
  assert.equal(cls({ kind: "works", first_shown: 1950, evidence: ["old_map", "walkover"] }), "C:later_map,walkover");
});
const row = (fid, category, distance_km, name = category) => ({ properties: { role: "evidence", fid, name, distance_km, details: { category }, queries: ["q:maps"] } });
test("a match needs the kind and the place", () => {
  const p = row("E1", "gas_works", 0.25).properties;
  assert.ok(matches(src({}), p, "ground.gb-land-use"));
  assert.ok(!matches(src({ distance_m: 10, where: "adjacent" }), p, "ground.gb-land-use"));
  assert.ok(!matches(src({ kind: "mill" }), p, "ground.gb-land-use"));
});
const record = (features, over = {}) => ({ features, tobler_run: { decision: { value: "possible linkages: investigate" }, summary: "", data_gaps: [], study: { full_study_adds: ["a site walkover"] },
  checks: [{ id: "ground.gb-land-use", label: "Past land use", state: "found", source: { query: "q:maps" } }], flags: [], ...over } });
const sheet = (sources, linkages) => ({ id: "t", sources, linkages, overall: { investigation_recommended: true } });
const link = (o) => ({ id: "L1", sources: ["S1"], receptor_kind: "people", rating: "moderate", ...o });

test("found and flagged; a serious linkage raised; an unflagged one is not", () => {
  const f = { id: "F-01", risk: "r", fids: ["E1"], evidence: [], linkage: { rating: "possible" } };
  const a = scoreDesk(sheet([src({})], [link({})]), record([row("E1", "gas_works", 0.1), row("E2", "smithy", 0.1)], { flags: [f] }), { country: "England", reach });
  assert.equal(a.sources[0].outcome, "found"); assert.deepEqual(a.sources[0].flagged, ["F-01"]);
  assert.equal(a.linkages[0].outcome, "raised"); assert.equal(a.extra_map_records, 1); assert.ok(a.flags[0].on_sheet);
  const b = scoreDesk(sheet([src({})], [link({})]), record([row("E1", "gas_works", 0.1)]), { country: "England", reach });
  assert.equal(b.linkages[0].outcome, "not_raised");
  // Citing the check as a whole counts as citing what it found.
  const c = scoreDesk(sheet([src({})], [link({})]), record([row("E1", "gas_works", 0.1)], { flags: [{ ...f, fids: [], evidence: [{ check: "ground.gb-land-use" }] }] }), { country: "England", reach });
  assert.equal(c.linkages[0].outcome, "raised");
});
test("missed is not the same as not checked", () => {
  assert.equal(scoreDesk(sheet([src({})], []), record([]), { country: "England", reach }).sources[0].outcome, "missed");
  const down = record([], { checks: [{ id: "ground.gb-land-use", label: "Past land use", state: "not_checked" }] });
  assert.equal(scoreDesk(sheet([src({})], []), down, { country: "England", reach }).sources[0].outcome, "not_checked");
});
test("gaps: the run's own words, the fixed list, or unsaid; too far is no gap", () => {
  const late = src({ first_shown: 1950, last_shown: 1980 }), walk = src({ id: "S2", evidence: ["walkover"], first_shown: null }), far = src({ id: "S3", distance_m: 900 }), rep = src({ id: "S4", evidence: ["earlier_report"], first_shown: null });
  const s = scoreDesk(sheet([late, walk, far, rep], []), record([], { data_gaps: ["Later works aren't shown on these maps"] }), { country: "England", reach });
  assert.deepEqual(s.sources.map((x) => x.gap), ["own", "fixed", undefined, "unsaid"]);
});
test("a low-risk site counts what was raised on it; a blind report names nothing", () => {
  const s = scoreDesk(sheet([src({ what: "Secret tannery" })], [link({ rating: "low" })]), record([row("E1", "gas_works", 0.1)], { flags: [{ id: "F-01", risk: "Secret tannery", fids: ["E1"], linkage: { rating: "likely" } }] }), { country: "England", reach });
  const t = totals([s]);
  assert.equal(t.low_sites, 1); assert.equal(t.low_likely, 1); assert.equal(t.serious, 0);
  assert.match(deskReport([s], { label: "x" }), /Secret tannery/);
  assert.doesNotMatch(deskReport([s], { label: "x", blind: true }), /Secret|tannery|F-01/);
});
console.log(`${n} tests passed`);
