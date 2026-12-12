// Converts an NTv2 grid file (.gsb) into Tobler's tiles under data/ref/grids/<id>/, read by js/gridfiles.js and
// applied by js/transform.js (ntv2Shift). Built once, by hand, from the publisher's own file; the file's SHA-256 is
// recorded so the tiles can be traced to it.
//   node scripts/build-ostn15-grid.mjs <path to OSTN15_NTv2_OSGBtoETRS.gsb> [id]
// The .gsb comes from Ordnance Survey's OSTN15-NTv2.zip (www.ordnancesurvey.co.uk/documents/resources/OSTN15-NTv2.zip),
// licensed under the BSD licence (© Copyright and database rights Ordnance Survey Limited 2016); the notice and the
// licence travel with the tiles (LICENCE.txt).
//
// NTv2 (Natural Resources Canada's format; IOGP 373-07-2 §4.5.4): 16-byte records (8-character key, 8-byte value),
// an overview header of NUM_OREC records, then per sub-grid NUM_SREC header records and GS_COUNT nodes of four
// float32 (latitude shift, longitude shift, and their accuracies), in arc-seconds with longitude positive WEST. Nodes
// run from the south-east corner: along each row westward, rows northward. Tobler's tiles store [Δlat, Δlon] with
// longitude positive EAST, rows south to north and columns west to east, so nothing downstream sees the file's order.
// Only single-grid files are converted: a file with sub-grids is refused (Tobler's reader doesn't nest them yet).
import { readFile, writeFile, mkdir, readdir, unlink } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const [src, id = "ostn15"] = process.argv.slice(2);
if (!src) { console.error("usage: node scripts/build-ostn15-grid.mjs <file.gsb> [id]"); process.exit(2); }
const buf = await readFile(src);
const sha256 = createHash("sha256").update(buf).digest("hex");
const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

// Endianness from NUM_OREC (11 in every NTv2 file).
const le = dv.getInt32(8, true) === 11;
if (!le && dv.getInt32(8, false) !== 11) throw new Error("Not an NTv2 file: NUM_OREC isn't 11 either way round.");
const key = (o) => String.fromCharCode(...buf.subarray(o, o + 8)).trim();
const int = (o) => dv.getInt32(o + 8, le);
const dbl = (o) => dv.getFloat64(o + 8, le);
const str = (o) => String.fromCharCode(...buf.subarray(o + 8, o + 16)).replace(/\0/g, "").trim();

const header = {};
let o = 0;
const nO = int(0);
for (let i = 0; i < nO; i++, o += 16) {
  const k = key(o);
  header[k] = /^NUM_|GS_COUNT/.test(k) ? int(o) : /^(MAJOR|MINOR)_/.test(k) ? dbl(o) : str(o);
}
if (header.NUM_FILE !== 1) throw new Error(`${header.NUM_FILE} sub-grids: Tobler's reader takes single-grid files only.`);
if (header.GS_TYPE !== "SECONDS") throw new Error(`GS_TYPE ${header.GS_TYPE}: only SECONDS is read.`);
const sub = {};
for (let i = 0; i < header.NUM_SREC; i++, o += 16) {
  const k = key(o);
  sub[k] = k === "GS_COUNT" ? int(o) : /_LAT|_LONG|_INC/.test(k) ? dbl(o) : str(o);
}
const rows = Math.round((sub.N_LAT - sub.S_LAT) / sub.LAT_INC) + 1;
const cols = Math.round((sub.W_LONG - sub.E_LONG) / sub.LONG_INC) + 1;
if (rows * cols !== sub.GS_COUNT) throw new Error(`GS_COUNT ${sub.GS_COUNT} isn't ${rows} rows × ${cols} columns.`);
const nodes = o;

