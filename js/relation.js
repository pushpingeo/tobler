// How a feature sits against the site (package B, 26 Nov): a tool, deterministic and generic, no judgement.
//
//   within    wholly on the site (a point on the site's edge counts as on it)
//   crosses   partly on the site: it crosses the edge, or one of its parts is on the site and another isn't
//   covers    the site lies wholly inside it (a zone, a wide designation)
//   adjacent  off the site, within 50 m of its edge (Rob, 26 Nov: the same for every check), touching included
//   outside   off the site, further than that, with its distance
//
// With the overlap: for an area, how much of the site it covers (km² and share of the site's own area, holes taken
// off) and how much of it is on the site; for a line, its length inside; for a multi-part feature, how many parts
// are on the site. And the zone answer: for a check that asks "is the site inside a published zone?", which zones
// the site touches and how much of the site each covers, and all of them together.
//
// How it measures (invariant 2): distances are geodesic (js/nearness.js, via geometryDistanceKm); overlays and areas
// are worked out in a Lambert azimuthal equal-area plane centred on the site (js/siterole.js laea), so areas are true.
// Lengths inside are geodesic: each segment's true length times the share of it that lies inside, found in the plane.
// The edge work runs only for features that touch the site; everything else is a distance. No DOM.
import { shareWords, kmMetric } from "./units.js";
import * as turf from "./vendor/turf.js";
import { laea } from "./siterole.js";
import { geometryDistanceKm } from "./datatools.js";
import * as M from "./measure.js";

export const ADJACENT_KM = 0.05;
export const RELATIONS = ["within", "crosses", "covers", "adjacent", "outside"];

const SLIVER_KM2 = 1e-6; // 1 m²: an overlap smaller than this is a touch, not a crossing (a floor under the band below)
const ON_EDGE_KM = 1e-6; // 1 mm: likewise, for lines and points

