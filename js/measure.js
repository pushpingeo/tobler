// The one measurer (12 Dec 2026; design: claude/geodesy-design-2026-12-12.md in the claude.ai project). Every
// distance, bearing, length, area, box and local plane in Tobler is worked out here, on the WGS 84 ellipsoid, with
// Charles Karney's geodesic algorithms (GeographicLib, js/vendor/geodesic.js). Nothing else measures (invariant 2;
// the invariant test I14 refuses Turf's measuring functions and Earth-radius or degree factors anywhere else).
// Positions are WGS 84 longitude and latitude, as stored (invariant 2); getting data there is js/epsgtools.js's job
// (invariant 1). Sizes are in kilometres and km², as the code that calls this has always used.
// A line between two vertices is a geodesic: that's what Karney's lengths and areas assume.
// No DOM, so it runs in the page, the MCP engine, the gate and the tests alike.
import { Geodesic, PolygonArea, Constants } from "./vendor/geodesic.js";
import { planarBuffer } from "./vendor/turf.js";

const G = Geodesic.WGS84;
const WGS84 = Constants.WGS84; // { a: 6378137, f: 1/298.257223563 }
const RAD = Math.PI / 180;
const DIST = Geodesic.DISTANCE | Geodesic.AZIMUTH;

// The one description of how Tobler measures, for method lines, the data pack and the docs. Never typed elsewhere.
export const MEASURE = Object.freeze({
  id: "wgs84-karney",
  ellipsoid: "WGS 84 (a = 6,378,137 m, 1/f = 298.257223563)",
  engine: `GeographicLib ${Constants.version_string} (Karney's geodesic algorithms)`,
  edges: "geodesic",
});
export const METHOD = "measured by Tobler's code along geodesics on the WGS 84 ellipsoid (Karney's algorithms in GeographicLib), "
  + "so a figure is as good as the positions it's measured from";
// The same, as a phrase for method lines ("distances … from the site's edge").
export const DISTANCE_WORDS = "along geodesics on the WGS 84 ellipsoid";
// What a run made before 12 Dec 2026 says about its figures (they were on a sphere of radius 6,371.0088 km).
export const SPHERE_BEFORE = Object.freeze({ id: "sphere-turf", ellipsoid: "a sphere of radius 6,371.0088 km (Turf), before 12 Dec 2026", edges: "great circle" });

// [lon, lat] from a pair, a Point geometry or a Point feature.
export function lonLatOf(p) {
  if (Array.isArray(p)) return p;
  const g = p?.type === "Feature" ? p.geometry : p;
  if (g?.type === "Point") return g.coordinates;
  throw new Error("measure: expected a [lon, lat] pair or a Point");
}

// Distance in km between two positions, along the geodesic.
export function distanceKm(a, b) {
  const [x1, y1] = lonLatOf(a), [x2, y2] = lonLatOf(b);
  return G.Inverse(y1, x1, y2, x2, Geodesic.DISTANCE).s12 / 1000;
}
// Initial bearing from a to b, degrees clockwise from north, −180 to 180 (as Turf's bearing).
export function bearing(a, b) {
  const [x1, y1] = lonLatOf(a), [x2, y2] = lonLatOf(b);
  return G.Inverse(y1, x1, y2, x2, Geodesic.AZIMUTH).azi1;
}
// The position km along the geodesic from a, starting on the given bearing.
export function destination(a, km, bearingDeg) {
  const [x, y] = lonLatOf(a);
  const r = G.Direct(y, x, bearingDeg, km * 1000, Geodesic.LATITUDE | Geodesic.LONGITUDE | Geodesic.LONG_UNROLL);
  return [wrapLon(r.lon2), r.lat2];
}
const wrapLon = (l) => (l >= -180 && l <= 180 ? l : ((((l + 180) % 360) + 360) % 360) - 180);

