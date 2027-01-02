// From a figure and a click to a site (V1, 25 Dec 2026): the outline read off the page (js/figuretrace.js) taken to the ground by
// the figure's fit (js/figurefit.js), the refusal rule asked (js/figurerule.js), and the outline made a place the way a site
// file's is (js/fileimport.js). A wrong outline handed over as certain is the one thing that must not happen, so every doubt here is
// said, in words, and the person decides (Rob, 25 Dec, by card). Only the outline is kept, with how it was made; never the figure (invariant 7). No DOM, no model.
import { lonLatOf, overFrame, pixelsOf, turned } from "./figurefit.js";
import { fittedScale, settle } from "./figureplace.js";
import { judged, MOST_FAILED, passMark } from "./figurerule.js";
import { PAGE_DPI } from "./figureread.js";
import { simpler, walk } from "./planeshapes.js";
import { placesFromFile } from "./fileimport.js";
import { areaKm2, distanceKm } from "./measure.js";
import { M_PER, dist, kmMetric, areaMetric } from "./units.js";
import { TRACE_VERSION } from "./figuretrace.js";
import { RULE_VERSION } from "./figurerule.js";

export const SHEETS_MM = { A4: 297, A3: 420, A2: 594, A1: 841, A0: 1189 }; // the long side
const INCH_MM = 25.4, SCREEN_DPI = 96;
export const ON_THE_MATCHED_MAP = 0.5; // share of the outline that must lie on the part of the page that was matched: most of it. A line on another map has next to none

// Dots per inch: of the paper size said, else the page's own (a PDF), else unknown (a screenshot).
export const dpiOf = ({ size: [w, h], dpi = null, sheet = null }) => (SHEETS_MM[sheet] ? Math.max(w, h) / (SHEETS_MM[sheet] / INCH_MM) : dpi);
// Is there enough to say how big a pixel is? barPx: the bar's length on the page, found or clicked.
export const pixelSize = ({ scale = null, dpi = null, bar_m = null, barPx = null }) => (bar_m && barPx ? bar_m / barPx : scale && dpi ? (scale * INCH_MM) / 1000 / dpi : null);

// The refusal rule needs the figure's scale, for its pass mark. Where nothing says it (a screenshot with a scale bar), a
// pixel is taken as a screen's when deciding, which asks for the most, and as a printed page's when saying how good the
// position is, which claims the least.
export function verdict(record, settled, { dpi, scale }) {
  const known = fittedScale(record, { dpi, scale });
  if (known) return { ...settled, scale: known };
  const at = (d) => (record.fit[0] * d * 1000) / INCH_MM, v = judged({ ...record.evidence, spread_m: settled.spread_m }, at(SCREEN_DPI));
  return { ...settled, ...v, scale: null, claimed_m: settled.spread_m == null ? null : passMark(at(PAGE_DPI)) + 2 * settled.spread_m };
}

// Two readings of a pixel's size that can't both be right: { bar, printed, times } where the bar and the printed scale differ by more
// than the search looks either side (js/figurefit.js TOL is wider; a screenshot of part of a sheet is out by a few in a hundred).
export const SCALES_DIFFER = 0.08;
export function scalesDiffer({ scale = null, dpi = null, bar_m = null, barPx = null }) {
  const printed = pixelSize({ scale, dpi }), bar = pixelSize({ bar_m, barPx });
  return printed && bar && Math.abs(bar / printed - 1) > SCALES_DIFFER ? { bar, printed, times: bar / printed } : null;
}
// A bar's length typed as a bare number: { m, unit, sure }. The printed scale settles the unit where there is one. Without it a small
// number could be metres or kilometres, so it's asked (sure: false); 50 and over is metres.
export function bareLength(n, { scale = null, dpi = null, barPx = null } = {}) {
  const printed = pixelSize({ scale, dpi });
  if (printed && barPx) { const fits = ["m", "km", "ft", "mi"].map((u) => [u, M_PER[u]]).map(([unit, k]) => ({ unit, m: n * k, off: Math.abs((n * k) / barPx / printed - 1) })).sort((a, b) => a.off - b.off)[0]; if (fits.off < 0.25) return { m: fits.m, unit: fits.unit, sure: true }; }
  return { m: n, unit: "m", sure: n >= 50 };
}

