// Measures for the person (js/measures.js) and the nearest pair behind the dimension line (js/nearness.js).
import assert from "node:assert/strict";
import * as turf from "../js/vendor/turf.js";
import { shapeMeasure, measureText, labelAt, between, lineText } from "../js/measures.js";
import { nearestPair, nearestKm } from "../js/nearness.js";
import * as M from "../js/measure.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const sq = (x, y, r) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]];
const pt = (c) => ({ type: "Point", coordinates: c });

// Linlithgow, 56°N: where Web Mercator would overstate an area about 3.2 times.
const field = { type: "Polygon", coordinates: [sq(-3.6, 55.97, 0.001)] };

test("an area: true area and perimeter, not Web Mercator's", () => {
  const m = shapeMeasure(field);
  near(m.area_km2, M.areaKm2({ type: "Feature", geometry: field }), 1e-6);
  // About 125 m east-west by 222 m north-south at this latitude.
  near(m.area_km2, 0.0278, 0.001);
  near(m.perimeter_km, 2 * (0.125 + 0.2224), 0.003);
  assert.equal(m.radius_km, undefined);
});
test("a small area isn't rounded away (a garden)", () => {
  const m = shapeMeasure({ type: "Polygon", coordinates: [sq(-3.6, 55.97, 0.00005)] });
  assert.ok(m.area_km2 > 0 && m.area_km2 < 0.0001);
  assert.match(measureText(m, "metric"), /^\d+ m² · perimeter \d+ m$/);
});
test("a hole is taken off the area and its edge counts in the perimeter", () => {
  const holed = { type: "Polygon", coordinates: [sq(-3.6, 55.97, 0.002), sq(-3.6, 55.97, 0.001)] };
  const outer = shapeMeasure({ type: "Polygon", coordinates: [sq(-3.6, 55.97, 0.002)] });
  const m = shapeMeasure(holed);
  near(m.area_km2, outer.area_km2 * 0.75, 1e-5);
  near(m.perimeter_km, outer.perimeter_km * 1.5, 1e-4);
});
test("a circle gives its radius instead of its perimeter", () => {
  const c = M.circle([-3.6, 55.97], 0.1, { steps: 64 }).geometry;
  const m = shapeMeasure(c, { circle: true });
  near(m.radius_km, 0.1, 1e-4);
  assert.match(measureText(m, "metric"), /^3\.1 ha · radius 100 m$/);
});
test("a line: its geodesic length; a shape still being started has nothing yet", () => {
  const line = { type: "LineString", coordinates: [[-3.6, 55.97], [-3.6, 55.98]] };
  near(shapeMeasure(line).length_km, 1.112, 0.002);
  assert.equal(measureText(shapeMeasure(line), "metric"), "1.11 km");
  assert.equal(shapeMeasure({ type: "LineString", coordinates: [[-3.6, 55.97], [-3.6, 55.97]] }), null);
  assert.equal(shapeMeasure(pt([-3.6, 55.97])), null);
  // Terra Draw's polygon after two clicks: a ring with no area. Read as the line so far.
  const two = { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.6, 55.98], [-3.6, 55.97], [-3.6, 55.97]]] };
  near(shapeMeasure(two).length_km, 1.112, 0.002);
});
test("words follow the person's units", () => {
  const m = shapeMeasure(field);
  assert.match(measureText(m, "imperial"), /^6.87 acres · perimeter 0.43 mi$/); // PROJ: 27,809 m² (6.872 acres); on the sphere it read 6.84
  assert.match(measureText(m, "metric"), /ha · perimeter \d+ m$/);
});
test("labels sit on an area and at a line's last corner", () => {
  const at = labelAt(field);
  assert.ok(turf.booleanPointInPolygon(at, { type: "Feature", geometry: field }));
  // A line: halfway along its length, not at either end (Rob, 3 Dec).
  const l = { type: "LineString", coordinates: [[-3.6, 55.97], [-3.6, 55.98], [-3.58, 55.98]] };
  const mid = labelAt(l);
  const half = shapeMeasure(l).length_km / 2;
  near(M.distanceKm(l.coordinates[0], l.coordinates[1]) + M.distanceKm(l.coordinates[1], mid), half, 1e-6);
  near(mid[1], 55.98, 1e-4);
  // Two corners: the middle of the segment.
  const two = labelAt({ type: "LineString", coordinates: [[-3.6, 55.97], [-3.6, 55.98]] });
  near(two[1], 55.975, 1e-4);
  // In parts: halfway along the longest.
  const mp = labelAt({ type: "MultiLineString", coordinates: [[[0, 0], [0, 0.001]], [[1, 0], [1, 0.1]]] });
  near(mp[0], 1, 1e-9); near(mp[1], 0.05, 1e-4);
  assert.equal(labelAt(pt([0, 0])), null);
});
test("the nearest pair: its ends lie on each shape and its length is the nearest distance", () => {
  const school = { type: "Polygon", coordinates: [sq(-3.58, 55.975, 0.0005)] };
  const p = nearestPair(field, school);
  near(p.km, nearestKm(field, school), 1e-12);
  // from is on the first shape (the field's east edge), to on the second (the school's west edge).
  near(p.from[0], -3.599, 1e-6);
  near(p.to[0], -3.5805, 1e-6);
  near(M.distanceKm(p.from, p.to), p.km, 1e-9);
  // Swapped, the ends swap.
  const q = nearestPair(school, field);
  near(q.from[0], -3.5805, 1e-6);
  near(q.to[0], -3.599, 1e-6);
});
test("between: touching has no line; two points have a bearing", () => {
  assert.deepEqual(between(field, pt([-3.6, 55.97])), { distance_km: 0, touching: true });
  assert.equal(lineText({ distance_km: 0, touching: true }), "touching");
  const b = between(pt([-3.6, 55.97]), pt([-3.6, 55.98]));
  assert.equal(b.bearing_deg, 0);
  near(b.distance_km, 1.112, 0.002);
  assert.equal(b.line.length, 2);
  assert.equal(lineText(b, "metric"), "1.11 km");
});

console.log(`measures: ${passed} passed`);
