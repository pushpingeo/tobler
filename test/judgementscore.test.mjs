// The judgement score (scripts/judgement-score.mjs), on made-up run records. No answer sheet is read here.
import assert from "node:assert/strict";
import { statedDistances, sits, wordFaults, checkDirect, coverage, flagRecall, shape, stability, judgeSite, judgementReport, citedChecks } from "../scripts/judgement-score.mjs";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const ev = (ref, km, relation = km === 0 ? "within" : "outside", name = ref) => ({ ref, fid: ref, name, distance_km: km, relation, traced: true });
const flag = (risk, evidence, extra = {}) => ({ id: "F-01", risk, evidence, ...extra });
const kinds = (f, all) => wordFaults(f, all).map((x) => x.kind);

test("stated distances: a place, a limit and a range are read; a size isn't", () => {
  assert.deepEqual(statedDistances("Ancient woodland 0.69 km from the site edge").map((s) => [s.kind, s.km]), [["at", 0.69]]);
  assert.deepEqual(statedDistances("Homes next to and within 500 m of the site").map((s) => [s.kind, s.km]), [["within", 0.5]]);
  assert.deepEqual(statedDistances("Coastal SPA 2–5 km away").map((s) => [s.kind, s.km, s.to_km]), [["range", 2, 5]]);
  assert.deepEqual(statedDistances("Aerodrome about 6 km away with 180 m turbines").map((s) => s.km), [6]);
  assert.deepEqual(statedDistances("Visual effects of 250 m turbines on the wild land area"), []);
  assert.equal(statedDistances("A school 1,000 ft away")[0].km.toFixed(4), "0.3048");
});

test("how evidence sits: on the site, at the edge (50 m), or out", () => {
  assert.equal(sits(ev("E1", 0, "crosses")).where, "on");
  assert.equal(sits({ check: "water.flood-zones", distance_km: 0 }).where, "on");
  assert.equal(sits(ev("E2", 0.01, "adjacent")).where, "edge");
  assert.equal(sits(ev("E3", 0.05)).where, "edge");
  assert.equal(sits(ev("E4", 0.08)).where, "out");
});

test("a line that says on the site needs something cited on the site", () => {
  assert.deepEqual(kinds(flag("National Park on the site", [ev("E1", 1.35)])), ["says_on_site"]);
  assert.deepEqual(kinds(flag("Flood zones cover parts of the site", [ev("E1", 0)])), []);
  assert.deepEqual(kinds(flag("Overhead lines on and beside the site", [ev("E1", 0, "crosses")])), []);
  assert.deepEqual(kinds(flag("Pipelines crossing the site", [ev("E1", 0.67)])), ["says_on_site"]);
});

test("a line that says at the edge needs something within 50 m", () => {
  assert.deepEqual(kinds(flag("Homes at the site edge", [ev("E1", 0.08)])), ["says_edge"]);
  assert.deepEqual(kinds(flag("Historic landfill at the edge of the site", [ev("E1", 0.01, "adjacent")])), []);
  assert.deepEqual(kinds(flag("A National Park adjacent to the site", [ev("E1", 1.35)])), ["says_edge"]);
});

test("understating: evidence on the site and the line only says near", () => {
  assert.deepEqual(kinds(flag("Homes and a school near the site", [ev("E1", 0, "crosses"), ev("E2", 0.83)])), ["understates"]);
  assert.deepEqual(kinds(flag("SSSI nearby, with the site inside its impact risk zone", [ev("E7", 1.69), { check: "bio.sssi-irz", distance_km: 0, traced: true }])), []);
  assert.deepEqual(kinds(flag("World Heritage Site around the site", [ev("E1", 0, null)])), []);
  assert.deepEqual(kinds(flag("Site lies in river and coastal flood zones", [{ check: "water.flood-zones", distance_km: 0, traced: true }])), []);
  assert.deepEqual(kinds(flag("The site is Class 2 agricultural land.", [{ check: "land.farmland-grade", distance_km: 0, traced: true }])), []);
  assert.deepEqual(kinds(flag("Overhead power lines cross or lie next to the site", [ev("E1", 0, "crosses")])), []);
  assert.deepEqual(kinds(flag("Cumulative effects with existing turbines", [ev("E1", 0, "within")])), [], "no near word: not counted (a miss is better than a false alarm)");
  assert.deepEqual(kinds(flag("Homes close to the site", [ev("E1", 0.03, "adjacent")])), [], "close is fair for the edge");
});

test("a stated distance must match something: wrong, or true but not cited", () => {
  assert.deepEqual(kinds(flag("Ancient woodland 0.69 km from the site edge", [ev("E1", 0.69), ev("E2", 0.87)])), []);
  assert.deepEqual(kinds(flag("Nearest homes 0.38 km from the site", [ev("E1", 0.375)])), [], "rounding in the line");
  assert.deepEqual(kinds(flag("A school within 2 km", [ev("E1", 3.1)]), [3.1, 9]), ["distance_wrong"]);
  assert.deepEqual(kinds(flag("A substation 0.4 km away", [ev("E1", 2)]), [2, 0.41]), ["distance_uncited"]);
  assert.deepEqual(kinds(flag("Coastal SPA 2–5 km away", [ev("E1", 3.33)])), []);
});

test("untraced evidence doesn't count, and a flag with none is skipped", () => {
  assert.deepEqual(kinds(flag("Monument on the site", [{ ref: "x", traced: false }])), []);
  assert.deepEqual(kinds(flag("Monument on the site", [{ ...ev("E1", 0), traced: false }, ev("E2", 1)])), ["says_on_site"]);
});

