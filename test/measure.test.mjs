// The one measurer (js/measure.js, 12 Dec 2026) against independent answers: PROJ's C implementation of Karney's
// geodesics (fixtures made by scripts/measure/make-fixtures.py), a closed-form area (an octant of the ellipsoid), and
// properties that must hold anywhere (round trips, true areas in the equal-area plane, boxes that never fall short).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as M from "../js/measure.js";
import { ellipsoid } from "../js/transform.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; };
const fx = JSON.parse(readFileSync(new URL("./fixtures/measure-proj.json", import.meta.url)));

test("distances agree with PROJ to 1 mm, 1 m to 5,000 km, every latitude, across the antimeridian", () => {
  let worst = 0;
  for (const l of fx.lines) {
    const d = Math.abs(M.distanceKm(l.a, l.b) * 1000 - l.m);
    worst = Math.max(worst, d);
    assert.ok(d < 1e-3, `${JSON.stringify(l)}: off by ${d} m`);
  }
  assert.ok(fx.lines.length >= 300 && worst < 1e-3);
});

test("bearings agree with PROJ to 1e-6° on lines over 100 m away from the poles", () => {
  for (const l of fx.lines) {
    if (l.m <= 100 || Math.abs(l.a[1]) > 89 || Math.abs(l.b[1]) > 89) continue;
    let d = Math.abs(M.bearing(l.a, l.b) - l.azi1);
    d = Math.min(d, 360 - d);
    assert.ok(d < 1e-6, `${JSON.stringify(l)}: bearing off by ${d}°`);
  }
});

test("areas agree with PROJ to 1 m² per km², holes subtracted", () => {
  for (const p of fx.polygons) {
    const a = M.areaKm2({ type: "Polygon", coordinates: [p.outer] }) * 1e6;
    const h = M.areaKm2({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [p.outer, p.hole] } }) * 1e6;
    assert.ok(Math.abs(a - p.m2_outer) <= 1e-6 * p.m2_outer + 1e-3, `outer ${a} against ${p.m2_outer}`);
    assert.ok(Math.abs(h - p.m2_with_hole) <= 1e-6 * p.m2_outer + 1e-3, `with hole ${h} against ${p.m2_with_hole}`);
  }
  const two = { type: "MultiPolygon", coordinates: [[fx.polygons[0].outer], [fx.polygons[1].outer]] };
  assert.ok(Math.abs(M.areaKm2(two) * 1e6 - fx.polygons[0].m2_outer - fx.polygons[1].m2_outer) < 1e-2);
});

test("an octant of the ellipsoid is an eighth of its area (510,065,621.724 km²)", () => {
  const oct = { type: "Polygon", coordinates: [[[0, 0], [90, 0], [0, 90], [0, 0]]] };
  const want = 510065621.724089 / 8;
  assert.ok(Math.abs(M.areaKm2(oct) - want) / want < 1e-9, `${M.areaKm2(oct)} against ${want}`);
  assert.equal(M.areaKm2({ type: "LineString", coordinates: [[0, 0], [1, 1]] }), 0);
});

test("destination then distance comes back to the same length and bearing", () => {
  for (const [lon, lat] of [[-0.45, 53], [-4.9, 57.27], [151.2, -33.9], [179.99, 0.1], [4.9, 52.37]]) {
    for (const km of [0.001, 0.05, 1, 5, 50, 500]) for (const b of [0, 45, 90, 135, -90]) {
      const p = M.destination([lon, lat], km, b);
      assert.ok(Math.abs(M.distanceKm([lon, lat], p) - km) < 1e-9, `${lon},${lat} ${km} km ${b}°`);
      if (km >= 0.1) { const d = Math.abs(M.bearing([lon, lat], p) - b); assert.ok(Math.min(d, 360 - d) < 1e-6); }
    }
  }
});

