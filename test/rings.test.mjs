// The distance rings that are made once and shared (js/rings.js; H36, 26 Dec): each is exactly the shape js/measure.js
// makes for that call, whoever asked first and however often, and no caller changes a shared one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as M from "../js/measure.js";
import { siteRing, ringsKept } from "../js/rings.js";
import { realSizeSite } from "./fixtures/realsize-record.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const f = (type, coordinates, properties = {}) => ({ type: "Feature", properties, geometry: { type, coordinates } });
const frozen = (x) => { if (x && typeof x === "object" && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(frozen); } return x; };

const small = f("Polygon", [[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.98], [-3.6, 55.98], [-3.6, 55.97]]], { name: "Field" });
const SHAPES = {
  "a square": small,
  "a detailed outline": realSizeSite(0, 400),
  "one with a hole": f("Polygon", [[[4, 52], [4.05, 52], [4.05, 52.03], [4, 52.03], [4, 52]], [[4.02, 52.01], [4.02, 52.02], [4.03, 52.02], [4.03, 52.01], [4.02, 52.01]]]),
  "two parts": f("MultiPolygon", [[[[147, -35], [147.02, -35], [147.02, -34.98], [147, -34.98], [147, -35]]], [[[147.05, -35], [147.06, -35], [147.06, -34.99], [147.05, -35]]]]),
  "a point": f("Point", [-97.37, 30.1]),
  "a route": f("LineString", [[-3, 56], [-2.9, 56.05], [-2.8, 56.02]]),
};
const STEPS = [16, 32, 48, 64, 96]; // what the map, the report's maps and the sheets ask for

await test("every shared ring is M.buffer's own shape, corner for corner, first time and after, at every smoothness", () => {
  for (const [name, s] of Object.entries(SHAPES)) for (const km of [0.1, 0.5, 2, 10]) {
    const want = Object.fromEntries(STEPS.map((steps) => [steps, M.buffer(s, km, { steps })]));
    for (const again of [1, 2]) for (const steps of STEPS) assert.deepStrictEqual(siteRing(s, km, { steps }), want[steps], `${name}, ${km} km, ${steps} steps, ask ${again}`);
  }
});

await test("a ring made at one smoothness is never handed to a caller asking for another", () => {
  const corners = STEPS.map((steps) => siteRing(small, 1, { steps }).geometry.coordinates[0].length);
  assert.equal(new Set(corners).size, STEPS.length, corners.join());
});

await test("the second ask makes nothing: the same shape is given, in a feature of the caller's own", () => {
  const a = siteRing(small, 3, { steps: 32 }), b = siteRing(structuredClone(small), 3, { steps: 32 });
  assert.equal(a.geometry, b.geometry);
  assert.notEqual(a, b);
  assert.equal(siteRing({ ...small, properties: { name: "Another" } }, 3, { steps: 32 }).properties.name, "Another");
});

await test("an edited outline gets rings of its own, even one changed in place by a hair", () => {
  const s = structuredClone(small), before = siteRing(s, 1, { steps: 32 });
  s.geometry.coordinates[0][1][0] += 1e-9;
  assert.notEqual(siteRing(s, 1, { steps: 32 }).geometry, before.geometry);
  assert.deepStrictEqual(siteRing(s, 1, { steps: 32 }), M.buffer(s, 1, { steps: 32 }));
});

await test("what's kept is bounded, and a ring dropped is made again the same", () => {
  for (let i = 0; i < 30; i++) for (const km of [1, 2, 3, 4, 5]) siteRing(f("Point", [i, 50]), km, { steps: 16 });
  assert.ok(ringsKept().rings <= 85, JSON.stringify(ringsKept()));
  assert.deepStrictEqual(siteRing(f("Point", [0, 50]), 1, { steps: 16 }), M.buffer(f("Point", [0, 50]), 1, { steps: 16 }));
});

await test("a sheet draws the same from shared rings as from new ones, and changes none of them", async () => {
  const { planSheet, sheetSvg } = await import("../js/mapsheet.js");
  const { projectorFor } = await import("../js/presentation.js");
  const pc = { code: 32630, name: "WGS 84 / UTM zone 30N", axis_units: "metre", base: { code: 4326 }, operation: { kind: "conversion" } };
  const P = await projectorFor(pc, { grids: JSON.parse(read("catalogue/grids.json")) });
  const site = realSizeSite(3, 300), kms = [0.5, 1, 2, 5];
  const inputs = () => ({ site: structuredClone(site), rings_km: kms, extent_km: 5, title: "T", pc, small: [] });
  const first = sheetSvg(planSheet(inputs(), P), { basemap: null });
  for (const km of kms) for (const steps of [64, 96]) frozen(siteRing(site, km, { steps }).geometry); // a change to a shared one throws from here on
  assert.equal(sheetSvg(planSheet(inputs(), P), { basemap: null }), first);
  for (const km of kms) assert.deepStrictEqual(siteRing(site, km, { steps: 96 }), M.buffer(site, km, { steps: 96 }));
});

await test("sheets planned one after another are the ones planSheet gives, in order, with the page free in between", async () => {
  const { planSheet, planSheets } = await import("../js/mapsheet.js");
  const { projectorFor } = await import("../js/presentation.js");
  const pc = { code: 32630, name: "WGS 84 / UTM zone 30N", axis_units: "metre", base: { code: 4326 }, operation: { kind: "conversion" } };
  const P = await projectorFor(pc, { grids: JSON.parse(read("catalogue/grids.json")) });
  const list = [[5, [0.5, 1, 2, 5]], [0, []], [2, [0.5, 1]]].map(([extent_km, rings_km]) => ({ site: realSizeSite(4, 300), rings_km, extent_km, title: `To ${extent_km}`, pc, small: [] }));
  let turns = 0, going = true;
  const tick = () => { turns++; if (going) setTimeout(tick, 0); };
  setTimeout(tick, 0);
  const plans = await planSheets(list, P);
  going = false;
  assert.deepEqual(JSON.parse(JSON.stringify(plans)), JSON.parse(JSON.stringify(list.map((x) => planSheet(x, P)))));
  assert.ok(turns >= 3, `${turns} turns for anything else`);
});

await test("the maps, the report and the sheets ask for rings here, each at its own smoothness, and not from M.buffer", () => {
  const asks = (p) => { const s = read(p); return [...s.matchAll(/(?:siteRing|readyRings)\((?:inputs\.)?(?:site|place),.*?steps: (\w+)/g)].map((m) => +m[1] || +new RegExp(`${m[1]} = (\\d+)`).exec(s)[1]).sort((a, b) => a - b); };
  assert.deepEqual(asks("js/ws/map.js"), [16, 32, 32, 32]);
  assert.deepEqual(asks("js/reportpage.js"), [48]);
  assert.deepEqual(asks("js/mapsheet.js"), [64, 64, 96, 96]);
  for (const p of ["js/ws/map.js", "js/reportpage.js", "js/mapsheet.js"]) assert.ok(!/M\.buffer\((?:site|place),/.test(read(p)), p);
});

console.log(`rings: ${passed} tests passed`);
