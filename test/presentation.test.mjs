// The presentation CRS (invariant 10) and the geodetic checks: which grid a site gets, on real outlines; the record;
// the projector every output uses, against control points with published coordinates in both systems; and the
// cross-check of a service's WGS 84 against Tobler's transformation of its native coordinates.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../js/reference.js";
import { chooseRegion, presentationCrs, projectorFor, presentationLine, operationHow, utmZone, samplePoints, ellipsoidalOf } from "../js/presentation.js";
import { crossCheck, nativeDefinition, servicePairs } from "../js/crosscheck.js";
import { gridRefToEN, osgbToLatLon } from "../js/coords.js";
import { pinnedEpsg } from "../js/epsgsnapshot.js";
import { editedCopy } from "./epsg-offline.mjs";
const V = JSON.parse(readFileSync(new URL("../data/ref/epsg/index.json", import.meta.url), "utf8")).version;

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json");
const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
const layers = { "uk-areas": await ref.get("uk-areas"), countries: await ref.get("countries") };
const pt = (lon, lat) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lon, lat] } });
const sq = (w, s, e, n) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const region = (f) => { const c = chooseRegion(f, { grids, layers }); return c.grid ? `${c.grid.id} ${c.crs.code}` : `utm ${c.utm.code}`; };

// ---- the registry for these tests: Tobler's pinned copy (data/ref/epsg/, offline), so every grid and operation here
// is the registry's real record. baseOf and coordSys alter one record to stand in for a registry that says something
// else (a wrong base CRS, axes in feet). The live registry is read in scripts/presentation-check.mjs (an Action).
function testEpsg({ baseOf = {}, coordSys = {} } = {}) {
  const altered = Object.keys(baseOf).length || Object.keys(coordSys).length;
  const copy = pinnedEpsg(null, altered ? { load: editedCopy((r) => {
    for (const [c, b] of Object.entries(baseOf)) r[`ProjectedCoordRefSystem/${c}`] = { ...r[`ProjectedCoordRefSystem/${c}`], BaseCoordRefSystem: { Code: b, Name: r[`CoordRefSystem/${b}`]?.Name || `EPSG:${b}` } };
    for (const [c, cs] of Object.entries(coordSys)) { const x = { ...r[`CoordRefSystem/${c}`] }; if (cs) x.CoordSys = cs; else delete x.CoordSys; r[`CoordRefSystem/${c}`] = x; }
  }) } : {});
  const calls = [];
  const f = Object.assign(async (q) => { calls.push(q.path); return copy(q); }, { pinned: false });
  f.calls = calls;
  return f;
}

// ---- a line site (fault 45, 4 Dec night: turf.along wasn't bundled, so a line got no presentation CRS) ----------
await test("grids: a line site is sampled along its length and gets its region's grid", () => {
  const cable = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[-3.6, 55.9], [-3.4, 55.95], [-3.2, 55.97]] } };
  const pts = samplePoints(cable);
  assert.equal(pts.length, 31);
  assert.deepEqual(pts[0], [-3.6, 55.9]);
  assert.ok(Math.abs(pts.at(-1)[0] + 3.2) < 1e-9 && Math.abs(pts.at(-1)[1] - 55.97) < 1e-9);
  assert.match(region(cable), /27700/);
  // A diagonal sliver is too thin for the 30 × 30 grid: it stands as its vertices and its centre (turf.coordAll).
  const sliver = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.6, 55.9], [-3.2, 55.97], [-3.2, 55.9701], [-3.6, 55.9]]] } };
  assert.equal(samplePoints(sliver).length, 5);
});

