// Fetched layers in their own coordinates (js/nativefeatures.js; phase B, 12 Dec 2026). The proving set from the design
// and the architect's review: Natural England's MCZs, which the publisher's server sends partly unshifted (73–141 m
// out), move by Tobler's transformation and agree with the server where it did shift; control points in BNG, RD and
// GDA land within accuracy; one operation per layer, chosen at the site, whatever order layers answer in; a layer past
// a grid's edge is taken whole by a parametric operation (Rob, 12 Dec 17:25); every way of not reading natively says
// "publisher's server"; axes in doubt are refused, never swapped; and the record reaches the far end.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchLayer, readerFor, readLayer, toleranceFor, STATUS, statusAccuracy, keptRecordFor, takeKept } from "../js/nativefeatures.js";
import { toWgs84, definitionFromCode } from "../js/nativeread.js";
import { createEpsgTools } from "../js/epsgtools.js";
import { relationFields, combinedAccuracy, siteAccuracy, fetchedAccuracy, isOnSite } from "../js/relation.js";
import { positionsOf } from "../js/query.js";
import { positionsLineage } from "../js/datapack.js";
import { slimRun } from "../js/share.js";
import * as M from "../js/measure.js";
import { offline } from "./epsg-offline.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json"), readableCrs = json("catalogue/readable-crs.json");
const hostOf = () => ({ epsg: offline(), grids, readableCrs, readers: { default: "atlas" } });
const m = (a, b) => M.distanceKm(a, b) * 1000;
const pt = (c, props = {}) => ({ type: "Feature", properties: props, geometry: { type: "Point", coordinates: c } });
const SOLENT = [[-1.3, 50.7]];
const mcz = json("test/fixtures/control-points/mcz-unshifted.json").points;
const { proj4 } = await import("../js/vendor/fileread.js");
const bng = definitionFromCode(proj4, 27700, grids);
// A fake atlas: native answers in the stored CRS, WGS 84 answers as the server gave them.
const atlasOf = ({ crs = "EPSG:27700", stored = crs, native, wgs, nativeOk = true, reason = null }) => {
  const calls = [];
  const call = async (tool, a) => {
    calls.push({ tool, ...a });
    if (tool === "get_dataset") return { endpoints: [{ protocol: "arcgis-featureserver", url: "u", details: stored ? { native_crs: stored } : {} }] };
    if (a.native && nativeOk) return { native: true, native_crs: crs, crs_basis: "service-default", features: native(a), ...(a.native_tolerance ? { simplified: { tolerance: a.native_tolerance, units: "stored CRS", by: "publisher's server (ArcGIS maxAllowableOffset)" } } : { simplified: false }) };
    if (a.native) return { native: false, native_reason: reason || "not readable natively", native_crs: "EPSG:4326", features: wgs(a) };
    return { features: wgs(a) };
  };
  return { call, calls };
};

await test("MCZs near the Solent: the server's unshifted features move 117–123 m, by OSTN15, and agree with the server where it did shift", async () => {
  const set = mcz.filter((p) => M.distanceKm(p.server_wgs84, SOLENT[0]) < 40);
  const out = await readLayer(readerFor(hostOf()), { native: true, native_crs: "EPSG:27700", features: set.map((p) => pt(p.native)) }, { site: SOLENT, bbox: [-1.9, 50.35, -0.7, 51.05] });
  assert.equal(out.geodesy.status, STATUS.tobler);
  assert.equal(out.geodesy.operation.code, 7710);
  let moved = 0, agreed = 0;
  out.features.forEach((f, i) => {
    const raw = m(bng.unproject(set[i].native), set[i].server_wgs84), d = m(f.geometry.coordinates, set[i].server_wgs84);
    if (raw < 0.05) { assert.ok(d > 70 && d < 150, `${set[i].id} moved ${d} m`); moved++; }
    else if (raw > 70) { assert.ok(d < 0.05, `${set[i].id}: ${d} m from the server's own shift`); agreed++; }
  });
  assert.ok(moved >= 3 && agreed >= 6, `${moved} moved, ${agreed} agreed`);
});

