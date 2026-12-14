// "On the site" has one owner (invariant 13; F93, 14 Dec 2026): js/relation.js. A property test at the distances where
// the answers part: a feature deep inside, 0.4 m inside the edge, touching it, 2 m, 49 m and 51 m out. Each is followed
// from js/relation.js through a real run into the check's count, its statement (the one writer the card, report, data
// pack, briefing and MCP read) and the flag classes, so no reader can call on the site what the owner calls adjacent.
// The static half (nothing else decides it) is invariants.test.mjs I13.
import assert from "node:assert/strict";
import * as F from "./runfakes.mjs";
import { runScreening } from "../js/ntrrun.js";
import { chooseAsset } from "../js/reach.js";
import { laeaInverse } from "../js/areabudget.js";
import { relationOf, combinedAccuracy, isOnSite, meetsSite, isOnEdge, whereWords } from "../js/relation.js";
import { classifyEvidence, checkMaps } from "../js/relevance.js";
import { statementOf, line as statementLine } from "../js/statement.js";

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

// A 1 km square field south of York, built on the ground (laea), so offsets are true metres.
const C = [-1.08, 53.9];
const inv = laeaInverse(C);
const box = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(inv)] });
const site = { type: "Feature", properties: {}, geometry: box(-0.5, -0.5, 0.5, 0.5) };
const CASES = {
  deep: { g: box(-0.2, -0.2, 0.2, 0.2), on: true, meets: true, edge: false, cls: "on_site" },
  in04: { g: box(0.4996, -0.1, 0.6, 0.1), on: false, meets: true, edge: true, cls: "at_edge" }, // 0.4 m inside the east edge
  touch: { g: box(0.5, 0.2, 0.6, 0.3), on: false, meets: true, edge: true, cls: "at_edge" }, // sharing the edge, no overlap
  out2: { g: box(0.502, -0.4, 0.6, -0.3), on: false, meets: false, edge: true, cls: "at_edge" }, // 2 m out
  out49: { g: box(-0.1, 0.549, 0.1, 0.6), on: false, meets: false, edge: false, cls: "at_edge" }, // adjacent
  out51: { g: box(-0.4, 0.551, -0.3, 0.6), on: false, meets: false, edge: false, cls: "in_range" }, // outside
};
const acc = combinedAccuracy();

await t("the owner: on the site, meeting it and on the edge at 0.4 m in, touching, 2 m, 49 m and 51 m out", () => {
  assert.ok(acc.within_m >= 2 && acc.within_m < 49, `accuracy band ${acc.within_m} m`);
  for (const [k, c] of Object.entries(CASES)) {
    const f = relationOf(site, c.g, { accuracy: acc });
    assert.equal(isOnSite(f), c.on, `${k} on site (${JSON.stringify(f)})`);
    assert.equal(meetsSite(f), c.meets, `${k} meets the site`);
    assert.equal(isOnEdge(f), c.edge, `${k} on the edge`);
    if (!c.on) assert.doesNotMatch(whereWords(f) || "", /^on site/, `${k}: ${whereWords(f)}`);
  }
  assert.equal(relationOf(site, CASES.out49.g).relation, "adjacent");
  assert.equal(relationOf(site, CASES.out51.g).relation, "outside");
});

// The same six as an SSSI layer (Natural England's, the national sites check in England), screened with the analyst off.
const SSSI = "0c53cecc65701f0c";
const record = await (async () => {
  const atlas = async (tool, args) => {
    if (tool !== "fetch_features") return F.atlas(tool, args);
    if (args.id === SSSI) return { returned: 6, features: Object.entries(CASES).map(([k, c]) => ({ type: "Feature", geometry: c.g, properties: { NAME: `SSSI ${k}` } })) };
    return { returned: 0, features: [] };
  };
  return runScreening({ broughtIn: [], host: { ...F.host(), atlas, analyst: () => "off" }, site: { name: "Field", feature: site, origin: { method: "drawn" } },
    asset: chooseAsset(F.table, { asset_type: "solar", offshore: false, area_km2: 1 }), skill: F.skill, callClaude: async () => { throw new Error("no model"); },
    runId: "R1", inputs: { asset_type: "solar", asset_label: "solar farm" }, now: () => "2026-12-14T06:00:00Z" });
})();
const check = record.tobler_run.checks.find((c) => (c.sources || []).some((s) => s.atlas_id === SSSI));

await t("a run: the record's evidence agrees with the owner, feature by feature", () => {
  assert.ok(check, "the national sites check read the layer");
  const ev = record.features.filter((f) => f.properties.role === "evidence" && /^SSSI /.test(f.properties.name || ""));
  for (const [k, c] of Object.entries(CASES)) {
    const f = ev.find((x) => x.properties.name === `SSSI ${k}`);
    assert.ok(f, `${k} is in the record (all six are within the check's reach)`);
    assert.equal(isOnSite(f.properties), c.on, `${k}: ${JSON.stringify({ rel: f.properties.relation, d: f.properties.distance_km, edge: f.properties.on_edge })}`);
  }
});

await t("a run: the check counts one on the site, and its statement says so and names no edge feature among them", () => {
  const st = statementOf(check);
  const on = st.bands.find((b) => b.from_km == null);
  assert.equal(on?.count || 0, 1, JSON.stringify(st.bands));
  const words = statementLine(st);
  assert.match(words, /\(1 on site,/, words);
  // The three within accuracy of the edge (0.4 m in, touching, 2 m out) are along the boundary, never on the site.
  assert.match(words, /3 along the site boundary \(SSSI in04, SSSI touch and others\)/, words);
  assert.match(words, /nearest SSSI deep \(on site\)/, words);
});

await t("a run: each feature's flag class, as a flag citing it would be placed", () => {
  const ctx = checkMaps(record.tobler_run.checks, record.features);
  for (const [k, c] of Object.entries(CASES)) {
    const f = record.features.find((x) => x.properties.name === `SSSI ${k}`);
    if (!f) continue;
    assert.equal(classifyEvidence({ ...f.properties }, ctx).class, c.cls, k);
  }
});

await t("F93: a check cited whole whose nearest only touches the edge is at the edge, not on the site", () => {
  const c = { id: "x.check", label: "Things", count: 1, reach_km: 1, nearest: { name: "Thing", distance_km: 0, relation: "adjacent" } };
  const ctx = { byCheck: new Map([[c.id, c]]) };
  assert.equal(classifyEvidence({ check: c.id, distance_km: 0 }, ctx).class, "at_edge");
  // A class or zone answer at 0 km, with no nearest feature, is on the site, as before.
  const z = { id: "z.check", label: "Zone", answer: "inside" };
  assert.equal(classifyEvidence({ check: z.id, distance_km: 0 }, { byCheck: new Map([[z.id, z]]) }).class, "on_site");
  // A nearest that is on it still places the flag on it.
  const w = { ...c, id: "w.check", nearest: { name: "Thing", distance_km: 0, relation: "within" } };
  assert.equal(classifyEvidence({ check: w.id, distance_km: 0 }, { byCheck: new Map([[w.id, w]]) }).class, "on_site");
});

console.log(`${n} on-the-site tests passed`);
