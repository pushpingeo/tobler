// The historic maps (the lab's API, 9 Dec): tiles, merging, completeness, and what get_data makes of a record.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tilesFor, sidesKm, historicMapsIn, toFeature, tileUrl, labelOf, TILE_KM, MAX_TILES } from "../js/historicmaps.js";
import { createDataTools } from "../js/datatools.js";
import { completenessOf } from "../js/query.js";
import { loadCatalogue } from "../js/countryconfig.js";
import { planChecks } from "../js/checks.js";
import { statementOf, line, analystLine } from "../js/statement.js";
import { editionStyle, editionsOf } from "../js/oldmaps.js";
import { hasWords } from "../js/kindwords.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const OBS = (id, extra = {}) => ({ id, label: "Gas Works", category: "gas_works", status: "unknown", concern: "high", lat: 55.977, lon: -3.6028, position_of: "label", accuracy_m: 100,
  source: "os_six_inch_2nd_labels", date_from: 1888, date_to: 1914, tile_layer: "https://mapseries-tilesets.s3.amazonaws.com/25_inch/scotland_1/{z}/{x}/{y}.png", tile_z: 17, tile_x: 64224, tile_y: 40829,
  identified_by: "label", reader: "volunteers", review: "unreviewed", ...extra });
const answer = (obs, extra = {}) => ({ count: obs.length, truncated: false, coverage: { sources_read: [{ source: "os_six_inch_2nd_labels", extent: "great_britain", complete: true, date_from: 1888, date_to: 1914 }] }, observations: obs, credit: ["GB1900 (CC0)", "NLS (CC BY)"], ...extra });

await test("tiles: a small box is one call; a large one is cut to the API's 10 km; too large is refused", () => {
  assert.deepEqual(tilesFor([-3.61, 55.97, -3.59, 55.98]).length, 1);
  const big = [-3.8, 55.9, -3.5, 56.05]; // about 19 km by 17 km
  const t = tilesFor(big);
  assert.equal(t.length, 4);
  for (const b of t) { const s = sidesKm(b); assert.ok(s.width <= TILE_KM + 1e-6 && s.height <= TILE_KM + 1e-6, JSON.stringify(s)); }
  assert.equal(t[0][0], big[0]); assert.equal(t.at(-1)[2], big[2]); assert.equal(t.at(-1)[3], big[3]);
  assert.equal(tilesFor([-4.5, 55.5, -3, 56.5]), null, `more than ${MAX_TILES} tiles`);
});

await test("a record: a point with what the map showed and its map tile; never a bad address", () => {
  const f = toFeature(OBS("a1"));
  assert.deepEqual(f.geometry.coordinates, [-3.6028, 55.977]);
  assert.equal(f.properties.years, "1888–1914");
  assert.equal(f.properties.map_tile, "https://mapseries-tilesets.s3.amazonaws.com/25_inch/scotland_1/17/64224/40829.png");
  assert.equal(tileUrl({ tile_layer: "javascript:alert(1)/{z}/{x}/{y}", tile_z: 1, tile_x: 1, tile_y: 1 }), null);
  assert.equal(toFeature({ id: "x", lat: null, lon: 1 }), null);
});

