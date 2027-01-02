// Site boundaries from the person's own files (Rob, 23 Nov): a shapefile (dropped as a folder, as its files together or
// as a .zip), GeoJSON, or KML/KMZ (3 Dec; js/kml.js), read in the browser and never uploaded. The file isn't kept as a layer: the features the person
// picks are copied into places, and the file is forgotten. Points and lines need a width to become a site.
// No DOM: js/workspace.js does the dropping and the card; this reads, converts and builds.
import * as turf from "./vendor/turf.js";
import * as G from "./geometry.js";
import { createEpsgTools } from "./epsgtools.js";

// The EPSG tools' file geodesy with Tobler's pinned registry and no live one: what a file is read with when the
// caller brings none (tests, scripts). The page and MCP pass theirs, with the live registry behind the copy.
let fileGeodesyDefault = null;
const defaultGeodesy = () => (fileGeodesyDefault ||= createEpsgTools({ epsg: null, transformationChoice: () => "choose" }, () => null).fileGeodesy);
import { readKml } from "./kml.js";
import { boundsOf, maxOf } from "./arrays.js";
import * as M from "./measure.js";
import { projectionOnly, projectionFor, coordsOf, mapCoords, toWgs84, toWgs84With } from "./nativeread.js";
import { readPdf } from "./pdfread.js";
import { areaMetric } from "./units.js";

// A GeoPDF's layers offered as sites (13 Dec): a boundary first, then markers (turbines), then the rest; layers with
// no meaningful name ("Other 2", "Image") aren't offered. The person picks; nothing is picked for them.
const PDF_SKIP_LAYER = /^(other(\s*\d+)?|unnamed layer|image|labels?|layers?|graticule|grid|measured grid|basemap|base map)(\s*\((lines|markers)\))?$/i;
const PDF_BOUNDARY = /\b(red\s*line|site\s*boundary|application\s*boundary|planning\s*boundary|order\s*limits?|development\s*boundary)\b/i;
const pdfLayerRank = (n) => (PDF_BOUNDARY.test(n) ? 0 : /turbine|marker/i.test(n) ? 1 : 2);

export const ACCEPT = ".zip,.shp,.dbf,.shx,.prj,.cpg,.geojson,.json,.kml,.kmz,.pdf";
export const MAX_BYTES = 100e6; // per drop; bigger than any red-line boundary needs
export const MAX_VERTICES = 5000; // a place's outline is simplified beyond this, and the shift said
export const WIDTHS_M = [1, 30, 100]; // quick choices for points and lines

let lib = null; // the reading library is loaded only when a file arrives
const load = async () => (lib ||= await import("./vendor/fileread.js"));

const ext = (n) => (n.match(/\.([^./\\]+)$/)?.[1] || "").toLowerCase();
const stem = (n) => n.replace(/\.[^./\\]+$/, "");
const base = (n) => n.split(/[\\/]/).pop();
const kindOf = (t) => (/Polygon/.test(t) ? "polygon" : /LineString/.test(t) ? "line" : /Point/.test(t) ? "point" : null);
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

// ---- coordinate systems -------------------------------------------------------------------------------------
// Coordinate systems a GeoJSON file can name by EPSG code (the old "crs" member). Shapefiles carry their own .prj.
// Projection only, on each system's own datum: the datum transformation is chosen from the EPSG registry (Tobler's
// pinned copy for its markets) by js/epsgtools.js and applied by js/transform.js (invariant 1). The built-in shifts
// that stood in when the registry couldn't be reached went on 12 Dec 2026 (Rob: once a pinned copy existed).
const EPSG = {
  4326: "+proj=longlat +datum=WGS84",
  4258: "+proj=longlat +ellps=GRS80",
  4277: "+proj=longlat +ellps=airy",
  27700: "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +units=m",
  29903: "+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +ellps=mod_airy +units=m",
  2157: "+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=0.99982 +x_0=600000 +y_0=750000 +ellps=GRS80 +units=m",
  3857: "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs",
};
const NAMES = { 4326: "WGS 84", 4258: "ETRS89", 4277: "OSGB36", 27700: "British National Grid", 29903: "Irish Grid", 2157: "Irish Transverse Mercator", 3857: "Web Mercator" };
function epsgDef(code) {
  code = +code;
  if (EPSG[code]) return { def: EPSG[code], name: `${NAMES[code]} (EPSG:${code})` };
  const z = code % 100;
  if (code > 32600 && code <= 32660) return { def: `+proj=utm +zone=${z} +datum=WGS84 +units=m`, name: `WGS 84 / UTM zone ${z}N (EPSG:${code})` };
  if (code > 32700 && code <= 32760) return { def: `+proj=utm +zone=${z} +south +datum=WGS84 +units=m`, name: `WGS 84 / UTM zone ${z}S (EPSG:${code})` };
  if (code >= 25828 && code <= 25838) return { def: `+proj=utm +zone=${z} +ellps=GRS80 +units=m`, name: `ETRS89 / UTM zone ${z}N (EPSG:${code})` };
  if (code >= 23028 && code <= 23038) return { def: `+proj=utm +zone=${z} +ellps=intl +units=m`, name: `ED50 / UTM zone ${z}N (EPSG:${code})` };
  // 14 Dec (F91): the two more a document's words can name (js/docread.js), so every code epsgFromWords gives is read.
  if (code >= 26901 && code <= 26923) return { def: `+proj=utm +zone=${z} +ellps=GRS80 +units=m`, name: `NAD83 / UTM zone ${z}N (EPSG:${code})` };
  if (code >= 28348 && code <= 28358) return { def: `+proj=utm +zone=${z} +south +ellps=GRS80 +units=m`, name: `GDA94 / MGA zone ${z} (EPSG:${code})` };
  return null; // GDA2020 / MGA (78xx) and the other national grids come from the grid table (projectionFor)
}

