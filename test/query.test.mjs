// The query: whether an answer was everything, and what a check may say from a sample (the consolidation, 8 Dec;
// CLAUDE.md invariant 12; fault 77). Run with: npm test
import assert from "node:assert/strict";
import { completenessOf, withCompleteness, sampledAnswers } from "../js/query.js";
import { fromSources, checkLine } from "../js/checks.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };

const plan = (answer = "count_by_band", extra = {}) => ({ check: { id: "t", topic: "heritage", label: "Listed buildings", answer, must: true }, reach_km: 5, ...extra });
const src = (o = {}) => ({ title: "Listed buildings", region: "england", role: "primary", ...o });
const ans = (features, meta = {}, source = src()) => withCompleteness({ source, features, meta: { dataset: source.title, ...meta } });

test("one word for what a fetcher said: complete, capped, partial, failed", () => {
  assert.equal(completenessOf({ features: [], meta: {} }).completeness, "complete");
  assert.equal(completenessOf({ features: [], meta: { capped: false } }).completeness, "complete");
  const c = completenessOf({ features: [], meta: { capped: "The service returned its 500-feature limit for this box, so there may be more." } });
  assert.equal(c.completeness, "capped");
  assert.match(c.reason, /500-feature limit/);
  assert.equal(completenessOf({ features: [], meta: { capped: true } }).completeness, "capped", "the OpenStreetMap copy says only true");
  assert.equal(completenessOf({ features: [], meta: { partial: "Tiles 3 and 4 weren't read." } }).completeness, "partial");
  assert.equal(completenessOf({ not_checked: "The publisher's service didn't answer." }).completeness, "failed");
  // Written once into meta, so a check reads it rather than working it out.
  assert.equal(withCompleteness({ features: [], meta: { capped: true } }).meta.completeness, "capped");
  assert.deepEqual(withCompleteness({ not_checked: "x" }), { not_checked: "x" });
});

test("fault 77: a capped answer with nothing within reach is not checked, never none found", () => {
  const r = fromSources(plan(), [ans([{ name: "Far", distance_km: 30 }], { capped: "The service returned its 500-feature limit for this box, so there may be more.", limit: 500 })]);
  assert.equal(r.state, "not_checked");
  assert.equal(r.reason, "capped");
  assert.match(r.why, /first 500/);
  assert.match(checkLine(r), /^not checked: Listed buildings sent back only part/);
  assert.ok(!/none found/.test(checkLine(r)));
  assert.equal(r.sources[0].completeness, "capped", "the record says which layer was sampled");
});

test("a partly read answer with nothing within reach is not checked too", () => {
  const r = fromSources(plan(), [ans([], { partial: "Some tiles of the hosted copy weren't read." })]);
  assert.equal(r.state, "not_checked");
  assert.equal(r.reason, "capped");
  assert.match(r.why, /only partly read/);
});

test("a complete answer with nothing within reach is still none found", () => {
  const r = fromSources(plan(), [ans([{ name: "Far", distance_km: 30 }])]);
  assert.equal(r.state, "none");
  assert.match(checkLine(r), /^none found within 5 km/);
  assert.equal(r.sources[0].completeness, undefined, "only a sample is marked on the source line");
});

test("a capped answer with something within reach is found, counted as at least N", () => {
  const r = fromSources(plan(), [ans([{ name: "Near", distance_km: 1 }], { capped: true })]);
  assert.equal(r.state, "found");
  assert.match(checkLine(r), /^1\+ within 5 km/);
});

test("a supplementary layer's sample doesn't stop a clear none from the primary one", () => {
  const r = fromSources(plan(), [ans([]), ans([{ name: "Far", distance_km: 30 }], { capped: true }, src({ title: "WDPA", supplementary: true, role: "supplementary" }))]);
  assert.equal(r.state, "none");
});

