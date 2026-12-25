// Site boundaries from the person's own files (js/fileimport.js). Fixtures: test/fixtures/import (make.py builds them).
import { siteAccuracy } from "../js/relation.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import { proj4 } from "../js/vendor/fileread.js";
import { readFiles, placesFromFile, fileSummary, fileOriginText, converterFor, resolveLayer, epsgFromPrj } from "../js/fileimport.js";
import { createEpsgTools } from "../js/epsgtools.js";
import { offline, onlyUnheldGrid } from "./epsg-offline.mjs";
// Independent reference for British National Grid → WGS84 (proj4 with the OSGB36 Helmert parameters of EPSG:1314).
// And for OSTN15 (EPSG:7710, the grid Tobler holds): PROJ's NTv2 code on PROJ's conversion of OS's file, at the
// Linlithgow test corner E 300200, N 677400 (pyproj 3.8, PROJ 9.8.1; as in scripts/ostn15-proj-fixtures.py).
const OSTN15_CORNER = [-3.60092768380, 55.97916624734];
const osgbToWgs84 = (e, n) => proj4("+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m", "WGS84", [e, n]);
import { placeRole } from "../js/siterole.js";
import * as R from "../js/reference.js";
import { createPlaceTools, projectSummary } from "../js/placetools.js";
import * as M from "../js/measure.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const DIR = new URL("./fixtures/import/", import.meta.url);
const file = (name, as = name) => ({ name: as, bytes: new Uint8Array(readFileSync(new URL(name, DIR))) });
const shp = (stem, exts = ["shp", "shx", "dbf", "prj"], folder = "") => exts.map((e) => { try { return file(`${stem}.${e}`, `${folder}${stem}.${e}`); } catch { return null; } }).filter(Boolean);
const metres = ([lon1, lat1], [lon2, lat2]) => M.distanceKm([lon1, lat1], [lon2, lat2]) * 1000;

await test("a shapefile dropped as its files: British National Grid read from the .prj and shifted to WGS84", async () => {
  const f = await readFiles(shp("redline"));
  assert.equal(f.features.length, 1);
  const [feat] = f.features;
  assert.equal(feat.kind, "polygon");
  assert.equal(feat.label, "Linlithgow test site");
  assert.ok(Math.abs(feat.size.area_ha - 4) < 0.05, `area ${feat.size.area_ha}`);
  // Same corner as Tobler's own OSGB36 maths (coords.js, Helmert), so the datum shift was applied, not skipped (~100 m).
  const corner = feat.geometry.coordinates[0][0];
  assert.ok(metres(corner, OSTN15_CORNER) < 0.001, `corner ${corner}`);
  assert.match(f.layers[0].crs.how, /EPSG:7710/, "the registry's transformation (OSTN15), not the .prj's own shift");
});

await test("a zip with a folder inside and Mac junk reads the same", async () => {
  const f = await readFiles([file("redline.zip")]);
  assert.equal(f.features.length, 1);
  assert.equal(f.skipped.length, 0);
  assert.equal(f.features[0].label, "Linlithgow test site");
});

await test("no .prj: British National Grid is guessed from the numbers, and the guess is said", async () => {
  const f = await readFiles(shp("areas", ["shp", "dbf"]));
  assert.deepEqual(f.features.map((x) => x.label), ["Area A", "Area B", "Area C"]);
  assert.equal(f.layers[0].crs.guessed, true);
  assert.match(f.layers[0].crs.how, /assumed/);
});

await test("a .dbf alone, or a .prj alone, is explained rather than silently ignored", async () => {
  const f = await readFiles([file("areas.dbf")]);
  assert.equal(f.features.length, 0);
  assert.match(f.skipped[0], /no matching \.shp/);
  const g = await readFiles([file("redline.prj")]);
  assert.match(g.skipped[0], /only its \.prj arrived/);
});

