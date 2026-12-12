// Coordinate reference tools, read from the EPSG Geodetic Parameter Dataset (IOGP) through the Worker's /epsg route.
// The method is in skills/coordinate-reference/SKILL.md; these tools do the lookups and the choosing in code, so the
// analyst never picks a transformation from memory. EPSG is evergreen: nothing here is a copied table.
//
// host.epsg({ path, query }) → parsed JSON (or text for exports). host.transformationChoice() → "choose" | "ask".
// locate(ref) → [lon, lat] for a candidate id, place name or "lon,lat".

import { canApply, METHODS, applyTransformation, readParameters, unitCodes, ellipsoidFromRecord, shiftMetres, gridHeld as heldGridFile } from "./transform.js";
import { pinnedEpsg, loadPractice, servedFrom } from "./epsgsnapshot.js";
import * as M from "./measure.js";
import { gridFor } from "./gridfiles.js";

export const ASK_ABOVE_M = 25; // "choose for me" still asks when the best option is worse than this (skill, section 4)
const MAX_POINTS = 200;
// Grid tiles loaded around a site for its outputs: a sheet at the furthest reach (50 km) with its frame's margin and
// aspect reaches about 80 km from the site; 100 km covers it (geodesist's review, 12 Dec).
const OUTPUT_REACH_KM = 100;
// R1 for Helmert methods (geodesist's review, 12 Dec): they change smoothly beyond their approximate areas of use, so
// vertices up to this far outside are applied and recorded (Tobler's practice; EPSG claims nothing outside an area);
// further out, the person is asked. Less for a small area (helmertMarginKm). Grid methods have no margin.
export const HELMERT_MARGIN_KM = 10;
// EPSG writes 999 for an accuracy that isn't known; it's never 999 m.
export const accuracyOf = (a) => (typeof a === "number" && Number.isFinite(a) && a < 999 ? a : null);
// One owner for "can Tobler apply this operation": its method is one js/transform.js knows, and a grid method only
// with a grid file Tobler holds.
const gridFileOf = (d) => (d.ParameterValues || []).find((p) => p.ParamValueFileRef)?.ParamValueFileRef || null;
export const canApplyRecord = (d) => canApply(d.Method?.Code) && (gridFileOf(d) ? heldGridFile(gridFileOf(d)) : !METHODS[+d.Method?.Code]?.grid);

export const EPSG_TOOL_DEFS = [
  {
    name: "crs_lookup",
    description: "Look up a coordinate reference system in the EPSG registry: by code (e.g. 27700, 'EPSG:4230') or by words (e.g. 'ED50 UTM 31', 'Nigeria Minna'). Returns its name, kind (geographic, projected…), base geographic CRS and datum, axes and units, area of use with its bounding box, and whether it's deprecated (and what replaces it). Use it before trusting a CRS you were told or guessed. Load the coordinate-reference skill first.",
    input_schema: {
      type: "object",
      properties: {
        code: { type: "string", description: "An EPSG code, e.g. '27700' or 'EPSG:23031'" },
        search: { type: "string", description: "Words to search for when there's no code, e.g. 'ED50 UTM zone 31'" },
      },
    },
  },
  {
    name: "transformation_options",
    description: "Which datum transformation to use between two CRSs at a given place, from the EPSG registry, chosen in code. Keeps only transformations whose area of use contains the place (its outline, not just its name), drops deprecated ones, and ranks by stated accuracy, then by smaller area. Returns the options, the recommended one, whether it can be applied here, and, depending on the person's setting, either the one chosen for them or a note that they want to be asked. Projected CRSs are resolved to their base geographic CRS. Load the coordinate-reference skill first and follow its section 4.",
    input_schema: {
      type: "object",
      properties: {
        source: { type: "string", description: "EPSG code of the CRS the data is in, e.g. '27700' or '4230'" },
        target: { type: "string", description: "EPSG code to change to; usually '4326' (WGS 84)" },
        at: { type: "string", description: "Where: a candidate id or place from this conversation, or coordinates (read like typed coordinates). For a town or area not yet found, call find_place first and pass its candidate id." },
      },
      required: ["source", "at"],
    },
  },
  {
    name: "transform",
    description: "Apply a datum transformation to coordinates, in code, from the EPSG record's own parameters (geocentric translations, Position Vector, Coordinate Frame, Molodensky). Use the operation transformation_options chose, or one of its options the person picked; any other code is refused. Gives the transformed latitude and longitude, how far each point moved, whether it lies inside the operation's area of use, and the operation code, stated accuracy and EPSG dataset version to record. Coordinates are latitude and longitude in degrees in the source CRS: pass the coordinates the person typed as `at` (their candidate id from find_place), or as numbers in `points` copied exactly as given. Grid-based transformations (OSTN15, NTv2, NADCON) can't be applied here.",
    input_schema: {
      type: "object",
      properties: {
        operation: { type: "string", description: "EPSG code of the transformation, e.g. '1311'" },
        source: { type: "string", description: "EPSG code of the geographic CRS the coordinates are in, e.g. '4230' (ED50)" },
        target: { type: "string", description: "EPSG code to change to; usually '4326' (WGS 84)" },
        at: { type: "string", description: "Candidate id of coordinates the person typed (from find_place), read as being in the source CRS" },
        points: { type: "array", description: "Or: points as [latitude, longitude] or [latitude, longitude, ellipsoidal height in m], in degrees, exactly as given", items: { type: "array", items: { type: "number" } } },
      },
      required: ["operation", "source"],
    },
  },
];

const codeOf = (v) => {
  const m = String(v ?? "").trim().match(/^(?:epsg\s*:\s*)?(\d{3,6})$/i);
  return m ? +m[1] : null;
};

