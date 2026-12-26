// Open catalogue search and data fetch: the analyst's way to answer "what data is there about X here?"
// and "what does that dataset show in or near this place?". Built on the atlas's find_datasets (text and
// area) and fetch_features (one dataset, an area). Geometry stays here; the model gets names, distances,
// a few attributes, the publisher and the licence. No DOM, so the page and the scripts share it.
import * as turf from "./vendor/turf.js";
import { atlasCandidate, pickName, pickNameFrom, edgeDistanceKm, tidyName, featureKey } from "./atlasfeatures.js";
import { candidate } from "./gazetteer.js";
import { failureWords } from "./query.js";
import { classifyLicence, LICENCE_NOTE } from "./licence.js";
import { themeFor, TOPIC_IDS } from "./findings.js";
import { nearestKm } from "./nearness.js";
import { relationFields, isOnSite, siteAccuracy, fetchedAccuracy, combinedAccuracy, meetsSite } from "./relation.js";
import { minOf } from "./arrays.js";
import { filterKeeps } from "./layerfilter.js";
import { isProperFrom } from "./identity.js";
import { setMetric } from "./units.js";
import { historicMapsIn, boxAround, categoryWords, labelOf } from "./historicmaps.js";
import * as M from "./measure.js";
import { fetchLayer, weaker, seedOf, keptRecordFor } from "./nativefeatures.js";

// Fault 63: the atlas's fetch_features (ArcGIS REST) simplifies to a thousandth of the box's width in degrees. These
// estimate it in metres (north–south, the larger) until the atlas says what it used (docs/atlas-requests.md, 5 Dec).
// WFS and OGC API answers aren't simplified, so for them this is an upper bound.
export const NEAR_KM = 2;
// The query's close-in rungs (Rob, 8 Dec): where a capped layer is asked again, from the distance ladder (2 km; the
// site plus 100 m, the ladder's first band), largest first, each only when smaller than the reach asked for.
export const CLOSE_IN_KM = [NEAR_KM, 0.1];
// How far a shape in an answer may be from the publisher's (fault 63): the server's tolerance in metres where the
// native read recorded it (js/nativefeatures.js), none where nothing was simplified, else the atlas's WGS 84
// simplification (a thousandth of the box) estimated as below.
export const simplifiedOf = (ans, b) => { const s = ans?.geodesy?.simplified; return s?.tolerance_m != null ? s.tolerance_m : s === false ? 0 : simplifiedM(b); };
// The tolerance a shape was fetched at, on each feature, where the native read recorded it (a known figure, so it
// enters the feature's positional accuracy: js/relation.js fetchedAccuracy). The atlas's WGS 84 estimate isn't put
// there: it's an upper bound, and those reads keep today's accuracy rule.
const knownTol = (ans) => ans?.geodesy?.simplified?.tolerance_m ?? (ans?.geodesy?.simplified === false ? 0 : null);
const withTol = (feats, m) => (m == null ? feats : feats.map((f) => ({ ...f, _tol_m: m })));
// One layer answer read in parts (a wide fetch and close-in ones) takes the weaker of their statuses (architect, 12 Dec).
export function mergeGeodesy(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const status = weaker(a.status, b.status);
  return { ...(status === a.status ? a : b), status, ...(a.status !== b.status ? { parts: [a.status, b.status] } : {}) };
}
// Who read a layer answer read in parts (invariant 15, phase 2): one word where every part agrees; where a close-in
// part went another way (the publisher failed and the atlas answered), the record says so.
export function mergeReadBy(a, b) {
  if (!a) return b || null;
  if (!b || a === b) return a;
  return `${a}; close in, ${b}`;
}
export const simplifiedM = (b) => Math.round(((b[2] - b[0]) / 1000) * M.degreeKm((b[1] + b[3]) / 2).lat * 1000);

// A wide area the site merely lies within (a sea, a region, a very large designation) isn't a feature "on site"
// (Rob, 18 Nov: "North West European waters" and "Eastern Scotland" counted as on site for a box at Linlithgow).
// It holds the whole site and is at least 1,000 km² and 200 times the site's area. Returns its area, or 0.
// share: how much of the site it covers, where that's known. One that covers part of the site isn't around it: it crosses
// it, and is counted and worded as any other feature on the site (F111, 26 Dec: the Flow Country World Heritage Site covers
// 42% of Kirkton, and the check's own line said "a wide area it lies within", which the review repeated).
export const AROUND_MIN_KM2 = 1000;
const WHOLE_SITE = 0.995; // reads as "all" of it (shareWords, js/units.js)
export const AROUND_NOTE = "Items marked around_site are wide areas the site lies within (seas, regions, very large designations), not features on the site.";
export function aroundSiteKm2(siteKm2, geometry, distKm, share = null) {
  if (share != null && share < WHOLE_SITE) return 0;
  if (distKm == null || distKm > 0 || !/Polygon/.test(geometry?.type || "")) return 0;
  const a = M.areaKm2({ type: "Feature", properties: {}, geometry });
  return a >= Math.max(AROUND_MIN_KM2, 200 * (siteKm2 || 0)) ? a : 0;
}

const round = (v, d = 2) => (v == null ? v : Math.round(v * 10 ** d) / 10 ** d);

