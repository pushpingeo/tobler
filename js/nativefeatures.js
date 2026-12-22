// Fetched layers in their own coordinates (phase B, 12 Dec 2026; claude/phase-b-native-design-2026-12-12.md, with the
// architect's review of the build plan). The one owner of the atlas's fetch_features: every caller asks through
// fetchLayer, so no layer can keep a copy the publisher's server shifted beside one Tobler shifted (a site shifted one
// way against features shifted the other makes metre slivers). Lesson 12: don't trust a server's datum shift.
//
// The atlas reads the layer in the CRS it's stored in (native: true, accept_crs: the codes Tobler can read); Tobler
// takes it to WGS 84 through the native-reading core (js/nativeread.js): definition, densify, unproject, the operation
// chosen by js/epsgtools.js (invariant 1), apply by js/transform.js. It holds no datum parameters and picks nothing
// itself. One operation per base CRS per site, chosen at the site (never from whichever layer answered first); that
// operation applies to every feature in the layer (Rob, 12 Dec, 17:23), features outside its area of use counted and
// marked; a layer reaching past a grid's edge takes the best parametric operation instead (17:25).
//
// Every answer comes back with a geodesy record, beside its completeness (js/query.js), saying how its positions were
// reached: one of STATUS, with the operation and the accuracy. No DOM; the network only through the call passed in.
import { createEpsgTools } from "./epsgtools.js";
import { coordsOf, mapCoords, applyGeographic, readableDefinition, readableCodes, densify } from "./nativeread.js";
import { uniqueVertices, boxOfPoints } from "./epsgtools.js";
import * as M from "./measure.js";
import { keepOf } from "./kept.js";
import { createPublisherReader, READS } from "./publisherread.js";
import { pinnedCopy } from "./pins.js";
import { failureWords } from "./query.js";

export const STATUS = Object.freeze({
  tobler: "transformed by Tobler",
  conversion: "conversion only",
  declared: "declared WGS 84",
  server: "publisher's server",
});
// Weakest last: a layer answer read in parts (a wide fetch and a close-in one) takes the weaker of its parts' statuses.
const RANK = [STATUS.tobler, STATUS.conversion, STATUS.declared, STATUS.server];
export const weaker = (a, b) => (RANK.indexOf(a) >= RANK.indexOf(b) ? a : b);

export const ENSEMBLE_M = 2;      // WGS 84 as a datum ensemble: about 2 m, added to every operation's own accuracy
export const OUTSIDE_MODEL_M = 5; // OSTN15 outside OS's own model area (js/epsgtools.js modelNote)
// Close-in fetches (the 2 km box) are simplified on the server at a thousandth of the box's width, as wide ones are, but
// never coarser than 5 m (the layer default a shape is held to) nor finer than 1 m. Recorded, and held to in the
// boundary band (js/relation.js fetchedAccuracy). 1 m flat was tried first: a whole Hebridean SAC at 1 m timed out.
export const NEAR_TOLERANCE_M = 5;
export const NEAR_TOLERANCE_FLOOR_M = 1;
const CHUNK = 5000;               // vertices transformed between yields, so a page stays responsive

const yieldNow = () => new Promise((ok) => setTimeout(ok, 0));
const r1 = (x) => Math.round(x * 10) / 10;
export const nativeCode = (v) => { const m = String(v ?? "").match(/(\d{4,6})/); return m ? +m[1] : null; };
// The one endpoint a GIS should open for a layer: the atlas's own order of preference for features.
export const PREF = ["arcgis-featureserver", "ogc-api-features", "wfs", "arcgis-mapserver", "geojson"];
export function serviceOf(dataset) {
  const eps = (dataset?.endpoints || []).filter((e) => PREF.includes(e.protocol)).sort((a, b) => PREF.indexOf(a.protocol) - PREF.indexOf(b.protocol));
  const e = eps[0];
  if (!e) return null;
  const typeName = e.details?.type_name || e.layer || "";
  // A WFS endpoint's url is the service; OGC API Features' is the collection.
  // native_crs: the layer's own CRS, when the atlas gives it (requested 29 Nov); the QGIS project needs it to open the
  // service as published.
  const native = nativeCode(e.native_crs ?? e.details?.native_crs ?? dataset.native_crs);
  return { protocol: e.protocol, url: e.url, layer: e.protocol === "wfs" ? typeName : e.layer ?? "", catalogue_page: dataset.catalogue_page || "", ...(native ? { native_crs: native } : {}) };
}

