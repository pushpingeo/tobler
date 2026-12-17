// Builds the towns layer for "nearest town" from GeoNames (CC BY 4.0, geonames.org): every populated place of
// 1,000 people or more (cities1000), split into 5° cells so the page loads only the cells round a site.
// Usage: node scripts/build-towns.mjs [folder with cities1000.txt and countryInfo.txt]
// Without the files, they're downloaded from download.geonames.org (the build-towns Action does this; this
// workspace can't reach GeoNames).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { neNamesByIso3 } from "./ne-names.mjs";

const SRC = "https://download.geonames.org/export/dump";
const inDir = process.argv[2] || "/tmp/geonames";
const outDir = "data/ref/towns";
export const CELL = 5; // degrees; js/reference.js reads the same value from index.json

mkdirSync(inDir, { recursive: true });
for (const f of ["cities1000.zip", "countryInfo.txt"]) {
  const plain = f.replace(".zip", ".txt");
  if (existsSync(join(inDir, plain))) continue;
  const r = await fetch(`${SRC}/${f}`);
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  writeFileSync(join(inDir, f), Buffer.from(await r.arrayBuffer()));
  if (f.endsWith(".zip")) execFileSync("unzip", ["-o", join(inDir, f), "-d", inDir], { stdio: "inherit" });
}

// Country names as Natural Earth spells them (the site's own country comes from data/ref/countries.json, and
// summaryLine compares the two), through ISO 3166 alpha-3; GeoNames' own name where Natural Earth has no code.
const ne = JSON.parse(readFileSync("data/ref/countries.json", "utf8"));
// One name per ISO 3166 alpha-3 code: the country itself, not an outlying territory that shares its code (fault 97;
// scripts/ne-names.mjs).
const neByIso3 = neNamesByIso3(ne.features);
const countryName = new Map();
for (const line of readFileSync(join(inDir, "countryInfo.txt"), "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const c = line.split("\t");
  countryName.set(c[0], neByIso3.get(c[1]) || c[4]);
}

// Feature codes left out: sections of a place (a district of a city), and places abandoned, destroyed, historical
// or a religious site. A neighbourhood is not a town; Livingston is, its districts aren't.
const SKIP = new Set(["PPLX", "PPLQ", "PPLW", "PPLH", "PPLCH", "STLMT"]);
const MIN_POP = 1000;

const countries = [];
const cIndex = new Map();
const cells = new Map();
let kept = 0, skipped = 0;
for (const line of readFileSync(join(inDir, "cities1000.txt"), "utf8").split("\n")) {
  if (!line) continue;
  const c = line.split("\t");
  const [name, lat, lon, code, cc, pop] = [c[1], +c[4], +c[5], c[7], c[8], +c[14] || 0];
  if (SKIP.has(code) || pop < MIN_POP || !name || !isFinite(lat) || !isFinite(lon)) { skipped++; continue; }
  const country = countryName.get(cc) || cc;
  if (!cIndex.has(country)) { cIndex.set(country, countries.length); countries.push(country); }
  const key = cellKey(lon, lat);
  if (!cells.has(key)) cells.set(key, []);
  cells.get(key).push([+lon.toFixed(4), +lat.toFixed(4), name, cIndex.get(country), pop]);
  kept++;
}

function cellKey(lon, lat) {
  const x = Math.floor((Math.min(lon, 179.9999) + 180) / CELL), y = Math.floor((Math.min(lat, 89.9999) + 90) / CELL);
  return `${x}_${y}`;
}

if (existsSync(outDir)) for (const f of readdirSync(outDir)) rmSync(join(outDir, f));
mkdirSync(outDir, { recursive: true });
let bytes = 0;
const counts = {};
for (const [key, rows] of [...cells].sort()) {
  rows.sort((a, b) => b[4] - a[4]);
  // Each cell names its own countries, so it never depends on an index from another build.
  const own = [...new Set(rows.map((r) => r[3]))];
  const local = rows.map((r) => [r[0], r[1], r[2], own.indexOf(r[3]), r[4]]);
  const file = join(outDir, `${key}.json`);
  writeFileSync(file, JSON.stringify({ fields: ["lon", "lat", "name", "country", "pop"], countries: own.map((i) => countries[i]), rows: local }));
  bytes += statSync(file).size;
  counts[key] = rows.length;
}
const dumpDate = statSync(join(inDir, "cities1000.txt")).mtime.toISOString().slice(0, 10);
writeFileSync(join(outDir, "index.json"), JSON.stringify({
  source: "GeoNames, cities1000 (geonames.org)",
  licence: "CC BY 4.0",
  attribution: "Town names and populations: GeoNames (geonames.org), CC BY 4.0",
  downloaded: dumpDate,
  min_pop: MIN_POP,
  cell_deg: CELL,
  cells: counts,
}));
writeFileSync(join(outDir, "README.md"), `# Towns

Every populated place of ${MIN_POP.toLocaleString("en-GB")} people or more from GeoNames' cities1000 file
(geonames.org, downloaded ${dumpDate}), licensed CC BY 4.0: credit GeoNames wherever towns are shown. Sections of a
place (PPLX: a district of a city) and abandoned, destroyed or historical places are left out. Built by
\`scripts/build-towns.mjs\` (the build-towns Action), split into ${CELL}° cells (\`<x>_<y>.json\`, x from 180° W, y
from 90° S) so the page loads only the cells round a site; \`index.json\` lists the cells. Each cell holds rows of
[lon, lat, name, country, population], with its own country names spelled as Natural Earth spells them.
Read by \`nearestTowns\` in \`js/reference.js\` for "nearest town" (known fault 5).
`);
console.log(`${kept} towns in ${cells.size} cells, ${(bytes / 1e6).toFixed(1)} MB; ${skipped} left out`);