// Ray casting on a GeoJSON Polygon or MultiPolygon in degrees; holes respected. Good enough for "is the site inside".
export function pointInGeoJSON([x, y], g) {
  const inRing = (ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const inPoly = (rings) => inRing(rings[0]) && !rings.slice(1).some(inRing);
  if (g?.type === "Polygon") return inPoly(g.coordinates);
  if (g?.type === "MultiPolygon") return g.coordinates.some(inPoly);
  if (g?.type === "GeometryCollection") return g.geometries.some((part) => pointInGeoJSON([x, y], part));
  return false;
}

// Bounding boxes in EPSG can cross the antimeridian (west > east).
export function inBox([lon, lat], e) {
  const s = e.BoundingBoxSouthBoundLatitude, n = e.BoundingBoxNorthBoundLatitude;
  const w = e.BoundingBoxWestBoundLongitude, ea = e.BoundingBoxEastBoundLongitude;
  if ([s, n, w, ea].some((v) => typeof v !== "number")) return false;
  if (lat < s || lat > n) return false;
  return w <= ea ? lon >= w && lon <= ea : lon >= w || lon <= ea;
}
const boxArea = (e) => {
  const w = e.BoundingBoxWestBoundLongitude, ea = e.BoundingBoxEastBoundLongitude;
  return ((w <= ea ? ea - w : 360 - w + ea) * (e.BoundingBoxNorthBoundLatitude - e.BoundingBoxSouthBoundLatitude)) || Infinity;
};
const boxOf = (e) => [e.BoundingBoxWestBoundLongitude, e.BoundingBoxSouthBoundLatitude, e.BoundingBoxEastBoundLongitude, e.BoundingBoxNorthBoundLatitude];

// Rank (IOGP 373-07-1's usage model; R4 and R5 of the step 2 design): covering every vertex, then covering with a
// Helmert's margin, then current before superseded (R5: a superseded operation only when nothing current covers),
// then best stated accuracy (unknown last), then the smaller area, then the higher code. Exported for tests.
const coverLevel = (c) => (c === true ? 2 : c === "near" ? 1 : 0);
export function rankOptions(opts) {
  return [...opts].sort((a, b) =>
    coverLevel(b.contains) - coverLevel(a.contains)
    || !!a.superseded_by - !!b.superseded_by
    || (a.accuracy_m ?? Infinity) - (b.accuracy_m ?? Infinity)
    || (a._area ?? Infinity) - (b._area ?? Infinity)
    || b.code - a.code);
}

// What to do with the ranked options, given the setting and any practice row that matched. Exported for tests.
// rule says how the choice was made: "practice" (a row in catalogue/geodesy-practice.json) or "ranked".
export function decide(ranked, setting, practice = null) {
  const usable = ranked.filter((o) => o.contains);
  const pick = practice?.op && practice.op.contains === true && practice.op.can_apply ? practice.op : null;
  const best = pick || usable.find((o) => o.can_apply) || null;
  const top = pick || usable[0] || null;
  const prac = practice ? { practice: { id: practice.row.id, operation: practice.row.operation, applied: !!pick, ...(pick ? {} : { why_not: practice.why_not }), why: practice.row.why, reference: practice.row.reference, version: practice.row.practice_version ?? null } } : {};
  const out = { recommended: top?.code ?? null, setting, rule: pick ? "practice" : "ranked", ...prac };
  if (!top) return { ...out, chosen: null, ask: true, why: "No transformation in the registry covers this place." };
  if (setting === "ask") return { ...out, chosen: null, ask: true, why: "The person chose to pick transformations themselves." };
  if (!best) return { ...out, chosen: null, ask: true, why: `The best option (${top.name}) needs a grid file Tobler doesn't hold; the others are less accurate.` };
  if (best.accuracy_m == null || best.accuracy_m > ASK_ABOVE_M) return { ...out, chosen: null, ask: true, why: `The best option that can be applied here is only ${best.accuracy_m == null ? "of unknown accuracy" : `good to about ${best.accuracy_m} m`}, worse than the ${ASK_ABOVE_M} m accepted without asking.` };
  const near = best.contains === "near" ? ` ${best.vertices_outside} of the data's points lie up to ${best.max_outside_km} km outside its area of use; a Helmert transformation changes smoothly there, so it's applied and recorded.` : "";
  const note = !pick && best.code !== top.code ? ` (${top.name}, ${top.accuracy_m ?? "?"} m, is better but needs a grid file Tobler doesn't hold)` : "";
  const how = pick ? `Chosen by Tobler's practice for this area (${practice.row.why}): ` : "Chosen for the person: ";
  return { ...out, chosen: best.code, ask: false, why: `${how}${best.name}, good to about ${best.accuracy_m} m here${note}.${near} Chosen, not yet applied: coordinates move only when transform runs with operation ${best.code}.` };
}

// ---- where the data is, against an area of use ------------------------------------------------------------------
// Vertices are [lon, lat] in degrees (on the data's own datum: area-of-use boundaries are approximate to far more
// than a datum shift). Duplicates are tested once.
export function uniqueVertices(pts) {
  const seen = new Set(), out = [];
  for (const p of pts || []) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const k = `${Math.round(p[0] * 1e7)},${Math.round(p[1] * 1e7)}`;
    if (!seen.has(k)) { seen.add(k); out.push([p[0], p[1]]); }
  }
  return out;
}
export const boxOfPoints = (pts) => pts.reduce(([w, s, e, n], [x, y]) => [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)], [Infinity, Infinity, -Infinity, -Infinity]);
const boxCentre = ([w, s, e, n]) => [(w + e) / 2, (s + n) / 2];
function boxesTouch([w, s, e, n], ext) {
  const es = ext.BoundingBoxSouthBoundLatitude, en = ext.BoundingBoxNorthBoundLatitude, ew = ext.BoundingBoxWestBoundLongitude, ee = ext.BoundingBoxEastBoundLongitude;
  if ([es, en, ew, ee].some((v) => typeof v !== "number")) return false;
  if (s > en || n < es) return false;
  const spans = ew <= ee ? [[ew, ee]] : [[ew, 180], [-180, ee]];
  return spans.some(([a, b]) => a <= e && b >= w);
}
// The outline's edges that reach the query's latitudes, bucketed into latitude bands, so ray casting a vertex reads only
// the edges of its own band: a 45,000-vertex outline costs each vertex a handful of edges.
function edgesOf(g, [, s, , n]) {
  const polys = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : [];
  const all = [];
  for (const rings of polys) for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if (Math.max(a[1], b[1]) < s || Math.min(a[1], b[1]) > n) continue;
    all.push([a[0], a[1], b[0], b[1]]);
  }
  const N = Math.max(1, Math.min(1024, Math.ceil(all.length / 8))), h = (n - s) / N || 1;
  const bands = Array.from({ length: N }, () => []);
  const band = (y) => Math.max(0, Math.min(N - 1, Math.floor((y - s) / h)));
  for (const e of all) for (let k = band(Math.min(e[1], e[3])), K = band(Math.max(e[1], e[3])); k <= K; k++) bands[k].push(e);
  return { all, bands, band, some: (f) => all.some(f) };
}
// Even-odd over every ring of every part (EPSG's parts don't overlap), so holes and islands both count.
function insideEdges([x, y], edges) {
  let inside = false;
  for (const [xj, yj, xi, yi] of edges.bands[edges.band(y)]) if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  return inside;
}
// How far each point outside lies from the outline, for every outside vertex (geodesist's review: a sample could miss
// the far end of a line). Only edges inside the outside points' box grown by the margin can be within the margin, so
// those are the only ones searched; a vertex with none there is beyond it. The nearest edge is picked on a plane scaled
// by cos(latitude) (narrowing only), then measured along the ellipsoid by js/measure.js.
function ringsOf(g, ext) {
  if (g) return g.type === "Polygon" ? g.coordinates : g.coordinates.flat();
  const w = ext.BoundingBoxWestBoundLongitude, s = ext.BoundingBoxSouthBoundLatitude, e = ext.BoundingBoxEastBoundLongitude, n = ext.BoundingBoxNorthBoundLatitude;
  return [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
}
function outsideDistances(out, g, ext, marginKm) {
  const [w, s, e, n] = M.boxKm(boxOfPoints(out), marginKm);
  const near = [];
  for (const ring of ringsOf(g, ext)) for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if (Math.max(a[0], b[0]) < w || Math.min(a[0], b[0]) > e || Math.max(a[1], b[1]) < s || Math.min(a[1], b[1]) > n) continue;
    near.push([a, b]);
  }
  let max = 0, beyond = false;
  for (const p of out) {
    if (!near.length) { beyond = true; break; }
    const k = Math.cos((p[1] * Math.PI) / 180);
    let best = null, bd = Infinity;
    for (const [a, b] of near) {
      const ax = (a[0] - p[0]) * k, ay = a[1] - p[1], bx = (b[0] - p[0]) * k, by = b[1] - p[1];
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const d = (ax + t * dx) ** 2 + (ay + t * dy) ** 2;
      if (d < bd) { bd = d; best = [a, b]; }
    }
    const km = M.nearestOnLine({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: best } }, p)?.km;
    if (km == null || km > marginKm) { beyond = true; break; }
    max = Math.max(max, km);
  }
  return beyond ? { max_outside_km: null, beyond_margin: true } : { max_outside_km: Math.round(max * 10) / 10, beyond_margin: false };
}
// The margin a Helmert may be applied beyond its area of use (Tobler's practice, not EPSG's: the registry makes no claim
// outside an area): 10 km, or a twentieth of the area's narrower side when that's less, so a small field's
// transformation isn't stretched to the next field.
export function helmertMarginKm(ext) {
  const w = ext.BoundingBoxWestBoundLongitude, s = ext.BoundingBoxSouthBoundLatitude, e = ext.BoundingBoxEastBoundLongitude, n = ext.BoundingBoxNorthBoundLatitude;
  if ([w, s, e, n].some((v) => typeof v !== "number") || w > e) return HELMERT_MARGIN_KM;
  const { width, height } = M.boxSidesKm([w, s, e, n]);
  return Math.min(HELMERT_MARGIN_KM, Math.min(width, height) / 20);
}
// Every vertex against one area of use: box first, then the outline.
// { inside, outside, max_outside_km, beyond_margin, margin_km, checked_by }.
// Outlines that cross the antimeridian run past ±180° (EPSG writes Alaska's to -192°): a point is tried at its own
// longitude and shifted by 360° into the outline's range.
function lonRange(g) {
  let lo = Infinity, hi = -Infinity;
  const walk = (c) => { if (typeof c[0] === "number") { lo = Math.min(lo, c[0]); hi = Math.max(hi, c[0]); } else c.forEach(walk); };
  walk(g.coordinates);
  return [lo, hi];
}
export function coverage(pts, ext, outline, marginKm = helmertMarginKm(ext)) {
  const [lo, hi] = outline ? lonRange(outline) : [-180, 180];
  const wrap = (p) => (p[0] > hi && p[0] - 360 >= lo ? [p[0] - 360, p[1]] : p[0] < lo && p[0] + 360 <= hi ? [p[0] + 360, p[1]] : p);
  const q = outline ? pts.map(wrap) : pts;
  const qbox = boxOfPoints(q);
  const edges = outline ? edgesOf(outline, qbox) : null;
  // Fast path: no edge of the outline crosses the data's box, so every vertex is on the same side; test one.
  const crossing = edges && edges.some(([x1, y1, x2, y2]) => Math.max(x1, x2) >= qbox[0] && Math.min(x1, x2) <= qbox[2] && Math.max(y1, y2) >= qbox[1] && Math.min(y1, y2) <= qbox[3]);
  let inside = 0;
  const out = [];
  if (edges && !crossing && q.length > 1) {
    const ok = inBox(pts[0], ext) && insideEdges(q[0], edges) && pts.every((p) => inBox(p, ext));
    if (ok) inside = q.length; else out.push(...q);
  } else for (let i = 0; i < q.length; i++) {
    const ok = inBox(pts[i], ext) && (!edges || insideEdges(q[i], edges));
    if (ok) inside++; else out.push(q[i]);
  }
  const far = out.length ? outsideDistances(out, outline, ext, marginKm) : { max_outside_km: null, beyond_margin: false };
  return { inside, outside: out.length, ...far, margin_km: Math.round(marginKm * 10) / 10, checked_by: outline ? "area-of-use outline" : "bounding box only (outline not available)" };
}