// ---- the reader: one per host, kept on it ------------------------------------------------------------------------
// host: { epsg, grids, readableCrs } (js/core.js loads the two tables). Without the registry or the tables, nothing is
// read natively: every answer is the publisher's server's, and says so.
const readers = new WeakMap();
let proj4Lib = null;
const loadProj4 = async () => (proj4Lib ||= (await import("./vendor/fileread.js")).proj4);

export function readerFor(host) {
  if (!host || typeof host !== "object") return null;
  const ok = !!(host.epsg && host.grids && host.readableCrs);
  if (readers.has(host) && (readers.get(host).ok || !ok)) return readers.get(host);
  const geo = ok ? createEpsgTools({ epsg: host.epsg, transformationChoice: () => "choose", ...(host.geodesyPractice ? { geodesyPractice: host.geodesyPractice } : {}) }, () => null).layerGeodesy : null;
  const r = {
    ok,
    geo,
    accept: ok ? readableCodes(host.grids, host.readableCrs) : [],
    plans: new Map(),      // `${base}|${site}` → Promise of a layerPlan
    storedCrs: new Map(),  // dataset id → Promise of its stored CRS code (get_dataset), for the tolerance's units
    definition: async (code) => readableDefinition(await loadProj4(), code, host.grids, host.readableCrs),
  };
  readers.set(host, r);
  return r;
}

const siteKey = (pts) => {
  let h = 5381;
  for (const [x, y] of pts) for (const c of `${Math.round(x * 1e6)},${Math.round(y * 1e6)};`) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return `${pts.length}:${h >>> 0}`;
};
// The operation for a base CRS at a site, once (a promise, so layers answering together share it).
function planFor(reader, { source, site, seed }) {
  const k = `${source}|${siteKey(site)}|${seed || ""}`;
  if (!reader.plans.has(k)) {
    if (reader.plans.size > 64) reader.plans.delete(reader.plans.keys().next().value);
    const p = reader.geo.plan({ source, site, seed });
    p.catch(() => reader.plans.delete(k));
    reader.plans.set(k, p);
  }
  return reader.plans.get(k);
}

// ---- the tolerance, in the stored CRS's own units ----------------------------------------------------------------
// Wide fetches are simplified on the publisher's server (fault 63 kept, now recorded in metres): a thousandth of the
// box's width, as before. native_tolerance is in the stored CRS's units, so the stored CRS is read first from the
// atlas's get_dataset (once per dataset). Unknown, or not a CRS Tobler reads: no tolerance is sent (the atlas then
// answers in WGS 84 as before, or unsimplified).
export function toleranceFor(def, metres, at) {
  if (!def || !(metres > 0)) return null;
  if (def.kind === "geographic" || (def.kind === "declared" && def.code === 4326)) {
    const k = M.degreeKm(at[1]);
    return { native: +(metres / 1000 / Math.max(k.lat, k.lon)).toPrecision(3), units: "degree", m: metres };
  }
  return { native: metres, units: "metre", m: metres };
}
const boxWidthM = (bbox) => Math.max(1, Math.round(M.boxSidesKm(bbox).width));
const bboxOfArgs = (a) => (Array.isArray(a.bbox) ? a.bbox : a.lon != null ? M.boxKm([a.lon, a.lat, a.lon, a.lat], a.radius_km || 1) : null);

// ---- the kept record (invariant 15, phase 1: "the atlas finds; Tobler keeps") ---------------------------------------
// A layer Tobler has chosen is read from what Tobler kept: catalogue/kept.json (host.keptLayers, loaded by js/core.js),
// or a record taken this session (a layer brought in, kept on its run's brought_in entry). Only a layer Tobler hasn't
// kept (one being found: a place search, an offer's look, the conversation's get_data) is looked up in the atlas, and
// what came back is taken here, so the layer brought in after it keeps the record it was found with.
const takenByHost = new WeakMap();
const takenOf = (host) => { if (!takenByHost.has(host)) takenByHost.set(host, new Map()); return takenByHost.get(host); };
export function takeKept(host, id, rec) { if (host && typeof host === "object" && id && rec) takenOf(host).set(id, rec); }
export async function keptRecordFor(host, id) {
  if (!host || typeof host !== "object" || !id) return null;
  const file = typeof host.keptLayers === "function" ? await Promise.resolve(host.keptLayers()).catch(() => null) : null;
  return file?.[id] || takenOf(host).get(id) || null;
}
const today = () => new Date().toISOString().slice(0, 10);