// The figure put on the map before any line is read (Rob, 25 Dec: the map first): { ok, why, corners, claimed_m, looked_m, … }. Judged over the
// whole of the map that was matched. corners: the given picture's own, top left first and clockwise, for drawing it; null when it isn't
// offered: nothing fitted, too many tests failed, or nothing says how good it is (a site from it would be held to 2 m, js/relation.js).
// looked_m: how far from the starting place the middle of the map was looked for; null when the map lines were never read (an outage isn't a look).
export async function figureOnGround({ record, dpi = null, scale = null, size }) {
  if (!record.fit) return { ok: false, why: [record.refused || "the figure couldn't be matched to the map"], corners: null, looked_m: (record.evidence?.osm && record.evidence.reach_m) || null };
  const s0 = fittedScale(record, { dpi, scale }), v = verdict(record, await settle(record, { pts: overFrame(record), scale: s0 }), { dpi, scale }), [w, h] = size, offered = v.accept || (v.spread_m != null && v.failed.length <= MOST_FAILED);
  return { ok: v.accept, why: v.why, failed: v.failed, looked_m: record.evidence.reach_m ?? null, corners: offered && lonLatOf(record, turned(record, [[-0.5, -0.5], [w - 0.5, -0.5], [w - 0.5, h - 0.5], [-0.5, h - 0.5]])) || null, claimed_m: v.claimed_m && Math.ceil(v.claimed_m), spread_m: v.spread_m, evidence: v.evidence, m_per_px: record.fit[0] };
}
// What to check when a placing is in doubt or wasn't offered (F170; Rob's words, 28 Dec, by card): { doubt, refused }. The distance is the
// one that was looked for this figure.
export function whatToCheck({ looked_m = null, why = [], failed = null } = {}) {
  const within = looked_m ? `within about ${dist(looked_m / 1000)} of the middle of the plan's map` : "on the plan's map, or close to it";
  return {
    doubt: `Not in the right place? Check the scale, and that your place is ${within}.${looked_m ? " That's as far as Tobler looked." : ""}`,
    refused: failed ? `It couldn't be put on the map: ${failed.length > MOST_FAILED ? "nowhere near that place clearly fits" : why.join("; ")}. Check:\n• the scale. For a bar, give its full length, with any part left of zero.\n• the place. It should be ${within}.`
      : `It couldn't be put on the map: ${why.join("; ")}. Check the place and the scale, or try a plan with more roads or streams on it.${looked_m ? ` Your place should be ${within}: that's as far as Tobler looked.` : ""}`,
  };
}
export const pixelAt = (record, lonlat) => pixelsOf(record, [lonlat])[0];

// What a reading has to offer: { polygon, doubts: [words] }, or null. A site the reader is sure of has no doubts, unless a real length of the
// clicked line isn't part of it (an access road drawn as one band: Mount Owen, 25 Dec). What a refusal had in hand is offered with its reason,
// unless most of the line isn't in it: that's a scrap of the line, not a site (F169, 28 Dec; every such outline on the development figures was wrong).
export const LEFT_OUT = 0.03; // share of the clicked line outside the outline before it's said
export const MOST_LEFT_OUT = 0.5; // over this nothing is offered
export function offerOf(trace) {
  const polygon = trace?.polygon || trace?.would, doubts = [], left = trace?.evidence?.leads_nowhere_share || 0;
  if (!polygon?.length || left > MOST_LEFT_OUT) return null;
  if (trace.outcome !== "site") doubts.push(trace.why);
  if (left > LEFT_OUT) doubts.push(`${Math.round(100 * left)}% of the line you clicked isn't in this outline: it could be an access road, or a part that didn't close`);
  return { polygon, doubts };
}

// Why a reading has nothing to offer, in words.
export const whyNoOffer = (trace) => trace?.why || "most of that line isn't part of a closed shape";

// What the person is asked about before an outline is a site: what the tracer wasn't sure of, and what siteOnGround refused on this
// outline (a line on the page's other map, above all), but for what they've already said yes to with the placing. The cold read
// before v5 found the second half unread: such a line was "Got it", with nothing said.
export function outlineDoubts(offer, ground = null, placing = []) {
  const said = offer?.doubts || [];
  return [...said, ...(ground?.why || []).filter((w) => !said.includes(w) && !placing.includes(w))];
}

