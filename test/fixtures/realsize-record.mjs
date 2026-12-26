// A made-up analysis the size of a real one (H36, 26 Dec). The other fixtures are 0.04 to 1.8 MB; analyses of eight real
// UK sites were 3 to 16 MB, about 90% of it shapes, mostly flood polygons, and one site's outline had 1,318 corners. So no
// browser check carried a real load, and a half-minute freeze passed them all. This takes a stored fixture's record and
// gives it a wriggly outline and big wriggly polygons, by arithmetic from a fixed seed: the same record every time, and
// nothing here is a real place's shape.
import { readFileSync } from "node:fs";

const BASE = JSON.parse(readFileSync(new URL("./runs/granary-wind-farm.json", import.meta.url), "utf8"));
const TEETH = 0.08;
const r7 = (v) => Math.round(v * 1e7) / 1e7;
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** A closed ring of n corners round [lon, lat], about `km` across its radius, with bays and headlands at several sizes. */
export function wriggle([lon, lat], km, n, seed) {
  const rnd = seeded(seed);
  const waves = [2, 3, 5, 8, 13, 21, 34, 55].map((k) => ({ k, a: 0.42 / Math.sqrt(k), p: rnd() * 2 * Math.PI }));
  const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 111.2; // a made-up shape's size need only be about right
  const ring = Array.from({ length: n }, (_, i) => {
    const t = 2 * Math.PI * i / n;
    const r = km * Math.max(0.25, 1 + waves.reduce((s, w) => s + w.a * Math.sin(w.k * t + w.p), 0) * 0.6);
    return [r7(lon + r * Math.cos(t) / kx), r7(lat + r * Math.sin(t) / ky)];
  });
  return [...ring, ring[0]];
}

/** The site alone: a lobed outline of `corners` points with small teeth all along it. The teeth are what make its distance
 *  rings slow: a smooth outline with as many corners took about a tenth of the time. All its rings together take about as
 *  long as the real 1,318-corner outline's did (about 3 s in Node, 26 Dec). i moves it, so several sites don't share a shape. */
export function realSizeSite(i = 0, corners = 1300) {
  const lon = -4.0 + i * 0.11, lat = 57.45 + i * 0.03, kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 111.2;
  const ring = Array.from({ length: corners }, (_, n) => {
    const t = 2 * Math.PI * n / corners;
    const r = 2 * (1 + 0.2 * Math.sin(3 * t + 1 + i) + 0.3 * Math.sin(9 * t) + TEETH * ((n * 7919 % 13) / 13 - 0.5));
    return [r7(lon + r * Math.cos(t) / kx), r7(lat + r * Math.sin(t) / ky)];
  });
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } };
}

/** A whole record of about `mb` million characters. placeId and at: the page's site id and when it was made. */
export function realSizeRecord({ i = 0, placeId, id = "R1", at = "2026-12-20T10:00:00.000Z", mb = 10, corners = 1300 } = {}) {
  const rec = structuredClone(BASE.record || BASE);
  const site = realSizeSite(i, corners);
  Object.assign(rec.tobler_run, { id, place_id: placeId, started_at: at, finished_at: at, place_geometry_at_run: JSON.stringify(site.geometry) });
  rec.tobler_run.site.name = `Site ${i + 1}`;
  rec.tobler_run.presentation_crs.axis_units = "metre"; // the stored fixture is from before analyses recorded it, and Figures refuses one without
  let left = mb * 1e6 - JSON.stringify(rec).length;
  const water = [];
  for (const f of rec.features) {
    if (f.properties.role === "site") f.geometry = site.geometry;
    else if (f.properties.theme === "water" && f.geometry?.type === "Polygon") water.push(f);
  }
  // Uneven, as real ones are: a few very big shapes and many middling ones.
  const share = water.map((_, k) => 1 / (k + 3)), all = share.reduce((a, b) => a + b, 0);
  water.forEach((f, k) => {
    const corner = 23.6; // characters a corner takes, as written
    const n = Math.max(40, Math.round(left * share[k] / all / corner));
    f.geometry = { type: "Polygon", coordinates: [wriggle(f.geometry.coordinates[0][0], 0.4 + (k % 7) * 0.25, n, 1000 + 97 * i + k)] };
  });
  return rec;
}