await test("tiles merged: a record on two tiles once; truncated is capped; a failed tile is partial; all failed is not checked", async () => {
  const big = [-3.8, 55.9, -3.5, 56.05];
  let calls = 0;
  const two = await historicMapsIn(async () => { calls++; return answer([OBS("a1"), OBS(`b${calls}`)]); }, big);
  assert.equal(calls, 4);
  assert.equal(two.features.length, 5, "a1 once, b1..b4");
  assert.ok(!two.capped && !two.partly);
  assert.deepEqual(two.sources_read.map((s) => [s.source, s.complete, s.tiles]), [["os_six_inch_2nd_labels", true, 4]]);
  let k = 0;
  const capped = await historicMapsIn(async () => answer([OBS(`c${k++}`)], { truncated: k === 2 }), big);
  assert.match(capped.capped, /limit/);
  let j = 0;
  const partly = await historicMapsIn(async () => { if (j++ === 1) throw new Error("timeout"); return answer([]); }, big);
  assert.match(partly.partly, /1 of 4 parts/);
  const none = await historicMapsIn(async () => { throw new Error("401"); }, [-3.61, 55.97, -3.59, 55.98]);
  assert.match(none.not_checked, /didn't answer \(401\)/);
});

await test("what a map wasn't read for, and how much was read, come through the parts of the area (F127)", async () => {
  const src = (extra) => ({ source: "later", extent: "tiles", date_from: 1951, date_to: 1973, ...extra }), big = [-3.8, 55.9, -3.5, 56.05];
  const parts = [[src({ tiles_read: 2, tiles_no_map: 0, tiles_not_checked: 7, complete: false, kinds_not_looked_for: ["dock_wharf"] })], [src({ tiles_read: 9, tiles_no_map: 0, tiles_not_checked: 0, complete: true, kinds_not_looked_for: ["dock_wharf", "timber_yard"] })], [], []];
  let i = 0;
  const [s] = (await historicMapsIn(async () => answer([], { coverage: { sources_read: parts[i++] } }), big)).sources_read;
  assert.deepEqual([s.tiles_read, s.tiles_not_checked, s.complete, s.kinds_not_looked_for], [11, 7, false, ["dock_wharf", "timber_yard"]]);
  i = 1; const [half] = (await historicMapsIn(async () => answer([], { coverage: { sources_read: parts[i++ % 4] } }), big)).sources_read;
  assert.equal(half.complete, false, "a part of the area that doesn't mention the map wasn't looked at");
  const [old] = (await historicMapsIn(async () => answer([]), [-3.61, 55.97, -3.59, 55.98])).sources_read;
  assert.ok(!("kinds_not_looked_for" in old) && !("tiles_read" in old), "left out where the service doesn't say");
});

await test("a map kept as one set of tiles a county keeps them all, and its picture draws them all", async () => {
  const set = (c) => ({ source: "eng", tile_layer: `https://t.test/${c}/{z}/{x}/{y}.png`, tile_z: 17 });
  const [s] = (await historicMapsIn(async () => answer([OBS("a", set("lancashire")), OBS("b", set("cheshire")), OBS("c", set("lancashire"))], { coverage: { sources_read: [{ source: "eng", extent: "tiles", complete: true }] } }), [-3.61, 55.97, -3.59, 55.98])).sources_read;
  assert.deepEqual([s.tile_layer, s.more_tile_layers], ["https://t.test/lancashire/{z}/{x}/{y}.png", ["https://t.test/cheshire/{z}/{x}/{y}.png"]]);
  assert.deepEqual(Object.values(editionStyle(s).sources).map((x) => x.tiles[0]), [s.tile_layer, ...s.more_tile_layers]);
  assert.deepEqual(Object.keys(editionStyle({ tile_layer: "x" }).sources), ["old"]);
  // The one drawn last, on top, is the one with the past use nearest the site.
  const row = (fid, km, c) => ({ properties: { role: "evidence", fid, distance_km: km, details: { map: "eng", years: "1892–1914", map_tile: `https://t.test/${c}/17/1/2.png` } } });
  const [e] = editionsOf({ tobler_run: { checks: [{ id: "ground.gb-land-use", maps_read: [s] }] }, features: [row("E1", 0.4, "cheshire"), row("E2", 0.1, "lancashire")] });
  assert.match(Object.values(editionStyle(e).sources).at(-1).tiles[0], /lancashire/); assert.equal(Object.keys(editionStyle(e).sources).length, 2);
});

await test("the check's line says it beside a none and beside a count; a none stays a none for the maps read for everything", () => {
  const six = { source: "six", date_from: 1888, date_to: 1914, complete: true, kinds_not_looked_for: [] };
  const later = { source: "a", date_from: 1944, date_to: 1966, tiles_read: 9, tiles_no_map: 0, tiles_not_checked: 0, complete: true, kinds_not_looked_for: ["dock_wharf", "timber_yard"] };
  const c = { id: "ground.gb-land-use", label: "Past land use", topic: "ground-soil", answer: "count_by_band", state: "none", count: 0, bands: [], reach_km: 0.5 };
  const words = (maps_read, more = {}) => line(statementOf({ ...c, maps_read, ...more }));
  assert.equal(words([six]), "none found within 500 m");
  const gap = "On the maps of 1892 to 1905 and 1944 to 1966 these kinds weren't looked for, so finding none there means not checked: dock or wharf; timber yard";
  assert.equal(words([six, later, { ...later, source: "b", date_from: 1892, date_to: 1905 }]), `none found within 500 m. ${gap}`);
  assert.match(words([six, later], { state: "found", count: 1, bands: [{ from_km: 0, to_km: 0.1, label: "0–100 m", count: 1 }] }), /^1 within 500 m .*\. On the map of 1944 to 1966 these kinds weren't looked for/);
  assert.equal(words([six, { ...later, tiles_read: 0, tiles_no_map: 9 }]), "none found within 500 m", "no sheet here: nothing was left unread");
  assert.match(words([six, { ...later, tiles_read: 2, tiles_not_checked: 7, complete: false, kinds_not_looked_for: [] }]), /Only part of this area was read on the map of 1944 to 1966$/);
  assert.match(analystLine({ ...c, maps_read: [six, later] }), /finding none there means not checked: dock or wharf; timber yard/, "the AI review reads it too");
});

await test("every kind the service lists has plain words, and one drawn without a label a name", () => {
  for (const k of ["gas_works", "chemical_tar_oil", "tannery_leather", "metal_works_foundry", "electricity_works", "mine_shaft", "waste_sewage_refuse", "depot_garage_tank", "textile_dye_bleach", "quarry_pit", "brick_tile_lime_cement", "paper_mill", "military_explosives", "railway_land", "works_unspecified", "engineering_works", "brewery_distillery_malting", "slaughterhouse", "smithy", "burial_ground", "mill_other", "dock_wharf", "shipyard_boatyard", "timber_yard", "scrap_builders_yard", "electricity_substation", "redeveloped"])
    assert.ok(hasWords(k), k);
  assert.equal(labelOf({ label: "(no label)", category: "quarry_pit" }), "Unlabelled quarry or pit"); assert.equal(labelOf({ label: "Sand Pit" }), "Sand Pit");
});

// get_data with the historic maps service, as the run asks it.
const site = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.605, 55.976], [-3.600, 55.976], [-3.600, 55.979], [-3.605, 55.979], [-3.605, 55.976]]] } };
const tools = (historicMaps) => {
  let k = 0;
  const t = createDataTools({ historicMaps, resolve: () => ({ feature: site, label: "Linlithgow" }), keep: () => `c${++k}`, now: () => "2026-12-09T21:00:00Z" });
  const id = t.keepDataset({ id: "service:historic-maps", title: "Past land uses on old Ordnance Survey maps, Great Britain", publisher: "asktobler.ai lab", licence: "CC0 1.0 (GB1900 map labels); maps CC BY", licence_class: "open",
    service: { key: "historic-maps", title: "Past land uses", access: { type: "historic-maps" } }, concepts: [] }, "B");
  return { t, id };
};

