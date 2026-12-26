// Tests for place finding tools and the conversation loop, with the network and the model faked.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as R from "../js/reference.js";
import { createPlaceTools, placeToolDefs, projectSummary, cleanName, placeName } from "../js/placetools.js";
import { buildMessages, runTurn, resultFor } from "../js/converse.js";
import { skillMethod, isSkillMarker } from "../js/skillref.js";
import { BLOCK_REF, findFeaturesNear, searchAnchors, settlementNear, REVERSE_CALL_MS, suggestPlaces, lookupOsm } from "../js/gazetteer.js";
import { rateConfidence, runCheck } from "../js/confidence.js";
import * as M from "../js/measure.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));
const anchors = JSON.parse(readFileSync(new URL("../catalogue/anchors.json", import.meta.url))).sources;
// The place-finding skill is private (B3): the page knows its name, version and description; its text is added by
// tobler-api. The load_skill result carries a marker.
const skill = { ...JSON.parse(readFileSync(new URL("./fixtures/skills-manifest.json", import.meta.url), "utf8")).skills.find((x) => x.name === "place-finding"), private: true };

// Fake network: NSTA answers for Jackdaw and block 30/2, Nominatim finds nothing.
const calls = [];
const fetchFn = async (url) => {
  calls.push(String(url));
  const u = decodeURIComponent(String(url));
  const json = (j) => ({ ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) });
  if (u.includes("nominatim")) return json([]);
  if (u.includes("Offshore_hydrocarbon_fields") && u.includes("JACKDAW")) return json({ type: "FeatureCollection", features: [{ type: "Feature", geometry: turf.bboxPolygon([2.33, 56.86, 2.43, 56.93]).geometry, properties: { FIELDNAME: "JACKDAW", FIELDTYPE: "GAS" } }] });
  if (u.includes("surface points") && u.includes("JACKDAW")) return json({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [2.37924, 56.90038] }, properties: { NAME: "JACKDAW", INF_TYPE: "PLATFORM", CRS_NAME: "TM 0 N, ED50" } }] });
  if (u.includes("UKCS_blocks") && u.includes("'30/2'")) return json({ type: "FeatureCollection", features: [{ type: "Feature", geometry: turf.bboxPolygon([2.1985, 56.8327, 2.3985, 56.9994]).geometry, properties: { BLOCK_REF: "30/2", TYPE: "OFFSHORE" } }] });
  return json({ type: "FeatureCollection", features: [] });
};

function memoryHost() {
  const list = [];
  return {
    ref, anchors, readers: { default: "atlas" }, fetchFn, headers: {}, list,
    places: () => list,
    findPlace: (n) => list.find((p) => p.name.toLowerCase() === String(n).toLowerCase()),
    skillText: () => skillMethod(skill),
    addPlace({ feature, origin, scale }) { const p = { name: `Area ${list.length + 1}`, feature, origin, status: "proposed", edits: [], ...(scale ? { scale, scaleFrom: "request" } : {}) }; list.push(p); return p; },
    updatePlace(name, feature, words) { const p = this.findPlace(name); p.feature = feature; p.edits.push({ change: words }); },
    renamePlace(name, to) { this.findPlace(name).name = to; },
  };
}

await test("typed coordinates are a place: read in code, not searched as a name (Rob's log, 20 Nov)", async () => {
  const host = memoryHost();
  const t = createPlaceTools(host);
  calls.length = 0;
  const out = await t.exec("find_place", { query: "55.522759, -5.650122" });
  assert.equal(out.candidates.length, 1);
  const c = out.candidates[0];
  assert.equal(c.name, "55.52276° N, 5.65012° W");
  assert.equal(c.type, "coordinates you typed");
  assert.deepEqual([c.lat, c.lon], [55.5228, -5.6501]);
  assert.equal(c.details.read_as, "decimal degrees");
  assert.match(c.details.other_reading, /other way round/);
  assert.match(out.note, /not searched for as a name/);
  assert.ok(!calls.some((u) => /nominatim\.openstreetmap\.org\/search|wikidata/.test(u)), "no name search for coordinates");
  // A point there, as the person asked: high confidence, exactly what was typed.
  const p = await t.exec("make_place", { anchor: c.id, shape: "point", words: "a point marker at these coordinates", match: "named_place", reason: "typed" });
  assert.equal(p.confidence, "high");
  assert.deepEqual(host.list[0].feature.geometry.coordinates, [-5.650122, 55.522759], "not rounded");
  assert.equal(host.list[0].origin.role, "point");
  // Coordinates straight in make_place's anchor work too (the analyst skipping find_place).
  const q = await t.exec("make_place", { anchor: "NT 002 774", shape: "circle", radius_km: 1, words: "1 km round NT 002 774", match: "named_place", reason: "typed" });
  const ctr = turf.centroid(host.list[1].feature).geometry.coordinates;
  assert.ok(Math.abs(ctr[1] - 55.9796) < 0.002 && Math.abs(ctr[0] + 3.6002) < 0.002, `a 1 km circle on Linlithgow Palace's grid square (${ctr})`);
  assert.ok(q.place);
  // Typed longitude first: read the usual way it's in the Indian Ocean, so the land reading is taken, and said.
  const lf = await t.exec("find_place", { query: "-5.650122, 55.522759" });
  assert.equal(lf.candidates.length, 1);
  assert.equal(lf.candidates[0].name, "55.52276° N, 5.65012° W");
  assert.match(lf.note, /Read longitude first/);
  // Nairobi read the other way round would be in the Mediterranean: just Nairobi.
  assert.equal((await t.exec("find_place", { query: "-1.2921, 36.8219" })).candidates.length, 1);
  // Both readings on land (Nigeria and Niger): both offered.
  const both = await t.exec("find_place", { query: "12.5, 13.5" });
  assert.equal(both.candidates.length, 2);
  assert.match(both.note, /Both readings are plausible/);
  // Mixed with a name: the coordinates come first, and the name is still searched.
  calls.length = 0;
  const m = await t.exec("find_place", { query: "Bellochantuy", also: ["55.5167, -5.7"] });
  assert.equal(m.candidates[0].type, "coordinates you typed");
  assert.ok(calls.some((u) => /nominatim/.test(u)), "the name was searched");
});

await test("a private skill loads as a marker that passes through to the Worker unchanged (B3)", async () => {
  assert.equal(skill.name, "place-finding");
  assert.match(skill.description, /Turn words into a place/);
  const out = await createPlaceTools(memoryHost()).exec("load_skill", { name: "place-finding" });
  assert.equal(out.method, `[tobler-skill:place-finding@${skill.version}]`);
  assert.ok(isSkillMarker(out.method));
  assert.equal(resultFor("load_skill", out), out.method);
});

await test("block references are recognised", () => {
  assert.deepEqual("block 30/2a".match(BLOCK_REF).slice(1, 4), ["30", "2", "a"]);
  assert.equal("the 3 km² square".match(BLOCK_REF), null);
});

await test("find_place finds Jackdaw in the NSTA layer", async () => {
  const t = createPlaceTools(memoryHost());
  const r = await t.exec("find_place", { query: "Jackdaw platform" });
  const c = r.candidates.find((x) => x.name === "JACKDAW");
  assert.ok(c, JSON.stringify(r));
  assert.match(c.source, /North Sea Transition Authority/);
  assert.ok(calls.some((u) => u.includes("nominatim")), "OpenStreetMap searched too");
});

await test("make_place builds a 3 km² square on the anchor and records how", async () => {
  const host = memoryHost();
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "Jackdaw" });
  const id = r.candidates.find((x) => x.name === "JACKDAW").id;
  const out = await t.exec("make_place", { anchor: id, shape: "square", area_km2: 3, words: "a 3 km² block around Jackdaw", match: "named_place", reason: "NSTA platform matched by name" });
  assert.equal(out.place, "Area 1");
  near(host.list[0].feature && M.areaKm2(host.list[0].feature), 3, 0.01, "area");
  near(M.distanceKm(turf.centroid(host.list[0].feature), [2.37924, 56.90038]), 0, 0.01, "centred on the platform (km)");
  assert.equal(host.list[0].origin.anchor.source.publisher, "North Sea Transition Authority");
  assert.equal(out.offshore, true);
  // The person asked for this square round the platform: their area, not a search area.
  assert.equal(host.list[0].origin.role, "area");
  assert.equal(out.what_it_is, undefined);
  // The same square standing in for something the clues only point at is a search area, and the tool says so.
  const s2 = await t.exec("make_place", { anchor: id, shape: "circle", radius_km: 2, offset_km: 2, bearing_deg: 90, words: "a wind farm east of Jackdaw", match: "type_near_clues", reason: "x" });
  assert.equal(host.list[1].origin.role, "search_area");
  assert.match(s2.what_it_is, /^A search area \(built from clues round JACKDAW\)/);
  assert.equal(s2.role, "search_area");
  assert.equal(s2.next, undefined, "no instructions in the result");
  assert.match(await projectSummary(host.ref, host.list, null), /a search area \(the site's outline wasn't found\)/);
});

await test("feature shape uses the block outline; edits resize and rotate on the ground", async () => {
  const host = memoryHost();
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "30/2" });
  const blk = r.candidates.find((x) => x.name === "30/2");
  assert.ok(blk && blk.area_km2 > 200, JSON.stringify(r));
  await t.exec("make_place", { anchor: blk.id, shape: "feature", words: "block 30/2", match: "named_place", reason: "NSTA block reference" });
  const e = await t.exec("edit_place", { place: "Area 1", resize_to: 100, rotate_deg: 30 });
  near(e.area_km2, 100, 0.5, "resized area");
  assert.match(e.changed, /rotated 30°.*resized to 100/);
  const g = await t.exec("get_place", { place: "Area 1" });
  assert.equal(g.how_made.words, "block 30/2");
  assert.equal(g.edits.length, 1);
});

await test("offset and circle", async () => {
  const host = memoryHost();
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "Jackdaw" });
  const id = r.candidates.find((x) => x.name === "JACKDAW").id;
  await t.exec("make_place", { anchor: id, shape: "circle", radius_km: 2, offset_km: 10, bearing_deg: 0, words: "2 km circle 10 km north of Jackdaw", match: "settlement_or_region", reason: "offset from a single anchor" });
  const c = turf.centroid(host.list[0].feature).geometry.coordinates;
  near(M.distanceKm(c, [2.37924, 56.90038]), 10, 0.05, "10 km away");
  near(M.bearing([2.37924, 56.90038], c), 0, 1, "to the north");
  near(M.areaKm2(host.list[0].feature), Math.PI * 4, 0.1, "area of a 2 km circle");
});

await test("offer_choices passes the candidates and the recommendation to the page", async () => {
  const host = memoryHost();
  let shown = null;
  host.offerChoices = (o) => { shown = o; };
  const t = createPlaceTools(host);
  await t.exec("find_place", { query: "Jackdaw" });
  const ids = [...t.candidates.keys()];
  assert.ok(ids.length >= 2, "Jackdaw platform and field found");
  const out = await t.exec("offer_choices", { candidates: ids.slice(0, 2), recommended: ids[1], reason: "the field outline" });
  assert.equal(out.offered, 2);
  assert.equal(shown.recommended.id, ids[1]);
  await assert.rejects(() => t.exec("offer_choices", { candidates: [ids[0], ids[1]], recommended: "C99", reason: "x" }), /must be one of the candidates/);
});