const geomOf = (f) => (f?.type === "Feature" ? f.geometry : f);
// Length in km of a line or multi-line (each segment a geodesic); a polygon's rings measure their perimeter.
export function lengthKm(f) {
  const g = geomOf(f);
  if (!g) return 0;
  const line = (cs) => { let m = 0; for (let i = 1; i < cs.length; i++) m += G.Inverse(cs[i - 1][1], cs[i - 1][0], cs[i][1], cs[i][0], Geodesic.DISTANCE).s12; return m; };
  switch (g.type) {
    case "LineString": return line(g.coordinates) / 1000;
    case "MultiLineString": case "Polygon": return g.coordinates.reduce((s, c) => s + line(c), 0) / 1000;
    case "MultiPolygon": return g.coordinates.flat().reduce((s, c) => s + line(c), 0) / 1000;
    case "GeometryCollection": return g.geometries.reduce((s, x) => s + lengthKm(x), 0);
    default: return 0;
  }
}

// Area in km² of a polygon or multi-polygon on the ellipsoid, holes subtracted (Karney's polygon area). Points and
// lines have none. Exact for geodesic edges; this is the figure to record (a site's area, a share, a budget).
export function areaKm2(f) {
  const g = geomOf(f);
  if (!g) return 0;
  const ring = (cs) => {
    const p = new PolygonArea.PolygonArea(G, false);
    const n = cs.length > 1 && cs[0][0] === cs[cs.length - 1][0] && cs[0][1] === cs[cs.length - 1][1] ? cs.length - 1 : cs.length;
    if (n < 3) return 0;
    for (let i = 0; i < n; i++) p.AddPoint(cs[i][1], cs[i][0]);
    return Math.abs(p.Compute(false, true).area);
  };
  const poly = (rings) => Math.max(0, ring(rings[0]) - rings.slice(1).reduce((s, r) => s + ring(r), 0));
  switch (g.type) {
    case "Polygon": return poly(g.coordinates) / 1e6;
    case "MultiPolygon": return g.coordinates.reduce((s, r) => s + poly(r), 0) / 1e6;
    case "GeometryCollection": return g.geometries.reduce((s, x) => s + areaKm2(x), 0);
    default: return 0;
  }
}

// A box [w, s, e, n] grown by km on every side, worked out on the ellipsoid from its edges, so nothing within km of
// the box falls outside it anywhere on Earth (the old growers used 111.32 km a degree, short near the equator). A
// box only narrows a search; membership is always a measured distance (invariant 2).
export function boxKm([w, s, e, n], km = 0) {
  if (!(km > 0)) return [w, s, e, n];
  const m = km * 1000;
  const south = Math.max(-90, G.Direct(s, (w + e) / 2, 180, m, Geodesic.LATITUDE).lat2);
  const north = Math.min(90, G.Direct(n, (w + e) / 2, 0, m, Geodesic.LATITUDE).lat2);
  // East and west: the widest a km offset gets in longitude is at the box's latitude furthest from the equator
  // (the parallels there are shortest). Near a pole the box takes every longitude.
  const far = Math.max(Math.abs(s), Math.abs(n));
  if (far + km / 100 >= 89 || north >= 89.9 || south <= -89.9) return [-180, south, 180, north];
  const dLon = widestLon(far, km);
  return [w - dLon, south, e + dLon, north];
}
// The widest longitude a km circle reaches from latitude lat is a little poleward of due east, so take the most over
// azimuths every 2° and allow 0.05% for the step (the sampled peak is within 1.5e-4 of the true one). Kept by latitude
// rounded away from the equator (which only widens it), since the same reach is asked for over and over.
const WIDEST = new Map();
function widestLon(lat, km) {
  const at = Math.ceil(Math.abs(lat) * 10) / 10, key = `${at}|${km}`;
  let d = WIDEST.get(key);
  if (d == null) {
    d = 0;
    for (let az = 0; az <= 180; az += 2) d = Math.max(d, Math.abs(G.Direct(at, 0, az, km * 1000, Geodesic.LONGITUDE).lon2));
    d *= 1.0005;
    if (WIDEST.size > 5000) WIDEST.clear();
    WIDEST.set(key, d);
  }
  return d;
}