async function storedDefinition(host, reader, call, id) {
  if (!reader.storedCrs.has(id)) {
    reader.storedCrs.set(id, (async () => {
      const k = await keptRecordFor(host, id);
      if (k) return k.stored_crs || null;
      const d = await call("get_dataset", { id });
      takeKept(host, id, keepOf({ id, ...d }, today()));
      return serviceOf(d)?.native_crs || null;
    })().catch(() => null));
  }
  const code = await reader.storedCrs.get(id);
  return code ? reader.definition(code) : null;
}

// ---- who reads (invariant 15: "the atlas finds; Tobler keeps") -----------------------------------------------------
// Phase 4 (Rob, 16 Dec 22:27): in publisher mode (catalogue/readers.json default) a layer is read by Tobler's own
// reader (js/publisherread.js) from its kept record, or from its pin, and by nothing else. No fallback to the atlas
// (readers.json fallback "none"): a publisher that fails is asked again close in by the data tools, then reads "not
// checked" with the publisher's own reason. A layer Tobler hasn't kept (one being found: an offer's look, a bring-in, a
// place search, the conversation's get_data) is looked up once with get_dataset ("Tobler can still use the atlas for
// lookup") and taken here, then read like a kept one. What can't be read that way (no feature service, a protocol the
// reader doesn't open, the atlas's own copy with no pin) is "not checked", said why: never the atlas's fetch_features.
// The atlas mode (host.readerMode, or readers.json's default, "atlas") is kept only for the shadows and tests, which ask
// for it by name. With no rule at all (readers.json did not load) a layer is "not checked": tobler-api refuses that route.
const pubReaders = new WeakMap();
function publisherReaderFor(host) {
  if (!pubReaders.has(host)) pubReaders.set(host, createPublisherReader({ fetchFn: host.publisherFetch || host.fetchFn || globalThis.fetch, headers: host.publisherHeaders || {} }));
  return pubReaders.get(host);
}
const hostOf = (url) => { try { return new URL(url).host.toLowerCase(); } catch { return ""; } };
// A layer not kept: its record from the atlas's get_dataset, once per host (a promise, so layers asked together share
// it), taken so a bring-in after it keeps the record it was found with.
const lookups = new WeakMap();
async function lookUpKept(host, call, id) {
  if (!call) return null;
  if (!lookups.has(host)) lookups.set(host, new Map());
  const m = lookups.get(host);
  if (!m.has(id)) {
    const p = (async () => { const d = await call("get_dataset", { id }); const rec = keepOf({ id, ...d }, today()); takeKept(host, id, rec); return rec; })();
    p.catch(() => m.delete(id));
    m.set(id, p);
  }
  return m.get(id);
}
export async function routeFor(host, id, call = null) {
  const rules = host && typeof host === "object" ? host.readers || null : null;
  const mode = host?.readerMode || rules?.default || null;
  let kept = await keptRecordFor(host, id);
  if (!kept && mode === "publisher") {
    try { kept = await lookUpKept(host, call, id); }
    catch (e) { return { by: "none", kept: null, why: `the atlas couldn't look this layer up (${failureWords(e, 140)})` }; }
  }
  // The atlas's own hosted copies: read from Tobler's pin (a dated snapshot, js/pins.js) once pins are switched on,
  // whatever the publisher mode. No fallback: a pinned copy that can't be read, or whose hashes don't match, is "not
  // checked", never the atlas's current copy (which may be another version).
  if (kept?.service?.atlas_copy) {
    const tiles = pinnedCopy(host, id);
    if (tiles) return { by: "publisher", kept: { ...kept, service: tiles }, rule: null, fallback: false, pinned: true };
  }
  const none = (why) => ({ by: "none", kept, why });
  if (mode === "atlas") return { by: "atlas", kept };
  if (mode !== "publisher") return none("Tobler's list of who reads each layer didn't load, so try again");
  const svc = kept?.service;
  if (!svc?.url) return none("it has no feature service Tobler can read");
  if (svc.atlas_copy) return none("it's the atlas's own copy, which Tobler hasn't pinned");
  if (!READS.includes(svc.protocol)) return none(`its service is ${svc.protocol}, which Tobler's reader doesn't open`);
  const rule = (rules?.hosts || []).find((h) => h.host === hostOf(svc.url)) || null;
  return { by: "publisher", kept, rule, fallback: false };
}

