// What the identity rules do to a check's count (the entity, step 5): the identity review's probe cases (7 Dec 2026,
// claude/entity-design.md, "Why it exists"), plus Shieldhill (4 Dec), the Sutherland 132 kV lines
// (fault 56, 5 Dec) and Garvary (fault 64, 5 Dec), each through the code the run uses: js/checks.js fromSources for
// atlas layers, js/osmchecks.js for OpenStreetMap, the run's trace for what the analyst reads and what a flag cites.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as K from "../js/checks.js";
import * as I from "../js/identity.js";
import { pickNameFrom } from "../js/atlasfeatures.js";
import { osmAnswers } from "../js/osmchecks.js";
import { traceResult } from "../js/run/trace.js";
import { LADDER } from "../js/reach.js";
import { readCatalogue } from "./catalogue.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
// Built commit by commit (the entity, step 5): a case waits, said plainly, until its commit lands.
const READY = new Set(["names", "lines", "readers"]);
const later = async (step, name, fn) => (READY.has(step) ? test(name, fn) : console.log(`waits for ${step}:`, name));
const cat = readCatalogue();
const plan = (id, reach) => { const check = cat.checks.find((c) => c.id === id); return { check, source: check.sources[0], reach_km: reach ?? check.reach_km?.regional ?? 5, scale: "regional" }; };
const src = (id, pred) => cat.checks.find((c) => c.id === id).sources.find(pred);
const meta = (dataset, fetched_km = 10) => ({ dataset, publisher: "p", licence: "OGL", checked_at: "2026-12-07", fetched_km });
// A small square about 1 km across, its west edge `km` east of a site at 0, 52.
const pt = (km) => ({ type: "Point", coordinates: [km * KM, 52] });
const KM = 1 / (111.32 * Math.cos((52 * Math.PI) / 180));
const sq = (km, size = 0.5, dy = 0) => { const w = km * KM, e = (km + size) * KM, s = 52 + dy / 111, n = 52 + (dy + size) / 111; return { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }; };
const bboxOf = (g) => { const c = g.coordinates.flat(); const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const feat = (name, km, extra = {}, more = {}) => { const geometry = more.geometry || sq(km); return { name, distance_km: km, extra, geometry, bbox: bboxOf(geometry), relation: km === 0 ? "crosses" : "outside", ...more }; };

// The probe's six cases (review, section 2): what the rule gave on main at 620394f, and what's true.
const nnn = plan("bio.national-sites", 5);
// Zuid-Holland's own NNN layer as it was bound until 9 Dec (the national layer answers there now): kept here as a
// fixture, so these cases don't move with the Dutch draft. Made from the national line, with the province's fields.
const zh = { ...src("bio.national-sites", (x) => x.atlas_id === "fc9f45c1e7d37e4e"), id: "nl.bio.national-sites.zh-natuurnetwerk", region: "Zuid-Holland", atlas_id: "4c505f40f1311973",
  record: { title: "Natuurnetwerk Nederland (NNN), Zuid-Holland (Provincie Zuid-Holland)", publisher: "Provincie Zuid-Holland", licence: "Public domain (Publiek domein)", as_of: "2026-12-07" },
  code_field: undefined, class_field: "Onderverdeling", dense: undefined, in: ["Zuid-Holland"] };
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
  const r = K.fromSources(lb, [{ source: nhl, features: [feat("Old Mill", 1, { PLACE_ID: "12345", STATUS: "Listed place" })], meta: meta("NHL") },
    { source: nsw, features: [feat("Customs House", 5, { LISTINGNO: "12345" })], meta: meta("NSW SHR") }], LADDER);
  assert.equal(r.count, 2);
  // The national and Commonwealth lists share the Australian Heritage Database's PLACE_ID: one place on both is one.
  const chl = src("heritage.listed-buildings", (x) => x.atlas_id && /Commonwealth Heritage List/.test(x.record?.title || ""));
  const both = K.fromSources(lb, [{ source: nhl, features: [feat("Old Mill", 1, { PLACE_ID: "105", STATUS: "Listed place" })], meta: meta("NHL") },
    { source: chl, features: [feat("Old Mill and Silos", 1, { PLACE_ID: "105", STATUS: "Listed place" })], meta: meta("CHL") }], LADDER);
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
await later("lines", "Sutherland: unnamed streams are told apart everywhere in reach; named ones where they touch; power lines keep fault 56's rule", async () => {
  const W = { waterway: "stream" }, L = { power: "line", voltage: "132000" };
  const pieces = (tags, base) => [
    // Two across the site, each in two ways that meet end to end.
    way(base + 11, tags, [[-4.42, 57.985], [-4.38, 57.985]]), way(base + 12, tags, [[-4.38, 57.985], [-4.34, 57.985]]),
    way(base + 21, tags, [[-4.42, 57.995], [-4.38, 57.995]]), way(base + 22, tags, [[-4.38, 57.995], [-4.34, 57.995]]),
    // Three more off the site, about 0.6, 1.2 and 1.8 km north.
    way(base + 31, tags, [[-4.42, 58.0055], [-4.34, 58.0055]]), way(base + 41, tags, [[-4.42, 58.011], [-4.34, 58.011]]),
    way(base + 51, tags, [[-4.42, 58.0165], [-4.38, 58.0165]]), way(base + 52, tags, [[-4.38, 58.0165], [-4.34, 58.0165]]),
  ];
  const els = { elements: [...pieces(W, 0), ...pieces(L, 100),
    // A named burn in two places that never meet: two (rule 4).
    way(61, { waterway: "stream", name: "Allt Mòr" }, [[-4.42, 57.975], [-4.39, 57.975]]),
    way(62, { waterway: "stream", name: "Allt Mòr" }, [[-4.37, 57.970], [-4.34, 57.970]]),
  ] };
  const got = await osmAnswers({ wants: new Map([["watercourse", 2], ["power line", 2]]), site, query: async () => els });
  const streams = got.get("watercourse").features;
  assert.equal(streams.filter((f) => f.unnamed).length, 5, "five unnamed streams, three of them off the site");
  assert.ok(streams.filter((f) => f.unnamed && f.distance_km === 0).every((f) => f.pieces?.length === 1), "each in two ways, joined end to end");
  assert.equal(streams.filter((f) => f.name === "Allt Mòr").length, 2, "one name, two burns that don't touch");
  const lines = got.get("power line").features;
  assert.equal(lines.length, 3, "two on the site told apart; the three off it one row, as before (fault 56)");
  const wc = plan("water.watercourses", 2);
  const r = K.fromSources(wc, [{ source: wc.check.sources.find((x) => x.osm), features: streams, meta: meta("OSM streams", 2) }], LADDER);
  assert.equal(r.count, 7);
});

await later("readers", "Garvary: one SPA in two parts is one thing on the card, in the analyst's lines and in a flag (fault 64)", () => {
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

await later("lines", "lines from an atlas layer: unnamed pieces that share a point are one line; named pieces join where they touch", () => {
  const wc = plan("water.watercourses", 0.5);
  const s = { ...wc.check.sources[0], osm: undefined, atlas_id: "aaaaaaaaaaaaaaaa", kind: "lines" };
  const ln = (x0, x1, y = 0, more = {}) => { const g = { type: "LineString", coordinates: [[x0 * KM, 52 + y / 111], [x1 * KM, 52 + y / 111]] }; return { name: "Watercourse", unnamed: true, distance_km: Math.max(0, x0), extra: {}, geometry: g, bbox: bboxOf(g), ...more }; };
  const r = K.fromSources(wc, [{ source: s, features: [ln(0.1, 0.2), ln(0.2, 0.3), ln(0.1, 0.3, 0.2)], meta: meta("rivers", 0.5) }], LADDER);
  assert.equal(r.count, 2, "a stream in two pieces, and another 200 m away");
});

await test("a network layer isn't counted: it's present, with its nearest; items around it still are (the statement step)", () => {
  const title = "Natuurnetwerk Nederland (NNN), Zuid-Holland (Provincie Zuid-Holland)";
  const parcels = [1.0, 1.2, 1.4, 3.0, 3.3].map((km) => feat(title, km, {}, { unnamed: true, geometry: sq(km, 0.1) }));
  const r = K.fromSources(nnn, [{ source: { ...zh, kind: "network" }, features: parcels, meta: meta("ZH NNN") }], LADDER);
  assert.equal(r.count, 0, "parcels aren't counted");
  assert.equal(r.state, "found");
  assert.equal(r.presence.length, 1);
  assert.equal(r.presence[0].on_site, false);
  assert.equal(r.presence[0].nearest_km, 1.0);
  assert.match(r.presence[0].name, /^Natuurnetwerk Nederland/);
  // Present or absent per band (Rob, 8 Dec): parcels at 1.0, 1.2, 1.4, 3.0 and 3.3 km leave the bands inside 500 m empty.
  assert.equal(K.checkLine(r), "none on the site; present at 500 m–1 km, 1–2 km and 2–5 km; nearest 1 km. Natuurnetwerk Nederland (NNN) is a network of parcels, so it isn't counted.");
  assert.deepEqual(r.presence[0].bands.map((b) => [b.from_km, b.to_km]), [[0.5, 1], [1, 2], [2, 5]]);
  // One member stands for the network, every parcel a part of it (the map and a flag keep them all).
  assert.equal(r.members.filter((m) => m.network).length, 1);
  // Named items at a similar distance that don't touch: two (the old 0.5 km rule is gone).
  const lb = plan("heritage.listed-buildings", 10);
  const he = src("heritage.listed-buildings", (x) => x.region === "England");
  const r2 = K.fromSources(lb, [{ source: { ...he, code_field: undefined }, features: [feat("Mill Farm", 1.0, {}, { geometry: pt(1.0) }), feat("Mill Farm", 1.3, {}, { geometry: pt(1.3) })], meta: meta("HE") }], LADDER);
  assert.equal(r2.count, 2);
  const src0 = readFileSync(new URL("../js/checks.js", import.meta.url), "utf8");
  assert.equal((src0.match(/<= 0\.5\)/g) || []).length, 0);
});

await test("Fable's finished-step review: refs, heads, flags, lines and speed", async () => {
  // A power line's ref isn't its name: two crossing 132 kV lines with refs ZA and XB, no shared node, are two rows.
  const els = { elements: [way(901, { power: "line", voltage: "132000", ref: "ZA" }, [[-4.42, 57.985], [-4.34, 57.985]]),
    way(902, { power: "line", voltage: "132000", ref: "XB" }, [[-4.38, 57.97], [-4.38, 58.0]])] };
  const lines = (await osmAnswers({ wants: new Map([["power line", 2]]), site, query: async () => els })).get("power line").features;
  assert.equal(lines.length, 2);
  assert.ok(lines.every((f) => f.unnamed));
  // The head takes a proper name over a nearer stand-in.
  const sac = plan("bio.sac"), [ne, ns] = sac.check.sources;
  const g = sq(5, 0.5);
  const r = K.fromSources(sac, [{ source: ne, features: [{ ...feat("Special Areas of Conservation (England)", 0.412, {}, { geometry: g }), unnamed: true }], meta: meta("NE") },
    { source: ns, features: [feat("Wyville Ridge SAC", 0.415, {}, { geometry: g })], meta: meta("NS") }], LADDER, { sameShape: () => true });
  assert.equal(r.count, 1);
  assert.equal(r.members[0].name, "Wyville Ridge SAC");
  assert.equal(r.members[0].distance_km, 0.412);
  // A flag citing a part keeps every part's map id; re-assess reads a three-part entity as one line.
  const ev = ["E1", "E2", "E3"].map((fid, i) => ({ type: "Feature", geometry: null, properties: { fid, name: "Moss", distance_km: i, dataset: "d", entities: ["e:atlas:x|ID=1"] } }));
  const check = { id: "c", features: [{ fid: "E1", name: "Moss", distance_km: 0, part_fids: ["E2", "E3"], more_parts: 2 }] };
  const { flags } = traceResult([{ risk: "x", theme: "biodiversity", evidence: ["E3"] }], ev, { bands: LADDER }, { checks: [check] });
  assert.deepEqual(flags[0].evidence.map((e) => e.fid), ["E1"]);
  assert.deepEqual([...flags[0].fids].sort(), ["E1", "E2", "E3"]);
  const { sameLines } = await import("../js/run/reassess.js");
  assert.equal(sameLines(ev.map((f) => ({ ...f.properties, ref: f.properties.fid }))).length, 1);
  // Speed: 1,500 same-named features with boxes, scattered, group in well under a second.
  const many = Array.from({ length: 1500 }, (_, i) => ({ layer: "osm:x", name: "Wind turbine", geometry: pt(i * 0.3), bbox: [i * 0.3 * KM, 52, i * 0.3 * KM, 52] }));
  const t0 = Date.now();
  assert.equal(I.groupEntities(many).length, 1500);
  assert.ok(Date.now() - t0 < 1000, `${Date.now() - t0} ms`);
});

await test("a network layer never reads as one site in parts (Fable)", async () => {
  const { answerLayerChecks, traceChecks } = await import("../js/ntrrun.js");
  const title = "Natuurnetwerk Nederland (NNN), Zuid-Holland (Provincie Zuid-Holland)";
  const r = K.fromSources(nnn, [{ source: { ...zh, kind: "network" }, features: [0, 0.3, 0.45].map((km) => feat(title, km, {}, { unnamed: true, geometry: sq(km * 40, 0.1) })), meta: meta("ZH NNN") }], LADDER);
  assert.equal(r.count, 0, "a network isn't counted (the statement step)");
  assert.ok((r.members[0].same_by || []).some((w) => /^network/.test(w)), "one member for the network, and says so");
});

console.log(`${passed} entity count tests passed`);
