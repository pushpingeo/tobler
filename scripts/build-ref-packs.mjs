// Reference layers in packs (H16, 15 Dec): a first place on a phone loaded the whole world's countries and coastline
// (about 0.9 MB on the wire), and a first screen anywhere from Panama to the Arctic the whole US state outlines
// (1.0 MB). A pack holds whole features, unchanged, each stored once; its index lists each pack's box. The page asks
// for the features meeting a box (js/reference.js `near`) and loads only the packs that could hold them, getting the
// features back in the whole file's order, so every question it asks of them has the same answer as before.
// The whole files stay: they're the source here, and whole-world questions (a country by name, the fallback map)
// read them.
//   node scripts/build-ref-packs.mjs          (rewrites data/ref/packs/, the places-names packs included)
//   node scripts/build-ref-packs.mjs --check  (exits 1 if the packs don't match the whole files; in npm test)
// Grouping: a feature whose box spans more than BIG degrees has a pack of its own (Russia, Canada, Alaska across the
// date line); the rest are grouped by the cell holding their box's centre. Pack files are named by a hash
// of their contents, so they can be cached for good and never need a version stamp (scripts/stamp.mjs skips them;
// the index is stamped).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as turf from "../js/vendor/turf.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PACKED = ["countries", "coastline", "uk-areas", "nl-areas", "au-areas", "us-areas"];
// Countries and coastline in 10° cells; the region files (councils, provinces, states) in 2°, since a UK site's reach
// meets only a few councils.
const CELL = { countries: 10, coastline: 10 }, REGION_CELL = 2, BIG = 20;

export function packLayer(whole, cell = 10) {
  const { features, ...head } = whole;
  const groups = new Map();
  features.forEach((f, i) => {
    if (!f?.geometry?.coordinates) return; // no shape: nothing any question can meet (1,767 empty coastline records)
    const [w, s, e, n] = turf.bbox(f);
    const key = e - w > BIG || n - s > BIG ? `big-${i}` : `${Math.floor((w + e) / 2 / cell)},${Math.floor((s + n) / 2 / cell)}`;
    if (!groups.has(key)) groups.set(key, { i: [], features: [], bbox: [Infinity, Infinity, -Infinity, -Infinity] });
    const g = groups.get(key);
    g.i.push(i); g.features.push(f);
    g.bbox = [Math.min(g.bbox[0], w), Math.min(g.bbox[1], s), Math.max(g.bbox[2], e), Math.max(g.bbox[3], n)];
  });
  const packs = [...groups.values()].sort((a, b) => a.i[0] - b.i[0]).map((g) => {
    const text = JSON.stringify({ i: g.i, features: g.features });
    return { f: `p-${createHash("sha1").update(text).digest("hex").slice(0, 10)}`, bbox: g.bbox, n: g.i.length, text };
  });
  return { head, count: features.length, packs };
}

function build(layer) {
  const src = readFileSync(join(root, `data/ref/${layer}.json`), "utf8");
  const { head, count, packs } = packLayer(JSON.parse(src), CELL[layer] || REGION_CELL);
  const index = { about: "Packs of whole features from the whole file, by box (scripts/build-ref-packs.mjs).", layer,
    source: `data/ref/${layer}.json`, source_sha1: createHash("sha1").update(src).digest("hex"), count, head,
    packs: packs.map(({ f, bbox, n }) => ({ f, bbox, n })) };
  return { index: JSON.stringify(index), packs };
}

// The world's places by name (H22, 15 Dec): find_place looks for an exact name (gazetteer.js searchNaturalEarth) and
// loaded the whole 447 KB places.json for it. Packs by the first letter of the lower-cased name (the key
// placesNamed() works out from a term, js/reference.js), each holding whole rows in the file's order with their row
// numbers, so the population sort ties as before. A name with no letter (empty) is in no pack: it never matched.
export const nameKey = (s) => Array.from(String(s).toLowerCase())[0];
export function packNames(whole) {
  const groups = new Map();
  const at = Object.fromEntries(whole.fields.map((f, i) => [f, i]));
  whole.rows.forEach((r, i) => {
    const name = r[at.name];
    if (!name) return;
    const k = nameKey(name);
    if (!groups.has(k)) groups.set(k, { i: [], rows: [] });
    groups.get(k).i.push(i); groups.get(k).rows.push(r);
  });
  const packs = [...groups.entries()].sort((a, b) => a[1].i[0] - b[1].i[0]).map(([key, g]) => {
    const text = JSON.stringify({ fields: whole.fields, i: g.i, rows: g.rows });
    return { key, f: `p-${createHash("sha1").update(text).digest("hex").slice(0, 10)}`, n: g.i.length, text };
  });
  return { count: whole.rows.length, packs };
}
function buildNames() {
  const src = readFileSync(join(root, "data/ref/places.json"), "utf8");
  const { count, packs } = packNames(JSON.parse(src));
  const index = { about: "The world's places by the first letter of their lower-cased name (scripts/build-ref-packs.mjs).",
    layer: "places", source: "data/ref/places.json", source_sha1: createHash("sha1").update(src).digest("hex"), count,
    packs: packs.map(({ key, f, n }) => ({ key, f, n })) };
  return { index: JSON.stringify(index), packs };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  let stale = false;
  for (const layer of [...PACKED, "places-names"]) {
    const dir = join(root, "data/ref/packs", layer);
    const { index, packs } = layer === "places-names" ? buildNames() : build(layer);
    if (check) {
      const ok = existsSync(join(dir, "index.json")) && readFileSync(join(dir, "index.json"), "utf8") === index
        && packs.every((p) => existsSync(join(dir, `${p.f}.json`)));
      if (!ok) { console.error(`${layer}: the packs don't match data/ref/${layer}.json: run node scripts/build-ref-packs.mjs`); stale = true; }
      else console.log(`ok ${layer} packs are current (${packs.length})`);
      continue;
    }
    mkdirSync(dir, { recursive: true });
    const keep = new Set(["index.json", ...packs.map((p) => `${p.f}.json`)]);
    for (const old of readdirSync(dir)) if (!keep.has(old)) rmSync(join(dir, old)); // generated files only
    for (const p of packs) writeFileSync(join(dir, `${p.f}.json`), p.text);
    writeFileSync(join(dir, "index.json"), index);
    console.log(`${layer}: ${packs.length} packs`);
  }
  if (stale) process.exit(1);
}