// ---- positional accuracy (Rob, 12 Dec 2026; claude/relation-accuracy-design-2026-12-12.md) ------------------------
// Whether a feature is on the site is held to how well both shapes' positions are known. Each source's positional
// accuracy (metres, accuracy_m) is what it states, or Tobler's default for its kind where it states nothing (Rob,
// 12 Dec 2026): a site 2 m (the WGS 84 ensemble's own uncertainty, and every source's floor); a published layer 5 m
// (the consultant's review: council-digitised designations and modelled flood edges are metres out). The two combine as
// √(site² + layer²), rounded up to 0.1 m and never under 1 m. A feature that touches or overlaps the site only within
// that band of the edge (either side) is "on the edge": its relation stays what the geometry says, it carries
// on_edge: { within_m, basis }, and it is neither counted on the site nor cleared (Rob: "A").
// precision_m (a layer's display rule: "within 50 m") is a different question and isn't used here.
export const DEFAULT_ACCURACY_M = 2; // a site's default, and every source's floor
export const LAYER_DEFAULT_ACCURACY_M = 5; // a published layer that states none
const ACC_FLOOR_M = 1;
// A source's positional accuracy: { m, basis }. given: a figure the source or its transformation states (null when
// none); what: words for the record ("the site's transformation", "the layer's binding"); fallback: the default for
// its kind when it states nothing.
export function accuracyOf(given, what, fallback = DEFAULT_ACCURACY_M) {
  return given > 0 ? { m: Math.max(+given, DEFAULT_ACCURACY_M), basis: given >= DEFAULT_ACCURACY_M ? what : `${what}, raised to Tobler's ${DEFAULT_ACCURACY_M} m floor` }
    : { m: fallback, basis: "not stated: Tobler's default" };
}
// A published layer's: its binding's stated figure, else the layer default.
export const layerAccuracy = (given = null) => accuracyOf(given, "the layer's binding", LAYER_DEFAULT_ACCURACY_M);
// A fetched feature's (phase B, 12 Dec 2026): the binding's stated figure, else the layer default (5 m); never better
// than how its positions were reached (the query's geodesy record) where that's worse, nor than the simplification its
// measured shape was fetched at (fault 63: a shape simplified at 90 m doesn't hold a 5 m band).
export function fetchedAccuracy({ binding = null, geodesy = null, feature = null, tolerance_m = 0 } = {}) {
  // The layer's 5 m (how well a boundary was drawn) stays the floor: a better conversion doesn't make the drawing better
  // (Rob, 12 Dec 18:36, after the consultant's review). A conversion only widens it, where it's worse than 5 m (OSTN15's
  // fill, 7 m). A feature outside the applied operation's area of use doesn't take that operation's figure at all.
  const st = feature?.outside_area ? null : geodesy?.accuracy_m;
  const layer = binding > 0 ? layerAccuracy(binding) : layerAccuracy();
  const base = st > layer.m ? accuracyOf(st, `positions ${geodesy.status}`, LAYER_DEFAULT_ACCURACY_M) : layer;
  return tolerance_m > base.m ? { m: tolerance_m, basis: `its shape as simplified for the wide search (${tolerance_m} m)` } : base;
}
// A site's positional accuracy from its origin: a typed grid reference's square, a file's or service's transformation;
// drawn and named sites state nothing.
export function siteAccuracy(origin = {}) {
  // A point where a phone said it was, or a shape built on one (js/devicelocation.js): no better than the phone's own figure.
  if (origin?.device?.accuracy_m > 0) return accuracyOf(origin.device.accuracy_m, "the phone's own estimate of its location");
  if (origin?.grid_square_m > 0) return { m: Math.max(+origin.grid_square_m, DEFAULT_ACCURACY_M), basis: `the grid reference's ${origin.grid_square_m} m square` };
  // An outline fetched from the atlas (phase B): how its positions were reached, as for any fetched layer.
  const og = origin?.outline_detail?.geodesy;
  if (origin?.crs?.accuracy_m == null && og) return og.accuracy_m > 0 ? accuracyOf(og.accuracy_m, `the outline's positions (${og.status})`) : accuracyOf(null, "the outline's positions");
  return accuracyOf(origin?.crs?.accuracy_m ?? null, origin?.document?.accuracy_m > 0 ? "the plan the site was read from" : "the site's transformation");
}
// The band either side of the site's edge: { within_m, basis }.
export function combinedAccuracy(site = accuracyOf(null), layer = layerAccuracy()) {
  const m = Math.max(ACC_FLOOR_M, Math.ceil(Math.hypot(site.m, layer.m) * 10) / 10);
  return { within_m: m, basis: `site ${site.m} m (${site.basis}); layer ${layer.m} m (${layer.basis})` };
}
const F = (geometry) => ({ type: "Feature", properties: {}, geometry });
const geomOf = (x) => (x?.type === "Feature" ? x.geometry : x);
const walk = (g, f) => {
  const w = (c) => (typeof c[0] === "number" ? f(c) : c.map(w));
  return { type: g.type, coordinates: w(g.coordinates) };
};
const isArea = (g) => /Polygon/.test(g?.type || "");
const r6 = (v) => Math.round(v * 1e6) / 1e6;