await test("ED50 / UTM 31N offshore: the registry's 1311, by Tobler's practice for the sector, with Tobler's own transform maths", async () => {
  const f = await readFiles(shp("block_ed50"));
  const corner = f.features[0].geometry.coordinates[0][0];
  // Independent check: proj4 with 1311's seven parameters written as a towgs84 string.
  const ref = proj4("+proj=utm +zone=31 +ellps=intl +towgs84=-89.5,-93.8,-123.1,0,0,-0.156,1.2 +units=m", "WGS84", [500000, 6200000]);
  assert.ok(metres(corner, ref) < 0.5, `ED50 corner ${corner} vs ${ref}`);
  const unshifted = proj4("+proj=utm +zone=31 +ellps=intl +units=m", "+proj=longlat +ellps=intl", [500000, 6200000]);
  assert.ok(metres(corner, unshifted) > 50, "the shift was applied");
  assert.equal(f.layers[0].crs.transformation.code, 1311);
  assert.equal(f.layers[0].crs.transformation.rule, "practice");
});

await test("an unrecognised datum is converted but flagged, never passed off as exact", () => {
  const wkt = 'PROJCS["Odd",GEOGCS["GCS_Odd",DATUM["D_Odd",SPHEROID["Clarke_1880",6378249.145,293.465]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000],PARAMETER["False_Northing",0],PARAMETER["Central_Meridian",33],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0],UNIT["Meter",1]]';
  const c = converterFor(proj4, wkt);
  assert.equal(c.datum, "unknown");
  assert.match(c.how, /no datum shift was applied/);
});

await test("GeoJSON: WGS84 as it is; an old crs member naming EPSG:27700 is honoured", async () => {
  const w = await readFiles([file("evora.geojson")]);
  assert.equal(w.features[0].label, "Evora solar");
  assert.deepEqual(w.features[0].geometry.coordinates[0][0], [-7.98, 38.57]);
  const b = await readFiles([file("bng.geojson")]);
  assert.ok(metres(b.features[0].geometry.coordinates[0][0], OSTN15_CORNER) < 0.001);
  assert.match(b.layers[0].crs.name, /EPSG:27700/);
});

await test("one polygon becomes one footprint place, with the file in its provenance", async () => {
  const f = await readFiles(shp("redline"));
  const [p] = placesFromFile(f, {});
  assert.equal(p.name, "Linlithgow test site");
  assert.equal(p.origin.method, "file");
  assert.equal(p.origin.role, "footprint");
  assert.equal(placeRole(p.origin, p.feature.geometry).role, "footprint");
  assert.match(fileOriginText(p.origin), /from your file redline\.shp \("Linlithgow test site"\); converted from OSGB36 \/ British National Grid \(EPSG:27700\) to WGS 84 with EPSG:7710/);
});

await test("several picked: one site in parts, or separate sites", async () => {
  const f = await readFiles(shp("areas", ["shp", "dbf"]));
  const [one] = placesFromFile(f, { fids: ["F1", "F3"], combine: "parts", name: "North and south" });
  assert.equal(one.feature.geometry.type, "MultiPolygon");
  assert.equal(one.name, "North and south");
  assert.ok(Math.abs(M.areaKm2(one.feature) * 100 - 2) < 0.05);
  assert.match(one.origin.steps[0], /2 features joined/);
  const sep = placesFromFile(f, { fids: ["F1", "F2"], combine: "separate" });
  assert.deepEqual(sep.map((p) => p.name), ["Area A", "Area B"]);
  assert.throws(() => placesFromFile(f, { fids: ["F9"] }), /No feature F9/);
});

await test("points and lines need a width; with one they become an area of that width in metres", async () => {
  const f = await readFiles([...shp("cable"), ...shp("turbines")]);
  assert.deepEqual(f.features.map((x) => x.kind), ["line", "point", "point"]);
  assert.throws(() => placesFromFile(f, { fids: ["F1"] }), (e) => e.needs_width === true);
  const [corridor] = placesFromFile(f, { fids: ["F1"], buffer_m: 30 });
  assert.equal(corridor.origin.role, "area");
  assert.equal(corridor.origin.buffer_m, 30);
  // 1 km line, 30 m either side: about 60 m × 1 km plus round ends ≈ 6.3 ha.
  const ha = M.areaKm2(corridor.feature) * 100;
  assert.ok(ha > 6.1 && ha < 6.4, `corridor ${ha} ha`);
  const [thin] = placesFromFile(f, { fids: ["F1"], buffer_m: 1 });
  assert.ok(M.areaKm2(thin.feature) * 100 < 0.25);
  assert.throws(() => placesFromFile(f, { fids: ["F1"], buffer_m: 0.1 }), /between 0.5 m/);
});