test("two regions: one complete and empty, one capped and empty, is not checked", () => {
  const r = fromSources(plan(), [ans([]), ans([{ name: "Far", distance_km: 30 }], { capped: true }, src({ title: "Listed buildings, Wales", region: "wales" }))]);
  assert.equal(r.state, "not_checked");
  assert.equal(r.reason, "capped");
});

test("a class check from a sample with classes nearby but none on the site doesn't say none on the site", () => {
  const p = plan("classes");
  const r = fromSources(p, [ans([{ name: "Zone", distance_km: 1, extra: { c: "3" } }], { capped: true }, src({ title: "Flood zones", class_field: "c" }))]);
  assert.equal(r.state, "found");
  assert.equal(r.on_site_unclear, true);
  assert.match(checkLine(r), /^on the site: not clear \(only a sample came back\); nearby: 3 at 1 km/);
  const c = fromSources(p, [ans([{ name: "Zone", distance_km: 1, extra: { c: "3" } }], {}, src({ title: "Flood zones", class_field: "c" }))]);
  assert.match(checkLine(c), /^none on the site; nearby/, "a complete answer still says none on the site");
});

test("a class check from a capped answer with no class in reach is not checked", () => {
  const p = plan("classes");
  const r = fromSources(p, [ans([{ name: "Zone", distance_km: 30, extra: { c: "3" } }], { capped: true }, src({ title: "Flood zones", class_field: "c" }))]);
  assert.equal(r.state, "not_checked");
  assert.equal(r.reason, "capped");
});

test("an inside check from a capped answer with nothing on the site is not checked", () => {
  const r = fromSources(plan("inside"), [ans([{ name: "Zone", distance_km: 3 }], { capped: true })]);
  assert.equal(r.state, "not_checked");
  assert.equal(r.reason, "capped");
});

test("sampledAnswers ignores failed and supplementary answers", () => {
  assert.equal(sampledAnswers([{ source: src(), not_checked: "x" }]).length, 0);
  assert.equal(sampledAnswers([ans([], { capped: true }, src({ supplementary: true }))]).length, 0);
  assert.equal(sampledAnswers([ans([], { capped: true })]).length, 1);
});

const { osmAnswers } = await import("../js/osmchecks.js");
const site = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.98], [-3.6, 55.98], [-3.6, 55.97]]] } };
{
  // The copy capped one group (buildings): the other kinds it served are complete, not samples.
  const snapshot = async (kinds) => ({ elements: [], via: "copy", data_as_of: "2026-12-01", capped: true, capped_kinds: ["building"], kinds });
  const got = await osmAnswers({ wants: new Map([["building", 1], ["school", 1]]), site, snapshot, query: async () => { throw new Error("no Overpass in tests"); } });
  assert.equal(withCompleteness(got.get("building")).meta.completeness, "capped");
  assert.equal(withCompleteness(got.get("school")).meta.completeness, "complete");
  // An older copy reader that only says capped marks every kind (the safe direction).
  const old = async (kinds) => ({ elements: [], via: "copy", capped: true, kinds });
  const got2 = await osmAnswers({ wants: new Map([["school", 1]]), site, snapshot: old, query: async () => { throw new Error("x"); } });
  assert.equal(withCompleteness(got2.get("school")).meta.completeness, "capped");
  passed++; console.log("ok OpenStreetMap: the copy's cap is per group of kinds, so one dense group doesn't make every kind a sample");
}
{
  const { gapsToSearch } = await import("../js/bringin.js");
  const run = { checks: [{ id: "heritage.listed", label: "Listed buildings", topic: "heritage", state: "not_checked", reason: "capped", why: "sample" }] };
  assert.equal(gapsToSearch(run, { checks: [{ id: "heritage.listed", label: "Listed buildings", topic: "heritage", sources: [{ atlas_id: "x" }] }] }).length, 0);
  passed++; console.log("ok the offer doesn't look for another layer when the source answered with a sample");
}
console.log(`${passed} query tests passed`);
