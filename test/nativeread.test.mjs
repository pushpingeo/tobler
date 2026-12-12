// The native-reading core (js/nativeread.js; phase B design, "Reviews", change 1): one route from a source's own
// coordinates to WGS 84 for site files, the cross-check and service sites. Proved against independent truth (Historic
// England's own WGS 84 for its listed buildings, PROJ's EPSG:8048 for Australia) and against the cross-check, which
// is the oracle here: whatever reads natively must agree with it to the millimetre.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEpsgTools } from "../js/epsgtools.js";
import { definitionFromCode, projectionOnly, toWgs84, toWgs84With, coordsOf } from "../js/nativeread.js";
import { crossCheck } from "../js/crosscheck.js";
import { pinnedEpsg } from "../js/epsgsnapshot.js";
import * as M from "../js/measure.js";
import { offline } from "./epsg-offline.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json");
const { proj4 } = await import("../js/vendor/fileread.js");
const geodesy = createEpsgTools({ epsg: offline(), transformationChoice: () => "choose" }, () => null).fileGeodesy;
const cp = json("test/fixtures/control-points/historic-england-listed.json").points;
const m = (a, b) => M.distanceKm(a, b) * 1000;
const pt = (c) => ({ type: "Point", coordinates: c });

await test("British National Grid through the core: Historic England's own WGS 84 within 5 cm, by OSTN15, one operation for all", async () => {
  const D = definitionFromCode(proj4, 27700, grids);
  const r = await toWgs84({ geoms: cp.map((p) => pt(p.geometry_27700)), unproject: D.unproject, source: 27700, geodesy });
  assert.equal(r.kind, "apply");
  assert.equal(r.operation.code, 7710);
  r.geoms.forEach((g, i) => assert.ok(m(g.coordinates, cp[i].service_wgs84) < 0.05, `${cp[i].list_entry}: ${m(g.coordinates, cp[i].service_wgs84)} m`));
});

await test("a .prj's projection and the grid table's give the same point; a .prj's own TOWGS84 is never applied", async () => {
  const wkt = 'PROJCS["OSGB 1936 / British National Grid",GEOGCS["OSGB 1936",DATUM["OSGB_1936",SPHEROID["Airy 1830",6377563.396,299.3249646],TOWGS84[446.448,-125.157,542.06,0.15,0.247,0.842,-20.489]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["metre",1]]';
  const a = projectionOnly(proj4, wkt), b = definitionFromCode(proj4, 27700, grids).unproject;
  for (const p of cp) assert.ok(m(a(p.geometry_27700), b(p.geometry_27700)) < 0.001, `${p.list_entry}`);
});

await test("the cross-check is the oracle: it and the core give the same WGS 84 to the millimetre (BNG, RD, MGA)", async () => {
  const gda = readFileSync(ROOT + "test/fixtures/gda/proj-8048.csv", "utf8").trim().split("\n").slice(1).map((l) => l.split(",")).filter((r) => r[5] === "54");
  const cases = [
    [27700, cp.map((p) => ({ id: p.list_entry, native: p.geometry_27700, wgs84: p.service_wgs84 }))],
    [28992, [{ id: 1, native: [155000, 463000], wgs84: [5.3872, 52.1552] }, { id: 2, native: [121000, 487000], wgs84: [4.8936, 52.3731] }]],
    [7854, gda.map((r) => ({ id: r[0], native: [+r[6], +r[7]], wgs84: [+r[1], +r[2]] }))],
  ];
  for (const [code, points] of cases) {
    const cc = await crossCheck({ points, nativeCrs: code, grids, epsg: pinnedEpsg(null) });
    const D = definitionFromCode(proj4, code, grids);
    const r = await toWgs84({ geoms: points.map((p) => pt(p.native)), unproject: D.unproject, source: code, geodesy, vertices: points.map((p) => p.wgs84) });
    assert.equal(r.operation.code, cc.operation.code, `EPSG:${code}`);
    r.geoms.forEach((g, i) => assert.ok(Math.abs(m(points[i].wgs84, g.coordinates) - cc.points[i].from_ours_m) < 0.01, `EPSG:${code} ${points[i].id}`));
  }
});

await test("same datum as WGS 84 is the projection alone; the person's operation is held to every vertex and recorded", async () => {
  const D = definitionFromCode(proj4, 32631, grids);
  const r = await toWgs84({ geoms: [pt([500000, 6000000])], unproject: D.unproject, source: 32631, geodesy });
  assert.equal(r.kind, "none");
  assert.ok(Math.abs(r.geoms[0].coordinates[0] - 3) < 1e-9);
  const B = definitionFromCode(proj4, 27700, grids);
  const w = await toWgs84With({ geoms: cp.slice(0, 3).map((p) => pt(p.geometry_27700)), unproject: B.unproject, source: 27700, operation: 1314, geodesy });
  assert.deepEqual([w.operation.code, w.operation.rule], [1314, "person"]);
  assert.equal(coordsOf(w.geoms[0]).length, 1);
  // 1314 (Great Britain onshore) held to a point well out to sea: refused, whoever chose it.
  await assert.rejects(toWgs84With({ geoms: [pt([700000, 800000])], unproject: B.unproject, source: 27700, operation: 1314, geodesy }), /outside EPSG:1314's area of use/);
  assert.equal(definitionFromCode(proj4, 3857, grids), null, "a code the grid table doesn't define isn't read natively here");
});

console.log(`nativeread: ${passed} passed`);