// The site, prepared once per geometry object: its plane, its projected outline, its area and its edges.
const cache = new WeakMap();
function prepareSite(g) {
  let s = cache.get(g);
  if (s) return s;
  const centre = turf.centroid(F(g)).geometry.coordinates;
  const P = laea(centre);
  const S = walk(g, P);
  const km2 = M.planarAreaKm2(S);
  if (!(km2 > 0)) throw new Error("The site outline has no area.");
  const rings = (S.type === "Polygon" ? [S.coordinates] : S.coordinates).flat();
  const edges = [];
  for (const r of rings) for (let i = 0; i < r.length - 1; i++) {
    const [a, b] = [r[i], r[i + 1]];
    edges.push([a[0], a[1], b[0], b[1], Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
  }
  s = { g, P, S, km2, edges, box: turf.bbox(F(S)) };
  cache.set(g, s);
  return s;
}

// The site shrunk by the band (its part deeper than within_m inside the edge), prepared once per site and band; null when
// nothing of the site is that deep (a strip narrower than twice the band).
const innerCache = new WeakMap();
function innerSite(g, withinM) {
  let m = innerCache.get(g);
  if (!m) innerCache.set(g, (m = new Map()));
  if (m.has(withinM)) return m.get(withinM);
  let inner = null;
  try {
    const b = M.buffer(F(g), -withinM / 1000);
    const ig = b?.geometry;
    if (ig && ig.coordinates?.length && ig.coordinates.flat(3).length >= 8) inner = prepareSite(ig);
  } catch { inner = null; }
  m.set(withinM, inner);
  return inner;
}

// Inside the projected site, even-odd over every ring, so a point in a hole is outside.
function insidePlane(s, x, y) {
  let c = 0;
  for (const e of s.edges) if ((e[1] > y) !== (e[3] > y) && x < ((e[2] - e[0]) * (y - e[1])) / (e[3] - e[1]) + e[0]) c++;
  return c % 2 === 1;
}

// Where along segment a→b (0..1) it crosses the site's edges.
function crossingsOn(s, a, b) {
  const ts = [];
  const x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]), x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const e of s.edges) {
    if (e[6] < x0 || e[4] > x1 || e[7] < y0 || e[5] > y1) continue;
    const ex = e[2] - e[0], ey = e[3] - e[1];
    const d = dx * ey - dy * ex;
    if (Math.abs(d) < 1e-15) continue; // parallel: a line along the edge is judged by the midpoints either side
    const t = ((e[0] - a[0]) * ey - (e[1] - a[1]) * ex) / d;
    const u = ((e[0] - a[0]) * dy - (e[1] - a[1]) * dx) / d;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  }
  return ts;
}

// A line's length (km, geodesic) and how much of it is on the site.
function lineInside(s, coords) {
  let total = 0, inside = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const p = coords[i], q = coords[i + 1];
    const len = M.distanceKm(p, q);
    total += len;
    if (!(len > 0)) continue;
    const a = s.P(p), b = s.P(q);
    const ts = [0, ...crossingsOn(s, a, b).sort((x, y) => x - y), 1];
    for (let k = 0; k < ts.length - 1; k++) {
      const m = (ts[k] + ts[k + 1]) / 2;
      if (ts[k + 1] - ts[k] > 0 && insidePlane(s, a[0] + m * (b[0] - a[0]), a[1] + m * (b[1] - a[1]))) inside += len * (ts[k + 1] - ts[k]);
    }
  }
  return { total, inside };
}

// A projected (Multi)Polygon clipped to a box, ring by ring (Sutherland–Hodgman). A concave ring can come back
// with zero-width runs along the box's sides; the overlay below treats them as nothing, and areas are unaffected.
function clipRing(ring, [x0, y0, x1, y1]) {
  let pts = ring.slice(0, -1);
  const sides = [[(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]]];
  for (const [inside, cut] of sides) {
    if (!pts.length) break;
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i];
      if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); }
      else if (inside(a)) out.push(cut(a, b));
    }
    pts = out;
  }
  return pts.length >= 3 ? [...pts, pts[0]] : null;
}
function clipToBox(g, box) {
  const polys = (g.type === "Polygon" ? [g.coordinates] : g.coordinates)
    .map((p) => { const outer = clipRing(p[0], box); return outer ? [outer, ...p.slice(1).map((r) => clipRing(r, box)).filter(Boolean)] : null; })
    .filter((p) => p && M.planarAreaKm2({ type: "Polygon", coordinates: p }) > 0);
  return !polys.length ? null : polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys };
}

