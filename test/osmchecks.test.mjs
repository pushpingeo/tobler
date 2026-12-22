// OpenStreetMap as a check source (js/osmchecks.js): one query, sorted back into kinds, measured from the site's edge,
// pieces of one road counted once, and "not checked" when Overpass doesn't answer.
import assert from "node:assert/strict";
import * as turf from "../js/vendor/turf.js";
import { osmAnswers, osmQuery, OSM_KINDS, elementGeometry } from "../js/osmchecks.js";
import { readCatalogue } from "./catalogue.mjs";
import * as M from "../js/measure.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const site = turf.bboxPolygon([-0.46, 52.69, -0.44, 52.70]);
const way = (id, tags, cs) => ({ type: "way", id, tags, geometry: cs.map(([lon, lat]) => ({ lon, lat })) });
const node = (id, tags, lon, lat) => ({ type: "node", id, tags, lon, lat });
const json = { elements: [
  way(1, { highway: "trunk", ref: "A1" }, [[-0.43, 52.68], [-0.43, 52.71]]),
  way(2, { highway: "trunk", ref: "A1" }, [[-0.43, 52.71], [-0.43, 52.73]]),
  way(3, { power: "line", voltage: "132000" }, [[-0.47, 52.695], [-0.43, 52.695]]),
  node(4, { amenity: "school", name: "Ryhall Primary" }, -0.452, 52.705),
  node(5, { amenity: "school", name: "Far School" }, -0.30, 52.69),
  { type: "relation", id: 6, tags: { amenity: "hospital", name: "Stamford Hospital" }, center: { lon: -0.47, lat: 52.71 } },
] };

