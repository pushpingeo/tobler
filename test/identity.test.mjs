// When are two features the same thing (js/identity.js)? The identity review's six probe cases (7 Dec 2026,
// claude/identity-and-counting-review-2026-12-07.md, section 2), plus Shieldhill (4 Dec), the Sutherland 132 kV lines
// (fault 56, 5 Dec) and Garvary (fault 64, 5 Dec), each through the code the run uses: js/checks.js fromSources for
// atlas layers, js/osmchecks.js for OpenStreetMap, the run's trace for what the analyst reads and what a flag cites.
import assert from "node:assert/strict";
import * as K from "../js/checks.js";
import * as I from "../js/identity.js";
import { pickNameFrom } from "../js/atlasfeatures.js";
import { osmAnswers } from "../js/osmchecks.js";
import { traceResult } from "../js/ntrrun.js";
import { LADDER } from "../js/reach.js";
import { readCatalogue } from "./catalogue.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const cat = readCatalogue();
const plan = (id, reach) => { const check = cat.checks.find((c) => c.id === id); return { check, source: check.sources[0], reach_km: reach ?? check.reach_km?.regional ?? 5, scale: "regional" }; };
const src = (id, pred) => cat.checks.find((c) => c.id === id).sources.find(pred);
const meta = (dataset, fetched_km = 10) => ({ dataset, publisher: "p", licence: "OGL", checked_at: "2026-12-07", fetched_km });
// A small square about 1 km across, its west edge `km` east of a site at 0, 52.
const KM = 1 / (111.32 * Math.cos((52 * Math.PI) / 180));
const sq = (km, size = 0.5, dy = 0) => { const w = km * KM, e = (km + size) * KM, s = 52 + dy / 111, n = 52 + (dy + size) / 111; return { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }; };
const bboxOf = (g) => { const c = g.coordinates.flat(); const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const feat = (name, km, extra = {}, more = {}) => { const geometry = more.geometry || sq(km); return { name, distance_km: km, extra, geometry, bbox: bboxOf(geometry), relation: km === 0 ? "crosses" : "outside", ...more }; };

await test("the rules on their own: codes by layer and scheme, names only when touching, titles never", () => {
  const a = { layer: "L1", code: "12345", name: "A", geometry: sq(1), bbox: bboxOf(sq(1)) };
  assert.equal(I.sameThing(a, { ...a, geometry: sq(4), bbox: bboxOf(sq(4)) }), "code", "one layer, one code: one thing, however far apart");
  assert.equal(I.sameThing(a, { ...a, layer: "L2", geometry: sq(4), bbox: bboxOf(sq(4)) }), null, "another layer, no scheme declared: the code means nothing");
  assert.equal(I.sameThing({ ...a, scheme: "s" }, { ...a, layer: "L2", scheme: "s", geometry: sq(4), bbox: bboxOf(sq(4)) }), "scheme");
  assert.equal(I.sameThing({ ...a, code: null }, { ...a, code: null, layer: "L2", geometry: sq(1.5), bbox: bboxOf(sq(1.5)) }), "name", "a name, the shapes touching");
  assert.equal(I.sameThing({ ...a, code: null }, { ...a, code: null, layer: "L2", geometry: sq(1.6), bbox: bboxOf(sq(1.6)) }), null, "a name, 100 m apart");
  assert.equal(I.sameThing({ ...a, code: null, unnamed: true }, { ...a, code: null, unnamed: true, layer: "L2" }), null, "a title is never a name");
  assert.equal(I.sameThing({ ...a, code: "1" }, { ...a, code: "2" }), null, "two codes in one layer are two things, whatever the name");
  // Where a name comes from.
  assert.deepEqual(pickNameFrom({ NAME: "Mill Farm" }), { name: "Mill Farm", from: "key" });
  assert.deepEqual(pickNameFrom({ road_number: "M9" }), { name: "M9", from: "key" }, "a road number is the road's name");
  assert.equal(pickNameFrom({ label: "bestaande natuur" }).from, "fallback", "a label is shown, never matched");
  assert.equal(pickNameFrom({ omschrijving: "x", habitat_desc: "Upland heath" }).from, "fallback", "a description");
  assert.equal(pickNameFrom({ fid: 3 }).name, null);
  assert.ok(I.isProperFrom("field") && I.isProperFrom("key") && !I.isProperFrom("title") && !I.isProperFrom("fallback") && !I.isProperFrom("stock"));
});

// The probe's six cases (review, section 2): what the rule gave on main at 620394f, and what's true.
const nnn = plan("bio.national-sites", 5);
const zh = src("bio.national-sites", (x) => x.region === "Zuid-Holland");
await test("probe 1: five unnamed parcels at 1.0, 1.2, 1.4, 3.0 and 3.3 km, the layer's title as their name, are five (was 2)", () => {
  const title = "Natuurnetwerk Nederland (NNN), Zuid-Holland (Provincie Zuid-Holland)";
  const parcels = [1.0, 1.2, 1.4, 3.0, 3.3].map((km) => feat(title, km, {}, { unnamed: true, geometry: sq(km, 0.1) }));
  parcels.forEach((p) => (p.bbox = bboxOf(p.geometry)));
  // As items (the old way), each parcel counts; as a network (Zuid-Holland's NNN layer since this work) there's no
  // count at all: see the network answer's tests.
  const r = K.fromSources(nnn, [{ source: { ...zh, kind: "items" }, features: parcels, meta: meta("ZH NNN") }], LADDER);
  assert.equal(r.count, 5);
});
await test("probe 2: the same five, each with its own code, are five (was 2: the code didn't help)", () => {
  const parcels = [1.0, 1.2, 1.4, 3.0, 3.3].map((km, i) => ({ ...feat("NNN", km, { localId: `p${i}` }, { unnamed: true, geometry: sq(km, 0.1) }) }));
  parcels.forEach((p) => (p.bbox = bboxOf(p.geometry)));
  const r = K.fromSources(nnn, [{ source: { ...zh, kind: "items", code_field: "localId" }, features: parcels, meta: meta("NNN") }], LADDER);
  assert.equal(r.count, 5);
});
await test("probe 3: national place 12345 and a state's place 12345, 4 km apart, are two (was 1)", () => {
  const lb = plan("heritage.listed-buildings", 10);
  const nhl = src("heritage.listed-buildings", (x) => x.atlas_id && /National Heritage List/.test(x.record?.title || ""));
  const nsw = src("heritage.listed-buildings", (x) => x.atlas_id && /New South Wales/.test(x.record?.title || ""));
  assert.equal(nhl.id_scheme, "au-heritage-database-place-id");
  assert.equal(nsw.id_scheme, undefined, "NSW's LISTINGNO is its own numbering");
  const r = K.fromSources(lb, [{ source: nhl, features: [feat("Old Mill", 1, { PLACE_ID: "12345" })], meta: meta("NHL") },
    { source: nsw, features: [feat("Customs House", 5, { LISTINGNO: "12345" })], meta: meta("NSW SHR") }], LADDER);
  assert.equal(r.count, 2);
  // The national and Commonwealth lists share the Australian Heritage Database's PLACE_ID: one place on both is one.
  const chl = src("heritage.listed-buildings", (x) => x.atlas_id && /Commonwealth Heritage List/.test(x.record?.title || ""));
  const both = K.fromSources(lb, [{ source: nhl, features: [feat("Old Mill", 1, { PLACE_ID: "105" })], meta: meta("NHL") },
    { source: chl, features: [feat("Old Mill and Silos", 1, { PLACE_ID: "105" })], meta: meta("CHL") }], LADDER);
  assert.equal(both.count, 1);
});
await test("probe 4: one designation in two parts, the same code, at 0.2 and 2.0 km, is one", () => {
  const sssi = plan("bio.national-sites", 5);
  const ne = src("bio.national-sites", (x) => x.region === "England");
  const r = K.fromSources(sssi, [{ source: ne, features: [feat("Holme Fen", 0.2, { REF_CODE: "1000738" }), feat("Holme Fen", 2.0, { REF_CODE: "1000738" })], meta: meta("NE SSSI") }], LADDER);
  assert.equal(r.count, 1);
  assert.equal(r.members[0].distance_km, 0.2, "at its nearest part");
  assert.equal(r.members[0].other_parts.length, 1);
});
await test("probe 5: the same two parts with no code are one if they touch (was 2: fault 64); two if they don't", () => {
  const sssi = plan("bio.national-sites", 5);
  const ne = { ...src("bio.national-sites", (x) => x.region === "England"), code_field: undefined };
  const touching = K.fromSources(sssi, [{ source: ne, features: [feat("Holme Fen", 0.2, {}, { geometry: sq(0.2, 0.5) }), feat("Holme Fen", 0.7, {}, { geometry: sq(0.7, 1.3) })], meta: meta("NE") }], LADDER);
  assert.equal(touching.count, 1);
  // A name alone, 1.3 km apart, isn't an identity (rule 4): the one place the rules can undercount a real designation
  // in parts. Every UK, NL and AU designation layer has a code, so rule 1 joins those.
  const apart = K.fromSources(sssi, [{ source: ne, features: [feat("Holme Fen", 0.2), feat("Holme Fen", 2.0)], meta: meta("NE") }], LADDER);
  assert.equal(apart.count, 2);
});
await test("probe 6: two different Mill Farms at 1.0 and 1.3 km are two (was 1)", () => {
  const lb = plan("heritage.listed-buildings", 2);
  const he = src("heritage.listed-buildings", (x) => x.region === "England");
  const pt = (km) => ({ type: "Point", coordinates: [km * KM, 52] });
  const r = K.fromSources(lb, [{ source: he, features: [feat("Mill Farm", 1.0, { ListEntry: "1001" }, { geometry: pt(1.0) }), feat("Mill Farm", 1.3, { ListEntry: "1002" }, { geometry: pt(1.3) })], meta: meta("HE") }], LADDER);
  assert.equal(r.count, 2, "two list entries");
  const noCode = K.fromSources(lb, [{ source: { ...he, code_field: undefined }, features: [feat("Mill Farm", 1.0, {}, { geometry: pt(1.0) }), feat("Mill Farm", 1.3, {}, { geometry: pt(1.3) })], meta: meta("HE") }], LADDER);
  assert.equal(noCode.count, 2, "no codes: 300 m apart isn't touching");
});

await test("Shieldhill: two unnamed reservoirs 11 m apart are two (4 Dec)", () => {
  const wb = plan("water.water-bodies", 0.5);
  const pond = (km) => ({ name: "Reservoir", unnamed: true, distance_km: km, extra: {}, geometry: sq(km, 0.01), bbox: bboxOf(sq(km, 0.01)) });
  const r = K.fromSources(wb, [{ source: wb.check.sources[0], features: [pond(0.087), pond(0.098)], meta: meta("OSM water") }], LADDER);
  assert.equal(r.count, 2);
});

// Sutherland (fault 56, 5 Dec; review section 3): two 132 kV lines across the site, and the same lines off it.
const site = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-4.40, 57.98], [-4.36, 57.98], [-4.36, 58.00], [-4.40, 58.00], [-4.40, 57.98]]] } };
const way = (id, tags, coords) => ({ type: "way", id, tags, geometry: coords.map(([lon, lat]) => ({ lon, lat })) });
await test("Sutherland: unnamed lines are told apart everywhere in reach, not only on the site", async () => {
  const L = { power: "line", voltage: "132000" };
  const els = { elements: [
    // Two lines across the site, each in two ways that meet end to end.
    way(11, L, [[-4.42, 57.985], [-4.38, 57.985]]), way(12, L, [[-4.38, 57.985], [-4.34, 57.985]]),
    way(21, L, [[-4.42, 57.995], [-4.38, 57.995]]), way(22, L, [[-4.38, 57.995], [-4.34, 57.995]]),
    // Three more off the site, about 0.6, 1.2 and 1.8 km north: before 7 Dec these were one row, "Power line (132 kV)".
    way(31, L, [[-4.42, 58.0055], [-4.34, 58.0055]]), way(41, L, [[-4.42, 58.011], [-4.34, 58.011]]),
    way(51, L, [[-4.42, 58.0165], [-4.38, 58.0165]]), way(52, L, [[-4.38, 58.0165], [-4.34, 58.0165]]),
    // A named line in two places that never meet: two lines (rule 4), and a dual carriageway's two ways 25 m apart: one.
    way(61, { power: "line", voltage: "275000", name: "Beauly–Dounreay" }, [[-4.42, 57.975], [-4.39, 57.975]]),
    way(62, { power: "line", voltage: "275000", name: "Beauly–Dounreay" }, [[-4.37, 57.970], [-4.34, 57.970]]),
  ] };
  const got = await osmAnswers({ wants: new Map([["power line", 2]]), site, query: async () => els });
  const rows = got.get("power line").features;
  const unnamed = rows.filter((f) => f.unnamed);
  assert.equal(unnamed.length, 5, `five unnamed 132 kV lines: ${unnamed.map((f) => f.distance_km).join(", ")}`);
  assert.equal(unnamed.filter((f) => f.distance_km === 0).length, 2, "two on the site");
  assert.ok(unnamed.filter((f) => f.distance_km === 0).every((f) => f.pieces?.length === 1), "each in two ways, joined end to end");
  assert.equal(rows.filter((f) => f.name === "Beauly–Dounreay").length, 2, "one name, two lines that don't touch");
  const roads = await osmAnswers({ wants: new Map([["main road", 2]]), site, query: async () => ({ elements: [
    way(71, { highway: "trunk", ref: "A9" }, [[-4.42, 57.99], [-4.34, 57.99]]), way(72, { highway: "trunk", ref: "A9" }, [[-4.42, 57.9902], [-4.34, 57.9902]]),
  ] }) });
  assert.equal(roads.get("main road").features.length, 1, "a dual carriageway is one road");
  // Through the check: still five, then the named ones.
  const pl = plan("material.power-lines", 2);
  const r = K.fromSources(pl, [{ source: pl.check.sources[0], features: rows, meta: meta("OSM power lines", 2) }], LADDER);
  assert.equal(r.count, 7);
});