await test("the analyst's view of a file has labels and sizes, never coordinates", async () => {
  const f = await readFiles(shp("areas", ["shp", "dbf"]));
  const s = fileSummary(f);
  assert.equal(s.contents, "3 polygons");
  assert.deepEqual(s.features.map((x) => x.fid), ["F1", "F2", "F3"]);
  assert.ok(!JSON.stringify(s).includes("coordinates\":[["));
});

await test("the analyst can pick in words: use_file_features makes accepted places and the file is forgotten", async () => {
  const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));
  let loaded = await readFiles([...shp("cable"), ...shp("areas", ["shp", "dbf"])]);
  const list = [];
  const host = {
    ref, headers: {}, places: () => list, findPlace: (n) => list.find((p) => p.name === n),
    addPlace({ feature, origin, name, status }) { const p = { name, feature, origin, status, edits: [] }; list.push(p); return p; },
    loadedFile: () => loaded, fileUsed: () => { loaded = null; },
  };
  const summary = await projectSummary(ref, [], null, null, [], loaded);
  assert.match(summary, /A file is loaded and waiting/);
  assert.match(summary, /"label":"Area B"/);
  const t = createPlaceTools(host);
  const ask = await t.exec("use_file_features", { features: ["F1"] });
  assert.equal(ask.needs_width, true); // a line with no width: ask, don't choose
  assert.equal(list.length, 0);
  const out = await t.exec("use_file_features", { features: ["F2", "F3"], combine: "separate" });
  assert.deepEqual(out.made.map((m) => m.place), ["Area A", "Area B"]);
  assert.equal(list[0].status, "accepted");
  assert.equal(loaded, null);
  assert.match(await projectSummary(ref, list, null), /from your file .*"Area A"/);
  await assert.rejects(() => t.exec("use_file_features", { features: ["F1"] }), /No file is waiting/);
});

// ---- the EPSG registry chooses the transformation (Rob, 23 Nov: one way of choosing, as for typed coordinates) ----
// The registry's real records, from Tobler's pinned copy (offline); gridOnly lists only OSTN15, as a grid Tobler
// doesn't hold.
const geodesyWith = (epsgSnapshot) => createEpsgTools({ epsg: offline(), transformationChoice: () => "choose", ...(epsgSnapshot ? { epsgSnapshot } : {}) }, () => null).fileGeodesy;
const gridOnly = onlyUnheldGrid(4277, 4326, 7710);
const geodesy = geodesyWith();

await test("a .prj's EPSG code: its own authority, or a well-known Esri name", () => {
  assert.equal(epsgFromPrj(readFileSync(new URL("redline.prj", DIR), "utf8")).code, 27700);
  assert.equal(epsgFromPrj(readFileSync(new URL("block_ed50.prj", DIR), "utf8")).code, 23031);
  assert.equal(epsgFromPrj(readFileSync(new URL("wgs_utm30.prj", DIR), "utf8")).code, 32630);
  assert.equal(epsgFromPrj('PROJCS["x",GEOGCS["y",AUTHORITY["EPSG","4277"]],AUTHORITY["EPSG","27700"]]').code, 27700);
  assert.equal(epsgFromPrj(readFileSync(new URL("odd_grid.prj", DIR), "utf8")), null);
});

await test("British National Grid: the registry picks EPSG:7710 (OSTN15, 1 m) for Linlithgow, from the grid Tobler holds", async () => {
  const f = await readFiles(shp("redline"), { geodesy });
  const crs = f.layers[0].crs;
  assert.equal(crs.transformation.code, 7710);
  assert.equal(crs.transformation.accuracy_m, 1);
  assert.match(crs.how, /EPSG:7710.*about 1 m.*EPSG registry/);
  assert.ok(metres(f.features[0].geometry.coordinates[0][0], OSTN15_CORNER) < 0.001);
  assert.equal(crs.transformation.grid.file, "OSTN15_NTv2_OSGBtoETRS.gsb");
  // OSTN15 and the 2 m Helmert differ here by about a metre, as their stated accuracies allow.
  const d = metres(f.features[0].geometry.coordinates[0][0], osgbToWgs84(300200, 677400));
  assert.ok(d > 0.1 && d < 3, `${d} m from 1314`);
  const [p] = placesFromFile(f, {});
  assert.equal(p.origin.crs.transformation.code, 7710);
});

