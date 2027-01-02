// Deterministic shape operations: the agent and the editing buttons both use these, so the model never
// does geometry in its head. No DOM, so they run in the page and in the tests.
import * as turf from "./vendor/turf.js";
import { plane, areaKm2, lengthKm, distanceKm, bearing, translate, circle } from "./measure.js";
import { kmMetric, areaMetric } from "./units.js";

const clone = (f) => JSON.parse(JSON.stringify(f));

// Coordinates rounded to 7 decimals (about 1 cm), which is what the drawing tools accept.
export function roundCoords(feature, digits = 7) {
  const k = 10 ** digits;
  const r = (c) => (typeof c[0] === "number" ? c.map((v) => Math.round(v * k) / k) : c.map(r));
  const f = clone(feature);
  f.geometry.coordinates = r(f.geometry.coordinates);
  return f;
}
const anchorOf = (f) => turf.centroid(f).geometry.coordinates;

// ---- local projection --------------------------------------------------------------
// Rotating and resizing happen on a flat map centred on the shape (azimuthal equidistant on the WGS 84 ellipsoid,
// js/measure.js), never on longitude/latitude or Web Mercator, so a large shape keeps its true shape and size.
const rad = (d) => (d * Math.PI) / 180;
export const toLocal = (p, centre) => plane(centre, "distance").fwd(p);
export const fromLocal = (xy, centre) => plane(centre, "distance").inv(xy);

// Apply fn([x, y]) -> [x, y] to every vertex, in a local projection centred on `centre`.
function mapLocal(feature, centre, fn) {
  const f = clone(feature);
  const P = plane(centre, "distance");
  const walk = (c) => (typeof c[0] === "number" ? P.inv(fn(P.fwd(c))) : c.map(walk));
  f.geometry.coordinates = walk(f.geometry.coordinates);
  return f;
}

// Rotate about the centroid, clockwise in degrees.
export function rotate(feature, degrees) {
  if (feature.geometry.type === "Point") return clone(feature);
  const t = rad(degrees), cos = Math.cos(t), sin = Math.sin(t);
  return mapLocal(feature, anchorOf(feature), ([x, y]) => [x * cos + y * sin, -x * sin + y * cos]);
}

// Scale lengths by a factor about the centroid (area changes by factor²).
export function scaleBy(feature, factor) {
  if (feature.geometry.type === "Point") return clone(feature);
  return mapLocal(feature, anchorOf(feature), ([x, y]) => [x * factor, y * factor]);
}

// Resize a polygon to a target area (km²), or a line to a target length (km), keeping its shape and centre.
// A second pass corrects the small difference between the flat map and the curved Earth on very large shapes.
export function resizeTo(feature, target) {
  const g = feature.geometry.type;
  const size = /Polygon/.test(g) ? (f) => areaKm2(f) : /LineString/.test(g) ? (f) => lengthKm(f) : null;
  if (!size) throw new Error("A point has no size to change.");
  const power = /Polygon/.test(g) ? 0.5 : 1;
  let f = scaleBy(feature, (target / size(feature)) ** power);
  f = scaleBy(f, (target / size(f)) ** power);
  return f;
}

// Move by a distance (km) along a bearing (degrees from north).
export function move(feature, km, bearingDeg) {
  return translate(clone(feature), km, bearingDeg);
}

// A rectangle of the given width and height (km) centred on a point, sides north–south and east–west
// unless rotated (degrees clockwise). Built on the ground, so it's true to size anywhere.
export function rectangleAround(lonlat, widthKm, heightKm, rotation = 0) {
  const w = widthKm / 2, h = heightKm / 2;
  const P = plane(lonlat, "distance");
  const ring = [[-w, -h], [w, -h], [w, h], [-w, h], [-w, -h]].map(P.inv);
  const r = turf.polygon([ring]);
  return rotation ? rotate(r, rotation) : r;
}

// A square of the given area (km²) centred on a point.
export function squareAround(lonlat, areaKm2, rotation = 0) {
  const side = Math.sqrt(areaKm2);
  return rectangleAround(lonlat, side, side, rotation);
}

// A circle of the given area (km²) or radius (km) around a point.
export function circleAround(lonlat, { areaKm2, radiusKm }) {
  const r = radiusKm ?? Math.sqrt(areaKm2 / Math.PI);
  return circle(lonlat, r, { steps: 96 });
}