// The overlap of a projected area with the site. The site is first trimmed to the area's box, a little wider (the
// overlap can't lie outside it), so a detailed outline costs only its edges near the feature: on a 4,688-vertex site
// the overlay took about 60 ms a feature untrimmed. The trim narrows only; the overlay itself is exact.
function cutWith(s, polyPlane) {
  const [w, so, e, n] = turf.bbox(F(polyPlane));
  const pad = Math.max(e - w, n - so, 1e-3) * 0.01;
  const [sw, ss, se, sn] = s.box;
  let site = s.S;
  if (w - pad > sw || so - pad > ss || e + pad < se || n + pad < sn) {
    site = clipToBox(s.S, [w - pad, so - pad, e + pad, n + pad]);
    if (!site) return null;
  }
  const cut = turf.intersect(turf.featureCollection([F(site), F(polyPlane)]));
  return cut ? cut.geometry : null;
}
const intersectKm2 = (s, polyPlane) => {
  try { const g = cutWith(s, polyPlane); return g ? M.planarAreaKm2(g) : 0; } catch { return null; }
};

// The parts of a geometry, each a geometry of its own.
const partsOf = (g) => {
  if (g.type === "MultiPolygon") return g.coordinates.map((c) => ({ type: "Polygon", coordinates: c }));
  if (g.type === "MultiLineString") return g.coordinates.map((c) => ({ type: "LineString", coordinates: c }));
  if (g.type === "MultiPoint") return g.coordinates.map((c) => ({ type: "Point", coordinates: c }));
  return [g];
};

const offSite = (base, km, adjacentKm) => ({ ...base, relation: km <= adjacentKm ? "adjacent" : "outside", distance_km: r6(km) });

