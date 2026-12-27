// The data pack (plan step 2e): one zip a consultant can open in their own GIS. A GeoPackage (the site, the distance
// bands, the features found, and the checks, findings and sources as tables), the same tables as CSV, a QGIS project
// with the publishers' services wired in, the run record and a README. Built in the browser from the run alone; no DOM.
//
// Coordinates (Rob, 29 Nov): the features go in as the run stores them, WGS 84 (invariant 2). Since phase B (12 Dec)
// most layers are read in their own coordinates and taken to WGS 84 by Tobler; sources.csv says how each layer's
// positions were reached (positions, its accuracy and the operation), so a GIS can take them back the same way. The QGIS project opens in the run's
// presentation CRS (invariant 10), so it reads as the report and the series do; QGIS reprojects for display. A run
// with no presentation CRS (older runs), or whose projector can't be made, gets a project in WGS 84 and says why.
//
// Licences (Rob, 29 Nov): features from openly licensed layers are copied; the rest go as links only (service and
// licence in sources.csv), unless the person ticks "also copy…", and then each copy says its licence class. The site
// and the bands are the person's and Tobler's own, always copied.
import * as turf from "./vendor/turf.js";
import { classifyLicence } from "./licence.js";
import { attributionLines } from "./attribution.js";
import { topicOf, topicInfo } from "./findings.js";
import { checksView } from "./checks.js";
import { runRings } from "./reach.js";
import { presentationLine, crsDefinition, gridUnits } from "./presentation.js";
import { CLASSES, inSentence, riskLine } from "./relevance.js";
import { dist as unitDist, kmMetric as distWords, setMetric, areaMetric } from "./units.js";
// A finding's line as printed, in metres as the pack records: the place words are code's, the rest the analyst's.
const findingLine = (fl) => riskLine(fl, (km) => unitDist(km, "metric"));
import { whereWords, isOnSite } from "./relation.js";
import { statementOf, cellsOf, whyOf, line as statementLine } from "./statement.js";
import { DISCLAIMER } from "./disclaimer.js";
import { runJoins, entityGroups } from "./joins.js";
import { collectShapes } from "./collect.js";
import { qgisConnections, connectionsReadme, OSM_TILES } from "./qgisconnections.js";
import * as M from "./measure.js";
import { serviceOf, nativeCode } from "./nativefeatures.js";
import { analysisName } from "./runname.js";
export { serviceOf, nativeCode };

export const PACK_VERSION = "1";
const NOTE_UNREAD = "Your note on this site, if it has one, couldn't be read when this was made.";

// ---- licences -------------------------------------------------------------------------------------------------------

const CLASS_WORDS = {
  open: "open licence", "share-alike": "open, share-alike (what's made from it carries the same licence)", "esri-mla": "Esri Master License Agreement", "non-commercial": "non-commercial only",
  unknown: "licence not stated", stated: "licence stated but not a recognised open one",
};
// Whether a layer's features go into the pack. more: the person ticked "also copy layers whose licence isn't
// confirmed for commercial use".
export function copyRule(licence, { more = false } = {}) {
  const cls = classifyLicence(licence).class;
  if (cls === "open") return { copy: true, class: cls };
  // Share-alike (13 Dec): copied, as open data is, and the pack says what that means for what's made from it.
  if (cls === "share-alike") return { copy: true, class: cls, note: "share-alike licence (CC BY-SA): this copy, and maps or data made from it, must be shared under the same licence, with attribution" };
  if (more) return { copy: true, class: cls, note: `copied at the person's request; ${CLASS_WORDS[cls]}: check before any commercial use` };
  return { copy: false, class: cls, why: `${CLASS_WORDS[cls]}, so not copied: open the service from its link` };
}

// ---- geometry: projection, WKB, GeoPackage binary -----------------------------------------------------------------

const KIND = { Point: "point", MultiPoint: "point", LineString: "line", MultiLineString: "line", Polygon: "polygon", MultiPolygon: "polygon" };
const MULTI = { point: "MULTIPOINT", line: "MULTILINESTRING", polygon: "MULTIPOLYGON" };
export const kindOf = (g) => (g ? KIND[g.type] || null : null);

// Every geometry of a kind goes in as its multi form, so one table holds one declared type.
export function toMulti(g) {
  if (g.type === "Point") return { type: "MultiPoint", coordinates: [g.coordinates] };
  if (g.type === "LineString") return { type: "MultiLineString", coordinates: [g.coordinates] };
  if (g.type === "Polygon") return { type: "MultiPolygon", coordinates: [g.coordinates] };
  return g;
}

// Well-known binary, little-endian, 2D.
export function wkb(g) {
  const parts = [];
  let size = 0;
  const push = (buf) => { parts.push(buf); size += buf.byteLength; };
  const head = (type) => { const b = new DataView(new ArrayBuffer(5)); b.setUint8(0, 1); b.setUint32(1, type, true); push(b.buffer); };
  const u32 = (n) => { const b = new DataView(new ArrayBuffer(4)); b.setUint32(0, n, true); push(b.buffer); };
  const pts = (list) => { const b = new DataView(new ArrayBuffer(16 * list.length)); list.forEach(([x, y], i) => { b.setFloat64(i * 16, x, true); b.setFloat64(i * 16 + 8, y, true); }); push(b.buffer); };
  const point = (c) => { head(1); pts([c]); };
  const line = (c) => { head(2); u32(c.length); pts(c); };
  const poly = (c) => { head(3); u32(c.length); for (const ring of c) { u32(ring.length); pts(ring); } };
  const multi = (type, list, one) => { head(type); u32(list.length); list.forEach(one); };
  switch (g.type) {
    case "Point": point(g.coordinates); break;
    case "LineString": line(g.coordinates); break;
    case "Polygon": poly(g.coordinates); break;
    case "MultiPoint": multi(4, g.coordinates, point); break;
    case "MultiLineString": multi(5, g.coordinates, line); break;
    case "MultiPolygon": multi(6, g.coordinates, poly); break;
    default: throw new Error(`No WKB for ${g.type}`);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(new Uint8Array(p), at); at += p.byteLength; }
  return out;
}

export function envelope(g) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => { if (typeof c[0] === "number") { x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]); } else c.forEach(walk); };
  walk(g.coordinates);
  return [x0, y0, x1, y1];
}

// The GeoPackage geometry blob (GeoPackage 1.2, section 2.1.3): "GP", version 0, flags (little-endian, xy envelope),
// the srs id, the envelope, then the WKB.
export function gpkgGeometry(g, srsId) {
  const body = wkb(g);
  const h = new DataView(new ArrayBuffer(8 + 32));
  h.setUint8(0, 0x47); h.setUint8(1, 0x50); h.setUint8(2, 0); h.setUint8(3, 0b00000011);
  h.setInt32(4, srsId, true);
  const [x0, y0, x1, y1] = envelope(g);
  [x0, x1, y0, y1].forEach((v, i) => h.setFloat64(8 + i * 8, v, true)); // the spec's order: minx, maxx, miny, maxy
  const out = new Uint8Array(40 + body.length);
  out.set(new Uint8Array(h.buffer), 0); out.set(body, 40);
  return out;
}

// ---- the GeoPackage itself ---------------------------------------------------------------------------------------