await test("ED50 in the North Sea, with the page's geodesy: the registry's 1 m EPSG:1311, not the general 10 m shift", async () => {
  const f = await readFiles(shp("block_ed50"), { geodesy });
  assert.equal(f.layers[0].crs.transformation.code, 1311);
  const corner = f.features[0].geometry.coordinates[0][0];
  const ref = proj4("+proj=utm +zone=31 +ellps=intl +towgs84=-89.5,-93.8,-123.1,0,0,-0.156,1.2 +units=m", "WGS84", [500000, 6200000]);
  assert.ok(metres(corner, ref) < 0.5, `1311 corner ${corner} vs ${ref}`);
  const general = proj4("+proj=utm +zone=31 +ellps=intl +towgs84=-87,-98,-121 +units=m", "WGS84", [500000, 6200000]);
  assert.ok(metres(corner, general) > 1, `differs from the general 10 m shift, EPSG:1133 (${metres(corner, general)} m)`);
});

await test("WGS 84 / UTM needs no transformation; ETRS89 / UTM gets the registry's ETRS89 to WGS 84", async () => {
  const w = await readFiles(shp("wgs_utm30"), { geodesy });
  assert.match(w.layers[0].crs.how, /no datum transformation was needed/);
  assert.ok(metres(w.features[0].geometry.coordinates[0][0], proj4("+proj=utm +zone=30 +datum=WGS84", "WGS84", [400000, 6200000])) < 0.01);
  const e = await readFiles(shp("etrs_utm31"), { geodesy });
  assert.equal(e.layers[0].crs.transformation.code, 1149);
});

await test("only grid transformations cover the site: the layer waits for the person, and nothing can be used yet", async () => {
  let f = await readFiles(shp("redline"), { geodesy: geodesyWith(gridOnly) });
  const crs = f.layers[0].crs;
  assert.ok(crs.pending);
  assert.match(crs.pending.why, /grid file/);
  assert.match(crs.how, /needs a decision/);
  assert.equal(fileSummary(f).waiting_for_a_decision[0].layer, "redline");
  assert.throws(() => placesFromFile(f, {}), (e) => e.needs_decision === true);
  // The person says go ahead without a shift: converted, flagged, usable.
  const r = await resolveLayer(f, "redline", "none", { geodesy });
  assert.match(r.warning, /no datum shift/);
  assert.ok(metres(f.features[0].geometry.coordinates[0][0], osgbToWgs84(300200, 677400)) > 50, "unshifted is visibly off");
  assert.equal(placesFromFile(f, {})[0].origin.crs.chosen_by, "the person");
  // Or names another applicable transformation between the same CRSs.
  f = await readFiles(shp("redline"), { geodesy: geodesyWith(gridOnly) });
  await resolveLayer(f, "redline", "1314", { geodesy });
  assert.ok(metres(f.features[0].geometry.coordinates[0][0], osgbToWgs84(300200, 677400)) < 1);
  await assert.rejects(() => resolveLayer(f, "redline", "1314", { geodesy }), /doesn't need a decision/);
});

await test("a datum the registry can't be matched to waits for the person; so does one the registry can't be read for (no built-in shift)", async () => {
  const odd = await readFiles(shp("odd_grid"), { geodesy });
  assert.match(odd.layers[0].crs.pending.why, /couldn't be matched to an EPSG code/);
  const down = { ...geodesy, plan: async () => { throw new Error("EPSG answered 503"); } };
  const f = await readFiles(shp("redline"), { geodesy: down });
  assert.match(f.layers[0].crs.pending.why, /couldn't be read \(EPSG answered 503\)/);
  assert.match(f.layers[0].crs.how, /needs a decision.*no datum shift/);
  // Drawn unshifted, as the card says: about 100 m from the shifted position, never proj4's own or the .prj's shift.
  const off = metres(f.features[0].geometry.coordinates[0][0], osgbToWgs84(300200, 677400));
  assert.ok(off > 50 && off < 200, `${off} m from the shifted position`);
  // The person's pick is held to its area of use like any other choice (architect's review): England's 1196 for a
  // Linlithgow file is refused.
  await assert.rejects(() => resolveLayer(f, "redline", "1196", { geodesy }), /outside EPSG:1196's area of use/);
  assert.throws(() => placesFromFile(f, {}), (e) => e.needs_decision === true);
});

await test("the analyst settles a waiting layer with set_file_transformation", async () => {
  const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));
  const loaded = await readFiles(shp("redline"), { geodesy: geodesyWith(gridOnly) });
  const list = [];
  const host = { ref, headers: {}, places: () => list, findPlace: () => null, loadedFile: () => loaded,
    addPlace({ feature, origin, name, status }) { const p = { name, feature, origin, status, edits: [] }; list.push(p); return p; },
    resolveFileLayer: (layer, op) => resolveLayer(loaded, layer, op, { geodesy }) };
  const t = createPlaceTools(host);
  const early = await t.exec("use_file_features", { features: ["all"] });
  assert.equal(early.needs_decision, true);
  const out = await t.exec("set_file_transformation", { layer: "redline", operation: "1314" });
  assert.match(out.how, /EPSG:1314.*as you chose/);
  const made = await t.exec("use_file_features", { features: ["all"] });
  assert.equal(made.made.length, 1);
});

// ---- typed grid references go the same way (Rob, 23 Nov: move them to the registry path) ----
await test("a typed grid reference: converted with the registry's EPSG:7710 (OSTN15), never the unshifted position", async () => {
  const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));
  const toolsWith = (epsg, epsgSnapshot) => createPlaceTools({ ref, headers: {}, places: () => [], findPlace: () => null, epsg, transformationChoice: () => "choose", ...(epsgSnapshot ? { epsgSnapshot } : {}),
    fetchFn: async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => "{}" }) });
  const out = await toolsWith(offline()).exec("find_place", { query: "E 300200 N 677400" });
  const c = out.candidates[0];
  assert.match(c.details.datum, /EPSG:7710.*about 1 m.*EPSG registry/);
  assert.ok(metres([c.lon, c.lat], osgbToWgs84(300200, 677400)) < 15, "within the 4 dp the analyst sees");
  // The live registry down: Tobler's pinned copy still answers, with the same choice.
  const down = await toolsWith(async () => { throw new Error("EPSG answered 503"); }).exec("find_place", { query: "NT 002 774" });
  assert.match(down.candidates[0].details.datum, /EPSG:7710/);
  // Only grid transformations cover it: no candidate, a decision for the person.
  const ask = await toolsWith(offline(), gridOnly).exec("find_place", { query: "NT 002 774" });
  assert.equal(ask.candidates.length, 0);
  assert.match(ask.needs_decision[0], /NT 002 774: .*grid file/);
});