// A piece too small to have been drawn (F190: Harestonhill's plan read as "7.3 ha and 0 m²"): under four pixels of the picture, beside a
// piece that isn't. Left out of the site, and said in how it was made. Parcels, however small, are drawn with a line wider than that.
const SPECK_PX2 = 4, ringPx2 = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;
const withoutSpecks = (polygon) => { const big = polygon.filter((p) => ringPx2(p[0]) >= SPECK_PX2); return big.length ? big : polygon; };
// siteOnGround({ record, trace, dpi, scale }) → { ok, why: [words], geometry, claimed_m, area_km2, m_per_px, … }.
export async function siteOnGround({ record, trace, dpi = null, scale = null }) {
  const offer = offerOf(trace);
  if (!offer) return { ok: false, why: [whyNoOffer(trace)] };
  if (!record.fit) return { ok: false, why: [record.refused || "the figure couldn't be matched to the map"] };
  const drawn = withoutSpecks(offer.polygon), specks = offer.polygon.length - drawn.length;
  const shape = withoutSpecks(simpler(drawn, 0.25)), pts = turned(record, walk(drawn, 25)), step = Math.max(1, Math.floor(pts.length / 400)), some = pts.filter((_, i) => i % step === 0);
  const s0 = fittedScale(record, { dpi, scale }), v = verdict(record, await settle(record, { pts: some, scale: s0 }), { dpi, scale }), why = [...v.why, ...(trace.outcome === "site" ? [] : [trace.why])];
  const [x0, y0, x1, y1] = record.frame, on = pts.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1).length / pts.length;
  if (on < ON_THE_MATCHED_MAP) why.push("the line you clicked isn't on the map that was matched: the page may hold more than one");
  const coordinates = shape.map((p) => p.map((r) => lonLatOf(record, turned(record, r)))), geometry = coordinates.length === 1 ? { type: "Polygon", coordinates: coordinates[0] } : { type: "MultiPolygon", coordinates };
  const cut = shape.flatMap((p) => p.slice(1)).map((r) => ({ type: "Polygon", coordinates: [lonLatOf(record, turned(record, r))] }));
  return { ok: !why.length, why, doubts: offer.doubts, ...(specks ? { specks } : {}), geometry, claimed_m: v.claimed_m && Math.ceil(v.claimed_m), scale: v.scale, spread_m: v.spread_m, evidence: v.evidence, on_matched_map: on, area_km2: areaKm2(geometry), cut_out_km2: cut.reduce((s, g) => s + areaKm2(g), 0), m_per_px: record.fit[0], from_start_km: distanceKm(record.start, coordinates[0][0][0]) };
}

const accepting = (a) => (a?.placing?.length || a?.outline?.length ? { accepted_by_the_person: { ...(a.placing?.length ? { placing: a.placing } : {}), ...(a.outline?.length ? { outline: a.outline } : {}) } } : {});
// Where a site drawn by hand over a placed figure came from: drawn, and no better than the figure under it.
// copied: what the model copied off the figure and what became of it (js/figurecopy.js recordOf), when the person asked for that.
export function drawnOver({ file, page = null, record, ground, accepted = null, copied = null, at = new Date().toISOString() }) {
  const e = record.evidence, osm = e.osm || {}, m = ground.claimed_m;
  return { method: "drawn", at, crs: { name: "WGS 84", how: `drawn by hand over ${file ? `the figure ${file}` : "a pasted picture"}${page ? `, page ${page}` : ""}, which was placed by matching it to OpenStreetMap's roads and water, good to about ${m} m`, accuracy_m: m },
    figure: { trial: true, versions: { fit: record.version, rule: RULE_VERSION }, read_from: "drawn by hand over it", ...accepting(accepted), ...(copied ? { copied } : {}), matched_to: { name: osm.name, release: osm.release, market: osm.market, licence: osm.licence, data_as_of: osm.data_as_of }, accuracy_m: m, rotation_deg: e.rotation_deg } };
}

// What the person must be told of how the line was read, in plain words. said: the tracer's. ground: siteOnGround's, when placed.
export function saidOf({ said, polygon, would }, ground = null) {
  polygon ||= would;
  if (!said || !polygon) return [];
  const out = [], len = (px) => (ground ? kmMetric((px * ground.m_per_px) / 1000) : null), share = (px) => { const n = (100 * px) / Math.max(1, polygon.flat().reduce((s, r) => s + walkLength(r), 0)); return n < 1 ? "under 1%" : `${Math.round(n)}%`; };
  const pieces = said.pieces - (ground?.specks || 0);
  if (pieces > 1) out.push(`${pieces} separate pieces drawn with the same line`);
  if (said.cut_out) out.push(`${said.cut_out} area${said.cut_out > 1 ? "s" : ""} inside it cut out${ground?.cut_out_km2 > 0 ? ` (${areaMetric(ground.cut_out_km2)})` : ""}`);
  if (!share(said.joined_hidden_px + said.joined_seen_px).startsWith("under")) out.push(`${share(said.joined_hidden_px + said.joined_seen_px)} of the line${ground ? ` (${len(said.joined_hidden_px + said.joined_seen_px)})` : ""} was hidden under other drawing and joined across`);
  if (said.same_line_left_out) out.push(`${said.same_line_left_out} other shape${said.same_line_left_out > 1 ? "s" : ""} in the same line left out`);
  return out;
}
const walkLength = (r) => { let s = 0; for (let i = 1; i < r.length; i++) s += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return s; };