// WGS 84 must be in every GeoPackage (the spec's required rows), so its definition is written here; it's a definition,
// not a datum shift (invariant 1). Every other CRS's definition comes from the EPSG registry at download time.
export const WGS84_WKT = 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]],AUTHORITY["EPSG","6326"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4326"]]';

// A CRS for the QGIS project, by EPSG code: its name and its projection alone (js/presentation.js's crsDefinition),
// which QGIS matches to its own EPSG record (tested in QGIS 3.34 for 27700, 4326, 3857 and a UTM zone). WGS 84 also
// carries its WKT, as the GeoPackage needs it. null for a code Tobler can't define.
export function crsFor(code, grids) {
  const d = crsDefinition(code, grids);
  return d ? { id: d.code, name: d.name, wkt: d.code === 4326 ? WGS84_WKT : "", proj4: d.projection } : null;
}
// "EPSG:27700", "27700", "27700,4326" (an OGC service lists several; the first is its own): the code, or null.

const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
export const tableName = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || "layer";

// layers: [{ table, title, description, kind, fields: [[name, "TEXT"|"REAL"|"INTEGER"]], rows: [{ geom, props }] }]
// tables: [{ table, title, description, fields, rows: [props] }] (attributes only). srs: { id, name, wkt }.
export function writeGeoPackage(SQL, { srs, layers, tables, now }) {
  const db = new SQL.Database();
  try {
    db.run("PRAGMA application_id = 1196444487"); // "GPKG"
    db.run("PRAGMA user_version = 10200");
    db.run(`CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER NOT NULL PRIMARY KEY, organization TEXT NOT NULL,
      organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT)`);
    db.run(`CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE,
      description TEXT DEFAULT '', last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), min_x DOUBLE, min_y DOUBLE,
      max_x DOUBLE, max_y DOUBLE, srs_id INTEGER, CONSTRAINT fk_gc_r_srs_id FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys(srs_id))`);
    db.run(`CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL, column_name TEXT NOT NULL, geometry_type_name TEXT NOT NULL,
      srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL, CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name),
      CONSTRAINT fk_gc_tn FOREIGN KEY (table_name) REFERENCES gpkg_contents(table_name), CONSTRAINT fk_gc_srs FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys (srs_id))`);
    const ins = db.prepare("INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)");
    ins.run(["Undefined cartesian SRS", -1, "NONE", -1, "undefined", "undefined cartesian coordinate reference system"]);
    ins.run(["Undefined geographic SRS", 0, "NONE", 0, "undefined", "undefined geographic coordinate reference system"]);
    ins.run(["WGS 84", 4326, "EPSG", 4326, WGS84_WKT, "longitude/latitude coordinates in decimal degrees on the WGS 84 spheroid"]);
    if (srs.id !== 4326) ins.run([srs.name, srs.id, "EPSG", srs.id, srs.wkt || "undefined", srs.description || null]);
    ins.free();
    const stamp = now.replace(/\.\d+Z$|Z$/, "") + ".000Z";
    const contents = db.prepare("INSERT INTO gpkg_contents VALUES (?,?,?,?,?,?,?,?,?,?)");
    for (const L of layers) {
      const cols = L.fields.map(([n, t]) => `${ident(n)} ${t}`).join(", ");
      db.run(`CREATE TABLE ${ident(L.table)} (fid INTEGER PRIMARY KEY AUTOINCREMENT, geom ${MULTI[L.kind]}${cols ? ", " + cols : ""})`);
      const st = db.prepare(`INSERT INTO ${ident(L.table)} (geom${L.fields.map(([n]) => ", " + ident(n)).join("")}) VALUES (?${", ?".repeat(L.fields.length)})`);
      let box = null;
      for (const r of L.rows) {
        const g = toMulti(r.geom);
        const e = envelope(g);
        box = box ? [Math.min(box[0], e[0]), Math.min(box[1], e[1]), Math.max(box[2], e[2]), Math.max(box[3], e[3])] : e;
        st.run([gpkgGeometry(g, srs.id), ...L.fields.map(([n]) => cell(r.props[n]))]);
      }
      st.free();
      contents.run([L.table, "features", L.title, L.description || "", stamp, ...(box || [null, null, null, null]), srs.id]);
      db.run("INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,0,0)", [L.table, "geom", MULTI[L.kind], srs.id]);
    }
    for (const T of tables) {
      db.run(`CREATE TABLE ${ident(T.table)} (fid INTEGER PRIMARY KEY AUTOINCREMENT, ${T.fields.map(([n, t]) => `${ident(n)} ${t}`).join(", ")})`);
      const st = db.prepare(`INSERT INTO ${ident(T.table)} (${T.fields.map(([n]) => ident(n)).join(", ")}) VALUES (${T.fields.map(() => "?").join(", ")})`);
      for (const r of T.rows) st.run(T.fields.map(([n]) => cell(r[n])));
      st.free();
      contents.run([T.table, "attributes", T.title, T.description || "", stamp, null, null, null, null, null]);
    }
    contents.free();
    return db.export();
  } finally { db.close(); }
}
const cell = (v) => (v == null || v === "" ? null : typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "object" ? JSON.stringify(v) : v);

// ---- CSV ---------------------------------------------------------------------------------------------------------

// RFC 4180, with a byte-order mark so Excel reads the en dashes and accents as UTF-8.
export function csv(fields, rows) {
  const q = (v) => { const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "﻿" + [fields.map(([n]) => q(n)).join(","), ...rows.map((r) => fields.map(([n]) => q(r[n])).join(","))].join("\r\n") + "\r\n";
}

// ---- what goes in: the run read into rows ------------------------------------------------------------------------

export const slugOf = (s) => String(s || "run").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 40) || "run";
const isoDay = (s) => (s ? String(s).slice(0, 10) : "");
const km2m = (km) => (km == null || !Number.isFinite(+km) ? null : Math.round(+km * 1000));

// The services behind the run's checks, by atlas id (one row each), plus the layers that had none (Tobler's copy of
// OpenStreetMap, Tobler's own tools).
export function sourcesOfRun(record) {
  const r = record.tobler_run;
  const J = runJoins(record);
  const byKey = new Map();
  const add = (s, checkId) => {
    if (!s?.dataset && !s?.atlas_id) return;
    // One row per layer, by js/joins.js's key (atlas id, else query); a record from before step 4 as it always was.
    const key = J.legacy ? s.atlas_id || `${s.tool || ""}|${s.dataset}` : J.layerKey(s);
    if (!byKey.has(key)) byKey.set(key, { atlas_id: s.atlas_id || "", tool: s.tool || "", dataset: s.dataset || "", publisher: s.publisher || "", licence: s.licence || "", queried: isoDay(s.checked_at), checks: [], ...(s.query ? { query: s.query } : {}) });
    const x = byKey.get(key);
    if (checkId && !x.checks.includes(checkId)) x.checks.push(checkId);
    if (s.positions && !x.positions) x.positions = s.positions;
    if (!x.licence && s.licence) x.licence = s.licence;
    if (s.checked_at && isoDay(s.checked_at) > x.queried) x.queried = isoDay(s.checked_at);
  };
  for (const c of r.checks || []) for (const s of c.sources?.length ? c.sources : c.source ? [c.source] : []) add(s, c.id);
  // Features from layers no check names (brought in after an offer, the analyst's own): their own layer, by its query
  // (js/joins.js; by title for a record from before step 4).
  const layerOf = new Map([...byKey.values()].map((x) => [J.layerKey(x), x]));
  for (const f of record.features || []) {
    const p = f.properties || {};
    if (p.role !== "evidence" || !p.dataset) continue;
    const src = J.sourceOf(p);
    const k = J.layerKey(src || p);
    // A check's record with no licence takes the one its features carry (each feature keeps its source's licence).
    const had = layerOf.get(k);
    if (had) { if (!had.licence && p.licence) had.licence = p.licence; continue; }
    add({ ...(src?.atlas_id ? { atlas_id: src.atlas_id } : {}), ...(src?.query && !src?.tool ? { query: src.query } : {}), dataset: p.dataset, publisher: p.publisher, licence: p.licence, checked_at: p.checked_at });
    const added = [...byKey.values()].at(-1);
    layerOf.set(k, added);
  }
  return [...byKey.values()];
}

// Which findings cite each feature: by id, and a finding that cites a whole check takes every feature the check read
// (js/joins.js: by query; before step 4 by the check's "; "-joined title, which dropped multi-source checks).
function citations(record, J) {
  const out = new Map();
  for (const f of record.features || []) if (f.properties?.role === "evidence") { const ids = J.flagsOf(f.properties); if (ids.length) out.set(f.properties.fid, ids); }
  return out;
}

// Rich attributes (Rob, 29 Nov): what a GIS analyst needs to query and check each feature without the report: the
// measured distance and how the report words it, the check that found it and how far it looked, the findings that cite
// it, a summary and description for popups (written by code from these values), the lineage of every value, and which
// part, if any, is the AI's.
const FEATURE_FIELDS = [["tobler_id", "TEXT"], ["entity", "TEXT"], ["parts", "INTEGER"], ["name", "TEXT"], ["summary", "TEXT"], ["description", "TEXT"], ["type", "TEXT"], ["topic", "TEXT"],
  ["check_id", "TEXT"], ["check", "TEXT"], ["distance_m", "INTEGER"], ["on_site", "INTEGER"], ["where_in_report", "TEXT"], ["band", "TEXT"],
  ["relation", "TEXT"], ["on_edge_within_m", "REAL"], ["site_share_pct", "REAL"], ["area_ha", "REAL"], ["looked_out_to_m", "INTEGER"], ["reach_set_by", "TEXT"],
  ["findings", "TEXT"], ["finding_class", "TEXT"], ["finding_lines", "TEXT"], ["finding_words_ai", "TEXT"],
  ["dataset", "TEXT"], ["publisher", "TEXT"], ["licence", "TEXT"], ["licence_class", "TEXT"], ["licence_note", "TEXT"], ["service_url", "TEXT"],
  ["checked_at", "TEXT"], ["details", "TEXT"], ["lineage", "TEXT"], ["ai_part", "TEXT"]];
const PART_FIELDS = [["entity", "TEXT"], ["tobler_id", "TEXT"], ["row_tobler_id", "TEXT"], ["name", "TEXT"], ["distance_m", "INTEGER"], ["relation", "TEXT"], ["dataset", "TEXT"], ["publisher", "TEXT"], ["details", "TEXT"]];
const CHECK_FIELDS = [["check_id", "TEXT"], ["topic", "TEXT"], ["check", "TEXT"], ["must", "INTEGER"], ["result", "TEXT"], ["state", "TEXT"],
  ["count", "INTEGER"], ["count_is", "TEXT"], ["nearest", "TEXT"], ["nearest_m", "INTEGER"], ["qualifiers", "TEXT"], ["query_completeness", "TEXT"], ["query_reason", "TEXT"], ["service_limit", "INTEGER"], ["whole_within_m", "INTEGER"], ["present_in_bands", "TEXT"], ["looked_out_to_m", "INTEGER"],
  ["reach_set_by", "TEXT"], ["why_not_checked", "TEXT"], ["source", "TEXT"]];
const FINDING_FIELDS = [["finding", "TEXT"], ["topic", "TEXT"], ["class", "TEXT"], ["line", "TEXT"], ["what_the_analyst_wrote", "TEXT"], ["closest", "TEXT"],
  ["closest_m", "INTEGER"], ["cites", "TEXT"]];
const SOURCE_FIELDS = [["layer", "TEXT"], ["publisher", "TEXT"], ["licence", "TEXT"], ["licence_class", "TEXT"], ["attribution", "TEXT"], ["features_copied", "TEXT"],
  ["why_not_copied", "TEXT"], ["service_url", "TEXT"], ["service_type", "TEXT"], ["service_layer", "TEXT"], ["catalogue_page", "TEXT"],
  ["service_crs", "TEXT"], ["positions", "TEXT"], ["positions_accuracy_m", "REAL"], ["positions_operation", "TEXT"], ["atlas_id", "TEXT"], ["queried", "TEXT"], ["used_by_checks", "TEXT"], ["service_lookup", "TEXT"]];
const ABOUT_FIELDS = [["key", "TEXT"], ["value", "TEXT"]];

const SERVICE_WORDS = { "arcgis-featureserver": "ArcGIS feature service", "arcgis-mapserver": "ArcGIS map service", wfs: "WFS", "ogc-api-features": "OGC API Features", geojson: "GeoJSON file", wms: "WMS", "wms-feature-info": "WMS (features read through GetFeatureInfo)", tiles: "Tobler's pinned copy (tiled GeoJSON, each tile hash-checked)" };

// Each source's service: from the run's own kept record (record.tobler_run.layers, invariant 15) where the run has
// one; only a run from before kept records asks the atlas (get_dataset), a few at a time, and says it looked today.
// A failure is said per source.
export async function lookUpServices(sources, atlas, { n = 6, timeoutMs = 15000, layers = null, now = () => new Date().toISOString() } = {}) {
  const ids = [...new Set(sources.map((s) => s.atlas_id).filter(Boolean))];
  const out = new Map();
  const ask = [];
  for (const id of ids) {
    const k = layers?.[id];
    if (k?.service) out.set(id, { protocol: k.service.protocol, url: k.service.url, layer: k.service.layer || "", catalogue_page: k.catalogue_page || "",
      ...(k.stored_crs ? { native_crs: k.stored_crs } : {}), ...(k.attribution ? { attribution: k.attribution } : {}), kept: k.taken || null });
    else ask.push(id);
  }
  let i = 0;
  const worker = async () => {
    while (i < ask.length) {
      const id = ask[i++];
      try {
        const d = await Promise.race([atlas("get_dataset", { id }), new Promise((_, no) => setTimeout(() => no(new Error("Tobler's data catalogue didn't answer in time")), timeoutMs))]);
        out.set(id, { ...(serviceOf(d) || { error: "Tobler's data catalogue lists no feature service for this layer" }), ...(d?.attribution ? { attribution: String(d.attribution).trim() } : {}), looked_up: now().slice(0, 10) });
      } catch (e) { out.set(id, { error: `Tobler's data catalogue couldn't be asked (${String(e.message || e).slice(0, 120)})` }); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, ask.length) }, worker));
  return out;
}