await test("Heswall (26 Nov): a road keeps its line; one of a name within 300 m is one choice; no ids reach the person; a pick needs no second yes", async () => {
  const line = (lon, lat) => ({ type: "LineString", coordinates: [[lon - 0.002, lat], [lon + 0.002, lat + 0.0005]] });
  const row = (id, type, lon, lat, place) => ({ osm_type: "way", osm_id: id, category: "highway", type, lat: String(lat), lon: String(lon), name: "Brimstage Road", display_name: place, importance: 0.05, geojson: line(lon, lat), address: { country: "United Kingdom" } });
  const nom = [row(1, "primary", -3.0743, 53.3296, "Brimstage Road, Heswall, Wirral, Liverpool City Region, England, CH60 1XF, United Kingdom"),
    row(2, "residential", -3.0747, 53.3295, "Brimstage Road, Heswall, Wirral, Liverpool City Region, England, CH60 1XF, United Kingdom"),
    row(3, "primary", -3.0351, 53.337, "Brimstage Road, Higher Bebington, Brimstage, Wirral, Liverpool City Region, England, CH63 6HY, United Kingdom")];
  const host = memoryHost();
  host.fetchFn = async (url) => { const u = String(url); const j = (x) => ({ ok: true, status: 200, json: async () => x, text: async () => JSON.stringify(x) });
    return /nominatim/.test(u) && /Brimstage/.test(decodeURIComponent(u)) ? j(nom) : j(/nominatim/.test(u) ? [] : { type: "FeatureCollection", features: [] }); };
  let shown = null, picked = null;
  host.offerChoices = (o) => { shown = o; };
  host.pickedCandidate = () => picked;
  host.addPlace = function ({ feature, origin, scale, status = "proposed" }) { const p = { name: `Area ${this.list.length + 1}`, feature, origin, status, edits: [] }; this.list.push(p); return p; };
  const t = createPlaceTools(host);
  const out = await t.exec("find_place", { query: "Brimstage Road" });
  const roads = out.candidates.filter((c) => c.name === "Brimstage Road");
  assert.equal(roads.length, 3);
  const [a, b, c] = roads.map((x) => t.candidates.get(x.id));
  assert.equal(a.geometry.type, "LineString", "the road keeps its line");
  assert.deepEqual(a.lonlat, [-3.0743, 53.3296], "anchored on Nominatim's own point");
  const o = await t.exec("offer_choices", { candidates: [a.id, b.id, c.id], recommended: a.id, reason: `${a.id} is the primary road by the station; ${b.id} the residential stretch; ${c.id} is further east` });
  assert.equal(o.offered, 2, "the two Heswall stretches, 30 m apart, are one choice");
  assert.equal(o.recommended_name, "Brimstage Road, Heswall");
  assert.doesNotMatch(o.reason, /\bC\d+\b/);
  assert.match(o.reason, /Brimstage Road, Heswall is the primary road/);
  assert.deepEqual(shown.choices.map((x) => shown.labels.get(x)), ["Brimstage Road, Heswall", "Brimstage Road, Higher Bebington"]);
  await assert.rejects(() => t.exec("offer_choices", { candidates: [a.id, b.id], recommended: a.id, reason: "x" }), /same Brimstage Road within 300 m/);
  // Picked on the map, built as seen: accepted, and the step says it's a line, not an outline.
  picked = a.id;
  const p = await t.exec("make_place", { anchor: a.id, shape: "feature", words: "brimstage road near the train station", match: "named_place", reason: "picked" });
  assert.equal(host.list.at(-1).status, "accepted");
  assert.match(p.shown_as, /^accepted/);
  assert.equal(p.how, "the line of Brimstage Road");
  // Built as something else (a buffer round it): a proposal, as before.
  const q = await t.exec("make_place", { anchor: a.id, shape: "buffer", buffer_km: 1.609344, words: "buffer it by a mile", match: "named_place", reason: "asked" });
  assert.equal(q.shown_as, "proposal");
});

await test("when Overpass is down, schools come from Nominatim, nearest first, and the next call fails fast", async () => {
  const seen = [];
  const f = async (url) => {
    seen.push(String(url));
    if (/interpreter/.test(String(url))) return { ok: false, status: 502, text: async () => "Bad gateway", json: async () => ({}) };
    return { ok: true, status: 200, json: async () => [
      { name: "Far School", category: "amenity", type: "school", lat: "55.97", lon: "-3.19", osm_type: "way", osm_id: 1 },
      { name: "Near School", category: "amenity", type: "school", lat: "55.955", lon: "-3.19", osm_type: "way", osm_id: 2 },
      { name: "A Cafe", category: "amenity", type: "cafe", lat: "55.954", lon: "-3.19", osm_type: "node", osm_id: 3 }] };
  };
  // No OpenStreetMap copy here: the test is about Overpass, and the copy is real network (reachable from this
  // workspace since 4 Dec, which made it answer for substations).
  const r = await findFeaturesNear([-3.19, 55.953], "school", 3, { fetchFn: f, osmCopy: null });
  assert.deepEqual(r.candidates.map((c) => c.name), ["Near School", "Far School"]);
  assert.match(r.note, /Overpass was busy/);
  const t0 = Date.now();
  await assert.rejects(() => findFeaturesNear([-3.19, 55.953], "substation", 3, { fetchFn: f, osmCopy: null }), /isn't answering right now/);
  assert.ok(Date.now() - t0 < 1000, "failed fast");
});

await test("unknown anchors give a useful error", async () => {
  const t = createPlaceTools(memoryHost());
  await assert.rejects(() => t.exec("make_place", { anchor: "C99", shape: "point", words: "x", match: "none", reason: "x" }), /Use find_place first/);
});

await test("scale is worked out: size, map view, and the request when it says", async () => {
  assert.equal(R.deduceScale(turf.point([0, 0])), "local");
  assert.equal(R.deduceScale(turf.bboxPolygon([2.2, 56.8, 2.4, 57.0])), "local"); // a licence block
  assert.equal(R.deduceScale(turf.bboxPolygon([-3, 55, 2, 58])), "regional");
  assert.equal(R.deduceScale(turf.bboxPolygon([30, -27, 41, -10])), "global"); // Mozambique-sized
  // Map view widths: a street, Scotland, the world (including a view wider than 360°).
  assert.equal(R.scaleForKm(R.viewKm([-3.62, 55.97, -3.58, 55.99])), "local");
  assert.equal(R.scaleForKm(R.viewKm([-7, 54.5, 0, 59])), "regional");
  assert.equal(R.scaleForKm(R.viewKm([-400, -80, 400, 80])), "global");
  near(R.viewKm([0, 0, 1, 0.5]), 55.7, 0.5, "1° wide, half a degree tall at the equator");
  // The request can set the scale; the summary says where it came from and gives the map view.
  const host = memoryHost();
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "Jackdaw" });
  await t.exec("make_place", { anchor: r.candidates[0].id, shape: "point", words: "screen the whole North Sea from Jackdaw", match: "named_place", reason: "x", scale: "regional" });
  const s = await projectSummary(ref, host.list, "Area 1", [-7, 54.5, 0, 59]);
  assert.match(s, /scale regional \(from request\)/);
  assert.match(s, /Map view: about \d+ km across \(regional scale\)/);
  assert.match(await projectSummary(ref, [], null, [-3.62, 55.97, -3.58, 55.99]), /No places yet\.\nMap view: about \d+ km across \(local scale\)/);
});

await test("confidence is worked out from the evidence, not chosen", async () => {
  const wd = { name: "Reko Diq Mine", type: "mine", source: { id: "wikidata", publisher: "Wikidata contributors" } };
  const nsta = { name: "JACKDAW", type: "PLATFORM", source: { id: "nsta-surface", atlas_id: "x", publisher: "North Sea Transition Authority" } };
  const village = { name: "Sembehun", type: "village", source: { id: "osm-nominatim" } };
  const salar = { name: "Salar del Rincón", type: "salt flat", source: { id: "wikidata" } };
  const ok = { pass: true, tight: true, direction: "E" }, ring = { pass: true, tight: true }, far = { pass: true, tight: false, direction: "SE" }, bad = { pass: false };
  assert.equal(rateConfidence({ cand: nsta, match: "name_and_type", shape: "point" }).confidence, "high");
  assert.equal(rateConfidence({ cand: wd, match: "name_and_type", shape: "point" }).confidence, "medium", "a gazetteer point on its own");
  assert.equal(rateConfidence({ cand: wd, match: "name_and_type", checks: [ok], shape: "point" }).confidence, "high", "confirmed by a check");
  assert.equal(rateConfidence({ cand: wd, match: "name_and_type", checks: [ok, bad], shape: "point" }).confidence, "low", "Reko Diq: a failed check");
  assert.equal(rateConfidence({ cand: nsta, match: "name_and_type", checks: [bad], shape: "point" }).confidence, "low", "even authoritative");
  assert.equal(rateConfidence({ cand: village, match: "name_and_type", shape: "point" }).confidence, "low", "Sierra Rutile: a village isn't the mine");
  assert.equal(rateConfidence({ cand: salar, match: "name_and_type", checks: [ok], shape: "point" }).confidence, "medium", "a point for a salt flat");
  assert.equal(rateConfidence({ cand: salar, match: "name_and_type", checks: [ok], shape: "feature" }).confidence, "high", "its outline is fine");
  assert.equal(rateConfidence({ cand: wd, match: "name_and_type", checks: [ring], shape: "point" }).confidence, "medium", "a distance alone is a ring");
  assert.equal(rateConfidence({ cand: wd, match: "name_and_type", checks: [ring, ring], shape: "point" }).confidence, "high", "two rings cross");
  assert.equal(rateConfidence({ cand: wd, match: "name_and_type", checks: [far], shape: "point" }).confidence, "medium", "Nachtigal: 250 km downstream pins nothing");
  assert.equal(rateConfidence({ cand: wd, match: "type_near_clues", checks: [ok], shape: "point" }).confidence, "medium");
  assert.equal(rateConfidence({ cand: wd, match: "type_near_clues", checks: [ok, ring], shape: "point" }).confidence, "high");
  assert.equal(rateConfidence({ cand: nsta, match: "name_and_type", offset: true, shape: "circle" }).confidence, "medium", "offset caps at medium");
  assert.equal(rateConfidence({ cand: village, match: "settlement_or_region", offset: true, checks: [ok], shape: "point" }).confidence, "medium");
  assert.equal(rateConfidence({ cand: village, match: "named_place", shape: "circle" }).confidence, "high", "the person asked for the village itself");
  assert.equal(rateConfidence({ cand: wd, match: "name_only", shape: "point" }).confidence, "low");
  // Checks: distance within max(3 km, 35%); direction from the site within 45°.
  const site = [0, 0], east25 = { lonlat: M.destination(site, 25, 90), name: "X" };
  assert.equal(runCheck(site, east25, { expected_km: 25, direction: "E" }).pass, true);
  assert.equal(runCheck(site, east25, { expected_km: 30, direction: "ENE" }).pass, true);
  assert.equal(runCheck(site, east25, { expected_km: 80, direction: "E" }).pass, false);
  assert.equal(runCheck(site, east25, { expected_km: 25, direction: "W" }).pass, false);
  // Through the tool: Jackdaw with a check against the block it sits in.
  const host = memoryHost();
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "Jackdaw" });
  const b = await t.exec("find_place", { query: "30/2" });
  const out = await t.exec("make_place", { anchor: r.candidates.find((x) => x.name === "JACKDAW").id, shape: "point", words: "the Jackdaw platform, about 4 km from block 30/2's centre", match: "name_and_type", reason: "x",
    checks: [{ against: b.candidates[0].id, expected_km: 60 }] });
  assert.equal(out.confidence, "low");
  assert.equal(out.checks[0].pass, false);
  assert.equal(host.list[0].origin.confidence, "low");
});