// site: a (Multi)Polygon geometry or feature in WGS84. feature: any point, line or area geometry or feature.
// Returns { relation, distance_km, site_km2, ... } (see the top of the file), or null for a shape it can't read.
// accuracy (optional): { within_m, basis } from combinedAccuracy. With it, a feature that reaches no deeper than within_m
// inside the edge, or lies no further than within_m outside it, carries on_edge (see the top of the file).
export function relationOf(site, feature, { adjacentKm = ADJACENT_KM, accuracy = null } = {}) {
  const r = relationGeometric(site, feature, { adjacentKm });
  if (!r || !accuracy?.within_m) return r;
  return onEdge(site, feature, r, accuracy) ? { ...r, on_edge: { within_m: accuracy.within_m, basis: accuracy.basis } } : r;
}
// Whether a feature already related to the site lies only within the band either side of its edge.
function onEdge(site, feature, r, accuracy) {
  const bandKm = accuracy.within_m / 1000;
  if (!ON_SITE.has(r.relation)) return r.distance_km != null && r.distance_km <= bandKm;
  const sg = geomOf(site), g = geomOf(feature);
  const inner = innerSite(sg, accuracy.within_m);
  if (!inner) return true; // nothing of the site lies deeper than the band: anything on it is on the edge
  const parts = partsOf(g);
  if (/Point/.test(g.type)) return !parts.some((p) => insidePlane(inner, ...inner.P(p.coordinates)));
  if (/LineString/.test(g.type)) return !parts.some((p) => lineInside(inner, p.coordinates).inside > ON_EDGE_KM);
  if (r.relation === "covers") return false; // the site lies wholly inside it: its deep part too
  return !parts.some((p) => (intersectKm2(inner, walk(p, inner.P)) ?? 1) > SLIVER_KM2);
}
function relationGeometric(site, feature, { adjacentKm = ADJACENT_KM } = {}) {
  const sg = geomOf(site);
  if (!isArea(sg)) throw new Error("How a feature sits against the site needs the site's outline: a point or a line has no inside.");
  const g = geomOf(feature);
  if (!g?.coordinates || !/^(Multi)?(Point|LineString|Polygon)$/.test(g.type)) return null;
  const s = prepareSite(sg);
  const base = { site_km2: r6(s.km2) };
  const multi = /^Multi/.test(g.type);
  const parts = partsOf(g);
  if (multi) base.parts = parts.length;
  const km = geometryDistanceKm(sg, g);
  if (km == null) return null;
  if (km > 0) return offSite({ ...base, ...(multi ? { parts_on_site: 0 } : {}) }, km, adjacentKm);

  // It touches the site: how much of it is on the site.
  if (/Point/.test(g.type)) {
    const on = parts.filter((p) => { const d = geometryDistanceKm(sg, p); return d != null && d <= ON_EDGE_KM; }).length;
    const out = { ...base, distance_km: 0, ...(multi ? { parts_on_site: on } : {}) };
    return { ...out, relation: on === parts.length ? "within" : "crosses" };
  }
  if (/LineString/.test(g.type)) {
    let total = 0, inside = 0, on = 0;
    for (const p of parts) { const l = lineInside(s, p.coordinates); total += l.total; inside += l.inside; if (l.inside > ON_EDGE_KM) on++; }
    // Touching the edge with nothing inside (a line ending on the boundary, or running along it): adjacent at 0 m.
    if (!(inside > ON_EDGE_KM)) return offSite({ ...base, length_km: r6(total), length_inside_km: 0, line_share: 0, ...(multi ? { parts_on_site: 0 } : {}) }, 0, adjacentKm);
    const share = total > 0 ? Math.min(1, inside / total) : 0;
    const out = { ...base, distance_km: 0, length_km: r6(total), length_inside_km: r6(inside), line_share: r6(share), ...(multi ? { parts_on_site: on } : {}) };
    return { ...out, relation: share >= 1 - 1e-6 ? "within" : "crosses" };
  }
  // An area: overlaid in the site's plane.
  let featKm2 = 0, overlap = 0, on = 0;
  for (const p of parts) {
    const pp = walk(p, s.P);
    featKm2 += M.planarAreaKm2(pp);
    const o = intersectKm2(s, pp);
    if (o == null) return null;
    overlap += o;
    if (o > SLIVER_KM2) on++;
  }
  if (!(overlap > SLIVER_KM2)) return offSite({ ...base, overlap_km2: 0, site_share: 0, feature_share: 0, ...(multi ? { parts_on_site: 0 } : {}) }, 0, adjacentKm);
  const siteShare = Math.min(1, overlap / s.km2), featShare = featKm2 > 0 ? Math.min(1, overlap / featKm2) : 0;
  const tol = (a) => Math.max(SLIVER_KM2, a * 1e-6);
  const relation = featKm2 - overlap <= tol(featKm2) ? "within" : s.km2 - overlap <= tol(s.km2) ? "covers" : "crosses";
  return { ...base, relation, distance_km: 0, overlap_km2: r6(overlap), site_share: r6(siteShare), feature_share: r6(featShare), ...(multi ? { parts_on_site: on } : {}) };
}

// The zone answer. zones: [{ id, name, geometry }]. Points and lines aren't zones and are only counted.
// Returns { inside, wholly, site_share (all the zones together, each piece counted once), zones (those touching the
// site, largest share first, each with its relation, overlap and share), nearest (the nearest zone off the site, with
// its distance, or null), not_areas }.
export function zonesAtSite(site, zones = []) {
  const sg = geomOf(site);
  if (!isArea(sg)) throw new Error("The zone answer needs the site's outline: a point or a line has no inside.");
  const s = prepareSite(sg);
  const touching = [], cuts = [];
  let nearest = null, notAreas = 0;
  for (const z of zones) {
    const g = geomOf(z.geometry);
    if (!isArea(g)) { notAreas++; continue; }
    const r = relationOf(sg, g);
    if (!r) continue;
    const label = { ...(z.id != null ? { id: z.id } : {}), ...(z.name ? { name: z.name } : {}) };
    if (r.relation === "adjacent" || r.relation === "outside") {
      if (!nearest || r.distance_km < nearest.distance_km) nearest = { ...label, relation: r.relation, distance_km: r.distance_km };
      continue;
    }
    touching.push({ ...label, relation: r.relation, overlap_km2: r.overlap_km2, site_share: r.site_share });
    try { const cut = cutWith(s, walk(g, s.P)); if (cut) cuts.push(F(cut)); } catch { /* measured singly above */ }
  }
  let together = 0;
  if (cuts.length === 1) together = M.planarAreaKm2(cuts[0].geometry);
  else if (cuts.length > 1) {
    try { together = M.planarAreaKm2(turf.union(turf.featureCollection(cuts))?.geometry); }
    catch { together = Math.max(...touching.map((t) => t.overlap_km2)); } // a union that won't compute: at least the largest
  }
  const share = Math.min(1, together / s.km2);
  touching.sort((a, b) => b.site_share - a.site_share);
  return { inside: touching.length > 0, wholly: touching.length > 0 && s.km2 - together <= Math.max(SLIVER_KM2, s.km2 * 1e-6), site_share: r6(share),
    site_km2: r6(s.km2), zones: touching, nearest, not_areas: notAreas };
}

