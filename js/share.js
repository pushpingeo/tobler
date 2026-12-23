// Share links (20 Nov): a run, slimmed and compressed into the link's # part. Nothing is stored anywhere and nothing
// is re-run: the link shows exactly what was produced. The report page (report.html) reads it; it's also the PDF.
// What travels: the site, the evidence behind the flags and everything on the site (not every feature fetched), what was checked, the gaps,
// the decision, the summary, the distances and the method. Geometry is simplified for display only and coordinates
// rounded to about a metre; the run download (GeoJSON) keeps everything. No DOM, so it can be tested.

import { lineKeys } from "./lines.js";
import { isOnSite, meetsSite } from "./relation.js";
import { boxKm } from "./measure.js";
import { entityGroups, runJoins } from "./joins.js";
import { collectShapes, cutToBox, onBox } from "./collect.js";
import { clipWords } from "./clipwords.js";

export const SHARE_PREFIX = "v1.";
export const LONG_LINK = 8000; // characters: fine to open, but some chat apps cut links this long
export const MAX_LINK = 400000; // beyond this, browsers start to refuse; simplify harder or drop shapes

// Douglas–Peucker on lon/lat, tolerance in degrees. Display only.
function dp(points, tol) {
  if (points.length <= 2) return points;
  const [a, b] = [points[0], points.at(-1)];
  let idx = -1, max = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const d = segDist(points[i], a, b);
    if (d > max) { max = d; idx = i; }
  }
  if (max <= tol) return [a, b];
  return [...dp(points.slice(0, idx + 1), tol).slice(0, -1), ...dp(points.slice(idx), tol)];
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
const r5 = (c) => [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5];
// box: the area was cut to it. The points on its sides are kept and each stretch between them is simplified alone, so
// the cut edge stays exactly on the box and can be told from the real boundary (js/collect.js cutEdges).
function ring(coords, tol, closed, box) {
  const pts = coords.map(r5);
  const at = box ? pts.flatMap((p, i) => (i === 0 || i === pts.length - 1 || onBox(p, box) ? [i] : [])) : [0, pts.length - 1];
  const out = at.length > 2 ? [...at.slice(1).flatMap((j, i) => dp(pts.slice(at[i], j + 1), tol).slice(0, -1)), pts.at(-1)] : dp(pts, tol);
  if (closed && out.length < 4) return coords.length >= 4 ? [coords[0], coords[1], coords[2], coords[0]].map(r5) : out;
  return out;
}
export function simplifyGeometry(g, tol, box = null) {
  if (!g) return g;
  switch (g.type) {
    case "Point": return { type: "Point", coordinates: r5(g.coordinates) };
    case "MultiPoint": return { type: g.type, coordinates: g.coordinates.map(r5) };
    case "LineString": return { type: g.type, coordinates: ring(g.coordinates, tol, false) };
    case "MultiLineString": return { type: g.type, coordinates: g.coordinates.map((l) => ring(l, tol, false)) };
    case "Polygon": return { type: g.type, coordinates: g.coordinates.map((l) => ring(l, tol, true, box)) };
    case "MultiPolygon": return { type: g.type, coordinates: g.coordinates.map((p) => p.map((l) => ring(l, tol, true, box))) };
    default: return g;
  }
}

// queries (tobler-run/3): every answer that held the row, so a link's outputs join by id as the run's do (js/joins.js).
const KEEP_PROPS = ["role", "fid", "entities", "name", "type", "theme", "distance_km", "band", "dataset", "publisher", "licence", "checked_at", "surrounds", "in_search_area", "coverage", "side",
  "part", "deduction", "label", "kind", "ha", "relation", "site_share", "length_inside_km", "parts", "parts_on_site", "precision_m", "net_bound", "queries", "unnamed", "cut_box"];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] != null).map((k) => [k, o[k]]));

// The box round some geometries, [w, s, e, n]; null for none.
function boundsOf(gs) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = (c) => { if (typeof c[0] === "number") { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); } else c.forEach(walk); };
  for (const g of gs) if (g?.coordinates) walk(g.coordinates);
  return Number.isFinite(b[0]) ? b : null;
}

