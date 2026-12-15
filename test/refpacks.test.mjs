// Reference layers read in packs give the same answers as the whole files (H16, 15 Dec). The whole-file way is a
// reference whose near() hands back the whole file: exactly what the code read before packs. Both answer the same
// questions over a few thousand points and shapes: the world at random, the four region files' windows, coasts
// (points beside real coastline vertices), borders, small islands the outlines lose, the date line, Canada and Mexico
// beside the US.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as R from "../js/reference.js";
import { regionsNear } from "../js/ukareas.js";
import { nearestBoundaries } from "../js/boundaries.js";
import { packLayer, packNames } from "../scripts/build-ref-packs.mjs";
import { searchNaturalEarth } from "../js/gazetteer.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const fetched = [];
const files = (n) => { fetched.push(n); return read(`data/ref/${n}.json`); };
const packed = R.createReference(async (n) => files(n));
const whole = (() => { const r = R.createReference(async (n) => read(`data/ref/${n}.json`)); return { ...r, near: (n) => r.get(n) }; })();

// A seeded random source, so a failure can be reproduced.
let seed = 15122026;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a, b) => a + (b - a) * rand();
const square = (lon, lat, km = 1) => {
  const d = km / 111 / 2, e = d / Math.max(0.05, Math.cos(lat * Math.PI / 180));
  return turf.polygon([[[lon - e, lat - d], [lon + e, lat - d], [lon + e, lat + d], [lon - e, lat + d], [lon - e, lat - d]]]);
};

const points = [];
const N = Number(process.env.REFPACKS_N || 0.3); // REFPACKS_N=4 for the long run (15 Dec: 5,000-odd points, same answers)
for (let i = 0; i < 150 * N; i++) points.push([between(-180, 180), between(-60, 78)]);
for (const [w, s, e, n, k] of [[-11, 49, 2.5, 61, 300], [3, 50.7, 7.3, 53.6, 150], [112, -44, 154, -10, 300], [-125, 24, -66, 50, 300],
  [-170, 51, -130, 72, 80], [-120, 14, -86, 33, 120], [-100, 42, -60, 60, 150]]) for (let i = 0; i < Math.round(k * N / 4); i++) points.push([between(w, e), between(s, n)]);
const coast = read("data/ref/coastline.json").features.filter((f) => f.geometry);
for (let i = 0; i < 150 * N; i++) {
  const g = coast[Math.floor(rand() * coast.length)].geometry;
  const line = g.type === "LineString" ? g.coordinates : g.coordinates[0];
  const [x, y] = line[Math.floor(rand() * line.length)];
  points.push([x + between(-0.05, 0.05), y + between(-0.05, 0.05)]);
}
const named = [[-3.6, 55.98], [-79.38, 43.65], [-117.04, 32.53], [-5.35, 36.14], [15.6, 78.2], [179.9, -16.6], [-179.9, -16.6],
  [-8.57, 57.81], [-13.69, 57.6], [159.08, -31.55], [-155.5, 19.6], [-81.78, 24.55], [-176.6, 51.88], [4.8, 53.05], [-6.5, 57],
  [-123.1, 49.0], [-97.2, 49.0], [-106.4, 31.75], [-66.98, 44.8], [-67.0, 47.1], [6.1, 50.75], [-2.0, 55.8], [-3.05, 53.4]];
points.push(...named);

let n = 0;
const tp = Date.now();
for (const pt of points) {
  const f = turf.point(pt);
  assert.deepEqual(R.countryAt(await packed.near("countries", [pt[0], pt[1], pt[0], pt[1]]), pt), R.countryAt(await whole.get("countries"), pt), `countryAt ${pt}`);
  assert.equal(await R.coastDistance(packed, pt), R.coastDistanceKm(await whole.get("coastline"), pt), `coast ${pt}`);
  for (const km of N >= 1 ? [0, 5, 50] : [0, 50]) {
    const sq = square(pt[0], pt[1], 0.5 + rand() * 3);
    // On land where the world map says so, as describe() passes it; the island rule's cases are the named points.
    const at = R.countryAt(await whole.get("countries"), pt);
    const onLand = at ? [at.name] : rand() < 0.05 ? ["United Kingdom", "Netherlands", "Australia", "United States of America"] : [];
    assert.deepEqual(await regionsNear((l, box) => (box ? packed.near(l, box) : packed.get(l)), sq, km, { countries: onLand }),
      await regionsNear((l) => whole.get(l), sq, km, { countries: onLand }), `regionsNear ${pt} ${km} km`);
  }
  n++;
}
console.log(`points: ${n} in ${((Date.now() - tp) / 1000).toFixed(1)} s`);