await test("get_data: names are the labels, shown not matched; details and the map tile kept; no coordinates", async () => {
  const { t, id } = tools(async () => answer([OBS("lin-f11", { label: "Gas Works", position_of: "feature", accuracy_m: 30, source: "nls_25_inch_1892_1914", date_from: 1892, date_to: 1905, reader: "claude", review: "right" }),
    OBS("q1", { label: "Old Quarry", category: "quarry_pit", concern: "medium", lat: 55.9711, lon: -3.5891 })]));
  let kept = [];
  const out = await t.get_data({ dataset: id, place: "Linlithgow", within_km: 0.5, collect: (f) => { kept = f; } });
  assert.equal(out.within_distance, 1, "the quarry is about 0.6 km off, beyond 0.5 km");
  assert.equal(kept[0].name, "Gas Works");
  assert.equal(kept[0].unnamed, true, "a label is a description, never a proper name");
  assert.equal(kept[0].type, "gas works");
  assert.deepEqual(kept[0].fid, { field: "id", value: "lin-f11" });
  assert.equal(kept[0].source.service, "historic-maps");
  assert.match(kept[0].source.url, /^https:\/\/mapseries-tilesets/);
  assert.equal(kept[0].extra.years, "1892–1905");
  assert.equal(kept[0].extra.reader, "claude");
  assert.ok(!JSON.stringify(out.nearest).match(/55\.97|-3\.60/), "the analyst never reads a coordinate");
  assert.equal(out.sources_read[0].source, "os_six_inch_2nd_labels");
  assert.equal(out.licence_class, "open");
  assert.ok(!out.capped);
  assert.equal(completenessOf({ features: kept, meta: { capped: out.capped || false } }).completeness, "complete");
});

