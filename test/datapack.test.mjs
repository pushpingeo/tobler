// The data pack (js/datapack.js, plan step 2e): the licence rule, WKB and the GeoPackage blob, a GeoPackage read back
// through SQLite, coordinates through the run's own projector, links only for layers not copied, the partial note,
// CSV and the QGIS project.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as R from "../js/reference.js";
import { presentationCrs, projectorFor } from "../js/presentation.js";
import { copyRule, wkb, gpkgGeometry, buildPack, csv, serviceOf, lookUpServices, sourcesOfRun, crsFor, nativeCode } from "../js/datapack.js";
import { offline } from "./epsg-offline.mjs";

const require = createRequire(import.meta.url);
const SQL = await require("sql.js")();
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json");
const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
const epsg = offline();
const hex = (u8) => Buffer.from(u8).toString("hex").toUpperCase();

// A run at Culham, in British National Grid by EPSG:7710 (OSTN15) (as the sheet's browser check).
const sq = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const site = { type: "Feature", properties: { role: "site", name: "Culham" }, geometry: sq(-1.235, 51.652, -1.229, 51.655) };
const pc = await presentationCrs({ feature: site, ref, grids, epsg });
const P = await projectorFor(pc, { grids, epsg });
const OSM = "OpenStreetMap: schools (completeness varies; Tobler's copy, data as of 2026-11-24)";
const ev = (fid, geometry, p) => ({ type: "Feature", geometry, properties: { role: "evidence", fid, distance_km: 0.4, band: "250–500 m", checked_at: "2026-11-28T11:00:00Z", ...p } });
const record = () => ({ type: "FeatureCollection", features: [site,
  ev("E1", { type: "Point", coordinates: [-1.2, 51.66] }, { name: "Listed barn", theme: "heritage", dataset: "Listed buildings (Historic England)", publisher: "Historic England", licence: "Open Government Licence v3.0" }),
  ev("E2", sq(-1.243, 51.656, -1.240, 51.658), { name: "A school", theme: "community-health", dataset: OSM, publisher: "OpenStreetMap contributors", licence: "ODbL 1.0" }),
  ev("E3", sq(-1.26, 51.645, -1.25, 51.65), { name: "Somewhere", theme: "biodiversity", dataset: "Local wildlife sites (a council)", publisher: "A council", licence: "" }),
  ev("E4", { type: "LineString", coordinates: [[-1.27, 51.64], [-1.19, 51.65]] }, { name: "Pipeline", theme: "material-assets", dataset: "Pipelines (Esri)", publisher: "Esri", licence: "Esri Master License Agreement" })],
  tobler_run: { id: "run-pack", started_at: "2026-11-28T11:59:00Z", finished_at: "2026-11-28T12:00:00Z", skill: { name: "ntr-screening", version: "1" },
    site: { name: "Culham", area_km2: 0.2 }, presentation_crs: pc, reach: { furthest_km: 1, ladder: [0.1, 0.25, 0.5, 1] },
    topic_labels: { heritage: "Heritage", "community-health": "Community and health", biodiversity: "Biodiversity" },
    flags: [{ id: "F-01", theme: "heritage", risk: "A listed barn nearby", fids: ["E1"], relevance: { class: "in_range", ref: "E1" }, evidence: [{ fid: "E1", name: "Listed barn", distance_km: 0.4 }] },
      { id: "F-02", theme: "biodiversity", risk: "A local wildlife site", fids: ["E3"], relevance: { class: "in_range" }, evidence: [] }],
    checks: [
      { id: "heritage.listed", topic: "heritage", label: "Listed buildings", state: "found", answer: "count_by_band", count: 1, reach_km: 1, nearest: { name: "Listed barn", distance_km: 0.4 },
        source: { atlas_id: "aaaa", dataset: "Listed buildings (Historic England)", publisher: "Historic England", licence: "Open Government Licence v3.0", checked_at: "2026-11-28T11:00:00Z" } },
      { id: "bio.local", topic: "biodiversity", label: "Local wildlife sites", state: "found", count: 1, reach_km: 1,
        source: { atlas_id: "bbbb", dataset: "Local wildlife sites (a council)", publisher: "A council", licence: "" } },
      { id: "ground.peat", topic: "ground-soil", label: "Peat", state: "not_checked", reach_km: 0, why: "not in Tobler's data yet" }],
  } });
