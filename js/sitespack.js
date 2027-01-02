// A project's sites as one download for a GIS analyst (Rob, 26 Dec): a GeoPackage with a layer for each kind of shape, a
// QGIS project that opens it styled and labelled, the same table as a CSV, and a README. No analysis needed: it's read
// from the sites themselves, as they are on the day. The analysis's own pack is js/datapack.js, whose writers this uses.
//
// Coordinates: WGS 84 as stored (invariant 2), and the QGIS project opens in WGS 84 too (Rob, 26 Dec: no second place
// that picks a grid, invariant 10), set to measure on the ellipsoid in metres and hectares, so its figures match these.
// What isn't known stays blank or says so: an outline with no stated accuracy has none, a licence not stated says that.
import { centroid } from "./vendor/turf.js";
import * as M from "./measure.js";
import { writeGeoPackage, qgisProject, csv, crsFor, kindOf, envelope, slugOf } from "./datapack.js";
import { attributionLines } from "./attribution.js";
import { siteAccuracy } from "./relation.js";
import { placeRole } from "./siterole.js";
import { webLink } from "./weblink.js";

// Field, type, and what it holds (the README's list). The first few are what a person looks for first.
export const SITE_FIELDS = [
  ["name", "TEXT", "The site's name in Tobler."],
  ["note", "TEXT", "Your note on the site."],
  ["link", "TEXT", "Your link."],
  ["project", "TEXT", "The project it's in."],
  ["status", "TEXT", "accepted, or suggested: Tobler proposed it and nobody has said yes yet."],
  ["area_ha", "REAL", "Area in hectares (areas only)."],
  ["perimeter_m", "REAL", "Length of the boundary in metres, holes included (areas only)."],
  ["length_m", "REAL", "Length in metres (lines only)."],
  ["centre_lon", "REAL", "Longitude of the centre, WGS 84. For an odd shape the centre can fall outside it."],
  ["centre_lat", "REAL", "Latitude of the centre, WGS 84."],
  ["shape_is", "TEXT", "What the shape stands for: the site, an area asked for round a place, a search area (where the site probably is), or a point."],
  ["how_made", "TEXT", "How the shape was made."],
  ["made_from", "TEXT", "The file, service, figure or published outline it came from."],
  ["source_licence", "TEXT", "The licence of a published source, as its publisher states it."],
  ["accuracy_m", "REAL", "How well the shape is placed, in metres, where the source or its conversion says. Blank means not stated."],
  ["positions", "TEXT", "How the coordinates reached WGS 84."],
  ["caution", "TEXT", "Read this before relying on the shape."],
  ["history", "TEXT", "How it was built and what was changed since."],
  ["made_at", "TEXT", "When it was made (UTC)."],
  ["tobler_id", "TEXT", "Tobler's id for the site. It stays the same if the site is renamed, so join on it."],
];
const TABLES = { polygon: ["sites", "Sites"], line: ["site_lines", "Sites: lines"], point: ["site_points", "Sites: points"] };
const RED = "#d62728";

const round = (v, dp) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(dp));
const words = (list) => [...new Set(list.map((x) => String(x || "").replace(/\s+/g, " ").trim()).filter(Boolean))].join("; ");

/** The whole outline: a site drawn in several pieces keeps the largest as its shape and the rest beside it. */
function geometryOf(s) {
  const g = s.feature.geometry, extra = s.extraParts || [];
  return extra.length && g.type === extra[0].type ? { type: `Multi${g.type}`, coordinates: [g.coordinates, ...extra.map((x) => x.coordinates)] } : g;
}

// How a site was made, from its own record (origin), in words.
function made(o = {}) {
  const file = o.file || o.document?.file, page = o.document?.page ? `, page ${o.document.page}` : "";
  const osm = o.figure?.matched_to?.name;
  if (o.service) return { how: "From a map service", from: words([o.service.layer, o.service.host]), licence: o.service.licence || "not stated" };
  if (o.figure) return { how: o.method === "drawn" ? "Drawn by hand over a map figure" : "Traced from a map figure", from: words([file ? `${file}${page}` : "a pasted picture", osm && `placed by matching it to ${osm}`]) };
  if (o.method === "file") return { how: "From a file", from: words([`${file || "a file"}${page}`, o.layer && `layer ${o.layer}`, (o.features || []).map((f) => f.label).slice(0, 10).join(", ")]) };
  if (o.method === "words") {
    const a = o.anchor || {}, s = a.source;
    return { how: "Found from a description", from: words([a.name || a.place, s && [s.publisher, s.title].filter(Boolean).join(", "), s?.url]), licence: s ? s.licence || "not stated" : "" };
  }
  if (o.method === "device") return { how: "From a phone's location", from: "" };
  return { how: o.method === "drawn" ? "Drawn on the map" : `Made by: ${o.method || "not recorded"}`, from: "" };
}
const ROLE = { footprint: "the site", area: "an area asked for", search_area: "a search area, not the site's outline", point: "a point" };

