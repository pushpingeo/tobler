// OpenStreetMap as a check source (24 Nov, coverage drive): infrastructure and community receptors anywhere in the
// world, where no national layer is in Tobler's data. One Overpass query per run for every OpenStreetMap check that
// applies, each feature measured from the site's edge (js/nearness.js) and handed back in the same shape as an atlas
// layer's answer, so the checks count, band and list them like any other source. OpenStreetMap's completeness varies
// by place, so these checks are never must-checks and their line says where the data comes from. No DOM.
import { osmRows } from "./identity.js";
import * as turf from "./vendor/turf.js";
import { geometryDistanceKm } from "./datatools.js";
import { relationFields, relationFieldsAll, combinedAccuracy, isOnSite } from "./relation.js";
import * as M from "./measure.js";

// The kinds a check can ask for (catalogue/config/checks.json "osm"). sel: Overpass selectors (the bbox is added);
// match: the same rule on a feature's tags, to sort one combined answer back into kinds; name: a fallback name.
export const OSM_KINDS = {
  "power line": { sel: ['way["power"="line"]'], match: (t) => t.power === "line", name: (t) => `Power line${t.voltage ? ` (${kv(t.voltage)})` : ""}`, line: true },
  substation: { sel: ['nwr["power"="substation"]'], match: (t) => t.power === "substation", name: (t) => `Substation${t.voltage ? ` (${kv(t.voltage)})` : ""}` },
  pipeline: { sel: ['way["man_made"="pipeline"]'], match: (t) => t.man_made === "pipeline", name: (t) => `${cap(t.substance || "")} pipeline`.trim(), line: true },
  // ref: a road with a number and a name is shown by both, number first ("I 10 (Pearl Harbor Memorial Highway)",
  // 22 Dec, F95): people and documents know a numbered road by its number, and OpenStreetMap's name for it is often
  // an honorary one. A road with only a number keeps it as its name, as before.
  "main road": { sel: ['way["highway"~"^(motorway|trunk|primary)$"]'], match: (t) => /^(motorway|trunk|primary)$/.test(t.highway || ""), name: (t) => t.ref || `${cap(t.highway)} road`, line: true, ref: true },
  // Secondary roads, the main roads check's second source everywhere (22 Dec, H19; UK only from 27 Nov, as B roads,
  // which the UK tags highway=secondary; a minor B road tagged tertiary is missed). Elsewhere they're the county,
  // provincial and C roads a document names beside a site, which fell between main and minor. The kind keeps its
  // first name, "b road": it's the copy's name for the group (the manifest's kind_groups).
  "b road": { sel: ['way["highway"="secondary"]'], match: (t) => t.highway === "secondary", name: (t) => t.ref || "Secondary road", line: true, ref: true },
  railway: { sel: ['way["railway"="rail"]'], match: (t) => t.railway === "rail", name: () => "Railway", line: true },
  aerodrome: { sel: ['nwr["aeroway"="aerodrome"]'], match: (t) => t.aeroway === "aerodrome", name: () => "Aerodrome" },
  "wind turbine": { sel: ['node["power"="generator"]["generator:source"="wind"]'], match: (t) => t.power === "generator" && t["generator:source"] === "wind", name: () => "Wind turbine" },
  homes: { sel: ['nwr["landuse"="residential"]'], match: (t) => t.landuse === "residential", name: () => "Residential land", byName: true },
  school: { sel: ['nwr["amenity"~"^(school|kindergarten|college)$"]'], match: (t) => /^(school|kindergarten|college)$/.test(t.amenity || ""), name: (t) => cap(t.amenity) },
  "health care": { sel: ['nwr["amenity"~"^(hospital|clinic|nursing_home)$"]', 'nwr["social_facility"="nursing_home"]'],
    match: (t) => /^(hospital|clinic|nursing_home)$/.test(t.amenity || "") || t.social_facility === "nursing_home", name: (t) => (t.amenity === "hospital" ? "Hospital" : t.amenity === "clinic" ? "Clinic" : "Care home") },
  // For the area budget (developable area, 25 Nov): what's physically on the ground. Counted as things by kind, with
  // every piece kept for the budget's geometry.
  // counted: where a check reads buildings as a network (present, nearest, share of the site), the footprints are
  // counted by band too (22 Dec, H19: buildings near the site). One row for them all, never one a building.
  // firstKm: read 500 m out first, as minor roads are read 2 km out: "look out to 5 km" in a town would otherwise
  // read tens of thousands of footprints. Only where that holds none is the check's whole reach read.
  building: { sel: ['way["building"]'], match: (t) => !!t.building && t.building !== "no", name: () => "Buildings", counted: true, firstKm: 0.5 },
  "water body": { sel: ['way["natural"="water"]', 'way["landuse"~"^(reservoir|basin)$"]'], match: (t) => t.natural === "water" || /^(reservoir|basin)$/.test(t.landuse || ""), name: (t) => cap(t.water || "water body") },
  // apart: each unnamed stream is told apart everywhere in reach, and a named one is one only where its pieces touch
  // (Rob, 8 Dec, the entity step 5). Other line kinds keep fault 56's rule: one row per name off the site (Rob, 8 Dec ~15:41; gate c4: substation spans
  // and an above-ground pipe installation's short ways, which share no node, read as dozens of lines).
  watercourse: { sel: ['way["waterway"~"^(river|stream|canal|ditch|drain)$"]'], match: (t) => /^(river|stream|canal|ditch|drain)$/.test(t.waterway || ""), name: (t) => cap(t.waterway), line: true, apart: true },
  // For the CAP skill (communication, access, proximity; agreed with the atlas 2 Dec, docs/cap-data-reply in the
  // project). A telecoms mast is a mast or tower that says it's for communication, or anything that says it carries
  // mobile phone antennas: man_made=mast alone also catches lighting and monitoring masts.
  "telecoms mast": { sel: ['nwr["man_made"~"^(mast|tower)$"]["tower:type"="communication"]', 'nwr["communication:mobile_phone"="yes"]'],
    match: (t) => (/^(mast|tower)$/.test(t.man_made || "") && t["tower:type"] === "communication") || t["communication:mobile_phone"] === "yes",
    name: (t) => (t["communication:mobile_phone"] === "yes" ? "Mobile phone mast" : "Telecoms mast") },
  // landuse=port is left out: it matches nothing in the UK, NL or AU (atlas, 2 Dec).
  port: { sel: ['nwr["harbour"="yes"]', 'nwr["industrial"="port"]'], match: (t) => t.harbour === "yes" || t.industrial === "port", name: (t) => (t.industrial === "port" ? "Port" : "Harbour") },
  "ferry terminal": { sel: ['nwr["amenity"="ferry_terminal"]'], match: (t) => t.amenity === "ferry_terminal", name: () => "Ferry terminal" },
  police: { sel: ['nwr["amenity"="police"]'], match: (t) => t.amenity === "police", name: () => "Police station" },
  "fire station": { sel: ['nwr["amenity"="fire_station"]'], match: (t) => t.amenity === "fire_station", name: () => "Fire station" },
  // Air and road emergency care, for the CAP skill (agreed with the atlas, 22 Dec). A helipad or heliport on the map isn't
  // a place anyone may land: permission, lighting and hours aren't known.
  helipad: { sel: ['nwr["aeroway"="helipad"]'], match: (t) => t.aeroway === "helipad", name: () => "Helipad" },
  heliport: { sel: ['nwr["aeroway"="heliport"]'], match: (t) => t.aeroway === "heliport", name: () => "Heliport" },
  "ambulance station": { sel: ['nwr["emergency"="ambulance_station"]'], match: (t) => t.emergency === "ambulance_station", name: () => "Ambulance station" },
  // Minor roads: whether any road reaches a site with no main road nearby. In their own group of the copy
  // (minor-roads), so the main roads check never reads them, and read in a small box first (firstKm): a 40 km box
  // in London holds about 245,000 of them, far over what a phone should read. Only when that box holds none is the
  // check's whole reach read (cheap where it's empty: 2,000 around Glen Affric). Never a source of the main roads check.
  "minor road": { sel: ['way["highway"~"^(tertiary|unclassified|residential|service|track)$"]'], match: (t) => /^(tertiary|unclassified|residential|service|track)$/.test(t.highway || ""),
    name: (t) => t.ref || (t.highway === "track" ? "Track" : t.highway === "service" ? "Service road" : `${cap(t.highway)} road`), line: true, firstKm: 2, ref: true },
};
// OSM ids in a fixed order: node, way, relation, then by number.
const osmOrder = (a = "", b = "") => {
  const [ta, ia] = String(a).split("/"), [tb, ib] = String(b).split("/");
  return ta !== tb ? (ta < tb ? -1 : 1) : (+ia || 0) - (+ib || 0);
};
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ") : s);
// A road's numbers as written beside its name: "US 95;AZ 95" reads "US 95 / AZ 95".
const refWords = (ref) => String(ref).split(";").map((x) => x.trim()).filter(Boolean).join(" / ");
const kv = (v) => String(v).split(";").map((x) => (+x >= 1000 ? `${Math.round(+x / 1000)} kV` : x)).join(", ");

