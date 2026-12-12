// Safari refuses a call with more than about 65,000 arguments (Paisley R1, 5 Dec: Math.min(...ring) on a flood zone
// of 109,709 points threw, and the report's map never drew). Node and Chrome allow more, so this test makes Math.min
// and Math.max refuse the way Safari does, then plans a report map round a ring that size.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { minOf, maxOf, boundsOf } from "../js/arrays.js";
import * as R from "../js/reference.js";
import { presentationCrs, projectorFor } from "../js/presentation.js";
import * as S from "../js/mapsheet.js";
import { offline } from "./epsg-offline.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const SAFARI = 65535;
const real = { min: Math.min, max: Math.max };
const strict = (f) => function (...a) { if (a.length > SAFARI) throw new RangeError("Maximum call stack size exceeded."); return f(...a); };
Math.min = strict(real.min); Math.max = strict(real.max);

await test("minOf, maxOf and boundsOf agree with Math on small lists and take any length", () => {
  assert.equal(minOf([3, -2, 7]), -2);
  assert.equal(maxOf([3, -2, 7]), 7);
  assert.deepEqual(boundsOf([[1, 5], [-3, 2], [4, -1]]), [-3, -1, 4, 5]);
  const big = Array.from({ length: 200000 }, (_, i) => i);
  assert.throws(() => Math.min(...big), RangeError, "the stand-in refuses as Safari does");
  assert.equal(minOf(big), 0);
  assert.equal(maxOf(big), 199999);
});

await test("a report map round a flood zone of 110,000 points is planned (Safari's argument limit in force)", async () => {
  const grids = json("catalogue/grids.json");
  const ref = R.createReference(async (k) => json(`data/ref/${k}.json`));
  const epsg = offline();
  const site = { type: "Feature", properties: { role: "site" }, geometry: { type: "Polygon", coordinates: [[[-1.235, 51.652], [-1.229, 51.652], [-1.229, 51.655], [-1.235, 51.655], [-1.235, 51.652]]] } };
  const pc = await presentationCrs({ feature: site, ref, grids, epsg });
  const P = await projectorFor(pc, { grids, epsg });
  const N = 110000, ring = [];
  for (let i = 0; i < N; i++) { const t = (2 * Math.PI * i) / N; const k = i % 2 ? 1 : 0.6; ring.push([-1.22 + 0.02 * k * Math.cos(t), 51.66 + 0.012 * k * Math.sin(t)]); } // jagged, as a real outline is: simplifying can't thin it
  ring.push(ring[0]);
  const flood = { type: "Feature", properties: { role: "evidence", fid: "w1", name: "Flood zone 3", theme: "water", dataset: "Flood zones", publisher: "Environment Agency", licence: "OGL v3.0", distance_km: 0.3 }, geometry: { type: "Polygon", coordinates: [ring] } };
  const record = { type: "FeatureCollection", features: [site, flood], tobler_run: {
    id: "run-test", skill: { name: "ntr-screening", version: "0.9" }, finished_at: "2026-12-05T05:10:00Z",
    site: { name: "Test", asset_label: "wind farm", area_km2: 0.2 }, presentation_crs: pc,
    reach: { furthest_km: 5, ladder: [0.1, 0.25, 0.5, 1, 2, 5] }, flags: [{ id: "F-01", fids: ["w1"], title: "Flood zones" }], checked: [] } };
  for (const kind of ["around", "site"]) {
    const plan = S.planSheet(S.sheetInputs(record, { kind, printed: "2026-12-05T06:00:00Z" }), P);
    assert.ok(plan.scale > 0, `${kind}: planned`);
    assert.equal(plan.labels.length, 1, `${kind}: F-01 placed on it`);
  }
});

await test("the files that take whole shapes don't spread them into Math.min or Math.max", () => {
  for (const f of ["js/mapsheet.js", "js/sharelog.js", "js/fileimport.js", "js/placetools.js", "js/datatools.js"]) {
    const src = readFileSync(ROOT + f, "utf8");
    const hits = [...src.matchAll(/Math\.(min|max)\(\.\.\.(\w+\.)?(xs|ys|coords|coordinates|ring|pts|points|walkCoords)\b/g)].map((m) => m[0]);
    assert.deepEqual(hits, [], `${f}: use minOf, maxOf or boundsOf from js/arrays.js`);
  }
});

Math.min = real.min; Math.max = real.max;
console.log(`${n} arrays tests passed`);
