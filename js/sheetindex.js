// Which Ordnance Survey map sheets the National Library of Scotland holds over a site, and which of them Tobler's old-maps
// check has read (V7, 23 Dec 2026; design: claude/old-map-sheets-design-2026-12-23.md). Looked up when the report opens, on the
// preview only until the library answers, and kept nowhere: no run reads it, no answer depends on it and the model never sees it.
//
// A sheet is matched to an edition by its own id. The library publishes an index of each seamless layer, and the lab read
// its tiles from those layers, so a sheet in a layer's index is one that edition's tiles show (inferred from the layers'
// names, not confirmed by the library; and a layer can have a hole where its index lists a sheet, as at Birkenhead, so a sheet
// counts as read only where the check read every square of the area). Years can't do it: at one site the seamless 25-inch layer holds an 1872 sheet.
// Being in it isn't being read: that's the check's maps_read (js/oldmaps.js readingOf). A picture isn't a reading either.
//
// The index's outlines come in WGS 84 from its own server and are used for one thing, whether a sheet covers part of the
// site; a sheet edge running along the site's edge can fall either way.
import * as turf from "./vendor/turf.js";
import { readingOf } from "./oldmaps.js";

export const INDEX_URL = "https://geoserver.nls.uk/geoserver/wfs";
// The scales, largest view first; layer: every sheet of the scale; read: the seamless layers the lab's sources were read from.
export const SCALES = [
  { id: "six-inch", label: "Six-inch", layer: "OS_6inch_all_find", read: [{ layer: "Six_Inch_GB_WFS", sources: ["os_six_inch_2nd_labels"] }] },
  { id: "25-inch", label: "25-inch", layer: "OS_25inch_all_find", read: [{ layer: "OS_25_Inch_Eng_Wal_Scot_WFS", sources: ["nls_25_inch_1892_1914", "nls_25_inch_england_wales"], of: { nls_25_inch_1892_1914: /^Scotland/i, nls_25_inch_england_wales: /^England/i } }] },
  { id: "2500", label: "1:2,500", layer: "OS_National_Grid_all_find_2500", read: [{ layer: "National_Grid_WFS_2500", sources: ["nls_2500_national_grid_1944_1966"] }, { layer: "National_Grid_WFS_2500_B", sources: ["nls_2500_national_grid_B_1951_1973"] }] },
  { id: "1250", label: "1:1,250", layer: "OS_National_Grid_all_find_1250", read: [] },
];
export const LIMIT = 500, TIMEOUT_MS = 15000;