// ---- which grid, on real outlines -------------------------------------------------------------------------------
await test("grids: a site gets its region's standard grid, on real outlines", () => {
  const culham = json("test/fixtures/gate/culham-site.geojson").features[0];
  assert.equal(region(culham), "great-britain 27700");
  assert.equal(region(pt(-3.6, 55.98)), "great-britain 27700"); // Linlithgow
  assert.equal(region(pt(-4.06, 52.41)), "great-britain 27700"); // Aberystwyth
  assert.equal(region(pt(-5.93, 54.6)), "northern-ireland 2157"); // Belfast
  assert.equal(region(pt(4.9, 52.37)), "netherlands 28992"); // Amsterdam
  assert.equal(region(pt(151.2, -33.87)), "australia 7856"); // Sydney, MGA zone 56
  assert.equal(region(pt(115.86, -31.95)), "australia 7850"); // Perth, MGA zone 50
  assert.equal(region(pt(147.3, -42.88)), "australia 7855"); // Hobart, Tasmania
});

await test("grids: elsewhere WGS 84 / UTM, zone holding the site, with Norway's and Svalbard's exceptions", () => {
  assert.equal(region(pt(4.35, 50.85)), "utm 32631"); // Brussels
  assert.equal(region(pt(-6.26, 53.35)), "utm 32629"); // Dublin: the Republic has no row yet
  assert.equal(region(pt(113.99, 4.4)), "utm 32649"); // Miri, just west of 114° E
  assert.equal(region(pt(18.42, -33.92)), "utm 32734"); // Cape Town
  assert.equal(region(pt(5.32, 60.39)), "utm 32632"); // Bergen: zone 32, not 31
  assert.equal(utmZone([15.6, 78.2]), 33); // Longyearbyen
  assert.equal(utmZone([8.9, 78]), 31);
  assert.equal(region(pt(2, 56.5)), "utm 32631"); // the central North Sea: at sea, not the UK's grid
  // Across a zone line: the zone holding most of the site (France, 0.3° west of the 0° line and 0.1° east of it).
  assert.equal(region(sq(-0.3, 47, 0.1, 47.1)), "utm 32630");
});

await test("grids: a site across a border takes the region holding most of it, against other countries too", () => {
  // Across England and Scotland (Gretna): one grid either side.
  assert.equal(region(sq(-3.1, 54.97, -3.0, 55.03)), "great-britain 27700");
  // Mostly Belgium (88%), the rest in the Netherlands: UTM, not RD New. And the other way round near Maastricht.
  const be = chooseRegion(sq(4.6, 51.2, 5.0, 51.47), { grids, layers });
  assert.equal(be.grid, null);
  assert.match(be.why, /^Most of the site is in Belgium/);
  const nl = chooseRegion(sq(5.65, 50.8, 5.85, 51.05), { grids, layers });
  assert.equal(nl.crs.code, 28992);
  assert.match(nl.why, /^70% of the site is in the Netherlands/);
});

await test("grids: at sea, a grid only within the outlines' accuracy of its region", () => {
  // The most easterly vertex of England's outline (Lowestoft), moved out to sea.
  const eng = layers["uk-areas"].features.find((f) => f.properties.name === "England");
  const ring = eng.geometry.coordinates.flat(eng.geometry.type === "Polygon" ? 1 : 2);
  const east = ring.reduce((a, b) => (b[0] > a[0] ? b : a));
  const near = chooseRegion(pt(east[0] + 0.006, east[1]), { grids, layers });
  assert.equal(near.grid?.id, "great-britain", near.why);
  assert.match(near.why, /touches no land outline/);
  assert.equal(region(pt(east[0] + 0.05, east[1])), "utm 32631"); // about 3.5 km out
});

