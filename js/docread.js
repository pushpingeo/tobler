// Reading a document's text for the site and the proposal (13 Dec 2026; claude/pdf-drop-design-2026-12-13.md). The
// person is asked first; then the PDF's text (never the file) goes once, through tobler-api's /v1/read, to the model,
// which follows the document-reading skill (pushpingeo/tobler-skills). Nothing of the text is kept: the extract is.
// Code checks the extract against the text: every coordinate must be printed on the page the model cites, or it isn't
// used (invariant 3: the model copies numbers, never computes them; Tobler converts and measures).
// Invariant 7 (as reworded with Rob, 13 Dec 16:33): GIS files stay in the page; a document's text may go once to the
// model, with the person told first, and isn't stored or logged.
import { epsgFromWords } from "./fileimport.js";

// About 2.9 characters a token for these documents (tables of numbers cost more than prose: Lairg III's 205,500
// characters were 71,900 tokens, 13 Dec). 250,000 characters keeps a reading under Haiku 5.5's 100,000-token step.
export const READ_MAX_CHARS = 250_000;
export const READ_SKILL = "document-reading";

// The pages that fit, in order, and what was left out.
export function pagesToSend(pages, max = READ_MAX_CHARS) {
  const out = [];
  let n = 0;
  for (const p of pages) {
    const text = String(p.text || "").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!text) continue;
    if (n + text.length > max) break;
    out.push({ page: p.page, text });
    n += text.length;
  }
  const last = out.at(-1)?.page || 0;
  const skipped = pages.filter((p) => p.page > last && String(p.text || "").trim()).length;
  return { pages: out, chars: n, skipped, last };
}

// A rough token count for the consent line.
export const tokensFor = (chars) => Math.round(chars / 2.9 / 1000) * 1000;

// The JSON block in the model's reply, and the sentence before it.
export function parseReply(text) {
  const t = String(text || "");
  const m = t.match(/```(?:json)?\s*([\s\S]*?)```/) || t.match(/(\{[\s\S]*\})\s*$/);
  if (!m) throw new Error("The reading came back without its list.");
  let data;
  try { data = JSON.parse(m[1]); } catch { throw new Error("The reading's list couldn't be read."); }
  const summary = t.slice(0, t.indexOf(m[0])).trim().replace(/\s+/g, " ").slice(0, 600);
  return { summary, data };
}

// Is this number printed on that page? Digits only, so "263,380" and "263 380" match "263380"; a number must stand on
// its own (not inside a longer one).
const digits = (s) => String(s ?? "").replace(/[^\d.\-]/g, "");
export function onPage(value, pageText) {
  const v = digits(value).replace(/^-/, "");
  if (!v || v.replace(/\D/g, "").length < 2) return false;
  // A thousands separator may sit between digit groups ("263,380", "263 380"); nothing else may, so columns of a
  // table aren't run together.
  const [int, frac] = v.split(".");
  const groups = [];
  for (let i = int.length; i > 0; i -= 3) groups.unshift(int.slice(Math.max(0, i - 3), i));
  const pat = groups.join("[,\u00a0\u2009 ]?") + (frac ? `\\.${frac}` : "");
  return new RegExp(`(^|[^\\d.])${pat}(?![\\d])`).test(String(pageText || ""));
}

// Each proposal coordinate checked against its page: { points: [...kept], dropped: [{ label, why }] }.
export function checkCoordinates(data, pages) {
  const c = data?.coordinates;
  const pts = Array.isArray(c?.points) ? c.points.slice(0, 200) : [];
  const page = (n) => pages.find((p) => p.page === n)?.text || "";
  const kept = [], dropped = [];
  for (const p of pts) {
    const n = +p.page || +c.page;
    const both = (t) => onPage(p.a, t) && onPage(p.b, t);
    if (both(page(n))) { kept.push({ label: String(p.label ?? "").slice(0, 40), a: digits(p.a), b: digits(p.b), page: n }); continue; }
    // A document's printed page numbers aren't the PDF's (Lairg III's Table 4.1 is printed page 9, PDF page 15): the
    // pair is looked for on every page, and kept only where both numbers are printed on one page.
    const hits = pages.filter((q) => both(q.text));
    if (hits.length === 1) kept.push({ label: String(p.label ?? "").slice(0, 40), a: digits(p.a), b: digits(p.b), page: hits[0].page, page_cited: n || null });
    else dropped.push({ label: p.label, why: hits.length ? `printed on ${hits.length} pages, so it's not clear which` : "not printed in the document as given" });
  }
  return { points: kept, dropped };
}