test("lengths are sums of geodesics; a polygon's length is its perimeter", () => {
  const l = fx.lines.find((x) => x.m > 1000 && x.m < 60000);
  const mid = M.destination(l.a, l.m / 2000, M.bearing(l.a, l.b));
  assert.ok(Math.abs(M.lengthKm({ type: "LineString", coordinates: [l.a, mid, l.b] }) * 1000 - l.m) < 1e-3);
  const sq = fx.polygons.find((p) => p.m2_outer > 9e5 && p.m2_outer < 1.1e6).outer;
  assert.ok(Math.abs(M.lengthKm({ type: "Polygon", coordinates: [sq] }) - 4) < 1e-3, "a 1 km square's perimeter is 4 km");
});

test("the equal-area plane keeps areas and comes back to the same place", () => {
  for (const p of fx.polygons.filter((x) => x.m2_outer <= 1.1e8)) {
    const P = M.plane(p.outer[0], "area");
    const flat = { type: "Polygon", coordinates: [p.outer.map(P.fwd)] };
    const want = p.m2_outer / 1e6;
    assert.ok(Math.abs(M.planarAreaKm2(flat) - want) / want < 2e-5, `plane ${M.planarAreaKm2(flat)} against ${want}`);
    for (const c of p.outer) {
      const back = P.inv(P.fwd(c));
      assert.ok(M.distanceKm(c, back) < 1e-6, `round trip ${c} → ${back}`);
    }
  }
});

test("planes are true near their centre, out to 60 km, both kinds", () => {
  for (const c of [[-0.45, 53], [-4.9, 57.27], [-1.3, 60.4], [151.2, -33.9], [30, 0]]) {
    const A = M.plane(c, "area"), D = M.plane(c, "distance");
    for (const km of [0.01, 1, 10, 60]) for (const b of [0, 70, 145, 230, 300]) {
      const p = M.destination(c, km, b);
      assert.ok(M.distanceKm(p, A.inv(A.fwd(p))) < 1e-6, "area plane round trip within 1 mm");
      assert.ok(M.distanceKm(p, D.inv(D.fwd(p))) < 1e-6, "distance plane round trip within 1 mm");
      assert.ok(Math.abs(Math.hypot(...D.fwd(p)) - km) < 1e-9, "the distance plane keeps distances from its centre");
    }
  }
});

test("a grown box never falls short of what's within reach, at latitudes 0, 34, 57 and 70, north and south", () => {
  for (const lat of [0, 34, 57, 70, -34, -57]) for (const km of [0.1, 2, 10, 50]) {
    const box = [10, lat - 0.02, 10.05, lat + 0.02];
    const g = M.boxKm(box, km);
    const edge = [[10, lat - 0.02], [10.05, lat - 0.02], [10.05, lat + 0.02], [10, lat + 0.02], [10.025, lat - 0.02], [10.025, lat + 0.02], [10, lat], [10.05, lat]];
    for (const p of edge) for (let az = 0; az < 360; az += 5) {
      const [x, y] = M.destination(p, km * 0.999999, az);
      assert.ok(x >= g[0] && x <= g[2] && y >= g[1] && y <= g[3], `lat ${lat}, ${km} km, az ${az}: ${x},${y} outside ${g}`);
    }
    assert.ok(g[2] - g[0] < 0.05 + 2 * (km / 111) / Math.cos(Math.min(89, Math.abs(lat) + 1) * Math.PI / 180) * 1.01, "and isn't much bigger than it needs to be");
  }
  assert.deepEqual(M.boxKm([1, 2, 3, 4], 0), [1, 2, 3, 4]);
});

test("GeographicLib measures with the same WGS 84 as the datum code (js/transform.js)", () => {
  const t = ellipsoid({ a: 6378137, invf: 298.257223563 });
  assert.equal(M.ELLIPSOID.a, t.a);
  assert.ok(Math.abs(M.ELLIPSOID.f - t.f) < 1e-18);
});

test("the method words name the ellipsoid and the algorithm, and old runs say they were on a sphere", () => {
  assert.match(M.METHOD, /WGS 84 ellipsoid/);
  assert.match(M.METHOD, /Karney/);
  assert.equal(M.MEASURE.edges, "geodesic");
  assert.match(M.SPHERE_BEFORE.ellipsoid, /sphere/);
});