// ---- the record --------------------------------------------------------------------------------------------------
await test("record: Great Britain is British National Grid, reached by the registry's choice (EPSG:7710, OSTN15, reversed)", async () => {
  const pc = await presentationCrs({ feature: pt(-1.25, 51.65), ref, grids, epsg: testEpsg() });
  assert.equal(pc.code, 27700);
  assert.equal(pc.kind, "national grid");
  assert.equal(pc.name, "OSGB36 / British National Grid");
  assert.equal(pc.region, "Great Britain");
  assert.equal(pc.operation.kind, "transformation");
  assert.equal(pc.operation.code, 7710); // OSTN15, from the grid Tobler holds
  assert.equal(pc.operation.direction, "reverse");
  assert.equal(pc.operation.reversal, "iterated to 1e-10°");
  assert.equal(pc.accuracy_m, 1);
  assert.equal(pc.operation.grid.file, "OSTN15_NTv2_OSGBtoETRS.gsb");
  assert.ok(pc.operation.grid.tiles.length >= 4 && pc.operation.grid.tiles.length <= 20, `${pc.operation.grid.tiles.length} tiles around the site`);
  assert.equal(pc.operation.epsg_version, V.name);
  assert.equal(pc.registry_checked, true);
  assert.ok(!/towgs84/.test(JSON.stringify(pc)), "no datum shift in the record");
  assert.equal(pc.operation.rule, "ranked");
  assert.equal(pc.operation.grid.outside_model, undefined, "Oxfordshire is inside OS's own OSTN15 grid");
  assert.equal(presentationLine(pc), "OSGB36 / British National Grid (EPSG:27700), reached from WGS 84 by OSGB36 to WGS 84 (9) (EPSG:7710, run in reverse, about 1 m). Chosen from the EPSG registry's operations for the site's area, by area of use and then stated accuracy.");
});

await test("the operation's words: practice, the person, the site's own operation, a Helmert near its area; old records say nothing more", () => {
  const op = { kind: "transformation", name: "ED50 to WGS 84 (14)", epsg: "EPSG:1311", accuracy_m: 4, direction: "forward" };
  assert.equal(operationHow({ ...op, rule: "practice", practice: "ed50-uk-offshore (geodesy practice 2026-12-12)" }), "Chosen by Tobler's geodesy practice for this area (ed50-uk-offshore (geodesy practice 2026-12-12)).");
  assert.equal(operationHow({ ...op, rule: "person" }), "Chosen by you.");
  assert.equal(operationHow({ ...op, rule: "site" }), "The same operation the site's own file was brought in with.");
  assert.equal(operationHow({ ...op, rule: "ranked", vertices_outside: 3, max_outside_km: 2.34, margin_km: 10 }),
    "Chosen from the EPSG registry's operations for the site's area, by area of use and then stated accuracy. 3 site points lie up to 2.3 km beyond its area of use; a Helmert changes smoothly there, so it is applied up to 10 km beyond.");
  assert.equal(operationHow({ ...op, rule: "ranked", vertices_outside: 1, max_outside_km: 0.2, margin_km: 1 }).split(". ")[1], "1 site point lies up to 200 m beyond its area of use; a Helmert changes smoothly there, so it is applied up to 1 km beyond.");
  assert.equal(operationHow(op), "", "a record from before 12 Dec has no rule");
  assert.equal(operationHow({ kind: "conversion" }), "");
});

await test("record: Northern Ireland, the Netherlands and Australia take their grids; elsewhere UTM, named by the registry", async () => {
  const at = async (f) => presentationCrs({ feature: f, ref, grids, epsg: testEpsg() });
  const ni = await at(pt(-5.93, 54.6));
  assert.deepEqual([ni.code, ni.operation.code, ni.accuracy_m], [2157, 1678, 1]);
  const nl = await at(pt(4.9, 52.37));
  // 4833 (1.5 m, current), not 15934 (1 m, superseded by 4833): R5, current before superseded.
  assert.deepEqual([nl.code, nl.base.code, nl.operation.code], [28992, 4289, 4833]);
  const au = await at(pt(151.2, -33.87));
  // GDA2020 taken as WGS 84 by practice (gda2020-as-wgs84, 12 Dec): the null 8450, not 9690 (8048's parameters).
  assert.deepEqual([au.code, au.zone, au.operation.code, au.operation.rule, au.accuracy_m], [7856, 56, 8450, "practice", 3]);
  const be = await at(pt(4.35, 50.85));
  assert.deepEqual([be.kind, be.code, be.name, be.accuracy_m, be.registry_checked], ["utm", 32631, "WGS 84 / UTM zone 31N", 0, true]);
  assert.equal(be.operation.kind, "conversion");
  assert.match(presentationLine(be), /a conversion from WGS 84 on one datum/);
});

