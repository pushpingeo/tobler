// Adds OS's own OSTN15 model area to the OSTN15 grid's index (data/ref/grids/ostn15/index.json, "model"), read by
// js/gridfiles.js (inModel) so a position transformed where the grid holds no OS data is flagged (Rob, 12 Dec 2026).
//   node scripts/build-ostn15-model.mjs
//
// Why: OS defines OSTN15 on its own 1 km grid of British National Grid eastings 0–700 km and northings 0–1,250 km.
// The NTv2 file (EPSG:7710) covers 49°–61°N, 9°W–2°E, a larger box; beyond OS's grid its nodes hold a fill. Checked
// 12 Dec 2026 with pyproj 3.8 / PROJ 9.8: at all 122,019 nodes outside OS's grid the fill equals EPSG:1314 (the OSGB36
// Helmert) to 0.00 m (median and p95), while inside, OSTN15 differs from EPSG:1314 by 1.9 m median, 4.5 m p95, 7.1 m
// at most. So there, a position is only as good as the Helmert, not OSTN15's 1 m.
//
// What this writes: per grid row (from the south), the column ranges whose nodes are inside OS's grid, found by
// projecting each node (OSGB36 latitude and longitude, the grid's source CRS) with British National Grid's own
// Transverse Mercator on Airy 1830. A projection on one datum, no datum shift (invariant 1). Rows near 49°50'N cross
// the curved line N = 0 twice, so a row may have two ranges.
import { readFile, writeFile } from "node:fs/promises";
import proj4 from "proj4";

const FILE = new URL("../data/ref/grids/ostn15/index.json", import.meta.url);
const ix = JSON.parse(await readFile(FILE, "utf8"));
const BNG = "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +units=m +no_defs";
const LL = "+proj=longlat +ellps=airy +no_defs";
const toBng = proj4(LL, BNG).forward;
const E_MAX = 700000, N_MAX = 1250000;

const rows = [];
for (let r = 0; r < ix.rows; r++) {
  const lat = (ix.south_sec + r * ix.lat_inc_sec) / 3600;
  const ranges = [];
  let start = null;
  for (let c = 0; c < ix.cols; c++) {
    const lon = (ix.west_sec + c * ix.lon_inc_sec) / 3600;
    const [e, n] = toBng([lon, lat]);
    const inside = e >= 0 && e <= E_MAX && n >= 0 && n <= N_MAX;
    if (inside && start === null) start = c;
    if (!inside && start !== null) { ranges.push([start, c - 1]); start = null; }
  }
  if (start !== null) ranges.push([start, ix.cols - 1]);
  rows.push(ranges);
}

ix.model = {
  name: "Ordnance Survey's OSTN15 grid",
  extent: "British National Grid eastings 0 to 700 km, northings 0 to 1,250 km",
  outside: "The grid file's nodes outside it hold a fill equal to EPSG:1314 (OSGB36 to WGS 84, a Helmert), not OS's OSTN15 model.",
  accuracy_m: 5,
  accuracy_basis: "EPSG:1314 against OSTN15 where both exist: 1.9 m median, 4.5 m at the 95th percentile (Tobler, 12 Dec 2026, pyproj 3.8 / PROJ 9.8). The cell at the edge mixes the two.",
  built_by: "scripts/build-ostn15-model.mjs",
  rows,
};
// Rows on one line: the table is read by code, and stays a few KB.
await writeFile(FILE, JSON.stringify({ ...ix, model: { ...ix.model, rows: "@ROWS@" } }, null, 2).replace('"@ROWS@"', JSON.stringify(rows)) + "\n");
const nodes = rows.reduce((s, rr) => s + rr.reduce((t, [a, b]) => t + b - a + 1, 0), 0);
console.log(`model: ${nodes} of ${ix.rows * ix.cols} nodes inside OS's grid; ${rows.filter((x) => x.length > 1).length} rows with two ranges`);
