// Grid files for gridded datum transformations (NTv2), read from Tobler's tiles under data/ref/grids/<id>/ (built by
// scripts/build-ostn15-grid.mjs from the publisher's own file). I/O only: the maths is ntv2Shift in js/transform.js.
// A grid is loaded tile by tile, only where the data is, so a phone fetches tens of KB, not the whole file.
//   const g = await openGrid("ostn15");   g.load([[lon, lat], ...] or a box [w, s, e, n]);   g.node(row, col)
import { GRIDS } from "./transform.js";
import { stampedUrl } from "./epsgsnapshot.js";

const opened = new Map();

async function readBytes(u) {
  if (u.protocol === "file:") { const { readFile } = await import("node:fs/promises"); const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
  const r = await fetch(u);
  if (!r.ok) throw new Error(`Grid tile ${u.pathname.split("/").pop()} couldn't be read (${r.status}).`);
  return r.arrayBuffer();
}
async function readJson(u) {
  if (u.protocol === "file:") { const { readFile } = await import("node:fs/promises"); return JSON.parse(await readFile(u, "utf8")); }
  const r = await fetch(stampedUrl(u) || u);
  if (!r.ok) throw new Error(`Grid index couldn't be read (${r.status}).`);
  return r.json();
}

// The grid Tobler holds for an EPSG file name (the record's ParamValueFileRef), opened once.
export function gridFor(file) {
  const id = GRIDS[file]?.id;
  if (!id) return Promise.reject(new Error(`Tobler doesn't hold the grid file ${file}.`));
  return openGrid(id);
}

export function openGrid(id, base = new URL(`../data/ref/grids/${id}/`, import.meta.url)) {
  if (opened.has(id)) return opened.get(id);
  const p = (async () => {
    const ix = await readJson(new URL("index.json", base));
    const tiles = new Map(); // "tr-tc" → Float32Array, or a promise while loading
    const known = new Set(ix.tiles);
    const v = ix.source_sha256.slice(0, 8); // tiles change only when the source file does
    const S = ix.south_sec, W = ix.west_sec, dLat = ix.lat_inc_sec, dLon = ix.lon_inc_sec;
    const tileOf = (row, col) => [Math.min(Math.floor(row / ix.tile_rows), Math.floor((ix.rows - 2) / ix.tile_rows)), Math.min(Math.floor(col / ix.tile_cols), Math.floor((ix.cols - 2) / ix.tile_cols))];
    const cellOf = (lon, lat) => [Math.floor((lat * 3600 - S) / dLat), Math.floor((lon * 3600 - W) / dLon)];
    const nodeInModel = (r, c) => (ix.model.rows[r] || []).some(([a, b]) => c >= a && c <= b);
    const cellInModel = (r, c) => r >= 0 && c >= 0 && r < ix.rows - 1 && c < ix.cols - 1
      && nodeInModel(r, c) && nodeInModel(r, c + 1) && nodeInModel(r + 1, c) && nodeInModel(r + 1, c + 1);
    async function loadTile(key) {
      if (!known.has(key)) return;
      if (!tiles.has(key)) {
        const u = new URL(`t-${key}.bin`, base);
        if (u.protocol !== "file:") u.searchParams.set("v", v);
        const pr = readBytes(u).then((b) => { const a = new Float32Array(b); tiles.set(key, a); return a; });
        tiles.set(key, pr);
        pr.catch(() => tiles.delete(key));
      }
      await tiles.get(key);
    }
    return {
      index: ix,
      // Loads every tile a set of points (or a box) and one cell around them need; never the whole grid.
      async load(where) {
        const pts = Array.isArray(where?.[0]) ? where : where?.length === 4 ? [[where[0], where[1]], [where[2], where[3]]] : [];
        if (!pts.length) return [];
        let r0 = Infinity, r1 = -Infinity, c0 = Infinity, c1 = -Infinity;
        for (const [lon, lat] of pts) { const [r, c] = cellOf(lon, lat); r0 = Math.min(r0, r - 1); r1 = Math.max(r1, r + 1); c0 = Math.min(c0, c - 1); c1 = Math.max(c1, c + 1); }
        r0 = Math.max(0, r0); c0 = Math.max(0, c0); r1 = Math.min(ix.rows - 2, r1); c1 = Math.min(ix.cols - 2, c1);
        if (r0 > r1 || c0 > c1) return [];
        const [tr0, tc0] = tileOf(r0, c0), [tr1, tc1] = tileOf(r1, c1);
        const keys = [];
        for (let tr = tr0; tr <= tr1; tr++) for (let tc = tc0; tc <= tc1; tc++) keys.push(`${tr}-${tc}`);
        await Promise.all(keys.map(loadTile));
        return keys;
      },
      // The node at (row from the south, column from the west) as [Δlat, Δlon] arc-seconds (longitude east), read from
      // the tile that holds the cell (row, col) is the south-west corner of; null if that tile isn't loaded.
      cell(row, col) {
        const [tr, tc] = tileOf(row, col);
        const a = tiles.get(`${tr}-${tc}`);
        if (!(a instanceof Float32Array)) return null;
        const nc = Math.min(ix.tile_cols, ix.cols - 1 - tc * ix.tile_cols) + 1;
        const lr = row - tr * ix.tile_rows, lc = col - tc * ix.tile_cols;
        const at = (r, c) => { const i = ((lr + r) * nc + (lc + c)) * 2; return [a[i], a[i + 1]]; };
        return [at(0, 0), at(0, 1), at(1, 0), at(1, 1)]; // SW, SE, NW, NE
      },
      async loadTiles(keys) { await Promise.all(keys.map(loadTile)); },
      // Inside the grid's limits (a point exactly on an edge is inside)?
      covers([lon, lat]) {
        const y = (lat * 3600 - S) / dLat, x = (lon * 3600 - W) / dLon;
        return y >= -1e-9 && y <= ix.rows - 1 + 1e-9 && x >= -1e-9 && x <= ix.cols - 1 + 1e-9;
      },
      loaded: () => [...tiles.keys()].filter((k) => tiles.get(k) instanceof Float32Array),
      // The publisher's own model area inside the grid file (index.model, scripts/build-ostn15-model.mjs), where the
      // file's nodes hold the publisher's values rather than a fill. modelCheck(points) → { outside, of } counting
      // points whose interpolation uses any node outside it (the cell at the edge mixes the two), or null when the
      // grid records no model area. Points are [lon, lat] in the grid's source CRS.
      modelCheck(points) {
        if (!ix.model?.rows) return null;
        let outside = 0;
        for (const [lon, lat] of points) {
          const [r, c] = cellOf(lon, lat);
          // A point on the north or east edge is in the last cell, as ntv2Shift reads it.
          if (!cellInModel(r === ix.rows - 1 ? r - 1 : r, c === ix.cols - 1 ? c - 1 : c)) outside++;
        }
        return { outside, of: points.length };
      },
    };
  })();
  opened.set(id, p);
  p.catch(() => opened.delete(id));
  return p;
}
