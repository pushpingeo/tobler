// Past land uses read from old Ordnance Survey maps of Great Britain: the lab's historical-maps-pollution API
// (pushpingeo/historical-maps-pollution, docs/API.md; brought in 9 Dec 2026). Pure apart from the call it's given, so
// the page (through the Worker, which holds the key), the MCP engine, the gate and the tests share it.
//
// What a record is: a map showed a land use at a place and date. It does not say the ground is contaminated. Most
// positions are where the label was printed (median 80 m from the feature in the lab's Linlithgow check), so the
// binding carries precision_m and the check looks further than the NI one (catalogue/config/checks.json).
//
// call({ bbox }) → the API's answer: { observations, truncated, coverage, credit, caution }.

import * as turf from "./vendor/turf.js";
import * as M from "./measure.js";
import { kindWords } from "./kindwords.js";

// The API's own limit is 10 km a side; tiles a little smaller, so rounding never trips it.
export const TILE_KM = 9.5;
// A box needing more tiles than this isn't asked for: the answer is "not checked" with the reason, never a partial
// count that reads as everything (at the check's 1 km regional reach that's a site about 36 km across).
export const MAX_TILES = 16;

// The box's sides in km (js/measure.js, on the ellipsoid).
export const sidesKm = (bbox) => M.boxSidesKm(bbox);

// The box cut into a grid of tiles no more than TILE_KM a side. Null when it needs more than MAX_TILES.
export function tilesFor(bbox, { tileKm = TILE_KM, maxTiles = MAX_TILES } = {}) {
  const [w, s, e, n] = bbox;
  const { width, height } = sidesKm(bbox);
  const nx = Math.max(1, Math.ceil(width / tileKm)), ny = Math.max(1, Math.ceil(height / tileKm));
  if (nx * ny > maxTiles) return null;
  const dx = (e - w) / nx, dy = (n - s) / ny;
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  const out = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([r5(w + i * dx), r5(s + j * dy), r5(i === nx - 1 ? e : w + (i + 1) * dx), r5(j === ny - 1 ? n : s + (j + 1) * dy)]);
  return out;
}

// The NLS map tile a record falls on, as an address a person can open.
export function tileUrl(o = {}) {
  if (!o.tile_layer || o.tile_z == null || o.tile_x == null || o.tile_y == null) return null;
  const u = String(o.tile_layer).replace("{z}", o.tile_z).replace("{x}", o.tile_x).replace("{y}", o.tile_y);
  return /^https:\/\//.test(u) ? u : null;
}

// Category codes in words, for a record's type ("gas_works" → "gas works").
export const categoryWords = (c) => String(c || "land use").replace(/_/g, " ");

// A record's name: the words printed on the map; for one drawn without any ("(no label)" from the service), what it is.
export const labelOf = (o = {}) => (!o.label || /^\(no label\)/i.test(o.label) ? `Unlabelled ${kindWords(o.category || "land use")}` : o.label);

// The years a map could date from, in words: "1892–1905", or one year.
export const yearsOf = (o = {}) => (o.date_from && o.date_to && o.date_from !== o.date_to ? `${o.date_from}–${o.date_to}` : String(o.date_from || o.date_to || ""));

