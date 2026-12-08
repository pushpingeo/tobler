// Tests for the workspace's reference lookups and shape operations. Run with: npm test
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as G from "../js/geometry.js";
import * as R from "../js/reference.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));

// ---- geometry ----
await test("square of 3 km² is 3 km² and centred", () => {
  const sq = G.squareAround([1.97, 57.0], 3);
  near(turf.area(sq) / 1e6, 3, 0.01, "area");
  const c = turf.centroid(sq).geometry.coordinates;
  near(turf.distance(c, [1.97, 57.0]), 0, 0.01, "centre");
});

await test("square is square on the ground at high latitude", () => {
  const sq = G.squareAround([20, 70], 4);
  const [a, b, c] = sq.geometry.coordinates[0];
  near(turf.distance(a, b), turf.distance(b, c), 0.01, "sides");
});

await test("rotate keeps area and centre", () => {
  const sq = G.squareAround([-3.6, 56], 2);
  const r = G.rotate(sq, 30);
  near(turf.area(r), turf.area(sq), 1, "area m²");
  assert.match(G.describeChange(sq, r), /reshaped/);
});

await test("resizeTo hits the target area and length", () => {
  const sq = G.squareAround([36.98, -16.84], 3);
  near(turf.area(G.resizeTo(sq, 5)) / 1e6, 5, 0.01, "polygon");
  const ln = turf.lineString([[-2, 57], [0, 58]]);
  near(turf.length(G.resizeTo(ln, 50)), 50, 0.2, "line");
  assert.throws(() => G.resizeTo(turf.point([0, 0]), 2));
});

await test("circleAround by area", () => {
  near(turf.area(G.circleAround([0, 51.5], { areaKm2: 10 })) / 1e6, 10, 0.05, "area");
});

await test("describeChange reports moves, area and vertices", () => {
  const sq = G.squareAround([0, 51.5], 1);
  assert.match(G.describeChange(sq, G.move(sq, 2, 90)), /moved 2 km east/);
  assert.match(G.describeChange(sq, G.resizeTo(sq, 2)), /area 1 → 2 km²/);
  const five = turf.polygon([[...sq.geometry.coordinates[0].slice(0, 4), [0, 51.52], sq.geometry.coordinates[0][0]]]);
  assert.match(G.describeChange(sq, five), /1 vertex added/);
});

await test("local projection round-trips", () => {
  for (const [c, p] of [[[1.97, 57], [2.5, 57.3]], [[-70, -30], [-60, -25]], [[179.5, 10], [-179.5, 10.5]]]) {
    const back = G.fromLocal(G.toLocal(p, c), c);
    near(turf.distance(back, p), 0, 1e-6, "km");
    near(Math.hypot(...G.toLocal(p, c)), turf.distance(c, p), 0.001, "distance from centre");
  }
});

await test("a big square keeps its size and shape when rotated", () => {
  const sq = G.squareAround([10, 60], 400 * 400);
  near(turf.area(sq) / 1e6, 160000, 1600, "area within 1%");
  const r = G.rotate(sq, 45);
  near(turf.area(r) / 1e6, turf.area(sq) / 1e6, 1600, "rotated area within 1%");
  const [a, b, c] = r.geometry.coordinates[0];
  near(turf.distance(a, b), turf.distance(b, c), 2, "sides still equal (km)");
});

await test("resizeTo is exact on a regional shape", () => {
  const sq = G.squareAround([20, 65], 250000);
  near(turf.area(G.resizeTo(sq, 100000)) / 1e6, 100000, 50, "km²");
});

await test("rectangleAround", () => {
  const r = G.rectangleAround([0, 51.5], 4, 1, 90);
  near(turf.area(r) / 1e6, 4, 0.01, "area");
  const [w, s, e, n] = turf.bbox(r);
  assert.ok(turf.distance([w, 51.5], [e, 51.5]) < 1.2, "rotated 90°, now narrow east–west");
});

// ---- reference ----
await test("country lookup: on land, offshore", async () => {
  const countries = await ref.get("countries");
  assert.equal(R.countryAt(countries, [-3.6, 55.976])?.name, "United Kingdom");
  assert.equal(R.countryAt(countries, [36.98, -16.84])?.name, "Mozambique");
  assert.equal(R.countryAt(countries, [1.97, 57.0]), null);
});

await test("coast distance: Linlithgow is a few km from the Forth", async () => {
  const d = R.coastDistanceKm(await ref.get("coastline"), [-3.6, 55.976]);
  assert.ok(d > 1 && d < 8, String(d));
});

await test("Jackdaw area: offshore, local scale, far from the coast", async () => {
  const d = await R.describe(ref, G.squareAround([1.97, 57.0], 3));
  assert.equal(d.scale, "local");
  assert.equal(d.offshore, true);
  assert.ok(d.coast_km > 150, String(d.coast_km));
  assert.match(R.summaryLine(d), /^3 km², offshore/);
});

await test("scale from size", () => {
  assert.equal(R.deduceScale(turf.point([0, 0])), "local");
  assert.equal(R.deduceScale(G.squareAround([0, 10], 400 * 400)), "regional");
  assert.equal(R.deduceScale(turf.bboxPolygon([32, -26, 40, -11])), "global");
});

