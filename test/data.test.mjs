// Tests for the catalogue tools (find_data, get_data) and confidence inherited from a place, with the atlas faked.
// The Mars case (17 Nov): a platform point, a 20 km circle round it, then "any thermal anomalies?".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as R from "../js/reference.js";
import { createPlaceTools } from "../js/placetools.js";
import { keyAttributes, geometryDistanceKm, aroundSiteKm2 } from "../js/datatools.js";
import { rateConfidence } from "../js/confidence.js";
import * as G from "../js/geometry.js";
import { readCatalogue } from "./catalogue.mjs";
import * as M from "../js/measure.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const trusted = JSON.parse(readFileSync(new URL("../catalogue/trusted.json", import.meta.url)));
const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));

const MARS = [-89.2229, 28.1698];
const VIIRS = { id: "cddf4d1585ae354c", title: "Satellite (VIIRS) Thermal Hotspots and Fire Activity", publisher: "NASA", publisher_type: "curated-collection", coverage: "global", capabilities: ["query", "time"], licence: "This work is licensed under the Esri Master License Agreement. View Summary | View Terms of Use" };
const WMS = { id: "wms1", title: "Thermal Stress Percentage", publisher: "NOAA", capabilities: ["render"], licence: "x" };
const OPEN = { id: "open1", title: "Biologically Sensitive Underwater Feature", publisher: "NOAA National Centers for Environmental Information", capabilities: ["query"], licence: "Public domain: a work of the U.S. federal government" };
const LOCAL = { id: "loc1", title: "Thermal springs", publisher: "Some County", capabilities: ["query"], licence: "not stated" };
const firmsCalls = [];
let firmsDown = false;
async function firms({ source, bbox, days }) {
  firmsCalls.push({ source, bbox, days });
  if (firmsDown) throw new Error("NASA FIRMS didn't answer: timeout");
  const at = (km, brg) => M.destination(MARS, km, brg);
  if (source !== "VIIRS_NOAA20_NRT") return { type: "FeatureCollection", features: [] };
  return { type: "FeatureCollection", features: [
    { type: "Feature", geometry: { type: "Point", coordinates: at(2, 45) }, properties: { acquired_utc: "2026-11-16 07:12 UTC", frp: 6.3, confidence: "n", satellite: "N20" } },
    { type: "Feature", geometry: { type: "Point", coordinates: at(60, 270) }, properties: { acquired_utc: "2026-11-15 19:04 UTC", frp: 1.1, confidence: "l", satellite: "N20" } },
  ] };
}
const atlasCalls = [];
let overloadOnce = false;
let mayBeMore = false; // the atlas's may_be_more on the next generic fetch_features
async function atlas(tool, args) {
  atlasCalls.push([tool, args]);
  if (overloadOnce) { overloadOnce = false; throw new Error("atlas: D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window."); }
  if (tool === "find_datasets" && args.concept === "pipeline") return { matches: 1, results: [{ id: "pipe", title: "UKCS pipelines", publisher: "North Sea Transition Authority", publisher_type: "regulator", capabilities: ["query"], geometry: ["line"], licence: "NSTA Open User Licence" }] };
  if (tool === "find_datasets" && args.concept) return { matches: 0, results: [] };
  if (tool === "fetch_features" && args.id === "pipe") {
    // A 10 km square field at Mars: 4 lines inside, 8 just outside its east edge (0.5–4 km), 3 far away (25 km).
    const east = M.destination(MARS, 5, 90)[0];
    const kmE = (km) => east + km / 98.2; // degrees of longitude per km at 28° N, near enough for a fixture
    const line = (x, name) => ({ type: "Feature", geometry: { type: "LineString", coordinates: [[x, MARS[1] - 0.01], [x, MARS[1] + 0.01]] }, properties: { name } });
    const inside = [0, 1, 2, 3].map((i) => line(MARS[0] + i * 0.01, `Flowline ${i}`));
    const near = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((km) => line(kmE(km), `Export ${km}`));
    const far = [25, 26, 27].map((km) => line(kmE(km), `Far ${km}`));
    return { returned: 15, features: [...far, ...near, ...inside] };
  }
  if (tool === "find_datasets") {
    if (/viirs|thermal/i.test(args.text)) return { matches: 5, results: [WMS, VIIRS, { ...VIIRS, id: "dup" }, LOCAL, OPEN] };
    if (/sensitive/i.test(args.text)) return { matches: 2, results: [LOCAL, OPEN] };
    return { matches: 0, results: [] };
  }
  if (tool === "fetch_features" && args.id === "he") {
    // Historic England's conservation areas (9 Dec): a placeholder over a whole council with no data, one real area
    // 1 km away. Green Belt: GB_Name is the Green Belt's urban core.
    const sq = (lon, lat, d) => ({ type: "Polygon", coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]] });
    const east = M.destination(MARS, 1.5, 90);
    return { returned: 3, features: [
      { type: "Feature", geometry: sq(MARS[0], MARS[1], 0.2), properties: { NAME: "No data available for publication by HE", LPA: "Leeds" } },
      { type: "Feature", geometry: sq(east[0], east[1], 0.002), properties: { NAME: "Chapel Allerton", LPA: "Leeds" } },
      { type: "Feature", geometry: sq(MARS[0], MARS[1], 0.3), properties: { NAME: "South West Hampshire Green Belt", LPA: "Dorset" } },
    ] };
  }
  if (tool === "fetch_features") {
    if (args.id === "broken") throw new Error("atlas: Couldn't fetch features");
    // Three detections: one 3 km from the platform, one 15 km, one 40 km (outside a 20 km circle).
    const at = (km, brg) => M.destination(MARS, km, brg);
    const more = mayBeMore; mayBeMore = false;
    return { returned: 3, ...(more ? { may_be_more: true } : {}), features: [
      { type: "Feature", geometry: { type: "Point", coordinates: at(15, 90) }, properties: { OBJECTID: 2, acq_date: 1763337600000, confidence: "nominal", frp: 3.1, satellite: "N" } },
      { type: "Feature", geometry: { type: "Point", coordinates: at(3, 0) }, properties: { OBJECTID: 1, acq_date: 1763337600000, confidence: "high", frp: 12.4, satellite: "N", daynight: "N" } },
      { type: "Feature", geometry: { type: "Point", coordinates: at(40, 180) }, properties: { OBJECTID: 3, acq_date: 1763337600000 } },
    ] };
  }
  throw new Error(`unexpected ${tool}`);
}

function host() {
  const list = [];
  let shown = [];
  return {
    ref, readers: { default: "atlas" }, anchors: [], headers: {}, list, atlas, firms, trusted, esri: false, esriLicence() { return this.esri; }, fetchFn: async () => ({ ok: true, json: async () => [] }),
    places: () => list,
    findPlace: (n) => list.find((p) => p.name.toLowerCase() === String(n).toLowerCase()),
    skillText: () => "",
    onCandidates: (l) => { shown = l; },
    shown: () => shown,
    addPlace({ feature, origin }) { const p = { name: `${feature.geometry.type === "Point" ? "Point" : "Area"} ${list.length + 1}`, feature, origin, status: "proposed", edits: [] }; list.push(p); return p; },
    view: () => [-90, 27.5, -88.5, 28.8],
  };
}

