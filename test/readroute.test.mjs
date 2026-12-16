// A whole run reads its kept layers as invariant 15 says (phase 1: no get_dataset for a kept layer; phase 2: the
// publisher's own service when catalogue/readers.json says so), through the run's own data tools, not only when
// js/nativefeatures.js is called directly (16 Dec: the run's data tools didn't pass the kept records on, so phase 1's
// test passed while runs still asked the atlas). The contamination desk study from the golden records, on its fake atlas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const F = await import("./runfakes.mjs");
const { runScreening } = await import("../js/ntrrun.js");
const G = await import("../js/geometry.js");
const M = await import("../js/measure.js");
const turf = await import("../js/vendor/turf.js");

const t = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };
const NOW = () => "2026-12-16T09:00:00.000Z";
const kept = JSON.parse(readFileSync(new URL("../catalogue/kept.json", import.meta.url), "utf8")).layers;
const readers = JSON.parse(readFileSync(new URL("../catalogue/readers.json", import.meta.url), "utf8"));
const { offline } = await import("./epsg-offline.mjs");
const tables = { epsg: offline(), grids: JSON.parse(readFileSync(new URL("../catalogue/grids.json", import.meta.url), "utf8")), readableCrs: JSON.parse(readFileSync(new URL("../catalogue/readable-crs.json", import.meta.url), "utf8")) };
const C = [-1.08, 53.9];
const SPZ = "6c3e0babf56f294e", TIP = "3a4c49302d01deb3";
const Ft = (geometry, properties) => ({ type: "Feature", geometry, properties });

async function study(extra = {}) {
  const asked = [];
  const atlas = async (tool, args) => {
    asked.push({ tool, id: args.id });
    if (tool !== "fetch_features") return F.atlas(tool, args);
    if (args.id === TIP) return { returned: 1, features: [Ft(M.circle(M.destination(C, 0.3, 0), 0.05).geometry, { site_name: "Station Road tip", hld_ref: "EAHLD1" })] };
    if (args.id === SPZ) return { returned: 1, features: [Ft(turf.bboxPolygon([-1.1, 53.89, -1.06, 53.91]).geometry, { number: "2" })] };
    return { returned: 0, features: [] };
  };
  const profile = JSON.parse(F.read("../catalogue/industries/energy.json"));
  const entry = profile.skills_offered.find((x) => x.id === "contamination-desk-study");
  const model = F.scriptedModel([() => F.final("Nothing to add.\n\n```json\n{\"decision\":\"no linkages found\",\"decision_why\":\"test\",\"flags\":[],\"checked\":[],\"data_gaps\":[]}\n```")]);
  const yard = { name: "Old works", feature: G.squareAround(C, 0.04, 0), origin: { method: "drawn" } };
  const d = { id: null, label: "contamination desk study", row: false, scale: entry.scale, footprint_km: 0.1, extends: [], scale_why: "the study's own scale" };
  let rec = null;
  rec = await runScreening({ broughtIn: [], host: { ...F.host(), atlas, profile: () => profile, keptLayers: async () => kept, readers, fetchFn: async () => ({ ok: true, json: async () => ({ samples: [] }) }), ...extra },
    site: yard, asset: d, skill: F.privateSkill("contamination-desk-study"), study: entry, callClaude: model, runId: "R9", inputs: { asset_type: "other", asset_label: "contamination desk study" }, now: NOW });
  return { rec: rec.record || rec, asked };
}

await t("phase 1, through a whole run: no get_dataset for a layer Tobler kept", async () => {
  const { rec, asked } = await study({ ...tables, readerMode: "atlas" });
  const run = rec.tobler_run;
  assert.ok(run.layers?.[SPZ] && run.layers?.[TIP], "both layers are in the record's layers table");
  const looked = asked.filter((a) => a.tool === "get_dataset" && kept[a.id]).map((a) => a.id);
  assert.deepEqual(looked, [], `get_dataset asked for kept layers: ${looked.join(", ")}`);
  assert.equal(run.layers[SPZ].read_by, "atlas", "the atlas route, asked for");
});

await t("catalogue/readers.json: the publisher route is the default (Rob, 16 Dec 10:50), with no fallback to the atlas (phase 4, 22:27)", () => {
  assert.equal(readers.default, "publisher");
  assert.equal(readers.fallback, "none");
});