// Ellipsoidal helpers for the local planes (Snyder, Map Projections: A Working Manual, 1987, §24 and §3).
const E2 = WGS84.f * (2 - WGS84.f), E = Math.sqrt(E2), A_KM = WGS84.a / 1000;
const qOf = (sp) => (1 - E2) * (sp / (1 - E2 * sp * sp) - (1 / (2 * E)) * Math.log((1 - E * sp) / (1 + E * sp)));
const QP = qOf(1);
const RQ = A_KM * Math.sqrt(QP / 2);
// Latitude (radians) from q, by Snyder's iteration (3-16); converges to 1e-14 in a few steps.
function latFromQ(q) {
  let p = Math.asin(Math.max(-1, Math.min(1, q / 2)));
  for (let i = 0; i < 12; i++) {
    const sp = Math.sin(p), cp = Math.cos(p), w = 1 - E2 * sp * sp;
    if (Math.abs(cp) < 1e-12) break;
    const dp = ((w * w) / (2 * cp)) * (q / (1 - E2) - sp / w + (1 / (2 * E)) * Math.log((1 - E * sp) / (1 + E * sp)));
    p += dp;
    if (Math.abs(dp) < 1e-14) break;
  }
  return p;
}

// A local plane centred on [lon0, lat0], for topology only (intersect, union, nearest pairs, buffers), in km.
// kind "area": Lambert azimuthal equal-area on the ellipsoid (areas in the plane are true areas).
// kind "distance": azimuthal equidistant on the ellipsoid (distances and bearings from the centre are true).
// Good for work within a few hundred km of the centre: a 50 km offset 250 km out is short by about 13 m.
// Returns { fwd([lon, lat]) → [x, y], inv([x, y]) → [lon, lat], kind, centre }.
export function plane([lon0, lat0], kind = "area") {
  if (kind === "distance") {
    return {
      kind, centre: [lon0, lat0],
      fwd: ([lon, lat]) => { const r = G.Inverse(lat0, lon0, lat, lon, DIST); const s = r.s12 / 1000, z = r.azi1 * RAD; return [s * Math.sin(z), s * Math.cos(z)]; },
      inv: ([x, y]) => { const s = Math.hypot(x, y) * 1000; const r = G.Direct(lat0, lon0, Math.atan2(x, y) / RAD, s, Geodesic.LATITUDE | Geodesic.LONGITUDE | Geodesic.LONG_UNROLL); return [wrapLon(r.lon2), r.lat2]; },
    };
  }
  const p1 = lat0 * RAD, l0 = lon0 * RAD;
  const b1 = Math.asin(qOf(Math.sin(p1)) / QP);
  const sb1 = Math.sin(b1), cb1 = Math.cos(b1);
  const m1 = Math.cos(p1) / Math.sqrt(1 - E2 * Math.sin(p1) ** 2);
  const D = Math.abs(cb1) < 1e-12 ? 1 : (A_KM * m1) / (RQ * cb1);
  return {
    kind, centre: [lon0, lat0],
    fwd: ([lon, lat]) => {
      const b = Math.asin(Math.max(-1, Math.min(1, qOf(Math.sin(lat * RAD)) / QP)));
      const sb = Math.sin(b), cb = Math.cos(b), dl = lon * RAD - l0, cdl = Math.cos(dl);
      const B = RQ * Math.sqrt(2 / Math.max(1e-15, 1 + sb1 * sb + cb1 * cb * cdl));
      return [B * D * cb * Math.sin(dl), (B / D) * (cb1 * sb - sb1 * cb * cdl)];
    },
    inv: ([x, y]) => {
      const rho = Math.hypot(x / D, D * y);
      if (rho < 1e-15) return [lon0, lat0];
      const ce = 2 * Math.asin(Math.min(1, rho / (2 * RQ))), sce = Math.sin(ce), cce = Math.cos(ce);
      const q = QP * (cce * sb1 + (D * y * sce * cb1) / rho);
      const lam = l0 + Math.atan2(x * sce, D * rho * cb1 * cce - D * D * y * sb1 * sce);
      return [wrapLon(lam / RAD), latFromQ(q) / RAD];
    },
  };
}