// ---- the record of an operation ----------------------------------------------------------------------------------
// One shape for every operation Tobler applies, written only here: on a place (origin.crs.transformation), on a run
// (presentation_crs.operation) and, in phase B, on a query. choice says how it was chosen: rule "ranked", "practice"
// (with the row's id), "person", or "site" (the presentation CRS reusing the operation the site came in by).
export const APPLIED_IN = "Tobler (js/transform.js), from the EPSG record's parameters";
const GRID_METHODS = new Set([9615, 9613, 9614, 1074]); // NTv2, NADCON, NTv1, NADCON5: reversed by iteration
export function operationRecord({ rec, reverse = false, extent = null, version = null, served = null, choice = null }) {
  const area = extent || null;
  return {
    kind: "transformation", code: rec.Code, epsg: `EPSG:${rec.Code}`, name: rec.Name,
    method: rec.Method?.Name ?? null, method_code: rec.Method?.Code ?? null,
    accuracy_m: accuracyOf(rec.Accuracy), direction: reverse ? "reverse" : "forward",
    source_crs: { code: rec.SourceCrs?.Code ?? null, name: rec.SourceCrs?.Name ?? null },
    target_crs: { code: rec.TargetCrs?.Code ?? null, name: rec.TargetCrs?.Name ?? null },
    area_of_use: area?.Name || rec.Usage?.[0]?.Extent?.Name || null, area_code: area?.Code ?? rec.Usage?.[0]?.Extent?.Code ?? null,
    epsg_version: version?.version ?? null, registry: served === "live" ? "live" : "pinned copy",
    applied_in: APPLIED_IN,
    ...(choice?.rule ? { rule: choice.rule } : {}),
    ...(choice?.practice ? { practice: choice.practice } : {}),
    ...(choice?.vertices_outside ? { vertices_outside: choice.vertices_outside, max_outside_km: choice.max_outside_km } : {}),
    reversal: !reverse ? null : GRID_METHODS.has(+rec.Method?.Code) ? "iterated to 1e-10°" : /molodensky/i.test(rec.Method?.Name || "") ? "parameters' signs changed" : "exact inverse",
  };
}
// Where a grid file holds a fill beyond its publisher's own model (OSTN15 beyond OS's grid: EPSG:1314's Helmert,
// scripts/build-ostn15-model.mjs), the record says how many of the data's points use it and what that means for
// accuracy. Only points Tobler transforms are counted (features drawn around them came in as WGS 84). Nothing is refused: these points are inside the
// grid, so the operation's area-of-use test (R1) passes. The record is the source for the words (presentationLine).
function modelNote(record, grid, points) {
  const m = grid?.modelCheck?.(points);
  if (!m) return;
  const model = grid.index.model;
  if (!m.outside) { delete record.grid.outside_model; return; }
  record.grid.outside_model = {
    model: model.name, extent: model.extent, vertices: m.outside, of: m.of,
    accuracy_m: model.accuracy_m, note: model.outside, accuracy_basis: model.accuracy_basis,
  };
}

// Said once per run, with the presentation CRS: what "WGS 84" means in Tobler's record (IOGP 373-01).
export const FRAME_NOTE = Object.freeze({
  wgs84: "WGS 84 (EPSG:4326) is a datum ensemble, good to about 2 m. Sources published in ETRS89 (about 0.9 m from WGS 84 today), GDA2020 (about 0.5 m), GDA94 (about 1.8 m) or NAD83 (1.5 to 2 m) are taken as WGS 84 at that level, and EPSG's stated accuracies for operations \"to WGS 84\" already include that assumption.",
  epochs: "Positions aren't tagged with an epoch.",
  dimensions: "2D: heights aren't transformed.",
});