// ---- the pack ----------------------------------------------------------------------------------------------------

// The checks table (checks.csv and the GeoPackage's checks), one row per check, worded as the report words it. Also the
// workspace's Data tab (js/ws/datatab.js), so the tab and the pack can't say different things.
export function checkTableRows(record) {
  const r = record.tobler_run;
  const topicLabel = (t) => r.topic_labels?.[t] || topicInfo(t)?.label || t;
  const cv = checksView(r) || { groups: [] };
  const lineOf = new Map(cv.groups.flatMap((g) => g.items.map((i) => [i.id, i.line])));
  return (r.checks || []).map((c) => ({
    check_id: c.id, topic: topicLabel(c.topic), check: c.label, must: !!c.must, result: lineOf.has(c.id) ? statementLine(statementOf(c), { caveat: true }) : "",
    ...((x) => ({ state: c.state === "not_checked" ? "not checked" : c.state, count: c.count ?? null, count_is: x.count_is, nearest: x.nearest, nearest_m: km2m(x.nearest_km), qualifiers: x.qualifiers, query_completeness: x.query_completeness, query_reason: x.query_reason, service_limit: x.service_limit, whole_within_m: x.whole_within_m, present_in_bands: x.present_in_bands }))(cellsOf(statementOf(c))),
    looked_out_to_m: km2m(c.reach_km), reach_set_by: c.reach_from || (c.reach_km != null ? "the check's default" : ""),
    why_not_checked: c.state === "not_checked" ? whyOf(statementOf(c)) : "",
    source: (c.sources?.length ? c.sources : c.source ? [c.source] : []).map((s) => s.dataset).filter(Boolean).join("; "),
  }));
}

// The sources table (sources.csv): one row per layer the run read. sources and rule as buildPack works them out (the
// Data tab passes neither); services: the publishers' service records, by atlas id, where looked up.
export function sourceTableRows(record, { sources = sourcesOfRun(record), more = false, services = new Map(), rule = null } = {}) {
  const J = runJoins(record);
  rule ||= new Map(sources.map((s) => [J.layerKey(s), copyRule(s.licence, { more })]));
  return sources.map((s) => {
    const lr = rule.get(J.layerKey(s));
    const svc = s.atlas_id ? services.get(s.atlas_id) : null;
    const osm = /^OpenStreetMap\b/i.test(s.dataset);
    return { layer: s.dataset, publisher: s.publisher, licence: s.licence || "not stated", licence_class: lr.class, attribution: svc?.attribution || "",
      features_copied: lr.copy ? "yes" : "no", why_not_copied: lr.copy ? "" : lr.why,
      service_url: svc?.url || (osm ? "https://www.openstreetmap.org" : ""), service_type: svc?.protocol ? SERVICE_WORDS[svc.protocol] || svc.protocol : osm ? "Tobler's copy of OpenStreetMap (no live service)" : "",
      service_layer: svc?.layer ?? "", catalogue_page: svc?.catalogue_page || "", atlas_id: s.atlas_id, queried: s.queried,
      // The CRS the layer was read in, from the run's own record (phase B); the atlas's get_dataset only where the run
      // didn't read natively. How its positions reached WGS 84: positions, its accuracy and the operation.
      service_crs: s.positions?.native_crs || (svc?.native_crs ? `EPSG:${svc.native_crs}` : ""),
      positions: s.positions?.status || "", positions_accuracy_m: s.positions?.accuracy_m ?? null,
      positions_operation: s.positions?.operation ? `${s.positions.operation.name} (EPSG:${s.positions.operation.code})` : "",
      used_by_checks: s.checks.join("; "), service_lookup: svc?.error || (s.atlas_id ? "" : s.tool ? `Tobler's own tool (${s.tool})` : osm ? "" : "no catalogue id in the analysis") };
  });
}