await t("phase 2, through a whole run: readers.json's publisher route reads the publisher's service, and the record says so", async () => {
  // The Environment Agency's source protection zones, as its ArcGIS server answers in British National Grid.
  const asked = [];
  const ring = [[460000, 449000], [460000, 451000], [462000, 451000], [462000, 449000], [460000, 449000]]; // clockwise: an Esri outer ring
  const publisherFetch = async (url) => {
    asked.push(url);
    // This run's host has no EPSG registry or CRS tables, so layers are read in WGS 84 (f=geojson), as the server converts.
    const geojson = /f=geojson/.test(url);
    const body = /\?f=json$/.test(url) ? { sourceSpatialReference: { wkid: 27700, latestWkid: 27700 } }
      : url.startsWith(kept[SPZ].service.url) ? (geojson ? { type: "FeatureCollection", features: [Ft(turf.bboxPolygon([-1.1, 53.89, -1.06, 53.91]).geometry, { number: "2" })] }
        : { spatialReference: { wkid: 27700, latestWkid: 27700 }, features: [{ attributes: { number: "2" }, geometry: { rings: [ring] } }] })
      : geojson ? { type: "FeatureCollection", features: [] } : { spatialReference: { wkid: 27700, latestWkid: 27700 }, features: [] };
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body), json: async () => body };
  };
  const { rec, asked: atlasAsked } = await study({ ...tables, readerMode: "publisher", publisherFetch });
  const run = rec.tobler_run;
  assert.equal(run.layers[SPZ].read_by, "publisher");
  assert.ok(asked.some((u) => u.startsWith(kept[SPZ].service.url) && /outSR=27700/.test(u)), "the publisher was asked natively");
  assert.ok(!atlasAsked.some((a) => a.tool === "fetch_features" && a.id === SPZ), "the atlas wasn't asked for it");
  const row = run.checked.find((c) => /Source Protection/i.test(c.dataset || ""));
  assert.equal(row?.read_by, "publisher", "the checked row says who read it");
});
await t("phase 3, through a whole run: with pins on, the atlas's hosted copies are read from Tobler's pinned snapshots", async () => {
  // Pins switched on 16 Dec ~21:15 while the run's data tools didn't pass them on: records named the snapshot but the
  // copies were still read through the atlas (the gate on main). The EA's pollution incidents, as a snapshot of one tile.
  const { createHash } = await import("node:crypto");
  const { gzipSync } = await import("node:zlib");
  const ID = "d4e38afd394a1bf4";
  const tile = gzipSync(JSON.stringify({ type: "FeatureCollection", features: [Ft({ type: "Point", coordinates: M.destination(C, 0.2, 90) }, { incident: "Test incident" })] }));
  const index = Buffer.from(JSON.stringify({ atlas_source: { conversion: { from: "EPSG:27700" } }, snapshot: { date: "2026-12-04" },
    tiles: [{ key: "-2_53", bbox: [-2, 53, -1, 54], n: 1, sha256: createHash("sha256").update(tile).digest("hex"), bytes: tile.length }] }));
  const pins = { read: "pinned", osm: {}, hosted: { [ID]: { atlas_folder: "ea-pollution-incidents", snapshot: "2026-12-04", index_sha256: createHash("sha256").update(index).digest("hex") } } };
  const files = [];
  const publisherFetch = async (url) => {
    if (!url.includes("/files/ea-pollution-incidents/2026-12-04/")) return new Response(JSON.stringify({ type: "FeatureCollection", features: [] }), { status: 200 });
    files.push(url.split("/").pop());
    return new Response(url.endsWith("index.json") ? index : tile, { status: 200 });
  };
  const { rec, asked } = await study({ ...tables, readerMode: "atlas", pins, publisherFetch });
  const run = rec.tobler_run;
  assert.equal(run.layers[ID].read_by, "Tobler's pinned copy (2026-12-04)");
  assert.equal(run.layers[ID].service.protocol, "tiles");
  assert.ok(!asked.some((a) => a.tool === "fetch_features" && a.id === ID), "the atlas wasn't asked for the pinned copy");
  assert.deepEqual(files.sort(), ["-2_53.json.gz", "index.json"]);
  // And with pins off, as before: the atlas route.
  const off = await study({ ...tables, readerMode: "atlas", pins: { ...pins, read: "atlas" }, publisherFetch });
  assert.equal(off.rec.tobler_run.layers[ID].read_by, "atlas");
});

