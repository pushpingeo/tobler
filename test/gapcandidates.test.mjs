// scripts/gap-candidates.mjs: which gap lines are searched, and which atlas records count as candidates.
import assert from "node:assert/strict";
import { openGaps, candidatesFor, markdown } from "../scripts/gap-candidates.mjs";

const sq = (name, w, s) => ({ type: "Feature", properties: { name }, geometry: { type: "Polygon", coordinates: [[[w, s], [w + 1, s], [w + 1, s + 1], [w, s + 1], [w, s]]] } });
const areas = [{ features: [sq("Scotland", -5, 56), sq("Angus", -3, 56.5)] }];
const checks = { checks: [{ id: "a.x", label: "Thing", search: ["thing layer"] }, { id: "a.y", label: "Other" }] };
const parts = {
  uk: {
    bindings: { "a.x": [{ id: "uk.a.x.england", atlas_id: "BOUND1" }] },
    gaps: {
      "a.x": [{ id: "uk.a.x.scotland", region: "Scotland", pending: "not in Tobler", in: ["Scotland"] }, { id: "uk.a.x.angus", region: "Angus", pending: "none from Angus", in: ["Angus"] }],
      "a.y": [{ id: "uk.a.y.uk", region: "United Kingdom", pending: "charts only", not_published: true, in: ["Scotland"] }],
    },
  },
};
const { gaps, bound } = openGaps({ checks, parts, areas });
assert.deepEqual(gaps.map((g) => g.gap), ["uk.a.x.scotland", "uk.a.x.angus"], "a not-published gap isn't searched");
assert.deepEqual(gaps[0].bbox, [-5, 56, -4, 57], "the gap's box is its region's real outline's box");
assert.deepEqual(gaps[0].words, ["thing layer"]);
assert.deepEqual(gaps.find((g) => g.check === "a.x").words, ["thing layer"]);
assert.ok(bound.has("BOUND1"));

const c = candidatesFor([{ id: "BOUND1", title: "already" }, { id: "N1", title: "New", publisher: "P", licence: ["OGL"] }, { id: "N1", title: "dup" }, { id: "N2", title: "Two" }], bound);
assert.deepEqual(c.map((x) => x.id), ["N1", "N2"], "bound records and repeats are left out");
assert.equal(c[0].licence, "OGL");

const md = markdown([{ ...gaps[0], candidates: c }, { ...gaps[1], candidates: [] }], { at: "2026-12-09" });
assert.match(md, /2 open gap lines searched .* 1 have records no binding uses yet/);
assert.match(md, /\*\*Thing, Scotland\*\* \(`uk\.a\.x\.scotland`; now: not in Tobler\)\n  - `N1` New \(P; OGL\)/);
assert.doesNotMatch(md, /Angus/);
console.log("gap candidates tests passed");