// The box a site's edge grown by km covers (degrees, roomy: the distances are measured properly afterwards).
export function grownBox(feature, km) {
  return M.boxKm(turf.bbox(feature), km);
}

// One Overpass query for several kinds: ways with their shapes, relations by their centre (a hospital mapped as a
// multipolygon still counts, measured to its centre). box: one box for every kind, or a function kind → its own box
// (25 Nov: each kind only as far out as its own reach, so buildings on a site don't fill the limit with a town).
export const MAX_ELEMENTS = 4000;
// timeoutS: the server's own limit. Never shorter than the client will wait (a server still working after the
// client gave up wastes its capacity and our answer): 25 s for quick lookups, 50 s for patient study runs.
export function osmQuery(kinds, box, { timeoutS = 25 } = {}) {
  const bb = (x) => `(${x[1].toFixed(5)},${x[0].toFixed(5)},${x[3].toFixed(5)},${x[2].toFixed(5)})`;
  const boxOf = typeof box === "function" ? box : () => box;
  const stmts = kinds.flatMap((k) => (OSM_KINDS[k]?.sel || []).map((s) => `${s}${bb(boxOf(k))};`)).join("");
  return `[out:json][timeout:${timeoutS}];(${stmts})->.a;(node.a;way.a;);out geom qt ${MAX_ELEMENTS};rel.a;out center qt 400;`;
}