// Phase 4 (Rob, 16 Dec 22:27): the run with the atlas off except finding. catalogue/readers.json as it stands (the
// publisher route, no fallback); the atlas answers finding only and refuses the rest, as the gate's --atlas=off does.
const FINDING = ["find_datasets", "lookup_layer", "get_dataset"];
await t("phase 4, through a whole run: with the atlas off except finding, no check asks it, and a failed publisher reads not checked", async () => {
  const publisherFetch = (fail) => async (url) => {
    if (fail && url.startsWith(kept[SPZ].service.url)) throw new Error("ECONNRESET");
    const body = /\?f=json$/.test(url) ? { sourceSpatialReference: { wkid: 27700, latestWkid: 27700 } } : /f=geojson/.test(url) ? { type: "FeatureCollection", features: [] } : { spatialReference: { wkid: 27700, latestWkid: 27700 }, features: [] };
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body), json: async () => body };
  };
  for (const fail of [false, true]) {
    const refused = [];
    const { rec, asked } = await study({ ...tables, readerMode: undefined, publisherFetch: publisherFetch(fail),
      atlas: async (tool, args) => { if (!FINDING.includes(tool)) { refused.push(`${tool} ${args.id || ""}`); throw new Error("refused: the atlas is off"); } return F.atlas(tool, args); } });
    const run = rec.tobler_run;
    assert.deepEqual(refused, [], `refused atlas calls: ${refused.join(", ")}`);
    assert.deepEqual(asked.filter((a) => a.tool === "get_dataset" && kept[a.id]).map((a) => a.id), [], "no lookup for a kept layer");
    const viaAtlas = run.checked.filter((c) => /^atlas/.test(c.read_by || ""));
    assert.deepEqual(viaAtlas.map((c) => c.dataset), [], "no check line read through the atlas");
    const spz = run.checked.find((c) => /Source Protection/i.test(c.dataset || ""));
    if (fail) { assert.equal(spz.result, "not checked"); assert.match(spz.why || "", /ECONNRESET|didn't answer/); }
    else assert.equal(spz.read_by, "publisher");
  }
});

// A layer being found (an offer's look, a bring-in, a place search) isn't kept yet: it's looked up once (get_dataset, the
// finding Rob allowed) and read by Tobler from the publisher, never through fetch_features.
await t("phase 4: a layer not kept is looked up, then read from its publisher; its record is kept for a bring-in", async () => {
  const { fetchLayer, keptRecordFor } = await import("../js/nativefeatures.js");
  const asked = [];
  const call = async (tool, args) => { asked.push(tool); if (tool === "get_dataset") return { id: args.id, title: "Found layer", publisher: "A council", licence: "OGL", endpoints: [{ protocol: "arcgis-featureserver", url: "https://services.arcgis.com/x/arcgis/rest/services/Found/FeatureServer/0", layer: "" }] }; throw new Error(`refused: ${tool}`); };
  const urls = [];
  const publisherFetch = async (url) => { urls.push(url); const body = { type: "FeatureCollection", features: [Ft({ type: "Point", coordinates: C }, { name: "x" })] }; return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body), json: async () => body }; };
  const host = { readers, keptLayers: async () => ({}), publisherFetch };
  const out = await fetchLayer(host, call, { id: "found1", bbox: [-1.1, 53.89, -1.06, 53.91], limit: 50 }, { site: [C] });
  assert.equal(out.read_by, "publisher");
  assert.deepEqual(asked, ["get_dataset"], "looked up once, never fetched through the atlas");
  assert.ok(urls.some((u) => u.startsWith("https://services.arcgis.com/x/")), "read from the publisher");
  assert.equal((await keptRecordFor(host, "found1"))?.service?.url, "https://services.arcgis.com/x/arcgis/rest/services/Found/FeatureServer/0", "the record is kept for a bring-in");
  await fetchLayer(host, call, { id: "found1", bbox: [-1.1, 53.89, -1.06, 53.91], limit: 50 }, { site: [C] });
  assert.deepEqual(asked, ["get_dataset"], "looked up once per host");
  // The atlas's own copy with no pin: not checked, not read through the atlas.
  const copyCall = async (tool, args) => { if (tool === "get_dataset") return { id: args.id, title: "Copy", endpoints: [{ protocol: "geojson", url: "https://pushpingeo.github.io/ai-living-world-atlas/data/f/x/index.json" }] }; throw new Error(`refused: ${tool}`); };
  await assert.rejects(fetchLayer({ readers, keptLayers: async () => ({}), publisherFetch }, copyCall, { id: "copy1", bbox: [-1.1, 53.89, -1.06, 53.91], limit: 50 }, { site: [C] }), /hasn't pinned/);
});
console.log("read route tests passed");