// One read by the route: the publisher (or a pin), or, in the atlas mode the shadows use, the atlas.
function readerCall(host, call, route) {
  if (route.by === "none") return async () => { throw new Error(`Not read: ${route.why}.`); };
  if (route.by === "atlas") return async (a) => ({ ...(await call("fetch_features", { ...a, id: route.kept?.atlas_record || a.id })), read_by: "atlas" });
  return async (a) => {
    const bbox = bboxOfArgs(a);
    return publisherReaderFor(host).read(route.kept, { id: a.id, bbox, limit: a.limit, ...(a.text ? { text: a.text } : {}), ...(a.include_geometry === false ? { include_geometry: false } : {}) },
      { native: a.native ? { accept: a.accept_crs, tol: a.native_tolerance ?? null } : false, ...(route.rule?.wfs_version ? { wfsVersion: route.rule.wfs_version } : {}) });
  };
}

// ---- fetching -----------------------------------------------------------------------------------------------------
// fetchLayer(host, call, args, { site, seed, near }) → the atlas's answer with WGS 84 features and a geodesy record.
//   call(tool, args): how this caller reaches the atlas (its own retry and timeout).
//   site: the place's geometry, or [lon, lat] vertices; without one, the search's own box (finding a place, where
//     there's no site yet). seed: the site's own operation code (origin.crs.transformation.code), kept where it holds.
//   near: a close-in fetch, simplified at 1 m only.
// Throws as call throws (the caller says what that means: "not checked").
export async function fetchLayer(host, call, args, { site = null, seed = null, near = false } = {}) {
  const reader = readerFor(host);
  const read = readerCall(host, call, await routeFor(host, args.id, call));
  if (!reader?.ok) return asServer(await read(args), "Tobler's coordinate tables or the EPSG registry aren't connected here, so the layer wasn't read in its own coordinates.");
  const bbox = bboxOfArgs(args);
  const centre = bbox ? [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2] : [0, 0];
  const width = bbox ? boxWidthM(bbox) : null;
  const metres = width == null ? null : near ? Math.min(NEAR_TOLERANCE_M, Math.max(NEAR_TOLERANCE_FLOOR_M, width)) : width;
  // The stored CRS is read first (get_dataset), so the tolerance can be sent in its units. Not known: the layer is read
  // in WGS 84 as before, simplified by the atlas, and says so (gate, 12 Dec: two SEPA coastal flood layers asked
  // natively with no tolerance sent everything unsimplified and timed out). Atlas request: a tolerance in metres.
  const def = metres ? await storedDefinition(host, reader, call, args.id) : null;
  if (!def) return asServer(await read(args), "The layer's stored coordinate system isn't listed in the catalogue, so it was read in WGS 84 as the publisher's server converted it (not checked by Tobler).");
  const tol = toleranceFor(def, metres, centre);
  const ask = { ...args, native: true, accept_crs: reader.accept, ...(tol ? { native_tolerance: tol.native } : {}) };
  const answer = await read(ask);
  const sitePts = siteVertices(site, bbox);
  let out = await readLayer(reader, answer, { site: sitePts, seed, bbox, tolerance: tol });
  if (out.refetch) {
    // Native coordinates Tobler couldn't place (no definition, no operation, axes in doubt): asked again in WGS 84,
    // as the publisher's server shifts it, and said so.
    out = asServer(await read(args), out.refetch);
  }
  return out;
}

// The operation a site came in by, to seed its layers' choice: a file's or service's (origin.crs), or the atlas outline
// it was built from (origin.outline_detail.geodesy).
export const seedOf = (origin) => origin?.crs?.transformation?.code ?? origin?.outline_detail?.geodesy?.operation?.code ?? null;