const checks = [
  { id: "heritage.scheduled-monuments", label: "Scheduled monuments", must: true, state: "found", answer: "count_by_band", nearest: { name: "A cairn", distance_km: 0, relation: "within" }, features: [{ fid: "E1" }] },
  { id: "bio.sac", label: "SAC", must: true, state: "found", answer: "count_by_band", nearest: { name: "A moss", distance_km: 0.02, relation: "adjacent" }, features: [{ fid: "E2" }] },
  { id: "bio.spa", label: "SPA", must: true, state: "found", answer: "count_by_band", nearest: { name: "A firth", distance_km: 4, relation: "outside" }, features: [{ fid: "E3" }] },
  { id: "community.radon", label: "Radon", must: false, state: "found", answer: "classes", classes: [{ on_site: true, nearest_km: 0 }], features: [{ fid: "E4" }] },
  { id: "water.flood-zones", label: "Flood zones", must: true, state: "none", answer: "classes" },
  { id: "topo.elevation", label: "Elevation", must: false, state: "found", answer: "value_at_site" },
];

test("coverage: a must check on the site or at its edge that no flag cites is listed; others are counted", () => {
  assert.deepEqual(checks.map(checkDirect), [true, true, false, true, false, false]);
  const run = { checks, flags: [flag("Monument on the site", [ev("E1", 0)])] };
  const c = coverage(run);
  assert.equal(c.must_direct, 2); assert.equal(c.must_direct_flagged, 1);
  assert.deepEqual(c.must_direct_unflagged.map((x) => x.check), ["bio.sac"]);
  assert.equal(c.other_direct, 1); assert.equal(c.other_direct_flagged, 0);
  assert.deepEqual([...citedChecks({ checks, flags: [flag("x", [{ check: "bio.sac", distance_km: 0.02, traced: true }])] })], ["bio.sac"]);
});

test("flag recall: a found must fact counts when a flag cites the feature or its check", () => {
  const rows = [
    { fact: { feature: "A cairn", kind: "scheduled monument", weight: "must" }, outcome: "found", name: "A cairn, 300m N of the farm", distance_km: 0 },
    { fact: { feature: "A firth SPA", kind: "SPA", weight: "must" }, outcome: "found", name: "A firth", distance_km: 4 },
    { fact: { feature: "A moss SAC", kind: "SAC", weight: "must" }, outcome: "found_elsewhere", name: "A moss", distance_km: 0.02 },
    { fact: { feature: "A loch", kind: "loch", weight: "must" }, outcome: "not_checked" },
    { fact: { feature: "A wood", kind: "ancient woodland", weight: "should" }, outcome: "found" },
  ];
  const run = { checks, flags: [flag("Monument on the site", [ev("E1", 0, "within", "A cairn, 300m N of the farm")]), flag("Birds", [ev("E3", 4, "outside", "Another firth")])] };
  const r = flagRecall(rows, run);
  assert.equal(r.must_found, 3); assert.equal(r.flagged_by_name, 1); assert.equal(r.flagged, 2);
  assert.deepEqual(r.unflagged.map((u) => u.feature), ["A moss SAC"]);
});

test("shape: the limit, and how many flags rest on things in range only", () => {
  const f = (cls) => ({ relevance: { class: cls }, evidence: [] });
  const s = shape({ flags: [f("on_site"), f("at_edge"), f("in_range"), f("pathway"), f("beyond_range"), f("in_range"), f("in_range"), f("in_range")] });
  assert.deepEqual([s.flags, s.at_limit, s.direct, s.in_range_only, s.beyond_range], [8, true, 2, 6, 1], "a run from before 29 Nov had 8");
  const eight = Array.from({ length: 8 }, () => f("in_range")), twelve = Array.from({ length: 12 }, () => f("in_range"));
  assert.equal(shape({ flag_limit: 12, flags: eight }).at_limit, false, "8 is under a run's limit of 12");
  assert.equal(shape({ flag_limit: 12, flags: twelve }).at_limit, true);
  assert.equal(shape({ flags: [f("on_site")] }).at_limit, false);
});

test("stability: overlap of the checks cited, run against run", () => {
  assert.equal(stability([{ label: "a", cited: ["x"] }]), null);
  const s = stability([{ label: "a", cited: ["x", "y", "z"] }, { label: "b", cited: ["x", "y"] }, { label: "c", cited: ["x", "y", "z"] }]);
  assert.equal(s.lowest, 0.67); assert.deepEqual(s.always, ["x", "y"]); assert.deepEqual(s.sometimes, ["z"]);
  assert.equal(stability([{ label: "a", cited: ["x"] }, { label: "b", cited: ["x"] }]).overlap, 1);
});

test("the report counts flags at fault once each and says what it doesn't measure", () => {
  const record = { tobler_run: { checks, flags: [flag("Homes at the site edge, 3 km away", [ev("E3", 4)])] }, features: [] };
  const site = judgeSite("R0", record, []);
  assert.equal(site.words.length, 2);
  const md = judgementReport([site], { label: "made-up" });
  assert.match(md, /disagree with their own evidence:\*\* 1 of 1 flags/);
  assert.match(md, /Must checks with something on the site or at its edge, in no flag/);
  assert.match(md, /What this doesn't measure/);
});

console.log(`${n} judgement-score tests passed`);
