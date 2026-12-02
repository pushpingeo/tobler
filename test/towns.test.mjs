// Nearest towns from the GeoNames cells (js/reference.js nearestTowns; data/ref/towns from scripts/build-towns.mjs).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import * as R from "../js/reference.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };

// A made-up layer of 5° cells: cell "36_29" is 0–5° E, 55–60° N; "35_29" is 5° W–0°.
const cells = {
  "36_29": { fields: ["lon", "lat", "name", "country", "pop"], countries: ["Testland"], rows: [[4.5, 57.5, "Far East", 0, 5000]] },
  "35_29": { fields: ["lon", "lat", "name", "country", "pop"], countries: ["Westland"], rows: [[-0.1, 57.5, "Just West", 0, 1200], [-4, 57.5, "Big West", 0, 200000]] },
};
const fakeRef = (withIndex = true) => {
  const asked = [];
  const ref = R.createReference(async (n) => {
    asked.push(n);
    if (n === "towns/index") { if (!withIndex) throw new Error("404"); return { cell_deg: 5, cells: { "36_29": 1, "35_29": 2 } }; }
    const k = n.replace("towns/", "");
    if (cells[k]) return cells[k];
    throw new Error(`unexpected ${n}`);
  });
  return { ref, asked };
};

await test("a town just over a cell's edge beats one in the site's own cell", async () => {
  const { ref } = fakeRef();
  const t = await R.nearestTowns(ref, [0.1, 57.5], { n: 1 });
  assert.equal(t[0].name, "Just West");
  assert.equal(t[0].country, "Westland"); // each cell names its own countries
  assert.ok(t[0].km < 13);
});

await test("a far neighbour cell isn't loaded when the site's own cell already has the nearest", async () => {
  const { ref, asked } = fakeRef();
  const t = await R.nearestTowns(ref, [4.4, 57.5], { n: 1 });
  assert.equal(t[0].name, "Far East");
  assert.deepEqual(asked.filter((n) => n !== "towns/index"), ["towns/36_29"]);
});

await test("minPop leaves small places out", async () => {
  const { ref } = fakeRef();
  const t = await R.nearestTowns(ref, [0.1, 57.5], { n: 1, minPop: 100000 });
  assert.equal(t[0].name, "Big West");
});

await test("no towns layer: null, so describe falls back to Natural Earth", async () => {
  const { ref } = fakeRef(false);
  assert.equal(await R.nearestTowns(ref, [0.1, 57.5]), null);
});

// The real layer, once built. Known fault 5's two sites: Almondvale in Livingston, and Scoop Hill, 5 km from Moffat.
if (existsSync(new URL("../data/ref/towns/index.json", import.meta.url))) {
  const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));
  await test("the real layer: Livingston for Almondvale, Moffat for Scoop Hill", async () => {
    const a = await R.nearestTowns(ref, [-3.517, 55.887]);
    assert.equal(a[0].name, "Livingston");
    assert.equal(a[0].country, "United Kingdom"); // Natural Earth's spelling, so summaryLine doesn't add "(United Kingdom)"
    const s = await R.nearestTowns(ref, [-3.36, 55.30]);
    assert.equal(s[0].name, "Moffat");
  });
  await test("describe says where its towns came from", async () => {
    const d = await R.describe(ref, { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [-3.517, 55.887] } });
    assert.match(d.towns_source, /GeoNames/);
    assert.match(R.summaryLine(d), /nearest town Livingston, 1\.8 km/);
  });
}

console.log(`${passed} towns tests passed`);