await test("project summary has no coordinates", async () => {
  const host = memoryHost();
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "Jackdaw" });
  await t.exec("make_place", { anchor: r.candidates[0].id, shape: "square", area_km2: 3, words: "3 km² around Jackdaw", match: "named_place", reason: "x" });
  const s = await projectSummary(ref, host.list, "Area 1");
  assert.match(s, /Area 1 \[in focus\] \(proposed\): 3 km², offshore/);
  assert.doesNotMatch(s, /56\.9|2\.379/);
});

await test("the summary says which way each other site lies from the current one; not when they overlap (F130)", async () => {
  const sq = (x, y, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
  const at = (name, f) => ({ name, status: "drawn", feature: f, origin: { method: "drawn" }, edits: [] });
  const s = await projectSummary(ref, [at("A", sq(-3.4, 55.9)), at("B", sq(-3.4, 56.0)), at("C", sq(-3.3, 55.9)), at("D", sq(-3.41, 55.89, 0.05))], "A");
  const line = (n) => s.split("\n").find((l) => l.startsWith(`- ${n} `));
  assert.match(line("B"), /lies north of the site in focus/); assert.match(line("C"), /lies east of the site in focus/);
  assert.doesNotMatch(line("A"), /lies/); assert.doesNotMatch(line("D"), /lies/, "A is inside D");
  assert.doesNotMatch(await projectSummary(ref, [at("A", sq(-3.4, 55.9)), at("B", sq(-3.4, 56.0))], null), /lies/, "no current site");
});

await test("messages alternate and start with the user", () => {
  const m = buildMessages({ recent: [{ role: "assistant", text: "hi" }, { role: "user", text: "(I accepted Area 1.)" }, { role: "user", text: "make it bigger" }, { role: "assistant", text: "done" }], summary: "- Area 1", userText: "rotate it" });
  assert.deepEqual(m.map((x) => x.role), ["user", "assistant", "user"]);
  assert.match(m[0].content, /accepted Area 1[\s\S]*make it bigger/);
  assert.match(m.at(-1).content, /^<project>\n- Area 1\n<\/project>\n\nrotate it$/);
});

await test("a turn runs tools and every tool_use gets a result", async () => {
  const host = memoryHost();
  const t = createPlaceTools(host);
  const script = [
    { stop_reason: "tool_use", content: [{ type: "tool_use", id: "a", name: "load_skill", input: { name: "place-finding" } }, { type: "tool_use", id: "b", name: "find_place", input: { query: "Jackdaw" } }] },
    { stop_reason: "tool_use", content: [{ type: "text", text: "Found it." }, { type: "tool_use", id: "c", name: "make_place", input: { anchor: "C1", shape: "square", area_km2: 3, words: "w", match: "named_place", reason: "r" } }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: "Here's a 3 km² square around JACKDAW. Is that what you meant?" }] },
  ];
  const seen = [];
  const res = await runTurn({
    prompt: { kind: "conversation" }, messages: [{ role: "user", content: "x" }], tools: placeToolDefs([skill]),
    exec: (n, i) => t.exec(n, i),
    callClaude: async ({ messages }) => { seen.push(messages); return script.shift(); },
  });
  assert.match(res.text, /Is that what you meant/);
  const toolResults = seen[1].at(-1).content;
  assert.deepEqual(toolResults.map((r) => r.tool_use_id), ["a", "b"]);
  assert.equal(host.list.length, 1);
});

await test("holes in a published outline are filled and reported, not swapped for another shape", async () => {
  const G = await import("../js/geometry.js");
  const outer = [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0]], hole = [[0.04, 0.04], [0.06, 0.04], [0.06, 0.06], [0.04, 0.06], [0.04, 0.04]];
  const r = G.fillHoles({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [outer, hole] } });
  assert.equal(r.holes, 1);
  assert.equal(r.feature.geometry.coordinates.length, 1);
  assert.ok(r.addedKm2 > 4.8 && r.addedKm2 < 5.0, `hole area ${r.addedKm2}`);
  assert.equal(G.fillHoles(r.feature).holes, 0);
});

await test("feature search uses the atlas, and reports OpenStreetMap as not checked when it's down", async () => {
  const { atlasFeaturesNear } = await import("../js/atlasfeatures.js");
  const calls = [];
  const call = async (tool, args) => {
    calls.push(tool);
    if (tool === "find_datasets") return { results: [
      { id: "mrds", title: "Minerals Resource Data System", publisher: "U.S. Geological Survey", publisher_type: "public-body", licence: "public domain" },
      { id: "fake", title: "Pennsylvania mines", publisher: "PSU", publisher_type: "academic", extent_may_be_overstated: true },
      { id: "broken", title: "Global mining polygons", publisher: "WMU", publisher_type: "academic" },
    ] };
    if (args.id === "broken") throw new Error("atlas: Couldn't fetch features: Requested operation is not supported");
    if (args.id === "mrds") return { returned: 3, features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [27.095, -11.255] }, properties: { site_name: "Kipoi Central", commod1: "Copper" } },
      { type: "Feature", geometry: { type: "Point", coordinates: [27.073, -11.232] }, properties: { site_name: "Judeira", commod1: "Copper" } },
      { type: "Feature", geometry: { type: "Point", coordinates: [29.5, -9.0] }, properties: { site_name: "Far away" } },
    ] };
    throw new Error("unexpected " + args.id);
  };
  const r = await atlasFeaturesNear([27.06, -11.21], "mine or quarry", 25, { call, host: { readers: { default: "atlas" } } });
  assert.deepEqual(r.candidates.map((c) => c.name), ["Judeira", "Kipoi Central"], "nearest first, far one dropped");
  assert.equal(r.candidates[0].source.authoritative, true);
  assert.ok(!calls.includes("fake"), "overstated extents skipped");
  assert.ok(r.checked.some((x) => x.error && /not supported/.test(x.error)), "a broken layer is reported, not hidden");
  // Through the tool, with Overpass failing.
  const host = memoryHost();
  host.atlas = call;
  host.fetchFn = async (url) => { if (/overpass|interpreter/.test(url)) throw new Error("timed out"); return fetchFn(url); };
  const t = createPlaceTools(host);
  const town = await t.exec("find_place", { query: "Jackdaw" });
  const out = await t.exec("find_features_near", { anchor: town.candidates[0].id, feature_type: "mine or quarry", radius_km: 25 });
  const osm = out.sources.find((s) => s.source === "OpenStreetMap");
  assert.ok(osm.not_checked, "OpenStreetMap marked not checked");
  assert.ok(out.sources.find((s) => s.source === "AI Living World Atlas").found >= 0);
});

await test("an admin area anchors on its centre but builds as its outline, main part kept and the rest reported", async () => {
  const sq = (x, y, d) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
  const host = memoryHost();
  host.fetchFn = async (url) => {
    const u = decodeURIComponent(String(url));
    if (u.includes("nominatim") && u.includes("q=Fife")) return { ok: true, status: 200, json: async () => [{ osm_type: "relation", osm_id: 1, category: "boundary", type: "administrative", addresstype: "county", name: "Fife", display_name: "Fife, Scotland, United Kingdom", lat: "56.33", lon: "-3.0", importance: 0.6, address: { country: "United Kingdom" }, geojson: { type: "MultiPolygon", coordinates: [sq(-3.6, 56.0, 0.8), sq(-2.56, 56.18, 0.02)] } }] };
    return fetchFn(url);
  };
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "Fife" });
  const c = r.candidates.find((x) => x.has_outline);
  assert.ok(c, "outline offered");
  const out = await t.exec("make_place", { anchor: c.id, shape: "feature", words: "Fife", match: "named_place", reason: "x" });
  const g = host.list[0].feature.geometry;
  assert.equal(g.type, "Polygon");
  assert.match(out.how, /1 smaller part/);
  assert.equal(out.confidence, "high");
  const pt = await t.exec("make_place", { anchor: c.id, shape: "point", words: "Fife", match: "named_place", reason: "x" });
  assert.equal(pt.confidence, "medium", "a point for a county");
});

await test("a named licence block is found by searching the catalogue's layers for that country", async () => {
  const sq = (x, y, d) => ({ type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  const asked = [];
  const host = memoryHost();
  host.ref = { get: async (k) => (k === "countries" ? { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "Nigeria", iso: "NGA" }, geometry: sq(3, 4.3, 10) }] } : { type: "FeatureCollection", features: [] }) };
  host.atlas = async (tool, args) => {
    if (tool === "find_datasets") {
      assert.ok(args.bbox[1] < 4.3 - 2, "country search includes its waters");
      return { matches: 3, results: args.concept === "oil-gas" ? [
        { id: "wells", title: "Wells", publisher: "Ministry", publisher_type: "central-gov" },
        { id: "junk", title: "KY Oil and Gas Wells", publisher: "Kentucky", publisher_type: "unknown", extent_may_be_overstated: true },
        { id: "blocks", title: "Petroleum licence blocks", publisher: "Regulator", publisher_type: "regulator" },
      ] : [] };
    }
    asked.push(args.id);
    assert.equal(args.text, "145", "server search on the distinctive part");
    if (args.id === "blocks") return { returned: 2, features: [
      { type: "Feature", properties: { lic_type: "OML", number: "145", operator: "X" }, geometry: sq(5, 3.5, 0.3) },
      { type: "Feature", properties: { lic_type: "OML", number: "1450" }, geometry: sq(6, 3.5, 0.3) },
    ] };
    return { returned: 1, features: [{ type: "Feature", properties: { name: "OML 145 well" }, geometry: { type: "Point", coordinates: [5.1, 3.6] } }] };
  };
  host.fetchFn = async () => ({ ok: true, status: 200, json: async () => [] });
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "OML 145", kind: "licence block or concession", area: "Nigeria" });
  assert.equal(asked[0], "blocks", "licence layer asked first");
  assert.ok(!asked.includes("junk"), "overstated extents skipped");
  const c = r.candidates[0];
  assert.match(c.source, /licence blocks/);
  assert.ok(c.area_km2 > 0, "comes with its outline");
  assert.equal(r.atlas.found, 1, "1450 isn't 145; the well point is the wrong geometry");
  assert.equal(r.atlas.layers_checked.skipped_wrong_geometry, 1);
  assert.equal(r.atlas.layers_checked.asked, 2);
  assert.match(r.atlas.searched, /Nigeria and its waters/);
});