// The run, slimmed for a link. tol: simplification in degrees (0.0002 ≈ 20 m).
export function slimRun(record, { tol = 0.0002, now = () => new Date().toISOString() } = {}) {
  const r = record.tobler_run;
  const flagged = new Set(r.flags.flatMap((f) => f.fids || []));
  const evidence = record.features.filter((f) => f.properties.role === "evidence");
  // Everything on or touching the site travels too, flagged or not (22 Dec, V3): a link carried only what the flags cite,
  // so its theme maps had no farmland grade and little of the flooding, though its own lines gave their shares.
  // Such a shape is carried only as far out as its own check looked (at least 1 km): beyond that the check says nothing,
  // and one coastal flood zone runs the length of Scotland (263,000 characters for the metres that touch a site).
  // A desk study's past uses on old maps all travel (small points), with their map, years and tile: its report rings each on
  // the old map's picture, and without them a link said "no past use found" beside eight (23 Dec).
  const onOldMap = (f) => !!r.study && !!f.properties.details?.map;
  const carry = new Set([...flagged, ...evidence.filter(onOldMap).map((f) => f.properties.fid), ...(r.budget ? [] : evidence.filter((f) => meetsSite(f.properties)).map((f) => f.properties.fid))]);
  // An area budget's shapes (what's left, what was taken off) travel too: they are its findings.
  // An entity whose parts a flag cites travels as one shape, its parts collected (never unioned), under its head's id
  // (the entity, step 6: a flagged road carries every way in reach; Fable). as: each flagged part's id → the id that
  // carries its shape in the link, so flags and check rows point only at rows the link holds.
  // By entity and layer, as the data pack bundles: a cross-layer entity keeps one row per layer, each with its own
  // source and licence (invariant 5; Fable, step 6 review: a NatureScot and a JNCC SAC travelled as one NatureScot row).
  const groups = entityGroups(record);
  const J = runJoins(record);
  const bundles = new Map();
  for (const f of evidence) {
    if (!carry.has(f.properties.fid)) continue;
    const g = groups.get(f.properties.fid);
    const k = g && g.fids.length > 1 && !onOldMap(f) ? `g|${g.id}|${J.layerKey(J.sourceOf(f.properties) || f.properties)}` : `f|${f.properties.fid}`;
    if (!bundles.has(k)) bundles.set(k, { g, parts: [] });
    bundles.get(k).parts.push(f);
  }
  const found = new Set(evidence.map((f) => groups.get(f.properties.fid)?.id || f.properties.fid)).size;
  const as = new Map();
  const carried = [];
  // A network layer (the statement step) is one entity of every parcel in reach: a flag on it carries only the parcels
  // on the site and its nearest, not every parcel out to 5 km (Fable).
  const netEnts = new Set((r.checks || []).flatMap((c) => (c.features || []).filter((x) => x.network && x.entity).map((x) => x.entity)));
  for (const { g, parts } of bundles.values()) {
    const head = parts.find((x) => x.properties.fid === g?.head) || [...parts].sort((a, b) => (a.properties.distance_km ?? 1e9) - (b.properties.distance_km ?? 1e9))[0];
    if (parts.length > 1 && parts.some((x) => (x.properties.entities || []).some((e) => netEnts.has(e)))) {
      const keep = parts.filter((x) => x === head || isOnSite(x.properties));
      for (const x of parts) if (!keep.includes(x)) as.set(x.properties.fid, head.properties.fid);
      parts.splice(0, parts.length, ...keep);
    }
    const geometry = parts.length > 1 ? collectShapes(parts.map((x) => x.geometry)) : head.geometry;
    if (!geometry) { for (const x of parts) { as.set(x.properties.fid, x.properties.fid); carried.push(x); } continue; }
    for (const x of parts) as.set(x.properties.fid, head.properties.fid);
    carried.push(parts.length > 1 ? { ...head, geometry } : head);
  }
  const asFid = (fid) => as.get(fid) || fid;
  const siteBox = boundsOf(record.features.filter((f) => f.properties.role === "site").map((f) => f.geometry));
  const reachOf = new Map((r.checks || []).map((c) => [c.id, c.reach_km]));
  const cut = (f) => {
    if (flagged.has(f.properties.fid) || !siteBox || !/Polygon|Line/.test(f.geometry?.type)) return f;
    const km = Math.max(1, ...J.checksOf(f.properties).map((id) => reachOf.get(id)).filter(Number.isFinite));
    // To the link's own rounding, so the cut edge is still exactly on the box once the shape is rounded.
    const [w, s, e, n] = boxKm(siteBox, km), box = [...r5([w, s]), ...r5([e, n])], b = boundsOf([f.geometry]);
    if (b[0] >= box[0] && b[1] >= box[1] && b[2] <= box[2] && b[3] <= box[3]) return f; // all of it travels
    const geometry = cutToBox(f.geometry, box);
    if (!geometry) return f;
    return { ...f, geometry, ...(/Polygon/.test(geometry.type) ? { properties: { ...f.properties, cut_box: box } } : {}) };
  };
  const feats = [...record.features.filter((f) => f.properties.role === "site" || f.properties.role === "budget"), ...carried.map(cut)];
  const run = {
    schema: r.schema, id: r.id, kind: r.kind, skill: r.skill, model: r.model, ...pick(r, ["release"]), industry: r.industry ?? null, ...(r.study ? { study: r.study } : {}), ...(r.budget ? { budget: r.budget } : {}),
    started_at: r.started_at, finished_at: r.finished_at, decision: r.decision ?? null,
    site: r.site, ...(r.sea ? { sea: r.sea } : {}), ...(r.elevation ? { elevation: r.elevation } : {}),
    extent: r.extent, ...(r.reach ? { reach: r.reach } : { distances: r.distances }), ...pick(r, ["presentation_crs"]), ...pick(r, ["measure", "relation_accuracy", "positions"]), ...pick(r, ["screen_config", "config"]), fetched_to_km: r.fetched_to_km, assessed_within_km: r.assessed_within_km, method: r.method,
    // A screen ordered by relevance (package E) carries each flag's class and its headline; older runs their rating.
    ...pick(r, ["order", "headline", "flag_limit"]),
    flags: r.flags.map((f) => ({ id: f.id, risk: f.risk, theme: f.theme, ...(f.relevance ? { relevance: f.relevance } : { severity: f.severity ?? null, confidence: f.confidence }), why: f.why, next_step: f.next_step || "",
      nearest_km: f.nearest_km, fids: [...new Set((f.fids || []).map(asFid))], ...(f.relevance?.ref ? { relevance: { ...f.relevance, ref: asFid(f.relevance.ref) } } : {}), ...pick(f, ["relation", "coverage", "confidence_capped", "linkage", "what", "concern", "analyst_words", "overruled"]),
      evidence: f.evidence.map((e) => ({ ...pick(e, ["name", "distance_km", "band", "dataset", "publisher", "licence", "checked", "traced", "fid", "ref", "check", "from_values", "in_search_area", "coverage", "side", "relation", "site_share", "length_inside_km", "parts", "parts_on_site", "precision_m", "on_edge", "position"]), ...(e.fid ? { fid: asFid(e.fid) } : {}) })) })),
    checked: r.checked.map((c) => ({ ...pick(c, ["evidence", "dataset", "publisher", "licence", "checked_at", "result", "count", "outline_detail", "query", "positions", "read_by", "via", "data_as_of", "osm_release"]), ...(c.why ? { why: clipWords(c.why) } : {}) })),
    ...(r.checks ? { checks: r.checks.map((c) => ({ ...pick(c, ["id", "topic", "label", "must", "answer", "scale", "map", "reached_by", "reach_km", "reach_wanted_km", "reach_from", "reach_default_km", "reach_note", "caveat", "maps_read", "state", "reason", "count", "on_names", "bands", "bands_imperial", "around", "nearest", "inside", "text", "capped", "partly", "partial", "only_partial", "on_site_unclear", "on_edge", "near_sampled", "whole_within_km", "none_within_km", "sampled", "presence", "search_area", "classes", "irz_codes", "adjacent", "site_share", "zones", "next_to", "policy"]),
      ...(c.irz ? { irz: c.irz.map((z) => ({ key: z.key, category: z.category, consult: z.consult })) } : {}),
      // How each reach was arrived at, step by step (step 1b, 6 Dec): the steps travel, their long why stays in the run.
      ...(c.reach_steps ? { reach_steps: c.reach_steps.map((x) => pick(x, ["from", "km", "countries", "source", "said"])) } : {}),
      // The nearest ten of each check's features travel in a link, by name (the shapes behind the flags travel anyway),
      // with the map id only where its shape travels too (a flag's evidence, or on the site): a link's joins never point at a missing row.
      // Entity ids stay in the run until something in a link reads them (Fable: they'd double a long link's size).
      ...(c.features?.length ? { features: c.features.slice(0, 10).map((f) => ({ ...pick(f, ["name", "say", "distance_km", "around", "coverage", "detail", "publisher", "relation", "site_share", "length_inside_km", "parts", "parts_on_site", "precision_m", "on_edge", "position"]), ...(f.fid && carry.has(f.fid) ? { fid: asFid(f.fid) } : {}) })), features_total: c.features.length,
        // The check's other features whose shapes travel, by map id only, so a link's joins name the same check as the run's.
        ...((also) => (also.length ? { fids_also: also } : {}))([...new Set(c.features.slice(10).map((f) => f.fid).filter((fid) => fid && carry.has(fid)).map(asFid))]) } : {}),
      ...(c.why ? { why: clipWords(c.why) } : {}), ...(c.source ? { source: pick(c.source, ["atlas_id", "tool", "dataset", "publisher", "licence", "checked_at", "query"]) } : {}),
      ...(c.sources?.length ? { sources: c.sources.map((x) => pick(x, ["region", "atlas_id", "dataset", "publisher", "licence", "checked_at", "state", "completeness", "query_completeness", "query_reason", "service_limit", "supplementary", "query", "ids_set_aside", "policy", "no_data", "positions"])) } : {}) })),
      checks_scale: r.checks_scale, ...pick(r, ["checks_version", "checks_merge_shapes", "no_check_topics", "topic_labels"]) } : {}),
    // What Tobler kept for each layer the run read (invariant 15; Rob, 15 Dec: carried in full, short links are the norm).
    ...pick(r, ["layers"]),
    data_gaps: r.data_gaps, summary: r.summary, ...pick(r, ["said_corrected", "linkages_opened"]), disclaimer: r.disclaimer, ...(r.analyst === "off" ? { analyst: "off", ...(r.analyst_why ? { analyst_why: String(r.analyst_why).slice(0, 300) } : {}) } : {}),
    ...(r.replaces ? { replaces: r.replaces } : {}), ...(r.follows ? { follows: r.follows } : {}), ...(r.out_of_date ? { out_of_date: r.out_of_date } : {}),
    assessments: (r.assessments || []).map((a) => ({ at: a.at, within_km: a.within_km, flags: a.flags?.length ?? 0, decision: a.decision?.value ?? null })),
    // Rows found (the map sheet and the report read it as rows); and how many lines they read as (one source, name,
    // kind and band: radon's 1 km cells are one line), since step 3 made a feature's parts their own rows.
    // Since step 6 a stream's every way is a row: the totals the report and the sheet print are things found (entity
    // groups), not rows; evidence_rows keeps the rows.
    evidence_total: found, evidence_rows: evidence.length,
    evidence_lines: ((keys) => new Set(evidence.map((f) => keys.get(f.properties))).size)(lineKeys(evidence.map((f) => f.properties))),
    // One count of what was found, here and in evidence_total: things, not rows (a budget's link said 86 beside 83).
    shared: { at: now(), evidence: r.budget ? `the area budget's shapes, of ${found} features found; shapes simplified for display` : `the ${new Set(carried.map((f) => groups.get(f.properties.fid)?.id || f.properties.fid)).size} features behind the flags or on the site${evidence.some(onOldMap) ? ", and the past uses on old maps" : ""}, of ${found} found; shapes simplified for display` },
  };
  return {
    type: "FeatureCollection", tobler_run: run,
    features: feats.map((f) => ({ type: "Feature", properties: { ...pick(f.properties, KEEP_PROPS), ...(onOldMap(f) ? { details: pick(f.properties.details, ["map", "years", "map_tile"]) } : {}) }, geometry: simplifyGeometry(f.geometry, tol, f.properties.cut_box) })),
  };
}