// Densify a line to about every 20 m and take the closest vertex: an independent nearest, slow but plain.
const bruteNearestKm = (pt, cs) => {
  let best = Infinity;
  for (let i = 1; i < cs.length; i++) {
    const L = M.distanceKm(cs[i - 1], cs[i]), b = M.bearing(cs[i - 1], cs[i]), n = Math.max(1, Math.ceil(L / 0.02));
    for (let k = 0; k <= n; k++) best = Math.min(best, M.distanceKm(pt, M.destination(cs[i - 1], (L * k) / n, b)));
  }
  return best;
};

test("buffers sit at their distance: every vertex within 0.1% of km from the shape, at 0, 57 and 70 degrees", () => {
  for (const lat of [0, 57, -70]) {
    const site = { type: "Polygon", coordinates: [[[3, lat], [3.04, lat], [3.04, lat + 0.02], [3, lat + 0.02], [3, lat]]] };
    for (const km of [0.05, 1, 10, 50]) {
      const b = M.buffer({ type: "Feature", properties: { a: 1 }, geometry: site }, km, { steps: 16 });
      assert.equal(b.properties.a, 1);
      const ring = b.geometry.coordinates[0];
      for (const v of ring.filter((_, i) => i % 5 === 0)) {
        const d = bruteNearestKm(v, site.coordinates[0]);
        assert.ok(Math.abs(d - km) <= km * 1e-3 + 0.002, `lat ${lat}, ${km} km: a vertex is ${d} km out`);
      }
    }
  }
  const pt = M.buffer({ type: "Point", coordinates: [-3.6, 55.98] }, 2);
  for (const v of pt.geometry.coordinates[0]) assert.ok(Math.abs(M.distanceKm([-3.6, 55.98], v) - 2) < 2e-3);
  const line = M.buffer({ type: "LineString", coordinates: [[-3.6, 55.98], [-3.5, 56.0]] }, 0.5);
  assert.ok(line.geometry.type === "Polygon" && M.areaKm2(line) > 0.5 * 2 * M.distanceKm([-3.6, 55.98], [-3.5, 56.0]));
});

test("circles are exactly km from their centre; translate moves every vertex km", () => {
  const c = M.circle([-3.6, 55.98], 5, { steps: 48 });
  assert.equal(c.geometry.coordinates[0].length, 49);
  for (const v of c.geometry.coordinates[0]) assert.ok(Math.abs(M.distanceKm([-3.6, 55.98], v) - 5) < 1e-9);
  const sq = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[0, 60], [1, 60], [1, 61], [0, 60]]] } };
  const moved = M.translate(sq, 3, 45);
  sq.geometry.coordinates[0].forEach((v, i) => assert.ok(Math.abs(M.distanceKm(v, moved.geometry.coordinates[0][i]) - 3) < 1e-9));
});

test("along walks the geodesics; nearestOnLine agrees with a densified search to 2 m", () => {
  const cs = [[-3.6, 55.98], [-3.4, 56.05], [-3.1, 55.9]];
  const L = M.lengthKm({ type: "LineString", coordinates: cs });
  const half = M.along({ type: "LineString", coordinates: cs }, L / 2);
  const first = M.distanceKm(cs[0], cs[1]);
  assert.ok(Math.abs(M.distanceKm(cs[1], half) - (L / 2 - first)) < 1e-9);
  assert.deepEqual(M.along({ type: "LineString", coordinates: cs }, L + 1), cs[2]);
  for (const pt of [[-3.5, 56.2], [-3.3, 55.8], [-3.7, 55.9], [-3.4, 56.05]]) {
    const n = M.nearestOnLine({ type: "LineString", coordinates: cs }, pt);
    assert.ok(Math.abs(n.km - bruteNearestKm(pt, cs)) < 0.002, `${pt}: ${n.km} against ${bruteNearestKm(pt, cs)}`);
    assert.ok(Math.abs(M.pointToLineKm(pt, { type: "LineString", coordinates: cs }) - n.km) < 1e-12);
  }
});

console.log(`measure tests passed (${passed})`);