// ---- for the places that measure features (fetch_features, the OpenStreetMap checks, the offer) ----------------

// precision_m: the layer's, carried with the relation so every reader words a near distance the same way (8 Dec).
// position (phase B, 12 Dec): a feature whose position was reached another way than its layer's (outside the area of
// use of the operation applied to the layer), carried with the relation it qualifies.
const KEEP = ["site_share", "length_inside_km", "parts", "parts_on_site", "precision_m", "on_edge", "position"];
// The relations that put a feature on the site. Adjacent, touching included, isn't on it (Rob, 26 Nov).
export const ON_SITE = new Set(["within", "crosses", "covers"]);
// Just the relation fields of a feature, to copy onto another record (a check's nearest, a card row, the map).
export const relationPart = (f = {}) => Object.fromEntries(["relation", ...KEEP].filter((k) => f[k] != null).map((k) => [k, f[k]]));
// A feature on the edge within positional accuracy isn't on the site (nor cleared: isOnEdge).
export const isOnSite = (f) => (f?.on_edge ? false : f?.relation ? ON_SITE.has(f.relation) : f?.distance_km != null && !(f.distance_km > 0));
export const isOnEdge = (f) => !!f?.on_edge;
// On the site, along its edge or touching it (14 Dec, F93): for what must take in anything that meets the site (a
// topic's map, the pieces whose overlap makes a share, a search area's banding, a risk zone the site may be in), never
// for a count or the words "on the site" (isOnSite). A feature with no relation (a point site) meets it at 0 km.
export const meetsSite = (f) => ON_SITE.has(f?.relation) || (f?.distance_km != null && !(f.distance_km > 0));

// The fields a measured feature carries: relation, and the overlap that goes with it. distKm is the distance the
// caller has already measured, so a feature off the site costs nothing more. {} when the site has no outline (a point:
// its run measures from the point), or when the shape can't be read.
// accuracy (optional): the band from combinedAccuracy; a feature within it either side of the edge carries on_edge.
export function relationFields(site, geometry, distKm = null, { accuracy = null } = {}) {
  const sg = geomOf(site);
  if (!isArea(sg) || !geometry) return {};
  const edge = accuracy?.within_m && distKm != null && distKm > 0 && distKm <= accuracy.within_m / 1000 ? { on_edge: { within_m: accuracy.within_m, basis: accuracy.basis } } : {};
  if (distKm != null && distKm > ADJACENT_KM) return { relation: "outside", ...edge };
  if (distKm != null && distKm > 0) return { relation: "adjacent", ...edge };
  let r;
  try { r = relationOf(sg, geometry, { accuracy }); } catch { return {}; }
  if (!r) return {};
  return Object.fromEntries([["relation", r.relation], ...KEEP.filter((k) => r[k] != null && !(k === "site_share" && !r.site_share) && !(k === "length_inside_km" && !r.length_inside_km)).map((k) => [k, r[k]])]);
}