await test("a circle built on a high-confidence point is high confidence (was low)", async () => {
  const h = host();
  h.list.push({ name: "Point 1", feature: turf.point(MARS), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const r = await t.exec("make_place", { anchor: "Point 1", shape: "circle", radius_km: 20, words: "20 km", match: "settlement_or_region", reason: "round the platform" });
  assert.equal(r.confidence, "high", JSON.stringify(r.why));
  assert.match(r.why[0], /built on Point 1/);
});

await test("inherited confidence: drawn places count as high, offsets cap at medium, failed checks at low", () => {
  assert.equal(rateConfidence({ inherit: { name: "Area 1", drawn: true } }).confidence, "high");
  assert.equal(rateConfidence({ inherit: { name: "Area 1", confidence: "medium" } }).confidence, "medium");
  assert.equal(rateConfidence({ inherit: { name: "Area 1", confidence: "high" }, offset: true }).confidence, "medium");
  assert.equal(rateConfidence({ inherit: { name: "Area 1", confidence: "high" }, checks: [{ pass: false }] }).confidence, "low");
  // A medium place doesn't rise to high from checks on a shape built round it.
  assert.equal(rateConfidence({ inherit: { name: "Area 1", confidence: "medium" }, checks: [{ pass: true, tight: true, direction: "N" }] }).confidence, "medium");
});

await test("find_data: trusted NASA FIRMS first, Esri-licensed copies left out (and said so), trusted publishers before local ones", async () => {
  const h = host();
  const t = createPlaceTools(h);
  const r = await t.exec("find_data", { text: "thermal" });
  assert.equal(r.datasets[0].title, "Active fires and thermal hotspots, VIIRS 375 m (NASA FIRMS)");
  assert.equal(r.datasets[0].trusted, true);
  assert.equal(r.datasets[0].licence_class, "open");
  assert.ok(!r.datasets.some((d) => d.title === VIIRS.title), "Esri copy left out");
  assert.match(r.left_out, /1 dataset under Esri's Master License Agreement/);
  const titles = r.datasets.map((d) => d.title);
  assert.ok(titles.indexOf(OPEN.title) < titles.indexOf(LOCAL.title), titles.join(" | "));
  assert.equal(r.datasets.find((d) => d.title === LOCAL.title).licence_class, "unknown");
  assert.equal(r.datasets.at(-1).can_fetch, false, "picture-only last");
  // With an Esri licence, the Esri copy comes back (once, duplicates folded).
  h.esri = true;
  const r2 = await t.exec("find_data", { text: "VIIRS" });
  assert.equal(r2.datasets.filter((d) => d.title === VIIRS.title).length, 1);
  assert.equal(r2.left_out, undefined);
});

await test("find_data says what was searched when nothing matches, and retries once when the atlas is overloaded", async () => {
  const h = host();
  const t = createPlaceTools(h);
  overloadOnce = true;
  const r = await t.exec("find_data", { text: "seismic" });
  assert.equal(r.datasets.length, 0);
  assert.match(r.note, /Nothing found for "seismic"/);
  assert.match(r.note, /^Nothing found for "/);
});

await test("get_data on NASA FIRMS: detections inside the circle, all sensors asked, days, attribution and time caveat", async () => {
  const h = host();
  h.list.push({ name: "Area 1", feature: M.circle(MARS, 20, { steps: 64 }), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "gas flaring", area: "Area 1" });
  const viirs = f.datasets.find((d) => /VIIRS 375/.test(d.title));
  firmsCalls.length = 0;
  const r = await t.exec("get_data", { dataset: viirs.id, place: "Area 1", days: 3 });
  assert.deepEqual(firmsCalls.map((c) => c.source).sort(), ["VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT", "VIIRS_SNPP_NRT"]);
  assert.ok(firmsCalls.every((c) => c.days === 3));
  assert.equal(r.inside_or_touching, 1);
  assert.equal(r.nearest[0].details.acquired_utc, "2026-11-16 07:12 UTC");
  assert.equal(r.days_checked, 3);
  assert.match(r.attribution, /NASA FIRMS/);
  assert.match(r.time_note, /last 3 days only/);
  assert.equal(r.trusted, true);
  assert.equal(h.shown().length, 1);
  // From the point with a 70 km reach: both.
  h.list.push({ name: "Point 2", feature: turf.point(MARS), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const r2 = await t.exec("get_data", { dataset: viirs.id, place: "Point 2", within_km: 50 });
  assert.equal(r2.within_distance, 1, "the 60 km one is outside 50 km");
  firmsDown = true;
  assert.match((await t.exec("get_data", { dataset: viirs.id, place: "Area 1" })).not_checked, /NASA FIRMS didn't answer/);
  firmsDown = false;
});

await test("get_data on an atlas dataset: measured from the place's edge, nearest first, dates readable; Esri copies refused", async () => {
  const h = host();
  h.esri = true;
  h.list.push({ name: "Area 1", feature: M.circle(MARS, 20, { steps: 64 }), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "VIIRS", area: "Area 1" });
  const esriCopy = f.datasets.find((d) => d.title === VIIRS.title);
  const r = await t.exec("get_data", { dataset: esriCopy.id, place: "Area 1" });
  assert.equal(r.inside_or_touching, 2);
  assert.equal(r.nearest[0].details.confidence, "high");
  assert.match(r.nearest[0].details.acq_date, /^\d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
  assert.match(r.time_note, /recent detections only/);
  assert.match(r.licence_note, /Esri licence/);
  const box = atlasCalls.filter(([tool]) => tool === "fetch_features").at(-1)[1].bbox;
  assert.ok(box[0] < -89.4 && box[2] > -89.03, box.join(","));
  h.list.push({ name: "Point 2", feature: turf.point(MARS), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const r2 = await t.exec("get_data", { dataset: esriCopy.id, place: "Point 2", within_km: 20 });
  assert.deepEqual(r2.nearest.map((c) => Math.round(c.distance_km)), [3, 15]);
  h.esri = false;
  assert.match((await t.exec("get_data", { dataset: esriCopy.id, place: "Area 1" })).not_checked, /Master License Agreement/);
});

await test("get_data reads a layer in its own coordinates through the place tools (phase B): an MCZ the server left unshifted moves, and the answer says how", async () => {
  const { offline } = await import("./epsg-offline.mjs");
  const { definitionFromCode } = await import("../js/nativeread.js");
  const pts = JSON.parse(readFileSync(new URL("./fixtures/control-points/mcz-unshifted.json", import.meta.url))).points;
  const p = pts.find((x) => x.name === "Selsey Bill and the Hounds");
  const { proj4 } = await import("../js/vendor/fileread.js");
  const grids = JSON.parse(readFileSync(new URL("../catalogue/grids.json", import.meta.url)));
  const unshifted = definitionFromCode(proj4, 27700, grids).unproject(p.native);
  const asked = [];
  const h = host();
  Object.assign(h, { epsg: offline(), grids, readableCrs: JSON.parse(readFileSync(new URL("../catalogue/readable-crs.json", import.meta.url))) });
  h.atlas = async (tool, args) => {
    if (tool === "find_datasets") return { matches: 1, results: [{ id: "mcz", title: "Marine Conservation Zones", publisher: "Natural England", publisher_type: "central-gov", capabilities: ["query"], geometry: ["point"], licence: "Open Government Licence" }] };
    if (tool === "get_dataset") return { endpoints: [{ protocol: "arcgis-featureserver", url: "u", details: { native_crs: "EPSG:27700" } }] };
    asked.push(args);
    return args.native ? { native: true, native_crs: "EPSG:27700", features: [{ type: "Feature", properties: { OBJECTID: 83, MCZ_NAME: p.name }, geometry: { type: "Point", coordinates: p.native } }], simplified: false }
      : { features: [{ type: "Feature", properties: { OBJECTID: 83, MCZ_NAME: p.name }, geometry: { type: "Point", coordinates: p.server_wgs84 } }] };
  };
  h.list.push({ name: "Coast", feature: turf.point(unshifted), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "marine conservation zones", area: "Coast" });
  const r = await t.exec("get_data", { dataset: f.datasets[0].id, place: "Coast", within_km: 1 });
  assert.ok(asked.every((a) => a.native === true && a.accept_crs.includes(27700)), "every fetch asks natively");
  assert.equal(r.geodesy.status, "transformed by Tobler");
  assert.equal(r.geodesy.operation.code, 7710);
  // The site sits where the server's unshifted copy put the feature; Tobler's copy is about 120 m from it.
  assert.ok(r.nearest[0].distance_km > 0.1 && r.nearest[0].distance_km < 0.14, `${r.nearest[0].distance_km} km`);
});

await test("get_data: features near the site are measured from a near-box fetch, not the wide fetch's simplified shapes (fault 63)", async () => {
  // A 4 km square site; an SPA whose true edge cuts 300 m into the site's east side, and which a wide (20 km) fetch
  // returns simplified so that it only touches. A far SPA, 15 km off, is only ever in the wide fetch.
  const site = turf.bboxPolygon([0, 56, 0.064, 56.036]);
  const fine = { type: "Polygon", coordinates: [[[0.059, 55.99], [0.2, 55.99], [0.2, 56.05], [0.059, 56.05], [0.0595, 56.02], [0.059, 55.99]]] };
  const coarse = turf.bboxPolygon([0.064, 55.99, 0.2, 56.05]).geometry;
  const far = turf.bboxPolygon([0.3, 56, 0.35, 56.03]).geometry;
  const calls = [];
  const h = host();
  h.atlas = async (tool, args) => {
    if (tool === "find_datasets") return { matches: 1, results: [{ id: "spa", title: "Special Protection Areas", publisher: "NatureScot", publisher_type: "central-gov", capabilities: ["query"], geometry: ["polygon"], licence: "Open Government Licence" }] };
    calls.push(args.bbox);
    const span = args.bbox[2] - args.bbox[0];
    const nearOne = { type: "Feature", properties: { OBJECTID: 1, NAME: "Strath Moors" }, geometry: span > 0.3 ? coarse : fine };
    return span > 0.3 ? { returned: 2, features: [nearOne, { type: "Feature", properties: { OBJECTID: 2, NAME: "Far Moors" }, geometry: far }] } : { returned: 1, features: [nearOne] };
  };
  h.list.push({ name: "Site", feature: site, origin: { method: "drawn" }, status: "accepted", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "special protection areas", area: "Site" });
  const r = await t.exec("get_data", { dataset: f.datasets[0].id, place: "Site", within_km: 20 });
  assert.equal(calls.length, 2, "one wide fetch, one near fetch");
  assert.ok(calls[1][2] - calls[1][0] < 0.2, `the near box is the site plus 2 km (${calls[1].join(",")})`);
  const strath = r.nearest.find((x) => x.name === "Strath Moors");
  assert.ok(strath.relation && strath.relation !== "adjacent", `measured from the fine shape: ${strath.relation}`);
  assert.ok(strath.site_share > 0, "with a share of the site");
  assert.ok(r.nearest.find((x) => x.name === "Far Moors"), "the far one is still counted");
  assert.equal(r.outline_detail.near_refetched, true);
  assert.equal(r.outline_detail.near_features, 1);
  assert.ok(r.outline_detail.simplified_m > r.outline_detail.near_simplified_m, JSON.stringify(r.outline_detail));
  // Nothing near: no second call, and the wide simplification is still recorded.
  calls.length = 0;
  h.list.push({ name: "Away", feature: turf.bboxPolygon([0.5, 56, 0.55, 56.03]), origin: { method: "drawn" }, status: "accepted", edits: [] });
  const r2 = await t.exec("get_data", { dataset: f.datasets[0].id, place: "Away", within_km: 20 });
  assert.equal(calls.length, 1, "no near fetch when nothing is near");
  assert.ok(r2.outline_detail.simplified_m > 0 && !("near_refetched" in r2.outline_detail));
});

await test("get_data: a capped answer that leaves the checks with nothing is asked again close in (Rob, 8 Dec)", async () => {
  // A 1 km square site, a 500 m check: the wide fetch comes back at its limit with everything beyond reach (the SEPA
  // surface water shape of the 8 Dec gate). The 100 m rung is asked next; 2 km isn't, being wider than the reach.
  const site = turf.bboxPolygon([0, 56, 0.016, 56.009]);
  const far = (i) => ({ type: "Feature", properties: { OBJECTID: 100 + i, NAME: `Far ${i}` }, geometry: { type: "Point", coordinates: [0.03 + i * 0.001, 56.02] } });
  let close = () => ({ returned: 0, features: [] });
  const calls = [];
  const h = host();
  h.atlas = async (tool, args) => {
    if (tool === "find_datasets") return { matches: 1, results: [{ id: "sw", title: "Surface water", publisher: "SEPA", publisher_type: "central-gov", capabilities: ["query"], geometry: ["polygon"], licence: "Open Government Licence" }] };
    calls.push(args.bbox);
    const span = args.bbox[2] - args.bbox[0];
    if (span < 0.025) return close();
    return { returned: 5, features: [0, 1, 2, 3, 4].map(far) };
  };
  h.list.push({ name: "Site", feature: site, origin: { method: "drawn" }, status: "accepted", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "surface water", area: "Site" });
  const get = (extra = {}) => t.exec("get_data", { dataset: f.datasets[0].id, place: "Site", within_km: 0.5, limit: 5, close_in: { below_km: 0.5, on_site: true }, ...extra });
  let r = await get();
  assert.equal(calls.length, 2, "the wide fetch, then the 100 m rung");
  assert.ok(r.capped, "the layer is still a sample");
  assert.equal(r.complete_within_km, 0.1);
  assert.deepEqual(r.outline_detail.close_in, [{ km: 0.1, returned: 0, complete: true }]);
  // The close-in answer is itself at its limit: nothing whole to say.
  calls.length = 0;
  close = () => ({ returned: 2, may_be_more: true, features: [] });
  r = await get();
  assert.equal(calls.length, 2);
  assert.equal(r.complete_within_km, undefined);
  // The close-in fetch fails: the wide answer stands, still a sample, nothing claimed.
  calls.length = 0;
  close = () => { throw new Error("The publisher's service didn't answer."); };
  r = await get();
  assert.ok(r.capped && r.complete_within_km === undefined && !r.not_checked);
  // Something already in reach: not a none case, so no second call (found counts don't move in this step).
  calls.length = 0;
  close = () => ({ returned: 0, features: [] });
  r = await get({ close_in: { below_km: 30, on_site: false } });
  assert.equal(calls.length, 1, "not asked again when a check already has something");
  // No close_in (the analyst's own get_data): never asked again.
  calls.length = 0;
  r = await get({ close_in: undefined });
  assert.equal(calls.length, 1);
});

await test("get_data: a wide query that fails is asked again close in, and what comes back is partial (Rob, 10 Dec)", async () => {
  // A 5 km check: the wide fetch fails (a big box timing out); the 2 km and 100 m rungs are asked in turn.
  const site = turf.bboxPolygon([0, 56, 0.016, 56.009]);
  const near = { type: "Feature", properties: { OBJECTID: 7, NAME: "Near" }, geometry: { type: "Point", coordinates: [0.017, 56.0095] } };
  let rung2 = () => ({ returned: 0, features: [] }), rung01 = () => ({ returned: 0, features: [] });
  const calls = [];
  const h = host();
  h.atlas = async (tool, args) => {
    if (tool === "find_datasets") return { matches: 1, results: [{ id: "fz", title: "Flood zones", publisher: "SEPA", publisher_type: "central-gov", capabilities: ["query"], geometry: ["polygon"], licence: "Open Government Licence" }] };
    const span = args.bbox[2] - args.bbox[0];
    calls.push(span > 0.1 ? "wide" : span > 0.03 ? "2km" : "100m");
    if (span > 0.1) throw new Error("The publisher's service didn't answer.");
    return span > 0.03 ? rung2() : rung01();
  };
  h.list.push({ name: "Site", feature: site, origin: { method: "drawn" }, status: "accepted", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "flood", area: "Site" });
  const get = (extra = {}) => t.exec("get_data", { dataset: f.datasets[0].id, place: "Site", within_km: 5, limit: 5, close_in: { below_km: 5, on_site: true }, ...extra });
  // Whole within 2 km: a none to 2 km only, beyond that the service didn't answer.
  let r = await get();
  assert.deepEqual(calls, ["wide", "2km"]);
  assert.ok(!r.not_checked && r.wide_failed && r.capped);
  assert.equal(r.complete_within_km, 2);
  assert.match(r.partly_checked, /Flood zones didn't answer for the full 5 km; read within 2 km only/);
  // 2 km fails too; 100 m answers with something: found, never a full count.
  calls.length = 0;
  rung2 = () => { throw new Error("timeout"); };
  rung01 = () => ({ returned: 1, features: [near] });
  r = await get();
  assert.deepEqual(calls, ["wide", "2km", "100m"]);
  assert.equal(r.within_distance, 1);
  assert.equal(r.outline_detail.answered_km, 0.1);
  assert.equal(r.complete_within_km, 0.1);
  assert.ok(r.capped, "found close in counts as at least");
  // Every rung fails: not checked, as before.
  calls.length = 0;
  rung01 = () => { throw new Error("timeout"); };
  r = await get();
  assert.match(r.not_checked, /didn't answer/);
  // The analyst's own get_data (no close_in): never asked again.
  calls.length = 0;
  r = await get({ close_in: undefined });
  assert.deepEqual(calls, ["wide"]);
  assert.ok(r.not_checked);
});

await test("get_data: a close-in feature the capped sample missed is counted, once (keyless features matched by name and shape)", async () => {
  const site = turf.bboxPolygon([0, 56, 0.016, 56.009]);
  const line = (coords) => ({ type: "Feature", properties: { NAME: "Burn" }, geometry: { type: "LineString", coordinates: coords } });
  const calls = [];
  const h = host();
  h.atlas = async (tool, args) => {
    if (tool === "find_datasets") return { matches: 1, results: [{ id: "wc", title: "Watercourses", publisher: "SEPA", publisher_type: "central-gov", capabilities: ["query"], geometry: ["line"], licence: "Open Government Licence" }] };
    calls.push(args.bbox);
    const span = args.bbox[2] - args.bbox[0];
    // Wide: at its limit, the burn simplified (two vertices), a far one beside it. Close in: the burn in detail, and
    // a pond the sample never sent, inside the site.
    if (span > 0.12) return { returned: 3, features: [line([[0.02, 56.0], [0.02, 56.02]]), { type: "Feature", properties: { NAME: "Away" }, geometry: { type: "Point", coordinates: [0.2, 56.2] } }] };
    return { returned: 2, features: [line([[0.02, 56.0], [0.0201, 56.01], [0.02, 56.02]]), { type: "Feature", properties: { NAME: "Pond" }, geometry: { type: "Point", coordinates: [0.008, 56.004] } }] };
  };
  h.list.push({ name: "Site", feature: site, origin: { method: "drawn" }, status: "accepted", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "watercourses", area: "Site" });
  const r = await t.exec("get_data", { dataset: f.datasets[0].id, place: "Site", within_km: 5, limit: 3, close_in: { below_km: 0.1, on_site: false } });
  assert.equal(calls.length, 2, "complete at the 2 km rung, so 100 m isn't asked");
  assert.equal(r.complete_within_km, 2);
  assert.deepEqual(r.nearest.map((c) => c.name).sort(), ["Burn", "Pond"], "the pond counted; the burn once, not twice");
});

await test("get_data: a picture-only dataset or a failed service is 'not checked', never 'nothing found'", async () => {
  const h = host();
  h.list.push({ name: "Area 1", feature: M.circle(MARS, 20), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "thermal" });
  const wms = f.datasets.find((d) => !d.can_fetch);
  assert.ok(wms, JSON.stringify(f.datasets.map((d) => d.title)));
  assert.match((await t.exec("get_data", { dataset: wms.id, place: "Area 1" })).not_checked, /picture service/);
  t.datasets.set("D99", { id: "broken", title: "Broken", publisher: "X", capabilities: ["query"] });
  assert.match((await t.exec("get_data", { dataset: "D99", place: "Area 1" })).not_checked, /didn't answer/);
  await assert.rejects(() => t.exec("get_data", { dataset: "D42", place: "Area 1" }), /Use find_data first/);
});

await test("get_data: an atlas failure is named as the atlas's, a publisher's as the publisher's (13 Dec)", async () => {
  const { atlasError } = await import("../js/atlasclient.js");
  assert.equal(atlasError("Unexpected end of JSON input"), "the atlas couldn't answer: Unexpected end of JSON input");
  assert.equal(atlasError("Couldn't fetch features: arcgis: HTTP 500"), "Couldn't fetch features: arcgis: HTTP 500");
  const h = host();
  h.list.push({ name: "Area 1", feature: M.circle(MARS, 20), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  let err = "the atlas couldn't answer: Unexpected end of JSON input";
  h.atlas = async () => { throw new Error(err); };
  const t = createPlaceTools(h);
  t.datasets.set("D98", { id: "x", title: "X", publisher: "NatureScot", capabilities: ["query"] });
  let r = await t.exec("get_data", { dataset: "D98", place: "Area 1" });
  assert.equal(r.not_checked, "The atlas didn't answer for this layer (its reply couldn't be read). Report it as not checked, not as nothing found.");
  err = "the atlas didn't answer (timed out)";
  r = await t.exec("get_data", { dataset: "D98", place: "Area 1" });
  assert.match(r.not_checked, /^The atlas didn't answer for this layer \(timed out\)\./);
  err = "Couldn't fetch features: arcgis: HTTP 503";
  r = await t.exec("get_data", { dataset: "D98", place: "Area 1" });
  assert.match(r.not_checked, /^The publisher's service didn't answer: Couldn't fetch features: arcgis: HTTP 503\./);
});

await test("catalogue areas: country aliases, the USA's main part (not the world), seas by name", async () => {
  const t = createPlaceTools(host());
  const boxes = [];
  for (const area of ["United States", "USA", "Gulf of America", "the North Sea", "United Kingdom"]) {
    await t.exec("find_data", { text: "VIIRS", area });
    const [, args] = atlasCalls.filter(([tool]) => tool === "find_datasets").at(-1);
    boxes.push(args.bbox);
  }
  const [us, usa, gom, ns, uk] = boxes;
  assert.ok(us[2] - us[0] < 70 && us[0] < -120 && us[2] > -70, `US box ${us}`);
  assert.deepEqual(us, usa);
  assert.deepEqual(gom, [-98, 17.5, -80, 31]);
  assert.ok(ns[0] < 0 && ns[2] > 5, `North Sea ${ns}`);
  assert.ok(uk[0] < -8 && uk[2] < 5, `UK ${uk}`);
  const r = await t.exec("find_data", { text: "VIIRS", area: "Gulf of America" });
  assert.match(r.searched.area, /Gulf of Mexico \(Gulf of America\)/);
});

await test("licence classes", async () => {
  const { classifyLicence } = await import("../js/licence.js");
  assert.equal(classifyLicence(VIIRS.licence).class, "esri-mla");
  assert.equal(classifyLicence("Contains OS data © Crown copyright; Open Government Licence v3.0").class, "open");
  assert.equal(classifyLicence("CC BY 4.0").class, "open");
  assert.equal(classifyLicence("UNEP-WCMC and IUCN: for non-commercial use only").class, "non-commercial");
  assert.equal(classifyLicence("not stated").class, "unknown");
  assert.equal(classifyLicence("").class, "unknown");
  // Qualified open licences aren't confirmed open (cold-eyes review, 10 Dec).
  for (const t of ["CC BY-ND 4.0", "Creative Commons Attribution-NoDerivatives 4.0", "CC BY 4.0, except third party data which may not be reused",
    "public domain dedication does not apply", "Open Government Licence, excluding the address fields"])
    assert.equal(classifyLicence(t).class, "stated", t);
  // "Not stated" in other words, and a bare link, are unknown; a licence deed's own address is that licence (F3, 22 Dec).
  for (const t of ["Licence not stated by the publisher", "Not specified", "no license stated", "unspecified.", "https://historicengland.org.uk/terms/", "www.example.gov/terms", "licence: https://a.example/x"]) assert.equal(classifyLicence(t).class, "unknown", t);
  assert.match(classifyLicence("https://historicengland.org.uk/terms/").short, /^licence given only as a link: https:/);
  for (const [t, c] of [["https://creativecommons.org/licenses/by/4.0/", "open"], ["https://creativecommons.org/licenses/by-nc/4.0/", "non-commercial"], ["http://creativecommons.org/licenses/by-sa/3.0", "share-alike"], ["https://creativecommons.org/licenses/by-nd/4.0/legalcode", "stated"],
    ["https://creativecommons.org/publicdomain/zero/1.0/", "open"], ["http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/", "open"], ["Not stated; attribute the council", "stated"], ["See https://a.example/terms: attribute the council", "stated"]]) assert.equal(classifyLicence(t).class, c, t);
  assert.equal(classifyLicence("No known restrictions; public domain").class, "open");
  assert.equal(classifyLicence("CC BY-NC-ND 4.0").class, "non-commercial");
  assert.equal(classifyLicence("Geographic Information Network of Alaska (GINA) and BLM Alaska Fire Service").class, "stated");
  // Share-alike (13 Dec): CC BY-SA is its own class, on by default and switched off by a setting; ODbL stays open
  // (OpenStreetMap's maps and reports are produced works); BY-NC-SA is non-commercial first.
  for (const t of ["CC BY-SA 4.0", "Creative Commons Attribution-ShareAlike 4.0", "Creative Commons Naamsvermelding-GelijkDelen 4.0 (CC BY-SA 4.0)"])
    assert.equal(classifyLicence(t).class, "share-alike", t);
  assert.equal(classifyLicence("Open Database License (ODbL) 1.0").class, "open");
  assert.equal(classifyLicence("CC BY-NC-SA 4.0").class, "non-commercial");
  const { licenceBlock } = await import("../js/licence.js");
  assert.equal(licenceBlock("share-alike", {}), null, "on when a host doesn't say");
  assert.equal(licenceBlock("share-alike", { shareAlike: true }), null);
  assert.match(licenceBlock("share-alike", { shareAlike: false }), /share-alike/);
  const { copyRule } = await import("../js/datapack.js");
  const c = copyRule("CC BY-SA 4.0");
  assert.ok(c.copy && /same licence/.test(c.note), "the data pack copies it and says what share-alike means");
});

await test("find_features_near from an area: distances from its edge, all found counted, findings kept on the map", async () => {
  const h = host();
  const added = [];
  h.addFindings = (list, meta) => added.push(...list.map((c) => [c.name, meta.theme, meta.place]));
  h.list.push({ name: "Area 1", feature: G.squareAround(MARS, 100, 0), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const r = await t.exec("find_features_near", { anchor: "Area 1", feature_type: "pipeline", radius_km: 2.2 });
  assert.match(r.measured_from, /edge of Area 1/);
  const names = r.candidates.map((c) => c.name);
  assert.deepEqual(names.slice(0, 4).sort(), ["Flowline 0", "Flowline 1", "Flowline 2", "Flowline 3"]);
  assert.ok(r.candidates.slice(0, 4).every((c) => c.distance_km === 0));
  assert.deepEqual(names.slice(4), ["Export 0.5", "Export 1", "Export 1.5", "Export 2"]);
  assert.equal(r.found, 8);
  assert.equal(added.length, 8);
  assert.equal(added[0][1], "context");
  assert.equal(added[0][2].geometry.type, "Polygon");
  // Nothing found in a later search leaves the findings alone (no call that clears them).
  await t.exec("find_features_near", { anchor: "Area 1", feature_type: "river", radius_km: 2 });
  assert.equal(added.length, 8);
});

await test("find_features_near: a count from a sample says 'at least', and a radius over 50 km says it was cut (9 Dec)", async () => {
  const h = host();
  h.list.push({ name: "Area 1", feature: G.squareAround(MARS, 100, 0), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  // Everything measured: a plain count, as before.
  const whole = await t.exec("find_features_near", { anchor: "Area 1", feature_type: "pipeline", radius_km: 2.2 });
  assert.equal(whole.found_is, undefined);
  // 250 pipelines from the atlas: only the 200 nearest the centre are measured from the edge, so 200 is "at least".
  h.atlas = async (tool) => (tool === "find_datasets" ? { matches: 1, results: [{ id: "many", title: "Pipes", publisher: "Agency", publisher_type: "central-gov", licence: "OGL v3" }] }
    : { returned: 250, features: Array.from({ length: 250 }, (_, i) => ({ type: "Feature", properties: { name: `P${i}`, objectid: i }, geometry: { type: "LineString", coordinates: [[MARS[0] - 0.001, MARS[1] + i * 1e-5], [MARS[0] + 0.001, MARS[1] + i * 1e-5]] } })) });
  const many = await createPlaceTools(h).exec("find_features_near", { anchor: "Area 1", feature_type: "pipeline", radius_km: 2.2 });
  assert.equal(many.found_is, "at least", JSON.stringify(many).slice(0, 300));
  assert.match(many.not_listed, /Say "at least \d+ found"/);
  assert.match(many.found_why, /nearest the centre/);
  // 200 km asked: searched to 50 km, and the reply says so (it used to blame the shape's size).
  const wide = await createPlaceTools(h).exec("find_features_near", { anchor: "Area 1", feature_type: "pipeline", radius_km: 200 });
  assert.equal(wide.radius_km, 50);
  assert.match(wide.radius_note, /200 km was asked for/);
});

await test("show_on_map: fits to findings, or clears them", async () => {
  const h = host();
  let shown = null, cleared = false;
  h.showFindings = (ids) => { shown = ids; return { shown: ids?.length || 3, on_map: 3 }; };
  h.clearFindings = () => { cleared = true; };
  const t = createPlaceTools(h);
  assert.equal((await t.exec("show_on_map", {})).shown, 3);
  assert.equal(shown, undefined);
  assert.equal((await t.exec("show_on_map", { ids: ["C2"] })).shown, 1);
  assert.equal((await t.exec("show_on_map", { clear: true })).cleared, true);
  assert.ok(cleared);
});

await test("show_on_map: a place search's candidates by id are shown as candidates (C16)", async () => {
  const h = host();
  let fitted = null;
  // The page's map holds findings only; candidate ids come back as missing.
  h.showFindings = (ids) => ({ shown: 0, missing: ids || [] });
  h.showCandidatesById = (list) => { fitted = list; return { reached: true }; };
  const t = createPlaceTools(h);
  const found = await t.exec("find_place", { query: "55.522759, -5.650122" });
  const id = found.candidates[0].id;
  const out = await t.exec("show_on_map", { ids: [id.toLowerCase(), "C99"] });
  assert.equal(out.candidates_shown, 1, JSON.stringify(out));
  assert.deepEqual(fitted.map((c) => c.id), [id]);
  assert.deepEqual(out.not_found, ["C99"]);
  assert.doesNotMatch(out.note, /Nothing to show/);
  // A host with no way to show candidates (MCP, the gate) still says so plainly.
  delete h.showCandidatesById;
  assert.match((await createPlaceTools(h).exec("show_on_map", { ids: ["C1"] })).note, /Nothing to show/);
  // Findings and candidates together.
  h.showFindings = (ids) => ({ shown: 1, on_map: 1, missing: ids.slice(1) });
  h.showCandidatesById = () => ({});
  const both = await t.exec("show_on_map", { ids: ["C50", id] });
  assert.equal(both.shown, 1); assert.equal(both.candidates_shown, 1); assert.match(both.note, /findings and candidates/);
});

await test("show_area: moves the map to a found area and makes nothing; with places on the map, only when asked", async () => {
  const h = host();
  const moved = [];
  let said = "im looking to locate a housing development in north london";
  h.showArea = (f) => moved.push(turf.bbox(f).map((v) => +v.toFixed(2)));
  h.lastPersonText = () => said;
  const nom = [
    // An area with Nominatim's box and no outline: shown at the box (south, north, west, east as Nominatim gives it).
    { osm_type: "node", osm_id: 1, category: "place", type: "suburb", name: "Northtown Test", display_name: "Northtown Test, London", lat: "51.60", lon: "-0.12", boundingbox: ["51.52", "51.69", "-0.30", "0.02"], address: { country: "United Kingdom" } },
    // A point with no box: about 5 km round it.
    { osm_type: "node", osm_id: 2, category: "amenity", type: "pub", name: "Northtown Arms", display_name: "Northtown Arms", lat: "51.60", lon: "-0.12", address: {} },
  ];
  h.fetchFn = async (url) => ({ ok: true, status: 200, json: async () => (/nominatim/.test(String(url)) ? nom : []) });
  const t = createPlaceTools(h);
  const found = await t.exec("find_place", { query: "Northtown Test" });
  const [area, pub] = ["Northtown Test", "Northtown Arms"].map((n) => found.candidates.find((c) => c.name === n).id);
  const r = await t.exec("show_area", { area });
  assert.equal(r.map_moved, true);
  assert.equal(r.showing, "Northtown Test");
  assert.deepEqual(moved.at(-1), [-0.3, 51.52, 0.02, 51.69]);
  assert.ok(r.about_km_across > 18 && r.about_km_across < 24, `about 22 km across: ${r.about_km_across}`);
  assert.equal(h.list.length, 0, "nothing was placed");
  const r2 = await t.exec("show_area", { area: pub });
  assert.ok(r2.about_km_across > 9 && r2.about_km_across < 11, `5 km round a point: ${r2.about_km_across}`);
  assert.match(r2.view_sized_by, /centre only/);
  assert.match(r.view_sized_by, /OpenStreetMap/);
  // The model sees no coordinates back (invariant 3).
  assert.ok(!/\d+\.\d{3,}/.test(JSON.stringify(r) + JSON.stringify(r2)));
  // A place on the map: the view is the person's, so a vague area doesn't move it unless their message asks.
  h.list.push({ name: "Area 1", feature: G.squareAround(MARS, 100, 0), origin: { method: "drawn" }, status: "accepted", edits: [] });
  const before = moved.length;
  const held = await t.exec("show_area", { area });
  assert.equal(held.map_moved, false);
  assert.match(held.because, /didn't ask/);
  assert.deepEqual(held.map_shows, ["Area 1"], "the result says what the map shows, so the reply needn't guess");
  assert.equal(moved.length, before);
  said = "zoom to Northtown Test";
  assert.equal((await t.exec("show_area", { area })).map_moved, true);
  // A follow-up that takes its verb from the turn before (9 Dec: "now to Edinburgh").
  said = "now to Northtown Test";
  assert.equal((await t.exec("show_area", { area })).map_moved, true);
  // With no place in view there's no view of a site to protect: it moves (9 Dec: Clapham, then Edinburgh).
  said = "Northtown Test";
  const view = h.view;
  h.view = () => [10, 50, 11, 51];
  assert.equal((await t.exec("show_area", { area })).map_moved, true);
  h.view = view;
  // A place itself is always shown.
  said = "anything";
  assert.equal((await t.exec("show_area", { area: "Area 1" })).showing, "Area 1");
  // A map that was asked but didn't get there (F96, 14 Dec: "The map is on Sydney" while the map stayed put): the
  // result says so from the map's own read-back, never what was asked for.
  said = "zoom to Northtown Test";
  h.showArea = async () => ({ reached: false, why: "the place isn't in the visible part of the map", view: { centre: [4.9, 52.37], zoom: 15, about_km_across: 0.8 } });
  const stuck = await t.exec("show_area", { area });
  assert.equal(stuck.map_moved, false);
  assert.equal(stuck.move_failed, true);
  assert.equal(stuck.showing, undefined, "no 'showing' when it isn't");
  assert.match(stuck.because, /hasn't moved there/);
  h.showArea = async () => ({ reached: true, view: { centre: [-0.14, 51.6], zoom: 10, about_km_across: 30 } });
  assert.equal((await t.exec("show_area", { area })).map_moved, true);
  // Without a map (the gate, live replays) it says the map didn't move rather than pretending.
  delete h.showArea;
  h.list.length = 0;
  assert.equal((await t.exec("show_area", { area })).map_moved, false);
});

await test("settleView: a turn that searched, made nothing and asked about a named town leaves the map on it (13 Dec)", async () => {
  const h = host();
  const moved = [];
  let said = "Screen the new housing development on the edge of Kimberley, Nottinghamshire";
  h.showArea = (f) => moved.push(turf.bbox(f).map((v) => +v.toFixed(2)));
  h.lastPersonText = () => said;
  const nom = [
    { osm_type: "node", osm_id: 3, category: "amenity", type: "school", name: "Kimberley School", display_name: "Kimberley School", lat: "52.99", lon: "-1.26", address: {} },
    { osm_type: "relation", osm_id: 4, category: "place", type: "town", name: "Kimberley", display_name: "Kimberley, Nottinghamshire", lat: "52.998", lon: "-1.263", boundingbox: ["52.98", "53.01", "-1.29", "-1.24"], address: { country: "United Kingdom" } },
  ];
  h.fetchFn = async (url) => ({ ok: true, status: 200, json: async () => (/nominatim/.test(String(url)) ? nom : []) });
  const t = createPlaceTools(h);
  t.newTurn();
  await t.exec("find_place", { query: "Kimberley housing development" });
  const r = await t.settleView();
  assert.equal(r?.map_moved, true, JSON.stringify(r));
  assert.equal(r.showing, "Kimberley", "the town, not the school: a site sits in a town");
  assert.equal(moved.length, 1);
  // The analyst already moved the map: nothing more.
  t.newTurn();
  const f2 = await t.exec("find_place", { query: "Kimberley" });
  await t.exec("show_area", { area: f2.candidates.find((c) => c.name === "Kimberley").id });
  const n = moved.length;
  assert.equal(await t.settleView(), null);
  assert.equal(moved.length, n);
  // A town the person didn't name isn't a reason to move.
  t.newTurn();
  said = "find the housing estate";
  await t.exec("find_place", { query: "housing estate" });
  assert.equal(await t.settleView(), null);
  // No search this turn: nothing.
  t.newTurn();
  said = "Kimberley";
  assert.equal(await t.settleView(), null);
  // Without a map (MCP, the gate): nothing.
  delete h.showArea;
  t.newTurn();
  await t.exec("find_place", { query: "Kimberley" });
  assert.equal(await t.settleView(), null);
});

await test("findings: themes from the analyst, the feature type or the atlas concept; bands (labels: test/maplabels.test.mjs)", async () => {
  const F = await import("../js/findings.js");
  assert.equal(F.themeFor({ theme: "heritage", featureType: "protected area" }), "heritage");
  assert.equal(F.themeFor({ featureType: "protected area" }), "biodiversity");
  assert.equal(F.themeFor({ concepts: ["marine-activity", "seabed-habitat"] }), "material-assets");
  assert.equal(F.themeFor({ concepts: ["oil-gas"] }), "context");
  assert.equal(F.themeFor({}), "context");
  assert.deepEqual([0, 0.9, 3, 12, null].map(F.bandOf), ["near", "near", "close", "wider", "wider"]);
  assert.deepEqual(F.ringDistances(true), [2, 10, 50]);
});

await test("topic colours: one palette, red kept for the site, every pair of different colours far enough apart (Rob, 4 and 8 Dec)", async () => {
  const F = await import("../js/findings.js");
  // OKLab ΔE ×100, normal vision (the dataviz validator's measure). Below 15, full-colour readers can't reliably tell
  // two areas apart on a map.
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lab = (h) => {
    const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const dE = (a, b) => { const x = lab(a), y = lab(b); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const byColour = new Map();
  for (const [id, t] of Object.entries(F.TOPICS)) { assert.match(t.colour, /^#[0-9a-f]{6}$/i, id); byColour.set(t.colour.toLowerCase(), [...(byColour.get(t.colour.toLowerCase()) || []), id]); }
  const colours = [...byColour.keys()];
  assert.equal(colours.length, 10, "ten map colours (Rob, 8 Dec)");
  assert.ok(F.TOPICS.biodiversity.colour !== F.TOPICS["landscape-visual"].colour, "landscape and biodiversity are told apart");
  assert.ok(F.TOPICS["ground-soil"].colour !== F.TOPICS["land-use"].colour, "ground and soil and land use are told apart");
  // Heritage's magenta is ΔE 10.6 from the site's red (found 8 Dec): the site stays apart by its dashed red line with a
  // white casing and no fill. Listed so a second topic can't drift towards red.
  const nearRed = colours.filter((c) => dE(c, "#d1352a") < 15);
  assert.deepEqual(nearRed, [F.TOPICS.heritage.colour.toLowerCase()], "only heritage's magenta is near the site's red, as known");
  // Pairs already closer before 8 Dec, each kept apart on the map by names in the legend and labels. A new pair here
  // needs Rob's say-so, as for the invariants.
  const KNOWN_CLOSE = { "#2a78d6|#6250d6": "blue and violet, 10.5: water and community rarely overlap as areas", "#c98500|#d4b000": "ochre and yellow, 11.2: hazards is rare",
    "#0f9e9e|#5f6b73": "teal and grey, 14.7: air and climate is rare" };
  const close = [];
  for (let i = 0; i < colours.length; i++) for (let j = i + 1; j < colours.length; j++) {
    const k = [colours[i], colours[j]].sort().join("|"), d = dE(colours[i], colours[j]);
    if (d < 15 && !KNOWN_CLOSE[k]) close.push(`${byColour.get(colours[i])} and ${byColour.get(colours[j])}: ΔE ${d.toFixed(1)}`);
  }
  assert.deepEqual(close, [], "topic colours too close to tell apart");
});

await test("names: source and project columns and short codes aren't names; descriptive fields are the fallback", async () => {
  const { pickName } = await import("../js/atlasfeatures.js");
  assert.equal(pickName({ PROJECT: "JNCC", SOURCE_NAME: "PC, JNCC", HAB_TYPE: "Deep-sea sponge aggregations" }), "Deep-sea sponge aggregations");
  assert.equal(pickName({ SITE_NAME: "Faroe-Shetland Sponge Belt", PROJECT: "JNCC" }), "Faroe-Shetland Sponge Belt");
  assert.equal(pickName({ PROJECT: "NOC" }), null);
  assert.equal(pickName({ name: "M9" }), "M9", "a real name field may be short");
  assert.equal(pickName({ ROUTE: "A803" }), "A803", "road numbers are names");
  assert.equal(pickName({ SITE_CODE: "UK0030" }), null, "other short codes aren't");
});

await test("make_place clip: a corridor cut to within 5 km of a town, or to an outline", async () => {
  const h = host();
  const town = [-3.6, 55.977];
  h.list.push({ name: "Road", feature: turf.lineString([[-3.9, 55.977], [-3.3, 55.977]]), origin: { method: "drawn" }, status: "drawn", edits: [] });
  h.list.push({ name: "Town", feature: turf.point(town), origin: { method: "drawn" }, status: "drawn", edits: [] });
  h.list.push({ name: "County", feature: turf.bboxPolygon([-3.7, 55.9, -3.5, 56.05]), origin: { method: "drawn" }, status: "drawn", edits: [] });
  const t = createPlaceTools(h);
  const full = await t.exec("make_place", { anchor: "Road", shape: "buffer", buffer_km: 0.5, words: "corridor", match: "named_place", reason: "x" });
  const cut = await t.exec("make_place", { anchor: "Road", shape: "buffer", buffer_km: 0.5, clip: { to: "Town", within_km: 5 }, words: "within 5 km", match: "named_place", reason: "x" });
  assert.ok(full.area_km2 > 35 && full.area_km2 < 40, `full ${full.area_km2}`);
  assert.ok(cut.area_km2 > 9 && cut.area_km2 < 10.5, `about 10 km long × 1 km: ${cut.area_km2}`);
  assert.match(cut.how, /clipped to within 5 km of Town/);
  const inCounty = await t.exec("make_place", { anchor: "Road", shape: "buffer", buffer_km: 0.5, clip: { to: "County" }, words: "only in the county", match: "named_place", reason: "x" });
  assert.ok(inCounty.area_km2 > 11 && inCounty.area_km2 < 13.5, `about 12.5 km × 1 km: ${inCounty.area_km2}`);
  await assert.rejects(() => t.exec("make_place", { anchor: "Road", shape: "buffer", buffer_km: 0.5, clip: { to: "Town" }, words: "x", match: "named_place", reason: "x" }), /needs within_km/);
});

await test("keyAttributes and geometryDistanceKm", () => {
  const k = keyAttributes({ OBJECTID: 5, Shape__Area: 3, acq_date: 1763337600000, name: "X", junk: "y" });
  assert.deepEqual(Object.keys(k), ["acq_date", "name"]);
  assert.match(k.acq_date, /UTC$/);
  const sq = turf.bboxPolygon([0, 0, 1, 1]).geometry;
  assert.equal(geometryDistanceKm(sq, { type: "Point", coordinates: [0.5, 0.5] }), 0);
  const d = geometryDistanceKm(sq, turf.bboxPolygon([1.1, 0, 2, 1]).geometry);
  assert.ok(Math.abs(d - 11.1) < 0.3, String(d));
});

await test("topics: names match the checks catalogue; old themes and PS codes read as topics, with the same colours", async () => {
  const F = await import("../js/findings.js");
  const cat = readCatalogue();
  assert.deepEqual(cat.topics.map((t) => [t.id, t.label]).sort(), Object.entries(F.TOPICS).map(([k, t]) => [k, t.label]).sort(),
    "js/findings.js and catalogue/config/checks.json name the same topics");
  for (const [old, topic] of [["land", "land-use"], ["community", "community-health"], ["indigenous", "indigenous"], ["PS4", "community-health"],
    ["ps8", "heritage"], ["PS6", "biodiversity"], ["context", "context"], ["something else", "context"], [undefined, "context"]]) assert.equal(F.topicOf(old), topic, String(old));
  // The map's colour expression gives old records the colour of their topic.
  const expr = F.colourExpression();
  const colourOf = (v) => { const i = expr.indexOf(v, 2); return i > 0 && i % 2 === 0 ? expr[i + 1] : expr.at(-1); };
  assert.equal(colourOf("community"), F.TOPICS["community-health"].colour);
  assert.equal(colourOf("land"), F.TOPICS["land-use"].colour);
  assert.equal(colourOf("nonsense"), F.TOPICS.context.colour);
  // Ten map colours at most (six until 26 Nov; eight to 8 Dec, when Rob split landscape from biodiversity and ground
  // and soil from land use). Each pair
  // is checked for distance in the palette test above; the legend names the topic.
  assert.ok(new Set(Object.values(F.TOPICS).map((t) => t.colour)).size <= 10, "ten map colours at most (Rob, 8 Dec)");
  // Red is the site's colour, never a topic's.
  assert.ok(!Object.values(F.TOPICS).some((t) => /^#(e3|eb|d9)[0-9a-f]{4}$/i.test(t.colour)));
});

await test("measure: a place's size, and the distance between two things, in code, drawn as a line", async () => {
  const h = host();
  const lines = [];
  h.showMeasureLine = (ends, label) => { lines.push({ ends, label }); return true; };
  const field = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.601, 55.969], [-3.599, 55.969], [-3.599, 55.971], [-3.601, 55.971], [-3.601, 55.969]]] } };
  h.list.push({ name: "Field", feature: field, origin: { method: "drawn" }, status: "accepted", edits: [] });
  h.list.push({ name: "School", feature: turf.point([-3.58, 55.97]), origin: { method: "drawn" }, status: "accepted", edits: [] });
  const t = createPlaceTools(h);
  // A found candidate with a published outline (a town's boundary) is measured as that outline, not its centre (9 Dec).
  t.candidates.set("C900", { id: "C900", name: "Town", lonlat: [-3.55, 55.97], geometry: { type: "Point", coordinates: [-3.55, 55.97] },
    outline: { type: "Polygon", coordinates: [[[-3.57, 55.96], [-3.53, 55.96], [-3.53, 55.98], [-3.57, 55.98], [-3.57, 55.96]]] } });
  const town = await t.exec("measure", { from: "Field", to: "C900" });
  assert.equal(town.to.measured_as, "its published outline");
  assert.match(town.to.area, /km²$/);
  assert.ok(parseFloat(town.distance) > 1.7 && parseFloat(town.distance) < 2.1, `to the outline's west edge, not the centre 3 km away (${town.distance})`);
  lines.length = 0;
  const size = await t.exec("measure", { from: "Field" });
  assert.match(size.area, /ha$/);
  assert.match(size.perimeter, /m$/);
  assert.equal(lines.length, 0, "a size alone draws nothing");
  const d = await t.exec("measure", { from: "Field", to: "School" });
  assert.equal(d.drawn_on_map, true);
  assert.equal(d.edge_to_edge, true);
  // About 1.2 km from the field's east edge to the school.
  assert.match(d.distance, /^1\.[12]\d? km$/);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].label, d.distance);
  assert.equal(lines[0].ends.length, 2);
  // Two points: the bearing too. The model sees no coordinates back (invariant 3).
  h.list.push({ name: "Gate", feature: turf.point([-3.58, 55.96]), origin: { method: "drawn" }, status: "accepted", edits: [] });
  const p = await t.exec("measure", { from: "Gate", to: "School" });
  assert.equal(p.bearing_deg, 0);
  assert.ok(!/\d+\.\d{3,}/.test(JSON.stringify(size) + JSON.stringify(d) + JSON.stringify(p)));
  // Touching: no line.
  h.list.push({ name: "Corner", feature: turf.point([-3.6, 55.97]), origin: { method: "drawn" }, status: "accepted", edits: [] });
  const z = await t.exec("measure", { from: "Field", to: "Corner" });
  assert.match(z.distance, /^0: they touch/);
  assert.equal(z.drawn_on_map, false);
  // Without a map (the gate, live replays) it still measures and says nothing was drawn.
  delete h.showMeasureLine;
  assert.equal((await t.exec("measure", { from: "Field", to: "School" })).drawn_on_map, false);
});

await test("capped when the atlas says there may be more, not only when the limit came back (7 Dec)", async () => {
  // A publisher's server that stops at its own page size and can't page further (HES), or a hosted copy read in part:
  // three features came back of a 500 limit, and the atlas says there may be more. Before 7 Dec this read as complete.
  const h = host();
  h.list.push({ name: "Area 1", feature: M.circle(MARS, 20, { steps: 64 }), origin: { method: "words", confidence: "high" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const f = await t.exec("find_data", { text: "sensitive", area: "Area 1" });
  const id = f.datasets.find((d) => d.title === OPEN.title).id;
  const plain = await t.exec("get_data", { dataset: id, place: "Area 1", limit: 500 });
  assert.equal(plain.capped, undefined, "three of 500, nothing said: complete");
  mayBeMore = true;
  const more = await t.exec("get_data", { dataset: id, place: "Area 1", limit: 500 });
  assert.match(more.capped, /says there may be more/);
});


await test("get_data: a layer's 'no data here' placeholder is never a feature; it comes back apart, by council (9 Dec)", async () => {
  const h = host();
  h.list.push({ name: "Area 1", feature: M.buffer(turf.point(MARS), 0.2), origin: { method: "drawn" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const id = t.useDataset({ id: "he", title: "Conservation Areas, England", publisher: "Historic England", licence: "Open Government Licence v3.0", capabilities: ["query"], concepts: [] }, "B");
  let kept = [];
  const r = await t.exec("get_data", { dataset: id, place: "Area 1", within_km: 5, name_field: "NAME", no_data: { field: "NAME", value: "No data available for publication by HE", authority_field: "LPA" }, collect: (f) => { kept = f; } });
  assert.deepEqual(kept.map((c) => c.name).sort(), ["Chapel Allerton", "South West Hampshire Green Belt"], "the placeholder is left out of what's kept");
  assert.ok(!h.shown().some((c) => /No data available/.test(c.name)), "nor drawn");
  assert.deepEqual(r.no_data_areas, [{ authority: "Leeds", distance_km: 0 }]);
  assert.match(r.no_data_note, /no data for Leeds.*not checked, not none/);
  assert.ok(!r.nearest.some((n) => /No data available/.test(n.name)), "the analyst never reads it as an area");
});

await test("get_data: name_suffix says what a bare name is, once", async () => {
  const h = host();
  h.list.push({ name: "Area 1", feature: M.buffer(turf.point(MARS), 0.2), origin: { method: "drawn" }, status: "proposed", edits: [] });
  const t = createPlaceTools(h);
  const id = t.useDataset({ id: "he", title: "Green Belt, England", publisher: "MHCLG", licence: "Open Government Licence v3.0", capabilities: ["query"], concepts: [] }, "B");
  let kept = [];
  await t.exec("get_data", { dataset: id, place: "Area 1", within_km: 5, name_field: "NAME", name_suffix: " Green Belt", collect: (f) => { kept = f; } });
  const names = kept.map((c) => c.name).sort();
  assert.ok(names.includes("Chapel Allerton Green Belt"), names.join(" | "));
  assert.ok(names.includes("South West Hampshire Green Belt"), "not doubled when the name already ends with it");
});
await test("a very large designation over part of the site is on the site with its share, not a wide area around it (F111)", async () => {
  const { relationFields } = await import("../js/relation.js");
  const box = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
  const site = box(-3.94, 58.5, -3.9, 58.52), half = box(-5, 58, -3.92, 59), whole = box(-5, 58, -3, 59), beside = box(-5, 58, -3.94, 59);
  const km2 = M.areaKm2({ type: "Feature", properties: {}, geometry: site });
  const read = (g) => { const r = relationFields(site, g, 0); return [r, aroundSiteKm2(km2, g, 0, r.relation === "adjacent" ? 0 : r.site_share)]; };
  const [h, hAround] = read(half), [, wAround] = read(whole), [b, bAround] = read(beside);
  assert.equal(h.relation, "crosses"); assert.ok(Math.abs(h.site_share - 0.5) < 0.01); assert.equal(hAround, 0);
  assert.ok(wAround > 1000, "the whole site in it: around, as before");
  assert.ok(!(b.site_share > 0.01)); assert.equal(bAround, 0, "one that only touches the edge isn't around it");
  assert.ok(aroundSiteKm2(km2, half, 0) > 1000, "no share known (a point site): as before");
});
console.log(`${passed} data tests passed`);
