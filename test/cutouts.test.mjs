// What's cut out of a site stays cut out (Rob, 2 Jan 2027, F68): from a file, from a join, and through every edit the drawing tool makes, which
// only ever sees the outside line.
import assert from "node:assert/strict";
import * as G from "../js/geometry.js";
import * as M from "../js/measure.js";
import { placesFromFile } from "../js/fileimport.js";

let n = 0;
const test = (what, fn) => { fn(); n++; console.log(`ok - ${what}`); };
const sq = (x, y, r) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]].map(([a, b]) => [-4.88 + a * 1.7, 50.37 + b]);
const hole = (...a) => sq(...a).reverse();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const HOLED = { type: "Polygon", coordinates: [sq(0, 0, 0.01), hole(0.004, 0, 0.002), hole(-0.005, 0, 0.001)] };
const OTHER = { type: "Polygon", coordinates: [sq(0.03, 0, 0.004), hole(0.03, 0, 0.001)] };
const MULTI = { type: "MultiPolygon", coordinates: [OTHER.coordinates, HOLED.coordinates] };
const fileOf = (...geoms) => ({ name: "site.geojson", layers: [{ name: "site", crs: { name: "WGS 84", how: "as given" } }], features: geoms.map((geometry, i) => ({ fid: `F${i + 1}`, layer: "site", kind: "polygon", geometry, label: `S${i + 1}` })) });
// The tool's own moves, as it makes them: on the Web Mercator plane.
const merc = ([x, y]) => [x * Math.PI / 180, Math.asinh(Math.tan(y * Math.PI / 180))], back = ([x, y]) => [+(x * 180 / Math.PI).toFixed(9), +(Math.atan(Math.sinh(y)) * 180 / Math.PI).toFixed(9)];
const drag = (ring, fn) => ({ type: "Polygon", coordinates: [ring.map((p) => back(fn(merc(p))))] });

test("a file's cut-outs are kept, in every part, and said", () => {
  const [p] = placesFromFile(fileOf(MULTI), { fids: "all" });
  assert.equal(p.feature.geometry.coordinates.reduce((s, x) => s + x.length - 1, 0), 3);
  near(M.areaKm2(p.feature), M.areaKm2(MULTI), 1e-5, "the area is the site's own");
  assert.match(p.origin.steps.join(), /3 areas inside it cut out \(/);
});

test("joined parcels: a sliver where their edges don't meet is closed and said; a real gap stays", () => {
  const box = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
  // Four parcels round a 300 m gap, and two whose shared edge bows apart by about 20 cm.
  const ring = [box(0, 50, 0.01, 50.003), box(0, 50.006, 0.01, 50.009), box(0, 50.003, 0.003, 50.006), box(0.007, 50.003, 0.01, 50.006)];
  const a = { type: "Polygon", coordinates: [[[0, 50.009], [0.003, 50.009], [0.005, 50.009002], [0.007, 50.009], [0.01, 50.009], [0.01, 50.012], [0, 50.012], [0, 50.009]]] };
  const [p] = placesFromFile(fileOf(...ring, a), { fids: "all" });
  assert.equal(p.feature.geometry.type, "Polygon");
  assert.equal(p.feature.geometry.coordinates.length, 2, p.origin.steps.join());
  assert.match(p.origin.steps.join(), /1 sliver under a metre wide closed.*1 area inside it cut out/);
});

test("the tool gets a plain outline; untouched, the whole shape comes back", () => {
  const t = G.toTool(MULTI);
  assert.deepEqual([t.outline.coordinates.length, t.holes.length, t.extra.length], [1, 2, 1]);
  const r = G.fromTool(t, t.outline);
  assert.deepEqual(r.geometry, { type: "MultiPolygon", coordinates: [HOLED.coordinates, OTHER.coordinates] });
});

test("dragged or turned as a whole: what's cut out goes with it", () => {
  const t = G.toTool(HOLED), c = merc([-4.88, 50.37]), k = Math.cos(0.5), s = Math.sin(0.5);
  for (const fn of [([x, y]) => [x + 2e-3, y + 1e-3], ([x, y]) => [c[0] + (x - c[0]) * k - (y - c[1]) * s, c[1] + (x - c[0]) * s + (y - c[1]) * k]]) {
    const r = G.fromTool(t, drag(t.outline.coordinates[0], fn));
    assert.equal(r.geometry.coordinates.length, 3);
    HOLED.coordinates[1].forEach((p, i) => { const q = back(fn(merc(p))), g = r.geometry.coordinates[1][i]; near(g[0], q[0], 1e-7, "lon"); near(g[1], q[1], 1e-7, "lat"); });
  }
});

test("a corner dragged outward: what's cut out stays where it is", () => {
  const t = G.toTool(HOLED), ring = t.outline.coordinates[0].map((p) => [...p]); ring[2] = [ring[2][0] + 0.005, ring[2][1] + 0.005];
  const r = G.fromTool(t, { type: "Polygon", coordinates: [ring] });
  assert.deepEqual(r.geometry.coordinates.slice(1), HOLED.coordinates.slice(1));
});

test("an edge pulled across what's cut out takes the overlap off the site, and pulled back again it's whole", () => {
  const t = G.toTool(HOLED), ring = t.outline.coordinates[0].map((p) => [...p]), x = -4.88 + 0.004 * 1.7; ring[1][0] = ring[2][0] = x; // down the middle of the first
  const r = G.fromTool(t, { type: "Polygon", coordinates: [ring] }), solid = M.areaKm2({ type: "Polygon", coordinates: [ring] }), cut = (h) => M.areaKm2({ type: "Polygon", coordinates: [h] });
  near(M.areaKm2(r.geometry), solid - cut(HOLED.coordinates[1]) / 2 - cut(HOLED.coordinates[2]), 1e-5, "half of one and all of the other off");
  near(M.areaKm2(G.fromTool(r.tool, t.outline).geometry), M.areaKm2(HOLED), 1e-9, "back as it was");
});

test("an outline pulled wholly inside what's cut out leaves nothing: refused", () => {
  const t = G.toTool(HOLED);
  assert.equal(G.fromTool(t, { type: "Polygon", coordinates: [sq(0.004, 0, 0.001).concat([sq(0.004, 0, 0.001)[0]])] }), null);
});

test("filling them in is a choice, and says what it adds", () => {
  const r = G.fillHoles({ type: "Feature", properties: {}, geometry: HOLED });
  assert.equal(r.holes, 2); assert.equal(G.cutOuts(r.feature).words, null);
});
console.log(`${n} cut-out tests passed`);