function siteVertices(site, bbox) {
  if (Array.isArray(site) && Array.isArray(site[0]) && typeof site[0][0] === "number") return uniqueVertices(site);
  const g = site?.type === "Feature" ? site.geometry : site;
  if (g?.coordinates) return uniqueVertices(coordsOf(g));
  return bbox ? [[bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[2], bbox[3]], [bbox[0], bbox[3]]] : [];
}

// An answer in WGS 84 as the publisher's server (or the atlas) gave it.
export function asServer(answer, why) {
  const a = answer || {};
  return { ...a, geodesy: { status: STATUS.server, native_crs: null, accuracy_m: null, why: why || a.native_reason || "Read in WGS 84 as the publisher's server converted it; not checked by Tobler.", simplified: a.simplified || "as the atlas simplifies WGS 84 reads (a thousandth of the box's width)" } };
}

// The atlas's answer in native coordinates → WGS 84 features and the geodesy record. Returns { refetch: why } where
// the native coordinates can't be placed.
export async function readLayer(reader, answer, { site = [], seed = null, bbox = null, tolerance = null } = {}) {
  if (!answer || answer.native !== true) return asServer(answer, answer?.native_reason ? `Not read in its own coordinates: ${answer.native_reason}` : null);
  const code = nativeCode(answer.native_crs);
  const def = code ? await reader.definition(code) : null;
  if (!def) return { refetch: `The atlas sent coordinates in ${answer.native_crs || "an unnamed system"}, which Tobler can't define, so the layer was read in WGS 84 as the publisher's server converted it.` };
  const feats = (answer.features || []).filter((f) => f?.geometry?.coordinates);
  const simplified = tolerance && answer.simplified ? { tolerance_m: tolerance.m, tolerance: tolerance.native, units: tolerance.units, by: answer.simplified.by || "publisher's server" } : answer.simplified || false;
  const base = { native_crs: `EPSG:${def.code}`, crs_name: def.name, crs_basis: answer.crs_basis || null, simplified, ...(answer.conversion ? { conversion: answer.conversion } : {}) };

  // WGS 84 by declaration (a hosted copy, a layer stored in 4326 or Web Mercator): nothing to transform or check.
  if (def.kind === "declared") {
    const out = def.code === 4326 ? feats : await unprojectAll(feats, def, false);
    return { ...answer, features: out, geodesy: { ...base, status: STATUS.declared, accuracy_m: null, why: def.code === 3857 ? "Web Mercator, which is WGS 84 by declaration: converted, no datum to check." : answer.conversion ? "The atlas's own copy, converted to WGS 84 when it was made (its record kept here); not checked by Tobler." : "Stored in WGS 84 by declaration; not checked by Tobler." } };
  }
  const onDatum = await unprojectAll(feats, def, def.kind === "projected");
  if (!placedNear(onDatum, bbox)) return { refetch: `Coordinates in ${def.name} didn't land near the search (axis order or units in doubt); not read natively.` };
  if (def.kind === "conversion" || def.base === 4326) {
    return { ...answer, features: onDatum, geodesy: { ...base, status: STATUS.conversion, accuracy_m: ENSEMBLE_M, why: `${def.name} is on WGS 84's own datum: a conversion (projection) only.` } };
  }

  let plan;
  try { plan = await planFor(reader, { source: def.base, site, seed }); }
  catch (e) { return { refetch: `The EPSG registry didn't answer for ${def.name} (${String(e.message || e).slice(0, 100)}).` }; }
  if (plan.kind === "none") return { ...answer, features: onDatum, geodesy: { ...base, status: STATUS.conversion, accuracy_m: ENSEMBLE_M, why: `${def.name} shares WGS 84's datum: a conversion only.` } };
  if (plan.kind !== "apply") return { refetch: `No transformation from ${def.name} could be applied here (${plan.why || "none covers the site"}), so the layer was read as the publisher's server converted it.` };

  // One operation for the whole layer (Rob, 12 Dec, 17:23: "the transformation should apply to all features in a
  // layer"), chosen at the site and applied to every feature, including any outside its area of use: those are counted
  // and marked, and don't take the operation's stated accuracy. A grid has no values past its file's edge, so a layer
  // with any vertex beyond the grid takes the best parametric operation covering the site instead (Rob, 17:25), and
  // the record says why. Never two operations inside one layer.
  let { prep, operation } = plan;
  const allPts = uniqueVertices(onDatum.flatMap((f) => coordsOf(f.geometry)));
  let gridWhy = null;
  if (prep.grid && !allPts.every((p) => prep.grid.covers(p))) {
    let alt;
    try { alt = await parametricFor(reader, { source: def.base, site }); }
    catch (e) { return { refetch: `The EPSG registry didn't answer for ${def.name} (${String(e.message || e).slice(0, 100)}).` }; }
    if (alt.kind !== "apply") return { refetch: `Part of this layer lies beyond ${operation.name}'s grid and no other transformation from ${def.name} could be applied here (${alt.why || "none covers the site"}), so the layer was read as the publisher's server converted it.` };
    gridWhy = `Part of this layer lies beyond the grid of ${operation.name} (EPSG:${operation.code}), which has no values there, so the whole layer was taken by ${alt.operation.name} (EPSG:${alt.operation.code}) instead.`;
    ({ prep, operation } = alt);
  }
  const whole = await reader.geo.covers(prep, allPts);
  const out = [];
  let outsideArea = 0, outsideModel = false, done = 0;
  for (const f of onDatum) {
    const pts = coordsOf(f.geometry);
    if (prep.grid) {
      await prep.load(pts); // tiles where each feature is: one reaching out of the site's box loads its own
      if (prep.grid.modelCheck?.(pts)?.outside) outsideModel = true;
    }
    const feat = { ...f, geometry: applyGeographic(f.geometry, prep.apply) };
    if (!whole && !(await reader.geo.covers(prep, uniqueVertices(pts)))) {
      outsideArea++;
      feat.geodesy = { outside_area: true, why: `Outside the area of use of ${operation.name} (EPSG:${operation.code}), which was applied to the whole layer; its stated accuracy doesn't hold here.` };
    }
    out.push(feat);
    done += pts.length;
    if (done >= CHUNK) { done = 0; await yieldNow(); }
  }
  const acc = statusAccuracy(operation, outsideModel);
  return {
    ...answer, features: out,
    geodesy: { ...base, status: STATUS.tobler, accuracy_m: acc, operation,
      ...(outsideArea ? { features_outside_area: outsideArea } : {}),
      ...(outsideModel ? { outside_model: true } : {}),
      ...(gridWhy ? { grid_note: gridWhy } : {}),
      why: `${def.name} to WGS 84 by ${operation.name} (EPSG:${operation.code}), chosen ${operation.rule === "site" ? "as the site's own" : operation.rule === "practice" ? "by Tobler's practice" : "from the EPSG registry"} and applied in Tobler's code to every feature.${gridWhy ? ` ${gridWhy}` : ""}` },
  };
}