await test("record: no live registry still reaches the grid (the pinned copy); a table that disagrees with the registry falls back to UTM and says why", async () => {
  const none = await presentationCrs({ feature: pt(-1.25, 51.65), ref, grids, epsg: null });
  assert.deepEqual([none.code, none.operation.code], [27700, 7710]);
  const wrong = await presentationCrs({ feature: pt(4.9, 52.37), ref, grids, epsg: testEpsg({ baseOf: { 28992: 4173 } }) });
  assert.equal(wrong.kind, "utm");
  assert.match(wrong.fallback_from.reason, /base CRS in the registry is EPSG:4173, not EPSG:4289/);
  const broken = await presentationCrs({ feature: pt(-1.25, 51.65), ref, grids, epsg: async () => { throw new Error("EPSG answered 503"); } });
  assert.deepEqual([broken.code, broken.operation.code], [27700, 7710], "the live registry down doesn't matter for a market grid");
});

await test("record: the same operation out as in: a site that came in by EPSG:1196 shows its outputs by 1196, reversed", async () => {
  const { createEpsgTools } = await import("../js/epsgtools.js");
  const fg = createEpsgTools({ epsg: null }, () => null).fileGeodesy;
  const picked = await fg.useOperation({ source: 27700, operation: 1196 }); // the person chose England's 10 m one
  const origin = { method: "file", crs: { epsg: 27700, transformation: picked.operation } };
  const pc = await presentationCrs({ feature: pt(-0.13, 51.51), origin, ref, grids, epsg: testEpsg() });
  assert.deepEqual([pc.code, pc.operation.code, pc.operation.direction, pc.operation.rule], [27700, 1196, "reverse", "site"]);
  assert.equal(pc.accuracy_m, 10);
  // A site whose operation runs to another base (or an old record without one) gets the ranked choice.
  const old = await presentationCrs({ feature: pt(-0.13, 51.51), origin: { crs: { transformation: { code: 1196 } } }, ref, grids, epsg: testEpsg() });
  assert.deepEqual([old.operation.code, old.operation.rule], [7710, "ranked"]);
  assert.match(pc.frame.wgs84, /about 2 m/);
});

// Paisley R1 (5 Dec): the transformation search failed mid-run and the run said "No transformation in the registry
// covers this place", in Scotland. A failed search is not checked, never none (invariant 4); one retry first.
await test("record: a transformation search that fails once is retried; one that keeps failing says so, never 'none covers'", async () => {
  const flaky = (failures) => {
    const real = testEpsg();
    let left = failures;
    return Object.assign(async (q) => { if (q.path === "Transformation/crs" && left-- > 0) throw new Error("EPSG answered 502"); return real(q); }, { pinned: false });
  };
  const once = await presentationCrs({ feature: pt(-4.43, 55.85), ref, grids, epsg: flaky(1) }); // Paisley
  assert.deepEqual([once.code, once.operation.code], [27700, 7710]);
  const down = await presentationCrs({ feature: pt(-4.43, 55.85), ref, grids, epsg: flaky(Infinity) });
  assert.equal(down.kind, "utm");
  assert.match(down.fallback_from.reason, /registry couldn't be read.*didn't answer/);
  assert.doesNotMatch(down.why, /covers this place/);
  // Every record behind the search failing is the same: not checked.
  const real = testEpsg();
  const noDetails = await presentationCrs({ feature: pt(-4.43, 55.85), ref, grids, epsg: Object.assign(async (q) => { if (/^Transformation\/\d+$/.test(q.path)) throw new Error("EPSG answered 502"); return real(q); }, { pinned: false }) });
  assert.match(noDetails.fallback_from.reason, /didn't answer for any of the/);
});

// ---- control points: Historic England's listed buildings, both coordinate pairs -----------------------------------
const cp = json("test/fixtures/control-points/historic-england-listed.json");
// A "site" holding every control point, so the run's grid tiles (OSTN15 is loaded only around a site) reach them all.
const cpSite = { type: "Feature", properties: {}, geometry: { type: "MultiPoint", coordinates: cp.points.map((p) => p.service_wgs84) } };
const gb = await presentationCrs({ feature: cpSite, ref, grids, epsg: testEpsg() });
const P = await projectorFor(gb, { grids, epsg: testEpsg() });
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((b[1] * Math.PI) / 180), (a[1] - b[1]) * 110574);
// EPSG:7710 (OSTN15) is stated as about 1 m (the ETRS89 = WGS 84 assumption); the service's own transformation is
// probably OSTN15 too. Two and a half times the stated accuracy, as the cross-check's "agree". (With 1314, the 2 m
// Helmert, the far south-west was 3.8 m out.)
const TOL = 2.5 * gb.accuracy_m;