// Area in km² of a polygon already in an "area" plane (shoelace, holes subtracted): the quick figure for a loop over
// many shapes. Agrees with areaKm2 to the plane's accuracy (tested); record areaKm2's figure, not this one.
export function planarAreaKm2(g) {
  const ring = (r) => { let a = 0; for (let i = 0, n = r.length; i < n - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(a / 2); };
  const poly = (rs) => Math.max(0, ring(rs[0]) - rs.slice(1).reduce((s, r) => s + ring(r), 0));
  const x = geomOf(g);
  if (x?.type === "Polygon") return poly(x.coordinates);
  if (x?.type === "MultiPolygon") return x.coordinates.reduce((s, r) => s + poly(r), 0);
  return 0;
}

// Kilometres in a degree at a latitude, on the ellipsoid: { lat: along the meridian, lon: along the parallel }. For
// sizing raster cells, tolerances and search order only; a distance to record is distanceKm.
export function degreeKm(lat) {
  const s = Math.sin(lat * RAD), w = Math.sqrt(1 - E2 * s * s);
  return { lat: ((A_KM * (1 - E2)) / (w * w * w)) * RAD, lon: (A_KM / w) * Math.cos(lat * RAD) * RAD };
}
// A box's sides in km: its width along the middle parallel and its height along a meridian (for limits on how big a
// box may be asked for; never a figure to report).
export function boxSidesKm([w, s, e, n]) {
  return { width: degreeKm((s + n) / 2).lon * (e - w), height: G.Inverse(s, 0, n, 0, Geodesic.DISTANCE).s12 / 1000 };
}

// ---- Shapes made by measuring: buffers, circles, moves, points along and nearest on a line ----

const centreOfBox = (g) => {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c) => { if (typeof c[0] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); };
  if (g.type === "GeometryCollection") g.geometries.forEach((x) => walk(x.coordinates)); else walk(g.coordinates);
  return [(w + e) / 2, (s + n) / 2];
};
const mapCoords = (c, fn) => (typeof c[0] === "number" ? fn(c) : c.map((x) => mapCoords(x, fn)));

// A shape grown by km on every side: buffered in the ellipsoidal equidistant plane centred on the shape's box, so the
// offset is true where the shape is (Turf's buffer did the same on a sphere). steps: segments per quarter circle,
// as Turf. Returns a Polygon or MultiPolygon feature carrying the input's properties, or null for an empty result
// (a feature collection gives a collection, each feature buffered on its own, as Turf).
export function buffer(f, km, { steps = 8 } = {}) {
  if (f?.type === "FeatureCollection") return { type: "FeatureCollection", features: f.features.map((x) => buffer(x, km, { steps })).filter(Boolean) };
  const g = geomOf(f);
  if (!g) return null;
  if (g.type === "GeometryCollection") {
    const parts = g.geometries.map((x) => buffer(x, km, { steps })).filter(Boolean);
    if (!parts.length) return null;
    const polys = parts.flatMap((p) => (p.geometry.type === "Polygon" ? [p.geometry.coordinates] : p.geometry.coordinates));
    return { type: "Feature", properties: f.properties || {}, geometry: { type: "MultiPolygon", coordinates: polys } };
  }
  const P = plane(centreOfBox(g), "distance");
  const out = planarBuffer({ type: g.type, coordinates: mapCoords(g.coordinates, P.fwd) }, km, steps);
  if (!out?.coordinates?.length || Number.isNaN(out.coordinates.flat(3)[0])) return null;
  return { type: "Feature", properties: f.properties || {}, geometry: { type: out.type, coordinates: mapCoords(out.coordinates, P.inv) } };
}