/** One site → { kind, geom, props }. s: a kept site (js/projectstore.js) or the page's own. */
export function siteRow(s, project = "") {
  const geom = geometryOf(s), kind = kindOf(geom), o = s.origin || {};
  const f = { type: "Feature", properties: {}, geometry: geom };
  const [lon, lat] = geom.type === "Point" ? geom.coordinates : centroid(f).geometry.coordinates;
  const m = made(o), role = placeRole(o, geom), acc = siteAccuracy(o);
  const suggested = s.status === "proposed" || s.status === "revising";
  return { kind, geom, props: {
    name: s.name || s.alias || "An unnamed site", note: s.note?.text || "", link: webLink(s.note?.link) || "", project, status: suggested ? "suggested" : "accepted",
    area_ha: kind === "polygon" ? round(M.areaKm2(geom) * 100, 4) : null, perimeter_m: kind === "polygon" ? round(M.lengthKm(f) * 1000, 1) : null, length_m: kind === "line" ? round(M.lengthKm(f) * 1000, 1) : null,
    centre_lon: round(lon, 6), centre_lat: round(lat, 6), shape_is: ROLE[role.role] || role.role, how_made: m.how, made_from: m.from, source_licence: m.licence || "",
    accuracy_m: /^not stated/.test(acc.basis) ? null : acc.m, positions: o.crs?.how || (o.method === "drawn" ? "drawn on the map in WGS 84" : ""),
    caution: words([suggested && "Suggested by Tobler, not accepted yet", role.role === "search_area" && `A search area: ${role.why}`, o.crs?.warning, o.document?.derived || (o.figure ? "Placed from a figure, not an official boundary" : ""),
      ...(o.figure?.accepted_by_the_person ? ["Tobler wasn't certain of it, and you accepted it", ...Object.values(o.figure.accepted_by_the_person).flat()] : [])]),
    history: words([...(o.steps || []), ...(s.edits || []).map((e) => e.change)]), made_at: o.at || "", tobler_id: String(s.id),
  } };
}

/** The pack: { name, files, summary }. sites: kept sites, in the order to list them. archived: how many were left out. */
export function buildSitesPack(sites, { SQL, project = "", archived = 0, grids = null, now = new Date().toISOString() }) {
  const rows = sites.map((s) => siteRow(s, project));
  const slug = slugOf(project || "sites"), name = `tobler-${slug}${/(^|-)sites?$/.test(slug) ? "" : "-sites"}`, fields = SITE_FIELDS.map(([n, t]) => [n, t]);
  const layers = Object.entries(TABLES).map(([kind, [table, title]]) => ({ table, title, kind, fields, description: `Sites kept in Tobler${project ? `, project ${project}` : ""}, as they were on ${now.slice(0, 10)}.`,
    rows: rows.filter((r) => r.kind === kind), look: { group: project || "Sites", colour: RED, label: "name", tip: SITE_TIP } })).filter((l) => l.rows.length);
  const wgs = { ...crsFor(4326), units: "degrees" };
  const credits = attributionLines(sites.map((s) => s.origin).flatMap((o) => (o?.anchor?.source ? [{ dataset: o.anchor.source.title, publisher: o.anchor.source.publisher, licence: o.anchor.source.licence || "" }]
    : o?.service ? [{ dataset: o.service.layer, publisher: o.service.host || o.service.layer, licence: o.service.licence || "" }]
    : o?.figure?.matched_to?.name ? [{ dataset: o.figure.matched_to.name, publisher: "OpenStreetMap contributors", licence: o.figure.matched_to.licence || "ODbL" }] : []))).map((l) => l.text);
  const about = [["pack", `Tobler sites, made ${now}`], ["project", project], ["sites", String(rows.length)], ["archived_sites_left_out", String(archived)], ["coordinates", "WGS 84 (EPSG:4326), as stored"],
    ["measured", M.METHOD], ...credits.map((c) => ["credit", c])].map(([key, value]) => ({ key, value }));
  const gpkg = writeGeoPackage(SQL, { srs: wgs, layers, tables: [{ table: "about", title: "About this download", fields: [["key", "TEXT"], ["value", "TEXT"]], rows: about }], now });
  // The view: every site, with room round a single small one.
  const boxes = rows.map((r) => envelope(r.geom)), pad = 0.002;
  const extent = [Math.min(...boxes.map((b) => b[0])) - pad, Math.min(...boxes.map((b) => b[1])) - pad, Math.max(...boxes.map((b) => b[2])) + pad, Math.max(...boxes.map((b) => b[3])) + pad];
  const qgs = qgisProject({ name, slug, srs: wgs, layers, sources: [], grids, extent, title: project ? `${project}: sites` : "Sites", measure: true, background: true });
  return { name, files: { [`${name}/README.txt`]: readme({ project, slug, rows, layers, archived, credits, now }), [`${name}/${slug}.gpkg`]: gpkg, [`${name}/${slug}.qgs`]: qgs, [`${name}/${slug}.csv`]: csv(fields, rows.map((r) => r.props)) },
    summary: { sites: rows.length, archived, layers: layers.map((l) => ({ table: l.table, rows: l.rows.length })) } };
}
// QGIS's map tip, on hover: the name, the note, the link to press, the size and any caution.
const SITE_TIP = `<b>[% "name" %]</b>[% if("note" is null, '', '<br>' || replace(replace("note", '<', '&lt;'), '\n', '<br>')) %][% if("link" is null, '', '<br><a href="' || "link" || '">Open the link</a>') %][% if("area_ha" is null, '', '<br>' || round("area_ha", 1) || ' ha') %][% if("caution" is null, '', '<br><i>' || "caution" || '</i>') %]`;