await test("control points: the fixture's three British National Grid forms agree (fields, grid reference, geometry)", () => {
  for (const p of cp.points) {
    const m = p.ngr.replace(/\s+/g, "").match(/^([A-Z]{2})(\d+)$/);
    const g = gridRefToEN(m[1], m[2]);
    assert.ok(Math.hypot(g.e - p.easting, g.n - p.northing) <= 1, `${p.list_entry}: NGR ${p.ngr} vs fields`);
    assert.ok(Math.hypot(p.geometry_27700[0] - p.easting, p.geometry_27700[1] - p.northing) <= 1, `${p.list_entry}: geometry vs fields`);
  }
});

await test(`control points: Historic England's WGS 84 and ours agree within ${TOL} m both ways; with no shift they'd be 90 m and more apart`, () => {
  const fwd = [], inv = [];
  for (const p of cp.points) {
    const en = P.forward(p.service_wgs84);
    fwd.push(Math.hypot(en[0] - p.geometry_27700[0], en[1] - p.geometry_27700[1]));
    inv.push(metres(P.inverse(p.geometry_27700), p.service_wgs84));
    // The projection alone, read as WGS 84 (what a service that skipped the shift would give): about 100 m off.
    const raw = osgbToLatLon(p.geometry_27700[0], p.geometry_27700[1]);
    assert.ok(metres(raw, p.service_wgs84) > 80, `${p.list_entry}: the shift should matter here`);
  }
  console.log(`   forward: median ${fwd.sort((a, b) => a - b)[5].toFixed(2)} m, max ${Math.max(...fwd).toFixed(2)} m; inverse: max ${Math.max(...inv).toFixed(2)} m`);
  assert.ok(Math.max(...fwd) <= TOL, `forward ${Math.max(...fwd)} m`);
  // Historic England's service evidently uses OSTN15 too: with Tobler's OSTN15 the two agree to centimetres (with
  // the 2 m Helmert before 12 Dec they were up to 3.8 m apart).
  assert.ok(Math.max(...fwd) <= 0.05 && Math.max(...inv) <= 0.05, `OSTN15 against OSTN15: ${Math.max(...fwd)} m, ${Math.max(...inv)} m`);
  assert.ok(Math.max(...inv) <= TOL, `inverse ${Math.max(...inv)} m`);
});

await test("control points: outside the tiles a run loaded, a position is NaN, never a zero shift", async () => {
  const small = await presentationCrs({ feature: pt(-1.25, 51.65), ref, grids, epsg: testEpsg() });
  const Q = await projectorFor(small, { grids, epsg: testEpsg() });
  assert.ok(Q.forward([-1.25, 51.65]).every(Number.isFinite));
  assert.ok(Q.forward([-4.5, 58.5]).every(Number.isNaN), "northern Scotland is beyond Oxfordshire's tiles");
  // The locator inset (the whole country at about 1:5,000,000) still places it, to within tens of metres of the full
  // grid (geodesist's review: with no fallback every GB sheet's locator was NaN).
  const north = await projectorFor(await presentationCrs({ feature: pt(-4.5, 58.5), ref, grids, epsg: testEpsg() }), { grids, epsg: testEpsg() });
  const loc = Q.forwardLocator([-4.5, 58.5]), full = north.forward([-4.5, 58.5]);
  assert.ok(loc.every(Number.isFinite) && Math.hypot(loc[0] - full[0], loc[1] - full[1]) < 50, `${loc} vs ${full}`);
  assert.ok(small.operation.grid.tiles.length <= 30, `${small.operation.grid.tiles.length} tiles for a site's outputs`);
});