// base64url for bytes, in the browser and in Node.
const toB64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64 = (s) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeRun(slim) {
  const bytes = new TextEncoder().encode(JSON.stringify(slim));
  return SHARE_PREFIX + toB64(await pipe(bytes, new CompressionStream("deflate-raw")));
}
export async function decodeRun(code) {
  const c = String(code || "").replace(/^#?(r=)?/, "");
  if (!c.startsWith(SHARE_PREFIX)) throw new Error("This link isn't a Tobler report link, or it's from a newer version.");
  // A link that was cut short or added to when copied fails here; the browser's own words for it ("Failed to fetch",
  // "extra bytes past end") don't say what happened, so say it plainly.
  let rec;
  try {
    const bytes = await pipe(fromB64(c.slice(SHARE_PREFIX.length)), new DecompressionStream("deflate-raw"));
    rec = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(`This link looks cut short or changed (${c.length.toLocaleString("en-GB")} characters after the #), so the analysis in it can't be read. Copy it again with Copy link, or open the report from the analysis card in Tobler.`);
  }
  if (!rec?.tobler_run?.flags) throw new Error("The link didn't hold a screening run.");
  return oneRowEach(rec);
}
// A check's features are one row per entity (tobler-run/3 on: the run resolved them), but a link doesn't carry entity
// ids (they'd lengthen it). So each row gets a local one when it's read, and the card never folds two of a check's rows
// into "2 parts" by name (Fable, step 5: two namesakes 2 km apart did). A /2 link is left as it was.
export function oneRowEach(rec) {
  const run = rec?.tobler_run;
  if (!run || !/^tobler-run\/([3-9]|\d\d)/.test(String(run.schema || ""))) return rec;
  for (const c of run.checks || []) (c.features || []).forEach((f, i) => { if (!f.entity) f.entity = `link:${c.id}#${i}`; });
  return rec;
}

// The link's # part for a run: simplify harder if it's too long to open, and say if it's long to paste.
export async function shareCode(record, opts = {}) {
  let code = "", tol = 0.0002;
  for (let i = 0; i < 5; i++, tol *= 5) {
    code = await encodeRun(slimRun(record, { ...opts, tol }));
    if (code.length <= MAX_LINK) break;
  }
  return { code, chars: code.length, long: code.length > LONG_LINK, tooLong: code.length > MAX_LINK };
}

// The sheet page's address for this report's: same run code, units kept, around the site first.
export function sheetLink(href) {
  const u = new URL(href);
  u.pathname = u.pathname.replace(/report(\.html)?$/, "sheet.html");
  if (!/sheet\.html$/.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, "/sheet.html");
  u.searchParams.set("kind", "around"); u.searchParams.delete("embed");
  return u.href;
}

// The map series page's address for a report's: same run code, units and project kept.
export function seriesLink(href) {
  const u = new URL(href);
  u.pathname = u.pathname.replace(/(report|sheet|video)(\.html)?$/, "series.html");
  if (!/series\.html$/.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, "/series.html");
  for (const k of ["kind", "topic", "voice", "embed"]) u.searchParams.delete(k);
  return u.href;
}