function readme({ project, slug, rows, layers, archived, credits, now }) {
  const n = (k, one) => `${k} ${one}${k === 1 ? "" : "s"}`, L = [];
  L.push(`Tobler sites${project ? `: ${project}` : ""}`, `${n(rows.length, "site")}, as they were on ${now.slice(0, 16).replace("T", " ")} UTC.${archived ? ` ${n(archived, "archived site")} left out.` : ""}`, "");
  L.push("Start here", `- QGIS: open ${slug}.qgs. The sites are styled and labelled, and hovering over one shows its note and link (View, Show Map Tips). The background is OpenStreetMap, live; switch it off in the Layers panel if you're offline.`,
    `- ArcGIS Pro: add ${slug}.gpkg from the Catalog pane and pick its layer${layers.length > 1 ? "s" : ""}.`, `- Excel: open ${slug}.csv. It has everything but the shapes.`, "- Unzip first, and keep the files together: the QGIS project reads the GeoPackage beside it.", "");
  L.push("Layers in the GeoPackage", ...layers.map((l) => `- ${l.table}: ${n(l.rows.length, "site")} (${l.kind === "polygon" ? "areas" : `${l.kind}s`})`), "- about: when this was made, how sizes were measured, and credits", "");
  const careful = rows.filter((r) => r.props.caution);
  if (careful.length) L.push("Read before relying on these", ...careful.map((r) => `- ${r.props.name}: ${r.props.caution}.`), "");
  L.push("Coordinates and sizes", "- Everything is in WGS 84 longitude and latitude (EPSG:4326), as Tobler stores it.",
    "- To move it into a national grid, use your GIS's export and check which transformation it picks. In Great Britain that should be OSTN15; the older ones can be a couple of metres out.",
    `- Areas and lengths were ${M.METHOD.replace(/[,\s]+$/, "")}. A figure measured flat in a grid will differ slightly.`, "");
  L.push("Columns", ...SITE_FIELDS.map(([k, , what]) => `- ${k}: ${what}`), "");
  if (credits.length) L.push("Credit these where you show or share the sites", ...credits.map((c) => `- ${c}`), "");
  return L.join("\r\n") + "\r\n";
}

/** Build and save it. grids: catalogue/grids.json. → what was saved. */
export async function saveSitesPack(sites, opts) {
  const [{ initSqlJs }, { saveZip }] = await Promise.all([import("./vendor/datapack.js"), import("./savezip.js")]);
  const SQL = await initSqlJs({ locateFile: () => new URL("./vendor/sql-wasm.wasm", import.meta.url).href });
  const pack = buildSitesPack(sites, { SQL, ...opts });
  return { ...pack.summary, ...(await saveZip(pack.name, pack.files)) };
}