await test("control points: round trips return the start point, and our projection matches coords.js's own", async () => {
  for (const p of cp.points) {
    const back = P.forward(P.inverse(p.geometry_27700));
    assert.ok(Math.hypot(back[0] - p.geometry_27700[0], back[1] - p.geometry_27700[1]) < 0.01, `${p.list_entry} round trip`);
  }
  // Two implementations of the same projection (proj4 through the grid table; coords.js's own formulae): to a millimetre.
  const def = nativeDefinition(27700, grids);
  const { proj4 } = await import("../js/vendor/fileread.js");
  const pj = proj4(ellipsoidalOf(def.projection), def.projection);
  for (const p of cp.points) {
    const a = osgbToLatLon(p.easting, p.northing), b = pj.inverse([p.easting, p.northing]);
    assert.ok(metres(a, b) < 0.001, `${p.list_entry}: ${metres(a, b)} m between the two`);
  }
});

// ---- the cross-check --------------------------------------------------------------------------------------------
await test("cross-check: Historic England's WGS 84 agrees with ours; a skipped shift and a wrong CRS are told apart", async () => {
  const pts = cp.points.map((p) => ({ id: p.list_entry, native: p.geometry_27700, wgs84: p.service_wgs84 }));
  const ok = await crossCheck({ points: pts, nativeCrs: 27700, grids, epsg: testEpsg() });
  assert.equal(ok.verdict, "agree", ok.what);
  assert.equal(ok.operation.code, 7710);
  assert.ok(ok.max_m <= TOL);
  // A service that skipped the OSGB36 shift: its "WGS 84" is the OSGB36 latitude and longitude.
  const skipped = pts.map((p) => ({ ...p, wgs84: osgbToLatLon(p.native[0], p.native[1]) }));
  const bad = await crossCheck({ points: skipped, nativeCrs: 27700, grids, epsg: testEpsg() });
  assert.equal(bad.verdict, "service skipped the datum shift", bad.what);
  assert.ok(bad.median_m > 80);
  // Everything 1 km east: neither reading explains it.
  const off = await crossCheck({ points: pts.map((p) => ({ ...p, wgs84: [p.wgs84[0] + 0.014, p.wgs84[1]] })), nativeCrs: 27700, grids, epsg: testEpsg() });
  assert.equal(off.verdict, "disagree");
  assert.match((await crossCheck({ points: pts, nativeCrs: 3857, grids, epsg: testEpsg() })).error, /can't be cross-checked/);
});

await test("cross-check: servicePairs reads the same features twice from an ArcGIS layer and pairs them by object id", async () => {
  const p0 = cp.points[0], p1 = cp.points[1];
  const fetchFn = async (url) => {
    const u = new URL(url);
    const body = !/\/query$/.test(u.pathname) ? { name: "Listed Building points", objectIdField: "OBJECTID", extent: { spatialReference: { wkid: 27700, latestWkid: 27700 } } }
      : u.searchParams.get("outSR") === "4326"
        ? { features: [{ attributes: { OBJECTID: 2 }, geometry: { points: [p1.service_wgs84] } }, { attributes: { OBJECTID: 1 }, geometry: { points: [p0.service_wgs84] } }] }
        : { features: [{ attributes: { OBJECTID: 1 }, geometry: { points: [p0.geometry_27700] } }, { attributes: { OBJECTID: 2 }, geometry: { points: [p1.geometry_27700] } }] };
    return { json: async () => body };
  };
  const got = await servicePairs({ url: "https://example.arcgis.com/x/FeatureServer/0", n: 2, fetchFn });
  assert.equal(got.native_crs, 27700);
  assert.deepEqual(got.points.map((p) => [p.id, p.native, p.wgs84]), [[1, p0.geometry_27700, p0.service_wgs84], [2, p1.geometry_27700, p1.service_wgs84]]);
});

console.log(`${passed} presentation tests passed`);