await test("GeoJSON without a crs member is WGS 84 by its standard: not a guess, and never asks for a .prj", async () => {
  for (const opts of [{}, { geodesy }]) {
    const w = await readFiles([file("evora.geojson")], opts);
    const crs = w.layers[0].crs;
    assert.ok(!crs.guessed, `guessed: ${JSON.stringify(crs)}`);
    assert.doesNotMatch(crs.how, /\.prj|assumed/);
    assert.match(crs.how, /GeoJSON standard/);
  }
  // Old-style GeoJSON in British National Grid numbers with no crs member is a real guess, fixed by re-saving, not a .prj.
  const raw = JSON.parse(readFileSync(new URL("bng.geojson", DIR), "utf8"));
  delete raw.crs;
  const b = await readFiles([{ name: "nocrs.geojson", bytes: new TextEncoder().encode(JSON.stringify(raw)) }], { geodesy });
  assert.ok(b.layers[0].crs.guessed);
  assert.doesNotMatch(b.layers[0].crs.how, /\.prj/);
  assert.match(b.layers[0].crs.how, /save the file as WGS 84 GeoJSON/);
});
await test("a state plane .prj in US survey feet converts exactly (package C: the survey foot belongs to coordinates, not display)", () => {
  // EPSG:2249, NAD83 / Massachusetts Mainland (ftUS), as ArcGIS writes it. The point is the Pittsfield test site; its
  // easting and northing come from PROJ (pyproj 3, EPSG:4326 → 2249), independently of proj4js.
  const wkt = `PROJCS["NAD_1983_StatePlane_Massachusetts_Mainland_FIPS_2001_Feet",GEOGCS["GCS_North_American_1983",DATUM["D_North_American_1983",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",656166.667],PARAMETER["False_Northing",2460625.0],PARAMETER["Central_Meridian",-71.5],PARAMETER["Standard_Parallel_1",42.6833333333333],PARAMETER["Standard_Parallel_2",41.7166666666667],PARAMETER["Latitude_Of_Origin",41.0],UNIT["US survey foot",0.304800609601219]]`;
  const ll = converterFor(proj4, wkt).convert([188140.83474331454, 2995078.459191167]);
  assert.ok(metres(ll, [-73.23436, 42.45359]) < 0.001, `off by ${metres(ll, [-73.23436, 42.45359])} m`);
  // Read as international feet, the same numbers land about 0.4 m away here (2 ppm of the coordinates): the unit matters.
  const asIntl = converterFor(proj4, wkt.replace(/"US survey foot",0\.304800609601219/, '"foot",0.3048')).convert([188140.83474331454, 2995078.459191167]);
  assert.ok(metres(asIntl, ll) > 0.3);
});

