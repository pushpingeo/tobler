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
// A ring's box: [west, south, east, north].
const boxOf = (r) => { let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const [x, y] of r) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; } return [w, s, e, n]; };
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
    const polys = outers.map((r) => ({ outer: r, area: Math.abs(ringArea(r)), box: boxOf(r), holes: [] }));
    // Smallest first, so the first ring that holds a hole is its home and the bigger ones aren't tried; a box rules a
    // ring out before its corners are walked (F126, 23 Dec: one shape of 3 million corners, NatureScot's dissolved
    // protected areas, froze the page for over 20 minutes). The shape's own order is untouched.
    const bySize = polys.slice().sort((a, b) => a.area - b.area);
    for (const h of holes) {
      const b = boxOf(h);
      const home = bySize.find((p) => p.box[0] <= b[2] && p.box[2] >= b[0] && p.box[1] <= b[3] && p.box[3] >= b[1]
        && h.some((pt) => pt[0] >= p.box[0] && pt[0] <= p.box[2] && pt[1] >= p.box[1] && pt[1] <= p.box[3] && pointInRing(pt, p.outer)));
      if (home) { home.holes.push(h); continue; }
      const own = { outer: h.slice().reverse(), area: Math.abs(ringArea(h)), box: b, holes: [] };
      polys.push(own);
      const at = bySize.findIndex((p) => p.area > own.area);
      bySize.splice(at < 0 ? bySize.length : at, 0, own);
    }
    const out = polys.map((p) => [p.outer.slice().reverse(), ...p.holes.map((h) => h.slice().reverse())]);
    if (!out.length) return null;
    return out.length === 1 ? { type: "Polygon", coordinates: out[0] } : { type: "MultiPolygon", coordinates: out };
  }
  return null;
}

