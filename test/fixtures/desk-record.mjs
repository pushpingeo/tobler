// A contamination desk study of a place that doesn't exist, shaped as a real record is, for the report's tests (V7). Two
// map editions with something on them, one read with nothing found and no address, a works on both, a permit, one check not
// checked. The names, the site and the tile addresses are made up.
import { readFileSync } from "node:fs";
import * as R from "../../js/reference.js";
import { presentationCrs } from "../../js/presentation.js";
import { offline } from "../epsg-offline.mjs";
const json = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const LON = -1.232, LAT = 51.6535;
const at = (e, n) => [LON + e / 69200, LAT + n / 111260];
const tile = (ed, z) => `https://old-maps.test/${ed}/${z}/1/1.png`;
export async function deskRecord() {
  const site = { type: "Feature", properties: { role: "site", name: "Wharf Lane", run: "R1" }, geometry: { type: "Polygon", coordinates: [[at(-60, -50), at(60, -50), at(60, 50), at(-60, 50), at(-60, -50)]] } };
  const study = json("catalogue/industries/energy.json").skills_offered.find((x) => x.id === "contamination-desk-study");
  const pc = await presentationCrs({ feature: site, ref: R.createReference(async (n) => json(`data/ref/${n}.json`)), grids: json("catalogue/grids.json"), epsg: offline() });
  const MAPS = "Past land uses on old Ordnance Survey maps, Great Britain (asktobler.ai lab)", src = { publisher: "asktobler.com, from GB1900 and the National Library of Scotland", licence: "CC0 1.0 (GB1900 map labels); maps CC BY" };
  const ev = (fid, name, e, n, km, extra) => ({ type: "Feature", geometry: { type: "Point", coordinates: at(e, n) }, properties: { role: "evidence", fid, run: "R1", name, theme: "ground-soil", distance_km: km, relation: km ? "outside" : "within", dataset: MAPS, ...src, queries: ["q:svc:historic-maps"], checked_at: "2026-12-23T08:00:00Z", ...extra } });
  const old = (map, years, category, z) => ({ precision_m: 150, details: { map, years, category, map_tile: tile(map, z) } });
  const lines = { "ground.landfill": "none", "ground.mining-waste": "none", "ground.gb-land-use": "found", "air.permitted-sites": "found", "water.pollution-incidents": "not_checked", "water.flood-zones": "none", "community.homes": "none" };
  const labels = { "ground.landfill": "Landfill (historic and authorised)", "ground.mining-waste": "Closed mining waste facilities", "ground.gb-land-use": "Past land use (old maps, Great Britain)", "air.permitted-sites": "Permitted industrial and waste sites", "water.pollution-incidents": "Water pollution incidents", "water.flood-zones": "Flood zones (rivers and sea)", "community.homes": "Residential land" };
  const ds = { "ground.gb-land-use": MAPS };
  const feats = { "ground.gb-land-use": [{ fid: "E1", part_fids: ["E2"], more_parts: 1, parts_are: "labels", name: "Partridge Gas Works", say: "gas works; 1888–1914, 1951–1973", distance_km: 0.03, relation: "outside", precision_m: 150 }, { fid: "E3", name: "Old Quarry", say: "quarry pit; 1888–1914", distance_km: 0.4, relation: "outside" }], "air.permitted-sites": [{ fid: "E4", name: "Wharf Lane Transfer Station", say: "Transfer station; Surrendered", detail: "Surrendered", distance_km: 0, relation: "within" }] };
  const bands = [["on site", null, null], ["0–100 m", 0, 0.1], ["100–250 m", 0.1, 0.25], ["250–500 m", 0.25, 0.5]];
  const checks = Object.entries(lines).map(([id, state]) => ({ id, topic: id.split(".")[0] === "ground" ? "ground-soil" : id.split(".")[0], label: labels[id], must: false, answer: "count_by_band", scale: "local", reach_km: 0.5, state,
    ...(state === "not_checked" ? { reason: "failed", why: "the service didn't answer" } : { count: feats[id]?.length || 0, bands: bands.map(([label, a, b]) => ({ ...(a == null ? {} : { from_km: a, to_km: b }), label, count: (feats[id] || []).filter((f) => (a == null ? f.distance_km === 0 : f.distance_km > a && f.distance_km <= b)).length })) }),
    ...(feats[id] ? { nearest: { name: feats[id][0].name, distance_km: feats[id][0].distance_km, relation: feats[id][0].relation }, features: feats[id] } : {}),
    source: { region: id === "ground.gb-land-use" ? "Great Britain" : "England", dataset: ds[id] || labels[id], publisher: "A publisher", licence: "Open Government Licence v3.0", state: "answered" }, sources: [],
    ...(id === "ground.gb-land-use" ? { maps_read: [{ source: "first", date_from: 1888, date_to: 1914, tile_layer: "https://old-maps.test/first/{z}/{x}/{y}.png", tile_z: 16, complete: true }, { source: "between", date_from: 1920, date_to: 1939, complete: true }, { source: "later", date_from: 1951, date_to: 1973, tile_layer: "https://old-maps.test/later/{z}/{x}/{y}.png", tile_z: 17, complete: true }] } : {}) }));
  const cite = (fid, name, distance_km, relation, extra = {}) => ({ ref: fid, fid, name, distance_km, relation, dataset: MAPS, traced: true, ...extra });
  return { type: "FeatureCollection", features: [site, ev("E1", "Partridge Gas Works", 95, 10, 0.03, old("first", "1888–1914", "gas_works", 16)), ev("E2", "PARTRIDGE GAS WORKS", 140, 60, 0.08, old("later", "1951–1973", "gas_works", 17)),
    ev("E3", "Old Quarry", 300, 350, 0.4, old("first", "1888–1914", "quarry_pit", 16)), ev("E4", "Wharf Lane Transfer Station", 0, 0, 0, { dataset: labels["air.permitted-sites"], publisher: "Environment Agency", theme: "air-climate", queries: ["q:x|y"] })],
  tobler_run: { schema: "tobler-run/2", id: "R1", kind: "contamination-desk-study", skill: { name: "contamination-desk-study", version: "0.5-draft" }, model: "a model", release: "local", industry: "energy",
    study: { id: study.id, label: study.label, groups: study.groups.map((g) => ({ ...g, checks: g.checks.filter((c) => lines[c]) })), full_study_adds: study.full_study_adds },
    decision: { value: "possible linkages: investigate", why: "as written" }, started_at: "2026-12-23T08:00:00Z", finished_at: "2026-12-23T08:01:00Z",
    site: { name: "Wharf Lane", summary: "1.2 ha, in United Kingdom, nearest town Abingdon, 3 km", nearest_town: { name: "Abingdon", distance_km: 3 }, footprint: "screened on the area itself", asset_label: "contamination desk study", setting: "onshore" },
    extent: "around", reach: { scale: "local", scale_why: "the desk study looks at records close to the site", asset: {}, extended: [], changes: [], not_used: [], furthest_km: 0.5, range: "250 to 500 m, by check", set_by: "default", ladder: [0.1, 0.25, 0.5] }, presentation_crs: pc, method: "Distances along geodesics.", checked: [], checks_scale: "local", checks,
    flags: [{ id: "F-01", risk: "Contamination from an old gas works could reach future users", theme: "ground-soil", linkage: { source: "Old gas works", pathway: "Made ground and soil contact", receptor: "Future users of the site", rating: "possible" }, severity: "high", confidence: "medium", why: "Two maps show a gas works beside the site.", next_step: "Read every map edition for the works.", nearest_km: 0.03, fids: ["E1", "E2"], evidence: [cite("E1", "Partridge Gas Works", 0.03, "outside", { precision_m: 150 })] },
      { id: "F-02", risk: "Waste handled on the site could have reached the ground", theme: "air-climate", linkage: { source: "Waste transfer station", pathway: "Leaks to the ground", receptor: "Groundwater", rating: "possible", doubt: "The permit doesn't say anything leaked." }, severity: "medium", confidence: "low", why: "A surrendered permit is recorded on the site.", next_step: "Ask for the permit's surrender report.", nearest_km: 0, fids: ["E4"], evidence: [cite("E4", "Wharf Lane Transfer Station", 0, "within", { dataset: labels["air.permitted-sites"] })] }],
    data_gaps: ["Works drawn without a label aren't listed."], summary: "Two possible linkages.", disclaimer: "A desk study from open records.", topic_labels: { "ground-soil": "Ground and soil" }, assessments: [] } };
}