// One thing in several pieces (a road, a river, patches of homes): its relation as a whole. Pieces of one kind are
// measured together as one multi-part shape; mixed kinds fall back to the pieces one by one.
export function relationFieldsAll(site, geometries, distKm = null, opts = {}) {
  const gs = geometries.filter((g) => g?.coordinates);
  if (gs.length <= 1) return relationFields(site, gs[0], distKm, opts);
  const fam = (g) => g.type.replace(/^Multi/, "");
  const kinds = new Set(gs.map(fam));
  if (kinds.size === 1) {
    const k = [...kinds][0];
    const coords = gs.flatMap((g) => (/^Multi/.test(g.type) ? g.coordinates : [g.coordinates]));
    const out = relationFields(site, { type: `Multi${k}`, coordinates: coords }, distKm, opts);
    // Pieces of one thing aren't "parts" to the person: say how much is on the site, not how many pieces.
    delete out.parts; delete out.parts_on_site;
    return out;
  }
  const each = gs.map((g) => relationFields(site, g, null, opts));
  const on = each.filter((x) => ON_SITE.has(x.relation));
  const edge = each.find((x) => x.on_edge)?.on_edge;
  // On the edge as a whole only when no piece is deeper on the site than the band.
  if (on.length && on.some((x) => !x.on_edge)) return { relation: on.length === each.length && on.every((x) => x.relation === "within") ? "within" : "crosses" };
  if (on.length) return { relation: on.length === each.length && on.every((x) => x.relation === "within") ? "within" : "crosses", on_edge: edge };
  const off = each.some((x) => x.relation === "adjacent") ? { relation: "adjacent" } : each[0] || {};
  return edge ? { ...off, on_edge: edge } : off;
}

// One entity's relation from all its parts (the statement step; step 6's debt: an OpenStreetMap line read the whole
// line's relation, an atlas strand or a designation in parts its head piece's). parts: the entity's features, head
// first, each already measured (relation, distance_km, length_inside_km, site_share, parts, parts_on_site, geometry,
// layer). Within one layer the parts are pieces of the thing: their lengths add up. Across layers they are copies of it
// (one SAC from two publishers, one river in two layers): the longest line is taken, and areas are unioned, never
// summed (zonesAtSite: each piece of the site counted once). Off the site: the head's own fields (it's the nearest).
export function entityRelation(site, parts = []) {
  const head = parts[0] || {};
  if (parts.length < 2) return relationPart(head);
  const on = parts.filter(isOnSite);
  if (!on.length) {
    const edge = parts.find(isOnEdge)?.on_edge;
    return edge ? { ...relationPart(head), on_edge: edge } : relationPart(head);
  }
  const kind = (g) => String(g?.type || "").replace(/^Multi/, "");
  const kinds = new Set(on.map((p) => kind(p.geometry)).filter(Boolean));
  const out = {};
  const allWithin = parts.every((p) => p.relation === "within");
  if (kinds.size === 1 && kinds.has("LineString")) {
    const byLayer = new Map();
    for (const p of on) byLayer.set(p.layer ?? "", (byLayer.get(p.layer ?? "") || 0) + (p.length_inside_km || 0));
    const len = Math.max(...byLayer.values());
    if (len > 0) out.length_inside_km = Math.round(len * 1e6) / 1e6;
    out.relation = allWithin ? "within" : "crosses";
  } else if (kinds.size === 1 && kinds.has("Polygon") && geomOf(site) && isArea(geomOf(site))) {
    let z = null;
    try { z = zonesAtSite(site, on.map((p) => ({ geometry: p.geometry }))); } catch { z = null; }
    const share = z ? z.site_share : Math.max(...on.map((p) => p.site_share || 0));
    if (share) out.site_share = share;
    out.relation = on.some((p) => p.relation === "covers") || z?.wholly ? "covers" : allWithin ? "within" : "crosses";
  } else {
    out.relation = allWithin ? "within" : "crosses";
  }
  // A designation in parts says how many of its own parts are on the site (its head's layer: copies elsewhere aren't
  // parts of it).
  // A line's pieces are pieces, not parts (step 5: "one line in N pieces").
  const same = parts.filter((p) => (p.layer ?? "") === (head.layer ?? ""));
  const n = same.reduce((a, p) => a + (p.parts || 1), 0);
  if (n > 1 && !kinds.has("LineString")) { out.parts = n; out.parts_on_site = same.reduce((a, p) => a + (p.parts_on_site ?? (isOnSite(p) ? 1 : 0)), 0); }
  return out;
}