await test("a site from an atlas candidate is that feature fetched again for its own extent, not the search's simplified shape (fault 63)", async () => {
  const sq = (x, y, d) => ({ type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  // The fine outline: a 0.3° square with a bite out of one side (more vertices). The coarse one: the search's
  // generalised version, a smaller plain square, as the atlas returns over a country-sized box.
  const fine = { type: "Polygon", coordinates: [[[5, 3.5], [5.3, 3.5], [5.3, 3.65], [5.29, 3.66], [5.3, 3.67], [5.3, 3.8], [5, 3.8], [5, 3.5]]] };
  const coarse = sq(5.01, 3.51, 0.27);
  const setup = ({ failNarrow = false, otherId = false } = {}) => {
    const host = memoryHost();
    const boxes = [];
    host.ref = { get: async (k) => (k === "countries" ? { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "Nigeria", iso: "NGA" }, geometry: sq(3, 4.3, 10) }] } : { type: "FeatureCollection", features: [] }) };
    host.atlas = async (tool, args) => {
      if (tool === "find_datasets") return { matches: 1, results: args.concept === "oil-gas" ? [] : [{ id: "blocks", title: "Petroleum licence blocks", publisher: "Regulator", publisher_type: "regulator" }] };
      const span = args.bbox[2] - args.bbox[0];
      boxes.push(span);
      if (span > 1) return { returned: 1, features: [{ type: "Feature", properties: { OBJECTID: 7, lic_type: "OML", number: "145" }, geometry: coarse }] };
      if (failNarrow) throw new Error("timed out");
      return { returned: 2, features: [
        { type: "Feature", properties: { OBJECTID: otherId ? 8 : 7, lic_type: "OML", number: "145" }, geometry: fine },
        { type: "Feature", properties: { OBJECTID: 9, lic_type: "OML", number: "146" }, geometry: sq(5.3, 3.5, 0.3) },
      ] };
    };
    host.fetchFn = async () => ({ ok: true, status: 200, json: async () => [] });
    return { host, boxes, t: createPlaceTools(host) };
  };
  {
    const { host, boxes, t } = setup();
    const r = await t.exec("find_place", { query: "OML 145", kind: "licence block or concession", area: "Nigeria" });
    host.ref = ref;
    const out = await t.exec("make_place", { anchor: r.candidates[0].id, shape: "feature", words: "OML 145", match: "named_place", reason: "x" });
    const p = host.list[0];
    assert.deepEqual(p.feature.geometry.coordinates, fine.coordinates, "the site is the fine outline");
    assert.ok(boxes.at(-1) < 0.4, `asked again over the feature's own box (${boxes.at(-1)}°)`);
    const d = p.origin.outline_detail;
    assert.equal(d.refetched, true);
    assert.equal(d.vertices_before, 5);
    assert.equal(d.vertices_after, 8);
    assert.ok(d.area_after_km2 > d.area_before_km2, "recorded both areas");
    assert.ok(!("geometry" in d), "no geometry in the origin record");
    assert.match(out.how, /fetched again from Regulator for its own extent \(5 → 8 vertices/);
  }
  {
    const { host, t } = setup({ failNarrow: true });
    const r = await t.exec("find_place", { query: "OML 145", kind: "licence block or concession", area: "Nigeria" });
    host.ref = ref;
    const out = await t.exec("make_place", { anchor: r.candidates[0].id, shape: "feature", words: "OML 145", match: "named_place", reason: "x" });
    near(M.areaKm2(host.list[0].feature) * 1e6, M.areaKm2(coarse) * 1e6, 1, "falls back to what it has");
    assert.equal(host.list[0].origin.outline_detail.refetched, false);
    assert.match(out.how, /simplified to suit the search area/, "and says so");
  }
  {
    // Matched by the publisher's id, never by a neighbour that happens to fit the box.
    const { host, t } = setup({ otherId: true });
    const r = await t.exec("find_place", { query: "OML 145", kind: "licence block or concession", area: "Nigeria" });
    host.ref = ref;
    await t.exec("make_place", { anchor: r.candidates[0].id, shape: "feature", words: "OML 145", match: "named_place", reason: "x" });
    assert.equal(host.list[0].origin.outline_detail.refetched, false, "no feature with the same id: not swapped");
  }
});

await test("with no licence layers there, the reply says so rather than pointing elsewhere", async () => {
  const host = memoryHost();
  host.ref = { get: async () => ({ type: "FeatureCollection", features: [] }) };
  host.view = () => [2, 3, 9, 7];
  host.atlas = async () => ({ matches: 0, results: [] });
  host.fetchFn = async () => ({ ok: true, status: 200, json: async () => [] });
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "OML 145", kind: "licence block or concession" });
  assert.equal(r.atlas.layers_found, 0);
  assert.match(r.atlas.note, /no licence block or concession layers covering the map view/);
});

await test("a road search skips junction-point layers and keeps going until it finds lines", async () => {
  const host = memoryHost();
  const asked = [];
  host.atlas = async (tool, args) => {
    if (tool === "find_datasets") return { matches: 25, results: [
      ...Array.from({ length: 22 }, (_, i) => ({ id: `j${i}`, title: `Motorway junctions ${i}`, publisher: "Roads agency", publisher_type: "central-gov" })),
      { id: "lines", title: "Open Roads", publisher: "Mapping agency", publisher_type: "mapping-agency" },
    ] };
    asked.push(args.id);
    if (args.id === "lines") return { returned: 1, features: [{ type: "Feature", properties: { road_number: "M9" }, geometry: { type: "LineString", coordinates: [[host.at[0] - 0.05, host.at[1]], [host.at[0] + 0.05, host.at[1] + 0.01]] } }] };
    return { returned: 1, features: [{ type: "Feature", properties: { name: "M9 J3" }, geometry: { type: "Point", coordinates: host.at } }] };
  };
  const t = createPlaceTools(host);
  const town = await t.exec("find_place", { query: "Jackdaw" });
  const { lon, lat } = town.candidates[0];
  host.at = [lon, lat];
  const out = await t.exec("find_features_near", { anchor: town.candidates[0].id, feature_type: "main road", radius_km: 50, name: "M9" });
  assert.equal(asked[0], "lines", "line layer asked before junction layers");
  const atl = out.sources.find((s) => s.source === "AI Living World Atlas");
  assert.ok(atl.found >= 1);
});

await test("helper searches round a candidate stay off the map unless the person asked for that kind of thing (Rob's Wirral log, 28 Nov)", async () => {
  const { askedForType } = await import("../js/placetools.js");
  assert.equal(askedForType("main road", "next to the school, adjacent to the m53"), false);
  assert.equal(askedForType("park or green space", "build a supermarket on the playing field"), false);
  assert.equal(askedForType("school", "what schools are near Linlithgow?"), true);
  assert.equal(askedForType("hospital or clinic", "any clinics within 5 km"), true);
  const run = async (said, anchorPlace) => {
    const host = memoryHost();
    const drawn = [];
    host.addFindings = (l) => drawn.push(...l);
    host.personMessages = () => [said];
    host.atlas = async (tool) => (tool === "find_datasets" ? { matches: 1, results: [{ id: "lines", title: "Open Roads", publisher: "Mapping agency", publisher_type: "mapping-agency" }] }
      : { returned: 1, features: [{ type: "Feature", properties: { road_number: "M53" }, geometry: { type: "LineString", coordinates: [[host.at[0] - 0.01, host.at[1]], [host.at[0] + 0.01, host.at[1]]] } }] });
    host.fetchFn = async (url) => { if (/overpass|interpreter/.test(url)) throw new Error("timed out"); return fetchFn(url); };
    const t = createPlaceTools(host);
    const town = await t.exec("find_place", { query: "Jackdaw" });
    host.at = [town.candidates[0].lon, town.candidates[0].lat];
    let anchor = town.candidates[0].id;
    if (anchorPlace) { const made = await t.exec("make_place", { anchor, shape: "point", match: "named_place" }); anchor = made.name || host.list.at(-1).name; }
    const out = await t.exec("find_features_near", { anchor, feature_type: "main road", radius_km: 2 });
    return { drawn, out };
  };
  const helper = await run("I'd like to build a supermarket next to the school, adjacent to the M53", false);
  assert.ok(helper.out.listed >= 1, "the analyst still gets the results");
  assert.equal(helper.drawn.length, 0, "nothing drawn round a candidate");
  assert.match(helper.out.on_map, /not drawn/);
  const asked = await run("show me the main roads near Jackdaw", false);
  assert.ok(asked.drawn.length >= 1, "drawn when the person asked for main roads");
  const round = await run("adjacent to the M53", true);
  assert.ok(round.drawn.length >= 1, "drawn round a place");
  assert.equal(round.out.on_map, undefined);
});

await test("a road is found by its number in Tobler's copy of OpenStreetMap (the M53 has no name)", async () => {
  const { findFeaturesNearCopy } = await import("../js/gazetteer.js");
  const at = [-3.08, 53.37];
  const snapshot = async () => ({ data_as_of: "2026-11-24", elements: [
    { type: "way", id: 1, tags: { highway: "motorway", ref: "M53" }, geojson: { type: "LineString", coordinates: [[-3.081, 53.36], [-3.079, 53.38]] } },
    { type: "way", id: 2, tags: { highway: "primary", ref: "A551", name: "Arrowe Park Road" }, geojson: { type: "LineString", coordinates: [[-3.09, 53.37], [-3.085, 53.375]] } }] });
  const r = await findFeaturesNearCopy(at, "main road", 1, { name: "M53", snapshot });
  assert.deepEqual(r.candidates.map((c) => c.source.url), ["https://www.openstreetmap.org/way/1"]);
  const byName = await findFeaturesNearCopy(at, "main road", 1, { name: "Arrowe Park", snapshot });
  assert.equal(byName.candidates.length, 1);
});

await test("a lookup in Tobler's copy keeps only the kind asked for (the copy's file holds a whole group)", async () => {
  const { findFeaturesNearCopy } = await import("../js/gazetteer.js");
  const at = [-2.0175, 50.8186];
  const line = (dx) => ({ type: "LineString", coordinates: [[-2.02 + dx, 50.818], [-2.015 + dx, 50.819]] });
  const snapshot = async () => ({ data_as_of: "2026-11-27", elements: [
    { type: "way", id: 1, tags: { man_made: "pipeline", name: "Purbeck to Southampton Pipeline" }, geojson: line(0) },
    { type: "way", id: 2, tags: { power: "line", name: "Mannington-Chickerell" }, geojson: line(0.005) },
    { type: "node", id: 3, tags: { power: "substation", name: "King Street S/S" }, geojson: { type: "Point", coordinates: [-2.0, 50.81] } }] });
  const kinds = async (type) => (await findFeaturesNearCopy(at, type, 5, { snapshot })).candidates.map((c) => c.type);
  assert.deepEqual(await kinds("substation"), ["power=substation"]);
  assert.deepEqual(await kinds("power line"), ["power=line"]);
  assert.deepEqual(await kinds("pipeline"), ["man_made=pipeline"]);
});

await test("lookups in one step run at the same time; map changes run after them, in order", async () => {
  const { runTurn } = await import("../js/converse.js");
  const log = [];
  let round = 0;
  const callClaude = async () => (round++ === 0
    ? { stop_reason: "tool_use", content: [
      { type: "tool_use", id: "a", name: "find_place", input: { query: "A" } },
      { type: "tool_use", id: "m", name: "make_place", input: {} },
      { type: "tool_use", id: "b", name: "find_place", input: { query: "B" } }] }
    : { stop_reason: "end_turn", content: [{ type: "text", text: "done" }] });
  const exec = async (name, input) => {
    log.push(`start ${name} ${input.query || ""}`.trim());
    await new Promise((ok) => setTimeout(ok, name === "find_place" ? 50 : 1));
    log.push(`end ${name} ${input.query || ""}`.trim());
    return { ok: true };
  };
  const t0 = Date.now();
  const r = await runTurn({ system: "s", messages: [{ role: "user", content: "x" }], tools: [], exec, callClaude });
  assert.ok(Date.now() - t0 < 95, "two 50 ms searches overlapped");
  assert.deepEqual(log.slice(0, 2), ["start find_place A", "start find_place B"]);
  assert.equal(log.indexOf("start make_place") > log.indexOf("end find_place B"), true);
  assert.deepEqual(r.history[2].content.map((x) => x.tool_use_id), ["a", "m", "b"], "results in the order asked");
});

