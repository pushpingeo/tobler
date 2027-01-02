// An opened finding's parts (U25, js/findingparts.js): every source, licence and date is there; what was cited with no answer
// behind it is said, and "not checked" never reads as "none"; the rows are nearest first and say their kind when it's mixed.
import assert from "node:assert/strict";
import test from "node:test";
import { findingParts, fidsBehind, sourceLine } from "../js/findingparts.js";
import { checkMaps } from "../js/relevance.js";

const src = (dataset, publisher, licence = "Open Government Licence v3.0") => ({ dataset, publisher, licence, checked_at: "2026-12-27T09:00:00Z", state: "found" });
const LB = src("Listed Buildings, Scotland", "Historic Environment Scotland"), CA = src("Conservation Areas, Scotland", "Improvement Service"),
  OSM = src("OpenStreetMap: buildings (completeness varies; Tobler's copy, data as of 2026-12-08)", "OpenStreetMap contributors", "ODbL 1.0 (© OpenStreetMap contributors)");
const checks = [
  { id: "h.lb", label: "Listed buildings", state: "found", answer: "count_by_band", reach_km: 2, source: LB, sources: [LB], features: [{ fid: "E1", name: "Hall" }, { fid: "E2", name: "Bridge" }, { fid: "E9", name: "Mill" }] },
  { id: "h.ca", label: "Conservation areas", state: "found", answer: "count_by_band", reach_km: 5, source: CA, sources: [CA], features: [{ fid: "E3", name: "Old Town" }] },
  { id: "c.b", label: "Buildings near the site (OpenStreetMap)", state: "found", answer: "count_by_band", reach_km: 0.5, source: OSM, sources: [OSM], features: [{ fid: "E5", part_fids: ["E6", "E7"], network: true, name: "Buildings in OpenStreetMap" }] },
  { id: "c.d", label: "Nearest dwellings", state: "not_checked", sources: [] },
  { id: "c.h", label: "Residential land (OpenStreetMap)", state: "none", sources: [{ ...OSM, dataset: "OpenStreetMap: residential land (completeness varies)" }] },
];
const item = (fid, name, km, s) => ({ fid, ref: fid, name, distance_km: km, dataset: s.dataset, publisher: s.publisher, licence: s.licence, checked: s.checked_at, traced: true });
const evidence = [["E1", LB], ["E2", LB], ["E9", LB], ["E3", CA], ["E5", OSM]].map(([fid, s]) => ({ properties: { fid, role: "evidence", dataset: s.dataset } }));
const lines = new Map([["h.lb", "3 within 2 km"], ["h.ca", "1 within 5 km"], ["c.b", "3 within 500 m"], ["c.d", "not checked: no address data"], ["c.h", "none found within 2 km"]]);
const ctx = { maps: checkMaps(checks, evidence), lines };

test("rows are nearest first, with their kind when the finding mixes kinds, and every source is kept in full", () => {
  const p = findingParts({ evidence: [item("E1", "Hall", 0.35, LB), item("E3", "Old Town", 0.06, CA)] }, ctx);
  assert.deepEqual(p.rows.map((r) => [r.name, r.kind]), [["Old Town", "Conservation areas"], ["Hall", "Listed buildings"]]);
  assert.match(p.looked, /^Looked within 5 km for conservation areas; within 2 km for listed buildings\. These are the ones AI review picked out/);
  assert.deepEqual(p.sources, ["Listed Buildings, Scotland (Historic Environment Scotland), Open Government Licence v3.0, checked 2026-12-27", "Conservation Areas, Scotland (Improvement Service), Open Government Licence v3.0, checked 2026-12-27"]);
});
test("one kind doesn't repeat itself on each row, and nothing says there's more when there isn't", () => {
  const p = findingParts({ evidence: [item("E3", "Old Town", 0.06, CA)] }, ctx);
  assert.equal(p.rows[0].kind, "");
  assert.equal(p.looked, "Looked within 5 km for conservation areas.");
});
test("a check cited whole keeps its own line and the features behind it", () => {
  const f = { fids: [], evidence: [{ check: "c.b", ref: "c.b", name: "old words", dataset: OSM.dataset, traced: true }] }, p = findingParts(f, ctx);
  assert.equal(p.counts[0].line, "Buildings near the site (OpenStreetMap): 3 within 500 m");
  assert.equal(p.counts[0].whole, true);
  assert.deepEqual(fidsBehind(f, p), ["E5", "E6", "E7"]);
  assert.equal(p.looked, "OpenStreetMap's completeness varies.", "the count's own line says how far it looked");
  assert.match(p.sources[0], /data as of 2026-12-08.*ODbL 1\.0 \(© OpenStreetMap contributors\), checked 2026-12-27/);
});
test("cited with no answer behind it: not checked, none found and not traced are three different things", () => {
  const p = findingParts({ evidence: [], untraced_refs: ["c.d (the check came back not checked)", "c.h (the check came back none found)", "E99 (not in this analysis)"] }, ctx);
  assert.deepEqual(p.gaps.map((g) => g.text), ["Not checked: nearest dwellings.", "Not traced: E99, not in this analysis."]);
  assert.deepEqual(p.none.map((g) => g.text), ["Residential land (OpenStreetMap): none found within 2 km"]);
  assert.ok(p.sources.some((s) => /residential land/.test(s)), "the source that found none is listed too");
});
test("an old record's untraced item is never a row that looks traced; a licence nobody stated says so", () => {
  const p = findingParts({ evidence: [{ name: "Foula", distance_km: 40, dataset: "regional knowledge", traced: false }] }, ctx);
  assert.equal(p.rows.length, 0);
  assert.equal(p.untraced.length, 1);
  assert.match(sourceLine({ dataset: "X" }), /licence not stated/);
});
test("a search area never says on the site", () => {
  const zero = checks.map((c) => (c.id === "h.ca" ? { ...c, reach_km: 0 } : c)), f = { evidence: [item("E3", "Old Town", 0, CA)] };
  assert.match(findingParts(f, { maps: checkMaps(zero, evidence), lines }).looked, /^Looked on the site itself for/);
  assert.match(findingParts(f, { maps: checkMaps(zero, evidence), lines, searchArea: true }).looked, /^Looked in the search area itself for/);
});