// Compares two versions of a shape and says what changed, for the conversation ("rotated 20°, now 3.4 km²").
export function describeChange(before, after) {
  const out = [];
  const g = after.geometry.type;
  const c0 = anchorOf(before), c1 = anchorOf(after);
  const moved = distanceKm(c0, c1);
  if (moved > 0.005) out.push(`moved ${kmMetric(moved)} ${compass(bearing(c0, c1))}`);
  if (g === "Polygon" || g === "MultiPolygon") {
    const a0 = areaKm2(before), a1 = areaKm2(after);
    if (Math.abs(a1 - a0) / a0 > 0.005) out.push(`area ${areaMetric(a0)} → ${areaMetric(a1)}`);
  } else if (g === "LineString" || g === "MultiLineString") {
    const l0 = lengthKm(before), l1 = lengthKm(after);
    if (Math.abs(l1 - l0) / l0 > 0.005) out.push(`length ${kmMetric(l0)} → ${kmMetric(l1)}`);
  }
  const v0 = vertexCount(before), v1 = vertexCount(after);
  if (v1 !== v0) {
    const k = Math.abs(v1 - v0);
    out.push(`${k} ${k > 1 ? "vertices" : "vertex"} ${v1 > v0 ? "added" : "removed"}`);
  }
  else if (!out.length && JSON.stringify(before.geometry) !== JSON.stringify(after.geometry)) out.push("reshaped");
  return out.join(", ");
}

export function vertexCount(f) {
  const g = f.geometry;
  if (g.type === "Point") return 1;
  if (g.type === "LineString") return g.coordinates.length;
  if (g.type === "Polygon") return g.coordinates.reduce((n, r) => n + r.length - 1, 0);
  return JSON.stringify(g.coordinates).split("],[").length;
}

export function compass(b) {
  const pts = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  return pts[Math.round((((b % 360) + 360) % 360) / 45) % 8];
}

// Removes interior rings (holes) from a polygon or multipolygon. Returns the new feature, how many holes, and the area they add.
export function fillHoles(feature) {
  const g = feature.geometry;
  if (!g || !/Polygon/.test(g.type)) return { feature, holes: 0, addedKm2: 0 };
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const holes = polys.reduce((n, p) => n + p.length - 1, 0);
  if (!holes) return { feature, holes: 0, addedKm2: 0 };
  const outer = polys.map((p) => [p[0]]);
  const geometry = g.type === "Polygon" ? { type: "Polygon", coordinates: outer[0] } : { type: "MultiPolygon", coordinates: outer };
  const out = { ...feature, geometry };
  return { feature: out, holes, addedKm2: areaKm2(out) - areaKm2(feature) };
}

// The areas cut out of a shape: how many, and how big together. In words for how a site was made, or null when there are none.
export function cutOuts(feature) {
  const r = fillHoles(feature);
  return { n: r.holes, km2: r.addedKm2, words: r.holes ? `${r.holes} area${r.holes > 1 ? "s" : ""} inside it cut out (${areaMetric(r.addedKm2)})` : null };
}

// Joining shapes drawn edge to edge leaves slivers where their edges don't quite meet. Those narrower than a metre on average are
// closed; a real gap between parcels stays cut out. Width: twice the area over the distance round it.
const SLIVER_M = 1;
export function closeSlivers(feature) {
  const g = feature.geometry;
  if (!/Polygon/.test(g?.type || "")) return { feature, closed: 0 };
  let closed = 0;
  const sliver = (r) => { const thin = (2000 * areaKm2({ type: "Polygon", coordinates: [r] })) / lengthKm(turf.lineString(r)) < SLIVER_M; if (thin) closed++; return thin; };
  const poly = (p) => [p[0], ...p.slice(1).filter((r) => !sliver(r))];
  const coordinates = g.type === "Polygon" ? poly(g.coordinates) : g.coordinates.map(poly);
  return { feature: closed ? { ...feature, geometry: { type: g.type, coordinates } } : feature, closed };
}