export const DATA_TOOL_DEFS = [
  {
    name: "find_data",
    description: "Search for datasets about a topic in an area: first Tobler's trusted global services (e.g. NASA FIRMS for thermal hotspots and flares), then the AI Living World Atlas catalogue (about 256,000 published map layers worldwide): fish habitat, flood zones, coral, shipwrecks, seismic surveys, anything. The catalogue matches words in dataset titles and publishers, so use short distinctive words ('VIIRS', 'thermal', 'fish habitat', 'coral', 'flood') and put two or three wordings in one step: they run at the same time. Returns datasets with ids (D1, D2…), publisher, whether it's a trusted source, licence class, coverage and whether features can be fetched (can_fetch). Datasets under Esri's Master License Agreement are left out unless the person holds an Esri licence (the reply says how many). Then use get_data on the best one: trusted and open first.",
    input_schema: {
      type: "object",
      properties: {
        text: { type: "string", description: "One to three words that would appear in the dataset's title or publisher, e.g. 'VIIRS', 'essential fish habitat', 'NOAA coral'" },
        area: { type: "string", description: "A place name (e.g. Area 1), a candidate id, or a country name (its waters included). Leave out to use the map view." },
        concept: { type: "string", description: "Optional atlas concept id to narrow the search, e.g. protected-area, natural-hazard, seabed-habitat, marine-activity, habitat, species-occurrence, oil-gas, settlement. Leave out if unsure." },
      },
      required: ["text"],
    },
  },
  {
    name: "get_data",
    description: "Fetch features from one catalogue dataset (an id from find_data) in or near a place, measured from the place's edge. Puts them on the map as candidates (C ids), and returns how many lie inside the place and within the distance, the nearest ones with key attributes (dates, types, names), the publisher, the licence and when it was checked. A dataset that answers with nothing means nothing in that dataset at that time, not nothing at all.",
    input_schema: {
      type: "object",
      properties: {
        dataset: { type: "string", description: "A dataset id from find_data, e.g. D2" },
        place: { type: "string", description: "Place name (e.g. Area 1) or candidate id" },
        within_km: { type: "number", description: "Also count features up to this far outside the place (0 to 50 km). Default 0 for an area, 10 for a point." },
        name: { type: "string", description: "Optional: only features with this text in a name-like field" },
        days: { type: "number", description: "For time-aware datasets (satellite detections): how many recent days, 1 to 5 (NASA FIRMS allows no more). Default 5." },
        theme: { type: "string", enum: TOPIC_IDS, description: "Which topic this evidence is for (it sets the colour on the map): biodiversity, landscape-visual, water, ground-soil (contamination, geology, peat), land-use (farmland, land cover), hazards, air-climate, heritage, community-health (homes, schools, health care), indigenous, material-assets (infrastructure, other users of the sea, fishing), topography, context." },
      },
      required: ["dataset", "place"],
    },
  },
];

const DATE_KEY = /date|time|acq|year|updated|created|observ|detect/i;
const USEFUL_KEY = /name|title|type|class|categor|status|designat|confidence|frp|bright|satellite|instrument|daynight|species|habitat|depth|operator|commod/i;
const SKIP_KEY = /^(objectid|fid|gid|id|shape.*|st_.*|globalid|ogc_fid)$/i;

// A few attributes worth showing: dates first (as dates), then names, types and measures. Epoch-millisecond
// numbers in date-like fields (ArcGIS) become ISO dates.
export function keyAttributes(p = {}, max = 6) {
  const out = {};
  const entries = Object.entries(p).filter(([k, v]) => !SKIP_KEY.test(k) && v != null && v !== "" && (typeof v !== "string" || v.length < 120));
  const asDate = (v) => (typeof v === "number" && v > 1e11 && v < 5e12 ? new Date(v).toISOString().slice(0, 16).replace("T", " ") + " UTC" : v);
  for (const [k, v] of entries.filter(([k]) => DATE_KEY.test(k))) { if (Object.keys(out).length >= Math.ceil(max / 2)) break; out[k] = asDate(v); }
  for (const [k, v] of entries.filter(([k]) => !DATE_KEY.test(k) && USEFUL_KEY.test(k))) { if (Object.keys(out).length >= max) break; out[k] = v; }
  return out;
}

// Distance between two geometries in km: 0 if they touch, else the shortest distance between them. The first is
// usually the site: js/nearness.js prepares it once and measures each feature against the edges near it (24 Nov).
// The old measure below stays for shapes that one can't take (continent-wide, across the antimeridian).
export function geometryDistanceKm(a, b) {
  const fast = nearestKm(a, b);
  return fast != null ? fast : slowDistanceKm(a, b);
}
// Vertex-based, sampled to 400 vertices a side, so it can overstate the gap between two long straight edges a little.
export function slowDistanceKm(a, b) {
  const fa = { type: "Feature", properties: {}, geometry: a }, fb = { type: "Feature", properties: {}, geometry: b };
  try { if (turf.booleanIntersects(fa, fb)) return 0; } catch { /* odd geometry: measure instead */ }
  const verts = (g) => { const out = []; const walk = (c) => (typeof c[0] === "number" ? out.push(c) : c.forEach(walk)); walk(g.coordinates); return out; };
  const sample = (pts) => (pts.length > 400 ? pts.filter((_, i) => i % Math.ceil(pts.length / 400) === 0) : pts);
  let best = Infinity;
  const one = (pt, g) => (g.type === "Point" ? M.distanceKm(pt, g.coordinates) : g.type === "MultiPoint" ? minOf(g.coordinates.map((c) => M.distanceKm(pt, c))) : edgeDistanceKm(pt, g));
  for (const p of sample(verts(a))) { const d = one(p, b); if (d != null && d < best) best = d; }
  for (const p of sample(verts(b))) { const d = one(p, a); if (d != null && d < best) best = d; }
  return best === Infinity ? null : best;
}

