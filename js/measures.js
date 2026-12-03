// Measures for the person to read (3 Dec; a user asked for a measure tool, Rob: "not cluttering it up like a classic
// GIS"). Two uses, one set of numbers:
//  - a shape's own measures, shown on the map beside the shape being drawn, adjusted, or last clicked or drawn
//    (js/ws/map.js); nothing to switch on and nothing left on screen once you click elsewhere;
//  - between two things, for the analyst's measure tool (js/placetools.js), drawn as a dimension line.
// True measures only (invariant 2): areas and lengths from turf on the WGS84 geometry, the distance between two shapes
// from js/nearness.js (nearest pair found in a local equal-area plane, then measured geodesically). Never Web Mercator,
// which overstates areas more than threefold at 56°N. No DOM.
import * as turf from "./vendor/turf.js";
import { nearestPair } from "./nearness.js";
import * as U from "./units.js";

const feat = (geometry) => ({ type: "Feature", properties: {}, geometry });
const r6 = (v) => (v == null ? v : Math.round(v * 1e6) / 1e6);

// The rings of an area as lines, holes included (a perimeter is every edge).
function ringsOf(g) {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  return feat({ type: "MultiLineString", coordinates: polys.flat() });
}

// A shape's own measures, unrounded beyond the millimetre, in km and km². `circle`: the shape was drawn with the
// circle tool, so its radius means something. Returns null for a shape with nothing to measure yet (a polygon still
// being started, a single point).
export function shapeMeasure(geometry, { circle = false } = {}) {
  if (!geometry?.coordinates) return null;
  const t = geometry.type;
  if (t === "Polygon" || t === "MultiPolygon") {
    const km2 = turf.area(feat(geometry)) / 1e6;
    const perimeter = turf.length(ringsOf(geometry));
    if (!(km2 > 0)) return perimeter > 0 ? { length_km: r6(perimeter / 2) } : null; // two corners down: a line so far
    const out = { area_km2: r6(km2), perimeter_km: r6(perimeter) };
    if (circle && t === "Polygon") {
      const c = turf.centroid(feat(geometry)).geometry.coordinates;
      out.radius_km = r6(turf.distance(c, geometry.coordinates[0][0]));
    }
    return out;
  }
  if (t === "LineString" || t === "MultiLineString") {
    const km = turf.length(feat(geometry));
    return km > 0 ? { length_km: r6(km) } : null;
  }
  return null;
}

// One line in the person's units: "2.4 ha · perimeter 640 m", "1.2 km", "3.1 ha · radius 100 m".
export function measureText(m, units = U.getUnits()) {
  if (!m) return "";
  if (m.area_km2 != null) {
    return [U.area(m.area_km2, units), m.radius_km != null ? `radius ${U.dist(m.radius_km, units)}` : `perimeter ${U.dist(m.perimeter_km, units)}`].join(" · ");
  }
  return m.length_km != null ? U.dist(m.length_km, units) : "";
}

// Where a shape's label goes: an area's middle (a point on its surface, so a crescent's label isn't in the gap); a
// line's halfway point along its length, as a dimension is labelled (Rob, 3 Dec: at the end it sat under the pointer
// and away from the line's middle). A line in parts: halfway along its longest part.
export function labelAt(geometry) {
  if (!geometry?.coordinates) return null;
  if (/LineString/.test(geometry.type)) {
    const parts = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
    const lens = parts.map((c) => (c.length > 1 ? turf.length(feat({ type: "LineString", coordinates: c })) : 0));
    const i = lens.indexOf(Math.max(...lens));
    if (!(lens[i] > 0)) return parts[i]?.[0] || null;
    return along(parts[i], lens[i] / 2);
  }
  if (/Polygon/.test(geometry.type)) return turf.pointOnFeature(feat(geometry)).geometry.coordinates;
  return null;
}

// The point `km` along a line, on the great circle of the segment it falls in.
function along(coords, km) {
  let left = km;
  for (let i = 1; i < coords.length; i++) {
    const d = turf.distance(coords[i - 1], coords[i]);
    if (left <= d) return d > 0 ? turf.destination(coords[i - 1], left, turf.bearing(coords[i - 1], coords[i])).geometry.coordinates : coords[i - 1];
    left -= d;
  }
  return coords.at(-1);
}

// Between two shapes: the shortest distance, edge to edge (0 when they touch, cross or one holds the other), with the
// two ends of that line so it can be drawn; between two points also the bearing from the first to the second. Each
// shape's own measures come too, so one call answers "how big is it and how far is it from the site". null if the
// two can't be measured here (a shape wider than about 60° of longitude).
export function between(a, b) {
  const pair = nearestPair(a, b);
  if (!pair) return null;
  const out = { distance_km: r6(pair.km) };
  if (pair.km > 0) out.line = [pair.from, pair.to];
  else out.touching = true;
  if (a.type === "Point" && b.type === "Point" && pair.km > 0) {
    out.bearing_deg = Math.round((turf.bearing(a.coordinates, b.coordinates) + 360) % 360);
  }
  return out;
}

// The words on a dimension line: the distance alone.
export const lineText = (m, units = U.getUnits()) => (m?.touching ? "touching" : U.dist(m?.distance_km, units));