// The grid in Tobler's order: index (row from south) * cols + (column from west); longitude positive east.
const dlat = new Float32Array(rows * cols), dlon = new Float32Array(rows * cols);
for (let r = 0; r < rows; r++) for (let cFromEast = 0; cFromEast < cols; cFromEast++) {
  const at = nodes + (r * cols + cFromEast) * 16;
  const c = cols - 1 - cFromEast;
  dlat[r * cols + c] = dv.getFloat32(at, le);
  dlon[r * cols + c] = -dv.getFloat32(at + 4, le);
}

// Tiles of TR × TC cells, each holding its (TR+1) × (TC+1) nodes so a cell never spans two tiles.
const TR = 60, TC = 60; // 0.5° of latitude by 1° of longitude for OSTN15's 30" × 60" spacing
const DIR = fileURLToPath(new URL(`../data/ref/grids/${id}/`, import.meta.url));
await mkdir(DIR, { recursive: true });
for (const f of await readdir(DIR)) if (/^t-\d+-\d+\.bin$/.test(f)) await unlink(DIR + f);
if (new Uint8Array(new Float32Array([1]).buffer)[3] !== 0x3f) throw new Error("Tiles are written little-endian; this machine isn't.");
const tiles = [];
const tileHash = createHash("sha256"); // over every tile's bytes in key order: the tiles as published
for (let tr = 0; tr * TR < rows - 1; tr++) for (let tc = 0; tc * TC < cols - 1; tc++) {
  const r0 = tr * TR, c0 = tc * TC, nr = Math.min(TR, rows - 1 - r0) + 1, nc = Math.min(TC, cols - 1 - c0) + 1;
  const out = new Float32Array(nr * nc * 2);
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    const g = (r0 + r) * cols + (c0 + c), t = (r * nc + c) * 2;
    out[t] = dlat[g]; out[t + 1] = dlon[g];
  }
  const bytes = new Uint8Array(out.buffer);
  await writeFile(`${DIR}t-${tr}-${tc}.bin`, bytes);
  tileHash.update(`t-${tr}-${tc}.bin\n`).update(bytes);
  tiles.push(`${tr}-${tc}`);
}
const index = {
  about: "An NTv2 grid in Tobler's tiles (scripts/build-ostn15-grid.mjs), read by js/gridfiles.js, applied by js/transform.js. Each tile t-<row>-<col>.bin is little-endian float32 pairs [Δlatitude, Δlongitude] in arc-seconds, longitude positive east, nodes row by row from the south, west to east, with its edge nodes repeated so a cell never spans two tiles. Values are the source file's own, reordered and with the longitude sign flipped; nothing is interpolated or smoothed.",
  id, file: src.split(/[\\/]/).pop(), source_sha256: sha256, tiles_sha256: tileHash.digest("hex"),
  // The same grid in PROJ's distribution (cdn.proj.org), for anyone replicating a result with PROJ.
  proj_grid: id === "ostn15" ? "uk_os_OSTN15_NTv2_OSGBtoETRS.tif" : null,
  model: header.VERSION, from: header.SYSTEM_F, to: header.SYSTEM_T, sub_grid: sub.SUB_NAME, created: sub.CREATED, updated: sub.UPDATED,
  // Limits and spacing in arc-seconds, longitude positive east (the file's E_LONG and W_LONG with their signs flipped).
  south_sec: sub.S_LAT, north_sec: sub.N_LAT, west_sec: -sub.W_LONG, east_sec: -sub.E_LONG, lat_inc_sec: sub.LAT_INC, lon_inc_sec: sub.LONG_INC,
  rows, cols, tile_rows: TR, tile_cols: TC, tiles,
  publisher: "Ordnance Survey", licence: "BSD 2-Clause (Ordnance Survey's OSTN15 terms); see LICENCE.txt",
  attribution: "© Copyright and database rights Ordnance Survey Limited 2016. All rights reserved.",
  source_url: "https://www.ordnancesurvey.co.uk/documents/resources/OSTN15-NTv2.zip",
};
await writeFile(`${DIR}index.json`, JSON.stringify(index, null, 2) + "\n");
console.log(`${index.file}: ${rows} × ${cols} nodes, ${tiles.length} tiles, sha256 ${sha256.slice(0, 16)}…`);