const askUrl = (layer, bbox) => `${INDEX_URL}?${new URLSearchParams({ service: "WFS", version: "2.0.0", request: "GetFeature", typeNames: `nls:${layer}`, outputFormat: "application/json", srsName: "EPSG:4326", count: String(LIMIT), bbox: `${bbox.join(",")},EPSG:4326` })}`;
async function ask(layer, site, bbox, fetchFn) {
  const r = await fetchFn(askUrl(layer, bbox), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`the index answered ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j?.features)) throw new Error("the index's answer couldn't be read");
  // The box narrows the question; the sheet's own outline answers it.
  const over = j.features.filter((f) => f.geometry && turf.booleanIntersects(f, site)).map((f) => f.properties || {});
  return { over, overfull: (Number(j.numberMatched) || 0) > j.features.length };
}

const clean = (t) => String(t || "").split("<")[0].replace(/[\s,]+$/, "").trim();
const words = (t, re) => clean(re.exec(String(t || "").replace(/<a [^>]*>|<\/a>/g, "|").split("|")[0])?.[1] || "");
const years = (t) => (String(t).match(/\b1[789]\d\d\b/g) || []).map(Number);
// One index record as a sheet: its name, edition, when it was surveyed and published (the library's own words), its page.
export function sheetOf(p = {}, scale) {
  const raw = clean(p.SHEET) || clean(p.DATES), grid = scale === "2500" || scale === "1250";
  const edition = String(p.EDITION || "").replace(/\/\*?$/, "").trim();
  const surveyed = words(p.DATES, /(?:Surveyed \/ Revised|Surveyed|Revised):\s*([^<]*)/i), published = words(p.DATES, /(?:Published|Copyright):\s*([^<]*)/i).replace(/\s*\((later printing|in copyright|no copy in nls)\)?.*$/i, "");
  const url = /^https:\/\/maps\.nls\.uk\//.test(p.IMAGEURL || "") ? p.IMAGEURL : null;
  return { ids: p.IMAGE ? [String(p.IMAGE)] : [], scale, name: grid ? raw.replace(/\s*-\s*[A-Z/*]+$/, "") : raw.replace(/ [Ss]heet /, " ").replace(/, (?=[IVXLCn\d])/, " "), edition, series: String(p.SERIES || ""),
    surveyed: surveyed.replace(/^ca\. /, "about "), year: years(surveyed)[0] || years(p.YEAR || published)[0] || null, published: published ? [published.replace(/^ca\. /, "about ")] : [],
    url, why_no_link: url ? null : p.IN_NLS === "N" ? "no copy in the library" : /in copyright/i.test(p.DATES || "") ? "in copyright" : "no page" };
}
// Two printings of one survey of one sheet are one sheet: the one the seamless layer shows leads, else the first with a page.
export function mergePrintings(sheets, leads = new Set()) {
  const by = new Map();
  for (const s of sheets) {
    const k = [s.scale, s.name, s.edition, s.surveyed || s.published[0]].join("|").toLowerCase(), was = by.get(k);
    if (!was) { by.set(k, { ...s }); continue; }
    const lead = s.ids.some((i) => leads.has(i)) || (!was.url && s.url);
    by.set(k, { ...was, ids: [...new Set([...was.ids, ...s.ids])], published: [...new Set([...was.published, ...s.published])], ...(lead ? { url: s.url || was.url, why_no_link: s.url || was.url ? null : was.why_no_link } : {}) });
  }
  return [...by.values()];
}

// How a sheet was read, from the check's maps_read. status: "read", "some_kinds", "part" (some of the area's squares weren't
// read or hold no map; the lab counts squares, not sheets, so which sheets were read can't be said) or "not_read"; "unknown" when it can't be told.
export function statusOf(source, mapsRead) {
  if (!mapsRead) return { status: "unknown" };
  const m = source && mapsRead.find((x) => x.source === source);
  if (!m) return { status: "not_read" };
  const r = readingOf(m);
  return { status: r.read === "none" ? "not_read" : r.read === "part" || m.tiles_no_map ? "part" : r.not_for.length ? "some_kinds" : "read", not_for: r.not_for };
}

// Every sheet over the site. mapsRead: the check's maps_read, null when the run doesn't say. Returns { sheets, failed: [scale
// labels whose index didn't answer], overfull: [scale labels with more sheets than one answer holds] }. Never throws.
export async function sheetsOver(site, mapsRead, { fetchFn = globalThis.fetch } = {}) {
  const bbox = turf.bbox(site).map((v) => Math.round(v * 1e6) / 1e6);
  if (bbox[0] === bbox[2]) { bbox[0] -= 1e-5; bbox[2] += 1e-5; } if (bbox[1] === bbox[3]) { bbox[1] -= 1e-5; bbox[3] += 1e-5; }
  const failed = [], overfull = [];
  const sheets = (await Promise.all(SCALES.map(async (sc) => {
    // A seamless layer is asked for only where the check says one of its sources was read here.
    const want = sc.read.filter((x) => x.sources.some((s) => mapsRead?.some((m) => m.source === s)));
    const [all, ...seam] = await Promise.allSettled([ask(sc.layer, site, bbox, fetchFn), ...want.map((x) => ask(x.layer, site, bbox, fetchFn))]);
    if (all.status === "rejected") { failed.push(sc); return []; }
    if (all.value.overfull) overfull.push(sc);
    const sourceOf = new Map(); let lost = false;
    seam.forEach((s, i) => { if (s.status === "rejected" || s.value.overfull) { lost = true; return; }
      for (const p of s.value.over) sourceOf.set(String(p.IMAGE), want[i].sources.find((x) => !want[i].of || want[i].of[x].test(p.SERIES || "")) || null); });
    return mergePrintings(all.value.over.map((p) => sheetOf(p, sc.id)), new Set(sourceOf.keys())).map((s) => {
      const source = s.ids.map((i) => sourceOf.get(i)).find(Boolean) || null;
      return { ...s, source, ...(lost && !source ? { status: "unknown" } : statusOf(source, mapsRead)) };
    });
  }))).flat();
  const inOrder = (xs) => SCALES.filter((s) => xs.includes(s)).map((s) => s.label);
  return { sheets, failed: inOrder(failed), overfull: inOrder(overfull) };
}

// The table's rows: one for each scale, edition and reading, oldest first within a scale. A county series' later editions
// have no number of their own, so sheets surveyed within two years of each other are one row.
const ORDINAL = { 1: "first edition", "1A": "first edition", 2: "second edition" };
export function sheetRows(sheets) {
  const rows = [];
  for (const sc of SCALES) {
    const mine = sheets.filter((s) => s.scale === sc.id).sort((a, b) => (a.year || 9999) - (b.year || 9999) || (years(a.published[0])[0] || 9999) - (years(b.published[0])[0] || 9999) || (a.name < b.name ? -1 : 1)), here = [];
    for (const s of mine) {
      const label = ORDINAL[s.edition] || (sc.id === "2500" || sc.id === "1250" ? `edition ${s.edition || "not given"}` : "later edition");
      const row = here.findLast((r) => r.label === label && r.status === s.status && (label !== "later edition" || (s.year && r.last && s.year - r.last <= 2)));
      if (row) { row.sheets.push(s); row.last = s.year || row.last; } else here.push({ scale: sc.label, label, status: s.status, last: s.year, sheets: [s] });
    }
    rows.push(...here);
  }
  return rows.map(({ last, ...r }) => { const ys = r.sheets.flatMap((s) => years(s.surveyed)), a = ys.length ? Math.min(...ys) : null, b = ys.length ? Math.max(...ys) : null; return { ...r, surveyed: a == null ? "not given" : a === b ? String(a) : `${a} to ${b}` }; });
}
export const STATUS_WORDS = { read: "Read", some_kinds: "Read, but not for every kind of past use", part: "Can't say: only part of this area was read", not_read: "Not read", unknown: "Not checked" };

const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
// The sentence under the old maps. An index that didn't answer is "not checked", never "none".
export function sheetSentence({ sheets, failed, overfull }) {
  if (failed.length === SCALES.length) return "Which map sheets exist here wasn't checked: the library's index didn't answer.";
  const n = (s) => sheets.filter((x) => x.status === s).length, many = (k, w) => `${k} ${k === 1 ? w[0] : w[1]}`, out = [];
  if (!sheets.length) out.push(`The library's index lists no Ordnance Survey sheet over this site at the scales that answered.`);
  else {
    const how = [[n("read"), "for every kind of past use"], [n("some_kinds"), "for only some kinds of past use"]].filter(([k]) => k), got = n("read") + n("some_kinds"), part = n("part");
    out.push(`The library lists ${overfull.length ? "at least " : ""}${many(sheets.length, ["map sheet", "map sheets"])} over this site.`);
    if (n("unknown") === sheets.length) out.push("This study doesn't say which were read.");
    else { out.push(got ? `${got === sheets.length ? "All were read" : `${got} ${got === 1 ? "was" : "were"} read`}${how.length === 1 ? `, ${got === 1 ? "" : "each "}${how[0][1]}` : `: ${andList(how.map(([k, w]) => `${k} ${w}`))}`}.` : part ? "" : "None of them has been read."); if (part) out.push(`${part} ${got ? "more " : ""}may have been: only part of this area was read on ${part === 1 ? "its edition" : "their editions"}.`); if (n("not_read") && (got || part)) out.push(`${n("not_read")} ${n("not_read") === 1 ? "hasn't" : "haven't"} been read.`); if (n("unknown")) out.push(`For ${n("unknown")}, it couldn't be checked.`); }
  }
  if (failed.length) out.push(`The index didn't answer for the ${andList(failed)} maps, so those weren't checked.`);
  return out.filter(Boolean).join(" ");
}
// The sheets one edition's picture shows, each with its page in the library's viewer.
export const sheetsShown = (sheets, source) => sheets.filter((s) => s.source === source && s.url);
