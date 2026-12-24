// The native-reading core (phase B, 12 Dec 2026; claude/phase-b-native-design-2026-12-12.md, "Reviews", change 1).
// One route from coordinates in a source's own CRS to WGS 84, for every reader: site files (js/fileimport.js), the
// geodetic cross-check (js/crosscheck.js), service sites (js/servicesite.js) and, once the atlas answers natively,
// fetched features. Six steps, each here once:
//   definition  the projection alone, on the source's own datum (a .prj's text, or an EPSG code from the grid table)
//   unproject   grid coordinates to longitude and latitude on that datum, never with a shift proj4 knows itself
//   plan        the datum transformation, chosen by js/epsgtools.js for every vertex (invariant 1, R1)
//   load grid   a grid operation's tiles where the data is (inside plan)
//   apply       js/transform.js's maths, through the prepared operation
//   record      the operation's record from js/epsgtools.js (operationRecord), with the rule that chose it
// It holds no datum parameters and picks nothing itself (invariant 1). Projection maths on one datum lives here, which
// is why invariant 10's proj4 allow-list names this file. No DOM, no network but the registry through the tools.
import { definitionOf, ellipsoidalOf, gridCodes } from "./presentation.js";

// ---- geometry helpers: [lon, lat] or [x, y] at any depth ----------------------------------------------------------
export function coordsOf(g) {
  const out = [];
  const walk = (c) => (typeof c[0] === "number" ? out.push(c) : c.forEach(walk));
  walk(g.coordinates);
  return out;
}
export function mapCoords(g, f) {
  const walk = (c) => (typeof c[0] === "number" ? f(c) : c.map(walk));
  return { type: g.type, coordinates: walk(g.coordinates) };
}

// ---- definition ---------------------------------------------------------------------------------------------------
// From a .prj's WKT or a proj string: grid coordinates to longitude and latitude on the source's own datum, with no
// datum shift (a .prj's TOWGS84 and proj4's own tables are dropped), so the shift is chosen from the registry and
// applied once with Tobler's own maths. null when the text can't be read.
export function projectionOnly(proj4, text) {
  try {
    proj4.defs("TOBLER_FILE_SRC", text);
    const def = { ...proj4.defs("TOBLER_FILE_SRC"), datumCode: "none" };
    delete def.datum_params; delete def.nadgrids; // proj4 keeps a .prj's shift in datum_params
    const src = proj4.Proj(def);
    if (src.projName === "longlat") return (c) => [c[0], c[1]]; // already longitude and latitude on its own datum
    const t = proj4(src, proj4.Proj(`+proj=longlat +a=${src.a} +b=${src.b} +no_defs`));
    return (c) => t.forward([c[0], c[1]]);
  } catch { return null; }
}
// The grid table's projection for an EPSG code, as a proj string with its name, for a reader that builds its own
// converter (a GeoJSON or service layer naming a code): { def, name } or null. Projection only, never a shift.
export function projectionFor(code, grids) {
  const def = definitionOf(+code, grids);
  return def ? { def: def.projection, name: `${def.name} (EPSG:${def.code})` } : null;
}
// From an EPSG code the grid table (catalogue/grids.json) or WGS 84 / UTM defines: { code, name, base, unproject, project }.
// project is the same projection the other way, from longitude and latitude on that datum: never from WGS 84.
// null for any other code (phase B falls back to the publisher's WGS 84 for those, and says so).
export function definitionFromCode(proj4, code, grids) {
  const def = definitionOf(code, grids);
  if (!def) return null;
  const p = proj4(ellipsoidalOf(def.projection), def.projection);
  return { code: def.code, name: def.name, base: def.base, unproject: (c) => p.inverse([c[0], c[1]]), project: (c) => p.forward([c[0], c[1]]) };
}