await test("Garvary: one SPA in two parts is one thing on the card, in the analyst's lines and in a flag (fault 64)", () => {
  // NatureScot's SPA layer: Strath Carnaig and Strath Fleet Moors on the site and again 1.24 km away, one PA_CODE.
  const spa = plan("bio.spa", 20);
  const ns = src("bio.spa", (x) => x.region === "Scotland");
  const name = "Strath Carnaig and Strath Fleet Moors";
  const r = K.fromSources(spa, [{ source: ns, features: [feat(name, 0, { PA_CODE: 8458 }), feat(name, 1.24, { PA_CODE: 8458 }), feat("Lairg and Strath Brora Lochs", 4.63, { PA_CODE: 8476 })], meta: meta("NatureScot SPA", 20) }], LADDER);
  assert.equal(r.count, 2);
  const head = r.members.find((m) => m.name === name);
  assert.equal(head.distance_km, 0);
  assert.deepEqual(head.other_parts.map((x) => x.distance_km), [1.24]);
  // A flag that cites both parts' evidence ids cites the site once (the trace folds a part into its thing).
  const ev = [{ fid: "E1", name, distance_km: 0 }, { fid: "E2", name, distance_km: 1.24 }, { fid: "E3", name: "Lairg and Strath Brora Lochs", distance_km: 4.63 }]
    .map((p) => ({ type: "Feature", geometry: null, properties: { ...p, dataset: "NatureScot SPA", publisher: "NatureScot" } }));
  const check = { ...r, features: [{ fid: "E1", name, distance_km: 0, more_parts: 1, part_fids: ["E2"] }, { fid: "E3", name: "Lairg and Strath Brora Lochs", distance_km: 4.63 }] };
  const { flags } = traceResult([{ risk: "SPA on the site", theme: "biodiversity", evidence: ["E1", "E2", "E3"] }], ev, { bands: LADDER }, { checks: [check] });
  assert.deepEqual(flags[0].evidence.map((e) => e.fid), ["E1", "E3"]);
});

await test("lines from an atlas layer: unnamed pieces that share a point are one line; named pieces join where they touch", () => {
  const wc = plan("water.watercourses", 0.5);
  const s = { ...wc.check.sources[0], osm: undefined, atlas_id: "aaaaaaaaaaaaaaaa", kind: "lines" };
  const ln = (x0, x1, y = 0, more = {}) => { const g = { type: "LineString", coordinates: [[x0 * KM, 52 + y / 111], [x1 * KM, 52 + y / 111]] }; return { name: "Watercourse", unnamed: true, distance_km: Math.max(0, x0), extra: {}, geometry: g, bbox: bboxOf(g), ...more }; };
  const r = K.fromSources(wc, [{ source: s, features: [ln(0.1, 0.2), ln(0.2, 0.3), ln(0.1, 0.3, 0.2)], meta: meta("rivers", 0.5) }], LADDER);
  assert.equal(r.count, 2, "a stream in two pieces, and another 200 m away");
});

console.log(`${passed} identity tests passed`);