await test("get_data: a truncated answer is capped (never a clear none); no connection or no answer is not checked", async () => {
  const { t, id } = tools(async () => answer([], { truncated: true }));
  const out = await t.get_data({ dataset: id, place: "Linlithgow", within_km: 0.5 });
  assert.match(out.capped, /2,000-record limit/);
  assert.equal(completenessOf({ features: [], meta: { capped: out.capped } }).completeness, "capped");
  const off = tools(null);
  assert.match((await off.t.get_data({ dataset: off.id, place: "Linlithgow", within_km: 0.5 })).not_checked, /isn't connected/);
  const down = tools(async () => { throw new Error("The historic maps service answered 503"); });
  assert.match((await down.t.get_data({ dataset: down.id, place: "Linlithgow", within_km: 0.5 })).not_checked, /503.*not as nothing found/);
});

await test("the check: Great Britain only, at 0.5 km locally (the label allowance), words held to 150 m; Northern Ireland keeps its own", async () => {
  const { catalogue } = await loadCatalogue(async (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8")));
  const at = (bbox, nation) => planChecks(catalogue, { bbox, countries: ["United Kingdom"], offshore: false, sea: false, areas: { [nation]: 0 } }, "local");
  const gb = at([-3.605, 55.976, -3.6, 55.979], "Scotland").find((p) => p.check.id === "ground.gb-land-use");
  assert.equal(gb.reach_km, 0.5);
  assert.equal(gb.sources[0].service, "historic-maps");
  assert.equal(gb.sources[0].precision_m, 150);
  assert.equal(gb.sources[0].name_is_label, true);
  const ni = at([-5.93, 54.59, -5.92, 54.6], "Northern Ireland");
  assert.ok(!ni.some((p) => p.check.id === "ground.gb-land-use"), "not in Northern Ireland");
  assert.ok(ni.some((p) => p.check.id === "ground.ni-land-use"));
  assert.ok(!at([4.89, 52.37, 4.9, 52.38], "Noord-Holland").some((p) => p.check.id === "ground.gb-land-use"));
});

// The map's credits name the record's publisher, so our own layer credits the product, not a person (16 Dec 2026).
await test("our own layers credit asktobler.com, not a person", async () => {
  for (const c of ["uk", "us", "au", "nl"]) {
    const txt = readFileSync(new URL(`../catalogue/config/${c}.json`, import.meta.url), "utf8");
    for (const m of txt.matchAll(/"publisher":\s*"([^"]*asktobler[^"]*)"/g)) assert.ok(!/Dunfey/.test(m[1]), `${c}: ${m[1]}`);
  }
});

console.log(`historic maps: ${n} passed`);