const services = new Map([["aaaa", { protocol: "arcgis-featureserver", url: "https://services.arcgis.com/x/arcgis/rest/services/Listed/FeatureServer/0", layer: "0", catalogue_page: "", native_crs: 27700 }],
  ["bbbb", { error: "the atlas couldn't be asked (timed out)" }]]);

await test("the licence rule: open copied; not stated, unrecognised, non-commercial and Esri as links unless ticked", () => {
  assert.equal(copyRule("Open Government Licence v3.0").copy, true);
  assert.equal(copyRule("ODbL 1.0").copy, true);
  for (const l of ["", "not stated", "Some terms of our own", "CC BY-NC 4.0", "Esri Master License Agreement"]) {
    const r = copyRule(l);
    assert.equal(r.copy, false, l); assert.match(r.why, /not copied/);
    const m = copyRule(l, { more: true });
    assert.equal(m.copy, true); assert.match(m.note, /check before any commercial use/);
  }
});

await test("WKB matches the standard encoding, and the GeoPackage blob carries its header, srs id and envelope", () => {
  assert.equal(hex(wkb({ type: "Point", coordinates: [1, 2] })), "0101000000000000000000F03F0000000000000040");
  assert.equal(hex(wkb({ type: "MultiPoint", coordinates: [[1, 2]] })), "0104000000010000000101000000000000000000F03F0000000000000040");
  const b = gpkgGeometry({ type: "MultiPoint", coordinates: [[1, 2], [3, -4]] }, 27700);
  const v = new DataView(b.buffer);
  assert.equal(String.fromCharCode(b[0], b[1]), "GP"); assert.equal(b[2], 0); assert.equal(b[3], 3);
  assert.equal(v.getInt32(4, true), 27700);
  assert.deepEqual([0, 1, 2, 3].map((i) => v.getFloat64(8 + i * 8, true)), [1, 3, -4, 2]);
});