await test("all of England's MCZs: features beyond OSTN15's grid take the whole layer to EPSG:1314, and every server-unshifted vertex moves 70–150 m", async () => {
  const out = await readLayer(readerFor(hostOf()), { native: true, native_crs: "EPSG:27700", features: mcz.map((p) => pt(p.native)) }, { site: SOLENT, bbox: [-10, 48, 3, 57] });
  assert.equal(out.geodesy.operation.code, 1314);
  assert.match(out.geodesy.grid_note, /beyond the grid of OSGB36 to WGS 84 \(9\)/);
  assert.ok(out.geodesy.features_outside_area > 0);
  const marked = out.features.filter((f) => f.geodesy?.outside_area).length;
  assert.equal(marked, out.geodesy.features_outside_area);
  out.features.forEach((f, i) => {
    if (m(bng.unproject(mcz[i].native), mcz[i].server_wgs84) < 0.05) { const d = m(f.geometry.coordinates, mcz[i].server_wgs84); assert.ok(d > 70 && d < 150, `${mcz[i].id} ${d}`); }
  });
  // An outside-area feature doesn't take the operation's stated accuracy: the layer default holds it.
  const fo = out.features.find((f) => f.geodesy?.outside_area);
  assert.equal(fetchedAccuracy({ geodesy: out.geodesy, feature: fo.geodesy }).m, 5);
  // The layer's 5 m stays the floor (Rob, 18:36): a 3 m conversion doesn't narrow it; a 7 m one widens it.
  assert.equal(fetchedAccuracy({ geodesy: { ...out.geodesy, accuracy_m: 3 } }).m, 5);
  assert.equal(fetchedAccuracy({ geodesy: { ...out.geodesy, accuracy_m: 7 } }).m, 7);
});

await test("control points through the owner: Historic England's BNG within 5 cm, RD and GDA94/GDA2020 within accuracy, and the same as the core", async () => {
  const he = json("test/fixtures/control-points/historic-england-listed.json").points;
  const { call } = atlasOf({ native: () => he.map((p) => pt(p.geometry_27700, { id: p.list_entry })), wgs: () => [] });
  const at = he[0].service_wgs84;
  const out = await fetchLayer(hostOf(), call, { id: "he", bbox: [at[0] - 0.2, at[1] - 0.2, at[0] + 0.2, at[1] + 0.2] }, { site: [at] });
  assert.equal(out.geodesy.status, STATUS.tobler);
  out.features.forEach((f, i) => assert.ok(m(f.geometry.coordinates, he[i].service_wgs84) < 0.05, `${he[i].list_entry}`));
  // RD: the core's own answer to the millimetre (Amersfoort's 4833, a 1.5 m Helmert), and RD's origin (the Onze Lieve
  // Vrouwetoren, Amersfoort; RDNAPTRANS's own ETRS89 for it, 52.15517°N 5.38720°E) within the operation's accuracy.
  const rd = [{ native: [155000, 463000], wgs84: [5.387203, 52.155172] }, { native: [121000, 487000] }];
  const rdOut = await fetchLayer(hostOf(), atlasOf({ crs: "EPSG:28992", native: () => rd.map((p) => pt(p.native)), wgs: () => [] }).call, { id: "rd", bbox: [4.8, 52.1, 5.5, 52.45] }, { site: [rd[0].wgs84] });
  const D = definitionFromCode(proj4, 28992, grids);
  const core = await toWgs84({ geoms: rd.map((p) => pt(p.native).geometry), unproject: D.unproject, source: 28992, geodesy: createEpsgTools({ epsg: offline(), transformationChoice: () => "choose" }, () => null).fileGeodesy, vertices: [rd[0].wgs84] });
  rdOut.features.forEach((f, i) => assert.ok(m(f.geometry.coordinates, core.geoms[i].coordinates) < 0.001));
  assert.ok(m(rdOut.features[0].geometry.coordinates, rd[0].wgs84) < 3.5, `${m(rdOut.features[0].geometry.coordinates, rd[0].wgs84)} m`);
  assert.equal(rdOut.geodesy.operation.code, core.operation.code);
  // GDA94 (geographic, EPSG:4283) and GDA2020 (7844): the same point given in either lands at the same place (practice).
  const gda = readFileSync(ROOT + "test/fixtures/gda/proj-8048.csv", "utf8").trim().split("\n").slice(1).map((l) => l.split(","));
  for (const [crs, k] of [["EPSG:4283", [3, 4]], ["EPSG:7844", [1, 2]]]) {
    const o = await fetchLayer(hostOf(), atlasOf({ crs, native: () => gda.map((r) => pt([+r[k[0]], +r[k[1]]])), wgs: () => [] }).call, { id: crs, bbox: [112, -44, 154, -10] }, { site: [[+gda[0][1], +gda[0][2]]] });
    assert.equal(o.geodesy.status, STATUS.tobler, crs);
    o.features.forEach((f, i) => assert.ok(m(f.geometry.coordinates, [+gda[i][1], +gda[i][2]]) < 0.01, `${crs} ${gda[i][0]}: ${m(f.geometry.coordinates, [+gda[i][1], +gda[i][2]])} m`));
  }
});