// Whole answers for shapes: describe (countries, the split, land from the finer outlines, the coast) and the nearest
// boundaries.
const t0 = Date.now();
const shapes = [...named, ...points.filter(() => rand() < 0.12)].flatMap((pt) => [turf.point(pt), square(pt[0], pt[1], between(0.3, 40))]);
for (const f of shapes) {
  assert.deepEqual(await R.describe(packed, f), await R.describe(whole, f), `describe ${JSON.stringify(turf.bbox(f))}`);
  if (f.geometry.type !== "Point") {
    const strip = (r) => ({ evidence: r.evidence.map((e) => [e.name, e.distance_km]), checked: r.checked.map((c) => [c.source, c.status]) });
    const now = () => "2026-12-15T00:00:00Z";
    assert.deepEqual(strip(await nearestBoundaries({ ref: packed, site: f, withinKm: 30, sea: false, now })),
      strip(await nearestBoundaries({ ref: whole, site: f, withinKm: 30, sea: false, now })), `boundaries ${JSON.stringify(turf.bbox(f))}`);
  }
}

console.log(`shapes: ${shapes.length} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

// A first place at Linlithgow reads a few packs, not the whole files; the US outlines aren't read for a UK place.
fetched.length = 0;
const fresh = R.createReference(async (name) => files(name));
await R.describe(fresh, square(-3.6, 55.98, 0.4));
assert.ok(!fetched.includes("countries") && !fetched.includes("coastline") && !fetched.includes("places"), `no whole file (${fetched})`);
assert.ok(fetched.filter((f) => f.startsWith("packs/countries/p-")).length <= 6, `few country packs (${fetched})`);

// Packs keep every feature with a shape, once, in order.
for (const layer of ["countries", "coastline", "us-areas"]) {
  const src = read(`data/ref/${layer}.json`);
  const { packs } = packLayer(src);
  const ids = packs.flatMap((p) => JSON.parse(p.text).i).sort((a, b) => a - b);
  assert.deepEqual(ids, src.features.map((f, i) => (f?.geometry?.coordinates ? i : -1)).filter((i) => i >= 0), `${layer}: each shape once`);
}
// The world's places by name (H22): every name in the file, upper-cased, padded, cut short and lengthened, finds the
// same places through placesNamed() as by searching the whole file, and reads one small pack, never places.json.
const allPlaces = await whole.get("places");
const terms = new Set([" ", "", "zzzz no such place", "123"]);
for (const p of allPlaces) if (p.name) for (const t of [p.name, p.name.toUpperCase(), `  ${p.name} `, p.name.slice(0, -1), `${p.name}x`]) terms.add(t);
fetched.length = 0;
const byName = R.createReference(async (name) => files(name));
let found = 0;
for (const t of terms) {
  const a = searchNaturalEarth(await byName.placesNamed(t), t), b = searchNaturalEarth(allPlaces, t);
  assert.deepEqual(a, b, `places named "${t}"`);
  found += a.length;
}
assert.ok(!fetched.includes("places"), "a name search reads packs, not places.json");
{
  const src = read("data/ref/places.json");
  const ids = packNames(src).packs.flatMap((p) => JSON.parse(p.text).i).sort((a, b) => a - b);
  assert.deepEqual(ids, src.rows.map((r, i) => (r[src.fields.indexOf("name")] ? i : -1)).filter((i) => i >= 0), "places: each named row once");
}
// A failed pack read falls back to the whole file.
const broken = R.createReference(async (name) => { if (name.startsWith("packs/places-names")) throw new Error("offline"); return read(`data/ref/${name}.json`); });
assert.deepEqual(searchNaturalEarth(await broken.placesNamed("Linlithgow"), "Linlithgow"), searchNaturalEarth(allPlaces, "Linlithgow"));
console.log(`places by name: ${terms.size} terms, ${found} places found, same as the whole file`);

console.log(`reference packs: ${n} points, ${shapes.length} shapes, same answers as the whole files`);