// A UTM zone's EPSG code on a datum, or null where EPSG has none (ED50 and ETRS89: zones 28–38 north; NAD83: 1–23
// north). Shared by the .prj reader and a document's words.
export function utmCode(datum, zone, north) {
  zone = +zone;
  if (!(zone >= 1 && zone <= 60) || north == null) return null;
  if (datum === "wgs84") return (north ? 32600 : 32700) + zone;
  if (datum === "etrs89") return north && zone >= 28 && zone <= 38 ? 25800 + zone : null;
  if (datum === "ed50") return north && zone >= 28 && zone <= 38 ? 23000 + zone : null;
  if (datum === "nad83") return north && zone <= 23 ? 26900 + zone : null;
  return null;
}

// The EPSG code a document's words name ("WGS84 UTM Zone 30N", "ED50 / UTM 31N", "GDA2020 MGA zone 55",
// "EPSG:32630"), or { code: null, why } where the words name a grid but leave its datum or hemisphere open, or null
// where they name no UTM or MGA grid (14 Dec, F91: "WGS84 UTM" was read as plain WGS 84). A datum is never assumed:
// WGS 84, ETRS89 and ED50 UTM differ by up to about 100 m.
const DATUM_WORDS = [["wgs84", /wgs[\s_-]*(19)?84/], ["etrs89", /etrs[\s_-]*(19)?89/], ["ed50", /\bed[\s_-]*(19)?50\b|european datum 1950/],
  ["nad83", /\bnad[\s_-]*(19)?83\b|north american datum (of )?1983/], ["gda2020", /\bgda[\s_-]*2020\b/], ["gda94", /\bgda[\s_-]*(19)?94\b/]];