await test("one operation per layer, chosen at the site: a wide and a near answer, in either order, carry the same one", async () => {
  const set = mcz.filter((p) => M.distanceKm(p.server_wgs84, SOLENT[0]) < 40);
  const near = set.filter((p) => M.distanceKm(p.server_wgs84, SOLENT[0]) < 15);
  const codes = [];
  for (const order of [["wide", "near"], ["near", "wide"]]) {
    const host = hostOf();
    for (const which of order) {
      const pts = which === "wide" ? set : near;
      const o = await fetchLayer(host, atlasOf({ native: () => pts.map((p) => pt(p.native)), wgs: () => [] }).call, { id: "mcz", bbox: which === "wide" ? [-1.9, 50.35, -0.7, 51.05] : [-1.5, 50.6, -1.1, 50.8] }, { site: SOLENT, near: which === "near" });
      codes.push(o.geodesy.operation.code);
    }
  }
  assert.deepEqual([...new Set(codes)], [7710]);
});

await test("not read natively, said every way: native false, an accept_crs refusal, a CRS Tobler can't define, and axes in doubt", async () => {
  const wgs = () => [pt([-1.3, 50.7])];
  const refused = await fetchLayer(hostOf(), atlasOf({ crs: "EPSG:3395", stored: "EPSG:27700", nativeOk: false, reason: "stored in EPSG:3395, not in accept_crs", native: () => [], wgs }).call, { id: "x", bbox: [-1.4, 50.6, -1.2, 50.8] }, { site: SOLENT });
  assert.equal(refused.geodesy.status, STATUS.server);
  assert.match(refused.geodesy.why, /not in accept_crs/);
  const undefinedCrs = atlasOf({ crs: "EPSG:3395", stored: "EPSG:27700", native: () => [pt([-144722, 6533000])], wgs });
  const u = await fetchLayer(hostOf(), undefinedCrs.call, { id: "x", bbox: [-1.4, 50.6, -1.2, 50.8] }, { site: SOLENT });
  assert.equal(u.geodesy.status, STATUS.server);
  assert.match(u.geodesy.why, /can't define/);
  assert.equal(undefinedCrs.calls.filter((c) => c.tool === "fetch_features").length, 2, "asked again in WGS 84");
  // A northing given as an easting (axes swapped) lands nowhere near the search: refused, not swapped.
  const swapped = await fetchLayer(hostOf(), atlasOf({ native: () => [pt([93000, 446000])], wgs }).call, { id: "x", bbox: [-1.4, 50.6, -1.2, 50.8] }, { site: SOLENT });
  assert.equal(swapped.geodesy.status, STATUS.server);
  assert.match(swapped.geodesy.why, /axis order or units/);
  // A stored CRS the catalogue doesn't list (or Tobler can't read): asked once, in WGS 84, and said.
  const unlisted = atlasOf({ stored: null, native: () => [], wgs });
  const ul = await fetchLayer(hostOf(), unlisted.call, { id: "x", bbox: [-1.4, 50.6, -1.2, 50.8] }, { site: SOLENT });
  assert.equal(ul.geodesy.status, STATUS.server);
  assert.match(ul.geodesy.why, /stored coordinate system isn't listed/);
  assert.deepEqual(unlisted.calls.filter((c) => c.tool === "fetch_features").map((c) => !!c.native), [false]);
  // Without the registry or the tables: the server's, said.
  const bare = await fetchLayer({ readers: { default: "atlas" } }, atlasOf({ native: () => [], wgs }).call, { id: "x", bbox: [-1.4, 50.6, -1.2, 50.8] });
  assert.equal(bare.geodesy.status, STATUS.server);
});

await test("WGS 84 by declaration: a hosted copy keeps its conversion record; Web Mercator is converted; UTM on WGS 84 is a conversion", async () => {
  const r = readerFor(hostOf());
  const hosted = await readLayer(r, { native: true, native_crs: "EPSG:4326", crs_basis: "stored", conversion: { from: "EPSG:27700", operation: "OSGB36 to WGS 84 (6)", accuracy_m: 2 }, features: [pt([-1.3, 50.7])] }, { site: SOLENT });
  assert.equal(hosted.geodesy.status, STATUS.declared);
  assert.equal(hosted.geodesy.conversion.operation, "OSGB36 to WGS 84 (6)");
  const merc = await readLayer(r, { native: true, native_crs: "EPSG:3857", features: [pt([-144715.338, 6568397.781])] }, { site: SOLENT, bbox: [-1.4, 50.6, -1.2, 50.8] });
  assert.equal(merc.geodesy.status, STATUS.declared);
  assert.ok(m(merc.features[0].geometry.coordinates, [-1.3, 50.7]) < 1);
  const utm = await readLayer(r, { native: true, native_crs: "EPSG:32630", features: [pt([620000, 5617000])] }, { site: SOLENT, bbox: [-1.5, 50.5, -1.1, 50.9] });
  assert.equal(utm.geodesy.status, STATUS.conversion);
  assert.equal(utm.geodesy.accuracy_m, 2);
});

await test("the tolerance is sent in the stored CRS's own units: metres in BNG, degrees in GDA94, and at most 5 m close in", async () => {
  const r = readerFor(hostOf());
  assert.deepEqual(toleranceFor(await r.definition(27700), 60, [-1.3, 50.7]), { native: 60, units: "metre", m: 60 });
  const deg = toleranceFor(await r.definition(4283), 60, [149, -35.3]);
  assert.equal(deg.units, "degree");
  assert.ok(deg.native > 0.0004 && deg.native < 0.0006, `${deg.native}`);
  const a = atlasOf({ native: () => [pt([447000, 98000])], wgs: () => [] });
  await fetchLayer(hostOf(), a.call, { id: "x", bbox: [-1.9, 50.35, -0.7, 51.05] }, { site: SOLENT });
  await fetchLayer(hostOf(), a.call, { id: "x", bbox: [-1.4, 50.6, -1.2, 50.8] }, { site: SOLENT, near: true });
  const asks = a.calls.filter((c) => c.tool === "fetch_features");
  assert.ok(asks[0].native_tolerance > 50 && asks[0].native_tolerance < 120, `${asks[0].native_tolerance}`);
  assert.equal(asks[1].native_tolerance, 5);
  assert.ok(asks[0].accept_crs.includes(27700) && asks[0].accept_crs.includes(4283) && asks[0].accept_crs.includes(28355));
});

await test("a boundary shared by the site and a layer read by two statuses isn't 'crosses': it's along the site boundary", async () => {
  // The site in Tobler's own WGS 84; the layer's copy of the same edge as the server shifted it, 1.5 m off.
  const sq = (dx) => ({ type: "Polygon", coordinates: [[[-1.3 + dx, 50.7], [-1.29 + dx, 50.7], [-1.29 + dx, 50.71], [-1.3 + dx, 50.71], [-1.3 + dx, 50.7]]] });
  const site = sq(0), dx = 1.5 / (M.degreeKm(50.7).lon * 1000);
  const neighbour = { type: "Polygon", coordinates: [[[-1.29 - dx, 50.7], [-1.28, 50.7], [-1.28, 50.71], [-1.29 - dx, 50.71], [-1.29 - dx, 50.7]]] };
  const acc = combinedAccuracy(siteAccuracy({}), fetchedAccuracy({ geodesy: { status: STATUS.server, accuracy_m: null } }));
  const r = relationFields(site, neighbour, 0, { accuracy: acc });
  assert.ok(r.on_edge, JSON.stringify(r));
  assert.ok(!isOnSite(r));
});

await test("the record travels: positions on the query, the data pack's lineage, and the share link keeps them", async () => {
  const out = await readLayer(readerFor(hostOf()), { native: true, native_crs: "EPSG:27700", features: [pt(mcz[0].native)] }, { site: SOLENT, bbox: [-10, 48, 3, 57] });
  const pos = positionsOf({ meta: { geodesy: out.geodesy } });
  assert.equal(pos.status, STATUS.tobler);
  assert.equal(pos.native_crs, "EPSG:27700");
  assert.ok(pos.operation.code && pos.accuracy_m === statusAccuracy(out.geodesy.operation));
  assert.match(positionsLineage(pos), /read in the layer's own coordinates \(EPSG:27700\) and taken to WGS 84 by Tobler with OSGB36 to WGS 84/);
  assert.match(positionsLineage(pos, { outside_area: true }), /outside that operation's area of use/);
  assert.match(positionsLineage(null), /before 12 Dec 2026/);
  const rec = { tobler_run: { id: "R1", site: { name: "x" }, flags: [], checked: [{ dataset: "MCZ", result: "features", positions: pos }], positions: { by_status: { [STATUS.tobler]: 1 }, operations: [pos.operation], layers: 1 },
    checks: [{ id: "c", label: "c", sources: [{ dataset: "MCZ", atlas_id: "a", positions: pos }] }], data_gaps: [] }, features: [] };
  const slim = slimRun(rec);
  assert.deepEqual(slim.tobler_run.positions.by_status, { [STATUS.tobler]: 1 });
  assert.equal(slim.tobler_run.checks[0].sources[0].positions.status, STATUS.tobler);
  assert.equal(slim.tobler_run.checked[0].positions.status, STATUS.tobler);
});

await test("I16 (invariant 15, phase 1): a kept layer is read with no get_dataset, and the same tolerance as when the atlas was asked", async () => {
  const he = json("test/fixtures/control-points/historic-england-listed.json").points;
  const at = he[0].service_wgs84;
  const args = { id: "he", bbox: [at[0] - 0.2, at[1] - 0.2, at[0] + 0.2, at[1] + 0.2] };
  const ask = async (host) => { const a = atlasOf({ native: () => he.map((p) => pt(p.geometry_27700)), wgs: () => [] }); const out = await fetchLayer(host, a.call, args, { site: [at] }); return { out, calls: a.calls }; };
  const looked = await ask(hostOf());
  const kept = await ask({ ...hostOf(), keptLayers: async () => ({ he: { stored_crs: 27700, taken: "2026-12-15" } }) });
  assert.ok(looked.calls.some((c) => c.tool === "get_dataset"), "unkept: looked up, as before");
  assert.deepEqual(kept.calls.filter((c) => c.tool === "get_dataset"), [], "kept: the atlas isn't asked about the layer");
  const tol = (c) => c.calls.find((x) => x.tool === "fetch_features").native_tolerance;
  assert.equal(tol(kept), tol(looked));
  assert.deepEqual(kept.out.features.map((f) => f.geometry.coordinates), looked.out.features.map((f) => f.geometry.coordinates));
  // Kept with no stored CRS: no tolerance, as when the atlas didn't say; still no lookup.
  const bare = await ask({ ...hostOf(), keptLayers: async () => ({ he: { taken: "2026-12-15" } }) });
  assert.equal(bare.calls.filter((c) => c.tool === "get_dataset").length, 0);
  assert.equal(tol(bare), undefined);
  // The atlas down for get_dataset makes no difference to a kept layer.
  const down = atlasOf({ native: () => he.map((p) => pt(p.geometry_27700)), wgs: () => [] });
  const call = async (tool, a) => { if (tool === "get_dataset") throw new Error("atlas 503"); return down.call(tool, a); };
  const h = { ...hostOf(), keptLayers: async () => ({ he: { stored_crs: 27700, taken: "2026-12-15" } }) };
  const o2 = await fetchLayer(h, call, args, { site: [at] });
  assert.deepEqual(o2.features.map((f) => f.geometry.coordinates), looked.out.features.map((f) => f.geometry.coordinates));
});

await test("a layer looked up while it's being found is taken, so the one brought in keeps the record it was found with", async () => {
  const host = hostOf();
  const he = json("test/fixtures/control-points/historic-england-listed.json").points;
  const at = he[0].service_wgs84;
  await fetchLayer(host, atlasOf({ native: () => he.map((p) => pt(p.geometry_27700)), wgs: () => [] }).call, { id: "found", bbox: [at[0] - 0.2, at[1] - 0.2, at[0] + 0.2, at[1] + 0.2] }, { site: [at] });
  assert.equal((await keptRecordFor(host, "found")).stored_crs, 27700);
  takeKept(host, "carried", { stored_crs: 28992, taken: "2026-12-01" });
  assert.equal((await keptRecordFor(host, "carried")).taken, "2026-12-01");
  // The catalogue's file wins over a record taken this session.
  const h2 = { ...hostOf(), keptLayers: async () => ({ x: { taken: "file" } }) };
  takeKept(h2, "x", { taken: "session" });
  assert.equal((await keptRecordFor(h2, "x")).taken, "file");
});


await test("invariant 15, phase 2: Tobler's own reader gives the same features as the atlas route, says who read it, and falls back", async () => {
  const he = json("test/fixtures/control-points/historic-england-listed.json").points;
  const at = he[0].service_wgs84;
  const args = { id: "he", bbox: [at[0] - 0.2, at[1] - 0.2, at[0] + 0.2, at[1] + 0.2], limit: 100 };
  const kept = { he: { service: { protocol: "arcgis-featureserver", url: "https://services.arcgis.com/x/FeatureServer/0", layer: "" }, stored_crs: 27700, taken: "2026-12-16" },
    copy: { service: { protocol: "geojson", url: "https://pushpingeo.github.io/ai-living-world-atlas/data/f/x/index.json", layer: "", atlas_copy: true }, taken: "2026-12-16" } };
  const esri = { spatialReference: { wkid: 27700, latestWkid: 27700 }, features: he.map((p) => ({ attributes: {}, geometry: { x: p.geometry_27700[0], y: p.geometry_27700[1] } })) };
  const asked = [];
  const publisherFetch = async (url) => { asked.push(url); const body = url.includes("?f=json") ? { sourceSpatialReference: { wkid: 27700, latestWkid: 27700 } } : esri;
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body), json: async () => body }; };
  const atlas = atlasOf({ native: () => he.map((p) => pt(p.geometry_27700)), wgs: () => [] });
  const viaAtlas = await fetchLayer({ ...hostOf(), keptLayers: async () => kept }, atlas.call, args, { site: [at] });
  assert.equal(viaAtlas.read_by, "atlas", "the atlas route, asked for by name (the checks and shadows)");
  const n0 = atlas.calls.length;
  const own = await fetchLayer({ ...hostOf(), keptLayers: async () => kept, readerMode: "publisher", publisherFetch }, atlas.call, args, { site: [at] });
  assert.equal(atlas.calls.length, n0, "the publisher's own service, the atlas not asked");
  assert.equal(own.read_by, "publisher");
  assert.ok(asked.some((u) => /outSR=27700&f=json&maxAllowableOffset=/.test(u)), "natively, with the tolerance in the stored CRS's units");
  assert.equal(own.geodesy.status, viaAtlas.geodesy.status);
  assert.deepEqual(own.features.map((f) => f.geometry.coordinates), viaAtlas.features.map((f) => f.geometry.coordinates), "the same positions by either route");
  // The publisher fails: never asked through the atlas (phase 4, Rob 16 Dec 22:27: no fallback), whatever a host says.
  const down = async () => { throw new Error("ECONNRESET"); };
  const n1 = atlas.calls.length;
  for (const readerFallback of ["atlas", null, undefined]) {
    await assert.rejects(fetchLayer({ ...hostOf(), keptLayers: async () => kept, readerMode: "publisher", publisherFetch: down, readerFallback }, atlas.call, args, { site: [at] }), /ECONNRESET/, "no fallback: not checked, said why");
  }
  // The atlas's own hosted copy with no pin isn't read through the atlas either.
  await assert.rejects(fetchLayer({ ...hostOf(), keptLayers: async () => kept, readerMode: "publisher", publisherFetch: down }, atlas.call, { ...args, id: "copy" }, { site: [at] }), /hasn't pinned/);
  // No rule at all (readers.json didn't load, F112): not checked, said why, and the atlas isn't asked.
  for (const readers of [undefined, null, {}]) {
    await assert.rejects(fetchLayer({ ...hostOf(), readers, keptLayers: async () => kept }, atlas.call, args, { site: [at] }), /Not read: Tobler's list of who reads each layer didn't load/);
  }
  assert.equal(atlas.calls.length, n1, "the atlas was never asked");
});

await test("invariant 15, phase 2: a WFS that answers only 1.0.0 (readers.json hosts) is read natively in 1.0.0 and taken to WGS 84 by Tobler", async () => {
  const { routeFor } = await import("../js/nativefeatures.js");
  const readers = json("catalogue/readers.json");
  const kept = { d: { service: { protocol: "wfs", url: "https://maps.derby.gov.uk/wfs/wfs.exe", layer: "ns:Sites", format: "application/json" }, stored_crs: 27700, taken: "2026-12-16" } };
  const host = { ...hostOf(), keptLayers: async () => kept, readers: { ...readers, default: "publisher" } };
  const r = await routeFor(host, "d");
  assert.equal(r.by, "publisher"); assert.equal(r.rule.wfs_version, "1.0.0"); assert.equal(r.fallback, false);
  const asked = [];
  // Derby's answer as seen 16 Dec: British National Grid, named, whatever was asked.
  const body = { type: "FeatureCollection", features: [pt([434360, 339650], { n: "a" })], crs: { type: "name", properties: { name: "EPSG:27700", units: "m" } } };
  const publisherFetch = async (url) => { asked.push(url); return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body), json: async () => body }; };
  const out = await fetchLayer({ ...host, publisherFetch }, async () => { throw new Error("atlas not asked"); }, { id: "d", bbox: [-1.5, 52.955, -1.48, 52.975], limit: 100 }, { site: [[-1.49, 52.965]] });
  assert.match(asked[0], /version=1\.0\.0&bbox=-1\.500000,52\.955000,-1\.480000,52\.975000$/);
  assert.equal(out.read_by, "publisher"); assert.equal(out.geodesy.status, STATUS.tobler); assert.equal(out.features.length, 1);
  const [lon, lat] = out.features[0].geometry.coordinates;
  assert.ok(lon > -1.5 && lon < -1.48 && lat > 52.94 && lat < 52.975, `lands in Derby, in the box asked: ${lon}, ${lat}`);
});

console.log(`${passed} native features tests passed`);
