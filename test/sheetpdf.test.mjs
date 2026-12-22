// The georeferenced PDF's numbers (js/sheetpdf.js) and the grid's-own-datum positions they rest on
// (js/presentation.js ownGeographic). The corner points are checked against pyproj (an independent implementation:
// the values below are pyproj 3.8's, EPSG:<grid> to its own geographic CRS, 22 Dec 2026). The whole file is read back
// by GDAL in scripts/geopdf-check.py and scripts/browser-sheet.mjs; here, no GDAL and no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frameBox } from "../js/mapsheet.js";
import { ownGeographic, definitionOf } from "../js/presentation.js";
import { geoOf, sheetsPdf, PT_PER_MM } from "../js/sheetpdf.js";
import * as lib from "../js/vendor/pdf-lib.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const grids = JSON.parse(readFileSync(new URL("../catalogue/grids.json", import.meta.url), "utf8"));
const { proj4 } = await import("../js/vendor/fileread.js");
const plan = (code, ground) => ({ paper: "A3", frame: frameBox("A3"), ground, pc: { code } });
// 1 mm on the ground is about 1e-8 of a degree.
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 2e-8, `${what}: ${a} against pyproj's ${b}`);

// [grid, E, N, latitude, longitude on the grid's own datum] from pyproj.
const PYPROJ = [
  [27700, 291262.5, 836537.5, 57.40641834987717, -3.810056376109225],
  [27700, 298737.5, 843462.5, 57.4703289646006, -3.6885531467804777],
  [28992, 84262.5, 451537.5, 52.04860731974794, 4.356289928387333],
  [7855, 625050.0, 5786150.0, -38.06377294270085, 148.42550277413707],
];

await test("a grid position on the grid's own datum agrees with pyproj to a millimetre", async () => {
  for (const [code, e, nn, lat, lon] of PYPROJ) {
    const own = await ownGeographic(code, grids, proj4);
    const [gotLon, gotLat] = own.inverse([e, nn]);
    near(gotLat, lat, `EPSG:${code} latitude`); near(gotLon, lon, `EPSG:${code} longitude`);
    assert.equal(own.base, definitionOf(code, grids).base);
  }
  await assert.rejects(() => ownGeographic(3857, grids, proj4), /isn't a grid/);
});

await test("the frame on the page and on the ground, corner for corner", async () => {
  const own = await ownGeographic(27700, grids, proj4);
  const g = geoOf(plan(27700, { e0: 291262.5, e1: 298737.5, n0: 836537.5, n1: 843462.5 }), own);
  assert.equal(g.epsg, 27700);
  assert.equal(g.base, 4277, "the corner points' datum is OSGB36, not WGS 84");
  // A3 landscape; the frame is 18 mm in and 8 mm down, 299 by 277 mm. PDF space starts at the bottom left.
  assert.deepEqual(g.page_pt.map((v) => +v.toFixed(3)), [+(420 * PT_PER_MM).toFixed(3), +(297 * PT_PER_MM).toFixed(3)]);
  assert.deepEqual(g.bbox.map((v) => +(v / PT_PER_MM).toFixed(6)), [18, 12, 317, 289]);
  assert.deepEqual(g.lpts, [0, 0, 0, 1, 1, 1, 1, 0]);
  assert.deepEqual(g.corners, [[291262.5, 836537.5], [291262.5, 843462.5], [298737.5, 843462.5], [298737.5, 836537.5]]);
  // Latitude first, then longitude, lower left first, as the format has it.
  near(g.gpts[0], 57.40641834987717, "lower left latitude"); near(g.gpts[1], -3.810056376109225, "lower left longitude");
  near(g.gpts[4], 57.4703289646006, "upper right latitude"); near(g.gpts[5], -3.6885531467804777, "upper right longitude");
  assert.ok(g.gpts[2] > g.gpts[0] && g.gpts[6] < g.gpts[4], "upper left is north of lower left; lower right south of upper right");
});

await test("a sheet without its CRS, or asked for in another grid, is refused", async () => {
  const own = await ownGeographic(27700, grids, proj4);
  const G = { e0: 0, e1: 1000, n0: 0, n1: 1000 };
  assert.throws(() => geoOf({ paper: "A3", frame: frameBox("A3"), ground: G, pc: null }, own), /presentation CRS/);
  assert.throws(() => geoOf(plan(28992, G), own), /EPSG:28992.*EPSG:27700/);
  assert.throws(() => geoOf(plan(27700, { ...G, e1: NaN }), own), /no position/);
});

await test("the PDF holds one georeferenced viewport per page, by EPSG code", async () => {
  const own = await ownGeographic(27700, grids, proj4);
  const geo = geoOf(plan(27700, { e0: 291262.5, e1: 298737.5, n0: 836537.5, n1: 843462.5 }), own);
  // The smallest JPEG pdf-lib will take: a 1 by 1 picture.
  const jpeg = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="), (c) => c.charCodeAt(0));
  const bytes = await sheetsPdf([{ jpeg, geo, title: "One" }, { jpeg, geo, title: "Two" }], { lib, title: "t", made: new Date("2026-12-22T00:00:00Z") });
  const doc = await lib.PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 2);
  for (const page of doc.getPages()) {
    const vp = page.node.lookup(lib.PDFName.of("VP")).lookup(0);
    const m = vp.lookup(lib.PDFName.of("Measure"));
    assert.equal(String(m.lookup(lib.PDFName.of("Subtype"))), "/GEO");
    const gcs = m.lookup(lib.PDFName.of("GCS"));
    assert.equal(String(gcs.lookup(lib.PDFName.of("Type"))), "/PROJCS");
    assert.equal(gcs.lookup(lib.PDFName.of("EPSG")).asNumber(), 27700);
    const arr = (k, of = m) => of.lookup(lib.PDFName.of(k)).asArray().map((v) => v.asNumber());
    assert.deepEqual(arr("LPTS"), [0, 0, 0, 1, 1, 1, 1, 0]);
    arr("GPTS").forEach((v, i) => assert.ok(Math.abs(v - geo.gpts[i]) < 1e-9, "the corner points are written to better than a millimetre"));
    arr("BBox", vp).forEach((v, i) => assert.ok(Math.abs(v - geo.bbox[i]) < 1e-3));
    assert.deepEqual([page.getWidth(), page.getHeight()].map((v) => Math.round(v)), [1191, 842]);
  }
});

console.log(`${n} sheet PDF tests passed`);