// ---- KML and KMZ (3 Dec) ----
await test("KML: placemarks in folders come in as WGS 84 by the KML standard, coordinates unchanged, heights dropped", async () => {
  for (const opts of [{}, { geodesy }]) {
    const k = await readFiles([file("sites.kml")], opts);
    assert.equal(k.name, "sites.kml");
    assert.equal(k.layers.length, 1);
    assert.equal(k.layers[0].type, "KML");
    const crs = k.layers[0].crs;
    assert.ok(!crs.guessed && !crs.pending, JSON.stringify(crs));
    assert.match(crs.how, /KML standard/);
    assert.equal(crs.epsg, 4326);
    const by = Object.fromEntries(k.features.map((f) => [f.label, f]));
    assert.deepEqual(Object.keys(by), ["Red line & yard", "Access track", "T1", "T2", "Compound (area)", "Compound (point)", "Walkover"]);
    const red = by["Red line & yard"];
    assert.equal(red.kind, "polygon");
    assert.deepEqual(red.geometry.coordinates[0][0], [-3.6, 55.97]); // exactly as written: no shift, no height
    assert.equal(red.geometry.coordinates.length, 2); // the hole is kept; placesFromFile fills it and says so
    assert.equal(red.geometry.coordinates[1].length, 5); // an open ring is closed
    assert.equal(red.props.ref, "LL-01");
    assert.equal(red.props.status, "proposed");
    assert.equal(red.props.folder, "Proposed");
    assert.equal(red.props.description, "Drawn in Google Earth. Owner: test");
    assert.deepEqual(by["Access track"].geometry.coordinates, [[-3.605, 55.969], [-3.6, 55.97]]); // spaces after commas
    assert.equal(by.T1.props.folder, "Proposed / Turbines");
    assert.equal(by.Walkover.kind, "line");
    assert.deepEqual(by.Walkover.geometry.coordinates[1], [-3.602, 55.969]);
  }
});

await test("KML: what isn't a shape is said, never silently dropped or fetched", async () => {
  const k = await readFiles([file("sites.kml")]);
  const notes = k.notes.join(" | ");
  assert.match(notes, /1 placemark mixing points, lines and areas was split/);
  assert.match(notes, /1 placemark had no shape/);
  assert.match(notes, /1 image overlay left out/);
  assert.match(notes, /1 network link not followed/);
  assert.equal(k.skipped.length, 0);
});