// The coordinate system, decided in code from the document's words and the numbers: an EPSG code Tobler's file reader
// knows, or null with why (the person then finds or draws the site). A named system is used only where the numbers
// fit it (14 Dec, F91: "WGS84 UTM Zone 30N" was read as plain WGS 84, and metres went in as degrees). UTM and MGA
// zones are read by the file reader's own word reader (js/fileimport.js epsgFromWords), before any bare datum word.
const DEGREES = [-180, 180, -90, 90];
const UTM_LIKE = [0, 1_000_000, 0, 10_000_000]; // UTM and MGA eastings and northings, both hemispheres (false northing)
const RANGES = { 4326: DEGREES, 27700: [0, 700_000, 0, 1_300_000], 2157: [0, 1_000_000, 0, 1_000_000], 29903: [0, 1_000_000, 0, 1_000_000] };
const utmLike = (c) => (c > 32600 && c <= 32760) || (c >= 25828 && c <= 25838) || (c >= 23028 && c <= 23038) || (c >= 26901 && c <= 26923) || (c >= 28348 && c <= 28358) || (c >= 7846 && c <= 7859);
export function crsFor(data, points) {
  const written = String(data?.coordinates?.system_as_written || "");
  const w = `${written} ${(data?.coordinates?.axis_words || []).join(" ")}`.toLowerCase();
  const nums = points.map((p) => [+p.a, +p.b]);
  const swapped = /^(northing|y|lat)/i.test(String(data?.coordinates?.axis_words?.[0] || ""));
  const xy = swapped ? nums.map(([a, b]) => [b, a]) : nums;
  const inRange = ([x0, x1, y0, y1]) => xy.every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const asWritten = written.trim() || w.trim();
  let code = null, why = null;
  const words = epsgFromWords(w);
  if (words) ({ code = null, why = null } = words);
  else if (/irish transverse|\bitm\b|irenet95/.test(w)) code = 2157;
  else if (/irish grid|tm65/.test(w)) code = 29903;
  else if (/british national grid|\bbng\b|osgb|ordnance survey|national grid reference/.test(w)) code = 27700;
  else if (/wgs ?84|latitude|longitude|decimal degrees/.test(w)) code = 4326;
  if (why) return { code: null, how: null, why: `The document ${why} ("${asWritten}"), so the coordinates can't be placed without guessing`, swapped };
  if (code) {
    const range = RANGES[code] || (utmLike(code) ? UTM_LIKE : null);
    // A projected grid whose numbers all look like degrees is as wrong as degrees that are metres.
    const looksDegrees = range && range !== DEGREES && xy.length && inRange(DEGREES);
    if (range && (!inRange(range) || looksDegrees)) {
      return { code: null, how: null, why: `The document names ${asWritten}, but the numbers aren't ${code === 4326 ? "longitudes and latitudes" : "eastings and northings in it"}, so they can't be placed without guessing`, swapped };
    }
    return { code, how: `named in the document ("${asWritten}")`, swapped };
  }
  // Six-figure eastings and northings in Great Britain's range, from a document that names none: British National
  // Grid is the only grid that fits; said as a guess.
  if (/easting|northing/.test(w) && inRange(RANGES[27700]) && xy.every(([x, y]) => x >= 1000 && y >= 1000)) return { code: 27700, how: "not named in the document; British National Grid assumed from the six-figure eastings and northings", swapped };
  return { code: null, how: null, why: null, swapped };
}

// The points as a GeoJSON file the site-file reader takes, in the document's own coordinates (js/fileimport.js does
// the rest: the datum transformation from the registry, by where they are).
export function pointsFile(data, points, docName) {
  const { code, how, swapped } = crsFor(data, points);
  const named = code && /^named/.test(how || ""); // a guess is left to the file reader, which says it guessed
  const table = String(data?.coordinates?.table || "").slice(0, 80);
  const gj = {
    type: "FeatureCollection",
    ...(named ? { crs: { type: "name", properties: { name: `urn:ogc:def:crs:EPSG::${code}` } } } : {}),
    features: points.map((p) => ({ type: "Feature", properties: { name: `${/^\d+$/.test(p.label) ? `${(data?.proposal?.unit_word?.replace(/s$/, "") || "point").replace(/^./, (c) => c.toUpperCase())} ` : ""}${p.label}`.trim(), page: p.page, ...(table ? { table } : {}) },
      geometry: { type: "Point", coordinates: swapped ? [+p.b, +p.a] : [+p.a, +p.b] } })),
  };
  const stem = String(docName || "document").replace(/\.pdf$/i, "");
  return { name: `${stem} (${table || `page ${points[0]?.page}`}).geojson`, bytes: new TextEncoder().encode(JSON.stringify(gj)) };
}

// The person's words for the screen, from what the document says is proposed (read by js/assetwords.js like anything
// the person types, since they chose to use it). Every figure is as printed, with its page.
export function proposalWords(data, docName) {
  const p = data?.proposal || {};
  const bits = [];
  if (p.units) bits.push(`${p.units} ${p.unit_word || "units"}`);
  if (p.tip_height_m) bits.push(`${p.tip_height_m} m to blade tip`);
  if (p.capacity_as_written || p.capacity_mw) bits.push(p.capacity_as_written || `${p.capacity_mw} MW`);
  const pages = Array.isArray(p.pages) && p.pages.length ? ` (${docName}, page${p.pages.length > 1 ? "s" : ""} ${p.pages.slice(0, 4).join(", ")})` : ` (${docName})`;
  return p.asset ? `${p.asset}${bits.length ? `: ${bits.join(", ")}` : ""}${pages}` : null;
}

// One reading through tobler-api. fetchFn and the URL are the caller's (the page's config); ownKey as for the analyst.
export async function readDocument({ name, pages }, { proxyUrl, ownKey = null, fetchFn = fetch, timeoutMs = 180000 } = {}) {
  const sk = await fetchFn(`${proxyUrl.replace(/\/$/, "")}/skills`).then((r) => r.json()).then((m) => m?.skills?.find((s) => s.name === READ_SKILL)).catch(() => null);
  if (!sk?.version) throw new Error("Tobler's reading method didn't load. Reload the page and try again.");
  const res = await fetchFn(`${proxyUrl.replace(/\/$/, "")}/v1/read`, {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ skill: { name: sk.name, version: sk.version }, document: { name, pages }, ...(ownKey ? { own_key: ownKey } : {}) }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.message || j.error?.message || `The reading failed (${res.status}).`); e.status = res.status; e.code = j.code; throw e; }
  const text = (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  return { ...parseReply(text), usage: j.usage || null, skill: `${sk.name}@${sk.version}` };
}