// ---- a shape in the drawing tool ---------------------------------------------------
// The tool edits one plain outline: no second part (a field published in pieces, Bonga Main, 18 Nov) and no area cut out. So it holds the
// largest part's outside, and the rest is kept beside it: { outline, holes, extra }. The place, the map, the card and every analysis use the
// whole shape; fromTool puts it back together after an edit.
export function toTool(geometry) {
  const single = { MultiPolygon: "Polygon", MultiLineString: "LineString" }[geometry.type];
  const size = (g) => (g.type === "Polygon" ? areaKm2(g) * 1e6 : lengthKm(turf.feature(g)));
  const parts = single ? geometry.coordinates.map((c) => ({ type: single, coordinates: c })).sort((a, b) => size(b) - size(a)) : [geometry];
  const [main, ...extra] = parts, area = main.type === "Polygon";
  return { outline: area ? { type: "Polygon", coordinates: [main.coordinates[0]] } : main, holes: area ? main.coordinates.slice(1) : [], extra };
}

// The tool moves and turns a shape as it looks on the map (Web Mercator), so that's the plane where "was the whole shape moved?" has an exact
// answer. Nothing is measured here.
const merc = ([lon, lat]) => [rad(lon), Math.asinh(Math.tan(rad(lat)))], unmerc = ([x, y]) => [(x * 180) / Math.PI, (Math.atan(Math.sinh(y)) * 180) / Math.PI];
function wholeMove(before, after) {
  if (before.length !== after.length) return null;
  const A = before.map(merc), B = after.map(merc), mean = (ps) => [0, 1].map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length), a = mean(A), b = mean(B);
  let re = 0, im = 0, n = 0;
  A.forEach(([x, y], i) => { const u = x - a[0], v = y - a[1], p = B[i][0] - b[0], q = B[i][1] - b[1]; re += u * p + v * q; im += u * q - v * p; n += u * u + v * v; });
  if (!(n > 0)) return null;
  re /= n; im /= n;
  const to = ([x, y]) => { const u = x - a[0], v = y - a[1]; return [b[0] + re * u - im * v, b[1] + im * u + re * v]; }, size = Math.sqrt(n / A.length);
  return A.every((p, i) => { const [x, y] = to(p); return Math.hypot(x - B[i][0], y - B[i][1]) < 1e-9 + 1e-5 * size; }) ? (p) => unmerc(to(merc(p))) : null;
}

// The whole shape after the tool changed its outline. Moved or turned as one: what's cut out goes with it. A corner dragged: what's cut out
// stays where it is, so an edge pulled across it takes the overlap off the site. Returns { geometry, tool } (tool: for the next edit), or null
// when nothing of the site would be left.
export function fromTool(tool, outline) {
  const join = (parts) => { const all = [...parts, ...tool.extra.map((g) => g.coordinates)]; return all.length === 1 ? { type: outline.type, coordinates: all[0] } : { type: `Multi${outline.type}`, coordinates: all }; };
  if (outline.type !== "Polygon" || !tool.holes.length) return { geometry: join([outline.coordinates]), tool: { ...tool, outline } };
  const ring = outline.coordinates[0], was = tool.outline.coordinates[0];
  const go = JSON.stringify(ring) === JSON.stringify(was) ? null : wholeMove(was, ring), holes = go ? tool.holes.map((r) => r.map(go)) : tool.holes, next = { ...tool, outline, holes };
  const within = (p, r) => turf.booleanPointInPolygon(p, { type: "Polygon", coordinates: [r] }, { ignoreBoundary: true });
  if (go || holes.every((h) => h.every((p) => within(p, ring)) && !ring.some((p) => within(p, h)))) return { geometry: join([[ring, ...holes]]), tool: next };
  const poly = (r) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [r] } });
  const left = turf.difference(turf.featureCollection([poly(ring), ...holes.map(poly)]))?.geometry;
  return left ? { geometry: join(left.type === "Polygon" ? [left.coordinates] : left.coordinates), tool: next } : null;
}

// Keeps the largest part of a multipolygon (the map editor holds one polygon). Returns what was dropped.
export function largestPart(feature) {
  const g = feature.geometry;
  if (!g || g.type !== "MultiPolygon" || g.coordinates.length < 2) return { feature, dropped: 0, droppedKm2: 0 };
  const parts = g.coordinates.map((c) => ({ c, a: areaKm2({ type: "Polygon", coordinates: c }) })).sort((x, y) => y.a - x.a);
  return { feature: { ...feature, geometry: { type: "Polygon", coordinates: parts[0].c } }, dropped: parts.length - 1, droppedKm2: parts.slice(1).reduce((n, p) => n + p.a, 0) };
}