// An Overpass element as a geometry: a node a point, a way a line (or an area if closed and not a line kind), a
// relation its centre.
export function elementGeometry(el, isLine) {
  if (el.geojson) return el.geojson; // from Tobler's copy (js/osmsnapshot.js): already built, areas and relations whole
  if (el.type === "node") return { type: "Point", coordinates: [el.lon, el.lat] };
  if (el.type === "way" && el.geometry?.length) {
    const cs = el.geometry.map((p) => [p.lon, p.lat]);
    const closed = cs.length > 3 && cs[0][0] === cs.at(-1)[0] && cs[0][1] === cs.at(-1)[1];
    return closed && !isLine ? { type: "Polygon", coordinates: [cs] } : { type: "LineString", coordinates: cs };
  }
  if (el.center) return { type: "Point", coordinates: [el.center.lon, el.center.lat] };
  return null;
}

// The answer for each kind: features within its own km of the site (nearest first), or why it couldn't be checked.
// snapshot(kinds, boxOf), if given, is Tobler's own copy (js/osmsnapshot.js), asked first: null means "not here" and
// a throw means it couldn't be read; either way query(q) runs an Overpass query (js/gazetteer.js overpassQuery:
// fallbacks, and "not answering" when all fail). meta.via says which answered; data_as_of is the copy's date.
// timeoutS: the Overpass server's own limit (osmQuery). onOverpass(): called just before Overpass is asked, so a run
// can say it's waiting on the public servers.
// A kind with firstKm (minor roads) is read only that far out first; if nothing is within it and the check reaches
// further, it alone is read again at the check's reach (widen). Its answer then says how far it was read
// (fetched_km), so a check that reached further reports the shorter distance, never "none" beyond it.
export async function osmAnswers(args) {
  const { wants } = args;
  const first = new Map([...wants].map(([k, km]) => [k, OSM_KINDS[k]?.firstKm != null ? Math.min(km, OSM_KINDS[k].firstKm) : km]));
  const out = await osmAnswersAt({ ...args, wants: first });
  const wider = [...out].filter(([k, a]) => first.get(k) < wants.get(k) && a.features && !a.features.length && !a.meta?.capped).map(([k]) => k);
  if (wider.length) {
    const again = await osmAnswersAt({ ...args, wants: new Map(wider.map((k) => [k, wants.get(k)])) });
    for (const [k, a] of again) out.set(k, a);
  }
  return out;
}

