// Esri JSON to GeoJSON: the one converter (invariant 15, phase 2, 16 Dec). Tobler's publisher reader
// (js/publisherread.js) and a site taken from a service (js/servicesite.js) both read Esri JSON through it. The rule is
// the atlas's, with its tests' cases (test/publisherread.test.mjs), which fixed the Purbeck Coast MCZ (12 Dec).

// Esri JSON geometry to GeoJSON, coordinates as given (x, y only). Esri's outer rings run clockwise and holes
// anticlockwise (y up); each hole goes in the smallest outer ring holding any of its vertices (a hole's first vertex can
// touch the outer's edge: Purbeck Coast MCZ, 12 Dec); a hole no outer holds is kept as an outer. RFC 7946 winding out.
const ringArea = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[i][0] - r[j][0]) * (r[i][1] + r[j][1]); return s / 2; }; // > 0 clockwise
function pointInRing(p, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const xy2 = (c) => [+c[0], +c[1]];
export function esriToGeoJSON(g) {
  if (!g) return null;
  if (g.x != null && g.y != null) return Number.isFinite(+g.x) && Number.isFinite(+g.y) ? { type: "Point", coordinates: [+g.x, +g.y] } : null;
  if (Array.isArray(g.points)) return { type: "MultiPoint", coordinates: g.points.map(xy2) };
  if (Array.isArray(g.paths)) {
    const p = g.paths.map((a) => a.map(xy2));
    return p.length === 1 ? { type: "LineString", coordinates: p[0] } : { type: "MultiLineString", coordinates: p };
  }
  if (Array.isArray(g.rings)) {
    const rings = g.rings.map((a) => a.map(xy2)).filter((r) => r.length >= 4);
    const outers = [], holes = [];
    for (const r of rings) (ringArea(r) >= 0 ? outers : holes).push(r);
    const polys = outers.map((r) => ({ outer: r, area: Math.abs(ringArea(r)), holes: [] }));
    for (const h of holes) {
      const home = polys.filter((p) => h.some((pt) => pointInRing(pt, p.outer))).sort((a, b) => a.area - b.area)[0];
      if (home) home.holes.push(h); else polys.push({ outer: h.slice().reverse(), area: Math.abs(ringArea(h)), holes: [] });
    }
    const out = polys.map((p) => [p.outer.slice().reverse(), ...p.holes.map((h) => h.slice().reverse())]);
    if (!out.length) return null;
    return out.length === 1 ? { type: "Polygon", coordinates: out[0] } : { type: "MultiPolygon", coordinates: out };
  }
  return null;
}