await test("pieces of one road in one layer are joined, so a corridor follows the whole stretch", async () => {
  const host = memoryHost();
  const t = createPlaceTools(host);
  const town = await t.exec("find_place", { query: "Jackdaw" });
  const { lon, lat } = town.candidates[0];
  host.atlas = async (tool) => (tool === "find_datasets"
    ? { matches: 1, results: [{ id: "roads", title: "Open Roads", publisher: "Mapping agency", publisher_type: "mapping-agency", geometry: ["line"] }] }
    : { returned: 3, features: [0, 1, 2].map((i) => ({ type: "Feature", properties: { road_number: "M9" }, geometry: { type: "LineString", coordinates: [[lon - 0.1 + i * 0.05, lat], [lon - 0.05 + i * 0.05, lat]] } })) });
  const out = await t.exec("find_features_near", { anchor: town.candidates[0].id, feature_type: "main road", radius_km: 20, name: "M9" });
  const c = out.candidates.find((x) => x.name === "M9");
  assert.equal(c.details.pieces_joined, 3);
  const built = await t.exec("make_place", { anchor: c.id, shape: "buffer", buffer_km: 0.5, words: "corridor", match: "named_place", reason: "x" });
  assert.ok(built.area_km2 > 5, `corridor covers all three pieces (${built.area_km2} km²)`);
});

await test("places are named after what they were built from, not 'Area 1'", () => {
  const sq = turf.polygon([[[1.9, 57], [1.93, 57], [1.93, 57.016], [1.9, 57.016], [1.9, 57]]]);
  const cand = (name) => ({ cand: { name }, label: name });
  assert.equal(cleanName("JACKDAW"), "Jackdaw");
  assert.equal(cleanName("Bonga North Oil and Gas Field (Nigeria)"), "Bonga North");
  assert.equal(cleanName("30/2"), "30/2");
  assert.equal(cleanName("M9"), "M9");
  assert.match(placeName({ shape: "square" }, cand("JACKDAW"), sq), /^Jackdaw \d(\.\d+)? km²$/);
  assert.equal(placeName({ shape: "feature" }, cand("Linlithgow Loch"), sq), "Linlithgow Loch");
  assert.equal(placeName({ shape: "buffer" }, cand("M9"), sq), "M9 corridor");
  assert.equal(placeName({ shape: "square", name: "the Jackdaw box" }, cand("JACKDAW"), sq), "the Jackdaw box");
  assert.equal(placeName({ shape: "square", name: "Tabernas solar site (placeholder)" }, cand("Tabernas"), sq), "Tabernas solar site (placeholder)", "the analyst's own name isn't rewritten");
  assert.equal(placeName({ shape: "point" }, { cand: { name: "" }, label: "C4" }, sq), null, "no name, no made-up one");
  assert.equal(placeName({ shape: "point", name: "Miri city (OpenStreetMap C29)" }, cand("Miri"), sq), "Miri city", "no candidate ids in names (Miri log, 18 Nov)");
  assert.equal(placeName({ shape: "point", name: "C29: Miri" }, cand("Miri"), sq), "Miri");
});

await test("'United Kingdom' is the UK itself, not its territories (Ben Nevis log, 20 Nov: labelled Dhekelia)", async () => {
  const host = memoryHost();
  let box = null;
  host.atlas = async (tool, args) => { if (tool === "find_datasets") { box = args.bbox; return { matches: 0, results: [] }; } return { returned: 0, features: [] }; };
  host.fetchFn = async () => ({ ok: true, status: 200, json: async () => [] });
  const t = createPlaceTools(host);
  const r = await t.exec("find_place", { query: "Ben Nevis", kind: "protected area", area: "United Kingdom" });
  assert.match(r.atlas.searched, /United Kingdom and its waters/);
  assert.doesNotMatch(r.atlas.searched, /Dhekelia|main part/);
  assert.ok(box[0] > -15 && box[2] < 5 && box[1] > 45, `Great Britain and Northern Ireland, not the Falklands or Cyprus (${box})`);
  // A territory by its own name still works, and a name with no country of its own falls back to the sovereign's.
  const g = await t.exec("find_place", { query: "x", kind: "protected area", area: "Gibraltar" });
  assert.match(g.atlas.searched, /Gibraltar and its waters/);
});