// typedAt(ref) → [lon, lat] only for coordinates the person typed (their numbers, before any datum is assumed).
// host.epsg is the live registry (or null offline). It's read through Tobler's pinned copy (js/epsgsnapshot.js)
// first, so market codes never depend on the network. host.pinned === false (or a host.epsg marked pinned: false) is
// the whole registry already: no copy goes in front (the GIGS live check; tests that alter one record of the copy).
// host.epsgSnapshot replaces the copy's loader (tests).
export function createEpsgTools(host, locate, typedAt = () => null) {
  const epsg = host.pinned === false || host.epsg?.pinned === false ? host.epsg : pinnedEpsg(host.epsg || null, host.epsgSnapshot ? { load: host.epsgSnapshot } : {});
  const missing = { not_checked: "The EPSG registry isn't connected here." };
  // Operations transformation_options has offered in this conversation, with how each would be chosen.
  const offered = new Map();
  const get = (path, query) => epsg({ path, query });

  // A few calls at a time: the Worker caches, but EPSG is a shared public service.
  async function mapLimited(items, n, fn) {
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch((e) => ({ _error: String(e.message || e) })); }
    }));
    return out;
  }

  async function describeCrs(code) {
    const c = await get(`CoordRefSystem/${code}`);
    const kind = c.Kind || "";
    let base = null, datum = null, projection = null;
    if (kind === "projected") {
      const p = await get(`ProjectedCoordRefSystem/${code}`);
      base = p.BaseCoordRefSystem ? { code: p.BaseCoordRefSystem.Code, name: p.BaseCoordRefSystem.Name } : null;
      projection = p.Projection?.Name || null;
    }
    const geoCode = base?.code ?? (/^geo/.test(kind) ? code : null);
    if (geoCode) {
      const gcrs = await get(`GeodeticCoordRefSystem/${geoCode}`).catch(() => null);
      const d = gcrs?.Datum || gcrs?.DatumEnsemble;
      if (d) datum = { code: d.Code, name: d.Name, ensemble: !!gcrs.DatumEnsemble || /ensemble/i.test(d.Name || "") };
    }
    const ext = c.Usage?.[0]?.Extent;
    const area = ext ? await get(`Extent/${ext.Code}`).catch(() => null) : null;
    const dep = c.Deprecations?.[0];
    const repl = dep?.ReplacedBy || dep?.Replacement; // the registry says ReplacedBy
    return {
      code, name: c.Name, kind, base, projection, datum,
      axes: c.CoordSys?.Name || null,
      area_of_use: area ? { code: ext.Code, name: area.Name, description: area.Description, bbox: boxOf(area) } : (ext ? { code: ext.Code, name: ext.Name } : null),
      deprecated: !!dep,
      ...(dep ? { replaced_by: repl ? { code: repl.Code, name: repl.Name } : null, deprecation_reason: dep.Reason || null } : {}),
      source: `EPSG:${code}, EPSG Geodetic Parameter Dataset (IOGP)`,
    };
  }

  // Area-of-use outlines, once each: from the pinned copy where it holds them, else the registry; null if neither.
  function outlineReader() {
    const seen = new Map();
    return (code) => {
      if (!seen.has(code)) seen.set(code, get(`Extent/${code}/polygon`).then((g) => (typeof g === "string" ? JSON.parse(g) : g)).then((g) => (g?.type ? g : null)).catch(() => null));
      return seen.get(code);
    };
  }
  // Tobler's practice rows for this pair (catalogue/geodesy-practice.json): the first whose area holds every vertex.
  async function practiceFor({ src, tgt, pts, ranked, outlineOf, get: extentOf }) {
    let rows, version = null;
    try { const p = await (host.geodesyPractice ? host.geodesyPractice() : loadPractice()); rows = p.rows || []; version = p.version || null; } catch { return null; }
    let first = null;
    for (const row of rows.filter((r) => (r.source === src && r.target === tgt) || (r.source === tgt && r.target === src))) {
      const ext = await extentOf(row.extent);
      if (!ext) continue;
      const g = await outlineOf(row.extent);
      if (!g) continue; // a practice area is decided on its outline, never its box
      const c = coverage(pts, ext, g, 0);
      if (c.outside) continue;
      const op = ranked.find((o) => o.code === row.operation) || null;
      const why_not = !op ? `EPSG:${row.operation} isn't among the registry's transformations here` : op.contains !== true ? `EPSG:${row.operation}'s own area of use doesn't hold every point` : !op.can_apply ? `EPSG:${row.operation} can't be applied here` : null;
      const hit = { row: { ...row, practice_version: version }, op, why_not };
      if (!why_not) return hit;   // the first row that can be honoured
      first ||= hit;              // else keep looking, and record the first that couldn't
    }
    return first;
  }
  const registryNote = async () => {
    const v = await epsg?.version?.();
    return v ? `EPSG Geodetic Parameter Dataset (IOGP), Tobler's pinned copy ${v.name} (${v.date}); codes outside it read live.` : "EPSG Geodetic Parameter Dataset (IOGP), apps.epsg.org, read live.";
  };

  // The EPSG dataset version in force (the last VersionHistory entry), once per session.
  let versionP = null;
  const epsgVersion = () => (versionP ||= (async () => {
    const first = await get("VersionHistory", { pageSize: 1 });
    const n = first.TotalResults;
    const last = n > 1 ? await get("VersionHistory", { pageSize: 1, page: n - 1 }) : first;
    const v = last.Results?.[0];
    return v ? { version: v.Name, date: (v.RevisionDate || "").slice(0, 10) } : null;
  })().catch(() => null));

  const unitCache = new Map();
  const unit = (code) => {
    if (!unitCache.has(code)) unitCache.set(code, get(`Unit/${code}`).catch(() => null));
    return unitCache.get(code);
  };
  // A geographic CRS → its datum's ellipsoid (in metres) and prime meridian, from the registry.
  async function ellipsoidOfCrs(code) {
    const g = await get(`GeodeticCoordRefSystem/${code}`);
    const dref = g.Datum || g.DatumEnsemble;
    if (!dref) throw new Error(`EPSG:${code} has no geodetic datum (is it geographic?).`);
    const d = await get(`Datum/${dref.Code}`);
    if (!d.Ellipsoid) throw new Error(`Datum ${dref.Name} has no ellipsoid in the record.`);
    if (d.PrimeMeridian && d.PrimeMeridian.Code !== 8901) {
      const pm = await get(`PrimeMeridian/${d.PrimeMeridian.Code}`);
      if (pm.GreenwichLongitude) throw new Error(`Datum ${dref.Name} uses the ${pm.Name} prime meridian, which this tool doesn't handle yet.`);
    }
    const e = await get(`Ellipsoid/${d.Ellipsoid.Code}`);
    const u = e.Unit?.Code != null ? await unit(e.Unit.Code) : null;
    return { datum: { code: dref.Code, name: dref.Name }, ellipsoid: { code: e.Code, name: e.Name }, E: ellipsoidFromRecord(e, u) };
  }

  // An EPSG transformation, read once and ready to apply to any number of points ([lat, lon] in degrees). Used by
  // transform and by site files (js/fileimport.js), so both go through the same registry records and maths.
  // A grid operation also returns load(points or box): the grid's tiles where the data is, needed before apply.
  async function prepareOperation(op, src, tgt) {
    let rec;
    try { rec = await get(`Transformation/${op}`); }
    catch (e) { return { error: `EPSG:${op}: ${e.message}`, hint: "Is it a transformation code? Use transformation_options to find one." }; }
    const mcode = rec.Method?.Code;
    const file = gridFileOf(rec);
    if (!canApplyRecord(rec)) return { error: `EPSG:${op} (${rec.Name}) uses ${rec.Method?.Name || "a method"}${file ? ` with a grid file (${file}) Tobler doesn't hold` : ""}, which can't be applied here.`, can_apply: false, applied: false };
    const rs = rec.SourceCrs?.Code, rt = rec.TargetCrs?.Code;
    let reverse;
    if (rs === src && rt === tgt) reverse = false;
    else if (rs === tgt && rt === src) reverse = true;
    else return { error: `EPSG:${op} runs between EPSG:${rs} (${rec.SourceCrs?.Name}) and EPSG:${rt} (${rec.TargetCrs?.Name}), not ${src} and ${tgt}. For a projected CRS give its base geographic CRS (crs_lookup says which).` };
    // A grid is reversed by iteration; a parameter set only where EPSG says its signs can be changed.
    if (reverse && !file && (rec.ParameterValues || []).some((p) => p.SignReversible === false)) return { error: `EPSG:${op} isn't reversible, so it can't be run from ${src} to ${tgt}.` };
    let params = null, grid = null, from, to, version, extent;
    try {
      if (file) grid = await gridFor(file);
      else {
        const units = Object.fromEntries((await Promise.all(unitCodes(rec.ParameterValues).map(async (c) => [c, await unit(c)]))).filter(([, u]) => u));
        params = readParameters(rec.ParameterValues, units);
      }
      [from, to, version, extent] = await Promise.all([ellipsoidOfCrs(rs), ellipsoidOfCrs(rt), epsgVersion(),
        rec.Usage?.[0]?.Extent?.Code ? get(`Extent/${rec.Usage[0].Extent.Code}`).catch(() => null) : null]);
    } catch (e) { return { error: `Couldn't read what EPSG:${op} needs: ${e.message}`, applied: false }; }
    const record = operationRecord({ rec, reverse, extent, version, served: servedFrom(rec) });
    if (grid) record.grid = { file, tiles_from: `data/ref/grids/${grid.index.id}/`, source_sha256: grid.index.source_sha256, tiles_sha256: grid.index.tiles_sha256 || null, proj_grid: grid.index.proj_grid || null, publisher: grid.index.publisher, licence: grid.index.licence, attribution: grid.index.attribution, tiles: [] };
    return {
      rec, mcode, from, to, reverse, version, extent, grid,
      // Points are [lat, lon] in the operation's source (or, reversed, target) CRS; grid tiles must be loaded first.
      apply: (pts) => applyTransformation(pts, { method: mcode, params, from: from.E, to: to.E, reverse, grid }),
      // [[lon, lat], ...] or a box: loads the grid's tiles there (a no-op for parameter methods) and records them.
      load: async (where) => {
        if (!grid) return [];
        const keys = await grid.load(where);
        record.grid.tiles = [...new Set([...record.grid.tiles, ...keys])].sort();
        if (Array.isArray(where?.[0])) modelNote(record, grid, where);
        return keys;
      },
      record,
    };
  }

  // What to do with data in EPSG:source at lonlat, as the skill's section 4 says, all in code: no change needed,
  // a transformation chosen and ready to apply, or a decision for the person (the analyst asks). For site files.
  // Every point of the data against a prepared operation's area of use, by its method's rule (R1).
  async function areaCheck(prep, lonlats) {
    const ext = prep.extent;
    if (!ext) return { ok: true };
    const g = await outlineReader()(ext.Code);
    const grid = GRID_METHODS.has(+prep.mcode);
    const c = coverage(lonlats, ext, g, grid ? 0 : helmertMarginKm(ext));
    if (!c.outside) return { ok: true, c };
    if (grid || c.beyond_margin) {
      return { ok: false, c, error: `${c.outside} of ${lonlats.length} point${lonlats.length > 1 ? "s" : ""} ${c.outside > 1 ? "lie" : "lies"} outside EPSG:${prep.rec.Code}'s area of use (${ext.Name})${grid ? "; a grid transformation is never applied off its area" : `, more than ${c.margin_km} km beyond it`}, so it isn't applied. Call transformation_options for these coordinates.` };
    }
    return { ok: true, c, near: true };
  }
  // How transformation_options chose, onto the operation's record.
  const withChoice = (record, r) => {
    const o = (r.options || []).find((x) => x.code === r.chosen);
    return { ...record, rule: r.rule, ...(r.rule === "practice" ? { practice: `${r.practice.id} (geodesy practice ${r.practice.version})` } : {}), ...(o?.checked_by ? { checked_by: o.checked_by } : {}), ...(o?.vertices_outside ? { vertices_outside: o.vertices_outside, max_outside_km: o.max_outside_km, margin_km: o.margin_km } : {}) };
  };
  // vertices: every [lon, lat] of the data on its own datum, so R1 tests them all; lonlat alone for one point.
  async function plan({ source, lonlat, vertices }) {
    const r = await tools.transformation_options({ source: String(source), target: "4326", lonlat, vertices });
    if (r.not_checked || r.error) throw new Error(r.not_checked || r.error);
    if (r.same_base) return { kind: "none", source: r.source };
    const options = (r.options || []).slice(0, 5).map((o) => ({ code: o.code, name: o.name, accuracy_m: o.accuracy_m, can_apply: o.can_apply, area: o.area, ...(o.superseded_by ? { superseded_by: o.superseded_by.code } : {}) }));
    if (r.ask || !r.chosen) return { kind: "ask", source: r.source, why: r.why, recommended: r.recommended, options };
    const prep = await prepareOperation(r.chosen, r.source.base, r.target.base);
    if (prep.error) return { kind: "ask", source: r.source, why: prep.error, recommended: r.recommended, options };
    try { await prep.load(vertices?.length ? vertices : [lonlat]); }
    catch (e) { return { kind: "ask", source: r.source, why: `The grid for EPSG:${r.chosen} couldn't be read (${String(e.message || e).slice(0, 80)}).`, recommended: r.recommended, options }; }
    return { kind: "apply", source: r.source, apply: prep.apply, operation: withChoice(prep.record, r), why: r.why, options };
  }
  // One the person chose (from the options, or another applicable code between the same CRSs), tested against the
  // data's vertices (R1) like any other: a code whose area doesn't hold them is refused, whoever brought it.
  async function useOperation({ source, operation, vertices }) {
    const base = await baseOf(source);
    const prep = await prepareOperation(+operation, base.base, 4326);
    if (prep.error) throw new Error(prep.error);
    if (vertices?.length) {
      const pts = uniqueVertices(vertices);
      const area = await areaCheck(prep, pts);
      if (!area.ok) throw new Error(area.error);
      await prep.load(pts);
    }
    return { kind: "apply", source: base, apply: prep.apply, operation: { ...prep.record, rule: "person" } };
  }
  async function baseOf(c) {
    c = codeOf(c);
    const r = await get(`CoordRefSystem/${c}`);
    if (r.Kind === "projected") { const p = await get(`ProjectedCoordRefSystem/${c}`); return { given: c, given_name: r.Name, base: p.BaseCoordRefSystem.Code, base_name: p.BaseCoordRefSystem.Name }; }
    return { given: c, given_name: r.Name, base: c, base_name: r.Name };
  }
  // A CRS by name, for .prj files that carry no EPSG code: only an exact name match (spaces and underscores aside) counts.
  async function findByName(name) {
    const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    const j = await get("CoordRefSystem", { keywords: String(name).replace(/_/g, " "), pageSize: 12 });
    const hit = (j.Results || []).find((r) => !r.Deprecated && norm(r.Name) === norm(name));
    return hit ? { code: hit.Code, name: hit.Name } : null;
  }

  const tools = {
    async transform({ operation, source, target = "4326", at, points }) {
      if (!epsg) return missing;
      const op = codeOf(operation), src = codeOf(source), tgt = codeOf(target);
      if (!op) return { error: "Give the EPSG code of the transformation to apply (from transformation_options)." };
      if (!src || !tgt) return { error: "source and target must be EPSG codes of geographic CRSs." };
      // The coordinates: the person's own numbers, never a place already in WGS 84.
      let pts = [];
      if (at) {
        const ll = typedAt(at);
        if (!ll) return { error: `"${at}" isn't coordinates the person typed. transform takes the person's own numbers (their find_place candidate, or points), never a place already on the map.` };
        pts = [[ll[1], ll[0]]];
      } else if (Array.isArray(points)) {
        pts = points.filter((p) => Array.isArray(p) && p.length >= 2 && p.every((x) => typeof x === "number" && Number.isFinite(x)));
      }
      if (!pts.length) return { error: "No coordinates: give at (a typed-coordinates candidate) or points as [latitude, longitude]." };
      if (pts.length > MAX_POINTS) return { error: `At most ${MAX_POINTS} points at a time.` };
      const bad = pts.find(([la, lo]) => Math.abs(la) > 90 || Math.abs(lo) > 180);
      if (bad) return { error: `${bad[0]}, ${bad[1]} isn't a latitude and longitude in degrees. Projected coordinates (eastings, northings) need converting first.` };
      // Only an operation transformation_options offered in this conversation (chosen, recommended or listed as
      // covering the place): the model never brings a code of its own.
      if (!offered.has(op)) return { error: `EPSG:${op} wasn't offered in this conversation. Call transformation_options for these coordinates first and use the operation it chose, or one of its options the person picked.` };

      const prep = await prepareOperation(op, src, tgt);
      if (prep.error) return prep;
      // R1 again, for these points: an operation offered at one place isn't applied at another outside its area.
      const area = await areaCheck(prep, pts.map(([la, lo]) => [lo, la]));
      if (!area.ok) return { error: area.error, applied: false };
      await prep.load(pts.map(([la, lo]) => [lo, la]));
      const { rec, mcode, from, to, reverse, version, extent } = prep;
      const out = prep.apply(pts);
      const off = out.filter((o) => !Number.isFinite(o[0])).length;
      if (off) return { error: `${off} of ${pts.length} point${pts.length > 1 ? "s are" : " is"} off EPSG:${op}'s grid (${prep.record.grid?.file}), so it isn't applied: a grid is never stretched past its edge.`, applied: false };
      const Eout = reverse ? from.E : to.E;
      const r8 = (x) => Math.round(x * 1e8) / 1e8, r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
      const outline = extent ? await outlineReader()(extent.Code) : null;
      const rows = pts.map((p, i) => {
        const o = out[i];
        const inside = extent ? coverage([[p[1], p[0]]], extent, outline).outside === 0 : null;
        return {
          input: { lat: p[0], lon: p[1], ...(p[2] != null ? { h: p[2] } : {}) },
          output: { lat: r8(o[0]), lon: r8(o[1]), ...(o[2] != null ? { h: r3(o[2]) } : {}) },
          moved_m: Math.round(shiftMetres(p, o, Eout) * 10) / 10,
          ...(inside === false ? { outside_area_of_use: true } : {}),
        };
      });
      const outside = rows.filter((r) => r.outside_area_of_use).length;
      const domain = METHODS[mcode].domain;
      const operationRec = {
        code: op, name: rec.Name, method: rec.Method?.Name, method_code: mcode, accuracy_m: accuracyOf(rec.Accuracy),
        direction: reverse ? "reverse" : "forward", version: rec.CoordTfmVersion || null,
        area_of_use: extent ? extent.Name : rec.Usage?.[0]?.Extent?.Name || null,
      };
      const fromCrs = reverse ? rec.TargetCrs : rec.SourceCrs, toCrs = reverse ? rec.SourceCrs : rec.TargetCrs;
      return {
        applied: true,
        from: { code: fromCrs.Code, name: fromCrs.Name, datum: (reverse ? to : from).datum.name, ellipsoid: (reverse ? to : from).ellipsoid.name },
        to: { code: toCrs.Code, name: toCrs.Name, datum: (reverse ? from : to).datum.name, ellipsoid: (reverse ? from : to).ellipsoid.name },
        operation: prep.record,
        epsg_version: version ? `EPSG Dataset ${version.version} (${version.date})` : "EPSG dataset version not read",
        points: rows,
        ...(domain === "geog2D" ? { heights: "A 2D method: heights aren't carried through." } : {}),
        ...(outside ? { warning: `${outside} of ${rows.length} point${rows.length > 1 ? "s lie" : " lies"} outside the operation's area of use (${operationRec.area_of_use}): its stated accuracy doesn't hold there, and those positions aren't reliable.` } : {}),
        record: { ...prep.record, rule: offered.get(op) },
        note: `Applied in code with EPSG:${op} (${rec.Name}), stated accuracy ${operationRec.accuracy_m ?? "unknown"} m.`,
      };
    },

    async crs_lookup({ code, search }) {
      if (!epsg) return missing;
      const c = codeOf(code);
      if (c) {
        try { return await describeCrs(c); }
        catch (e) { return { error: `EPSG:${c}: ${e.message}`, hint: /404|no such/i.test(e.message) ? "No such code in the EPSG registry." : undefined }; }
      }
      const words = String(search || code || "").trim();
      if (!words) return { error: "Give a code or some words to search for." };
      const j = await get("CoordRefSystem", { keywords: words, pageSize: 12 });
      return {
        query: words,
        results: (j.Results || []).map((r) => ({ code: r.Code, name: r.Name, kind: r.Type, area: r.Area, deprecated: !!r.Deprecated })),
      };
    },

    async transformation_options({ source, target = "4326", at, lonlat: given, vertices }) {
      if (!epsg) return missing;
      let src = codeOf(source), tgt = codeOf(target);
      if (!src || !tgt) return { error: "source and target must be EPSG codes. Use crs_lookup to find one by name." };
      // Where: every vertex of the data when code knows them (a file, a site), else the one place the analyst named.
      let pts = Array.isArray(vertices) && vertices.length ? vertices : null;
      if (!pts) {
        let lonlat = given;
        if (!lonlat) { try { lonlat = locate(at); } catch (e) { return { error: e.message }; } }
        if (!lonlat) return { error: `Couldn't place "${at}".` };
        pts = [lonlat];
      }
      pts = uniqueVertices(pts);
      if (!pts.length) return { error: "No coordinates to choose a transformation for." };
      const centre = pts.length === 1 ? pts[0] : boxCentre(boxOfPoints(pts));

      // Transformations are between geographic CRSs: a projected CRS goes through its base.
      const resolved = {};
      for (const [k, c] of [["source", src], ["target", tgt]]) {
        try {
          const r = await get(`CoordRefSystem/${c}`);
          if (r.Kind === "projected") {
            const p = await get(`ProjectedCoordRefSystem/${c}`);
            resolved[k] = { given: c, given_name: r.Name, base: p.BaseCoordRefSystem.Code, base_name: p.BaseCoordRefSystem.Name };
          } else resolved[k] = { given: c, given_name: r.Name, base: c, base_name: r.Name };
        } catch (e) { return { error: `EPSG:${c} couldn't be read: ${String(e.message || e).slice(0, 160)}` }; }
      }
      src = resolved.source.base; tgt = resolved.target.base;
      const where = { at: centre, ...(pts.length > 1 ? { vertices: pts.length } : {}) };
      if (src === tgt) return { source: resolved.source, target: resolved.target, ...where, same_base: true, note: "Same geographic CRS: only a conversion (projection) is needed, no datum transformation and no loss of accuracy." };

      // EPSG's search finds transformations between the two CRSs whichever way round they're stored, so one search
      // does; each record's own source CRS says which way it runs (most are reversible).
      // A search that fails is "not checked", never "no transformation covers this place" (invariant 4; Paisley R1,
      // 5 Dec, fell back to UTM on a failed search). One retry: the registry and the Worker both have bad seconds.
      const ask = () => get("Transformation/crs", { sourceCRSCode: src, targetCRSCode: tgt });
      let found;
      try { found = await ask(); }
      catch { try { found = await ask(); } catch (e) { return { error: `The EPSG registry's search for transformations didn't answer (${String(e.message || e).slice(0, 120)}), so none could be chosen.` }; } }
      const listed = [...new Map((found.Results || []).map((r) => [+r.Code, r])).values()];
      const live = listed.filter((r) => !r.Deprecated);
      const dropped = listed.length - live.length;
      const setting = host.transformationChoice?.() || "choose";
      if (!live.length) return { source: resolved.source, target: resolved.target, ...where, options: [], ...decide([], setting), deprecated_dropped: dropped };

      // Every candidate the registry lists is read (the pinned copy makes this cheap; R5 needs them all).
      const once = (fn) => (x) => fn(x).catch(() => fn(x)); // one retry per record, as for the search
      const details = await mapLimited(live, 6, once((r) => get(`Transformation/${r.Code}`)));
      if (details.every((d) => d._error)) return { error: `The EPSG registry didn't answer for any of the ${details.length} transformations it listed (${details[0]._error.slice(0, 120)}).` };
      const unread = details.filter((d) => d._error).length;
      const extentCodes = [...new Set(details.flatMap((d) => (d.Usage || []).map((u) => u.Extent?.Code)).filter(Boolean))];
      const extentList = await mapLimited(extentCodes, 6, once((c) => get(`Extent/${c}`)));
      if (extentList.length && extentList.every((e) => e._error)) return { error: `The EPSG registry didn't answer for the transformations' areas of use (${extentList[0]._error.slice(0, 120)}).` };
      const extents = Object.fromEntries(extentList.map((e, i) => [extentCodes[i], e]));

      // R1: an operation applies only inside its area of use, tested at every vertex (box first, then the outline
      // where the box can't settle it). Outlines are read only for extents whose box holds some vertex.
      const qbox = boxOfPoints(pts);
      const outlineOf = outlineReader();
      const coverOf = async (code) => {
        const e = extents[code];
        if (!e || e._error) return null;
        if (!boxesTouch(qbox, e)) return { inside: 0, outside: pts.length, checked_by: "bounding box" };
        const g = await outlineOf(code);
        return coverage(pts, e, g);
      };
      const covers = Object.fromEntries(await Promise.all(extentCodes.map(async (c) => [c, await coverOf(c)])));

      // A grid Tobler holds is also its own hard limit: every vertex on the grid (its rectangle can stop short of the
      // EPSG area, as OSTN15's does at 2°E against 4390's 2.01°E).
      const onGrid = {};
      for (const d of details) {
        const f = d._error ? null : gridFileOf(d);
        if (f && canApplyRecord(d) && !(f in onGrid)) { try { const g = await gridFor(f); onGrid[f] = pts.every((p) => g.covers(p)); } catch { onGrid[f] = false; } }
      }
      const opts = details.map((d) => {
        if (d._error) return null;
        const grid = (d.ParameterValues || []).some((p) => p.ParamValueFileRef);
        const usages = (d.Usage || []).map((u) => ({ code: u.Extent?.Code, scope: u.Scope?.Name, e: extents[u.Extent?.Code], c: covers[u.Extent?.Code] })).filter((u) => u.e && !u.e._error && u.c);
        // The usage that covers best (most vertices inside, then nearest when outside).
        const u = [...usages].sort((x, y) => x.c.outside - y.c.outside || !!x.c.beyond_margin - !!y.c.beyond_margin || (x.c.max_outside_km ?? 0) - (y.c.max_outside_km ?? 0))[0];
        const c = u?.c;
        // R1 by method: a grid is hard (a vertex off the grid is outside, never a zero shift); a Helmert is smooth
        // beyond its approximate extent, so a few vertices just outside are applied and recorded.
        let contains = false;
        // A grid operation's area is decided on its outline: on a box alone it doesn't count as covering.
        if (c && c.outside === 0 && !(grid && c.checked_by !== "area-of-use outline") && !(grid && onGrid[gridFileOf(d)] === false)) contains = true;
        else if (c && !grid && !c.beyond_margin && c.max_outside_km != null) contains = "near";
        const acc = accuracyOf(d.Accuracy);
        return {
          code: d.Code, name: d.Name, accuracy_m: acc,
          method: d.Method?.Name, method_code: d.Method?.Code,
          can_apply: canApplyRecord(d),
          ...(grid ? { grid_file: (d.ParameterValues || []).find((p) => p.ParamValueFileRef)?.ParamValueFileRef } : {}),
          reversed: d.SourceCrs?.Code != null ? d.SourceCrs.Code !== src : false,
          ...(d.Supersessions?.[0]?.SupersededBy ? { superseded_by: { code: d.Supersessions[0].SupersededBy.Code, name: d.Supersessions[0].SupersededBy.Name, year: d.Supersessions[0].Year ?? null } } : {}),
          area: u ? u.e.Name : null, area_code: u?.code ?? null, area_description: u ? u.e.Description : null, area_bbox: u ? boxOf(u.e) : null,
          scope: u?.scope || null,
          contains,
          ...(c && c.outside && contains ? { vertices_outside: c.outside, max_outside_km: c.max_outside_km, margin_km: c.margin_km } : {}),
          checked_by: c?.checked_by || null,
          _area: contains ? boxArea(u.e) : Infinity,
          remark: (d.Remark || "").slice(0, 240) || null,
        };
      }).filter(Boolean);

      const ranked = rankOptions(opts);
      for (const o of ranked) if ((o.contains === true || (o.contains === "near" && !ranked.some((x) => x.contains === true && x.can_apply))) && !offered.has(o.code)) offered.set(o.code, "person");
      // Practice (catalogue/geodesy-practice.json): an approved operation for a source CRS in an area wins over the
      // ranking, when every vertex is inside the practice area and the operation itself covers and can be applied.
      const practice = await practiceFor({ src, tgt, pts, ranked, outlineOf, get: (c) => get(`Extent/${c}`).catch(() => null) });
      const verdict = decide(ranked, setting, practice);
      if (verdict.chosen) offered.set(verdict.chosen, verdict.rule);
      // Operations just past their area are offered only when nothing that can be applied covers every point
      // (geodesist's review); decide() has already chosen on the same terms.
      const full = ranked.some((o) => o.contains === true && o.can_apply);
      const covering = ranked.filter((o) => o.contains === true || (o.contains === "near" && !full));
      const clean = (o) => { const { _area, ...rest } = o; return rest; };
      return {
        source: resolved.source, target: resolved.target, ...where,
        options: covering.slice(0, 8).map(clean),
        not_covering: ranked.filter((o) => !covering.includes(o)).map((o) => `${o.name} (${o.area || "?"}${o.contains === "near" ? `, within ${o.max_outside_km} km of it` : ""})`).slice(0, 12),
        ...verdict,
        listed: listed.length, deprecated_dropped: dropped, ...(unread ? { unread } : {}),
        outlines_checked: opts.filter((o) => o.checked_by === "area-of-use outline").length,
        ...(tgt === 4326 ? { wgs84_note: "WGS 84 (EPSG:4326) is a datum ensemble good to about 2 m; for screening that's below notice." } : {}),
        source_note: await registryNote(),
      };
    },
  };
  // ---- fetched layers (js/nativefeatures.js; phase B, 12 Dec 2026; architect's review, ~17:30) --------------------
  // One operation per base CRS per site, chosen at the site as the presentation CRS is, so the choice never depends on
  // which layer answers first (layers are fetched in parallel), and applied to every feature in a layer (Rob, 17:23).
  // seed: the site's own operation code, kept where its area holds the site (rule "site"), so the site and its layers
  // are shifted alike. parametric: the best covering operation that isn't a grid, for a layer reaching past a grid's
  // edge (Rob, 17:25). Always "choose": whatever would ask has no operation here, and the caller falls back to the
  // publisher's server, saying so. Prepared operations are shared by code.
  const layerPreps = new Map();
  const prepFor = (code, base) => {
    const k = `${code}:${base}`;
    if (!layerPreps.has(k)) layerPreps.set(k, prepareOperation(+code, +base, 4326));
    return layerPreps.get(k);
  };
  // { kind: "none", source } same datum as WGS 84; { kind: "apply", source, prep, operation }; { kind: "unavailable",
  // source, why }. site: [lon, lat] vertices of the site (or the search's own box where there's no site yet).
  async function layerPlan({ source, site, seed = null, parametric = false }) {
    const src = await baseOf(source);
    if (src.base === 4326) return { kind: "none", source: src };
    const pts = uniqueVertices(site);
    if (seed && !parametric) {
      const p = await prepFor(seed, src.base).catch(() => ({ error: "unread" }));
      if (!p.error && (await layerCovers(p, pts))) return { kind: "apply", source: src, prep: p, operation: { ...p.record, rule: "site" } };
    }
    const r = await tools.transformation_options({ source: String(src.base), target: "4326", vertices: pts });
    if (r.not_checked || r.error) throw new Error(r.not_checked || r.error);
    if (r.same_base) return { kind: "none", source: src };
    if (parametric) {
      const o = (r.options || []).find((x) => x.contains && x.can_apply && !x.grid_file && x.accuracy_m != null && x.accuracy_m <= ASK_ABOVE_M);
      if (!o) return { kind: "unavailable", source: src, why: "no transformation without a grid covers the site" };
      const p = await prepFor(o.code, src.base);
      if (p.error) return { kind: "unavailable", source: src, why: p.error };
      return { kind: "apply", source: src, prep: p, operation: { ...withChoice(p.record, { ...r, chosen: o.code, rule: "ranked" }), parametric: true } };
    }
    if (r.ask || !r.chosen) return { kind: "unavailable", source: src, why: r.why };
    const p = await prepFor(r.chosen, src.base);
    if (p.error) return { kind: "unavailable", source: src, why: p.error };
    return { kind: "apply", source: src, prep: p, operation: withChoice(p.record, r) };
  }
  // Does a prepared operation's area hold every [lon, lat] (R1, by its method's rule), and its grid where it has one?
  async function layerCovers(prep, pts) {
    if (!pts.length) return true;
    const a = await areaCheck(prep, pts);
    if (!a.ok) return false;
    return prep.grid ? pts.every((p) => prep.grid.covers(p)) : true;
  }
  Object.defineProperty(tools, "layerGeodesy", { value: { plan: layerPlan, covers: layerCovers, available: !!epsg }, enumerable: false });

  // For site files only (not a tool the analyst sees): kept off the enumerable keys so it isn't copied into the tools.
  Object.defineProperty(tools, "fileGeodesy", { value: { plan, useOperation, findByName, available: !!epsg }, enumerable: false });
  // For the presentation CRS (js/presentation.js, invariant 10) and the cross-check (js/crosscheck.js): the same
  // registry reads and the same choosing as everything else, never a second route to a datum shift.
  // reach({ code, lonlat }): how to get from WGS 84 to a CRS at a place, in code, as section 4 of the skill says, with
  // "choose" (nobody is asked: a display system that can't be reached falls back, and says why).
  async function reach({ code, lonlat, vertices }) {
    const crs = await describeCrs(code);
    const r = await tools.transformation_options({ source: String(code), target: "4326", lonlat, vertices });
    if (r.not_checked || r.error) return { crs, error: r.not_checked || r.error };
    if (r.same_base) return { crs, kind: "conversion", note: "Same datum as WGS 84: a conversion (projection) only, nothing to choose." };
    if (r.ask || !r.chosen) return { crs, kind: "none", why: r.why, recommended: r.recommended };
    const toGrid = await prepareOperation(r.chosen, 4326, r.source.base);
    const toWgs = await prepareOperation(r.chosen, r.source.base, 4326);
    if (toGrid.error || toWgs.error) return { crs, kind: "none", why: toGrid.error || toWgs.error };
    const out = { crs, kind: "transformation", base: r.source.base, why: r.why, operation: withChoice(toGrid.record, r), toGrid: toGrid.apply, toWgs: toWgs.apply };
    try { await gridAround(out, [toGrid, toWgs], vertices?.length ? vertices : [lonlat]); }
    catch (e) { return { crs, kind: "none", why: `The grid for EPSG:${r.chosen} couldn't be read (${String(e.message || e).slice(0, 80)}).` }; }
    return out;
  }
  // An output reaches out to the run's furthest distance (never past 50 km), so a grid's tiles are loaded for the site
  // grown by OUTPUT_REACH_KM, once, and named in the operation's record so a page drawing the run later loads the same.
  async function gridAround(out, preps, pts) {
    if (!preps[0].grid) return;
    const box = M.boxKm(boxOfPoints(uniqueVertices(pts)), OUTPUT_REACH_KM);
    for (const p of preps) await p.load(box);
    // The grid is indexed in its source CRS (OSGB36 for OSTN15), so the site's WGS 84 vertices are taken there first.
    const onGrid = preps[0].apply(uniqueVertices(pts).map(([lon, lat]) => [lat, lon])).filter(([a]) => Number.isFinite(a)).map(([lat, lon]) => [lon, lat]);
    modelNote(preps[0].record, preps[0].grid, onGrid);
    out.operation.grid = { ...preps[0].record.grid };
  }
  // The operation a run recorded, rebuilt by its code (an output drawing that run's maps): nothing is chosen again.
  // tiles: the grid tiles the record names (presentation_crs.operation.grid.tiles); near: points or a box to load.
  async function reachWith({ operation, base, tiles = null, near = null }) {
    const toGrid = await prepareOperation(+operation, 4326, +base);
    const toWgs = await prepareOperation(+operation, +base, 4326);
    if (toGrid.error || toWgs.error) throw new Error(toGrid.error || toWgs.error);
    const out = { operation: toGrid.record, toGrid: toGrid.apply, toWgs: toWgs.apply, grid: toGrid.grid || null };
    if (toGrid.grid) {
      if (tiles?.length) { await toGrid.grid.loadTiles(tiles); toGrid.record.grid.tiles = [...tiles]; }
      if (near) await gridAround(out, [toGrid, toWgs], Array.isArray(near[0]) ? near : [[near[0], near[1]], [near[2], near[3]]]);
    }
    return out;
  }
  Object.defineProperty(tools, "presentationGeodesy", { value: { reach, reachWith, describe: describeCrs, available: !!epsg }, enumerable: false });
  return tools;
}
