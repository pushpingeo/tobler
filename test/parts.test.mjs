// A site in several parts (known fault 67): how many, their sizes and how far apart, measured in code
// (js/reference.js partsOf), and said in the summary line only where asked (withParts), so a screen's prompt and record
// don't change.
import assert from "node:assert/strict";
import * as turf from "../js/vendor/turf.js";
import * as R from "../js/reference.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok", name); };

// A square of side `km` with its south-west corner at [lon, lat] (near Lairg, 58° N).
const square = (lon, lat, km) => {
  const e = turf.destination([lon, lat], km, 90).geometry.coordinates[0];
  const n = turf.destination([lon, lat], km, 0).geometry.coordinates[1];
  return [[[lon, lat], [e, lat], [e, n], [lon, n], [lon, lat]]];
};
const multi = (...parts) => ({ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: parts } });
const eastOf = (lon, lat, km) => turf.destination([lon, lat], km, 90).geometry.coordinates[0];

test("two parts: sizes largest first and the edge-to-edge gap", () => {
  const a = square(-4.4, 58.0, 1);
  const bLon = eastOf(turf.destination([-4.4, 58.0], 1, 90).geometry.coordinates[0], 58.0, 2.7);
  const p = R.partsOf(multi(square(bLon, 58.0, 0.5), a));
  assert.equal(p.count, 2);
  assert.ok(Math.abs(p.areas_km2[0] - 1) < 0.01 && Math.abs(p.areas_km2[1] - 0.25) < 0.01, JSON.stringify(p));
  assert.ok(Math.abs(p.gap_km.nearest - 2.7) < 0.01, JSON.stringify(p.gap_km)); // the edges, not the centres (3.45 km)
  assert.equal(p.gap_km.nearest, p.gap_km.furthest);
});

test("the summary says it only when asked", () => {
  const f = multi(square(-4.4, 58.0, 1), square(eastOf(-4.4, 58.0, 3.7), 58.0, 0.5));
  const d = { ...R.measure(f), countries: ["United Kingdom"], offshore: false, coast_km: null, nearest_places: [], parts: R.partsOf(f) };
  assert.doesNotMatch(R.summaryLine(d), /parts/);
  const line = R.summaryLine(d, undefined, { withParts: true });
  assert.match(line, /^1\.25 km² in 2 parts \(1 km² and 25 ha, 2\.7 km apart\), in United Kingdom/);
});

test("touching parts and three or more", () => {
  const a = square(-4.4, 58.0, 1);
  const b = square(eastOf(-4.4, 58.0, 1), 58.0, 1); // shares a's east edge
  const c = square(eastOf(-4.4, 58.0, 6), 58.0, 0.2); // 4 km east of b
  const p = R.partsOf(multi(a, b, c));
  assert.equal(p.count, 3);
  assert.equal(p.gap_km.nearest, 0);
  assert.ok(Math.abs(p.gap_km.furthest - 4) < 0.01, JSON.stringify(p.gap_km));
  assert.ok(Math.abs(p.smallest_km2 - 0.04) < 0.0011);
  const d = { ...R.measure(multi(a, b, c)), countries: ["United Kingdom"], offshore: false, coast_km: null, nearest_places: [], parts: p };
  assert.match(R.summaryLine(d, undefined, { withParts: true }), /in 3 parts \(largest 1 km², smallest 4 ha, some touching; the most outlying 4 km from any other\)/);
  const two = R.partsOf(multi(a, b));
  assert.match(R.summaryLine({ ...d, parts: two }, undefined, { withParts: true }), /in 2 parts \(1 km² and 1 km², touching\)/);
});

test("one polygon, or a MultiPolygon of one part, has no parts line", () => {
  assert.equal(R.partsOf({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: square(-4.4, 58.0, 1) } }), null);
  assert.equal(R.partsOf(multi(square(-4.4, 58.0, 1))), null);
});

test("many parts: sizes and count, no gaps past twelve", () => {
  const parts = Array.from({ length: 14 }, (_, i) => square(eastOf(-4.4, 58.0, i * 2), 58.0, 0.5));
  const p = R.partsOf(multi(...parts));
  assert.equal(p.count, 14);
  assert.equal(p.areas_km2.length, 5);
  assert.equal(p.gap_km, undefined);
});

console.log(`parts: ${passed} passed`);