// The outline as a place: { feature, origin, name }, through the site file's own maker, so holes, corners and roles are dealt
// with (and said) in one place. The record of how it was made goes with it; the figure doesn't.
// accepted: what the person said yes to that code wasn't sure of ({ placing: [words], outline: [words] }), kept with the site.
export function figurePlace({ file, page = null, name = null, record, trace, ground, accepted = null, copied = null }) {
  const label = name || String(file || "Map figure").replace(/\.[a-z0-9]+$/i, ""), how = `placed by matching the figure to OpenStreetMap's roads and water, good to about ${ground.claimed_m} m (WGS 84)`;
  const [built] = placesFromFile({ name: file || "a pasted picture", features: [{ fid: "F1", label, kind: "polygon", geometry: ground.geometry, layer: "Outline read from the figure" }],
    layers: [{ name: "Outline read from the figure", crs: { name: "WGS 84", how }, document: { file, page, accuracy_m: ground.claimed_m, derived: "traced from the figure, not an official boundary" } }] }, { fids: "all", combine: "parts", name: label });
  const e = record.evidence, osm = e.osm || {};
  if (ground.specks) built.origin.steps = [...(built.origin.steps || []), `left out ${ground.specks > 1 ? `${ground.specks} specks` : "a speck"} too small to have been drawn`];
  built.origin.figure = { trial: true, versions: { fit: record.version, rule: RULE_VERSION, trace: TRACE_VERSION }, read_from: trace.route === "vectors" ? "the PDF's own lines" : "the picture", said: trace.said, ...accepting(accepted), ...(copied ? { copied } : {}), matched_to: { name: osm.name, release: osm.release, market: osm.market, licence: osm.licence, data_as_of: osm.data_as_of },
    accuracy_m: ground.claimed_m, scale: ground.scale && Math.round(ground.scale), rotation_deg: e.rotation_deg };
  built.origin.role_why = `the outline read from ${file ? `the figure ${file}` : "the picture you pasted"}`;
  return built;
}

// What happened, as lines to copy: for telling Tobler what a figure did. No picture, and no coordinates but any the person typed as the place.
export function detailLines({ kind, size, dpi, turn, click, printed, copied = null, trace, record, ground, ms, agent }) {
  const n = (v, d = 2) => (typeof v === "number" ? +v.toFixed(d) : v), j = (o) => JSON.stringify(o, (_, v) => (typeof v === "number" ? n(v, 3) : v));
  const e = record?.evidence;
  return [`Tobler figure trial (trace ${TRACE_VERSION}, rule ${RULE_VERSION})`, `${kind}, ${size?.join(" × ")} pixels${dpi ? `, ${Math.round(dpi)} dots an inch` : ""}${turn ? `, turned ${turn * 90}°` : ""}${click ? `, clicked at pixel ${click.map((v) => n(v, 1)).join(", ")}` : ""}`, `given: ${j(printed)}`, copied ? `copied by the AI: ${j(copied)}` : "",
    trace ? `line: ${trace.outcome}${trace.why ? ` (${trace.why})` : ""}, by ${trace.route || "neither route"}, ${n((trace.took_ms || 0) / 1000, 1)} s; ${j({ ...trace.evidence, said: trace.said })}` : "line: not clicked",
    record ? `placing: ${record.refused ? `refused (${record.refused})` : ground?.ok ? `accepted, good to about ${ground.claimed_m} m` : `refused (${(ground?.why || []).join("; ")})`}${ms ? `, ${n(ms / 1000, 1)} s` : ""}` : "placing: not tried",
    ...(e ? [`match: ${j({ scale_from: e.scale_from, m0: e.m0, fitted: record.fit?.[0], rotation: e.rotation_deg, lines: e.lines, reach_m: e.reach_m, second_try: e.second_try, rule: ground?.evidence, spread_m: ground?.spread_m, on_matched_map: ground?.on_matched_map, memory_mb: e.memory_mb, took_ms: record.took_ms })}`] : []), agent || ""].filter(Boolean);
}