await test("distance checks must quote the person; a rebuild replaces its proposal and keeps its checks; removing places", async () => {
  const host = memoryHost();
  host.said = ["Ben Nevis, Scotland"];
  host.personSaid = () => host.said.join("\n");
  host.lastPersonText = () => host.said.at(-1);
  host.removePlace = (name) => { const i = host.list.findIndex((p) => p.name === name); host.list.splice(i, 1); };
  // As in the page: places keep the name they're given, made unique with (2).
  host.addPlace = ({ feature, origin, name }) => {
    let nm = name || `Area ${host.list.length + 1}`;
    for (let k = 2; host.list.some((q) => q.name === nm); k++) nm = `${name} (${k})`;
    const p = { name: nm, feature, origin, status: "proposed", edits: [] }; host.list.push(p); return p;
  };
  host.fetchFn = async (url) => {
    const u = decodeURIComponent(String(url));
    if (u.includes("wikidata") && /Distillery/i.test(u)) return { ok: true, status: 200, json: async () => ({ search: [] }) };
    return { ok: true, status: 200, json: async () => [] };
  };
  const t = createPlaceTools(host);
  // Two candidates by hand: the summit and the distillery 6 km NW of it.
  const cs = t.candidates;
  cs.set("C1", { id: "C1", name: "Ben Nevis", type: "natural: peak", lonlat: [-5.0035, 56.7969], geometry: { type: "Point", coordinates: [-5.0035, 56.7969] }, source: { title: "OSM", publisher: "OpenStreetMap contributors", tier: "community" }, licence: "ODbL" });
  cs.set("C4", { id: "C4", name: "Ben Nevis distillery", type: "whisky distillery", lonlat: [-5.0739, 56.8351], geometry: { type: "Point", coordinates: [-5.0739, 56.8351] }, source: { title: "Wikidata", publisher: "Wikidata contributors", tier: "community" }, licence: "CC0" });
  // An invented check (the person gave no distance clue) is left out, so it can't sink or lift the confidence.
  const a = await t.exec("make_place", { anchor: "C1", shape: "point", words: "Ben Nevis, Scotland", match: "name_and_type", reason: "x", name: "Ben Nevis", checks: [{ against: "C4", expected_km: 4, direction: "NE", quote: "4 km NE of the distillery" }, { against: "C4", expected_km: 4 }] });
  assert.equal(a.confidence, "medium");
  assert.ok(a.checks.every((c) => c.pass === null && /left out/.test(c.why)), JSON.stringify(a.checks));
  // A clue the person did give is measured; when it fails, a rebuild with replaces keeps it.
  host.said.push("the summit, about 4 km north-east of the Ben Nevis distillery");
  const b = await t.exec("make_place", { anchor: "C1", shape: "point", words: "the summit", match: "name_and_type", reason: "x", replaces: "Ben Nevis", checks: [{ against: "C4", expected_km: 4, direction: "NE", quote: "about 4 km north-east of the Ben Nevis distillery" }] });
  assert.equal(b.replaced, "Ben Nevis");
  assert.equal(b.place, "Ben Nevis", "the rebuild takes the old name");
  assert.equal(host.list.length, 1, "no duplicate left behind");
  assert.equal(b.confidence, "low");
  assert.equal(b.checks[0].pass, false);
  const c = await t.exec("make_place", { anchor: "C1", shape: "point", words: "the summit", match: "name_and_type", reason: "x", replaces: "Ben Nevis" });
  assert.equal(c.failed_checks_left_out[0].quote, "about 4 km north-east of the Ben Nevis distillery", "a dropped failed check is listed, not hidden");
  assert.match(c.about_them, /failed on the place this one replaces/);
  assert.equal(host.list.length, 1);
  // A corrected clue replaces the old one: nothing listed.
  host.said.push("sorry, about 6 km south-east of the distillery");
  const e = await t.exec("make_place", { anchor: "C1", shape: "point", words: "the summit", match: "name_and_type", reason: "x", replaces: "Ben Nevis", checks: [{ against: "C4", expected_km: 6, direction: "NW", quote: "about 6 km south-east of the distillery" }] });
  assert.equal(e.checks[0].pass, true, "6 km SE of the distillery, as the site is");
  assert.equal(e.failed_checks_left_out, undefined, "the earlier failed clue came from a previous rebuild, not this one");
  // A rebuild given the same name keeps it, rather than becoming "Ben Nevis (2)" (Cnoc Buidhe replay, 20 Nov).
  const same = await t.exec("make_place", { anchor: "C1", shape: "point", words: "the summit", match: "name_and_type", reason: "x", replaces: "Ben Nevis", name: "Ben Nevis" });
  assert.equal(same.place, "Ben Nevis");
  assert.equal(host.list.length, 1);
  assert.equal(host.list[0].name, "Ben Nevis");
  // Only the analyst's own proposals can be replaced or removed unasked.
  host.list[0].status = "accepted";
  await assert.rejects(() => t.exec("make_place", { anchor: "C1", shape: "point", words: "x", match: "name_and_type", reason: "x", replaces: "Ben Nevis" }), /isn't a proposal of yours/);
  await assert.rejects(() => t.exec("remove_place", { place: "Ben Nevis", reason: "tidy" }), /remove it only when they ask/);
  host.said.push("Can you remove Ben Nevis?");
  const ask = () => t.exec("remove_place", { place: "Ben Nevis", reason: "the person asked" });
  // Asked about by name first (F132, 24 Dec): nothing goes until the person's next message answers.
  assert.equal((await ask()).held, "remove");
  assert.equal((await ask()).held, "remove", "calling it twice in one turn isn't a yes");
  assert.equal(host.list.length, 1);
  assert.match(t.pendingLines().join(), /asked whether to remove it/);
  t.newTurn(); host.said.push("no, keep it");
  await assert.rejects(ask, /remove it only when they ask/, "a no");
  t.newTurn(); host.said.push("delete it then"); assert.equal((await ask()).held, "remove");
  t.newTurn(); host.said.push("how high is it?");
  t.newTurn(); host.said.push("yes");
  assert.doesNotMatch(t.pendingLines().join(), /asked whether/, "the question lapses after the next message");
  await assert.rejects(ask, /remove it only when they ask/, "a yes to something else");
  t.newTurn(); host.said.push("remove Ben Nevis"); assert.equal((await ask()).held, "remove");
  t.newTurn(); host.said.push("yes please");
  const rm = await ask();
  assert.equal(rm.removed, "Ben Nevis");
  assert.deepEqual(rm.places_left, []);
  // Without a record of the person's words (older hosts), checks are measured as before.
  const plain = createPlaceTools({ ...memoryHost() });
  plain.candidates.set("C1", cs.get("C1")); plain.candidates.set("C4", cs.get("C4"));
  const d = await plain.exec("make_place", { anchor: "C1", shape: "point", words: "x", match: "name_and_type", reason: "x", checks: [{ against: "C4", expected_km: 6, direction: "NW" }] });
  assert.equal(d.checks[0].pass, true);
});

await test("a place found from words isn't screened in the same turn: shown and asked first (Livingston, 24 Nov)", async () => {
  const host = memoryHost();
  const screened = [];
  host.screening = { screen: async (i, p) => { screened.push(p.name); return { run: `R${screened.length}`, site: p.name }; } };
  const t = createPlaceTools(host);
  t.newTurn();
  const found = await t.exec("find_place", { query: "Jackdaw platform" });
  const c = found.candidates.find((x) => /JACKDAW/i.test(x.name));
  await t.exec("make_place", { anchor: c.id, shape: "square", area_km2: 3, words: "screen the Jackdaw platform", match: "named_place", reason: "found" });
  const name = host.list[0].name;
  const held = await t.exec("screen_site", { place: name, asset_type: "platform" });
  assert.equal(held.run, undefined, "not screened before the person has seen it");
  // Since 1 Dec the hold is the plan: the place, what's planned and what will run, on one card (plan step 2).
  assert.equal(held.held, "plan");
  assert.equal(held.proposed, true, "found from words this turn: the plan says where it came from");
  assert.equal(held.place, name);
  assert.match(held.queued, /^a constraints screening for a platform/);
  assert.ok(!("next" in held) && !("not_yet" in held), "no instructions to the model: code writes the question");
  assert.equal(screened.length, 0);
  assert.match(t.pendingLines()[0], /constraints screening .* is waiting for the person's go-ahead on the plan/);
  assert.match(t.pendingLines()[0], /stay on screen, and the person was told about it when it was held/);
  // Asked again in the same message (the analyst retrying): still held.
  assert.equal((await t.exec("screen_site", { place: name, asset_type: "platform" })).held, "plan");
  // Next message ("yes, that's it"): screened, with what was asked kept in code even if the analyst forgets it.
  t.newTurn();
  const asked = [];
  host.screening.screen = async (i, p) => { asked.push(i); screened.push(p.name); return { run: `R${screened.length}`, site: p.name }; };
  assert.equal((await t.exec("screen_site", { place: name, asset_type: "other" })).run, "R1");
  assert.equal(asked[0].asset_type, "other", "what's said now wins");
  assert.equal(t.pendingLines().length, 0, "nothing waiting once it ran");
  // The plan card's button (or a pick on it): screened in the same turn.
  await t.exec("make_place", { anchor: c.id, shape: "square", area_km2: 5, words: "5 km² round Jackdaw", match: "named_place", reason: "found" });
  host.list[1].status = "accepted";
  assert.equal((await t.exec("screen_site", { place: host.list[1].name, asset_type: "platform" })).held, "plan", "an accepted place still shows its plan first");
  t.approvePending(host.list[1]);
  assert.equal((await t.exec("screen_site", { place: host.list[1].name, asset_type: "platform" })).run, "R2");
  // Typed coordinates are the person's own, so the plan doesn't ask where they came from; it still comes first.
  const typed = await t.exec("find_place", { query: "55.522759, -5.650122" });
  await t.exec("make_place", { anchor: typed.candidates[0].id, shape: "point", words: "screen 55.522759, -5.650122", match: "named_place", reason: "typed" });
  const typedPlan = await t.exec("screen_site", { place: host.list[2].name, asset_type: "other" });
  assert.equal(typedPlan.held, "plan");
  assert.ok(!typedPlan.proposed);
  t.newTurn();
  assert.equal((await t.exec("screen_site", { place: host.list[2].name, asset_type: "other" })).run, "R3", "the next message is the answer");
  // A drawn place waits for its plan too (Rob, 29 Nov: every site waits; S46 went from a file straight to a screen).
  host.list.push({ name: "Area 9", feature: host.list[0].feature, origin: { method: "drawn" }, status: "drawn", edits: [] });
  const drawn = await t.exec("screen_site", { place: "Area 9", asset_type: "other" });
  assert.equal(drawn.held, "plan");
  assert.equal(drawn.made, "drawn on the map");
  assert.equal(screened.length, 3, "nothing ran");
  t.approvePending(host.list[3]);
  assert.equal((await t.exec("screen_site", { place: "Area 9", asset_type: "other" })).run, "R4");
});

await test("the plan before a run: once per skill and outline; a re-run goes straight through; an edited outline asks again", async () => {
  const host = memoryHost();
  const runs = new Map();
  const sq = (d) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[0, 0], [d, 0], [d, d], [0, d], [0, 0]]] } });
  const place = { id: 7, name: "Field", feature: sq(0.01), origin: { method: "drawn" }, status: "drawn", edits: [] };
  host.list.push(place);
  host.profile = () => ({ skills_offered: [{ id: "developable-area", label: "Developable area", status: "ready", skill: "developable-area", kind: "budget" }] });
  const previews = [];
  host.screening = { runs,
    preview: async (i, p, entry) => { previews.push(entry?.id || "screen"); return { checks: 31, no_data: 6, range: "250 m to 5 km", furthest_km: 5 }; },
    screen: async (i, p) => { const id = `R${runs.size + 1}`; runs.set(id, { tobler_run: { id, place_id: p.id, place_geometry_at_run: JSON.stringify(p.feature.geometry) } }); return { run: id }; },
    study: async (entry, p) => { const id = `R${runs.size + 1}`; runs.set(id, { tobler_run: { id, kind: entry.id, place_id: p.id, place_geometry_at_run: JSON.stringify(p.feature.geometry) } }); return { run: id }; } };
  const t = createPlaceTools(host);
  t.newTurn();
  const plan = await t.exec("screen_site", { place: "Field", asset_type: "solar" });
  assert.equal(plan.held, "plan");
  assert.deepEqual(plan.will, { checks: 31, no_data: 6, range: "250 m to 5 km", furthest_km: 5 }, "what the run would do, from the run's own preview");
  assert.equal(t.pendingFor(place).held, "plan");
  t.approvePending(place);
  assert.equal((await t.exec("screen_site", { place: "Field", asset_type: "solar" })).run, "R1");
  // Screened on this outline already: a re-run (other distances, another asset) isn't stopped again.
  assert.equal((await t.exec("screen_site", { place: "Field", asset_type: "wind-onshore" })).run, "R2");
  // Another skill on the same place is its own first run.
  const study = await t.exec("run_study", { place: "Field", study: "developable-area", asset_type: "solar" });
  assert.equal(study.held, "plan");
  assert.equal(study.study_label, "Developable area");
  assert.deepEqual(previews, ["screen", "developable-area"]);
  t.approvePending(place);
  assert.equal((await t.exec("run_study", { place: "Field", study: "developable-area", asset_type: "solar" })).run, "R3");
  assert.equal((await t.exec("run_study", { place: "Field", study: "developable-area", asset_type: "solar" })).run, "R4", "a re-run");
  // The outline edited: the plan is for a different site now, so it's shown again.
  place.feature = sq(0.02);
  assert.equal((await t.exec("screen_site", { place: "Field", asset_type: "solar" })).held, "plan");
  // A run that can't be planned isn't held: the run itself says why.
  host.screening.preview = async () => ({ unknown: "needs_outline" });
  host.screening.study = async () => ({ not_available: "needs an outline" });
  place.feature = sq(0.03);
  assert.equal((await t.exec("run_study", { place: "Field", study: "developable-area" })).not_available, "needs an outline");
});

await test("a proposal the person said 'Not quite' to stays the analyst's to replace or remove (Shell House, Perth, 24 Nov)", async () => {
  const host = memoryHost();
  host.said = ["it should be a rectangle"];
  host.lastPersonText = () => host.said.at(-1);
  host.removePlace = (name) => { const i = host.list.findIndex((p) => p.name === name); host.list.splice(i, 1); };
  host.addPlace = ({ feature, origin, name }) => { const p = { name: name || `Area ${host.list.length + 1}`, feature, origin, status: "proposed", edits: [] }; host.list.push(p); return p; };
  const t = createPlaceTools(host);
  const found = await t.exec("find_place", { query: "Jackdaw platform" });
  const c = found.candidates.find((x) => /JACKDAW/i.test(x.name));
  await t.exec("make_place", { anchor: c.id, shape: "square", area_km2: 3, words: "the Jackdaw platform", match: "named_place", reason: "found", name: "Jackdaw site" });
  host.list[0].status = "revising"; // the card's "Not quite"
  const r = await t.exec("make_place", { anchor: c.id, shape: "rectangle", width_km: 2, height_km: 1, words: "a rectangle, not a square", match: "named_place", reason: "asked", replaces: "Jackdaw site" });
  assert.equal(host.list.length, 1, "the rejected shape is replaced, not left beside the new one");
  assert.equal(r.place, "Jackdaw site");
  // An accepted place is still the person's.
  host.list[0].status = "accepted";
  await assert.rejects(() => t.exec("make_place", { anchor: c.id, shape: "square", area_km2: 1, words: "x", match: "named_place", reason: "x", replaces: "Jackdaw site" }), /isn't a proposal of yours/);
  host.list[0].status = "revising";
  assert.equal((await t.exec("remove_place", { place: "Jackdaw site", reason: "rejected" })).removed, "Jackdaw site");
});

await test("several skills on offer: no screen until the person asks for one; the analyst offers the skills (Shell House, Perth, 24 Nov)", async () => {
  const host = memoryHost();
  host.said = ["im interested in a change of land use at that location and would like to site a sub station on that parcel of land", "Yes, use Area 1."];
  host.personSaid = () => host.said.join("\n");
  const offered = [];
  host.offerSkills = (name) => { offered.push(name); return { place: name, offered: ["screen", "Developable area (not built yet)"] }; };
  host.screening = { screen: async (i, p) => ({ run: "R1", site: p.name }) };
  host.list.push({ name: "Area 1", feature: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[0, 0], [0.01, 0], [0.01, 0.01], [0, 0]]] } }, origin: { method: "drawn" }, status: "accepted", edits: [] });
  const t = createPlaceTools(host);
  const held = await t.exec("screen_site", { place: "Area 1", asset_type: "substation" });
  assert.equal(held.run, undefined, "saying what's planned isn't asking for a screen");
  assert.equal(held.held, "skills");
  assert.deepEqual(offered, ["Area 1"], "the skills are offered in code, not by telling the analyst to");
  // The screen chip, an asset pick or the person's own words ask for a screen.
  for (const ask of ["Screen Area 1 for environmental constraints.", "Screen Area 1 as a substation site.", "what are the risks here?", "any constraints?"]) {
    host.said.push(ask);
    // Asked for now: the plan first, then the card's button runs it.
    assert.equal((await t.exec("screen_site", { place: "Area 1", asset_type: "substation" })).held, "plan", ask);
    t.approvePending(host.list[0]);
    assert.equal((await t.exec("screen_site", { place: "Area 1", asset_type: "substation" })).run, "R1", ask);
    host.said.pop();
  }
});