// Whether a capped answer leaves a check with nothing (the trigger for the close-in re-ask): no feature the check's
// filter keeps within the shortest reach, or, for a class layer, none touching the site. Distances from the wide
// fetch's simplified shapes, so it can ask when it needn't; it never decides an answer.
function noneYet(g, p, filter, { below_km = 0, on_site = false } = {}) {
  const ds = (g.features || []).filter((f) => f.geometry && filterKeeps(filter, f.properties?.[filter?.field]))
    .map((f) => geometryDistanceKm(p.feature.geometry, f.geometry)).filter((k) => k != null);
  return !ds.some((k) => k <= below_km + 1e-9) || (on_site && !ds.some((k) => k <= 1e-9));
}

// What the analyst and the evidence keep from a historic map record: what the map showed, when, how it was read and
// how close its position is. Never the position itself (invariant 3).
const HISTORIC_KEEP = ["category", "concern", "status", "map", "years", "position_of", "accuracy_m", "reader", "review", "map_tile"];
function historicExtra(p) {
  const out = {};
  for (const k of HISTORIC_KEEP) if (p[k] != null && p[k] !== "") out[k] = p[k];
  return out;
}

// host: { atlas(tool, args), firms({source, bbox, days}) → GeoJSON, historicMaps({ bbox }) → the historic maps API's
//         answer (js/historicmaps.js), trusted (catalogue/trusted.json), esriLicence() → bool,
//         resolve(ref) → { feature, lonlat, label }, area(ref) → { bbox, label } | null,
//         keep(candidate) → id, onCandidates(list), now() }
export function createDataTools(host) {
  // Every fetch_features goes through the one owner (js/nativefeatures.js): read in the layer's own coordinates and
  // taken to WGS 84 by Tobler, the operation chosen at the site (seeded with the site's own, where it came in by one).
  const fetchAt = (call, args, p, near = false) => fetchLayer(host, call, args, { site: p.feature, seed: seedOf(p.origin), near });
  const datasets = new Map();
  let n = 0;
  let nb = 0;
  // Datasets found by find_data are D1, D2…; baseline layers the run checks itself are B1, B2… (their own count, so
  // the ids the analyst sees from find_data don't shift).
  const keepDataset = (d, prefix = "D") => {
    for (const [id, x] of datasets) if (x.id === d.id) return id;
    const id = prefix === "B" ? `B${++nb}` : `D${++n}`; datasets.set(id, d); return id;
  };

  // Fault 63, and the query's close-in re-ask (Rob, 8 Dec). Returns { g, detail }: the features with near ones swapped for
  // their close-in shapes, any close-in features the wide fetch didn't send added, and what was done.
  // - Something near (within 2 km plus the wide fetch's simplification) and the reach is wider than 2 km: one fetch over
  //   the site's 2 km box, for true shapes (fault 63), as before.
  // - The wide answer was capped (a sample in the server's order, lesson 4): re-ask over each close-in rung smaller
  //   than the reach (CLOSE_IN_KM, largest first) until one comes back complete. detail.complete_within_km is that
  //   rung: everything the service holds within it is in hand, so a check can say "none within 2 km" honestly.
  async function nearDetail({ d, p, b, g, within, lim, name, capped = false }) {
    const wide = { simplified_m: simplifiedOf(g, b) };
    const feats = withTol((g.features || []).filter((f) => f.geometry), knownTol(g));
    // A feature whose simplified shape is within the near distance plus the simplification could be near.
    const reach = NEAR_KM + wide.simplified_m / 1000;
    const isNear = (f) => { const k = geometryDistanceKm(p.feature.geometry, f.geometry); return k != null && k <= reach; };
    const steps = capped ? CLOSE_IN_KM.filter((km) => km < within) : within > NEAR_KM && feats.some(isNear) ? [NEAR_KM] : [];
    if (!steps.length) return { g: { ...g, features: feats }, detail: { simplified_m: wide.simplified_m } };
    const keyOf = (f) => { const k = featureKey(f.properties); return k ? `${k.field}=${k.value}` : null; };
    let cur = feats, returned = g.returned ?? feats.length, geodesy = g.geodesy || null, readBy = g.read_by || null;
    const detail = { simplified_m: wide.simplified_m };
    const asked = [];
    for (const km of steps) {
      const nb = turf.bbox(M.buffer(p.feature, km, { steps: 8 })).map((v) => round(v, 5));
      let ng;
      try { ng = await fetchAt(callWithRetry, { id: d.id, bbox: nb, limit: lim, ...(name ? { text: name } : {}) }, p, true); }
      catch {
        if (km === NEAR_KM) Object.assign(detail, { near_km: NEAR_KM, near_refetched: false });
        asked.push({ km, answered: false });
        break;
      }
      const nearTol = simplifiedOf(ng, nb);
      geodesy = mergeGeodesy(geodesy, ng.geodesy);
      readBy = mergeReadBy(readBy, ng.read_by);
      const fine = withTol((ng.features || []).filter((f) => f.geometry), knownTol(ng));
      const byKey = new Map(fine.map((f) => [keyOf(f), f]).filter(([k]) => k));
      const used = new Set();
      const out = cur.map((f) => {
        const k = keyOf(f);
        let m = k ? byKey.get(k) : null;
        // No publisher id: the same name, and the shapes overlap.
        if (!m && !k) m = fine.find((x) => !used.has(x) && !keyOf(x) && pickName(x.properties || {}) === pickName(f.properties || {}) && turf.booleanIntersects(x, f));
        if (!m) return f;
        used.add(m);
        const { geodesy: _was, ...rest } = f;
        return { ...rest, geometry: m.geometry, _tol_m: m._tol_m, ...(m.geodesy ? { geodesy: m.geodesy } : {}) };
      });
      // Close-in features the wide fetch didn't return (it can be capped) are within reach too.
      const added = fine.filter((f) => !used.has(f) && !(keyOf(f) && cur.some((x) => keyOf(x) === keyOf(f))));
      cur = [...out, ...added];
      returned += added.length;
      const got = ng.returned ?? fine.length;
      const complete = !ng.may_be_more && got < lim;
      if (km === NEAR_KM) Object.assign(detail, { near_km: NEAR_KM, near_simplified_m: nearTol, near_refetched: true, near_features: used.size + added.length, ...(ng.may_be_more ? { near_may_be_more: true } : {}) });
      asked.push({ km, returned: got, complete });
      if (complete) { if (capped) detail.complete_within_km = km; break; }
    }
    if (capped) detail.close_in = asked;
    return { g: { ...g, features: cur, returned, geodesy, ...(readBy ? { read_by: readBy } : {}) }, detail };
  }

  // The wide question failed outright (Rob, 10 Dec: "the wide query that times out, asked again close in"). Each
  // close-in rung smaller than the reach (CLOSE_IN_KM, largest first) is asked once, without the retry (the wide call
  // already waited through one); a rung that fails gives way to the next, smaller one, and the first whole answer
  // stops it. Returns null when no rung answered (the layer stays "not checked"), else { g, answered_km, detail } with
  // detail.complete_within_km where a rung came back whole. Run-only, as the capped re-ask is.
  async function closeInAfterFailure({ d, p, within, lim, name }) {
    const rungs = CLOSE_IN_KM.filter((km) => km < within);
    const keyOf = (f) => { const k = featureKey(f.properties); return k ? `${k.field}=${k.value}` : null; };
    const asked = [];
    let feats = null, returned = 0, answered = null, mayBeMore = false, geodesy = null, readBy = null;
    const detail = {};
    for (const km of rungs) {
      const nb = turf.bbox(M.buffer(p.feature, km, { steps: 8 })).map((v) => round(v, 5));
      let ng;
      try { ng = await fetchAt(host.atlas, { id: d.id, bbox: nb, limit: lim, ...(name ? { text: name } : {}) }, p, km <= NEAR_KM); }
      catch { asked.push({ km, answered: false }); continue; }
      const fine = withTol((ng.features || []).filter((f) => f.geometry), knownTol(ng));
      geodesy = mergeGeodesy(geodesy, ng.geodesy);
      readBy = mergeReadBy(readBy, ng.read_by);
      const got = ng.returned ?? fine.length;
      const complete = !ng.may_be_more && got < lim;
      if (feats == null) { feats = fine; returned = got; answered = km; detail.simplified_m = simplifiedOf(ng, nb); }
      else {
        // A smaller rung inside one that answered: add what the larger one's sample left out.
        const have = new Set(feats.map(keyOf).filter(Boolean));
        const added = fine.filter((f) => { const k = keyOf(f); return k ? !have.has(k) : !feats.some((x) => !keyOf(x) && pickName(x.properties || {}) === pickName(f.properties || {}) && turf.booleanIntersects(x, f)); });
        feats = [...feats, ...added];
        returned += added.length;
      }
      asked.push({ km, returned: got, complete });
      if (complete) { detail.complete_within_km = km; mayBeMore = false; break; }
      mayBeMore = true;
    }
    if (feats == null) return null;
    Object.assign(detail, { wide_failed: true, answered_km: answered, close_in: asked });
    return { g: { features: feats, returned, geodesy, ...(readBy ? { read_by: readBy } : {}), ...(mayBeMore ? { may_be_more: true } : {}) }, answered_km: answered, detail };
  }

  async function callWithRetry(tool, args) {
    try { return await host.atlas(tool, args); }
    catch (e) {
      // The atlas database sheds load for a few seconds at a time ("D1 DB is overloaded"): one retry after a pause.
      if (!/overload|too many|timed out|50\d/i.test(e.message || "")) throw e;
      await new Promise((ok) => setTimeout(ok, 1500 + Math.random() * 1500));
      return host.atlas(tool, args);
    }
  }

  const trusted = host.trusted || { services: [], publishers: { patterns: [] } };
  const trustedPublisher = new RegExp((trusted.publishers?.patterns || []).join("|") || "$^", "i");
  const esriOk = () => !!host.esriLicence?.();
  const allow = () => ({ esri: esriOk(), nonCommercial: !!host.nonCommercial?.(), shareAlike: host.shareAlike?.() !== false });

  // Trusted services whose topics match the words asked (any topic in the text, or any long word of the text in a topic).
  function trustedMatches(text) {
    const t = String(text || "").toLowerCase();
    const words = t.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    return (trusted.services || []).filter((x) => (x.topics || []).some((k) => t.includes(k) || words.some((w) => k.includes(w))));
  }

  const describe = (d) => {
    const lic = d.service ? { class: d.licence_class || "stated", short: d.licence } : classifyLicence(d.licence);
    return {
      id: keepDataset(d), title: d.title, publisher: d.publisher, coverage: d.coverage,
      ...(d.service || trustedPublisher.test(d.publisher || "") ? { trusted: true } : {}),
      can_fetch: !!d.service || (d.capabilities || []).includes("query"),
      ...(d.service?.time_aware || (d.capabilities || []).includes("time") ? { time_aware: true } : {}),
      ...(d.service?.geometry ? { geometry: d.service.geometry } : d.geometry?.length ? { geometry: d.geometry.join("/") } : {}),
      licence: lic.short, licence_class: lic.class, licence_note: LICENCE_NOTE[lic.class],
      ...(d.service?.note ? { note: d.service.note } : {}),
    };
  };

  async function fetchFirms(d, p, within, days) {
    if (!host.firms) return { not_checked: "NASA FIRMS isn't connected here." };
    const b = turf.bbox(M.buffer(p.feature, Math.max(within, 0.5), { steps: 8 })).map((v) => round(v, 4));
    const n = Math.max(1, Math.min(d.service.access.max_days || 5, Math.round(days ?? d.service.access.default_days ?? 5)));
    const got = await Promise.allSettled(d.service.access.sources.map((source) => host.firms({ source, bbox: b, days: n })));
    const features = [], failed = [];
    got.forEach((g, i) => (g.status === "fulfilled" ? features.push(...(g.value.features || []).map((f) => ({ ...f, properties: { ...f.properties, source: d.service.access.sources[i] } }))) : failed.push(`${d.service.access.sources[i]}: ${String(g.reason?.message || g.reason).slice(0, 100)}`)));
    if (failed.length === got.length) return { not_checked: `NASA FIRMS didn't answer (${failed[0]}). Report it as not checked, not as nothing found.` };
    return { features, days: n, ...(failed.length ? { partly: `Some sensors weren't checked: ${failed.join("; ")}` } : {}) };
  }

  return {
    datasets,
    // A known catalogue record (e.g. a baseline layer from trusted.json) gets a D id like any found dataset.
    keepDataset,
    async find_data({ text, area, concept }) {
      const where = await host.area(area);
      if (!where) return { not_checked: `"${area}" isn't a place, candidate or country I can find, and there's no map view.` };
      const fromTrusted = trustedMatches(text).map((x) => ({ id: `trusted:${x.key}`, title: x.title, publisher: x.publisher, coverage: x.coverage, licence: x.licence, licence_class: x.licence_class, service: x }));
      let r = null, failure = null, conceptDropped = false;
      if (host.atlas) {
        try {
          r = await callWithRetry("find_datasets", { text: String(text).trim(), bbox: where.bbox, limit: 25, ...(concept ? { concept } : {}) });
          // A concept narrows by the atlas's own tags, which can be missing or odd (wrecks are tagged seabed habitat):
          // when it finds nothing, search the words alone (Rosebank, 18 Nov: "wreck" + concept found nothing).
          if (concept && !(r?.results || []).length) { r = await callWithRetry("find_datasets", { text: String(text).trim(), bbox: where.bbox, limit: 25 }); conceptDropped = true; }
        }
        catch (e) { failure = failureWords(e); }
      }
      // One entry per title and publisher (the same layer is often listed by several portals).
      const seen = new Set();
      let list = (r?.results || []).filter((d) => !d.extent_may_be_overstated).filter((d) => {
        const k = `${d.title}|${d.publisher}`.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true;
      });
      const esri = list.filter((d) => classifyLicence(d.licence).class === "esri-mla");
      if (!esriOk()) list = list.filter((d) => !esri.includes(d));
      const nc = list.filter((d) => classifyLicence(d.licence).class === "non-commercial");
      if (!allow().nonCommercial) list = list.filter((d) => !nc.includes(d));
      // Fetchable first, then trusted publishers, then open licences, then the atlas's own order.
      const score = (d) => ((d.capabilities || []).includes("query") ? 0 : 4) + (trustedPublisher.test(d.publisher || "") ? 0 : 2) + (classifyLicence(d.licence).class === "open" ? 0 : 1);
      list = list.map((d, i) => ({ d, i })).sort((a, b) => score(a.d) - score(b.d) || a.i - b.i).map((x) => x.d);
      const shown = [...fromTrusted, ...list].slice(0, 8).map(describe);
      return {
        searched: { text, area: where.label, ...(concept ? { concept: conceptDropped ? `${concept} (found nothing, so searched the words alone)` : concept } : {}), trusted_services: fromTrusted.length, catalogue: host.atlas ? (failure ? "failed" : "searched") : "not connected" },
        matches: (r?.matches ?? list.length) + fromTrusted.length, datasets: shown,
        ...(fromTrusted.length + list.length > shown.length ? { more: fromTrusted.length + list.length - shown.length } : {}),
        ...(esri.length && !esriOk() ? { left_out: `${esri.length} dataset${esri.length > 1 ? "s" : ""} under Esri's Master License Agreement (${esri.slice(0, 3).map((d) => d.title).join("; ")}). Tobler doesn't use those unless the person holds an Esri licence; mention it if it matters.` } : {}),
        ...(nc.length && !allow().nonCommercial ? { left_out_non_commercial: `${nc.length} dataset${nc.length > 1 ? "s" : ""} under non-commercial terms (${nc.slice(0, 3).map((d) => d.title).join("; ")}). Left out unless the person switches on non-commercial data in settings; list it as a gap if it matters.` } : {}),
        ...(failure ? { not_checked: `The catalogue search failed: ${failure}. Say the catalogue couldn't be checked; don't say the data doesn't exist.` } : {}),
        note: shown.length ? undefined : `Nothing found for "${text}" in ${where.label}.`,
      };
    },

    // name_missing: a layer's own words for an empty name field, so a name is never guessed from other fields (SEPA's
    // water records are named by activity, never by holder or address; tidy 1a). Also for the run's checks only.
    // fields and name_field are for the run's checks, not the analyst (not in the tool's schema): attributes to keep on
    // every feature whatever they're called (a site code, a flood zone, a grade), and the field that holds the name.
    // limit: features per query for the checks (the atlas allows up to 500; the analyst's own calls keep 100).
    // collect(features, meta): for code that keeps what came back (layers brought in after a run, js/bringin.js).
    // filter { field, values }: keep only features whose field holds one of the values (a check source's filter), so
    // the rest never become candidates, evidence or anything the analyst reads (tidy, 6 Dec: SEPA's layer holds septic
    // tank registrations named by home address beside the industrial sites a check wants).
    // query (run-only): the run's id for this question (the entity, step 4), carried to what it keeps and nowhere else.
    // no_data (run-only) { field, value, authority_field }: a layer's placeholder for "no data here" (Historic England's
    // conservation areas mark each council that sent none with one area named "No data available for publication by
    // HE"; the atlas's no_data_field and no_data_value, 9 Dec). A placeholder is never a feature: it's left out of what
    // is kept, drawn or counted, and returned apart as no_data_areas ({ authority, distance_km }) so the check can say
    // where the layer couldn't answer.
    // name_suffix (run-only): words after a name from the name field, so a bare name says what it is ("South West
    // Hampshire" → "South West Hampshire Green Belt"; MHCLG's GB_Name is the Green Belt's urban core).
    async get_data({ dataset, place, within_km, name, days, theme, fields = [], name_field = null, name_missing = null, limit = 100, collect = null, filter = null, close_in = null, query = null, no_data = null, name_suffix = null, precision_m = null, accuracy_m = null }) {
      const lim = Math.max(1, Math.min(500, +limit || 100));
      const d = datasets.get(String(dataset).trim().toUpperCase());
      if (!d) throw new Error(`"${dataset}" isn't a dataset id from find_data in this conversation. Use find_data first.`);
      const lic = d.service ? { class: d.licence_class, short: d.licence } : classifyLicence(d.licence);
      if (lic.class === "non-commercial" && !allow().nonCommercial) return { dataset: d.title, publisher: d.publisher, licence: lic.short, not_checked: "Non-commercial licence: left out, as non-commercial data is switched off." };
      if (lic.class === "share-alike" && allow().shareAlike === false) return { dataset: d.title, publisher: d.publisher, licence: lic.short, not_checked: "Share-alike licence (CC BY-SA): left out, as share-alike data is switched off in settings." };
      if (lic.class === "esri-mla" && !esriOk()) return { dataset: d.title, not_checked: "This dataset is under Esri's Master License Agreement, which Tobler doesn't use unless the person holds an Esri licence. Look for the publisher's own copy or another source." };
      if (!d.service && !(d.capabilities || []).includes("query")) return { dataset: d.title, not_checked: "This dataset is a picture service only (can_fetch false): its features can't be fetched. Pick one with can_fetch true." };
      // A kept layer reads from its publisher with or without the atlas (invariant 15); only one Tobler holds no record of
      // needs the atlas to look it up.
      if (!d.service && !host.atlas && !(await keptRecordFor(host, d.id))) return { not_checked: "Tobler holds no record of this layer and the atlas isn't connected here." };
      const p = host.resolve(place);
      const isPoint = p.feature.geometry.type === "Point";
      const within = Math.max(0, Math.min(50, within_km ?? (isPoint ? 10 : 0)));
      const checkedAt = host.now ? host.now() : new Date().toISOString();
      const head = { dataset: d.title, publisher: d.publisher, ...(d.service || trustedPublisher.test(d.publisher || "") ? { trusted: true } : {}), licence: lic.short, licence_class: lic.class, checked_at: checkedAt, place: p.label, within_km: within };
      let g, extra = {}, svcCapped = null;
      if (d.service?.access?.type === "historic-maps") {
        // Old Ordnance Survey maps of Great Britain (js/historicmaps.js): the site grown by the reach, in tiles.
        if (!host.historicMaps) return { ...head, not_checked: "The historic maps service isn't connected here." };
        const h = await historicMapsIn(host.historicMaps, boxAround(p.feature, within));
        if (h.not_checked) return { ...head, not_checked: `${h.not_checked} Report it as not checked, not as nothing found.` };
        g = { features: h.features, returned: h.features.length, ...(h.capped ? { may_be_more: true } : {}),
          geodesy: { status: "declared WGS 84", accuracy_m: null, why: "Positions read from the old maps by the historic maps service, in WGS 84; not checked by Tobler (each record states its own accuracy)." } };
        extra = { sources_read: h.sources_read, attribution: h.credit.join(" "), ...(h.caution ? { caution: h.caution } : {}), ...(h.partly ? { partly_checked: h.partly } : {}) };
        svcCapped = h.capped || null;
      } else if (d.service?.access?.type === "firms") {
        const f = await fetchFirms(d, p, within, days);
        if (f.not_checked) return { ...head, not_checked: f.not_checked };
        g = { features: f.features, returned: f.features.length, geodesy: { status: "declared WGS 84", accuracy_m: null, why: "NASA FIRMS detections, published in WGS 84; not checked by Tobler." } };
        extra = { days_checked: f.days, attribution: d.service.attribution, ...(f.partly ? { partly_checked: f.partly } : {}) };
      } else {
        const b = turf.bbox(M.buffer(p.feature, Math.max(within, 0.05), { steps: 8 }));
        let wideFailed = null;
        try {
          g = await fetchAt(callWithRetry, { id: d.id, bbox: b.map((v) => round(v, 5)), limit: lim, ...(name ? { text: name } : {}) }, p, within <= NEAR_KM);
        } catch (e) {
          const why = failureWords(e);
          // The wide question failed (a big box often times out): in a run, ask again close in (Rob, 10 Dec). What
          // comes back is partial: a none only as far as a close-in answer was whole, anything found "at least".
          const near = close_in ? await closeInAfterFailure({ d, p, within, lim, name }) : null;
          // Who failed: the atlas itself (its route or its own records) or the publisher behind it (13 Dec).
          const said = /^the atlas /i.test(why)
            ? `The atlas didn't answer for this layer (${why.replace(/^the atlas (couldn't answer: |didn't answer )?/i, "").replace(/^\((.*)\)$/, "$1")})`
            : `The publisher's service didn't answer: ${why}`;
          if (!near) return { ...head, not_checked: `${said}. Report it as not checked, not as nothing found.` };
          g = near.g;
          wideFailed = why;
          extra = { outline_detail: near.detail, wide_failed: why,
            partly_checked: `${d.title} didn't answer for the full ${setMetric(within)}; read within ${setMetric(near.answered_km)} only` };
        }
        if (wideFailed) {
          // Skip the usual near re-ask: what came back is already the close-in answer.
        } else {
        // The atlas simplifies shapes to a thousandth of the box asked for (fault 63): over a 45 km reach that's up to
        // ~180 m, too coarse to measure an overlap or a near distance from. Anything near the site is asked for again
        // over a near box and measured from that; the rest keeps the wide fetch's shapes, which are fine for counting
        // further out. One more call per layer, only when something is near.
        // A capped wide answer (the limit reached, or the atlas says there may be more) is asked again close in.
        // A capped wide answer (the limit reached, or the atlas says there may be more) that leaves the run's checks with
        // nothing is asked again close in (Rob, 8 Dec: the none cases only, for now). close_in (run-only): below_km, the
        // shortest reach of the checks reading this layer; on_site, a class layer, where "nothing on the site" is a
        // none too. Only decides whether to ask: what the answer says is the checks' (js/checks.js via js/query.js).
        const wideCapped = (g.returned ?? (g.features || []).length) >= lim || !!g.may_be_more;
        const near = await nearDetail({ d, p, b, g, within, lim, name, capped: wideCapped && !!close_in && noneYet(g, p, filter, close_in) });
        g = near.g;
        extra = { ...extra, outline_detail: near.detail };
        }
      }
      const found = [], noData = [];
      const siteKm2 = /Polygon/.test(p.feature.geometry.type) ? M.areaKm2(p.feature) : 0;
      const isNoData = (f) => !!no_data?.field && String(f.properties?.[no_data.field] ?? "").trim() === String(no_data.value).trim();
      for (const f of g.features || []) {
        if (!f.geometry) continue;
        if (!isNoData(f) && !filterKeeps(filter, f.properties?.[filter?.field])) continue;
        const dist = geometryDistanceKm(p.feature.geometry, f.geometry);
        if (dist == null || dist > within) continue;
        if (isNoData(f)) {
          const who = no_data.authority_field ? String(f.properties?.[no_data.authority_field] ?? "").trim() : "";
          noData.push({ authority: who || null, distance_km: round(dist, 2) });
          continue;
        }
        let c, nameFrom;
        try {
          if (d.service?.access?.type === "historic-maps") {
            // A record's name is the label as printed ("Gas Works", "Old Quarry"): a description, never a proper name
            // (the binding's name_is_label), shown and never matched. The map tile goes with it as its evidence link.
            const pr = f.properties || {};
            nameFrom = "description";
            c = candidate({ name: tidyName(labelOf(pr)), type: categoryWords(pr.category), geometry: f.geometry,
              source: { id: "service", service: d.service.key, title: d.title, publisher: d.publisher, licence: d.licence, authoritative: false, ...(pr.map_tile ? { url: pr.map_tile } : {}) } });
            if (pr.id != null) c.fid = { field: "id", value: pr.id };
          } else if (d.service) {
            nameFrom = "title";
            c = candidate({ name: d.service.title.split(",")[0], type: d.title, geometry: f.geometry, source: { id: "trusted", key: d.service.key, title: d.title, publisher: d.publisher, licence: d.licence, authoritative: true } });
          } else {
            // Where the name came from (js/identity.js rule 3): the binding's name field is a name, and so is a field
            // called name (Rob, 8 Dec); the layer's own words for an empty name (name_missing), a description, a type or
            // the layer's title stand in for display only. Which name is shown doesn't change.
            const bare = name_field && f.properties?.[name_field] != null ? String(f.properties[name_field]).trim() : "";
            const own = bare && name_suffix && !bare.toLowerCase().endsWith(String(name_suffix).trim().toLowerCase()) ? `${bare}${name_suffix}` : bare;
            const picked = own || (name_field && name_missing) ? null : pickNameFrom(f.properties || {});
            nameFrom = own ? "field" : name_field && name_missing ? "fallback" : picked.name ? picked.from : "title";
            c = atlasCandidate(f, d, tidyName(own || (name_field && name_missing) || picked.name || d.title));
          }
        } catch { continue; }
        if (!isProperFrom(nameFrom)) c.unnamed = true;
        c.distance_km = round(dist, 2);
        // How it sits against the site: on it, crossing its edge, next to it (js/relation.js). Sites with an outline.
        // Held to both shapes' positional accuracy (Rob, 12 Dec 2026): a feature only within the band at the edge is on
        // the edge, not on the site (accuracy_m: a binding's stated figure; none yet, so Tobler's default).
        // Phase B (12 Dec): the layer's figure from how its positions were reached, never better than the feature's own
        // (a fallback operation's) or the simplification its shape was fetched at (js/relation.js fetchedAccuracy).
        const rel = relationFields(p.feature.geometry, f.geometry, dist, { accuracy: combinedAccuracy(siteAccuracy(p.origin), fetchedAccuracy({ binding: accuracy_m, geodesy: g.geodesy, feature: f.geodesy, tolerance_m: f._tol_m || 0 })) });
        const around = aroundSiteKm2(siteKm2, f.geometry, dist, rel.relation === "adjacent" ? 0 : rel.site_share);
        if (around) { c.around_site = true; c.area_km2 = Math.round(around); } else Object.assign(c, rel);
        // A feature outside the area of use of the operation applied to its layer (Rob, 17:23: one operation for the
        // whole layer): marked, so the map, the evidence and the data pack can say so.
        if (f.geodesy?.outside_area) c.position = { outside_area: true, operation: g.geodesy?.operation?.code ?? null, why: f.geodesy.why };
        // precision_m (run-only, 10 Dec): the binding's, on each finding as OpenStreetMap's rows carry it, so a flag's place
        // words hold a near distance to it as the check's line does (Ravenscraig: the check said "within 150 m", the flag 100 m).
        if (precision_m > 0) c.precision_m = precision_m;
        c.extra = d.service?.access?.type === "historic-maps" ? historicExtra(f.properties || {}) : keyAttributes(f.properties || {});
        for (const k of fields) if (f.properties?.[k] != null && f.properties[k] !== "") c.extra[k] = f.properties[k];
        found.push(c);
      }
      // Nearest first; features inside the place are ordered by distance from its centre.
      const centre = isPoint ? p.feature.geometry.coordinates : turf.centroid(p.feature).geometry.coordinates;
      found.forEach((c) => { c._fromCentre = M.distanceKm(centre, c.lonlat); });
      found.sort((x, y) => x.distance_km - y.distance_km || x._fromCentre - y._fromCentre);
      const kept = found.map((c) => ({ ...c, id: host.keep(c) }));
      const q = query ? { query } : {};
      if (kept.length) host.onCandidates?.(kept, { theme: themeFor({ theme: theme || d.service?.theme, concepts: d.concepts }), dataset: d.title, publisher: d.publisher, licence: d.licence || "", place: p.feature, ...q });
      if (typeof collect === "function") collect(kept, { dataset: d.title, publisher: d.publisher, licence: lic.short, checked_at: checkedAt, ...q });
      const inside = kept.filter((c) => meetsSite(c) && !c.around_site).length;
      const onSite = kept.filter((c) => !c.around_site && c.relation && isOnSite(c)).length;
      const nextTo = kept.filter((c) => c.relation === "adjacent").length;
      const around = kept.filter((c) => c.around_site).length;
      const returned = g.returned ?? (g.features || []).length;
      return {
        ...head, ...extra,
        returned_by_service: returned, ...(d.service ? {} : { fetch_limit: lim }),
        // How this answer's positions were reached (phase B; js/nativefeatures.js): status, operation, accuracy.
        ...(g.geodesy ? { geodesy: g.geodesy } : {}),
        // Who read it (invariant 15, phase 2): the publisher's own service, the atlas, or the atlas after the publisher failed.
        ...(g.read_by ? { read_by: g.read_by } : {}),
 inside_or_touching: inside, within_distance: kept.length,
        ...(/Polygon/.test(p.feature.geometry.type) ? { on_site: onSite, next_to_site: nextTo } : {}),
        ...(around ? { around_the_site: around, around_note: AROUND_NOTE } : {}),
        ...(returned === 0 ? { service_note: "The service returned no features at all for this box." } : {}),
        // Where the layer says it has no data (one entry per placeholder in reach, nearest first): not checked there.
        ...(noData.length ? { no_data_areas: noData.sort((a, b) => a.distance_km - b.distance_km),
          no_data_note: `This layer has no data for ${[...new Set(noData.map((x) => x.authority || "part of the area"))].join(", ")}: nothing there was checked, so say not checked, not none.` } : {}),
        nearest: kept.slice(0, 12).map((c) => ({ id: c.id, name: c.name, type: c.type, distance_km: c.distance_km, ...(c.relation ? { relation: c.relation } : {}), ...(c.site_share ? { site_share: c.site_share } : {}), ...(c.length_inside_km ? { length_inside_km: c.length_inside_km } : {}), ...(c.around_site ? { around_site: true, area_km2: c.area_km2 } : {}), ...(Object.keys(c.extra).length ? { details: c.extra } : {}) })),
        ...(kept.length > 12 ? { more: kept.length - 12 } : {}),
        // Capped: the atlas says there may be more (may_be_more: the limit was reached, the publisher's server
        // stopped short of it and couldn't page further, or a hosted copy read only some tiles), for the wide box or
        // the near one; or, from an older atlas, exactly the limit came back. The features are then a sample in the
        // server's order, not the nearest N (lesson 4), and counts show "+".
        ...(svcCapped ? { capped: svcCapped } : {}),
        // The wide question failed and only a close-in one answered: anything found is "at least", never the full count.
        ...(extra.wide_failed ? { wide_failed: extra.wide_failed, capped: `The service didn't answer for the full ${setMetric(within)}; only what lies within ${setMetric(extra.outline_detail.answered_km)} was read.` } : {}),
        ...(!d.service && !extra.wide_failed && (returned >= lim || g.may_be_more || extra.outline_detail?.near_may_be_more)
          ? { capped: returned >= lim ? `The service returned its ${lim}-feature limit for this box, so there may be more.` : `The service returned ${returned} features for this box and says there may be more (its own page limit, or a hosted copy read in part).` } : {}),
        // Asked again close in (the query, Rob 8 Dec): everything the service holds within this distance came back.
        ...(!d.service && extra.outline_detail?.complete_within_km != null ? { complete_within_km: extra.outline_detail.complete_within_km } : {}),
        ...(d.service?.time_aware ? { time_note: `Detections from the last ${extra.days_checked} days only, not a long record.` } : (d.capabilities || []).includes("time") ? { time_note: "A live, time-aware layer: it shows recent detections only (often the last 24 hours to 7 days)." } : {}),
        ...(lic.class !== "open" ? { licence_note: LICENCE_NOTE[lic.class] } : {}),
      };
    },
  };
}