// The distance of each part of a shape from the site (a parcel in several parts: each part has its own band; Rob,
// 8 Dec). Parts that touch or overlap the site are 0. Null for a shape it can't read.
export function partDistancesKm(site, geometry) {
  const sg = geomOf(site), g = geomOf(geometry);
  if (!isArea(sg) || !g?.coordinates) return null;
  return partsOf(g).map((p) => geometryDistanceKm(sg, p)).filter((d) => d != null).map(r6);
}

// A distance in words, held to what the source supports: under a layer's precision_m it reads "within <precision>"
// (CLAUDE.md: distances to the metre only where the sources support it; every OpenStreetMap layer is 50 m, Rob 8 Dec).
// f: { distance_km, precision_m }. dist formats a distance in the reader's units.
export const heldToPrecision = (f) => !!f?.precision_m && f.distance_km != null && f.distance_km * 1000 < f.precision_m;
// The report's one line on why a near figure reads "within N m" (the consultant, 8 Dec; Rob, 14 Dec, R2): only when the
// run holds a feature nearer than its layer's precision. dist formats a distance in km in the reader's units.
export function precisionNote(features = [], dist = kmMetric) {
  const ms = [...new Set(features.map((f) => f?.properties || f).filter((p) => p?.distance_km > 0 && heldToPrecision(p)).map((p) => p.precision_m))].sort((a, b) => a - b);
  if (!ms.length) return null;
  const list = ms.map((m) => dist(m / 1000));
  return `Distances are measured edge to edge. Where a layer's positions are only good to about ${list.length > 1 ? `${list.slice(0, -1).join(", ")} or ${list.at(-1)}` : list[0]} (OpenStreetMap, for one), anything nearer than that reads "within" that distance rather than a figure; the run keeps the measured distance.`;
}
export function distanceWords(f, dist = kmMetric) {
  return heldToPrecision(f) ? `within ${dist(f.precision_m / 1000)}` : dist(f.distance_km);
}

// Where a feature is, in a few words, for the card, the map, the report and the replies. dist formats a distance in
// the person's units. Null for a feature off the site and not next to it: the caller writes its distance as usual.
export function whereWords(f, dist = kmMetric) {
  // Within the two sources' positional accuracy of the edge (Rob, 12 Dec 2026): not said to be on the site, or off it.
  if (f?.on_edge) return `along the site boundary, within about ${Math.ceil(f.on_edge.within_m - 1e-9)} m`;
  switch (f?.relation) {
    case "within": return "on site";
    case "covers": return "the site lies within it";
    case "crosses": {
      // "Partly" only when some parts are off the site: every part touching it reads as crossing the edge.
      const partly = f.parts > 1 && f.parts_on_site != null && f.parts_on_site < f.parts ? `partly on site (${f.parts_on_site} of ${f.parts} parts)` : "crosses the site's edge";
      if (f.site_share) return `${partly}, ${shareWords(f.site_share)} of the site`;
      if (f.length_inside_km) return `${partly}, ${dist(f.length_inside_km)} of it on site`;
      return partly;
    }
    case "adjacent": return f.distance_km > 0 ? (heldToPrecision(f) ? `${distanceWords(f, dist)} of the site` : `next to the site, ${dist(f.distance_km)}`) : "next to the site (touching its edge)";
    default: return null;
  }
}