// A circle of radius km about a centre, as a closed Polygon feature of `steps` vertices (each exactly km away).
export function circle(centre, km, { steps = 64, properties = {} } = {}) {
  const c = lonLatOf(centre), ring = [];
  for (let i = 0; i < steps; i++) ring.push(destination(c, km, (-360 * i) / steps));
  ring.push(ring[0]);
  return { type: "Feature", properties, geometry: { type: "Polygon", coordinates: [ring] } };
}

// A shape moved km on a bearing, every vertex along its own geodesic (as Turf's transformTranslate, on the ellipsoid).
export function translate(f, km, bearingDeg) {
  const g = geomOf(f);
  const move = (c) => [...destination(c, km, bearingDeg), ...c.slice(2)];
  const geometry = g.type === "GeometryCollection"
    ? { type: g.type, geometries: g.geometries.map((x) => translate(x, km, bearingDeg).geometry) }
    : { type: g.type, coordinates: mapCoords(g.coordinates, move) };
  return f?.type === "Feature" ? { ...f, geometry } : { type: "Feature", properties: {}, geometry };
}

// The point km along a line from its start, along its geodesic segments; past the end, the end.
export function along(line, km) {
  const cs = geomOf(line).coordinates;
  let left = km * 1000;
  for (let i = 1; i < cs.length; i++) {
    const r = G.Inverse(cs[i - 1][1], cs[i - 1][0], cs[i][1], cs[i][0], DIST);
    if (left <= 0) return cs[i - 1];
    if (left < r.s12) return destination(cs[i - 1], left / 1000, r.azi1);
    left -= r.s12;
  }
  return cs[cs.length - 1];
}

// Lines and rings of a geometry, as coordinate lists (a polygon's rings are its edges).
const linesOf = (g) => {
  switch (g.type) {
    case "LineString": return [g.coordinates];
    case "MultiLineString": case "Polygon": return g.coordinates;
    case "MultiPolygon": return g.coordinates.flat();
    case "GeometryCollection": return g.geometries.flatMap(linesOf);
    default: return [];
  }
};
// The nearest point on a line (or a polygon's edges) to a point, worked out in the equidistant plane centred on the
// point, where distance from the centre is true: { point: [lon, lat], km, index } (index: the segment it's on).
export function nearestOnLine(line, pt) {
  const p = lonLatOf(pt), P = plane(p, "distance");
  let best = { d2: Infinity, xy: null, index: -1 };
  let base = 0;
  for (const cs of linesOf(geomOf(line))) {
    const xy = cs.map(P.fwd);
    if (xy.length === 1) { const d2 = xy[0][0] ** 2 + xy[0][1] ** 2; if (d2 < best.d2) best = { d2, xy: xy[0], index: base }; }
    for (let i = 1; i < xy.length; i++) {
      const [ax, ay] = xy[i - 1], [bx, by] = xy[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const x = ax + t * dx, y = ay + t * dy, d2 = x * x + y * y;
      if (d2 < best.d2) best = { d2, xy: t === 0 ? null : t === 1 ? null : [x, y], at: t === 0 ? cs[i - 1] : t === 1 ? cs[i] : null, index: base + i - 1 };
    }
    base += cs.length;
  }
  if (best.index < 0) return null;
  const point = best.at || P.inv(best.xy);
  return { point, km: distanceKm(p, point), index: best.index };
}
// Distance in km from a point to the nearest part of a line (or a polygon's edges).
export const pointToLineKm = (pt, line) => nearestOnLine(line, pt)?.km ?? Infinity;

// The WGS 84 numbers GeographicLib measures with, for the test that holds them to js/transform.js's ellipsoid().
export const ELLIPSOID = Object.freeze({ a: WGS84.a, f: WGS84.f });