// Everything but the zip itself: { name, files: { path: string|Uint8Array }, summary }.
// opts: { full, SQL, projector (or null), why_no_projector, grids (catalogue/grids.json), services (Map from
//   lookUpServices), more, now, note (the person's note on the site as it is now, js/sitenote.js), noteError }
export function buildPack(record, opts) {
  const { full = false, SQL, projector = null, grids = null, services = new Map(), more = false, note = null, noteError = "", maps = { files: [], plain: [], none: "" }, now = new Date().toISOString() } = opts;
  const r = record.tobler_run;
  // Never a pack that looks whole and has no findings in it (invariant 4; js/shapesaway.js).
  if (r.shapes_away) throw new Error("this analysis's shapes aren't loaded just now. Show it on the map, then try again");
  const pc = r.presentation_crs || null;
  const slug = slugOf(r.site?.name);
  const name = `tobler-${r.id}-${slug}-data`;
  // The project's map units come from the run's recorded grid units (invariant 11), never assumed from the code.
  const gridCrs = projector && pc?.code ? { ...crsFor(pc.code, grids), units: gridUnits(pc).qgis } : null;
  const grid = gridCrs ? { ...gridCrs, fwd: projector.forward } : null;
  const data = { ...crsFor(4326), units: "degrees" };
  const view = gridCrs || data;
  const proj = (g) => g; // as stored

  // Sources and the licence rule, per layer.
  const sources = sourcesOfRun(record);
  // The licence rule per layer (Rob, 8 Dec: keyed by the layer, not its title; two layers with one title each keep
  // their own rule). A record from before step 4 has only titles, and keeps them (js/joins.js).
  const J = runJoins(record);
  const rule = new Map(sources.map((s) => [J.layerKey(s), copyRule(s.licence, { more })]));
  const ruleFor = (p) => rule.get(J.layerKey(J.sourceOf(p) || p)) || copyRule(p.licence, { more });

  // The site and the bands: always in.
  const site = (record.features || []).find((f) => f.properties?.role === "site");
  const layers = [];
  const add = (table, title, description, kind, fields, rows, topic = null) => { if (rows.length) layers.push({ table, title, description, kind, fields, rows, topic }); };
  if (site?.geometry) add("site", r.site?.role === "search_area" ? "Search area" : "Site", "The site as screened (the person's own outline, or as found).",
    kindOf(site.geometry), [["name", "TEXT"], ["summary", "TEXT"], ["description", "TEXT"], ["asset", "TEXT"], ["how_found", "TEXT"], ["area_ha", "REAL"], ["lineage", "TEXT"], ["ai_part", "TEXT"], ["note", "TEXT"], ["link", "TEXT"]],
    [{ geom: proj(site.geometry), props: { ...siteRow(r, now), note: note?.text || "", link: note?.link || "" } }]);
  const bandRows = [];
  if (site?.geometry && kindOf(site.geometry)) {
    let inner = site, from = 0;
    for (const km of runRings(r, "metric").filter((v) => v > 0)) {
      try {
        const outer = M.buffer(site, km, { steps: 64 });
        const ring = kindOf(site.geometry) === "polygon" || from > 0 ? turf.difference(turf.featureCollection([outer, inner])) : outer;
        if (ring?.geometry) {
          const band = bandText(from, km);
          bandRows.push({ geom: proj(ring.geometry), props: { band, from_m: km2m(from), to_m: km2m(km),
            summary: `Distance band ${band} from the site's edge.`,
            description: `The ${band} reporting band round ${r.site?.name || "the site"}: features whose measured distance from the site's edge falls in this range are reported in it. Bands are for reporting only, not a measure of risk.`,
            lineage: `Built by Tobler's code ${now} from the site's outline: a buffer of ${setMetric(km)} (buffered on the WGS 84 ellipsoid, 64 steps; drawn here, the distances themselves are measured per feature, along geodesics)${from > 0 ? `, less the ${distWords(from)} buffer` : ""}. The ladder of bands is Tobler's own. Run ${r.id}.`,
            ai_part: "None. Built by Tobler." } });
        }
        inner = outer; from = km;
      } catch { /* a band that can't be built is left out; the checks still say what's in it */ }
    }
  }
  add("distance_bands", "Distance bands", "The reporting bands round the site (buffers built by Tobler from the site's outline).", "polygon",
    [["band", "TEXT"], ["summary", "TEXT"], ["description", "TEXT"], ["from_m", "INTEGER"], ["to_m", "INTEGER"], ["lineage", "TEXT"], ["ai_part", "TEXT"]], bandRows);

  // Features found, by topic and geometry kind; copied or not by their layer's licence.
  const cited = citations(record, J);
  const flagsById = new Map((r.flags || []).map((fl) => [fl.id, fl]));
  // The check that read each feature, and its layer (js/joins.js).
  const checkOf = (p) => { const id = J.checksOf(p)[0]; const check = id ? (r.checks || []).find((c) => c.id === id) : null; return check ? { check, source: J.sourceOf(p) || {} } : null; };
  const groups = new Map();
  const leftOut = new Map();
  let copied = 0, notCopied = 0;
  const topicLabel = (t) => r.topic_labels?.[t] || topicInfo(t)?.label || t;
  // One row per entity per layer and kind of shape (the entity, step 6): its parts collected into one multi-part shape
  // (never unioned), so the pack's rows match the check's count; split by layer so each row keeps one licence rule
  // (invariant 5). Its parts, one row each, are in the entity_parts table. The row reads as the card does: the check's
  // feature's relation (a stream's length on the site, not its nearest way's).
  const ents = entityGroups(record);
  const checkFeat = new Map((r.checks || []).flatMap((c) => (c.features || []).filter((x) => x.fid).map((x) => [x.fid, x])));
  const bundles = new Map();
  const partRows = [];
  for (const f of record.features || []) {
    const p = f.properties || {};
    if (p.role !== "evidence" || !f.geometry || !kindOf(f.geometry)) continue;
    const lr = ruleFor(p);
    if (!lr.copy) {
      notCopied++;
      const k = J.layerKey(J.sourceOf(p) || p);
      const was = leftOut.get(k) || { dataset: p.dataset, n: 0, licence: sources.find((x) => J.layerKey(x) === k)?.licence || "not stated" };
      leftOut.set(k, { ...was, n: was.n + 1 });
      continue;
    }
    const g = ents.get(p.fid) || { id: `row:${p.fid}`, head: p.fid, fids: [p.fid] };
    const kind = kindOf(f.geometry);
    const key = `${g.id}|${J.layerKey(J.sourceOf(p) || p)}|${kind}`;
    if (!bundles.has(key)) bundles.set(key, { g, kind, feats: [] });
    bundles.get(key).feats.push(f);
    copied++;
  }
  for (const { g, kind, feats } of bundles.values()) {
    // The head: the check's listed row where it's in this layer, else this layer's nearest part.
    feats.sort((a, b) => (a.properties.fid === g.head ? -1 : b.properties.fid === g.head ? 1 : 0) || (a.properties.distance_km ?? 1e9) - (b.properties.distance_km ?? 1e9));
    const head = feats[0];
    const cf = checkFeat.get(head.properties.fid);
    const rel = cf ? Object.fromEntries(["relation", "site_share", "length_inside_km", "coverage"].filter((k) => cf[k] != null).map((k) => [k, cf[k]])) : {};
    const geom = collectShapes(feats.map((x) => x.geometry)) || head.geometry;
    // A collected row's area is its parts' together, where every part has one (Fable: it was the head parcel's alone).
    const areas = feats.map((x) => x.properties.area_km2);
    const area = feats.length > 1 ? (areas.every((a) => a != null) ? areas.reduce((n, a) => n + a, 0) : null) : head.properties.area_km2;
    const p = { ...head.properties, ...rel, area_km2: area };
    const topic = topicOf(p.theme);
    // OpenStreetMap's features get tables of their own (16 Dec, invariant 15 phase 3): a table holding OSM features
    // with other publishers' would be a database derived from OpenStreetMap, under ODbL's share-alike as a whole. Kept
    // apart, the pack is a collection: the OSM tables are under ODbL 1.0, each other layer under its own licence.
    const osm = /^OpenStreetMap\b/i.test(p.dataset || "");
    const gk = `${topic}|${kind}|${osm ? "osm" : ""}`;
    if (!groups.has(gk)) groups.set(gk, { topic, kind, osm, rows: [] });
    const entity = g.fids.length > 1 ? g.id : "";
    groups.get(gk).rows.push({ geom: proj(geom), props: { ...featureRow({ ...head, properties: p }, { r, lr: ruleFor(p), topic, topicLabel, cited, checkOf, flagsById, services, now }), entity, parts: feats.length } });
    if (feats.length > 1 || g.fids.length > 1) for (const x of feats) partRows.push({ entity: g.id, tobler_id: x.properties.fid, row_tobler_id: head.properties.fid, name: x.properties.name, distance_m: km2m(x.properties.distance_km),
      relation: x.properties.relation || "", dataset: x.properties.dataset, publisher: x.properties.publisher || "", details: x.properties.details && Object.keys(x.properties.details).length ? JSON.stringify(x.properties.details) : "" });
  }
  const KW = { point: "points", line: "lines", polygon: "areas" };
  for (const g of [...groups.values()].sort((a, b) => a.topic.localeCompare(b.topic) || a.kind.localeCompare(b.kind) || Number(a.osm) - Number(b.osm)))
    add(tableName(`found_${g.topic}_${KW[g.kind]}${g.osm ? "_osm" : ""}`), `${topicLabel(g.topic)}: ${KW[g.kind]} found${g.osm ? " (OpenStreetMap)" : ""}`,
      g.osm ? `Features found by the screening, ${topicLabel(g.topic).toLowerCase()}, from OpenStreetMap: © OpenStreetMap contributors, available under the Open Database Licence (ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/).` : `Features found by the screening, ${topicLabel(g.topic).toLowerCase()}.`,
      g.kind, FEATURE_FIELDS, g.rows, g.topic);
  // An area budget's shapes: Tobler's arithmetic on the checks' features.
  const budget = (record.features || []).filter((f) => f.properties?.role === "budget" && f.geometry && kindOf(f.geometry) === "polygon");
  add("area_budget", "Area budget", "Net developable area and what was taken off, worked out by Tobler from the checks' features. net_bound says how sure the net is: exact, or at_most when a deduction wasn't checked.", "polygon",
    [["part", "TEXT"], ["label", "TEXT"], ["kind", "TEXT"], ["ha", "REAL"], ["net_bound", "TEXT"]], budget.map((f) => ({ geom: proj(f.geometry), props: { part: f.properties.part, label: f.properties.label, kind: f.properties.kind, ha: f.properties.ha, net_bound: f.properties.net_bound ?? null } })));

  // The tables.
  const checkRows = checkTableRows(record);
  const findingRows = (r.flags || []).map((fl) => {
    const near = (fl.evidence || []).filter((e) => e.distance_km != null).sort((a, b) => a.distance_km - b.distance_km)[0];
    return { finding: fl.id, topic: topicLabel(topicOf(fl.theme)), class: CLASSES[fl.relevance?.class]?.badge || "",
      line: findingLine(fl), what_the_analyst_wrote: fl.analyst_words ?? fl.risk ?? "", closest: near?.name || "", closest_m: km2m(near?.distance_km),
      cites: [...new Set([...(fl.fids || []), ...(fl.evidence || []).map((e) => e.fid || e.check).filter(Boolean)])].join("; ") };
  });
  const sourceRows = sourceTableRows(record, { sources, rule, services });
  const partial = full ? "" : "From a shared link: only the features the findings cite and those on the site. Open the analysis in Tobler, where it was made, for everything found."
    + (record.features.some((f) => f.properties?.cut_box) ? " Some areas end in a straight edge that isn't their boundary: the link holds them only as far as their check looked, or 1 km if that's further." : "");
  const crsLine = grid ? `Features: WGS 84 (EPSG:4326), as the analysis stores them. QGIS project: ${presentationLine(pc)}`
    : `Features and QGIS project: WGS 84 (EPSG:4326). The analysis's map coordinate system couldn't be used: ${opts.why_no_projector || "this analysis has no presentation coordinate system"}.`;
  const aboutRows = [
    ["run", r.id], ["site", r.site?.name], ["screened", r.finished_at], ["screen", analysisName(r)], ["skill", `${r.skill?.name || ""} ${r.skill?.version || ""}`.trim()],
    ...(r.screen_config ? [["screen_config", `${r.screen_config.id} ${r.screen_config.version}`]] : []),
    // Which version of Tobler made the run (H6, 14 Dec; js/release.js); a run from before the field has none.
    ...(r.release ? [["release", r.release]] : []),
    ...(note?.text ? [["site_note", note.text]] : []), ...(note?.link ? [["site_link", note.link]] : []), ...(noteError ? [["site_note", NOTE_UNREAD]] : []),
    ["coordinates", crsLine], ["pack", `Tobler data pack ${PACK_VERSION}, made ${now}`], ["whole_run", full ? "yes" : "no"], ...(partial ? [["partial", partial]] : []),
    ["features_copied", String(copied)], ["features_not_copied", String(notCopied)], ["disclaimer", DISCLAIMER],
  ].map(([key, value]) => ({ key, value: value ?? "" }));
  const tables = [
    { table: "about", title: "About this pack", fields: ABOUT_FIELDS, rows: aboutRows },
    { table: "checks", title: "Checks", description: "Every check the screening ran, with its result as the report gives it.", fields: CHECK_FIELDS, rows: checkRows },
    { table: "findings", title: "Findings", description: "The findings (F numbers as in the report).", fields: FINDING_FIELDS, rows: findingRows },
    ...(partRows.length ? [{ table: "entity_parts", title: "Parts of one thing", description: "Each part of a feature found in several parts (a site in parcels, a stream in several ways): its own id, distance and source. row_tobler_id is the row that holds its shape.", fields: PART_FIELDS, rows: partRows }] : []),
    { table: "sources", title: "Sources and licences", description: "Each layer the analysis read: publisher, licence, service and whether its features are copied here.", fields: SOURCE_FIELDS, rows: sourceRows },
  ];

  const gpkg = writeGeoPackage(SQL, { srs: data, layers, tables, now });
  // The run record, with the geometry of layers not copied left out (their properties stay).
  const runJson = JSON.stringify({ type: record.type, disclaimer: DISCLAIMER, ...(partial ? { partial } : {}), ...record,
    features: (record.features || []).map((f) => (f.properties?.role === "evidence" && !ruleFor(f.properties).copy ? { ...f, geometry: null, properties: { ...f.properties, geometry_left_out: ruleFor(f.properties).why } }
      : f === site && note ? { ...f, properties: { ...f.properties, ...(note.text ? { note: note.text } : {}), ...(note.link ? { link: note.link } : {}) } } : f)) }, null, 1);
  // The project opens on everything copied: the box of the layers, its edges taken into the grid.
  const ll = extentOf(layers);
  const extent = ll && grid ? boxInGrid(ll, grid.fwd) : ll;
  const qgs = qgisProject({ name, slug, srs: view, data, layers, sources: sourceRows, grids, extent, maps: maps.files, title: `${analysisName(r)}: ${r.site?.name || "site"}` });
  const wired = (qgs.match(/id="tobler_layer_service_\d+"/g) || []).length;
  // QGIS connection files: every public service the run read, to browse and QC against (js/qgisconnections.js).
  const conns = qgisConnections(sourceRows);
  const osmAsOf = (sourceRows.map((x) => String(x.layer).match(/^OpenStreetMap\b.*?data as of (\d{4}-\d{2}-\d{2})/i)?.[1]).filter(Boolean).sort().pop()) || "";
  const readme = readmeText({ r, name, slug, layers, sourceRows, parts: partRows.length, copied, notCopied, leftOut, crsLine, grid, partial, more, now, note, noteError, wired, maps, connLines: connectionsReadme(conns, { osmAsOf }), connFiles: Object.keys(conns.files),
    lookedUp: [...new Set([...services.values()].map((v) => v.looked_up).filter(Boolean))] });
  return {
    name,
    files: { [`${name}/README.txt`]: readme, [`${name}/${slug}.gpkg`]: gpkg, [`${name}/${slug}.qgs`]: qgs,
      [`${name}/checks.csv`]: csv(CHECK_FIELDS, checkRows), [`${name}/findings.csv`]: csv(FINDING_FIELDS, findingRows),
      [`${name}/sources.csv`]: csv(SOURCE_FIELDS, sourceRows), ...(partRows.length ? { [`${name}/entity_parts.csv`]: csv(PART_FIELDS, partRows) } : {}), [`${name}/run.json`]: runJson,
      ...Object.fromEntries(maps.files.map((m) => [`${name}/maps/${m.file}`, m.bytes])),
      ...Object.fromEntries(Object.entries(conns.files).map(([f, x]) => [`${name}/${f}`, x])) },
    summary: { layers: layers.map((l) => ({ table: l.table, rows: l.rows.length })), copied, notCopied, srs: data.id, project_srs: view.id, partial: !full, services: sourceRows.filter((s) => s.service_url).length, wired, connections: conns.connections.length, maps: maps.files.length },
  };
}