await test("the pack: a GeoPackage SQLite reads back, features in WGS 84 as stored; the project in the run's grid", () => {
  const pack = buildPack(record(), { full: true, SQL, projector: P, grids, services, now: "2026-11-29T13:00:00.000Z" });
  const gp = pack.files[`${pack.name}/culham.gpkg`];
  const db = new SQL.Database(gp);
  const one = (q) => db.exec(q)[0]?.values || [];
  assert.equal(one("PRAGMA application_id")[0][0], 1196444487);
  assert.equal(one("PRAGMA user_version")[0][0], 10200);
  assert.deepEqual(one("SELECT srs_id, organization, organization_coordsys_id FROM gpkg_spatial_ref_sys ORDER BY srs_id").map((r) => r[0]), [-1, 0, 4326]);
  const tables = Object.fromEntries(one("SELECT table_name, data_type FROM gpkg_contents"));
  assert.equal(tables.site, "features"); assert.equal(tables.distance_bands, "features"); assert.equal(tables.checks, "attributes"); assert.equal(tables.sources, "attributes");
  assert.equal(one("SELECT srs_id FROM gpkg_geometry_columns WHERE table_name = 'site'")[0][0], 4326);
  // The barn's point, exactly as stored.
  const [blob] = one("SELECT geom FROM found_heritage_points WHERE tobler_id = 'E1'")[0];
  const dv = new DataView(blob.buffer, blob.byteOffset);
  const [x, y] = [dv.getFloat64(40 + 5 + 4 + 5, true), dv.getFloat64(40 + 5 + 4 + 5 + 8, true)];
  assert.deepEqual([x, y], [-1.2, 51.66]);
  assert.equal(one("SELECT findings, licence_class, distance_m FROM found_heritage_points")[0].join("|"), "F-01|open|400");
  // Three bands round the site (the 0.1 km band too); OpenStreetMap's school copied; the council and Esri layers aren't.
  assert.equal(one("SELECT count(*) FROM distance_bands")[0][0], 4);
  // OpenStreetMap's school in a table of its own (16 Dec: ODbL; a shared table would be derived from OSM as a whole).
  assert.equal(one("SELECT count(*) FROM found_community_health_areas_osm")[0][0], 1);
  assert.equal(one("SELECT count(*) FROM gpkg_contents WHERE table_name = 'found_community_health_areas'")[0][0], 0, "no OSM feature beside other publishers'");
  assert.match(one("SELECT description FROM gpkg_contents WHERE table_name = 'found_community_health_areas_osm'")[0][0], /© OpenStreetMap contributors.*ODbL 1\.0/);
  assert.match(pack.files[`${pack.name}/README.txt`], /OpenStreetMap's features are in their own layers \(names ending _osm\)/);
  assert.equal(one("SELECT count(*) FROM gpkg_contents WHERE table_name LIKE 'found_biodiversity%' OR table_name LIKE 'found_material%'")[0][0], 0);
  const src = Object.fromEntries(one("SELECT layer, features_copied || '|' || ifnull(service_url,'') || '|' || ifnull(service_lookup,'') FROM sources"));
  assert.match(src["Listed buildings (Historic England)"], /^yes\|https:\/\/services\.arcgis\.com/);
  assert.match(src["Local wildlife sites (a council)"], /^no\|\|the atlas couldn't be asked/);
  assert.match(one("SELECT value FROM about WHERE key = 'coordinates'")[0][0], /^Features: WGS 84 \(EPSG:4326\), as the analysis stores them\. QGIS project: OSGB36 \/ British National Grid \(EPSG:27700\)/);
  db.close();
  assert.deepEqual(pack.summary.copied, 2); assert.deepEqual(pack.summary.notCopied, 2);
});

await test("rich attributes: the check, the measured distance in the report's words, popups written by code, lineage, the AI's part", () => {
  const pack = buildPack(record(), { full: true, SQL, projector: P, grids, services, now: "2026-11-29T13:00:00.000Z" });
  const db = new SQL.Database(pack.files[`${pack.name}/culham.gpkg`]);
  const row = (t) => { const x = db.exec(`SELECT * FROM ${t}`)[0]; return Object.fromEntries(x.columns.map((c, i) => [c, x.values[0][i]])); };
  const b = row("found_heritage_points");
  assert.equal(b.check_id, "heritage.listed"); assert.equal(b.looked_out_to_m, 1000); assert.equal(b.reach_set_by, "the check's default");
  assert.equal(b.distance_m, 400); assert.equal(b.on_site, 0); assert.equal(b.where_in_report, "400 m from the site's edge");
  assert.equal(b.finding_class, "F-01: In range");
  assert.equal(b.finding_words_ai, "F-01: A listed barn nearby");
  assert.match(b.summary, /^Listed barn: .*400 m from the site's edge \(250–500 m band\)\. Cited by F-01\.$/);
  assert.match(b.description, /Found by the check "Listed buildings", which looked out to 1 km \(the check's default\)/);
  assert.doesNotMatch(b.description, /A listed barn nearby/, "the AI's words stay out of the code-written description");
  assert.match(b.lineage, /AI Living World Atlas id aaaa/); assert.match(b.lineage, /ArcGIS feature service https:\/\/services\.arcgis\.com/);
  assert.match(b.lineage, /wording is written by AI review/);
  assert.match(b.ai_part, /^Only finding_words_ai/);
  const sch = row("found_community_health_areas_osm");
  assert.equal(sch.ai_part, "None. Every field is measured or copied by Tobler."); assert.match(sch.lineage, /Tobler's hosted copy of OpenStreetMap/);
  const site = row("site");
  assert.match(site.ai_part, /AI searched and proposed it/, "a site with no file, drawing or service behind it was found from words");
  assert.match(row("distance_bands").lineage, /^Built by Tobler's code/);
  db.close();
  assert.match(pack.files[`${pack.name}/culham.qgs`], /<previewExpression>"summary"<\/previewExpression><mapTip>\[% "description" %\]<\/mapTip>/);
});

await test("step 2 (29 Nov): the pack shows the line with code's place words, and keeps the analyst's own words apart", () => {
  const rec = record();
  rec.tobler_run.flags[0] = { ...rec.tobler_run.flags[0], what: "Listed barn", concern: "setting of a Grade II building", analyst_words: "Listed barn: setting of a Grade II building",
    relevance: { class: "in_range", ref: "E1", distance_km: 0.4 }, evidence: [{ fid: "E1", name: "Listed barn", distance_km: 0.4, traced: true }] };
  const pack = buildPack(rec, { full: true, SQL, projector: P, grids, services, now: "2026-11-29T13:00:00.000Z" });
  const db = new SQL.Database(pack.files[`${pack.name}/culham.gpkg`]);
  const row = (t) => { const x = db.exec(`SELECT * FROM ${t}`)[0]; return Object.fromEntries(x.columns.map((c, i) => [c, x.values[0][i]])); };
  const b = row("found_heritage_points");
  assert.equal(b.finding_lines, "F-01: Listed barn, 400 m from the edge: setting of a Grade II building");
  assert.equal(b.finding_words_ai, "F-01: Listed barn: setting of a Grade II building");
  assert.match(b.lineage, /place words\) is written by Tobler from this measurement/);
  assert.match(b.ai_part, /the place words in finding_lines are Tobler's/);
  const f = row("findings");
  assert.equal(f.line, "Listed barn, 400 m from the edge: setting of a Grade II building");
  assert.equal(f.what_the_analyst_wrote, "Listed barn: setting of a Grade II building");
  db.close();
});

await test("layers not copied keep their properties in run.json, with no geometry; ticking copies them, marked", () => {
  const plain = buildPack(record(), { full: true, SQL, projector: P, grids, services, now: "2026-11-29T13:00:00.000Z" });
  const run = JSON.parse(plain.files[`${plain.name}/run.json`]);
  const e3 = run.features.find((f) => f.properties.fid === "E3");
  assert.equal(e3.geometry, null); assert.match(e3.properties.geometry_left_out, /licence not stated/);
  assert.ok(run.features.find((f) => f.properties.fid === "E1").geometry);
  assert.match(plain.files[`${plain.name}/README.txt`], /Not copied:\r\n  - Local wildlife sites \(a council\): 1 feature/);
  const more = buildPack(record(), { full: true, SQL, projector: P, grids, services, more: true, now: "2026-11-29T13:00:00.000Z" });
  const db = new SQL.Database(more.files[`${more.name}/culham.gpkg`]);
  assert.equal(db.exec("SELECT licence_class FROM found_material_assets_lines")[0].values[0][0], "esri-mla");
  assert.match(db.exec("SELECT licence_note FROM found_biodiversity_areas")[0].values[0][0], /check before any commercial use/);
  db.close();
  assert.match(more.files[`${more.name}/README.txt`], /You asked for layers whose licence isn't confirmed/);
});

await test("3 Dec: the README carries the attribution statements, the publisher's own where the atlas gave one", () => {
  const withStmt = new Map([...services].map(([k, v], i) => [k, i === 0 ? { ...v, attribution: "© A publisher's own statement." } : v]));
  const pack = buildPack(record(), { full: true, SQL, projector: P, grids, services: withStmt, now: "2026-11-29T13:00:00.000Z" });
  const readme = pack.files[`${pack.name}/README.txt`];
  assert.match(readme, /Attribution \(keep these with the data/);
  if (services.size) assert.match(readme, /- © A publisher's own statement\./);
  assert.match(pack.files[`${pack.name}/sources.csv`].split(/\r?\n/)[0], /attribution/);
});

await test("from a link alone the pack says it's partial, in the README, the about table and run.json", () => {
  const p = buildPack(record(), { full: false, SQL, projector: P, grids, services, now: "2026-11-29T13:00:00.000Z" });
  assert.match(p.files[`${p.name}/README.txt`], /^PARTIAL\. From a shared link/m);
  assert.match(JSON.parse(p.files[`${p.name}/run.json`]).partial, /only the features the findings cite/);
  assert.equal(p.summary.partial, true);
});

await test("with no projector the pack is WGS 84 as stored, and says why", () => {
  const p = buildPack(record(), { full: true, SQL, projector: null, why_no_projector: "the coordinate registry didn't answer in time", services, now: "2026-11-29T13:00:00.000Z" });
  const db = new SQL.Database(p.files[`${p.name}/culham.gpkg`]);
  assert.equal(db.exec("SELECT srs_id FROM gpkg_geometry_columns WHERE table_name = 'site'")[0].values[0][0], 4326);
  db.close();
  assert.match(p.files[`${p.name}/README.txt`], /QGIS project: WGS 84 \(EPSG:4326\)\. The analysis's map coordinate system couldn't be used: the coordinate registry didn't answer in time/);
  assert.match(p.files[`${p.name}/culham.qgs`], /<authid>EPSG:4326<\/authid>/);
});

await test("checks.csv: a byte-order mark, quoting, the report's result line; QGIS project in the grid with the service off", () => {
  assert.equal(csv([["a"], ["b"]], [{ a: 'say "hi", ok', b: "x\ny" }]), '﻿a,b\r\n"say ""hi"", ok","x\ny"\r\n');
  const p = buildPack(record(), { full: true, SQL, projector: P, grids, services, now: "2026-11-29T13:00:00.000Z" });
  const checks = p.files[`${p.name}/checks.csv`];
  assert.ok(checks.startsWith("﻿check_id,"));
  assert.match(checks, /ground\.peat,.*not checked,.*not in Tobler's data yet/);
  const q = p.files[`${p.name}/culham.qgs`];
  assert.match(q, /<projectCrs><spatialrefsys><wkt><\/wkt><proj4>\+proj=tmerc [^<]*\+ellps=airy[^<]*<\/proj4><authid>EPSG:27700<\/authid>/);
  assert.doesNotMatch(q, /towgs84/);
  assert.match(q, /<extent><xmin>4\d{5}\./, "the canvas opens on the site in BNG metres");
  assert.match(q, /layername=site<\/datasource><layername>Site<\/layername><srs><spatialrefsys><wkt>GEOGCS\[&quot;WGS 84/);
  // The service opens as published, in its own CRS, named in the project; nothing is asked of the server.
  assert.match(q, /providerKey="arcgisfeatureserver"[^>]*source="url='https:\/\/services\.arcgis\.com|source="url='https:\/\/services\.arcgis\.com[^"]*" providerKey="arcgisfeatureserver"/);
  assert.match(q, /<id>tobler_layer_service_0<\/id><datasource>url=&apos;|<id>tobler_layer_service_0<\/id>[\s\S]*?<srs><spatialrefsys><wkt><\/wkt><proj4>\+proj=tmerc/);
  assert.equal(p.summary.wired, 1);
  // Without a native CRS a service stays out of the project, and the README says how to add it.
  const p2 = buildPack(record(), { full: true, SQL, projector: P, grids, services: new Map([["aaaa", { ...services.get("aaaa"), native_crs: undefined }]]), now: "2026-11-29T13:00:00.000Z" });
  assert.equal(p2.summary.wired, 0);
  assert.doesNotMatch(p2.files[`${p2.name}/culham.qgs`], /arcgisfeatureserver/);
  assert.match(p2.files[`${p2.name}/README.txt`], /1 service isn't in the QGIS project because its own coordinate system isn't known to Tobler yet/);
  assert.match(q, /providerKey="arcgisfeatureserver" checked="Qt::Unchecked"/);
  assert.match(q, /<datasource>\.\/culham\.gpkg\|layername=site<\/datasource>/);
  assert.doesNotMatch(q, /Local wildlife sites/, "a service that couldn't be looked up isn't wired in");
});

await test("8 Dec: QGIS connection files sit beside the project, with every looked-up service and OpenStreetMap's public map", () => {
  // The service with no native CRS stays out of the .qgs but is still a connection: a connection needs no CRS.
  const p = buildPack(record(), { full: true, SQL, projector: P, grids, services: new Map([["aaaa", { ...services.get("aaaa"), native_crs: undefined }], ["bbbb", services.get("bbbb")]]), now: "2026-11-29T13:00:00.000Z" });
  assert.equal(p.summary.wired, 0);
  const arc = p.files[`${p.name}/qgis-connections-arcgis.xml`];
  assert.match(arc, /<qgsARCGISFEATURESERVERConnections version="1\.0">/);
  assert.match(arc, /url="https:\/\/services\.arcgis\.com\/x\/arcgis\/rest\/services\/Listed\/FeatureServer"/);
  assert.match(p.files[`${p.name}/qgis-connections-osm.xml`], /url="https:\/\/tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png"/);
  assert.equal(p.files[`${p.name}/qgis-connections-wfs.xml`], undefined, "no WFS in this run, no WFS file");
  const readme = p.files[`${p.name}/README.txt`];
  assert.match(readme, /qgis-connections-arcgis\.xml, qgis-connections-osm\.xml: QGIS server connections/);
  assert.match(readme, /\r\nServices in QGIS\r\n- 2 connections/);
  assert.match(readme, /data as of 2026-11-24/);
  assert.match(readme, /Not included: Local wildlife sites \(a council\) \(the atlas couldn't be asked \(timed out\)\)/);
  assert.match(readme, /in sources\.csv and in the QGIS connection files below/);
  assert.equal(p.summary.connections, 2);
});

await test("CRS definitions for QGIS: by code, projection only; a native CRS read from the atlas's forms", () => {
  assert.equal(crsFor(4326).id, 4326);
  assert.match(crsFor(27700, grids).proj4, /^\+proj=tmerc/);
  assert.match(crsFor(32630, grids).name, /UTM zone 30N/);
  assert.equal(crsFor(3857).name, "WGS 84 / Pseudo-Mercator");
  assert.equal(crsFor(2263, grids), null, "a code Tobler can't define");
  assert.deepEqual(["EPSG:27700", "27700", "urn:ogc:def:crs:EPSG::27700,EPSG:4326", 27700, "", null].map(nativeCode), [27700, 27700, 27700, 27700, null, null]);
  assert.equal(serviceOf({ endpoints: [{ protocol: "arcgis-featureserver", url: "u", details: { native_crs: "27700" } }] }).native_crs, 27700);
});

await test("a check's record with no licence takes its features' licence, so open data isn't left out by a gap in the record", () => {
  const rec = record();
  rec.tobler_run.checks[0].source.licence = "";
  const p = buildPack(rec, { full: true, SQL, projector: P, grids, services, now: "2026-11-29T13:00:00.000Z" });
  assert.equal(p.summary.copied, 2);
});

await test("services: the atlas's preferred feature endpoint, looked up once per layer, a failure said per layer", async () => {
  assert.deepEqual(serviceOf({ catalogue_page: "p", endpoints: [{ protocol: "wms", url: "w" }, { protocol: "wfs", url: "https://x/wfs", layer: "ns:a", details: { type_name: "ns:t" } }, { protocol: "arcgis-featureserver", url: "https://y/FeatureServer/3", layer: "3" }] }),
    { protocol: "arcgis-featureserver", url: "https://y/FeatureServer/3", layer: "3", catalogue_page: "p" });
  assert.equal(serviceOf({ endpoints: [{ protocol: "wfs", url: "https://x/wfs", layer: "ns:a", details: { type_name: "ns:t" } }] }).layer, "ns:t");
  const asked = [];
  const out = await lookUpServices(sourcesOfRun(record()), async (tool, { id }) => { asked.push(id); if (id === "bbbb") throw new Error("boom"); return { endpoints: [{ protocol: "arcgis-featureserver", url: "u" }] }; });
  assert.deepEqual(asked.sort(), ["aaaa", "bbbb"]);
  assert.equal(out.get("aaaa").url, "u"); assert.match(out.get("bbbb").error, /boom/);
});

await test("an entity in parts is one row per layer, its parts collected; entity_parts lists each part (the entity, step 6)", () => {
  const rec = record();
  // The listed barn in three parts across two layers (England's two copies and a second register with another licence).
  const L = (fid, x, p = {}) => ev(fid, { type: "Point", coordinates: [x, 51.66] }, { name: "Listed barn", theme: "heritage", dataset: "Listed buildings (Historic England)", publisher: "Historic England", licence: "Open Government Licence v3.0", entities: ["e:atlas:aaaa|ID=1"], queries: ["q:aaaa|"], ...p });
  rec.features.splice(1, 1, L("E1", -1.2), L("E5", -1.201, { distance_km: 0.5 }), L("E6", -1.202, { dataset: "Barns (other)", publisher: "Other", licence: "", queries: ["q:cccc|"], distance_km: 0.6 }));
  rec.tobler_run.checks[0].sources = [{ atlas_id: "aaaa", dataset: "Listed buildings (Historic England)", publisher: "Historic England", licence: "Open Government Licence v3.0", query: "q:aaaa|" },
    { atlas_id: "cccc", dataset: "Barns (other)", publisher: "Other", licence: "", query: "q:cccc|" }];
  rec.tobler_run.checks[0].features = [{ fid: "E1", entity: "e:atlas:aaaa|ID=1", part_fids: ["E5", "E6"], name: "Listed barn", distance_km: 0.4, relation: "outside" }];
  const pack = buildPack(rec, { full: true, SQL, projector: P, grids, services, more: true, now: "2026-11-29T13:00:00.000Z" });
  const db = new SQL.Database(pack.files[`${pack.name}/${Object.keys(pack.files).find((k) => k.endsWith(".gpkg")).split("/").pop()}`]);
  const rows = db.exec("SELECT tobler_id, entity, parts, dataset, licence_class FROM found_heritage_points ORDER BY tobler_id")[0].values;
  assert.deepEqual(rows.map((r) => r.slice(0, 3)), [["E1", "e:atlas:aaaa|ID=1", 2], ["E6", "e:atlas:aaaa|ID=1", 1]], "one row per layer: E1 holds E1 and E5; the other register keeps its own row");
  assert.notEqual(rows[0][4], rows[1][4], "each layer keeps its own licence rule");
  // A collected row's area is its parts' together (Fable): here the parts are points, so none.
  assert.equal(db.exec("SELECT area_ha FROM found_heritage_points WHERE tobler_id = 'E1'")[0].values[0][0], null);
  const parts = db.exec("SELECT tobler_id, row_tobler_id FROM entity_parts ORDER BY tobler_id")[0].values;
  assert.deepEqual(parts, [["E1", "E1"], ["E5", "E1"], ["E6", "E6"]]);
  assert.match(pack.files[`${pack.name}/entity_parts.csv`], /E5/);
});
await test("the QGIS project: every panel entry has a layer behind it, by an id QGIS keeps (22 Dec)", () => {
  const maps = { files: [{ file: "1-on-the-site-run-pack-culham.pdf", title: "On the site", scale: 5000, bytes: new Uint8Array([37, 80, 68, 70]) }], plain: ["On the site"], epsg: 27700, name: "British National Grid" };
  const pack = buildPack(record(), { full: true, SQL, projector: P, grids, services, maps, now: "2026-11-29T13:00:00.000Z" });
  const q = pack.files[`${pack.name}/culham.qgs`], readme = pack.files[`${pack.name}/README.txt`];
  const inPanel = [...q.matchAll(/<layer-tree-layer id="([^"]+)"/g)].map((m) => m[1]), held = [...q.matchAll(/<id>([^<]+)<\/id>/g)].map((m) => m[1]);
  assert.deepEqual(inPanel, held); assert.equal(new Set(held).size, held.length);
  // QGIS drops an id of ten characters or fewer for one of its own, and the panel's entry is left pointing at nothing.
  for (const id of held) assert.ok(id.length > 10, `${id} is too short for QGIS to keep`);
  // The map is in the pack, in the project (a picture, off, by a relative path) and in the README, with what it lacks.
  assert.equal(pack.files[`${pack.name}/maps/${maps.files[0].file}`], maps.files[0].bytes);
  assert.match(q, /<maplayer type="raster"[^>]*>\n<id>tobler_layer_map_0<\/id><datasource>\.\/maps\/1-on-the-site-run-pack-culham\.pdf<\/datasource><layername>On the site 1:5,000<\/layername>/);
  assert.match(q, /name="On the site 1:5,000"[^>]*checked="Qt::Unchecked"/);
  assert.match(readme, /Drawn without a basemap, which didn't load when the pack was made: On the site\./);
  const none = buildPack(record(), { full: true, SQL, projector: P, grids, services, maps: { files: [], plain: [], none: "they're made on a computer, not on a phone" }, now: "2026-11-29T13:00:00.000Z" });
  assert.match(none.files[`${none.name}/README.txt`], /There are no maps in this pack: they're made on a computer, not on a phone\./);
  assert.doesNotMatch(none.files[`${none.name}/culham.qgs`], /maps\//);
});
console.log(`datapack: ${passed} passed`);