export function epsgFromWords(text) {
  const t = String(text || "").toLowerCase();
  let m;
  if ((m = t.match(/\bepsg\s*[:#]?\s*(\d{4,5})\b/))) return { code: +m[1] };
  const named = DATUM_WORDS.filter(([, re]) => re.test(t)).map(([d]) => d);
  const datum = named.length === 1 ? named[0] : null;
  const datumWhy = named.length > 1 ? `names more than one datum (${named.join(", ")})` : "doesn't say which datum";
  if (/\bmga(?![a-z])|map grid of australia/.test(t)) {
    // "MGA94" and "MGA2020" carry their datum (the usual shorthand); "MGA 55" is a zone.
    const suffix = t.match(/\bmga(94|2020)\b/)?.[1];
    const datum = named.length === 1 ? named[0] : !named.length && suffix ? (suffix === "94" ? "gda94" : "gda2020") : null;
    const z = +(t.match(/zone\s*(\d{2})\b/)?.[1] || (!suffix && t.match(/\bmga\s*(\d{2})\b/)?.[1]) || 0);
    if (!z) return { code: null, why: "names MGA without its zone" };
    if (datum === "gda2020" && z >= 46 && z <= 59) return { code: 7800 + z };
    if (datum === "gda94" && z >= 48 && z <= 58) return { code: 28300 + z };
    return { code: null, why: `names MGA zone ${z} but ${datum ? `not a zone ${datum} has` : "not whether it's GDA94 or GDA2020"}` };
  }
  if (!/\butm|universal transverse mercator/.test(t)) return null;
  m = t.match(/(?:zone|utm)\s*(\d{1,2})\s*(north|south|[ns])?\b/);
  if (!m) return { code: null, why: "names UTM without its zone" };
  const z = +m[1];
  const hemi = m[2] || t.match(/\b(north|south)(ern)?\b/)?.[1] || null;
  const north = hemi ? hemi[0] === "n" : ["etrs89", "ed50", "nad83"].includes(datum) ? true : null;
  if (!datum) return { code: null, why: `names UTM zone ${z} but ${datumWhy}` };
  if (north == null) return { code: null, why: `names ${datum} UTM zone ${z} but not whether it's north or south` };
  const code = utmCode(datum, z, north);
  return code ? { code } : { code: null, why: `names ${datum} UTM zone ${z}${north ? "N" : "S"}, which has no EPSG code` };
}
const crsCode = (gj) => String(gj?.crs?.properties?.name || "").match(/EPSG:{1,2}(?:[\d.]*:)?(\d{4,5})\b/i)?.[1] || (/CRS84$/i.test(gj?.crs?.properties?.name || "") ? "4326" : null);

// A converter to WGS84 longitude/latitude from a .prj (WKT) or a proj string, with words for the card and the record.
export function converterFor(proj4, text, { name } = {}) {
  const p = proj4.Proj(text);
  const label = name || (String(text).match(/^\s*\w+\s*\[\s*"([^"]+)"/)?.[1] || "the file's coordinate system").replace(/_/g, " ");
  const dt = p.datum?.datum_type; // 1, 2: a 3- or 7-parameter shift; 4: WGS84; 5: no datum shift known
  const a = p.a, rf = p.rf || (p.b ? a / (a - p.b) : null);
  const grs80ish = Math.abs(a - 6378137) < 1 && rf && Math.abs(rf - 298.257) < 0.01;
  const geographic = p.projName === "longlat";
  const toWgs = proj4(text, "WGS84");
  const fix = (c) => c;
  if (dt === 4) return { name: label, how: geographic ? "WGS 84 longitude and latitude, used as it is" : `converted from ${label} (WGS 84) to longitude and latitude`, convert: geographic ? fix : (c) => toWgs.forward(c), datum: "WGS 84", accuracy_m: 0 };
  if (dt === 1 || dt === 2) return { name: label, how: `converted from ${label} to WGS 84 with a ${dt === 1 ? "3" : "7"}-parameter datum shift (good to a few metres)`, convert: (c) => toWgs.forward(c), datum: p.datumCode || label, accuracy_m: 5, shift: (p.datum.datum_params || []).slice(0, dt === 1 ? 3 : 7) };
  if (grs80ish) return { name: label, how: `converted from ${label} to longitude and latitude; its datum (ETRS89 or similar) is treated as WGS 84, which it matches to a metre or so`, convert: geographic ? fix : (c) => toWgs.forward(c), datum: "ETRS89 or similar", accuracy_m: 1 };
  return {
    name: label, how: `converted from ${label}, but its datum wasn't recognised, so no datum shift was applied: positions could be out by tens to hundreds of metres. Check the outline against the map`,
    convert: (c) => toWgs.forward(c), datum: "unknown", accuracy_m: null, warning: "datum not recognised: no shift applied",
  };
}

// No coordinate system given: longitude and latitude if every number fits, British National Grid if they fit that,
// otherwise ask. GeoJSON is WGS 84 by its standard (RFC 7946), so longitude and latitude there is not a guess; its
// fix, when wrong, is to re-save it as WGS 84 (a GeoJSON file has no .prj).
function guessConverter(proj4, coords, kind = "shapefile") {
  const geojson = kind === "GeoJSON";
  const [x0, y0, x1, y1] = boundsOf(coords);
  if (x0 >= -180 && x1 <= 180 && y0 >= -90 && y1 <= 90) {
    if (geojson) return { ...converterFor(proj4, EPSG[4326], { name: "WGS 84" }), code: 4326, text: EPSG[4326], how: "WGS 84, the GeoJSON standard" };
    return { ...converterFor(proj4, EPSG[4326], { name: "WGS 84" }), guessed: true, code: 4326, text: EPSG[4326], how: "no coordinate system given; the numbers are longitudes and latitudes, so WGS 84 was assumed" };
  }
  if (x0 >= 0 && x1 <= 700000 && y0 >= 0 && y1 <= 1300000) {
    return { ...converterFor(proj4, EPSG[27700], { name: "British National Grid" }), guessed: true, code: 27700, text: EPSG[27700],
      how: `no coordinate system given; the numbers fit British National Grid, so it was assumed and converted to WGS 84 (${geojson ? "if that's wrong, save the file as WGS 84 GeoJSON" : "if this is Irish or other data, add its .prj file"})` };
  }
  return null;
}

// The EPSG code a .prj names: its own AUTHORITY/ID (the last one is the whole CRS's), or a well-known Esri name.
const ESRI_NAMES = {
  british_national_grid: 27700, osgb_1936_british_national_grid: 27700, gcs_osgb_1936: 4277, tm65_irish_grid: 29903,
  irenet95_irish_transverse_mercator: 2157, gcs_wgs_1984: 4326, gcs_etrs_1989: 4258, gcs_european_1950: 4230,
  wgs_1984_web_mercator_auxiliary_sphere: 3857, gcs_north_american_1983: 4269,
};
export function epsgFromPrj(text) {
  const t = String(text || "");
  const ids = [...t.matchAll(/(?:AUTHORITY|ID)\s*\[\s*"EPSG"\s*,\s*"?(\d{4,6})"?\s*\]/gi)];
  if (ids.length) return { code: +ids.at(-1)[1], how: "read from the .prj" };
  const name = (t.match(/^\s*\w+\s*\[\s*"([^"]+)"/)?.[1] || "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
  if (ESRI_NAMES[name]) return { code: ESRI_NAMES[name], how: "read from the .prj" };
  let m;
  if ((m = name.match(/^(wgs_1984|etrs_1989|ed_1950|nad_1983)_utm_zone_(\d{1,2})([ns])$/))) {
    const code = utmCode({ wgs_1984: "wgs84", etrs_1989: "etrs89", ed_1950: "ed50", nad_1983: "nad83" }[m[1]], m[2], m[3] === "n");
    if (code) return { code, how: "read from the .prj" };
  }
  return null;
}

// Projection only, unproject, plan and apply are the native-reading core's (js/nativeread.js), shared with the
// cross-check and service sites so a site file is read by the same route as everything else.
const onEarth = (g) => coordsOf(g).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90);
function centreOf(geoms) {
  if (!geoms.length) return null;
  const [w, s2, e, n] = turf.bbox(turf.featureCollection(geoms.map((g) => ({ type: "Feature", properties: {}, geometry: g }))));
  return [(w + e) / 2, (s2 + n) / 2];
}
const sizeOf = (kind, geometry) => {
  const f = { type: "Feature", properties: {}, geometry };
  return kind === "polygon" ? { area_ha: round(M.areaKm2(f) * 100, 2) } : kind === "line" ? { length_km: round(M.lengthKm(f), 3) } : { points: geometry.type === "MultiPoint" ? geometry.coordinates.length : 1 };
};

// The person's answer to a layer waiting for a decision: an EPSG transformation code (one of the options, or another
// between the same CRSs that can be applied here), or "none" (use it with no datum shift, flagged). Converts that
// layer's features again from the file's own coordinates.
export async function resolveLayer(file, layerName, choice, { geodesy = defaultGeodesy() } = {}) {
  const { proj4 } = await load();
  const layer = file?.layers.find((l) => l.name === layerName) || (file?.layers.length === 1 ? file.layers[0] : null);
  if (!layer) throw new Error(`No layer called "${layerName}" in the file.`);
  if (!layer.crs.pending) throw new Error(`${layer.name} doesn't need a decision.`);
  const projOnly = layer._src.text ? projectionOnly(proj4, layer._src.text) : null;
  if (!projOnly) throw new Error("The file's coordinate system couldn't be read, so it can only be used if the .prj is fixed.");
  let convert, crs;
  if (String(choice).toLowerCase() === "none") {
    convert = (g) => mapCoords(g, projOnly);
    crs = { name: layer.crs.name, epsg: layer.crs.epsg, datum: "as WGS 84, unshifted", accuracy_m: null, chosen_by: "the person",
      how: `${layer.crs.name}: used with no datum transformation, as you chose. Positions could be out by tens to hundreds of metres`, warning: "no datum shift applied (the person's choice)" };
  } else {
    if (!layer.crs.epsg) throw new Error("The file's coordinate system has no EPSG code, so only \"none\" can be chosen.");
    // Through the core, with the person's operation held to every vertex of the layer on its own datum (R1).
    const r = await toWgs84With({ geoms: file.features.filter((x) => x.layer === layer.name).map((f) => f.raw), unproject: projOnly, source: layer.crs.epsg, operation: choice, geodesy });
    const o = r.operation;
    const shifted = new Map(file.features.filter((x) => x.layer === layer.name).map((f, i) => [f.raw, r.geoms[i]]));
    convert = (g) => shifted.get(g);
    crs = { name: layer.crs.name, epsg: layer.crs.epsg, datum: r.source.base_name, accuracy_m: o.accuracy_m, transformation: o, chosen_by: "the person",
      how: `converted from ${layer.crs.name} to WGS 84 with EPSG:${o.code}, ${o.name}, good to about ${o.accuracy_m ?? "an unknown number of"} m, as you chose` };
  }
  for (const f of file.features.filter((x) => x.layer === layer.name)) { f.geometry = convert(f.raw); f.size = sizeOf(f.kind, f.geometry); }
  layer.crs = crs;
  return { layer: layer.name, how: crs.how, ...(crs.warning ? { warning: crs.warning } : {}) };
}

// ---- reading ------------------------------------------------------------------------------------------------
// files: [{ name, bytes: Uint8Array }] (names may include folder paths). Returns { name, layers, features, notes,
// skipped }. Features: { fid, layer, label, kind, geometry (WGS84), props, size }.
// grids (optional; catalogue/grids.json): a GeoJSON or service layer naming a national grid Tobler's short table
// lacks (RD, MGA…) is read through the grid table's projection rather than refused.
// geodesy (optional; the page passes the EPSG tools' fileGeodesy): { plan, useOperation, findByName }. With it, the
// datum transformation is chosen from the live EPSG registry for where the data is, as for typed coordinates, and a
// layer that needs a judgement waits for the person (the analyst asks, following the coordinate-reference skill).
// Without it, Tobler's own (the pinned copy, offline if need be). A layer the registry can't settle waits for the
// person; it's never shifted by anything but a registered transformation, and never passed off as shifted.
export async function readFiles(files, { geodesy = defaultGeodesy(), grids = null } = {}) {
  const { proj4, parseShp, parseDbf, unzipSync, strFromU8 } = await load();
  const total = files.reduce((n, f) => n + f.bytes.byteLength, 0);
  if (total > MAX_BYTES) throw new Error(`That's ${Math.round(total / 1e6)} MB. Site files are usually far smaller: try just the boundary layer (up to ${MAX_BYTES / 1e6} MB).`);
  const all = [], skipped = [], notes = [];
  for (const f of files) {
    if (/(^|[\\/])(__MACOSX|\.)/.test(f.name)) continue;
    const x = ext(f.name);
    if (x === "zip" || x === "kmz") {
      let entries;
      try { entries = unzipSync(f.bytes); } catch { skipped.push(`${base(f.name)}: couldn't be opened as a ${x === "kmz" ? "KMZ (a zipped KML)" : "zip"}`); continue; }
      let list = Object.entries(entries).filter(([n]) => !/(^|\/)(__MACOSX|\.)/.test(n) && !n.endsWith("/"));
      if (x === "kmz") {
        // A KMZ carries its KML (usually doc.kml) with icons and images; only the KML is read, named after the KMZ.
        list = list.filter(([n]) => ext(n) === "kml");
        if (!list.length) { skipped.push(`${base(f.name)}: no KML inside it`); continue; }
        if (list.length === 1) list = [[`${stem(base(f.name))}.kml`, list[0][1]]];
      }
      for (const [n, b] of list) all.push({ name: n, bytes: b, from: base(f.name) });
    } else all.push(f);
  }
  // A PDF: its georeferenced map pages become layers, each like a shapefile with a .prj (js/pdfread.js); its text is
  // kept for reading what's proposed, and never leaves the page here.
  const documents = [], pdfLayers = [];
  for (const f of all.filter((x) => ext(x.name) === "pdf")) {
    const { proj4 } = await load();
    let r;
    const projectFor = (vp) => { const P = proj4(vp.wkt || epsgDef(vp.epsg)?.def); return (c) => P.forward(c); };
    try { r = await readPdf(f.bytes, { projectFor }); } catch (e) { skipped.push(`${base(f.name)}: couldn't be opened as a PDF (${String(e.message || e).slice(0, 80)})`); continue; }
    documents.push({ name: base(f.name), pages: r.pages, text: r.text });
    notes.push(...r.notes.map((t) => `${base(f.name)}: ${t}`));
    const usable = r.layers.filter((l) => !PDF_SKIP_LAYER.test(l.name.trim()));
    const left = r.layers.length - usable.length;
    if (!r.layers.length) skipped.push(`${base(f.name)}: no georeferenced map in it (a GeoPDF exported from GIS carries one; a scanned or plain plan doesn't), so no shapes could be read`);
    else if (left) notes.push(`${base(f.name)}: ${left} layer${left > 1 ? "s" : ""} with no meaningful name (such as "Other 2") left out`);
    usable.sort((a, b) => pdfLayerRank(a.name) - pdfLayerRank(b.name));
    for (const l of usable) pdfLayers.push({ file: base(f.name), layer: l });
  }
  const groups = new Map();
  for (const { file: fname, layer: l } of pdfLayers) {
    const nm = `${l.name}${pdfLayers.filter((x) => x.layer.name === l.name).length > 1 ? ` (page ${l.page}, ${l.frame})` : ""}`;
    groups.set(`pdf:${fname}:${nm}`.toLowerCase(), { name: nm, parts: { _pdf: { ...l, file: fname } } });
  }
  for (const f of all) {
    if (ext(f.name) === "pdf") continue;
    const k = stem(f.name).toLowerCase();
    if (!groups.has(k)) groups.set(k, { name: base(stem(f.name)), parts: {} });
    groups.get(k).parts[ext(f.name)] = f.bytes;
  }
  const layers = [], features = [];
  const text = (b) => (b ? strFromU8(b) : null);
  for (const g of groups.values()) {
    const P = g.parts;
    let rows = null, conv = null, kindName, crsText = null, code = null, codeHow = null;
    try {
      if (P._pdf) {
        // Shapes in the map's own grid, with its WKT as the .prj: the same route as a shapefile from here on.
        kindName = "GeoPDF";
        const l = P._pdf;
        rows = l.rows;
        crsText = l.wkt || null;
        if (crsText) {
          conv = converterFor(proj4, crsText);
          const id = epsgFromPrj(crsText);
          if (id) ({ code, how: codeHow } = { code: id.code, how: "read from the PDF's georeferencing" });
          else if (geodesy?.findByName) {
            const name = String(crsText).match(/^\s*\w+\s*\[\s*"([^"]+)"/)?.[1];
            const hit = name ? await geodesy.findByName(name).catch(() => null) : null;
            if (hit) { code = hit.code; codeHow = `matched by name to EPSG:${hit.code} (${hit.name})`; }
          }
        } else if (l.epsg) { const d = epsgDef(l.epsg); if (d) { conv = converterFor(proj4, d.def, d); crsText = d.def; code = +l.epsg; codeHow = "named in the PDF"; } }
        // One line per map frame for the card; what's particular to a layer (closed along the frame, markers) on its own.
        const frameNote = `${l.file}: the map on page ${l.page} (frame "${l.frame}") is read to about ${l.accuracy_m} m (its scale and the fit of its control points). Shapes from it are derived from the plan, not official boundaries.`;
        if (!notes.includes(frameNote)) notes.push(frameNote);
        for (const t of l.notes) notes.push(`${g.name}: ${t}.`);
      } else if (P.shp) {
        kindName = "shapefile";
        const shapes = parseShp(P.shp);
        let attrs = [];
        if (P.dbf) { try { attrs = parseDbf(P.dbf, text(P.cpg) || undefined); } catch { notes.push(`${g.name}: its attribute table (.dbf) couldn't be read, so features have no names`); } }
        else notes.push(`${g.name}: no .dbf, so features have no names or attributes`);
        rows = shapes.map((geometry, i) => ({ geometry, props: attrs[i] || {} }));
        if (P.prj) {
          crsText = text(P.prj);
          conv = converterFor(proj4, crsText);
          const id = epsgFromPrj(crsText);
          if (id) ({ code, how: codeHow } = id);
          else if (geodesy?.findByName) {
            const name = String(crsText).match(/^\s*\w+\s*\[\s*"([^"]+)"/)?.[1];
            const hit = name ? await geodesy.findByName(name).catch(() => null) : null;
            if (hit) { code = hit.code; codeHow = `matched by name to EPSG:${hit.code} (${hit.name})`; }
          }
        }
      } else if (P.geojson || P.json) {
        kindName = "GeoJSON";
        const gj = JSON.parse(text(P.geojson || P.json));
        const list = gj.type === "FeatureCollection" ? gj.features : gj.type === "Feature" ? [gj] : gj.type && gj.coordinates ? [{ type: "Feature", geometry: gj, properties: {} }] : null;
        if (!list) { skipped.push(`${g.name}: not GeoJSON features`); continue; }
        rows = list.map((f) => ({ geometry: f.geometry, props: f.properties || {} }));
        const named = crsCode(gj);
        if (named) {
          // Tobler's short table first, then the grid table's national grids (RD, MGA…) through the core, so a
          // service layer in its country's grid is read in its own coordinates rather than the server's WGS 84.
          const d = epsgDef(named) || (grids ? projectionFor(named, grids) : null);
          if (!d) { skipped.push(`${g.name}: it says its coordinates are EPSG:${named}, which this page can't convert yet. Save it as WGS 84 (EPSG:4326) and drop it again`); continue; }
          conv = converterFor(proj4, d.def, d);
          crsText = d.def; code = +named; codeHow = "named in the GeoJSON";
        }
      } else if (P.kml) {
        kindName = "KML";
        let read;
        try { read = readKml(text(P.kml)); } catch { skipped.push(`${g.name}.kml: couldn't be read as KML`); continue; }
        rows = read.rows;
        notes.push(...read.notes.map((t) => `${g.name}: ${t}`));
        // KML is WGS 84 longitude and latitude by its standard; there's nothing to read or guess.
        conv = { ...converterFor(proj4, EPSG[4326], { name: "WGS 84" }), how: "WGS 84, the KML standard" };
        crsText = EPSG[4326]; code = 4326; codeHow = "the KML standard";
      } else {
        const has = Object.keys(P).filter((e) => !["shx", "cpg", "prj", "qmd", "xml", "sbn", "sbx", "qix", "fix", "aih", "ain", "atx", "lock"].includes(e));
        if (P.dbf && !P.shp) skipped.push(`${g.name}.dbf: no matching .shp, so there are no shapes. Drop the .shp with it, or the whole folder`);
        else if (has.length) skipped.push(`${g.name}.${has[0]}: not a file type Tobler reads (shapefiles, zips, GeoJSON, KML or KMZ, and GeoPDF maps)`);
        else if (P.prj || P.shx) skipped.push(`${g.name}: only its ${P.prj ? ".prj" : ".shx"} arrived. Drop the .shp and .dbf with it, or the whole folder`);
        continue;
      }
    } catch (e) { skipped.push(`${g.name}: couldn't be read (${String(e.message || e).slice(0, 100)})`); continue; }
    rows = rows.filter((r) => r.geometry && kindOf(r.geometry.type) && r.geometry.coordinates?.length);
    if (!rows.length) { skipped.push(`${g.name}: no shapes in it`); continue; }
    if (!conv) {
      conv = guessConverter(proj4, rows.flatMap((r) => coordsOf(r.geometry)).slice(0, 5000), kindName);
      if (!conv) {
        skipped.push(kindName === "GeoJSON"
          ? `${g.name}: the coordinates aren't longitude and latitude or British National Grid, so they can't be placed. Save it as WGS 84 GeoJSON and drop it again`
          : `${g.name}: there's no .prj and the coordinates aren't longitude and latitude or British National Grid, so they can't be placed. Drop the .prj file with it`);
        continue;
      }
      crsText = conv.text; code = conv.code; codeHow = conv.guessed ? "guessed from the numbers" : "the GeoJSON standard";
    }
    // The projection first, on the file's own datum: replaced below by the registry's transformation.
    const raws = rows.map((r) => mapCoords(r.geometry, (c) => [c[0], c[1]]));
    let geoms = raws.map((g2) => mapCoords(g2, (c) => conv.convert(c)));
    let crs = { name: conv.name, how: conv.how, datum: conv.datum, accuracy_m: conv.accuracy_m, ...(conv.guessed ? { guessed: true } : {}), ...(conv.transformation ? { transformation: conv.transformation } : {}), ...(conv.warning ? { warning: conv.warning } : {}), ...(code ? { epsg: code, epsg_how: codeHow } : {}) };
    if (geodesy) {
      const at = centreOf(geoms.filter(onEarth));
      const projOnly = crsText ? projectionOnly(proj4, crsText) : null;
      if (!code || !at || !projOnly) {
        crs = { ...crs, pending: { why: code ? "The file's coordinates couldn't be placed to choose a transformation." : "The file's coordinate system couldn't be matched to an EPSG code, so no transformation could be chosen from the registry.", options: [], recommended: null } };
      } else {
        let pl = null;
        // The native-reading core: every vertex on the file's own datum tested against the operation's area (R1).
        try { pl = await toWgs84({ geoms: raws, unproject: projOnly, source: code, lonlat: at, geodesy }); }
        catch (e) { crs = { ...crs, pending: { why: `The EPSG registry couldn't be read (${String(e.message || e).slice(0, 80)}), so no transformation could be chosen.`, options: [], recommended: null } }; }
        if (pl) {
          const src = pl.source;
          const named = `${src.given_name} (EPSG:${src.given})`;
          const guess = conv.guessed ? `no coordinate system was given, so ${named} was assumed from the numbers (if that's wrong, ${kindName === "GeoJSON" ? "save the file as WGS 84 GeoJSON" : "add the .prj"}); ` : "";
          if (pl.kind === "none") {
            geoms = pl.geoms;
            crs = { name: named, epsg: src.given, epsg_how: codeHow, datum: src.base_name, accuracy_m: 0, how: `${guess}${named}${codeHow === "read from the .prj" || guess ? "" : `, ${codeHow}`}: already on WGS 84, so no datum transformation was needed`, ...(conv.guessed ? { guessed: true } : {}) };
          } else if (pl.kind === "apply") {
            geoms = pl.geoms;
            const o = pl.operation;
            crs = { name: named, epsg: src.given, epsg_how: codeHow, datum: src.base_name, accuracy_m: o.accuracy_m, transformation: o,
              how: `${guess}converted from ${named}${codeHow === "read from the .prj" || guess ? "" : ` (${codeHow})`} to WGS 84 with EPSG:${o.code}, ${o.name}, good to about ${o.accuracy_m} m, chosen from the EPSG registry for where the data is`, ...(conv.guessed ? { guessed: true } : {}) };
          } else {
            crs = { ...crs, name: named, epsg: src.given, epsg_how: codeHow, pending: { why: pl.why, options: pl.options, recommended: pl.recommended } };
          }
        }
      }
      if (crs.pending) {
        // Drawn on its own datum, unshifted, as the card says: never with a shift proj4 knows from its own tables or a
        // .prj's TOWGS84 (architect's review, 12 Dec).
        const projOnly2 = crsText ? projectionOnly(proj4, crsText) : null;
        if (projOnly2) geoms = raws.map((g2) => mapCoords(g2, projOnly2));
        crs.how = `${crs.name}: needs a decision before it can be used. ${crs.pending.why} Shown for now on its own datum, with no datum shift`;
      }
    }
    // Every coordinate converted (2D: heights and measures are dropped); anything off the Earth is left out.
    let bad = 0;
    const layer = { name: g.name, type: kindName, crs, count: 0, _src: { text: crsText, code }, ...(P._pdf ? { document: { file: P._pdf.file, page: P._pdf.page, frame: P._pdf.frame, accuracy_m: P._pdf.accuracy_m, derived: "from the plan in the document, not an official boundary" } } : {}) };
    rows.forEach((r, i) => {
      const geometry = geoms[i];
      if (!onEarth(geometry)) { bad++; return; }
      const kind = kindOf(geometry.type);
      const n = features.length + 1;
      features.push({ fid: `F${n}`, layer: g.name, kind, geometry, props: r.props, label: labelOf(r.props, g.name, layer.count + 1), size: sizeOf(kind, geometry), raw: raws[i] });
      layer.count++;
    });
    if (bad) notes.push(`${g.name}: ${bad} feature${bad > 1 ? "s" : ""} landed off the Earth after conversion and ${bad > 1 ? "were" : "was"} left out (wrong coordinate system?)`);
    if (layer.count) layers.push(layer);
  }
  const name = files.length === 1 ? base(files[0].name) : layers.length === 1 ? `${layers[0].name}${{ shapefile: ".shp", KML: ".kml" }[layers[0].type] || ".geojson"}` : `${files.length} files`;
  return { name, layers, features, notes, skipped, ...(documents.length ? { documents } : {}) };
}

const NAME_KEYS = [/^name$/i, /^site_?name$/i, /^site$/i, /^title$/i, /^label$/i, /name/i, /^desc(ription)?$/i, /^ref(erence)?$/i, /^id$/i];
function labelOf(props, layer, n) {
  const keys = Object.keys(props || {});
  for (const re of NAME_KEYS) {
    const k = keys.find((x) => re.test(x) && props[x] != null && String(props[x]).trim() && String(props[x]).trim().length <= 80);
    if (k) return String(props[k]).trim();
  }
  return `${layer} ${n}`;
}
// A compact view of a loaded file for the analyst and the card: never the coordinates.
export function fileSummary(file, limit = 40) {
  if (!file) return null;
  const counts = {};
  for (const f of file.features) counts[f.kind] = (counts[f.kind] || 0) + 1;
  return {
    file: file.name,
    contents: Object.entries(counts).map(([k, n]) => `${n} ${k}${n > 1 ? "s" : ""}`).join(", "),
    coordinates: file.layers.map((l) => `${l.name}: ${l.crs.how}`),
    ...(file.layers.some((l) => l.crs.pending) ? { waiting_for_a_decision: file.layers.filter((l) => l.crs.pending).map((l) => ({ layer: l.name, crs: l.crs.name, why: l.crs.pending.why, recommended: l.crs.pending.recommended, options: l.crs.pending.options })) } : {}),
    features: file.features.slice(0, limit).map((f) => ({ fid: f.fid, label: f.label, kind: f.kind, ...f.size, ...(file.layers.length > 1 ? { layer: f.layer } : {}) })),
    ...(file.features.length > limit ? { not_listed: `${file.features.length - limit} more not listed; fields: ${Object.keys(file.features[0]?.props || {}).slice(0, 15).join(", ")}` } : {}),
    ...(file.notes?.length ? { notes: file.notes } : {}),
  };
}

// ---- building places ----------------------------------------------------------------------------------------
// From the features picked: one place (combine "parts": one site in pieces) or one per feature ("separate").
// Points and lines need buffer_m (metres, measured round the shape, not in degrees). Returns [{ feature, origin, name }].
export function placesFromFile(file, { fids, combine = "parts", buffer_m = null, name = null } = {}) {
  if (!file?.features?.length) throw new Error("No file is loaded. Ask the person to drop the site's file on the map.");
  const pick = fids === "all" || !fids?.length ? file.features : fids.map((id) => {
    const f = file.features.find((x) => x.fid === id || x.fid === String(id).toUpperCase());
    if (!f) throw new Error(`No feature ${id} in ${file.name}.`);
    return f;
  });
  if (!pick.length) throw new Error("Pick at least one feature.");
  const waiting = [...new Set(pick.map((f) => file.layers.find((l) => l.name === f.layer)).filter((l) => l?.crs.pending))];
  if (waiting.length) {
    const e = new Error(`The coordinates of ${waiting.map((l) => l.name).join(", ")} need a decision first: ${waiting[0].crs.pending.why}`);
    e.needs_decision = true;
    throw e;
  }
  const needWidth = pick.filter((f) => f.kind !== "polygon");
  if (needWidth.length && !(buffer_m > 0)) {
    const e = new Error(`${needWidth.length === pick.length ? "These are" : "Some of these are"} ${[...new Set(needWidth.map((f) => `${f.kind}s`))].join(" and ")}, so they need a width to become a site.`);
    e.needs_width = true;
    throw e;
  }
  if (buffer_m != null && !(buffer_m >= 0.5 && buffer_m <= 50000)) throw new Error("A width between 0.5 m and 50 km, please.");
  const crsOf = (f) => file.layers.find((l) => l.name === f.layer)?.crs;
  const shapeOf = (f) => {
    const feat = { type: "Feature", properties: {}, geometry: f.geometry };
    // js/measure.js buffers in a plane centred on the shape, on the ellipsoid, so the width is metres on the ground anywhere.
    if (f.kind !== "polygon") return M.buffer(feat, (buffer_m) / 1000, { steps: 8 });
    return safeValid(feat) ? feat : M.buffer(feat, (0) / 1000) || feat;
  };
  const build = (feats, given) => {
    const steps = [];
    let shape;
    const shapes = feats.map(shapeOf).filter(Boolean);
    if (!shapes.length) throw new Error("Those features gave no shape.");
    if (shapes.length > 1) { shape = turf.union(turf.featureCollection(shapes)) || shapes[0]; steps.push(`${shapes.length} features joined into one site`); }
    else shape = shapes[0];
    if (feats.some((f) => f.kind !== "polygon")) steps.push(`${buffer_m} m either side of the ${[...new Set(feats.filter((f) => f.kind !== "polygon").map((f) => f.kind))].join(" and ")}`);
    shape = { type: "Feature", properties: {}, geometry: shape.geometry };
    // What the file cuts out stays cut out (Rob, 2 Jan 2027): it isn't the site.
    if (shapes.length > 1) { const r = G.closeSlivers(shape); if (r.closed) { shape = r.feature; steps.push(`${r.closed} sliver${r.closed > 1 ? "s" : ""} under a metre wide closed where they join`); } }
    const cut = G.cutOuts(shape).words;
    if (cut) steps.push(cut);
    const n = countVertices(shape.geometry);
    if (n > MAX_VERTICES) {
      let tol = 0.000005, s = shape;
      while (countVertices(s.geometry) > MAX_VERTICES && tol < 0.01) { tol *= 2; s = turf.simplify(shape, { tolerance: tol, highQuality: true }); }
      steps.push(`simplified from ${n} to ${countVertices(s.geometry)} corners (moves the edge by up to about ${Math.max(1, Math.round(tol * M.degreeKm(90).lat * 1000))} m)`);
      shape = s;
    }
    shape = G.roundCoords(shape);
    const allPolygons = feats.every((f) => f.kind === "polygon");
    const layers = [...new Set(feats.map((f) => f.layer))];
    const crs = crsOf(feats[0]), accuracy_m = statedAccuracy(feats.map((f) => file.layers.find((l) => l.name === f.layer)));
    const origin = {
      method: "file", file: file.name, layer: layers.join(", "), features: feats.map((f) => ({ fid: f.fid, label: f.label })),
      crs: { name: crs?.name, how: crs?.how, ...(crs?.epsg ? { epsg: crs.epsg } : {}), ...(crs?.guessed ? { guessed: true } : {}), ...(crs?.transformation ? { transformation: crs.transformation } : {}), ...(crs?.fallback ? { fallback: crs.fallback } : {}), ...(crs?.warning ? { warning: crs.warning } : {}), ...(crs?.chosen_by ? { chosen_by: crs.chosen_by } : {}), ...(accuracy_m ? { accuracy_m } : {}) },
      ...(buffer_m && !allPolygons ? { buffer_m } : {}), steps,
      ...(file.layers.find((l) => l.name === feats[0].layer)?.document ? { document: file.layers.find((l) => l.name === feats[0].layer).document } : {}),
      role: allPolygons ? "footprint" : "area",
      role_why: allPolygons ? `the outline from your file ${file.name}` : `the site as you defined it: ${buffer_m} m round ${feats.length > 1 ? "the features" : `${feats[0].label}`} from your file`,
      at: new Date().toISOString(),
    };
    return { feature: shape, origin, name: given || (feats.length === 1 ? feats[0].label : stem(file.name)) };
  };
  if (combine === "separate") return pick.map((f) => build([f], pick.length === 1 ? name : null));
  return [build(pick, name)];
}
// How well a site's outline is placed, from what its layers state (js/relation.js holds "on the site" to it): each layer's
// conversion and the plan it was read from, taken together; the worst layer's where a site joins several. Null: none stated.
function statedAccuracy(layers) {
  const m = maxOf(layers.map((l) => Math.hypot(l?.crs?.accuracy_m || 0, l?.document?.accuracy_m || 0)));
  return m > 0 ? Math.ceil(m * 10 - 1e-9) / 10 : null;
}
function safeValid(f) { try { return turf.booleanValid(f); } catch { return true; } }
function countVertices(g) { return coordsOf(g).length; }

// One line for the card, the project summary and the run record: how the place came from the file.
export function fileOriginText(o) {
  if (o?.method !== "file") return null;
  const which = o.features?.length === 1 ? `"${o.features[0].label}"` : `${o.features?.length} features`;
  const doc = o.document ? `, ${o.document.page ? `page ${o.document.page}'s map` : "the map in it"}, good to about ${o.document.accuracy_m} m, ${o.document.derived}` : "";
  return `from your file ${o.file} (${which}${o.buffer_m ? `, ${o.buffer_m} m wide` : ""}${doc}); ${o.crs?.how || "coordinates as given"}`;
}