const SETTER = { asset: "extended for the asset type", person: "set by the person" };
// Who set a check's reach, in words (step 1b, 6 Dec: practice names its countries, "UK practice").
const SHORT = { "United Kingdom": "UK" };
export function reachSetBy(c) {
  if (!c) return "";
  if (c.reach_from === "practice") {
    const cs = c.reach_steps?.find((s) => s.from === "practice")?.countries || [];
    return cs.length ? `${cs.map((x) => SHORT[x] || x).join(" and ")} practice` : "the country's practice";
  }
  return c.reach_from ? SETTER[c.reach_from] || c.reach_from : c.reach_km != null ? "the check's default" : "";
}

// The site's row: how it was made decides its lineage and whether the AI had a hand in it.
function siteRow(r, now) {
  const s = r.site || {};
  const how = s.how_found || s.confidence || "not recorded";
  const fromWords = !/file|drawn|service/i.test(`${s.confidence || ""} ${how}`);
  const ha = s.area_km2 != null ? Math.round(s.area_km2 * 1e4) / 100 : null;
  const asset = s.asset_label ? `${s.asset_label}${s.asset_assumed ? " (assumed)" : ""}` : "";
  return {
    name: s.name, asset, how_found: how, area_ha: ha,
    summary: `${s.role === "search_area" ? "Search area" : "Site"}: ${s.name}${asset ? `, ${asset}` : ""}${ha != null ? `, ${areaMetric(s.area_km2)}` : ""}.`,
    description: `${s.name}, screened ${String(r.finished_at || "").slice(0, 10)}${asset ? ` for ${asset}` : ""}. ${s.footprint ? `${s.footprint[0].toUpperCase()}${s.footprint.slice(1)}. ` : ""}How it was made: ${how}.`,
    lineage: `${fromWords ? `Found from the person's words: Tobler's AI searched for the place with Tobler's place tools and the person confirmed it on the map before the analysis ran${s.anchor_source?.title ? `; outline from ${s.anchor_source.title} (${s.anchor_source.publisher || "publisher not recorded"}, ${s.anchor_source.licence || "licence not stated"})` : ""}.` : `Made by the person: ${how}.`} Stored in WGS 84. Area measured by Tobler in an equal-area projection. Copied into this pack ${now}. Analysis ${r.id}.`,
    ai_part: fromWords ? "Which place was meant: Tobler's AI searched and proposed it, and the person confirmed it. The outline and the area are not the AI's." : "None. The person made the outline; the area is measured by Tobler.",
  };
}

// Lineage step 2: how the feature's position reached WGS 84 (phase B, 12 Dec 2026), from the layer's record.
export function positionsLineage(pos, own = null) {
  if (!pos?.status) return "2. Geometry received in WGS 84 (EPSG:4326); any datum shift was made by the publisher's server (run recorded before 12 Dec 2026). Stored by Tobler unchanged.";
  const acc = pos.accuracy_m != null ? `, good to about ${pos.accuracy_m} m` : "";
  const out = own?.outside_area ? " This feature lies outside that operation's area of use, so its stated accuracy doesn't hold here." : "";
  if (pos.status === "transformed by Tobler") return `2. Geometry read in the layer's own coordinates (${pos.native_crs || "its stored CRS"}) and taken to WGS 84 by Tobler with ${pos.operation ? `${pos.operation.name} (EPSG:${pos.operation.code})` : "an EPSG operation"}${acc}, the same operation for every feature in the layer.${out}`;
  if (pos.status === "conversion only") return `2. Geometry read in ${pos.native_crs || "its stored CRS"}, on WGS 84's own datum: converted (a projection only) by Tobler${acc}.`;
  if (pos.status === "declared WGS 84") return "2. Geometry published in WGS 84 (EPSG:4326) by declaration; not checked by Tobler. Stored unchanged.";
  return "2. Geometry received in WGS 84 (EPSG:4326) as the publisher's server converted it; not checked by Tobler. Stored unchanged.";
}

