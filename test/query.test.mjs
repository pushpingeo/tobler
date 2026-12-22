// The query: whether an answer was everything, and what a check may say from a sample (the consolidation, 8 Dec;
// CLAUDE.md invariant 12; fault 77). Run with: npm test
import assert from "node:assert/strict";
import { completenessOf, withCompleteness, sampledAnswers, completeWithinKm } from "../js/query.js";
import { layerReadResult } from "../js/statement.js";
import { slimRun } from "../js/share.js";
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
  assert.match(checkLine(r), /^on the site: not checked \(only a sample came back\); nearby in the sample: 3 at 1 km/);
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

// The close-in re-ask (Rob, 8 Dec): a capped layer asked again near the site, whole there.
test("close in: whole out to the check's own reach is a real none", () => {
  const r = fromSources(plan("count_by_band", { reach_km: 0.5 }), [ans([{ name: "Far", distance_km: 4 }], { capped: true, limit: 500, complete_within_km: 2 })]);
  assert.equal(r.state, "none", "a layer shared with a 5 km check, whole to 2 km, answers a 500 m check in full");
  assert.match(checkLine(r), /^none found within 500 m/);
});

test("close in: whole only nearer than the reach stays not checked, saying how far Tobler could see", () => {
  const r = fromSources(plan("count_by_band", { reach_km: 0.5 }), [ans([], { capped: true, limit: 500, complete_within_km: 0.1 })]);
  assert.equal(r.state, "not_checked");
  assert.equal(r.reason, "capped");
  assert.equal(r.none_within_km, 0.1);
  assert.match(checkLine(r), /^not checked beyond 100 m: none within 100 m \(complete data\); from 100 m to 500 m Listed buildings sent only part of what it holds \(its first 500\), so that band isn't a clear none/);
});

test("close in: two primary layers, one never whole close in, is plain not checked", () => {
  const two = [ans([], { capped: true, complete_within_km: 0.1 }), ans([], { capped: true }, src({ title: "Scheduled monuments" }))];
  assert.equal(completeWithinKm(sampledAnswers(two)), null);
  const r = fromSources(plan(), two);
  assert.equal(r.state, "not_checked");
  assert.equal(r.none_within_km, undefined);
  assert.equal(completeWithinKm(sampledAnswers([ans([], { capped: true, complete_within_km: 2 }), ans([], { capped: true, complete_within_km: 0.1 }, src({ title: "B" }))])), 0.1, "the nearer of the two");
});

test("close in: a class check with classes nearby and a whole close-in answer says none on the site", () => {
  const p = plan("classes", { reach_km: 0.5 });
  const r = fromSources(p, [ans([{ name: "Zone", distance_km: 0.03, extra: { c: "3" } }], { capped: true, complete_within_km: 0.1 }, src({ title: "Flood zones", class_field: "c" }))]);
  assert.equal(r.state, "found");
  assert.ok(!r.on_site_unclear, "the site is inside the 100 m rung, so its part is clear");
  assert.match(checkLine(r), /^none on the site; nearby: 3 at 30 m/);
  const none = fromSources(p, [ans([], { capped: true, complete_within_km: 0.1 }, src({ title: "Flood zones", class_field: "c" }))]);
  assert.equal(none.state, "not_checked");
  assert.match(checkLine(none), /none within 100 m/);
});

// The wide query that failed, asked again close in (Rob, 10 Dec ~07:22: "the wording is reasonable").
test("failed wide, whole close in: not checked, none to 2 km, beyond that the service didn't answer", () => {
  const meta = { capped: "The service didn't answer for the full 5 km.", partial: "the service didn't answer for the full 5 km; asked again within 2 km", wide_failed: "timeout", complete_within_km: 2 };
  assert.equal(completenessOf({ features: [], meta }).completeness, "partial");
  const r = fromSources(plan(), [ans([], meta)]);
  assert.equal(r.state, "not_checked");
  assert.equal(r.none_within_km, 2);
  assert.match(checkLine(r), /none within 2 km \(complete data\); beyond that, out to 5 km, Listed buildings didn't answer/);
  assert.ok(!/first 500|sent only part/.test(checkLine(r)));
  assert.match(layerReadResult({ within_distance: 0, capped: "x", wide_failed: "timeout", complete_within_km: 2 }).why, /beyond that the service didn't answer/);
});

test("failed wide, found close in: counted as at least, marked partial", () => {
  const meta = { capped: "The service didn't answer for the full 5 km.", partial: "asked again within 2 km", wide_failed: "timeout", complete_within_km: 2 };
  const r = fromSources(plan(), [ans([{ name: "Near", distance_km: 0.3 }], meta)]);
  assert.equal(r.state, "found");
  assert.ok(r.capped, "a floor, not a full count");
  assert.equal(r.sources[0].completeness, "partial");
  assert.equal(r.partial, "asked again within 2 km", "partial records, as a partial source is; the page, report and pack show it");
});

test("close in: the sources list's word comes from js/query.js", () => {
  assert.deepEqual(layerReadResult({ within_distance: 3, capped: "x" }), { result: "features" });
  assert.deepEqual(layerReadResult({ within_distance: 0 }), { result: "none in dataset" });
  assert.equal(layerReadResult({ within_distance: 0, capped: "Limit." }).result, "not checked");
  const k = layerReadResult({ within_distance: 0, capped: "Limit.", complete_within_km: 0.1 });
  assert.equal(k.result, "not checked");
  assert.equal(k.complete_within_km, 0.1);
  assert.match(k.why, /^None within 100 m \(complete data\)/);
});

test("the share link keeps a check's sample words: on the site not clear, partial, none within", () => {
  const rec = { tobler_run: { schema: "tobler-run/2", id: "x", flags: [], checked: [], checks: [{ id: "t", state: "found", answer: "classes", on_site_unclear: true, partial: "SEPA's records only", only_partial: true }, { id: "u", state: "not_checked", reason: "capped", none_within_km: 0.1 }] }, features: [] };
  const [a, b] = slimRun(rec).tobler_run.checks;
  assert.equal(a.on_site_unclear, true, "else a shared report reads none on the site from a sample");
  assert.equal(a.partial, "SEPA's records only");
  assert.equal(a.only_partial, true);
  assert.equal(b.none_within_km, 0.1);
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

// F81 (14 Dec): a fetch stopped by its timer reads "timed out", never the runtime's own sentence.
{
  const { failureWords } = await import("../js/query.js");
  const err = (m, n) => Object.assign(new Error(m), n ? { name: n } : {});
  const assert = (await import("node:assert/strict")).default;
  assert.equal(failureWords(err("The operation was aborted due to timeout", "TimeoutError")), "timed out");
  assert.equal(failureWords(err("fetch_features failed: The operation was aborted due to timeout")), "fetch_features failed: timed out");
  assert.equal(failureWords(err("the atlas didn't answer (timed out)")), "the atlas didn't answer (timed out)");
  assert.equal(failureWords(err("Overpass 504: gateway")), "Overpass 504: gateway");
  // A reply that isn't JSON, as each browser says it (C25, 22 Dec: Safari's reached a Dutch site's report).
  for (const m of ["The string did not match the expected pattern.", "Unexpected token '<', \"<html><he\"... is not valid JSON", "Unexpected end of JSON input", "JSON.parse: unexpected character at line 1 column 1 of the JSON data", "JSON Parse error: Unrecognized token '<'"])
    assert.equal(failureWords(err(m, "SyntaxError")), "sent a reply Tobler couldn't read", m);
  assert.equal(failureWords(err("OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 9 s; last: The string did not match the expected pattern.).")),
    "OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 9 s; last: sent a reply Tobler couldn't read).");
  assert.equal(failureWords(null), "no answer");
  assert.equal(failureWords(err("x".repeat(300))).length, 160);
  console.log("ok failureWords: a timeout reads 'timed out' (F81)");
}