await test("one query asks for every kind, inside the grown box", () => {
  const q = osmQuery(["power line", "school"], [-0.5, 52.6, -0.4, 52.7]);
  assert.match(q, /way\["power"="line"\]\(52\.60000,-0\.50000,52\.70000,-0\.40000\);/);
  assert.match(q, /nwr\["amenity"~"\^\(school\|kindergarten\|college\)\$"\]/);
  assert.match(q, /out geom qt 4000;rel\.a;out center qt 400;/);
});
await test("answers per kind: within each kind's own reach, nearest first, the road's pieces as one", async () => {
  let asked = 0;
  const wants = new Map([["main road", 2], ["power line", 0.5], ["school", 1], ["health care", 2]]);
  const got = await osmAnswers({ wants, site, query: async () => { asked++; return json; }, now: () => "2026-11-24T00:00:00Z" });
  assert.equal(asked, 1);
  const road = got.get("main road");
  assert.deepEqual(road.features.map((f) => f.name), ["A1"]);
  assert.ok(road.features[0].distance_km > 0.5 && road.features[0].distance_km < 1);
  assert.equal(got.get("power line").features[0].distance_km, 0, "a line across the site is on it");
  assert.equal(got.get("power line").features[0].name, "Power line (132 kV)");
  assert.deepEqual(got.get("school").features.map((f) => f.name), ["Ryhall Primary"], "the far school is beyond 1 km");
  assert.deepEqual(got.get("health care").features.map((f) => f.name), ["Stamford Hospital"], "a relation by its centre");
  assert.match(road.meta.dataset, /^OpenStreetMap: main roads \(completeness varies\)$/);
  assert.match(road.meta.licence, /ODbL/);
  // A stock name is marked, so the checks never count two unnamed things as one; a ref is a name (4 Dec).
  assert.equal(got.get("power line").features[0].unnamed, true);
  assert.equal(road.features[0].unnamed, undefined);
  assert.equal(got.get("school").features[0].unnamed, undefined);
});
await test("Overpass not answering: every kind is not checked, with the reason", async () => {
  const got = await osmAnswers({ wants: new Map([["school", 1], ["railway", 1]]), site, query: async () => { throw new Error("OpenStreetMap's Overpass service isn't answering right now"); } });
  for (const k of ["school", "railway"]) assert.match(got.get(k).not_checked, /isn't answering/);
});
await test("shapes: a closed way is an area unless it's a line kind", () => {
  const ring = [[0, 0], [1, 0], [1, 1], [0, 0]];
  assert.equal(elementGeometry(way(1, {}, ring), false).type, "Polygon");
  assert.equal(elementGeometry(way(1, {}, ring), true).type, "LineString");
  assert.ok(Object.values(OSM_KINDS).every((k) => k.sel.length && typeof k.match === "function"));
});
await test("each kind asks only as far as its own reach (buildings on the site don't fetch a town)", async () => {
  let q = "";
  await osmAnswers({ wants: new Map([["building", 0], ["aerodrome", 5]]), site, query: async (x) => { q = x; return { elements: [] }; } });
  const boxes = [...q.matchAll(/\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\);/g)].map((m) => m.slice(1).map(Number));
  const bld = q.match(/way\["building"\]\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)/).slice(1).map(Number);
  const aer = q.match(/nwr\["aeroway"="aerodrome"\]\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)/).slice(1).map(Number);
  assert.ok(boxes.length >= 2);
  assert.ok(aer[0] < bld[0] - 0.04 && aer[2] > bld[2] + 0.04, "the aerodrome box is ~5 km wider than the building box");
});
await test("a line kind keeps its other pieces' shapes with its one row", async () => {
  const got = await osmAnswers({ wants: new Map([["main road", 2]]), site, query: async () => json });
  const road = got.get("main road").features[0];
  const pieces = json.elements.filter((e) => e.tags?.highway && (e.tags.ref === road.name)).length;
  assert.equal(1 + (road.pieces?.length || 0), pieces);
  for (const p of road.pieces || []) assert.ok(p.geometry?.type);
  // Each piece keeps its own name (the statement step: R1's headwater streams aren't called "River").
  for (const p of road.pieces || []) assert.ok(p.name);
});
await test("two unnamed lines of the same voltage are two things; one line's pieces, joined end to end, are one (fault 56)", async () => {
  // Two parallel 132 kV lines across the site, each in two ways that meet end to end.
  const els = { elements: [
    way(11, { power: "line", voltage: "132000" }, [[-0.47, 52.692], [-0.45, 52.692]]),
    way(12, { power: "line", voltage: "132000" }, [[-0.45, 52.692], [-0.43, 52.692]]),
    way(21, { power: "line", voltage: "132000" }, [[-0.47, 52.698], [-0.45, 52.698]]),
    way(22, { power: "line", voltage: "132000" }, [[-0.45, 52.698], [-0.43, 52.698]]),
  ] };
  const got = await osmAnswers({ wants: new Map([["power line", 0.5]]), site, query: async () => els });
  const rows = got.get("power line").features;
  assert.equal(rows.length, 2, `two lines, not one (${rows.map((f) => f.name).join(", ")})`);
  for (const r of rows) {
    assert.equal(r.pieces?.length, 1, "each line's other way is kept with it");
    assert.ok(r.length_inside_km > 1.2 && r.length_inside_km < 1.45, `each line's own length on the site (${r.length_inside_km} km)`);
  }
  // Named lines still join by name, wherever their pieces are.
  const named = await osmAnswers({ wants: new Map([["main road", 2]]), site, query: async () => json });
  assert.equal(named.get("main road").features.length, 1);
});
await test("pieces and parts are kept apart: a lone multi-part shape counts its parts and has no pieces (30 Nov, Rob's Brimstage log)", async () => {
  // Before 30 Nov the pieces list was called parts, and a lone multipolygon from Tobler's copy had its part count
  // written over it: the area budget then spread a number and crashed ("Spread syntax requires ...iterable", the
  // 30 Nov digest's S29).
  const sq = (x, y) => [[[x, y], [x + 0.0005, y], [x + 0.0005, y + 0.0005], [x, y + 0.0005], [x, y]]];
  const [x0, y0] = (site.geometry || site).coordinates[0][0];
  const pools = { type: "relation", id: 77, tags: { building: "yes", name: "Twin Barns" }, geojson: { type: "MultiPolygon", coordinates: [sq(x0 + 0.001, y0 + 0.001), sq(x0 + 0.002, y0 + 0.001)] } };
  const got = await osmAnswers({ wants: new Map([["building", 1]]), site, query: async () => ({ elements: [pools] }) });
  const f = got.get("building").features.find((x) => x.name === "Twin Barns") || got.get("building").features[0];
  assert.ok(f, "the barns come back");
  assert.equal(f.pieces, undefined, "no other pieces");
  assert.ok(f.parts === undefined || typeof f.parts === "number", `parts is a count, not ${JSON.stringify(f.parts)?.slice(0, 40)}`);
});
await test("a kind kept for the copy alone (copyOnly): never Overpass, and 'not checked' until the copy has it", async () => {
  // Secondary roads were such a kind until 22 Dec (H19), when they became the main roads check's second source
  // everywhere and so had to be askable of Overpass outside the copy. The rule stays for the next kind; the flag is
  // set here for the test alone.
  OSM_KINDS["b road"].copyOnly = true;
  try { await copyOnlyCase(); } finally { delete OSM_KINDS["b road"].copyOnly; }
});
async function copyOnlyCase() {
  let asked = [];
  const query = async (q) => { asked.push(q); return json; };
  // The copy answers main roads but has no B roads yet.
  const copy = async () => ({ kinds: ["main road"], elements: [way(9, { highway: "trunk", ref: "A1" }, [[-0.43, 52.68], [-0.43, 52.71]])], data_as_of: "2026-11-24" });
  let got = await osmAnswers({ wants: new Map([["main road", 2], ["b road", 2]]), site, query, snapshot: copy });
  assert.equal(asked.length, 0, "Overpass not asked");
  assert.equal(got.get("main road").features.length, 1);
  assert.match(got.get("b road").not_checked, /^Secondary roads aren't in Tobler's copy of OpenStreetMap yet$/);
  assert.equal(got.get("b road").not_in_copy, true);
  // The copy can't be read: main roads go to Overpass, B roads don't.
  got = await osmAnswers({ wants: new Map([["main road", 2], ["b road", 2]]), site, query, snapshot: async () => { throw new Error("503"); } });
  assert.equal(asked.length, 1);
  assert.doesNotMatch(asked[0], /secondary/);
  assert.match(got.get("b road").not_checked, /copy of OpenStreetMap couldn't be read/);
  // Overpass is told the copy failed, so a run can keep its wait short (7 Dec).
  let opts = null;
  await osmAnswers({ wants: new Map([["main road", 2]]), site, query: async (q, o) => { opts = o; return json; }, snapshot: async () => { throw new Error("timed out after 45 s"); } });
  assert.deepEqual(opts, { copyFailed: true });
  await osmAnswers({ wants: new Map([["main road", 2]]), site, query: async (q, o) => { opts = o; return json; } });
  assert.deepEqual(opts, { copyFailed: false }, "no copy (outside it, or switched off) isn't a failure");
  // The copy's own error isn't wrapped a second time (30 Nov).
  got = await osmAnswers({ wants: new Map([["b road", 2]]), site, query, snapshot: async () => { throw new Error("Tobler's copy of OpenStreetMap couldn't be read (403)"); } });
  assert.equal(got.get("b road").not_checked, "Tobler's copy of OpenStreetMap couldn't be read (403)");
  // Once the copy has them, they're counted.
  const later = async () => ({ kinds: ["b road"], elements: [way(10, { highway: "secondary", ref: "B9007" }, [[-0.445, 52.70], [-0.445, 52.72]])] });
  got = await osmAnswers({ wants: new Map([["b road", 2]]), site, query, snapshot: later });
  assert.deepEqual(got.get("b road").features.map((f) => f.name), ["B9007"]);
}
await test("secondary roads go to Overpass with the rest where the copy can't answer (22 Dec, H19)", async () => {
  const asked = [];
  const got = await osmAnswers({ wants: new Map([["main road", 2], ["b road", 2]]), site, query: async (q) => { asked.push(q); return json; }, snapshot: async () => null });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /secondary/);
  assert.equal(got.get("b road").meta.via, "overpass");
});
await test("a road with a number and a name is shown by both, number first; either alone is shown alone (F95)", async () => {
  const line = (id, tags, x) => way(id, tags, [[x, 52.68], [x, 52.72]]);
  const copy = async () => ({ kinds: ["main road", "b road"], elements: [
    line(21, { highway: "motorway", ref: "I 10", name: "Pearl Harbor Memorial Highway" }, -0.431),
    line(22, { highway: "trunk", ref: "US 95;AZ 95", name: "San Luis–Yuma–Quartzsite Highway" }, -0.433),
    line(23, { highway: "primary", ref: "NY 12E" }, -0.435),
    line(24, { highway: "primary", name: "East Main Street" }, -0.437),
    line(25, { highway: "secondary", ref: "C174", name: "Warrnambool - Caramut Road" }, -0.439),
    line(26, { highway: "secondary" }, -0.441)] });
  const got = await osmAnswers({ wants: new Map([["main road", 3], ["b road", 3]]), site, query: async () => { throw new Error("not asked"); }, snapshot: copy });
  const names = (k) => got.get(k).features.map((f) => f.name).sort();
  assert.deepEqual(names("main road"), ["East Main Street", "I 10 (Pearl Harbor Memorial Highway)", "NY 12E", "US 95 / AZ 95 (San Luis–Yuma–Quartzsite Highway)"]);
  assert.deepEqual(names("b road"), ["C174 (Warrnambool - Caramut Road)", "Secondary road"]);
  assert.ok(!got.get("main road").features.find((f) => f.name === "NY 12E").unnamed, "a number alone is a name");
  assert.ok(got.get("b road").features.find((f) => f.name === "Secondary road").unnamed, "a stock name isn't");
  assert.equal(got.get("b road").features.find((f) => /C174/.test(f.name)).extra.ref, "C174");
});
await test("the number is shown, but the row a road joins is still decided by its name: no count moves (R17's Great North Road)", async () => {
  // Three numbered roads share one street name off the site. They were one row before the number was shown, and
  // still are: the row reads as its nearest way does, and each piece keeps its own number.
  const line = (id, tags, x) => way(id, tags, [[x, 52.68], [x, 52.72]]);
  const copy = async () => ({ kinds: ["main road"], elements: [
    line(31, { highway: "primary", name: "Great North Road" }, -0.431),
    line(32, { highway: "primary", ref: "A1", name: "Great North Road" }, -0.434),
    line(33, { highway: "trunk", ref: "A616", name: "Great North Road" }, -0.437)] });
  const got = await osmAnswers({ wants: new Map([["main road", 3]]), site, query: async () => { throw new Error("not asked"); }, snapshot: copy });
  const rows = got.get("main road").features;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "A616 (Great North Road)");
  assert.deepEqual(rows[0].pieces.map((p) => p.name).sort(), ["A1 (Great North Road)", "Great North Road"]);
  assert.equal(rows[0].shown, undefined);
});
await test("minor roads: read in a 2 km box first, widened to the check's reach only when that box holds none (atlas, 2 Dec)", async () => {
  const boxes = [];
  const near = way(20, { highway: "unclassified", name: "Ryhall Lane" }, [[-0.445, 52.69], [-0.445, 52.70]]);
  const far = way(21, { highway: "track" }, [[-0.30, 52.69], [-0.30, 52.70]]);
  const query = (els) => async (q) => { boxes.push(q.match(/\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\);/).slice(1).map(Number)); return { elements: els }; };
  const width = (b) => M.distanceKm([b[1], 52.695], [b[3], 52.695]);
  let got = await osmAnswers({ wants: new Map([["minor road", 20]]), site, query: query([near, far]) });
  assert.equal(boxes.length, 1, "one read: the small box found a road");
  assert.ok(width(boxes[0]) < 6, `small box, ${width(boxes[0]).toFixed(1)} km across`);
  assert.deepEqual(got.get("minor road").features.map((f) => f.name), ["Ryhall Lane"]);
  assert.equal(got.get("minor road").meta.fetched_km, 2, "says it was read 2 km out, so the check can't claim more");
  boxes.length = 0;
  got = await osmAnswers({ wants: new Map([["minor road", 20]]), site, query: query([far]) });
  assert.equal(boxes.length, 2, "nothing in the small box: read again at the reach");
  assert.ok(width(boxes[1]) > 40, "the wide box");
  assert.deepEqual(got.get("minor road").features.map((f) => f.name), ["Track"]);
  assert.equal(got.get("minor road").meta.fetched_km, 20);
  boxes.length = 0;
  got = await osmAnswers({ wants: new Map([["minor road", 1]]), site, query: query([]) });
  assert.equal(boxes.length, 1, "a reach under 2 km is read once");
});