// One feature's row: values, the report's words, a summary and description for popups, and its lineage.
function featureRow(f, { r, lr, topic, topicLabel, cited, checkOf, flagsById, services, now }) {
  const p = f.properties;
  const hit = checkOf(p);
  const c = hit?.check || null;
  const svc = hit?.source?.atlas_id ? services.get(hit.source.atlas_id) : null;
  const onSite = isOnSite(p);
  const km = p.distance_km;
  const where = whereWords(p, distWords) || (km > 0 ? `${distWords(km)} from the site's edge` : onSite ? "on site" : "");
  const fl = (cited.get(p.fid) || []).map((id) => flagsById.get(id)).filter(Boolean);
  // A finding's class comes from its closest evidence (as in the report, which shows it on that row only): this
  // feature carries it only when it is that evidence; otherwise it says where the class came from.
  const own = (x) => x.relevance?.ref === p.fid || (!!c && x.relevance?.ref === c.id); // a finding can cite a whole check
  const clsOf = (x) => CLASSES[x.relevance?.class];
  const cls = fl.map((x) => (clsOf(x) ? `${x.id}: ${clsOf(x).badge}${own(x) ? "" : ` (from ${x.relevance.ref || "its closest evidence"})`}` : null)).filter(Boolean).join("; ");
  const lines = fl.map((x) => (x.risk || x.what ? `${x.id}: ${findingLine(x)}` : null)).filter(Boolean).join(" | ");
  // The analyst's own words: since 29 Nov, what the thing is and what it means; the place words are code's.
  const aiWords = fl.map((x) => (x.what ? `${x.id}: ${[x.what, x.concern].filter(Boolean).join(": ")}` : x.risk ? `${x.id}: ${x.risk}` : null)).filter(Boolean).join(" | ");
  const reachKm = c?.reach_km ?? null;
  const reachBy = c ? (c.reach_from ? reachSetBy(c) : reachKm != null ? "the check's default" : "") : "";
  const kindWord = inSentence(String(p.type && p.type !== p.dataset ? p.type : c?.label || topicLabel(topic)).replace(/\s*\([^)]*\)\s*$/, ""));
  const sameName = String(p.name).toLowerCase().startsWith(kindWord.toLowerCase());
  const grade = p.details?.Grade ? `, Grade ${p.details.Grade}` : "";
  const summary = `${p.name}: ${sameName ? "" : `${kindWord}${grade}, `}${where || "position not measured"}${p.band && km > 0 ? ` (${p.band} band)` : ""}.${fl.length ? ` Cited by ${fl.map((x) => x.id).join(", ")}.` : ""}`;
  const description = [
    `${p.name}${sameName ? "" : ` (${kindWord}${grade})`}: ${km > 0 && !onSite ? `${distWords(km)} from the site's edge, in the ${p.band} band` : where || "distance not measured"}.`,
    c ? `Found by the check "${c.label}", which ${reachKm ? `looked out to ${setMetric(reachKm)}` : "looked at the site itself"}${reachBy ? ` (${reachBy})` : ""}.` : "Added to the analysis from a layer no standard check reads.",
    fl.length ? `Cited by ${fl.map((x) => `${x.id}${clsOf(x) ? own(x) ? `, whose class (${clsOf(x).badge.toLowerCase()}: ${clsOf(x).words}) comes from this feature` : `, whose class (${clsOf(x).badge.toLowerCase()}) comes from its closest evidence, ${x.relevance.ref || "another feature"}` : ""}`).join("; ")}.` : "Not cited by a finding.",
    `Source: ${p.dataset || "not recorded"}${p.publisher && !String(p.dataset).includes(p.publisher) ? `, ${p.publisher}` : ""}; ${p.licence || "licence not stated"}; queried ${isoDay(p.checked_at) || "on an unrecorded date"}.`,
    "Distance and position measured by Tobler; nothing in this description is written by the AI.",
  ].join(" ");
  const lineage = [
    `1. Fetched ${p.checked_at || "(time not recorded)"} from "${p.dataset}" (${p.publisher || "publisher not recorded"})${svc?.url ? `, ${SERVICE_WORDS[svc.protocol] || svc.protocol} ${svc.url}` : /^OpenStreetMap\b/i.test(p.dataset || "") ? ", Tobler's hosted copy of OpenStreetMap" : ""}${hit?.source?.atlas_id ? ` (AI Living World Atlas id ${hit.source.atlas_id})` : ""}, ${reachKm === 0 ? "on the site itself" : `within ${reachKm != null ? distWords(reachKm) : "the analysis's reach"} of the site`}${c ? `, by the check ${c.id}` : ""}.`,
    positionsLineage(hit?.source?.positions, p.position),
    `3. Distance (${km == null ? "not measured" : `${km2m(km)} m`}) measured by Tobler's code ${M.DISTANCE_WORDS} from WGS 84 coordinates, from the site's edge; relation (${p.relation || "not recorded"}) by its overlay rules; band (${p.band || "none"}) from Tobler's fixed ladder.`,
    fl.length ? `4. Cited by ${fl.map((x) => x.id).join(", ")}. The finding's class is set by Tobler from the distance and the check's reach; ${fl.some((x) => x.what) ? "where the finding says the thing is (its place words) is written by Tobler from this measurement, and what the thing is and what it means by AI review" : "the finding's wording is written by AI review"} (${r.model || "model not recorded"}, skill ${r.skill?.name || ""} ${r.skill?.version || ""}) from these measurements.` : "4. Not cited by a finding.",
    `5. Copied into this pack ${now} (${lr.class === "open" ? "open licence" : `licence class ${lr.class}, copied at the person's request`}); summary and description written by Tobler's code. Run ${r.id}.`,
  ].join(" ");
  const ai_part = aiWords ? `Only finding_words_ai, and the same words inside finding_lines: the AI review's wording of ${fl.map((x) => x.id).join(", ")}${fl.some((x) => x.what) ? " (what the thing is and what it means; the place words in finding_lines are Tobler's)" : ""}. Every other field is measured or copied by Tobler.` : "None. Every field is measured or copied by Tobler.";
  return {
    tobler_id: p.fid, name: p.name, summary, description, type: p.type, topic: topicLabel(topic), check_id: c?.id || "", check: c?.label || "",
    distance_m: km2m(km), on_site: onSite, where_in_report: where, band: p.band, relation: p.relation || "", on_edge_within_m: p.on_edge?.within_m ?? null,
    site_share_pct: p.site_share != null ? Math.round(p.site_share * 1000) / 10 : p.coverage != null ? Math.round(p.coverage * 1000) / 10 : null,
    area_ha: p.area_km2 != null ? Math.round(p.area_km2 * 1e4) / 100 : null, looked_out_to_m: km2m(reachKm), reach_set_by: reachBy,
    findings: fl.map((x) => x.id).join("; "), finding_class: cls, finding_lines: lines, finding_words_ai: aiWords,
    dataset: p.dataset, publisher: p.publisher, licence: p.licence || "not stated", licence_class: lr.class, licence_note: lr.note || "",
    service_url: svc?.url || "", checked_at: p.checked_at || "", details: p.details && Object.keys(p.details).length ? p.details : null,
    lineage, ai_part,
  };
}

function bandText(from, to) {
  const m = setMetric; // an edge is a setting, not a measurement
  return from > 0 ? `${m(from)}–${m(to)}` : `0–${m(to)}`;
}
// A lon/lat box's edges, sampled, in the grid: the grid box that holds it.
function boxInGrid([w, s, e, n], fwd) {
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([w + (e - w) * t, s], [w + (e - w) * t, n], [w, s + (n - s) * t], [e, s + (n - s) * t]); }
  const xy = pts.map(fwd);
  return [Math.min(...xy.map((p) => p[0])), Math.min(...xy.map((p) => p[1])), Math.max(...xy.map((p) => p[0])), Math.max(...xy.map((p) => p[1]))];
}
function extentOf(layers) {
  let b = null;
  for (const L of layers) for (const r of L.rows) { const e = envelope(toMulti(r.geom)); b = b ? [Math.min(b[0], e[0]), Math.min(b[1], e[1]), Math.max(b[2], e[2]), Math.max(b[3], e[3])] : e; }
  return b;
}

// ---- the QGIS project --------------------------------------------------------------------------------------------