await test("a shape across a border names both countries", async () => {
  const d = await R.describe(ref, turf.lineString([[7.55, 47.45], [7.7, 47.7]])); // Basel to Lörrach
  assert.ok(d.countries.includes("Switzerland") && d.countries.includes("Germany"), d.countries.join());
});

await test("a country only clipped at an area's edge is 'touching', not 'across' (Miri Division, 18 Nov)", async () => {
  const countries = await ref.get("countries");
  const brunei = countries.features.find((f) => f.properties.name === "Brunei");
  const [w, s, e] = turf.bbox(brunei);
  const edge = turf.bboxPolygon([w - 0.3, s - 0.6, e - 0.2, s + 0.03]); // Sarawak, poking 3 km into Brunei's southern tip
  const d = await R.describe(ref, edge);
  assert.deepEqual(d.countries, ["Malaysia"], d.countries.join());
  assert.ok(d.touches_at_edge?.includes("Brunei"), JSON.stringify(d.touches_at_edge));
  assert.match(R.summaryLine(d), /in Malaysia, touching Brunei at its edge/);
  const across = turf.bboxPolygon([w - 0.3, s - 0.3, e + 0.3, s + 0.6]); // a real share of both
  const d2 = await R.describe(ref, across);
  assert.ok(d2.countries.includes("Brunei") && d2.countries.includes("Malaysia") && !d2.touches_at_edge?.includes("Brunei"), d2.countries.join());
});

await test("welcome examples: one described place and one by coordinates, never the place shown last, none about oil and gas", async () => {
  const { pickStarts } = await import("../js/examples.js");
  const EXAMPLES = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url))).examples;
  const places = [...EXAMPLES.local, ...EXAMPLES.regional, ...(EXAMPLES.global || [])];
  const first = pickStarts(EXAMPLES, () => 0), last = pickStarts(EXAMPLES, () => 0.999);
  assert.deepEqual(first, { place: places[0], coordinates: EXAMPLES.coordinates[0] });
  assert.deepEqual(last, { place: places.at(-1), coordinates: EXAMPLES.coordinates.at(-1) });
  // A reload never shows the described place it showed last time, wherever the dice land.
  for (const p of places) for (const r of [0, 0.5, 0.999]) assert.notEqual(pickStarts(EXAMPLES, () => r, p).place, p);
  assert.equal(pickStarts({ local: ["only"] }, () => 0, "only").place, "only"); // unless it is the only one
  assert.deepEqual(pickStarts({}), { place: null, coordinates: null });
  // Each coordinates example holds coordinates that code reads (js/coords.js), so the analyst is handed a position.
  const { coordinateNote } = await import("../js/coords.js");
  for (const e of EXAMPLES.coordinates) assert.ok(coordinateNote(e), e);
  assert.ok(!Object.values(EXAMPLES).flat().some((e) => /oil|gas|platform|block \d|mine|pipeline/i.test(e)));
  // None leaves the analyst asking where (2 Dec: "on the edge of" a town did, five times in six in the logs).
  assert.ok(!places.some((e) => /on the edge of/i.test(e)));
});

// ---- the map rule (CLAUDE.md, "The map engine is behind ws/map.js"; fault 23) ----
await test("MapLibre and Terra Draw are reached only from ws/map.js and the drawing functions of ws/places.js", () => {
  const dir = new URL("../js/ws/", import.meta.url);
  const files = [...readdirSync(dir).filter((n) => n.endsWith(".js")).map((n) => `ws/${n}`), "workspace.js"];
  const src = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), "utf8");
  // The engines themselves: their globals and their vendored modules.
  const ENGINE = /\bmaplibregl\b|\bTerraDraw\w*\b|vendor\/(maplibre-gl|draw)\.js/;
  // The service panel's own small map is a second MapLibre map (decisions.md, "Step 5": left as is, listed there).
  const ENGINE_OK = { "ws/map.js": true, "ws/servicepanel.js": "the service panel's second map (Step 5 inventory)" };
  for (const f of files) if (!ENGINE_OK[f]) assert.ok(!ENGINE.test(src(f)), `${f} reaches MapLibre or Terra Draw; ask ws/map.js in Tobler's terms`);
  assert.ok(!/\bTerraDraw/.test(src("ws/servicepanel.js")), "the service panel may build its own MapLibre map, never reach Terra Draw");
  // Terra Draw through W.draw: ws/map.js (which makes it), ws/state.js (which holds it) and the drawing functions below.
  const DRAWING = new Set(["drawReady", "addShape", "featureOf", "inDraw", "park", "setShapeColour", "setMode", "showHint",
    "startAdjust", "endAdjust", "onSelect", "removePlace", "applyGeometry", "initPlaces"]);
  for (const f of files) {
    if (f === "ws/map.js" || f === "ws/state.js") continue;
    let fn = null;
    src(f).split("\n").forEach((line, i) => {
      const m = line.match(/^(?:export\s+)?(?:async\s+)?(?:function\s+([\w$]+)|const\s+([\w$]+)\s*=)/);
      if (m) fn = m[1] || m[2];
      if (/^\s*\/\//.test(line) || !/\bW\.draw\b/.test(line)) return;
      assert.ok(f === "ws/places.js" && DRAWING.has(fn), `${f}:${i + 1} reaches Terra Draw (W.draw) in ${fn || "top-level code"}; only ws/places.js's drawing functions may`);
    });
  }
});

console.log(`${passed} workspace tests passed`);