await test("minor roads stay out of the main roads check: their own kind, group and file, and no check's main road source", async () => {
  const spec = JSON.parse(await import("node:fs").then((fs) => fs.readFileSync(new URL("../catalogue/osm-snapshot.json", import.meta.url), "utf8")));
  assert.equal(spec.kinds["minor road"].group, "minor-roads");
  assert.ok(Object.entries(spec.kinds).every(([k, d]) => k === "minor road" || d.group !== "minor-roads"), "nothing else in minor-roads");
  for (const t of ["tertiary", "unclassified", "residential", "service", "track"]) {
    assert.ok(!OSM_KINDS["main road"].match({ highway: t }) && !OSM_KINDS["b road"].match({ highway: t }), t);
  }
  const checks = readCatalogue();
  for (const c of checks.checks) {
    const kinds = c.sources.map((x) => x.osm).filter(Boolean);
    if (kinds.some((k) => /^(main|b) road$/.test(k))) assert.ok(!kinds.includes("minor road"), `${c.id}: a main roads check never reads minor roads`);
  }
});

await test("telecoms mast: a communication mast or tower, or a mobile phone antenna; not a lighting mast", () => {
  const m = OSM_KINDS["telecoms mast"];
  assert.ok(m.match({ man_made: "mast", "tower:type": "communication" }));
  assert.ok(m.match({ man_made: "tower", "tower:type": "communication" }));
  assert.ok(m.match({ man_made: "mast", "communication:mobile_phone": "yes" }));
  assert.ok(!m.match({ man_made: "mast", "tower:type": "lighting" }));
  assert.ok(!m.match({ man_made: "mast" }));
});
await test("which way heads a row doesn't depend on the order elements arrive in (the entity, step 6)", async () => {
  // Three unnamed streams across the site, in three separate strands, all at 0 km; and a stream in three ways.
  const els = [
    way(31, { waterway: "stream" }, [[-0.455, 52.68], [-0.455, 52.72]]),
    way(32, { waterway: "stream" }, [[-0.452, 52.68], [-0.452, 52.72]]),
    way(33, { waterway: "stream" }, [[-0.448, 52.68], [-0.448, 52.695]]),
    way(34, { waterway: "stream" }, [[-0.448, 52.695], [-0.448, 52.705]]),
    way(35, { waterway: "stream" }, [[-0.448, 52.705], [-0.448, 52.72]]),
  ];
  const heads = new Set();
  for (let i = 0; i < 20; i++) {
    const shuffled = [...els].sort(() => Math.random() - 0.5);
    const got = await osmAnswers({ wants: new Map([["watercourse", 1]]), site, query: async () => ({ elements: shuffled }), now: () => "t" });
    const fs = got.get("watercourse").features;
    heads.add(JSON.stringify(fs.map((f) => [f.osm, (f.pieces || []).map((p) => p.osm)])));
  }
  assert.equal(heads.size, 1, `one answer over 20 orders: ${[...heads].join(" | ")}`);
  const fs = JSON.parse([...heads][0]);
  assert.equal(fs.length, 3, "three streams");
  assert.deepEqual(fs.find((x) => x[1].length)[1].length, 2, "the stream in three ways keeps two pieces");
});
await test("an unnamed strand is one row whatever its ways' stock names (a drain feeding a stream; step 6's c1 gate)", async () => {
  const els = [way(41, { waterway: "drain" }, [[-0.455, 52.68], [-0.455, 52.695]]), way(42, { waterway: "stream" }, [[-0.455, 52.695], [-0.455, 52.72]])];
  const got = await osmAnswers({ wants: new Map([["watercourse", 1]]), site, query: async () => ({ elements: els }), now: () => "t" });
  const fs = got.get("watercourse").features;
  assert.equal(fs.length, 1);
  assert.deepEqual(fs[0].pieces.map((p) => p.osm), ["way/42"]);
});
await test("power lines of two voltages meeting at a node on the site stay two lines (the stock name keeps them apart; step 6)", async () => {
  const els = [way(61, { power: "line", voltage: "400000" }, [[-0.455, 52.68], [-0.450, 52.695]]), way(62, { power: "line", voltage: "132000" }, [[-0.450, 52.695], [-0.445, 52.72]])];
  const got = await osmAnswers({ wants: new Map([["power line", 1]]), site, query: async () => ({ elements: els }), now: () => "t" });
  assert.deepEqual(got.get("power line").features.map((f) => f.name).sort(), ["Power line (132 kV)", "Power line (400 kV)"]);
});
await test("buildings are counted one by one, not folded into one 'Buildings' row (the statement step, Rob 8 Dec)", async () => {
  const b = (id, x) => way(id, { building: "yes" }, [[x, 52.694], [x + 0.0003, 52.694], [x + 0.0003, 52.6943], [x, 52.6943], [x, 52.694]]);
  const got = await osmAnswers({ wants: new Map([["building", 0]]), site, query: async () => ({ elements: [b(1, -0.455), b(2, -0.452), b(3, -0.449)] }) });
  assert.equal(got.get("building").features.length, 3);
});

console.log(`${passed} osmchecks tests passed`);