const xml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rgba = (hex, a = 255) => { const h = hex.replace("#", ""); return `${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a}`; };
const opt = (o) => `<Option type="Map">${Object.entries(o).map(([k, v]) => `<Option name="${k}" type="QString" value="${xml(v)}"/>`).join("")}</Option>`;
function symbol(kind, colour, { fill = true, dash = false, width = 0.5 } = {}) {
  if (kind === "point") return `<symbol type="marker" name="0" alpha="1" clip_to_extent="1" force_rhr="0"><layer class="SimpleMarker" enabled="1" locked="0" pass="0">${opt({ name: "circle", color: rgba(colour), outline_color: "255,255,255,255", outline_width: "0.2", outline_width_unit: "MM", size: "2.2", size_unit: "MM" })}</layer></symbol>`;
  if (kind === "line") return `<symbol type="line" name="0" alpha="1" clip_to_extent="1" force_rhr="0"><layer class="SimpleLine" enabled="1" locked="0" pass="0">${opt({ line_color: rgba(colour), line_width: String(width), line_width_unit: "MM", line_style: dash ? "dash" : "solid", capstyle: "round", joinstyle: "round" })}</layer></symbol>`;
  return `<symbol type="fill" name="0" alpha="1" clip_to_extent="1" force_rhr="0"><layer class="SimpleFill" enabled="1" locked="0" pass="0">${opt({ color: rgba(colour, fill ? 90 : 0), style: fill ? "solid" : "no", outline_color: rgba(colour), outline_width: String(width), outline_width_unit: "MM", outline_style: dash ? "dash" : "solid" })}</layer></symbol>`;
}
// Names beside the shapes, never on them (a small site was hidden under its own name), dark on a white halo so they read
// over any background. QGIS's placements: 6 beside a point, 4 level along a line, 8 outside an area.
const labelling = (field, kind) => `<labeling type="simple"><settings calloutType="simple"><text-style fieldName="${xml(field)}" isExpression="0" fontFamily="Open Sans" fontSize="10" fontSizeUnit="Point" fontWeight="63" namedStyle="Semibold" textColor="23,33,43,255" textOpacity="1"><text-buffer bufferDraw="1" bufferSize="0.9" bufferSizeUnits="MM" bufferColor="255,255,255,255" bufferOpacity="1" bufferNoFill="1"/></text-style><placement placement="${kind === "point" ? 6 : kind === "line" ? 4 : 8}" dist="1.5" distUnits="MM"/><rendering obstacle="1" drawLabels="1" scaleVisibility="0"/></settings></labeling>`;
const GEOM = { point: "Point", line: "Line", polygon: "Polygon" };
const WKB_TYPE = { point: "MultiPoint", line: "MultiLineString", polygon: "MultiPolygon" };