// The best parametric (non-grid) operation covering the site, once per base CRS and site.
function parametricFor(reader, { source, site }) {
  const k = `${source}|${siteKey(site)}|parametric`;
  if (!reader.plans.has(k)) {
    const p = reader.geo.plan({ source, site, parametric: true });
    p.catch(() => reader.plans.delete(k));
    reader.plans.set(k, p);
  }
  return reader.plans.get(k);
}

// An operation's accuracy as a position's: its own plus the WGS 84 ensemble's 2 m, or 5 m outside OSTN15's model.
export function statusAccuracy(operation, outsideModel = false) {
  if (outsideModel || operation?.grid?.outside_model) return OUTSIDE_MODEL_M + ENSEMBLE_M;
  const a = operation?.accuracy_m;
  return a != null ? r1(a + ENSEMBLE_M) : null;
}

async function unprojectAll(feats, def, dense) {
  const out = [];
  let done = 0;
  for (const f of feats) {
    const g = dense ? densify(f.geometry, def.unproject, M.distanceKm) : f.geometry;
    out.push({ ...f, geometry: def.kind === "geographic" ? g : mapCoords(g, def.unproject) });
    done += 1;
    if (done % 200 === 0) await yieldNow();
  }
  return out;
}
// Axis and unit sanity (geodesist): the unprojected vertices must land near the search box. A swap is never applied.
function placedNear(feats, bbox) {
  if (!bbox || !feats.length) return true;
  const pts = feats.flatMap((f) => coordsOf(f.geometry));
  const b = boxOfPoints(pts);
  if (!b.every(Number.isFinite)) return false;
  const g = M.boxKm(bbox, 100);
  return !(b[2] < g[0] || b[0] > g[2] || b[3] < g[1] || b[1] > g[3]);
}