await test("KML: namespace prefixes and character references; a KMZ reads its doc.kml, named after the KMZ, and ignores its icons", async () => {
  const p = await readFiles([file("prefixed.kml")]);
  assert.equal(p.features[0].label, "Plot – north");
  assert.equal(p.features[0].kind, "polygon");
  const z = await readFiles([file("redline.kmz")]);
  assert.equal(z.skipped.length, 0, z.skipped.join());
  assert.equal(z.name, "redline.kmz");
  assert.equal(z.layers[0].name, "redline");
  assert.equal(z.features[0].label, "Zipped plot");
  const bad = await readFiles([{ name: "broken.kmz", bytes: new Uint8Array([1, 2, 3]) }]);
  assert.match(bad.skipped[0], /couldn't be opened as a KMZ/);
  const notKml = await readFiles([{ name: "page.kml", bytes: new TextEncoder().encode("<html><body>hi</body></html>") }]);
  assert.match(notKml.skipped[0], /couldn't be read as KML/);
});

await test("KML: a site built from it records the file, the KML standard and the filled hole", async () => {
  const k = await readFiles([file("sites.kml")]);
  const [place] = placesFromFile(k, { fids: [k.features[0].fid] });
  assert.equal(place.origin.method, "file");
  assert.equal(place.origin.file, "sites.kml");
  assert.match(place.origin.crs.how, /KML standard/);
  assert.ok(place.origin.steps.some((t) => /1 hole filled/.test(t)), place.origin.steps.join());
  assert.match(fileOriginText(place.origin), /from your file sites\.kml \("Red line & yard"\)/);
  const [route] = placesFromFile(k, { fids: [k.features[1].fid], buffer_m: 30 });
  assert.equal(route.origin.buffer_m, 30);
});

await test("a GeoJSON or service layer in a national grid Tobler's short table lacks (RD, MGA2020) is read through the grid table, not refused", async () => {
  const grids = JSON.parse(readFileSync(new URL("../catalogue/grids.json", import.meta.url), "utf8"));
  const gj = (code, xy) => ({ name: `in${code}.geojson`, bytes: new TextEncoder().encode(JSON.stringify({ type: "FeatureCollection", crs: { type: "name", properties: { name: `urn:ogc:def:crs:EPSG::${code}` } },
    features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: xy } }] })) });
  // Without the grid table: refused as before (a service site then takes the server's WGS 84, and says so).
  assert.match((await readFiles([gj(28992, [155000, 463000])])).skipped[0], /can't convert yet/);
  // With it: RD by EPSG:4833 (ranked); MGA zone 54 by the null 8450 (practice), landing on PROJ's point (gda fixture).
  const rd = await readFiles([gj(28992, [155000, 463000])], { grids });
  assert.equal(rd.layers[0].crs.transformation.code, 4833);
  const [lon, lat] = rd.features[0].geometry.coordinates;
  assert.ok(Math.abs(lon - 5.3872) < 1e-4 && Math.abs(lat - 52.1552) < 1e-4, `${lon}, ${lat}`);
  const mga = await readFiles([gj(7854, [280787.4305, 6132089.9206])], { grids });
  assert.deepEqual([mga.layers[0].crs.transformation.code, mga.layers[0].crs.transformation.rule], [8450, "practice"]);
  assert.ok(M.distanceKm(mga.features[0].geometry.coordinates, [138.6, -34.93]) * 1e5 < 1, "within 1 cm of PROJ");
});

await test("F153: a site carries the accuracy its file states, the plan's and the conversion's together, and \"on the site\" is held to it", () => {
  const sq = (x) => ({ type: "Polygon", coordinates: [[[x, 55], [x + 0.01, 55], [x + 0.01, 55.01], [x, 55.01], [x, 55]]] });
  const feat = (fid, layer, x) => ({ fid, label: fid, kind: "polygon", layer, geometry: sq(x) });
  const at = (layers, features) => placesFromFile({ name: "plan.pdf", layers, features }, { fids: "all" })[0].origin;
  const plan = { name: "A", crs: { name: "BNG", accuracy_m: 1 }, document: { page: 1, accuracy_m: 12, derived: "traced" } };
  const o = at([plan], [feat("F1", "A", -3)]);
  assert.equal(o.crs.accuracy_m, 12.1);
  assert.deepEqual(siteAccuracy(o), { m: 12.1, basis: "the plan the site was read from" });
  assert.equal(at([{ name: "A", crs: { name: "ED50", accuracy_m: 5 } }], [feat("F1", "A", -3)]).crs.accuracy_m, 5, "a conversion's own figure, no plan");
  assert.equal(at([{ name: "A", crs: { name: "BNG", accuracy_m: 1 } }, { ...plan, name: "B" }], [feat("F1", "A", -3), feat("F2", "B", -2.9)]).crs.accuracy_m, 12.1, "joined: the worst layer's");
  const none = at([{ name: "A", crs: { name: "WGS 84" } }], [feat("F1", "A", -3)]);
  assert.ok(!("accuracy_m" in none.crs)); assert.equal(siteAccuracy(none).m, 2, "nothing stated: the default, as before");
});

console.log(`${passed} fileimport tests passed`);
