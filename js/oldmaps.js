// Old map editions over a site (V7, 23 Dec 2026): which editions a run read, and how each is drawn as a still picture in the
// desk study's report. No DOM. Nothing here lists the editions: they come from the record (the check's maps_read, or the
// records' own map, years and tile address), so an edition the lab adds later shows with no change here.
import { boundsOf } from "./arrays.js";

export const OLD_MAPS_CHECK = "ground.gb-land-use";
// Says whose the pictures are and no more: the library hasn't been asked yet, so nothing here says it gave permission (25 Dec).
export const NLS_CREDIT = "Map images: National Library of Scotland, maps.nls.uk";

// "https://…/16/32127/20878.png" → { tile_layer: "https://…/{z}/{x}/{y}.png", tile_z: 16 }. Null when it isn't a tile's address.
export function layerOfTile(url) {
  const m = /^(https:\/\/.+)\/(\d+)\/(\d+)\/(\d+)(\.\w+)$/.exec(String(url || ""));
  return m ? { tile_layer: `${m[1]}/{z}/{x}/{y}${m[5]}`, tile_z: +m[2] } : null;
}
// "1888–1914" as a report says it: "1888 to 1914".
export const yearWords = (from, to) => (from && to && from !== to ? `${from} to ${to}` : String(from || to || ""));

// How much of the area one edition was read for (F127). read: "all", "part" or "none"; no_sheet: the library holds none of
// it here, so there was nothing to read; not_for: the kinds nobody looked for on it. A record from before the service's
// tile counts were kept says only complete or not.
export function readingOf(m = {}) {
  const read = m.tiles_read == null ? (m.complete === false ? "part" : "all") : !m.tiles_read ? "none" : m.tiles_not_checked || m.complete === false ? "part" : "all";
  return { years: yearWords(m.date_from, m.date_to), read, ...(read === "none" && m.tiles_no_map && !m.tiles_not_checked ? { no_sheet: true } : {}), not_for: read === "none" ? [] : m.kinds_not_looked_for || [] };
}

// Every edition read for this run, oldest first: [{ id, from, to, years, tile_layer, tile_z, complete, fids: [rows on it] }].
// tile_layer is null when the run doesn't hold the map's address (an edition read with no record near the site).
export function editionsOf(record) {
  const r = record.tobler_run || {};
  const by = new Map();
  for (const m of (r.checks || []).find((c) => c.id === OLD_MAPS_CHECK)?.maps_read || []) {
    by.set(m.source, { id: m.source, from: m.date_from || null, to: m.date_to || null, tile_layer: m.tile_layer || null, tile_z: m.tile_z ?? null, ...(m.more_tile_layers?.length ? { more_tile_layers: m.more_tile_layers } : {}), complete: m.complete !== false, reading: readingOf(m), fids: [] });
  }
  for (const f of record.features || []) {
    const p = f.properties || {}, d = p.details || {};
    if (p.role !== "evidence" || !d.map || !(d.years || d.map_tile)) continue;
    if (!by.has(d.map)) { const [a, b] = String(d.years || "").split("–").map((x) => +x || null); by.set(d.map, { id: d.map, from: a, to: b || a, tile_layer: null, tile_z: null, complete: true, reading: { read: "all", not_for: [] }, fids: [] }); }
    const e = by.get(d.map);
    if (!e.tile_layer) Object.assign(e, layerOfTile(d.map_tile) || {});
    e.fids.push(p.fid);
    const t = layerOfTile(d.map_tile)?.tile_layer;
    if (t && e.more_tile_layers && !(e.nearest_km <= p.distance_km)) { e.nearest_km = p.distance_km; e.nearest_set = t; }
  }
  // Sets of tiles overlap at a county's edge, where one is blank paper: the set with the past use nearest the site goes on top.
  for (const e of by.values()) if (e.nearest_set) { const all = [e.tile_layer, ...e.more_tile_layers].filter((x) => x !== e.nearest_set); e.tile_layer = all.shift(); e.more_tile_layers = [...all, e.nearest_set]; delete e.nearest_set; delete e.nearest_km; }
  return [...by.values()].map((e) => ({ ...e, years: yearWords(e.from, e.to) })).sort((a, b) => (a.from || 0) - (b.from || 0) || (a.to || 0) - (b.to || 0) || (a.id < b.id ? -1 : 1));
}

// The map style that draws one edition alone, for js/basemapwarp.js, which takes it into the run's grid as it does the
// basemap. The tiles are 256 pixels; beyond the zoom they're known at, the last ones are enlarged.
export function editionStyle(e) {
  const sets = [e.tile_layer, ...(e.more_tile_layers || [])].map((t, i) => [`old${i || ""}`, t]);
  return { version: 8, sources: Object.fromEntries(sets.map(([id, t]) => [id, { type: "raster", tiles: [t], tileSize: 256, minzoom: 0, maxzoom: e.tile_z || 16, attribution: NLS_CREDIT }])),
    layers: [{ id: "paper", type: "background", paint: { "background-color": "#f4f1e6" } }, ...sets.map(([id]) => ({ id, type: "raster", source: id, paint: { "raster-fade-duration": 0 } }))] };
}

// How far round the site a picture shows, in km: enough to see the neighbours, close enough to read the map.
export const PICTURE_KM = 0.125;
// Which of an edition's rows fall in a picture's frame: { inside: [fid], beyond: count }. plan: planSheet's, in millimetres.
export function inPicture(plan, fids) {
  const F = plan.frame, inside = [];
  for (const l of plan.layers) if (l.mm.points.length) { const b = boundsOf(l.mm.points); if (b[0] >= F.x && b[2] <= F.x + F.w && b[1] >= F.y && b[3] <= F.y + F.h) inside.push(l.name); }
  return { inside, beyond: Math.max(0, fids.length - inside.length) };
}