const crsXmlOf = (c) => `<spatialrefsys><wkt>${xml(c.wkt || "")}</wkt>${c.proj4 ? `<proj4>${xml(c.proj4)}</proj4>` : ""}<authid>EPSG:${c.id}</authid><description>${xml(c.name)}</description></spatialrefsys>`;
// srs: the project's (the run's presentation CRS); data: the GeoPackage's (WGS 84).
// QGIS ignores a layer id of ten characters or fewer and makes up its own, so the layer panel's entry for it points at
// nothing: until 22 Dec "site_0" and every "service_…" were in the project and missing from the panel. The prefix keeps
// every id longer than that (checked in QGIS 3.34; test/datapack.test.mjs holds the length).
const layerId = (s) => `tobler_layer_${s}`;
export function qgisProject({ name, slug, srs, data = srs, layers, sources, grids = null, extent, title, maps = [], measure = false, background = false }) {
  if (!srs?.units) throw new Error(`The QGIS project's map units weren't given for EPSG:${srs?.id}.`);
  const crsXml = crsXmlOf(srs), dataXml = crsXmlOf(data);
  const entries = [];
  layers.forEach((L, i) => {
    const id = layerId(`${L.table}_${i}`);
    // A layer that says how it looks (js/sitespack.js): its group, colour, the field to label by and its hover tip.
    if (L.look) { entries.push({ group: L.look.group, id, name: L.title, kind: L.kind, provider: "ogr", source: `./${slug}.gpkg|layername=${L.table}`, crs: dataXml, style: symbol(L.kind, L.look.colour, { width: 0.8 }), checked: true, label: L.look.label, tip: L.look.tip }); return; }
    const colour = L.table === "site" ? "#d62728" : L.table === "distance_bands" ? "#555555" : L.table === "area_budget" ? "#2ca02c" : topicInfo(L.topic || "context")?.colour || "#444444";
    const style = L.table === "site" ? symbol(L.kind, colour, { fill: false, width: 0.8 }) : L.table === "distance_bands" ? symbol("polygon", colour, { fill: false, dash: true, width: 0.3 }) : symbol(L.kind, colour);
    const tips = L.fields.some(([n]) => n === "description");
    entries.push({ group: L.table.startsWith("found_") ? "Features found" : "Site", id, name: L.title, kind: L.kind, provider: "ogr", source: `./${slug}.gpkg|layername=${L.table}`, crs: dataXml, style, checked: true, tips });
  });
  // The map sheets in the pack (js/mapfiles.js), off: pictures at different scales, so one at a time.
  maps.forEach((m, i) => entries.push({ group: "Maps (pictures, at different scales)", id: layerId(`map_${i}`), name: `${m.title} 1:${m.scale.toLocaleString("en-GB")}`, kind: null, type: "raster", provider: "gdal", source: `./maps/${m.file}`, crs: crsXml, style: "", checked: false }));
  // The publishers' services, off until switched on (some are large: each draws for the map's extent). Each is opened
  // as published, in its own CRS, and reprojected by QGIS: asking the server for another CRS lets it choose the datum
  // shift (lesson 12), and QGIS 3.34's ArcGIS provider then filters by area wrongly and draws nothing (tested). QGIS
  // must be told the layer's CRS in the project (left out, the layer has none), so a service goes in only when the
  // atlas gives its native CRS and Tobler can define it; the rest stay in sources.csv.
  sources.filter((s) => s.service_url && s.atlas_id).forEach((s, i) => {
    const crs = s.service_crs ? crsFor(nativeCode(s.service_crs), grids) : null;
    if (!crs) return;
    const typ = Object.entries(SERVICE_WORDS).find(([, w]) => w === s.service_type)?.[0];
    const url = s.service_url.replace(/'/g, "%27");
    let provider = null, source = "";
    if (typ === "arcgis-featureserver" || typ === "arcgis-mapserver") { provider = "arcgisfeatureserver"; source = `url='${url}'`; }
    else if (typ === "wfs") { provider = "WFS"; source = `pagingEnabled='true' preferCoordinatesForWfsT11='false' restrictToRequestBBOX='1' srsname='EPSG:${crs.id}' typename='${s.service_layer}' url='${url}' version='auto'`; }
    else if (typ === "ogc-api-features") { const u = url.replace(/\/$/, ""); const k = u.lastIndexOf("/collections/"); if (k > 0) { provider = "OAPIF"; source = `restrictToRequestBBOX='1' typename='${u.slice(k + 13)}' url='${u.slice(0, k)}'`; } }
    if (!provider) return;
    entries.push({ group: "Publishers' services (live; switch on to load)", id: layerId(`service_${i}`), name: `${s.layer} (${s.publisher || "publisher"}, ${s.licence_class === "open" ? "open licence" : s.licence})`, kind: null, provider, source, crs: crsXmlOf(crs), style: "", checked: false });
  });
  // A background, off unless asked for (a few small sites on a blank page say nothing about where they are), last so it draws under everything: OpenStreetMap's own live tiles, as in the connection files.
  entries.push({ group: "Background (live)", id: layerId("openstreetmap"), name: "OpenStreetMap (© OpenStreetMap contributors)", kind: null, type: "raster", provider: "wms",
    source: `type=xyz&url=${OSM_TILES.url}&zmin=${OSM_TILES.zmin}&zmax=${OSM_TILES.zmax}`, crs: crsXmlOf(crsFor(3857, grids)), style: "", checked: background });
  const groups = [...new Set(entries.map((e) => e.group))];
  const tree = groups.map((g) => `<layer-tree-group name="${xml(g)}" checked="Qt::Checked" expanded="1">${entries.filter((e) => e.group === g).map((e) =>
    `<layer-tree-layer id="${e.id}" name="${xml(e.name)}" source="${xml(e.source)}" providerKey="${e.provider}" checked="${e.checked ? "Qt::Checked" : "Qt::Unchecked"}" expanded="0"/>`).join("")}</layer-tree-group>`).join("");
  const maplayers = entries.map((e) => `<maplayer type="${e.type || "vector"}"${e.kind ? ` geometry="${GEOM[e.kind]}" wkbType="${WKB_TYPE[e.kind]}"` : ""} autoRefreshEnabled="0" refreshOnNotifyEnabled="0"${e.label ? ' labelsEnabled="1"' : ""}>
<id>${e.id}</id><datasource>${xml(e.source)}</datasource><layername>${xml(e.name)}</layername>${e.crs ? `<srs>${e.crs}</srs>` : ""}<provider encoding="UTF-8">${e.provider}</provider>
${e.style ? `<renderer-v2 type="singleSymbol" symbollevels="0" enableorderby="0" forceraster="0"><symbols>${e.style}</symbols></renderer-v2>` : ""}
${e.tips ? `<previewExpression>"summary"</previewExpression><mapTip>[% "description" %]</mapTip>` : ""}${e.tip ? `<previewExpression>"${e.label}"</previewExpression><mapTip>${xml(e.tip)}</mapTip>` : ""}${e.label ? labelling(e.label, e.kind) : ""}
</maplayer>`).join("\n");
  const pad = extent ? Math.max(extent[2] - extent[0], extent[3] - extent[1]) * 0.05 : 0;
  const ext = extent ? `<extent><xmin>${extent[0] - pad}</xmin><ymin>${extent[1] - pad}</ymin><xmax>${extent[2] + pad}</xmax><ymax>${extent[3] + pad}</ymax></extent>` : "";
  return `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'>
<qgis projectname="${xml(title)}" version="3.34.0">
<homePath path=""/>
<title>${xml(title)}</title>
<projectCrs>${crsXml}</projectCrs>
<layer-tree-group>${tree}</layer-tree-group>
<mapcanvas name="theMapCanvas"><units>${srs.units}</units>${ext}<rotation>0</rotation><destinationsrs>${crsXml}</destinationsrs></mapcanvas>
<projectlayers>
${maplayers}
</projectlayers>
<properties><Paths><Absolute type="bool">false</Absolute></Paths><SpatialRefSys><ProjectionsEnabled type="int">1</ProjectionsEnabled></SpatialRefSys>${measure ? `<Measure><Ellipsoid type="QString">EPSG:7030</Ellipsoid></Measure><Measurement><DistanceUnits type="QString">meters</DistanceUnits><AreaUnits type="QString">ha</AreaUnits></Measurement>` : ""}</properties>
</qgis>
`;
}

// ---- the README --------------------------------------------------------------------------------------------------

function readmeText({ r, name, slug, layers, sourceRows, parts = 0, copied, notCopied, leftOut, crsLine, grid, partial, more, now, note = null, noteError = "", wired, maps = { files: [], plain: [], none: "" }, connLines = [], connFiles = [], lookedUp = [] }) {
  const L = [];
  L.push(`Tobler data pack: ${analysisName(r)}, ${r.site?.name || "site"}`);
  L.push(`Run ${r.id}, screened ${String(r.finished_at || "").slice(0, 16).replace("T", " ")} UTC. Pack made ${now.slice(0, 16).replace("T", " ")} UTC.`);
  L.push("");
  if (partial) { L.push(`PARTIAL. ${partial}`); L.push(""); }
  if (note) {
    L.push("Your note on the site (as it was when this was made; also in the GeoPackage's site layer and run.json)");
    if (note.text) L.push(...note.text.split("\n").map((x) => `  ${x}`));
    if (note.link) L.push(`  ${note.link}`);
    L.push("");
  } else if (noteError) { L.push(NOTE_UNREAD); L.push(""); }
  L.push("What's in it");
  L.push(`- ${slug}.gpkg: a GeoPackage. Layers: ${layers.map((l) => `${l.table} (${l.rows.length})`).join(", ") || "none"}. Tables: about, checks, findings, sources.`);
  L.push(`- ${slug}.qgs: a QGIS project (QGIS 3). Opens the GeoPackage's layers, styled${wired ? `, with ${wired} publisher's live service${wired === 1 ? "" : "s"} below them, switched off` : ""}${maps.files.length ? ", the maps" : ""} and an OpenStreetMap background, switched off too. Keep it in the same folder as the GeoPackage.`);
  L.push("- checks.csv: every check the screening ran and its result, worded as in the report.");
  L.push("- findings.csv: the findings, F numbers as in the report. The what_the_analyst_wrote column is the AI review's wording; distances and classes are Tobler's measurements.");
  L.push("- sources.csv: each layer the analysis read, its publisher, licence, service address, and whether its features are copied here.");
  if (parts) L.push("- entity_parts.csv (and the entity_parts table): a feature found in several parts (a site in parcels, a stream in several ways) is one row in the found_ layers, its parts collected into one shape, as the checks count it; this lists each part, with the row that holds it.");
  L.push("- run.json: Tobler's run record (GeoJSON, WGS 84 as stored), with the geometry of layers not copied left out.");
  if (connFiles.length) L.push(`- ${connFiles.join(", ")}: QGIS server connections to the services the analysis read (see "Services in QGIS" below).`);
  if (maps.files.length) L.push(`- maps/: the analysis's ${maps.files.length} map sheets, each a georeferenced PDF named by its map. See "Maps" below.`);
  L.push("");
  if (maps.files.length || maps.none) {
    L.push("Maps");
    if (maps.none) L.push(`- There are no maps in this pack: ${maps.none}.`);
    else {
      L.push(`- Drag one from the maps folder into QGIS and it opens in the right place, in EPSG:${maps.epsg} (${maps.name}).`);
      L.push(`- They're at different scales, so they cover different areas: ${maps.files.map((m) => `${m.title} 1:${m.scale.toLocaleString("en-GB")}`).join("; ")}.`);
      L.push("- Each is a picture of the whole sheet, so its title panel sits beside the map. For a sharp copy to read or print, use Save as PDF in Tobler's Figures tab. The shapes themselves are in the GeoPackage.");
      if (maps.plain.length) L.push(`- Drawn without a basemap, which didn't load when the pack was made: ${maps.plain.join(", ")}.`);
      L.push("- The maps show every feature the analysis found, including those from layers whose licence keeps their shapes out of the GeoPackage. Each map names its sources.");
    }
    L.push("");
  }
  L.push("Coordinates");
  L.push(`- ${crsLine}`);
  L.push("- The GeoPackage holds the features as Tobler stored them, in WGS 84. Since 12 Dec 2026 most publishers' layers are read in their own coordinates and taken to WGS 84 by Tobler, one EPSG operation per layer; sources.csv says, for each layer, how its positions were reached (positions: transformed by Tobler, conversion only, declared WGS 84, or the publisher's server), the accuracy and the operation. OpenStreetMap is WGS 84 to begin with. Nothing is put back into a grid here: that would add a second transformation.");
  if (grid) {
    L.push("- The QGIS project opens in the same system as the report and the map series. QGIS reprojects the features for display with the datum transformation it chooses, which can differ from Tobler's by a metre or two in Great Britain (Tobler's maps used the operation named above). Check QGIS's datum transformation setting if that matters.");
  }
  L.push("- The publishers' live services in the QGIS project open as published, in their own coordinate systems, and QGIS reprojects them.");
  L.push(`- Distances in the tables are Tobler's measurements from the site's edge, ${M.DISTANCE_WORDS}, in metres, not distances measured on the grid.`);
  L.push("");
  L.push("Licences");
  L.push(`- ${copied} feature${copied === 1 ? "" : "s"} copied, ${notCopied} not copied.`);
  L.push(more
    ? "- You asked for layers whose licence isn't confirmed for commercial use to be copied too. Each copied feature's licence and licence class are in its row, and sources.csv says which layers these are. Check those terms before any commercial use."
    : "- Features are copied only from layers under an open licence (Open Government Licence, Creative Commons, ODbL and the like). Other layers are listed in sources.csv with their service address, so you can open them yourself under their own terms.");
  if (leftOut.size) {
    L.push("- Not copied:");
    for (const { dataset: ds, n, licence } of leftOut.values()) { const s = { licence }; L.push(`  - ${ds}: ${n} feature${n === 1 ? "" : "s"} (${s?.licence || "licence not stated"})`); }
  }
  L.push("- Tobler doesn't license any of this data. Each layer stays under its publisher's licence, and your use of it is on those terms. Attribute the publishers as their licences ask; OpenStreetMap data is © OpenStreetMap contributors, ODbL 1.0.");
  if (layers.some((l) => /_osm$/.test(l.table))) L.push("- OpenStreetMap's features are in their own layers (names ending _osm), never mixed with other publishers' features. Those layers are a database derived from OpenStreetMap and are available under the Open Database Licence 1.0 (https://opendatacommons.org/licenses/odbl/1-0/); if you share them, or a database made from them, share it under the same licence. Maps and reports you make from them need only the credit \"© OpenStreetMap contributors\".");
  L.push("");
  // The statements to carry with the data (3 Dec): the publishers' own where the atlas gave one, else the licence's.
  const attrib = attributionLines(sourceRows.map((x) => ({ dataset: x.layer, publisher: x.publisher, licence: x.licence === "not stated" ? "" : x.licence, attribution: x.attribution })));
  if (attrib.length) {
    L.push("Attribution (keep these with the data and with anything made from it)");
    for (const a of attrib) L.push(`- ${a.text}`);
    L.push("");
  }
  const failed = sourceRows.filter((s) => s.service_lookup && s.atlas_id);
  // Tobler's pinned copies aren't live services: their features are in the GeoPackage, and nothing is missing from the project.
  const unwired = sourceRows.filter((s) => s.service_url && s.atlas_id && !s.service_crs && !/^Tobler's pinned copy/.test(s.service_type)).length;
  // A run from before Tobler kept its layers' records (invariant 15): their addresses are the atlas's today, not the run's.
  if (failed.length || unwired || lookedUp.length) {
    L.push("Live services");
    if (lookedUp.length) L.push(`- This analysis is older than Tobler's saved layer records, so its service addresses were looked up in the AI Living World Atlas on ${lookedUp.join(", ")}, when the pack was made, not when the analysis ran.`);
    if (unwired) L.push(`- ${unwired} service${unwired === 1 ? " isn't" : "s aren't"} in the QGIS project because ${unwired === 1 ? "its" : "their"} own coordinate system isn't known to Tobler yet, and QGIS needs it named to open a service as published. ${unwired === 1 ? "Its address is" : "Their addresses are"} in sources.csv and in the QGIS connection files below.`);
    if (failed.length) L.push(`- ${failed.length} layer${failed.length === 1 ? "'s" : "s'"} service address couldn't be looked up when the pack was made (see service_lookup in sources.csv).`);
    L.push("");
  }
  if (connLines.length) { L.push("Services in QGIS"); for (const x of connLines) L.push(x); L.push(""); }
  L.push("Not in this pack yet: an ArcGIS Pro map file (.mapx). Pro can add the GeoPackage's layers directly.");
  L.push("");
  L.push(DISCLAIMER);
  L.push("");
  L.push("Made by Tobler, asktobler.com.");
  return L.join("\r\n") + "\r\n";
}