// accuracy (optional): the band from js/relation.js combinedAccuracy, the site's against OpenStreetMap's (which states
// none, so Tobler's default); without it, the default for both.
async function osmAnswersAt({ wants, site, query, snapshot = null, timeoutS = 25, onOverpass = () => {}, now = () => new Date().toISOString(), accuracy = combinedAccuracy() }) {
  const kinds = [...wants.keys()].filter((k) => OSM_KINDS[k]);
  const out = new Map();
  if (!kinds.length) return out;
  const boxOf = (k) => grownBox(site, wants.get(k));
  // The copy first, for the kinds it can answer; Overpass for the rest (or all, if the copy can't be read or the site
  // is outside it). Each kind says which answered it.
  const parts = []; // { kinds, json, via, source }
  let snapErr = null, left = kinds;
  if (snapshot) {
    try {
      const json = await snapshot(kinds, boxOf);
      if (json) {
        const served = Array.isArray(json.kinds) ? kinds.filter((k) => json.kinds.includes(k)) : kinds;
        if (served.length) parts.push({ kinds: served, json, via: "copy", source: { via: "copy", data_as_of: json.data_as_of || null, release: json.release || null } });
        left = kinds.filter((k) => !served.includes(k));
      }
    } catch (e) { snapErr = String(e.message || e); }
  }
  // A kind kept for the copy alone (copyOnly) never goes to Overpass: until the copy has it, it isn't checked.
  for (const k of left.filter((x) => OSM_KINDS[x].copyOnly)) {
    // The copy's own error already says "Tobler's copy … couldn't be read (…)"; wrap only a bare one (30 Nov: the
    // message read "couldn't be read (Tobler's copy of OpenStreetMap couldn't be read (403))").
    out.set(k, snapErr ? { not_checked: /^Tobler's copy/.test(snapErr) ? snapErr.slice(0, 200) : `Tobler's copy of OpenStreetMap couldn't be read (${snapErr.slice(0, 120)})` } : { not_checked: `${cap(PLURAL[k] || k)} aren't in Tobler's copy of OpenStreetMap yet`, not_in_copy: true });
  }
  left = left.filter((x) => !OSM_KINDS[x].copyOnly);
  if (left.length) {
    onOverpass();
    try { parts.push({ kinds: left, json: await query(osmQuery(left, boxOf, { timeoutS }), { copyFailed: !!snapErr }), via: "overpass", source: { via: "overpass", ...(snapErr ? { copy_failed: snapErr.slice(0, 160) } : {}) } }); }
    catch (e) {
      const why = String(e.message || e).slice(0, 200);
      for (const k of left) out.set(k, { not_checked: snapErr ? `${snapErr.slice(0, 120)}; then ${why}` : why });
    }
  }
  const checkedAt = now();
  for (const { kinds: ks, json, via, source } of parts) answerKinds(ks, json, via, source);
  return new Map(kinds.filter((k) => out.has(k)).map((k) => [k, out.get(k)]));

  function answerKinds(ks, json, via, source) {
  const els = json?.elements || [];
  // Overpass caps the whole query at MAX_ELEMENTS (quadtile order), so any kind in it may be short; the copy caps each
  // group of kinds on its own and says which (capped_kinds; an older reader says only capped, for all).
  const cappedAll = via === "copy" ? !!json.capped : els.filter((e) => e.type !== "relation").length >= MAX_ELEMENTS;
  for (const k of ks) {
    const capped = via === "copy" && Array.isArray(json.capped_kinds) ? json.capped_kinds.includes(k) : cappedAll;
    const def = OSM_KINDS[k], within = wants.get(k);
    const features = [];
    const allUnnamed = []; // every unnamed piece of a line, in reach or not, so a line is joined through its far pieces
    const allNamed = new Map(); // name → every named piece of a line, in reach or not, for the same reason
    for (const el of els) {
      const t = el.tags || {};
      if (!def.match(t)) continue;
      const geometry = elementGeometry(el, def.line);
      if (!geometry) continue;
      if (def.line && !(t.name || t["name:en"] || (t.ref && def.name(t) === t.ref))) allUnnamed.push({ geometry, key: `${el.type}/${el.id}` });
      else if (def.apart) { const nm = String(t.name || t["name:en"] || def.name(t)).toLowerCase(); (allNamed.get(nm) || allNamed.set(nm, []).get(nm)).push({ geometry, key: `${el.type}/${el.id}` }); }
      let d;
      try { d = geometryDistanceKm(site.geometry, geometry); } catch { continue; }
      if (d == null || d > within + 1e-9) continue;
      // A road with a number and a name is shown by both (def.ref). The row it joins is still decided by its name
      // alone, as before, so no count moves: `shown` is put on once the rows are made, below.
      const name = t.name || t["name:en"] || def.name(t);
      const shown = def.ref && t.ref && (t.name || t["name:en"]) ? `${refWords(t.ref)} (${name})` : null;
      const extra = Object.fromEntries(["voltage", "operator", "ref", "highway", "substance", "amenity", "usage"].filter((f) => t[f]).map((f) => [f, t[f]]));
      // A stock name ("Reservoir", "Wind turbine") says what it is, not which one: never a reason to count two as one.
      // A ref is a name only where the kind's name is its ref (a road's "A9"); a power line's or turbine's ref ("ZA",
      // "22") isn't in its stock name, so it doesn't make two of them one (Fable, step 5 review).
      const proper = t.name || t["name:en"] || (t.ref && name === t.ref);
      features.push({ name, ...(shown ? { shown } : {}), ...(proper ? {} : { unnamed: true }), distance_km: Math.round(d * 1000) / 1000, around_site: false, extra, geometry, coverage: null,
        osm: `${el.type}/${el.id}` });
    }
    // Nearest first; ties by OSM id, so which way heads a row never depends on the order the copy or Overpass sent
    // them (the entity, step 6: R5's on-site stream flipped between runs).
    features.sort((a, b) => a.distance_km - b.distance_km || osmOrder(a.osm, b.osm));
    // A road, railway or power line comes in many pieces, and homes in many patches: the rows are the things, by the
    // rules in js/identity.js osmRows (streams told apart everywhere; other lines apart on the site, one row per name off
    // it). A row's other ways are its pieces: for a line each is a part of the entity (its own evidence row, js/ntrrun.js);
    // for homes and buildings (network layers) they stay shapes for the area budget. Not "parts": that's the count of a
    // multi-part shape's parts, from js/relation.js.
    if (def.line || def.byName) {
      // On the site by js/relation.js (F93, 14 Dec): a line that only touches the edge, or runs within accuracy of it, isn't.
      for (const f of features) f.on_site = isOnSite({ distance_km: f.distance_km, ...(f.distance_km > 0 ? {} : relationFields(site.geometry, f.geometry, f.distance_km, { accuracy })) });
      const rows = osmRows(features, { unnamed: allUnnamed, named: allNamed }, { line: !!def.line, apart: !!def.apart });
      for (const f of features) delete f.on_site;
      // A piece keeps its own name (its tags', or its kind's stock name): R1's headwater streams are streams, though
      // the river they form heads the row (the statement step).
      for (const r of rows) if (r.pieces) r.pieces = r.pieces.map((p) => ({ geometry: p.geometry, osm: p.osm, distance_km: p.distance_km, name: p.shown || p.name, ...(p.unnamed ? { unnamed: true } : {}) }));
      features.length = 0; features.push(...rows);
    }
    // The number goes on now the rows are made: a row reads as its nearest way does ("B6325 (Great North Road)").
    for (const f of features) { if (f.shown) f.name = f.shown; delete f.shown; }
    // How each sits against the site, the pieces of one thing taken together (js/relation.js).
    for (const f of features) Object.assign(f, relationFieldsAll(site.geometry, [f.geometry, ...(f.pieces || []).map((x) => x.geometry)], f.distance_km, { accuracy }));
    // A line's pieces are parts of the entity, each its own evidence row (the entity, step 6), so each says how it sits
    // too: measured against the site only where it's at 0 km (relationFields decides the rest by distance).
    if (def.line) for (const f of features) for (const p of f.pieces || []) Object.assign(p, relationFields(site.geometry, p.geometry, p.distance_km, { accuracy }));
    out.set(k, { features, meta: { dataset: via === "copy" ? copyTitle(k, source.data_as_of) : osmTitle(k), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0 (© OpenStreetMap contributors)", checked_at: checkedAt, capped, fetched_km: within, ...(def.counted ? { counted: true } : {}), ...source } });
  }
  }
}

const PLURAL = { "power line": "power lines", substation: "substations", pipeline: "pipelines", "main road": "main roads", "b road": "secondary roads", railway: "railways", aerodrome: "aerodromes",
  "wind turbine": "wind turbines", homes: "residential land", school: "schools", "health care": "hospitals, clinics and care homes",
  building: "buildings", "water body": "water bodies", watercourse: "rivers, streams and ditches",
  "telecoms mast": "telecoms masts", port: "ports and harbours", "ferry terminal": "ferry terminals", police: "police stations",
  "fire station": "fire stations", helipad: "helipads", heliport: "heliports", "ambulance station": "ambulance stations", "minor road": "minor roads and tracks" };
export const osmTitle = (kind) => `OpenStreetMap: ${PLURAL[kind] || kind} (completeness varies)`;
// From Tobler's copy, the title says how old the data is.
export const copyTitle = (kind, asOf) => osmTitle(kind).replace(/\)$/, `; Tobler's copy${asOf ? `, data as of ${String(asOf).slice(0, 10)}` : ""})`);
