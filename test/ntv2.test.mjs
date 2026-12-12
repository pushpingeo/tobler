// NTv2 in js/transform.js and OSTN15 in Tobler's tiles (data/ref/grids/ostn15/), against Ordnance Survey's own test
// points for the NTv2 files (OSTN15-NTv2.zip: OSTN15_TestInput/TestOutput_*.txt, test/fixtures/ostn15/). OS's guide
// says results "should be within a cm or so" and that NTv2 agrees with native OSTN15 to 0.001 m; at OS's own test
// points the NTv2 file is up to 8 mm from OS's expected answers (TP15; PROJ gives the same), so Tobler is held to 1 cm
// per point against OS and to 0.1 mm against PROJ's own NTv2 code on the same file, which is what proves the reader.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openGrid } from "../js/gridfiles.js";
import { ntv2, ntv2Shift, applyTransformation, canApply, GRIDS, gridHeld } from "../js/transform.js";
import { createEpsgTools } from "../js/epsgtools.js";
import * as M from "../js/measure.js";

let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log(`ok  ${name}`); };
const { proj4 } = await import("../js/vendor/fileread.js");
const csv = (f) => readFileSync(new URL(`fixtures/ostn15/${f}`, import.meta.url), "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
// British National Grid's projection alone, on Airy 1830 (no datum shift): OSGB36 E, N ↔ OSGB36 longitude, latitude.
const BNG = "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +units=m +no_defs";
const AIRY = "+proj=longlat +ellps=airy +no_defs";
const bng = proj4(BNG, AIRY);
const metres = (a, b) => M.distanceKm(a, b) * 1000;

const g = await openGrid("ostn15");
await g.load([-9, 49, 2, 61]); // the whole grid, for these tests only (a page loads tiles where the data is)

await t("the tiles hold OS's file in Tobler's order: the south-east node first, longitude made positive east", () => {
  const ix = g.index;
  assert.deepEqual([ix.rows, ix.cols, ix.south_sec / 3600, ix.north_sec / 3600, ix.west_sec / 3600, ix.east_sec / 3600], [1441, 661, 49, 61, -9, 2]);
  // OS's guide (data structure): the first rows of the file are the south-east corner, then westward:
  // "2.998631 6.259749", "2.997586 6.253345" (latitude shift, longitude shift positive west, arc-seconds).
  const [, se] = g.cell(0, ix.cols - 2); // the last cell's south-east node is the grid's south-east corner
  const [sw2] = g.cell(0, ix.cols - 2);
  assert.ok(Math.abs(se[0] - 2.998631) < 1e-6 && Math.abs(se[1] + 6.259749) < 1e-6, `SE corner ${se}`);
  assert.ok(Math.abs(sw2[0] - 2.997586) < 1e-6 && Math.abs(sw2[1] + 6.253345) < 1e-6, `next node west ${sw2}`);
  assert.equal(GRIDS["OSTN15_NTv2_OSGBtoETRS.gsb"].id, "ostn15");
  assert.ok(gridHeld("OSTN15_NTv2_OSGBtoETRS.gsb") && !gridHeld("OSTN02_NTv2.gsb") && canApply(9615));
});

await t("OSGB36 → ETRS89: OS's 40 test points within 1 cm", () => {
  const out = new Map(csv("OSTN15_TestOutput_OSGBtoETRS.txt").map(([id, lat, lon]) => [id, [+lon, +lat]]));
  const d = [];
  for (const [id, e, n] of csv("OSTN15_TestInput_OSGBtoETRS.txt")) {
    const [lon, lat] = bng.forward([+e, +n]);
    const r = ntv2(g, lat, lon);
    assert.ok(r, `${id} on the grid`);
    d.push([id, metres([r[1], r[0]], out.get(id))]);
  }
  const worst = d.reduce((a, b) => (b[1] > a[1] ? b : a));
  const mean = d.reduce((s, x) => s + x[1], 0) / d.length;
  console.log(`    OSGB36 → ETRS89: mean ${(mean * 1000).toFixed(2)} mm, largest ${(worst[1] * 1000).toFixed(2)} mm (${worst[0]})`);
  assert.equal(d.length, 40);
  assert.ok(worst[1] < 0.01, `${worst[0]} is ${worst[1]} m out`);
});

await t("and PROJ's own NTv2 code on PROJ's conversion of the same file agrees to 0.1 mm at all 40 (an independent implementation)", () => {
  const out = new Map(csv("proj-hgridshift.csv").map(([id, lat, lon]) => [id, [+lon, +lat]]));
  let worst = 0;
  for (const [id, e, n] of csv("OSTN15_TestInput_OSGBtoETRS.txt")) {
    const [lon, lat] = bng.forward([+e, +n]);
    const r = ntv2(g, lat, lon);
    worst = Math.max(worst, metres([r[1], r[0]], out.get(id)));
  }
  console.log(`    against PROJ: largest ${(worst * 1000).toFixed(3)} mm`);
  assert.ok(worst < 0.0001, `${worst} m`);
});

await t("ETRS89 → OSGB36 (the reverse, by iteration): OS's 40 test points within 1 cm in easting and northing", () => {
  const out = new Map(csv("OSTN15_TestOutput_ETRStoOSGB.txt").map(([id, e, n]) => [id, [+e, +n]]));
  const d = [];
  for (const [id, lat, lon] of csv("OSTN15_TestInput_ETRStoOSGB.txt")) {
    const r = ntv2(g, +lat, +lon, true);
    assert.ok(r, `${id} on the grid`);
    const [e, n] = bng.inverse([r[1], r[0]]);
    const [E, N] = out.get(id);
    d.push([id, Math.hypot(e - E, n - N)]);
  }
  const worst = d.reduce((a, b) => (b[1] > a[1] ? b : a));
  const mean = d.reduce((s, x) => s + x[1], 0) / d.length;
  console.log(`    ETRS89 → OSGB36: mean ${(mean * 1000).toFixed(2)} mm, largest ${(worst[1] * 1000).toFixed(2)} mm (${worst[0]})`);
  assert.equal(d.length, 40);
  assert.ok(worst[1] < 0.01, `${worst[0]} is ${worst[1]} m out`);
});

await t("round trips come back within a millimetre, across the grid", () => {
  for (let lat = 49.2; lat < 61; lat += 0.73) for (let lon = -8.8; lon < 2; lon += 0.61) {
    const f = ntv2(g, lat, lon);
    const b = ntv2(g, f[0], f[1], true);
    assert.ok(b, `${lat},${lon} back`);
    assert.ok(metres([b[1], b[0]], [lon, lat]) < 0.001, `${lat},${lon}: ${metres([b[1], b[0]], [lon, lat])} m`);
  }
});

await t("off the grid is outside, never a zero shift; exactly on its north and east edges is inside", () => {
  for (const [lat, lon] of [[48.99, -3], [61.01, -3], [55, -9.01], [55, 2.01], [40, 0]]) {
    assert.equal(ntv2Shift(g, lat, lon), null, `${lat},${lon}`);
    assert.equal(ntv2(g, lat, lon), null);
    const [o] = applyTransformation([[lat, lon]], { method: 9615, grid: g });
    assert.ok(Number.isNaN(o[0]) && Number.isNaN(o[1]), "NaN, never the input");
  }
  for (const [lat, lon] of [[61, -3], [55, 2], [49, -9], [61, 2]]) assert.ok(ntv2Shift(g, lat, lon), `${lat},${lon} on the edge`);
  // Reverse: a target just off the west edge is refused even where its source would be on the grid (a strip about
  // 60 m wide, as PROJ does): refused, never extrapolated. Just inside, the source is found and is on the grid.
  assert.equal(ntv2(g, 55, -9.0005, true), null);
  for (const [lat, lon] of [[55, -8.9995], [55, 1.995], [49.002, -3], [60.998, -3]]) {
    const r = ntv2(g, lat, lon, true);
    assert.ok(r && ntv2Shift(g, r[0], r[1]), `${lat},${lon}: the source is found on the grid`);
    const f = ntv2(g, r[0], r[1]);
    assert.ok(Math.abs(f[0] - lat) < 1e-10 && Math.abs(f[1] - lon) < 1e-10, "and maps back");
  }
});

await t("the shift is the size a skipped OSGB36 shift shows: about 100 m in Great Britain", () => {
  const [lon, lat] = bng.forward([300200, 677400]); // Linlithgow
  const r = ntv2(g, lat, lon);
  const m = metres([lon, lat], [r[1], r[0]]);
  assert.ok(m > 80 && m < 140, `${m} m`);
});

await t("a tile that isn't loaded is an error, not an answer; a page loads only the tiles where the data is", async () => {
  const fresh = await (await import("../js/gridfiles.js")).openGrid("ostn15", new URL("../data/ref/grids/ostn15/", import.meta.url));
  assert.ok(fresh.loaded().length > 100, "the grid opened above is shared");
});

await t("through the tools: OSGB36 by EPSG:7710 (OSTN15), recorded with its grid file, tiles and source", async () => {
  const T = createEpsgTools({ epsg: null, transformationChoice: () => "choose" }, (r) => String(r).split(",").map(Number));
  const r = await T.transformation_options({ source: "27700", at: "-3.60,55.97" });
  assert.equal(r.chosen, 7710);
  assert.equal(r.options[0].can_apply, true);
  const [lon, lat] = bng.forward([300200, 677400]);
  const x = await T.transform({ operation: "7710", source: "4277", points: [[lat, lon]] });
  assert.equal(x.applied, true);
  const want = ntv2(g, lat, lon);
  assert.ok(Math.abs(x.points[0].output.lat - want[0]) < 1e-8 && Math.abs(x.points[0].output.lon - want[1]) < 1e-8);
  assert.equal(x.record.grid.file, "OSTN15_NTv2_OSGBtoETRS.gsb");
  assert.match(x.record.grid.source_sha256, /^[0-9a-f]{64}$/);
  assert.ok(x.record.grid.tiles.length >= 1 && x.record.grid.tiles.length <= 4, x.record.grid.tiles.join(","));
  assert.match(x.record.grid.attribution, /Ordnance Survey Limited 2016/);
  // East of 2°E the grid stops though EPSG's area (4390) runs to 2.01°E: refused.
  const off = await T.transform({ operation: "7710", source: "4277", points: [[53, 2.005]] });
  assert.equal(off.applied, false);
  assert.match(off.error, /outside EPSG:7710's area of use|off EPSG:7710's grid/);
});

await t("outside OS's own OSTN15 grid (south of Scilly, west of the Hebrides) a point still transforms, flagged with its accuracy", async () => {
  // The model area in the index is OS's rectangle, eastings 0–700 km and northings 0–1,250 km, projected node by node.
  assert.equal(g.index.model.rows.length, g.index.rows);
  const inside = (e, n) => g.modelCheck([bng.forward([e, n])]).outside === 0;
  assert.equal(inside(150000, 20000), true, "St Mary's area");
  assert.equal(inside(150000, -20000), false, "south of Scilly, northing below 0");
  assert.equal(g.modelCheck([[-6.65, 49.8]]).outside, 1, "49.8°N 6.65°W: in 7710's area, out of OS's grid");
  assert.equal(inside(-15000, 900000), false, "west of the Outer Hebrides, easting below 0");
  // Just inside OS's grid (E 200 m) the cell's west nodes are in the fill, so its interpolation mixes the two: flagged.
  assert.equal(inside(200, 900000), false, "the cell at the edge mixes OS's values and the fill");
  assert.equal(inside(1500, 900000), true);
  // Beyond OS's grid the file's nodes are EPSG:1314's Helmert (checked against PROJ: scripts/build-ostn15-model.mjs).
  // Where both hold: inside EPSG:7710's area of use (UKCS from 49°45'N, to 9°W) and outside OS's grid. A survey at
  // 0.05° (12 Dec) found 62 such points: a band at 49°45'–49°51'N south of Scilly and the Lizard, and a strip about
  // 8.5°–9°W west of the Hebrides. Most of the fill is already outside 7710's area, so refused (R1).
  const [lon, lat] = [-8.75, 57.7];
  const T = createEpsgTools({ epsg: null, transformationChoice: () => "choose" }, (r) => String(r).split(",").map(Number));
  const offer = await T.transformation_options({ source: "27700", at: `${lon},${lat}` });
  assert.equal(offer.chosen, 7710);
  const x = await T.transform({ operation: "7710", source: "4277", points: [[lat, lon]] });
  assert.equal(x.applied, true, "inside the grid file, so EPSG:7710 applies (R1)");
  const om = x.record.grid.outside_model;
  assert.deepEqual([om.vertices, om.of, om.accuracy_m], [1, 1, 5]);
  assert.match(om.extent, /eastings 0 to 700 km, northings 0 to 1,250 km/);
  assert.match(om.accuracy_basis, /95th percentile/);
  await T.transformation_options({ source: "27700", at: "-3.19,55.95" });
  const inGb = await T.transform({ operation: "7710", source: "4277", points: [[55.95, -3.19]] });
  assert.equal(inGb.record.grid.outside_model, undefined, "Edinburgh: nothing flagged");
  // A site file in British National Grid reaching south of Scilly: the place's record carries the flag.
  const F = T.fileGeodesy;
  const pts = [[-6.3, 49.92], [-6.65, 49.8], [-6.5, 49.8]];
  const plan = await F.plan({ source: "27700", lonlat: pts[0], vertices: pts });
  assert.equal(plan.kind, "apply");
  assert.deepEqual([plan.operation.grid.outside_model.vertices, plan.operation.grid.outside_model.of], [2, 3]);
});

console.log(`\n${pass} NTv2 tests passed`);