// One record as a GeoJSON point, its attributes kept for the evidence and the analyst (never its coordinates).
export function toFeature(o) {
  const lon = o?.lon == null || o.lon === "" ? NaN : +o.lon, lat = o?.lat == null || o.lat === "" ? NaN : +o.lat;
  if (!(Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) return null;
  const tile = tileUrl(o);
  return { type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: {
    id: o.id, label: o.label, category: o.category, concern: o.concern, status: o.status, map: o.source, years: yearsOf(o),
    position_of: o.position_of, accuracy_m: o.accuracy_m, identified_by: o.identified_by, reader: o.reader, review: o.review,
    ...(tile ? { map_tile: tile } : {}) } };
}

// Every tile of the box asked, the answers merged (a record on two tiles once). Returns
// { features, sources_read, credit, caution, capped?, partly?, not_checked? }: capped when any tile said truncated
// (the API sorts by concern then distance from the tile's centre, so a truncated tile is a sample: lesson 4); partly
// when some tiles failed; not_checked when every tile failed or the box is too big. A source read carries its map's tile
// address (tile_layer, tile_z) where the service gives it, else from any record of that map in the box, near or far. One map can be several sets of tiles (the English
// 25-inch has one for each county): the others are more_tile_layers.
// complete is false where any tile wasn't read; a tile the library holds no sheet for isn't one (tiles_no_map).
export async function historicMapsIn(call, bbox) {
  const tiles = tilesFor(bbox);
  if (!tiles) return { not_checked: `The area is too large for the historic maps service (more than ${MAX_TILES} calls of ${TILE_KM} km).` };
  const got = await Promise.allSettled(tiles.map((b) => call({ bbox: b })));
  const ok = got.filter((g) => g.status === "fulfilled").map((g) => g.value || {});
  const failed = got.filter((g) => g.status === "rejected").map((g) => String(g.reason?.message || g.reason).slice(0, 120));
  if (!ok.length) return { not_checked: `The historic maps service didn't answer (${failed[0] || "no reply"}).` };
  const byId = new Map(), sources = new Map(), credit = new Set();
  let capped = false, caution = null;
  for (const a of ok) {
    if (a.truncated) capped = true;
    caution = caution || a.caution || null;
    for (const c of a.credit || []) credit.add(c);
    for (const s of a.coverage?.sources_read || []) {
      const was = sources.get(s.source), sum = (k) => (s[k] == null && was?.[k] == null ? {} : { [k]: (was?.[k] || 0) + (s[k] || 0) });
      // A source is read for the whole box only if every tile that read it says so.
      sources.set(s.source, { source: s.source, ...(s.name ? { name: s.name } : {}), ...(s.date_from ? { date_from: s.date_from, date_to: s.date_to } : {}), ...(was?.tile_layer || s.tile_layer ? { tile_layer: was?.tile_layer || s.tile_layer, tile_z: was?.tile_z ?? s.tile_z } : {}), ...(was?.more_tile_layers ? { more_tile_layers: was.more_tile_layers } : {}), extent: s.extent || null, complete: (was ? was.complete : true) && s.complete !== false, tiles: (was?.tiles || 0) + 1,
        // What it wasn't read for, and how much of the area was read (F127): "none" from it means nothing for those kinds,
        // nor where no tile was read. Left out where the service doesn't say.
        ...sum("tiles_read"), ...sum("tiles_no_map"), ...sum("tiles_not_checked"),
        ...(s.kinds_not_looked_for || was?.kinds_not_looked_for ? { kinds_not_looked_for: [...new Set([...(was?.kinds_not_looked_for || []), ...(s.kinds_not_looked_for || [])])].sort() } : {}) });
    }
    for (const o of a.observations || []) { const s = sources.get(o.source); if (s && !s.tile_layer && o.tile_layer) { s.tile_layer = o.tile_layer; s.tile_z = o.tile_z; } else if (s && o.tile_layer && o.tile_layer !== s.tile_layer && !s.more_tile_layers?.includes(o.tile_layer)) (s.more_tile_layers ||= []).push(o.tile_layer); const k = o.id ?? `${o.lat},${o.lon},${o.label}`; if (!byId.has(k)) byId.set(k, o); }
  }
  // An edition one part of the area doesn't mention wasn't looked at there.
  for (const s of sources.values()) if (s.tiles < ok.length) s.complete = false;
  const features = [...byId.values()].map(toFeature).filter(Boolean);
  return { features, sources_read: [...sources.values()], credit: [...credit], caution,
    ...(capped ? { capped: "The historic maps service returned its 2,000-record limit for part of the area, so there may be more." } : {}),
    ...(failed.length ? { partly: `${failed.length} of ${tiles.length} parts of the area weren't checked (${failed[0]}).` } : {}) };
}

// The box to ask for: the site grown by the reach.
export const boxAround = (feature, km) => turf.bbox(M.buffer(feature, Math.max(km, 0.05), { steps: 8 })).map((v) => Math.round(v * 1e5) / 1e5);