// ---- fetched layers (phase B, 12 Dec 2026) ------------------------------------------------------------------------
// What a fetched layer can be read in: the grid table's grids and UTM (definitionFromCode), plus catalogue/
// readable-crs.json's projected systems, geographic systems (read as longitude and latitude on their own datum) and
// declared systems (WGS 84 and Web Mercator: no datum to transform). Projection only, never a shift (invariant 1).
// kind: "projected" | "geographic" | "declared". null for anything else (the layer falls back to the publisher's
// server, and says so).
const zoneOf = (z, code) => (z && code - z.code_base >= z.from && code - z.code_base <= z.to ? code - z.code_base : null);
export function readableDefinition(proj4, code, grids, readable) {
  code = +code;
  const fromTable = definitionFromCode(proj4, code, grids);
  if (fromTable) return { ...fromTable, kind: fromTable.base === 4326 ? "conversion" : "projected" };
  for (const r of readable?.projected || []) {
    const zone = zoneOf(r.zones, code);
    const def = r.crs?.code === code ? r.crs : zone != null ? { code, name: r.zones.name.replace("{zone}", zone), base: r.zones.base, projection: r.zones.projection.replace("{zone}", zone) } : null;
    if (!def) continue;
    const p = proj4(ellipsoidalOf(def.projection), def.projection);
    return { code, name: def.name, base: def.base, kind: "projected", unproject: (c) => p.inverse([c[0], c[1]]) };
  }
  const geo = (readable?.geographic || []).find((g) => g.code === code);
  if (geo) return { code, name: geo.name, base: code, kind: "geographic", unproject: (c) => [c[0], c[1]] };
  const dec = (readable?.declared || []).find((g) => g.code === code);
  if (dec) {
    if (code === 4326) return { code, name: dec.name, base: 4326, kind: "declared", unproject: (c) => [c[0], c[1]] };
    const p = proj4(dec.projection, "+proj=longlat +datum=WGS84 +no_defs");
    return { code, name: dec.name, base: 4326, kind: "declared", unproject: (c) => p.forward([c[0], c[1]]) };
  }
  return null;
}
// The EPSG codes readableDefinition can read, for the atlas's accept_crs (UTM zones as ranges, so every one is named).
export function readableCodes(grids, readable) {
  const out = new Set(gridCodes(grids));
  for (let z = 1; z <= 60; z++) { out.add(32600 + z); out.add(32700 + z); }
  for (const r of readable?.projected || []) {
    if (r.crs?.code) out.add(r.crs.code);
    if (r.zones) { for (let z = r.zones.from; z <= r.zones.to; z++) out.add(r.zones.code_base + z); out.add(r.zones.base); }
  }
  for (const g of [...(readable?.geographic || []), ...(readable?.declared || [])]) out.add(g.code);
  return [...out].filter(Boolean).sort((a, b) => a - b);
}

// Densify before transforming (the geodesist's edge finding): an edge whose ends are over maxKm apart on the ground
// gets vertices interpolated in the source's own plane, so a line drawn straight in a national grid stays straight in
// it once in WGS 84. distanceKm([lon, lat], [lon, lat]) is js/measure.js's (passed in: this file measures nothing).
// Projected sources only; a geographic source's edges are straight in longitude and latitude already.
export function densify(g, unproject, distanceKm, maxKm = 1) {
  const line = (pts) => {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const km = distanceKm(unproject(a), unproject(b));
      const n = km > maxKm ? Math.ceil(km / maxKm) : 1;
      for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
      out.push(b);
    }
    return out;
  };
  const walk = (c, depth) => (depth === 1 ? line(c) : c.map((x) => walk(x, depth - 1)));
  const depth = { LineString: 1, MultiPoint: 0, Polygon: 2, MultiLineString: 2, MultiPolygon: 3 }[g.type];
  if (!depth) return g;
  return { type: g.type, coordinates: walk(g.coordinates, depth) };
}

// ---- apply --------------------------------------------------------------------------------------------------------
// A prepared operation ([lat, lon] in, [lat, lon] out) on a geometry in [lon, lat].
export function applyGeographic(g, apply) {
  const pts = coordsOf(g);
  const out = apply(pts.map(([lon, lat]) => [lat, lon]));
  let i = 0;
  return mapCoords(g, () => { const [la, lo] = out[i++]; return [lo, la]; });
}

// ---- the whole route ----------------------------------------------------------------------------------------------
// geoms: geometries in the source's own coordinates. unproject: a definition's (projectionOnly or definitionFromCode).
// source: the EPSG code the data is in (projected or geographic). geodesy: the EPSG tools' fileGeodesy.
// vertices (optional): the [lon, lat] points the operation's area is tested at; by default every vertex on the
// source's own datum (R1). lonlat (optional): where the data is, when vertices are given elsewhere.
// Returns one of:
//   { kind: "none", source, geoms }                       same datum as WGS 84: the projection alone
//   { kind: "apply", source, geoms, operation, why }      shifted by the chosen operation; operation is its record
//   { kind: "ask", source, geoms, why, recommended, options }  nothing Tobler may apply without the person: geoms are
//                                                         on the source's own datum, unshifted, and must say so
// Throws when the registry can't be read; the caller says what that means for its data.
export async function toWgs84({ geoms, unproject, source, geodesy, vertices = null, lonlat = null }) {
  const onDatum = geoms.map((g) => mapCoords(g, unproject));
  const pts = vertices || onDatum.flatMap(coordsOf);
  const pl = await geodesy.plan({ source, lonlat: lonlat || pts[0], vertices: pts });
  if (pl.kind === "none") return { kind: "none", source: pl.source, geoms: onDatum };
  if (pl.kind === "apply") return { kind: "apply", source: pl.source, geoms: onDatum.map((g) => applyGeographic(g, pl.apply)), operation: pl.operation, why: pl.why, apply: pl.apply };
  return { kind: "ask", source: pl.source, geoms: onDatum, why: pl.why, recommended: pl.recommended, options: pl.options };
}

// The same, with an operation the person chose (one of the options, or another applicable code between the same
// CRSs): held to every vertex's area like any other (R1), recorded with rule "person".
export async function toWgs84With({ geoms, unproject, source, operation, geodesy }) {
  const onDatum = geoms.map((g) => mapCoords(g, unproject));
  const pl = await geodesy.useOperation({ source, operation, vertices: onDatum.flatMap(coordsOf) });
  return { kind: "apply", source: pl.source, geoms: onDatum.map((g) => applyGeographic(g, pl.apply)), operation: pl.operation };
}