await test("a place that isn't a site is asked about first: which part? (plan item 1, 25 Nov)", async () => {
  const { notASite } = await import("../js/siterole.js");
  const words = (type, shape, extra = {}) => ({ method: "words", words: "x", shape, anchor: { name: "X", type }, ...extra });
  const poly = { type: "Polygon" }, pt = { type: "Point" }, line = { type: "LineString" };
  assert.equal(notASite(words("lake", "feature"), poly, { area_km2: 83 }).kind, "water");
  assert.equal(notASite(words("natural: water (lake)", "feature"), poly).kind, "water");
  assert.deepEqual(notASite(words("boundary: administrative (country)", "feature"), poly, { area_km2: 268000 }), { kind: "region", what: "a whole country", type: "boundary: administrative (country)", area_km2: 268000 });
  assert.equal(notASite(words("place: town", "point"), pt).kind, "settlement");
  assert.equal(notASite(words("town, small burgh", "point"), pt).kind, "settlement");
  assert.equal(notASite(words("highway: secondary", "point"), pt).kind, "line");
  assert.equal(notASite(words("highway: secondary", "feature"), line).kind, "line");
  assert.equal(notASite(words("landuse: commercial", "feature"), poly, { area_km2: 5000 }).kind, "region", "an area this big on land is a region, whatever it's called");
  // Sites, or choices already made: never asked about.
  assert.equal(notASite(words("landuse: industrial", "feature"), poly, { area_km2: 2.4 }), null, "Stanlow Refinery");
  assert.equal(notASite(words("castle", "point"), pt), null, "a named feature's point is a site (screened as a search area round it)");
  assert.equal(notASite(words("petroleum exploration permit", "feature"), poly, { area_km2: 4000 }), null, "a big permit is still a site");
  assert.equal(notASite(words("lake", "feature"), poly, { area_km2: 900, offshore: true }).kind, "water");
  assert.equal(notASite(words("place: town", "square"), poly), null, "a square the analyst built near a town is a choice of part");
  assert.equal(notASite(words("place: town", "point", { offset: true }), pt), null, "moved from the town");
  assert.equal(notASite({ method: "drawn" }, poly, { area_km2: 9000 }), null, "drawn by the person");
  assert.equal(notASite({ method: "words", shape: "feature", anchor: { type: "lake" } }, poly, {}).what, "a lake or other water body");

  // In the tool: held with code's question; "whole" runs it on all of it; the request is kept for the answer.
  const host = memoryHost();
  const screened = [];
  host.screening = { screen: async (i, p) => { screened.push(i); return { run: "R1", site: p.name }; }, assetLabel: (id) => ({ "oil-gas-onshore": "onshore oil or gas field" })[id] };
  const t = createPlaceTools(host);
  host.list.push({ name: "Lake Tekapo", feature: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[170.5, -43.9], [170.6, -43.9], [170.6, -43.8], [170.5, -43.9]]] } },
    origin: { method: "words", words: "Lake Tekapo", shape: "feature", match: "name_and_type", confidence: "high", anchor: { name: "Lake Tekapo", type: "lake", source: { publisher: "Wikidata" } } }, status: "accepted", edits: [] });
  const held = await t.exec("screen_site", { place: "Lake Tekapo", asset_type: "oil-gas-onshore" });
  assert.equal(held.held, "which_part");
  assert.equal(held.kind, "water");
  assert.match(held.queued, /constraints screening for an onshore oil or gas field/);
  assert.equal(screened.length, 0);
  assert.equal(t.pendingFor(host.list[0]).held, "which_part");
  assert.equal((await t.exec("screen_site", { place: "Lake Tekapo", whole: true })).run, "R1", "all of it, when the person says so");
  assert.equal(screened[0].asset_type, "oil-gas-onshore", "what was asked is kept");
});

await test("a named project asks the atlas by the kind its name says (25 Nov: 'Droves solar farm' by name only)", async () => {
  const { projectKind } = await import("../js/placetools.js");
  assert.equal(projectKind(["The Droves solar farm"]), "power plant");
  assert.equal(projectKind(["Newlands Hill wind farm"]), "wind farm or lease");
  assert.equal(projectKind(["Glensanda quarry"]), "mine or quarry");
  assert.equal(projectKind(["Brownfield site, Linlithgow"]), null);
  assert.equal(projectKind(["Riccarton Road"]), null);
  const asked = [];
  const host = memoryHost();
  host.atlas = async (tool, args) => { asked.push([tool, args]); return { results: [], matches: 0 }; };
  const t = createPlaceTools(host);
  const out = await t.exec("find_place", { query: "Droves solar farm", country: "United Kingdom" });
  assert.equal(out.atlas?.kind_from_name, "power plant", JSON.stringify(out.atlas));
  assert.ok(asked.some(([tool]) => tool === "find_datasets"), "the atlas was asked");
  // No area, no country and a world-wide view: not searched, and said so.
  asked.length = 0;
  const wide = await t.exec("find_place", { query: "Droves solar farm" });
  if (wide.atlas) assert.match(wide.atlas.not_checked || "", /weren't searched|no map view/);
});


await test("what's planned is read from the person's words in code, and asked only when they didn't say (package E, 27 Nov)", async () => {
  const table = JSON.parse(readFileSync(new URL("../catalogue/assets.json", import.meta.url)));
  const host = memoryHost();
  const said = [];
  const ran = [], asked = [];
  host.personMessages = () => [...said];
  host.screening = { assetTable: () => table, assetLabel: (id) => table.assets[id]?.label || null,
    screen: async (i, p) => { ran.push({ ...i, place: p.name }); return { run: `R${ran.length}`, site: p.name }; } };
  host.askAssetType = async (name, question, opts) => { asked.push({ name, question, first: opts?.first || [] }); return { place: name, options: [] }; };
  const t = createPlaceTools(host);
  const sq = turf.polygon([[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.976], [-3.6, 55.976], [-3.6, 55.97]]]);
  host.list.push({ name: "Area 1", feature: sq, origin: { method: "drawn" }, status: "drawn", edits: [] });
  host.list.push({ name: "Area 2", feature: sq, origin: { method: "drawn" }, status: "drawn", edits: [] });
  // Said: the plan says so in the person's words (1 Dec: the plan comes first), and its button runs it. The person's
  // words win over the analyst's choice, and the record keeps both.
  t.newTurn(); said.push("Screen Area 1 as a 200-home scheme");
  const plan1 = await t.exec("screen_site", { place: "Area 1", asset_type: "solar" });
  assert.equal(plan1.held, "plan");
  assert.deepEqual(plan1.planned, { label: "housing development", words: "a 200-home scheme" });
  assert.ok(!plan1.question, "nothing to ask: it was said");
  t.approvePending(host.list[0]);
  const out = await t.exec("screen_site", { place: "Area 1", asset_type: "solar" });
  assert.equal(out.run, "R1");
  assert.equal(ran[0].asset_type, "other");
  assert.equal(ran[0].planned, "housing development");
  assert.deepEqual(ran[0].asset_from, { by: "words", words: "a 200-home scheme", model: { asset_type: "solar" } });
  assert.equal(asked.length, 0);
  // Not said, about another place: the earlier site's housing doesn't carry over, so the picks are shown, nothing runs.
  t.newTurn(); said.push("Now screen Area 2");
  const held = await t.exec("screen_site", { place: "Area 2", asset_type: "other" });
  assert.equal(held.held, "plan");
  assert.deepEqual(held.planned, { ask: "unsaid" });
  assert.equal(ran.length, 1, "nothing ran");
  assert.match(held.question, /What's planned at Area 2\?/);
  assert.equal(asked.length, 0, "the picks go on the plan's card, from its result: the tool opens no card of its own");
  assert.match(t.pendingLines()[0], /go-ahead on the plan .*what's planned wasn't said, and the card has the picks/);
  // The pick (its words, and the page's direct run): runs with what was asked.
  t.newTurn(); said.push("Screen Area 2 as a solar farm site.");
  assert.equal((await t.exec("screen_site", { place: "Area 2", asset_type: "solar", assumed: false })).run, "R2");
  assert.equal(ran[1].asset_type, "solar");
  assert.equal(ran[1].asset_from.words, "a solar farm site");
  assert.equal(t.pendingLines().length, 0);
  // The analyst's guess from the place's name: offered first, not run on.
  t.newTurn(); said.push("Screen Area 1 again please");
  // Area 1's own earlier words still count for it ("again" keeps its housing). This test's screening keeps no run
  // records, so the tools can't know it's a re-run and show the plan again; on the page a re-run goes straight through.
  const again = await t.exec("screen_site", { place: "Area 1", asset_type: "other" });
  assert.equal(again.held, "plan");
  assert.equal(again.planned.label, "housing development");
  assert.equal(again.planned.earlier_run, true);
  t.approvePending(host.list[0]);
  assert.equal((await t.exec("screen_site", { place: "Area 1", asset_type: "other" })).run, "R3");
  assert.equal(ran[2].planned, "housing development");
  t.newTurn(); said.push("what about Area 2 for Jackdaw-style oil and gas? no, just screen Area 2");
  host.list.push({ name: "Jackdaw", feature: sq, origin: { method: "drawn" }, status: "drawn", edits: [] });
  t.newTurn(); said.push("Screen Jackdaw");
  const g = await t.exec("screen_site", { place: "Jackdaw", asset_type: "oil-gas-onshore", assumed: true });
  assert.equal(g.held, "plan");
  assert.equal(g.planned.ask, "guess");
  assert.equal(g.first[0].type, "oil-gas-onshore");
  assert.match(g.question, /My guess is an onshore oil and gas plant or wells, but you didn't say/);
  // Two things named: asked which, with both first.
  t.newTurn(); said.push("Screen Jackdaw for a solar farm with battery storage");
  // (A new message after the plan was shown is the person's answer, so this one would run: a fresh place shows it.)
  host.list.push({ name: "Area 5", feature: sq, origin: { method: "drawn" }, status: "drawn", edits: [] });
  t.newTurn(); said.push("Screen Area 5 for a solar farm with battery storage");
  const two = await t.exec("screen_site", { place: "Area 5", asset_type: "solar" });
  assert.equal(two.planned.ask, "several");
  assert.deepEqual(two.first.map((x) => x.label), ["Solar farm", "Battery energy storage site"]);
});

await test("a place built from words: one yes for the place and the asset read from the words (package E)", async () => {
  const table = JSON.parse(readFileSync(new URL("../catalogue/assets.json", import.meta.url)));
  const host = memoryHost();
  const said = ["screen the Jackdaw platform as a platform site"];
  host.personMessages = () => [...said];
  host.screening = { assetTable: () => table, assetLabel: (id) => table.assets[id]?.label || null, screen: async (i, p) => ({ run: "R1", site: p.name }) };
  host.askAssetType = async () => ({ options: [] });
  const t = createPlaceTools(host);
  t.newTurn();
  const found = await t.exec("find_place", { query: "Jackdaw platform" });
  const c = found.candidates.find((x) => /JACKDAW/i.test(x.name));
  await t.exec("make_place", { anchor: c.id, shape: "square", area_km2: 3, words: "the Jackdaw platform", match: "named_place", reason: "found" });
  const held = await t.exec("screen_site", { place: host.list[0].name, asset_type: "platform" });
  assert.equal(held.held, "plan");
  assert.equal(held.proposed, true);
  assert.match(held.queued, /^a constraints screening for an offshore platform or installation \(your words: “a platform site”\)/);
  assert.deepEqual(held.planned, { label: "offshore platform or installation", words: "a platform site" });
  // Nothing said about what's planned: one stop still, the same card asking for the place and the asset together.
  said.length = 0; said.push("find the Jackdaw platform and screen it");
  const h2 = await t.exec("screen_site", { place: host.list[0].name, asset_type: "platform" });
  assert.equal(h2.held, "plan");
  assert.equal(h2.proposed, true);
  assert.equal(h2.planned.ask, "guess");
});

// Fault 28 (robustness pass, 9 Dec): finding a place says what didn't answer. A catalogue layer search that failed
// isn't "no layers here", a failed name search is named, and nothing found with a source down isn't "nothing found".
await test("find_place says when a source didn't answer (fault 28)", async () => {
  const down = async (url) => { const u = decodeURIComponent(String(url)); if (u.includes("wikidata")) throw new Error("HTTP 503"); return fetchFn(url); };
  const host = { ...memoryHost(), fetchFn: down, atlas: async (tool) => { if (tool === "find_datasets") throw new Error("D1 DB is overloaded"); return { returned: 0, features: [] }; } };
  const t = createPlaceTools(host);
  const out = await t.exec("find_place", { query: "Glenmorie wind farm", kind: "wind farm or lease", area: "United Kingdom" });
  assert.equal(out.candidates.length, 0);
  assert.ok(out.atlas.failed && /layer search|didn't answer/.test(out.atlas.not_checked), `the catalogue's failed layer search isn't "no layers" (${JSON.stringify(out.atlas)})`);
  assert.ok(!/has no/.test(out.atlas.note || ""), "never \"the catalogue has no … layers\"");
  assert.ok(out.not_answered.some((x) => /Wikidata/.test(x)) && out.not_answered.some((x) => /catalogue/i.test(x)), `both named (${JSON.stringify(out.not_answered)})`);
  assert.match(out.note, /may still exist; don't say it doesn't/);
  // All answering, nothing found: the plain note, nothing listed.
  const ok = createPlaceTools({ ...memoryHost(), fetchFn: async (url) => (String(url).includes("wikidata") ? { ok: true, status: 200, json: async () => ({ search: [] }), text: async () => "{}" } : fetchFn(url)) });
  const quiet = await ok.exec("find_place", { query: "Nowhere-in-particular" });
  assert.equal(quiet.not_answered, undefined, JSON.stringify(quiet.problems || []));
  assert.equal(quiet.note, "Nothing found.");
});

// A faster place search (robustness pass, 9 Dec; the digest: up to 16 s, a grid reference 13.5 s): the anchor services
// side by side, each with a time limit, and one that runs out named, never an empty answer.
await test("place search: anchor services asked side by side, a silent one cut off and named", async () => {
  const src = (id, n) => ({ id, title: `Layer ${n}`, url: `https://x.test/${id}`, name_field: "NAME", coverage: [-10, 50, 5, 62], publisher: "P" });
  const sources = [src("a", 1), src("b", 2), src("c", 3), src("hang", 4)];
  const fetchFn = (url) => (String(url).includes("/hang/") ? new Promise(() => {})
    : new Promise((ok) => setTimeout(() => ok({ ok: true, json: async () => ({ features: [{ type: "Feature", geometry: { type: "Point", coordinates: [-3, 56] }, properties: { NAME: String(url).match(/x\.test\/(\w)/)[1] } }] }) }), 200)));
  const t0 = Date.now();
  const out = await searchAnchors(sources, "Somewhere Field", { fetchFn, ms: 400 });
  const took = Date.now() - t0;
  assert.ok(took < 700, `side by side, not in turn (${took} ms; in turn it would be 600 ms before the cut-off)`);
  assert.deepEqual(out.filter((x) => !x.error).map((x) => x.name), ["a", "b", "c"], "results keep the sources' order");
  assert.match(out.find((x) => x.error).error, /^Layer 4: Layer 4 didn't answer in 0.4 s$/);
  // The reverse lookup (only "near Lairg") gives up quickly.
  assert.ok(REVERSE_CALL_MS <= 5000);
  await assert.rejects(Promise.race([settlementNear([-4.4, 58.0], { fetchFn: () => new Promise(() => {}) }), new Promise((ok) => setTimeout(ok, REVERSE_CALL_MS + 2500, "hung"))]).then((v) => { if (v === "hung") throw new Error("hung"); }), /didn't answer/);
});

await test("13 Dec: Nominatim gets the main spelling only, and the others only when the main one finds nothing; the page hears each source", async () => {
  const pt = (id, name, lon, lat) => ({ osm_type: "node", osm_id: id, category: "historic", type: "castle", lat: String(lat), lon: String(lon), name, display_name: `${name}, Scotland`, importance: 0.4, geojson: { type: "Point", coordinates: [lon, lat] }, address: { country: "United Kingdom" } });
  const asked = [];
  const host = memoryHost();
  host.fetchFn = async (url) => { const u = decodeURIComponent(String(url)); const j = (x) => ({ ok: true, status: 200, json: async () => x, text: async () => JSON.stringify(x) });
    if (/nominatim/.test(u)) { const q = (u.match(/[?&]q=([^&]*)/) || [])[1]?.replace(/\+/g, " "); asked.push(q); return j(/^Quarrelwood Keep$/.test(q) ? [pt(7, "Quarrelwood Keep", -3.6, 55.1)] : /^Glenmorrow Tower/.test(q) ? [pt(8, "Glenmorrow Tower", -3.7, 55.2)] : []); }
    return j(/wikidata/.test(u) ? { search: [] } : { type: "FeatureCollection", features: [] }); };
  const heard = [];
  host.onSearchProgress = (p) => heard.push(p);
  const t = createPlaceTools(host);
  const a = await t.exec("find_place", { query: "Quarrelwood Keep", also: ["Quarrelwood Keep, Scotland", "Quarrelwood castle"] });
  assert.deepEqual(asked, ["Quarrelwood Keep"], "only the main spelling went to Nominatim");
  assert.ok(a.candidates.some((c) => c.name === "Quarrelwood Keep"));
  assert.ok(heard.some((h) => h.answered.includes("OpenStreetMap") && h.candidates.length === 1), "the page heard the OpenStreetMap answer");
  assert.ok(heard.every((h) => h.query === "Quarrelwood Keep"));
  asked.length = 0;
  const b = await t.exec("find_place", { query: "Glenmorow Twr", also: ["Glenmorrow Tower"] });
  assert.deepEqual(asked, ["Glenmorow Twr", "Glenmorrow Tower"], "nothing for the main spelling, so the other one was asked");
  assert.ok(b.candidates.some((c) => c.name === "Glenmorrow Tower"));
});

await test("13 Dec: a type-ahead pick is built from OpenStreetMap by its id", async () => {
  const urls = [];
  const fetchFn = async (url) => { urls.push(String(url)); const j = (x) => ({ ok: true, status: 200, json: async () => x });
    if (/photon/.test(url)) return j({ type: "FeatureCollection", features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [-3.6015, 55.9787] }, properties: { osm_type: "W", osm_id: 40000001, osm_key: "historic", osm_value: "castle", name: "Linlithgow Palace", city: "Linlithgow", county: "West Lothian", country: "United Kingdom", extent: [-3.6025, 55.9795, -3.6005, 55.9780] } },
      { type: "Feature", geometry: { type: "Point", coordinates: [-3.6015, 55.9787] }, properties: { osm_type: "N", osm_id: 9, osm_value: "castle", name: "Linlithgow Palace", country: "United Kingdom" } },
      { type: "Feature", geometry: { type: "Point", coordinates: [-3.6, 55.97] }, properties: { osm_type: "N", osm_id: 10, osm_value: "bus_stop" } }] });
    return j([{ osm_type: "way", osm_id: 40000001, category: "historic", type: "castle", name: "Linlithgow Palace", display_name: "Linlithgow Palace, Linlithgow, West Lothian, Scotland, United Kingdom", lat: "55.9787", lon: "-3.6015", importance: 0.4, address: { country: "United Kingdom" },
      geojson: { type: "Polygon", coordinates: [[[-3.6025, 55.978], [-3.6005, 55.978], [-3.6005, 55.9795], [-3.6025, 55.9795], [-3.6025, 55.978]]] } }]); };
  const got = await suggestPlaces("Linlithgow Pal", { near: [-3.6, 55.97], zoom: 12, fetchFn });
  assert.equal(got.length, 1, "the same name at the same spot comes once; a nameless stop isn't a suggestion");
  assert.deepEqual(got[0].osm, { type: "way", id: 40000001 });
  assert.equal(got[0].kind, "castle");
  const yes = await suggestPlaces("Linlithgow P", { fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ features: [{ type: "Feature", geometry: { type: "Point", coordinates: [-3.6, 55.97] }, properties: { osm_type: "W", osm_id: 2, osm_key: "historic", osm_value: "yes", name: "Linlithgow Palace" } }] }) }) });
  assert.equal(yes[0].kind, "historic", "a \"yes\" tag is named by its key");
  assert.equal(got[0].where, "Linlithgow, West Lothian, United Kingdom");
  assert.ok(/lat=55\.97/.test(urls[0]) && /lon=-3\.6/.test(urls[0]), "biased to the map view");
  const c = await lookupOsm(got[0].osm, { fetchFn });
  assert.ok(/lookup\?osm_ids=W40000001/.test(urls.at(-1)), "looked up by its id");
  assert.equal(c.geometry.type, "Polygon", "with its real outline");
  assert.equal(c.source.licence, "ODbL 1.0");
  const host = memoryHost();
  const t = createPlaceTools(host);
  const id = t.keepCandidate(c);
  const made = await t.exec("make_place", { anchor: id, shape: "feature", words: "Linlithgow Palace, Linlithgow", match: "named_place", reason: "picked from the suggestions" });
  assert.equal(made.confidence, "high");
  assert.equal(host.list[0].origin.method, "words");
});

await test("F134: with nowhere named to look near, the map's view is Nominatim's hint, never a limit; a country, a near or a very wide view leaves it out", async () => {
  const ask = async (query, view, more = {}) => {
    const host = memoryHost(), asked = [];
    host.view = () => view;
    host.fetchFn = async (url) => { const u = new URL(String(url)); if (/nominatim/.test(u.host) && u.pathname === "/search") asked.push(u.searchParams); return { ok: true, status: 200, json: async () => [], text: async () => "[]" }; };
    await createPlaceTools(host).exec("find_place", { query, ...more });
    return asked[0];
  };
  const uk = [-12.34, 49.5, 6, 59.87];
  const q = await ask("Newton F134a", uk);
  assert.equal(q.get("viewbox"), "-12.3,49.5,6,59.9");
  assert.equal(q.get("bounded"), null, "a hint, not a limit");
  assert.equal((await ask("Newton F134b", uk, { country: "US" })).get("viewbox"), null);
  assert.equal((await ask("Newton F134c", [-170, -60, 170, 75])).get("viewbox"), null, "the whole world says nothing");
  assert.equal((await ask("Newton F134d", [150, -40, 200, 0])).get("viewbox"), null, "across the antimeridian");
  assert.equal((await ask("Newton F134e", null)).get("viewbox"), null, "MCP has no view");
});

console.log(`${passed} place tests passed`);
