// "Bring in a layer", after a run (plan item 1, 26 Nov). The screen no longer searches the catalogue on its own: the
// run carries out its checks, the analyst judges them with no tools, and then code looks in the atlas for what wasn't
// checked and offers what it finds. Nothing is fetched until the person says yes; what comes in keeps its publisher,
// licence and date, and is held to the run's distances. No DOM, so the page, the replay script and the tests share it.
import * as turf from "./vendor/turf.js";
import { classifyLicence, licenceBlock } from "./licence.js";
import { runBand, runFurthest } from "./reach.js";
import { geometryDistanceKm } from "./datatools.js";
import { relationFields, relationPart, isOnSite, combinedAccuracy, siteAccuracy, whereWords, distanceWords } from "./relation.js";
import { pickName, tidyName } from "./atlasfeatures.js";
import * as M from "./measure.js";
import { fetchLayer, seedOf } from "./nativefeatures.js";
import { fetchedAccuracy } from "./relation.js";

export const MAX_GAPS = 6; // gaps searched per run
export const MAX_WORDS = 2; // wordings per gap
export const MAX_OFFER = 4; // layers offered per run
export const SEARCH_TIMEOUT_MS = 12000;
export const PREVIEW_LIMIT = 500; // features asked for when a candidate is looked at before it's offered
export const NEAR_LOOK_KM = 2; // when a look is capped, how close to look again for the nearest
export const MAX_KEPT = 200; // features kept on the record per layer brought in, nearest first

// Short text, cut at a word.
const clip = (t, n) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length <= n ? s : `${s.slice(0, n).replace(/[\s,;:]+\S*$/, "")}…`; };

// A licence as the person reads it in a line: the licence's own name where it's a known one, otherwise the
// publisher's words cut short (the card and the record keep them whole).
export function licenceLabel(text, cls) {
  const t = String(text || "");
  if (/^\s*(?:https?:\/\/|www\.)\S+\s*$/i.test(t) && ["unknown", "stated"].includes(classifyLicence(t).class)) return "licence given as a link";
  if (cls === "unknown" || !t.trim()) return "licence not stated";
  const m = t.match(/\bCC[- ]?BY(?:[- ](?:SA|NC|ND))*(?:[- ]\d\.\d)?\b|\bCC0\b|Open Government Licen[cs]e(?: v(?:ersion)? ?\d(?:\.\d)?)?|\bOGL(?: v?\d(?:\.\d)?)?\b|\bODbL\b|Open Database Licen[cs]e|public domain|Licence Ouverte(?: v?\d\.\d)?|Environment Agency Conditional Licence|Esri Master Licen[cs]e Agreement/i);
  if (m) return m[0].replace(/^cc[- ]?by/i, "CC BY").replace(/^cc0$/i, "CC0").replace(/creative commons /i, "");
  return clip(t, 60);
}

// A check's search words: its own (catalogue/config/checks.json "search"), or its label without the brackets.
export function wordsForCheck(check) {
  if (Array.isArray(check?.search) && check.search.length) return check.search.slice(0, MAX_WORDS);
  const label = String(check?.label || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
  return label ? [label.toLowerCase()] : [];
}

// A gap that a published layer can't fill: a value read over the site (depth, elevation, traffic), the boundaries
// (Tobler's own reference), the everyday OpenStreetMap kinds, and a source held back for a licence decision.
const LICENCE_HOLD = /until Rob decides|doesn't grant re-use|licen[cs]e/i;
function fillable(c, def) {
  if (c.answer === "value_at_site" || c.id === "context.boundaries") return false;
  if ((def?.sources || []).length && def.sources.every((s) => s.osm || s.tool)) return false;
  if (c.reason === "licence" || (c.reason === "pending" && LICENCE_HOLD.test(c.why || ""))) return false;
  // The source answered with a sample: the gap is in how far it was read, not a missing layer (the query, 8 Dec).
  if (c.reason === "capped") return false;
  return true;
}

// What to look for, in order: must-checks not checked, other checks not checked, what the analyst asked for
// (look_for), then the topics that have no standard check. At most MAX_GAPS.
export function gapsToSearch(run, catalogue = {}) {
  const defs = new Map((catalogue.checks || []).map((c) => [c.id, c]));
  const topics = new Map((catalogue.topics || []).map((t) => [t.id, t]));
  const out = [];
  const seen = new Set();
  const add = (g) => { const k = g.words.join("|").toLowerCase(); if (!g.words.length || seen.has(k)) return; seen.add(k); out.push(g); };
  const nc = (run.checks || []).filter((c) => c.state === "not_checked");
  const fromCheck = (c) => { const def = defs.get(c.id); if (fillable(c, def)) add({ key: c.id, label: c.label, topic: c.topic, words: wordsForCheck(def || c), why: c.why || "not checked" }); };
  // Must-checks first; then what the analyst named for this site (it knows what matters here); then the rest.
  nc.filter((x) => x.must).forEach(fromCheck);
  // A look-for that names a check already not checked is the same gap in other words (Heswall, 26 Nov: "surface water
  // flood risk" beside the check "Surface water flooding" was searched twice, one search offered a layer and the
  // other said it found none). The check's curated words search it; the look-for is dropped.
  const sameGap = (what) => nc.some((c) => fillable(c, defs.get(c.id)) && (namesEnough(c.label, what) || namesEnough(what, c.label)));
  for (const l of Array.isArray(run.look_for) ? run.look_for : []) {
    const words = (Array.isArray(l.words) ? l.words : [l.words]).map((w) => String(w || "").trim()).filter((w) => w.length >= 3).slice(0, MAX_WORDS);
    if (l.what && words.length && !sameGap(l.what)) add({ key: `look:${String(l.what).slice(0, 40)}`, label: clip(l.what, 60), topic: l.topic || "context", words, why: "the analyst named it as missing here" });
  }
  nc.filter((x) => !x.must).forEach(fromCheck);
  for (const t of run.no_check_topics || []) {
    const def = topics.get(t);
    if (def?.search?.length) add({ key: `topic:${t}`, label: def.label, topic: t, words: def.search.slice(0, MAX_WORDS), why: "no standard check for this theme yet" });
  }
  return out.slice(0, MAX_GAPS);
}

// One series often has several editions in the atlas (ONS built-up areas: 2011, 2022, …): keep the newest, by the
// year in the title. A title with no year is its own series.
const yearOf = (t) => Math.max(0, ...(String(t).match(/\b(19|20)\d{2}\b/g) || []).map(Number));
const seriesOf = (d) => `${String(d.title || "").toLowerCase().replace(/\b(19|20)\d{2}(\/\d{2,4})?\b/g, "").replace(/\bv?\d+(\.\d+)*\b/g, "").replace(/[^a-z]+/g, " ").trim()}|${String(d.publisher || "").toLowerCase()}`;
export function latestEditions(list) {
  const best = new Map();
  for (const d of list) {
    const k = seriesOf(d);
    const was = best.get(k);
    if (!was || yearOf(d.title) > yearOf(was.title)) best.set(k, d);
  }
  return list.filter((d) => best.get(seriesOf(d)) === d);
}

// The words must be in the title (the atlas also matches publishers and descriptions, which brings in strays).
const inTitle = (title, words) => words.some((w) => String(title || "").toLowerCase().includes(String(w).toLowerCase()));

// Layers that stand in for the real shapes (a centroid for each site, labels) don't answer a gap.
const STAND_IN = /centroid|label|annotation|\bpoints? of\b|index map|footprint grid/i;

// Which result to offer for one gap, or null. Fetchable only; licences the person hasn't switched on are left out;
// a layer the run already used isn't offered again; then trusted and national publishers, open licences.
// The analyst's own look-fors are looser than a check's curated words ("surface water" also finds water-quality
// layers), so for those most of what it named must be in the title too: 60% of its words, by stem, leaving out the
// nations' names.
const STOP = new Set(["and", "or", "the", "of", "for", "to", "in", "on", "near", "site", "sites", "area", "areas", "layer", "data", "map", "england", "scotland", "wales", "northern", "ireland", "uk", "britain"]);
const stems = (t) => [...new Set(String(t || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, "")))];
export function namesEnough(title, what) {
  const want = stems(what);
  if (!want.length) return true;
  const have = stems(title);
  // A word counts if the title has it, or a word inside it or around it ("shipwrecks" and "wreck").
  const hit = (w) => have.some((h) => h === w || (h.length >= 4 && w.length >= 4 && (h.includes(w) || w.includes(h))));
  return want.filter(hit).length >= Math.ceil(want.length * 0.6);
}

// A title's core: lower case, without brackets and the nation it's for (", England").
const coreTitle = (t) => String(t || "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/,?\s*\b(england|scotland|wales|northern ireland|great britain|uk|united kingdom)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
function usedByCore(d, used) {
  const title = coreTitle(d.title), pub = String(d.publisher || "").toLowerCase();
  if (!pub) return false;
  for (const k of used) {
    if (!k.startsWith("core:")) continue;
    const [core, p] = k.slice(5).split("|");
    if (title.includes(core) && (pub.includes(p) || p.includes(pub))) return true;
  }
  return false;
}

export function rankLayers(results, { words, what = null, used = new Set(), allow = {}, trusted = null }) {
  const ok = latestEditions((results || []).filter((d) => !d.extent_may_be_overstated && (d.capabilities || []).includes("query") && inTitle(d.title, words) && !STAND_IN.test(d.title || "") && (!what || namesEnough(d.title, what))
    && !used.has(String(d.id)) && !used.has(`${d.title}|${d.publisher}`.toLowerCase()) && !usedByCore(d, used)
    && !licenceBlock(classifyLicence(d.licence).class, allow)));
  const rank = (d) => (trusted && trusted.test(d.publisher || "") ? 0 : 2)
    + (/central-gov|regional-gov|public-body|intergov|national|regulator|mapping-agency/i.test(d.publisher_type || "") ? 0 : 1)
    + ({ open: 0, stated: 1, unknown: 2 }[classifyLicence(d.licence).class] ?? 3);
  return ok.map((d, i) => ({ d, i })).sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i).map((x) => x.d);
}
export const pickLayer = (results, opts) => rankLayers(results, opts)[0] || null;


const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`no answer in ${Math.round(ms / 1000)} s`)), ms))]);

// Searches the atlas for a run's gaps and returns the offer for the record:
// { at, searched: [{ label, words }], items: [{ id: "L1", gap, label, topic, why, dataset }], nothing: [labels],
//   failed: [labels], state: "open" | "none" }. atlas(tool, args) is the page's atlas call.
// The search is over the site itself (a small margin round it): a layer is offered only if it covers the site,
// however far the run's checks looked.
export async function offerFor(record, { atlas, host = null, catalogue = {}, allow = {}, trusted = null, now = () => new Date().toISOString(), timeoutMs = SEARCH_TIMEOUT_MS } = {}) {
  const r = record.tobler_run;
  const gaps = gapsToSearch(r, catalogue);
  const offer = { at: now(), searched: gaps.map((g) => ({ label: g.label, words: g.words })), items: [], empty: [], nothing: [], failed: [], state: "none" };
  if (!gaps.length) return offer;
  if (!atlas) { offer.failed = gaps.map((g) => g.label); offer.why_failed = "the atlas isn't connected here"; return offer; }
  const site = record.features.find((f) => f.properties?.role === "site");
  const bbox = turf.bbox(M.buffer(site, 0.5, { steps: 8 })).map((v) => Math.round(v * 1e5) / 1e5);
  // What the run already read (by atlas id where the check kept it, else by title and publisher).
  const used = new Set();
  for (const c of r.checks || []) for (const s of [...(c.sources || []), ...(c.source ? [c.source] : [])]) {
    if (s.atlas_id) used.add(String(s.atlas_id));
    if (s.dataset) used.add(`${s.dataset}|${s.publisher || ""}`.toLowerCase());
  }
  for (const c of r.checked || []) if (c.dataset) used.add(`${c.dataset}|${c.publisher || ""}`.toLowerCase());
  // The same data under another record's title (Heswall, 26 Nov: the run read "Authorised Landfill Site Boundaries,
  // England (Environment Agency)" and the offer came back with "Permitted Waste Sites - Authorised Landfill Site
  // Boundaries", same publisher). A title that holds a used title's core, from the same publisher, is the same layer.
  for (const k of [...used]) { const [t, pub] = k.split("|"); const core = coreTitle(t); if (core.length >= 12 && pub) used.add(`core:${core}|${pub}`); }
  const answers = await Promise.all(gaps.map(async (g) => {
    const got = await Promise.allSettled(g.words.map((text) => withTimeout(atlas("find_datasets", { text, bbox, limit: 25 }), timeoutMs)));
    const bad = got.find((x) => x.status === "rejected");
    return { g, results: got.filter((x) => x.status === "fulfilled").flatMap((x) => x.value?.results || []), ...(bad ? { failed: String(bad.reason?.message || bad.reason).slice(0, 120) } : {}) };
  }));
  // Each candidate is looked at before it's offered (Rob, 26 Nov: a layer was offered that had nothing in reach): its
  // features out to the run's reach, measured from the site, counted, nearest first. Nothing is put on the map or kept;
  // only a layer with something in reach is offered, and one with nothing is said. This also catches an atlas extent
  // that's too big (a Surrey council's layers came up for Linlithgow).
  const reach = r.extent === "inside" ? 0 : Math.min(50, r.assessed_within_km ?? runFurthest(r));
  const around = turf.bbox(M.buffer(site, Math.max(reach, 0.05), { steps: 8 })).map((v) => Math.round(v * 1e5) / 1e5);
  // One look at a layer: its features out to km from the site, measured, nearest first.
  const look = async (d, km) => {
    const box = km === reach ? around : turf.bbox(M.buffer(site, Math.max(km, 0.05), { steps: 8 })).map((v) => Math.round(v * 1e5) / 1e5);
    const got = await withTimeout(fetchLayer(host, atlas, { id: d.id, bbox: box, limit: PREVIEW_LIMIT }, { site, seed: seedOf(record.site?.origin), near: km <= NEAR_LOOK_KM }), timeoutMs);
    const near = [];
    for (const f of got?.features || []) {
      if (!f?.geometry) continue;
      let dk;
      try { dk = geometryDistanceKm(site.geometry, f.geometry); } catch { continue; }
      if (dk == null || dk > km + 1e-9) continue;
      near.push({ name: tidyName(pickName(f.properties || {}) || d.title), distance_km: Math.round(dk * 1000) / 1000, ...relationFields(site.geometry, f.geometry, dk, { accuracy: combinedAccuracy(siteAccuracy(record.site?.origin), fetchedAccuracy({ geodesy: got?.geodesy, feature: f.geodesy })) }) });
    }
    near.sort((a, b) => a.distance_km - b.distance_km);
    return { near, capped: (got?.returned ?? (got?.features || []).length) >= PREVIEW_LIMIT };
  };
  const preview = async (d) => {
    let got;
    try { got = await look(d, reach); }
    catch (e) { return { failed: String(e.message || e).slice(0, 120) }; }
    const { near } = got;
    const capped = got.capped;
    const out = { count: near.length, inside: near.filter(isOnSite).length, nearest: near.slice(0, 2), capped };
    // A capped answer is the server's first 500 in its own order, not the nearest 500 (Heswall, 26 Nov: surface water
    // flood risk "nearest 12 km away" on the Wirral). Look again close to the site; if that's capped too, or nothing
    // is there, no nearest is given rather than a wrong one.
    if (capped && reach > NEAR_LOOK_KM) {
      const close = await look(d, NEAR_LOOK_KM).catch(() => null);
      out.nearest = close && !close.capped && close.near.length ? close.near.slice(0, 2) : [];
      if (close && !close.capped && close.near.length) out.inside = close.near.filter(isOnSite).length;
      else if (close?.capped) out.nearest_within_km = NEAR_LOOK_KM;
    } else if (capped) out.nearest = [];
    return out;
  };
  const taken = new Set();
  // The gaps in order; each looks at up to three candidates, one at a time, until one has something in reach.
  const picks = await Promise.all(answers.map(async (a) => {
    const tried = [];
    for (const c of rankLayers(a.results, { words: a.g.words, what: a.g.key.startsWith("look:") ? a.g.label : null, used, allow, trusted }).slice(0, 3)) {
      const p = await preview(c);
      if (p.failed) { tried.push({ d: c, failed: p.failed }); continue; }
      if (p.count > 0) return { a, d: c, p, tried };
      tried.push({ d: c, empty: true });
    }
    return { a, d: null, tried };
  }));
  for (const { a, d, p, tried } of picks) {
    for (const t of tried.filter((x) => x.empty)) offer.empty.push({ label: a.g.label, title: t.d.title, publisher: t.d.publisher || "" });
    if (d && !taken.has(String(d.id)) && offer.items.length < MAX_OFFER) {
      taken.add(String(d.id));
      const lic = classifyLicence(d.licence);
      offer.items.push({ id: `L${offer.items.length + 1}`, gap: a.g.key, label: a.g.label, topic: a.g.topic, why: a.g.why, state: "offered", preview: { ...p, within_km: reach },
        dataset: { atlas_id: d.id, title: d.title, publisher: d.publisher || "", publisher_type: d.publisher_type || "", licence: d.licence || "not stated", licence_class: lic.class, licence_short: licenceLabel(d.licence, lic.class), coverage: d.coverage || "", capabilities: d.capabilities || [], concepts: d.concepts || [] } });
      continue;
    }
    if (d) continue; // already offered for another gap, or the offer is full
    // Nothing to offer: "found nothing" only when every wording was searched and every candidate looked at.
    const failure = a.failed || tried.find((x) => x.failed)?.failed;
    if (failure && !tried.some((x) => x.empty)) { offer.failed.push(a.g.label); offer.why_failed = failure; continue; }
    if (!tried.length) offer.nothing.push(a.g.label);
  }
  offer.state = offer.items.length ? "open" : "none";
  return offer;
}

const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
// "Flood zones" → "flood zones" mid-sentence; a proper name ("Important Bird Areas", "SSSI Impact Risk Zones") stays.
export const lower = (s) => { const t = String(s || ""); return /\s[A-Z]/.test(t.replace(/\(.*?\)/g, "")) ? t : t.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()); };
const licWords = (d) => (d.licence_class === "unknown" ? licenceLabel(d.licence, "unknown") : d.licence_class === "open" ? d.licence_short : `${d.licence_short}: not confirmed for commercial use`);

// The offer's lines in the reply after a run (js/runreply.js), written from the record. brief: only what's offered
// and a search that failed; the layers looked at with nothing in reach, and the gaps with no layer, are left out
// (Rob, 27 Nov: the reply was too long for a phone).
export function offerLines(r, { brief = false } = {}) {
  const o = r.offer;
  if (!o || !o.searched?.length) return [];
  const out = [];
  const open = o.items.filter((x) => x.state === "offered");
  if (open.length) {
    const reach = r.extent === "inside" ? "inside the area" : `out to ${runFurthest(r)} km`;
    const holds = (x) => { const p = x.preview; if (!p) return ""; const n = p.nearest?.[0];
      // A feature with no name of its own is named after the layer: say "the nearest", not the layer's title again.
      const nm = n && n.name !== x.dataset.title ? `nearest ${n.name}, ${where(n)}` : n ? `nearest ${where(n)}` : p.nearest_within_km ? `many within ${p.nearest_within_km} km` : "";
      return `: ${p.count}${p.capped ? "+" : ""} within ${p.within_km} km${nm ? `, ${nm}` : ""}`; };
    out.push([`The atlas has ${open.length === 1 ? "a layer" : "layers"} with something in reach for ${open.length === 1 ? "a gap" : "some of these gaps"}:`,
      ...open.map((x) => `- **${x.dataset.title}** (${x.dataset.publisher || "publisher not stated"}; ${licWords(x.dataset)}), for ${lower(x.label)}${holds(x)}`)].join("\n"));
    out.push(`Bring ${open.length === 1 ? "it" : "them"} in? Use the buttons below, or tell me which. I'll put ${open.length === 1 ? "it" : "them"} on the map ${reach === "inside the area" ? "inside the area" : reach.replace(/^out/, "out")}, with the source. Nothing is added unless you say so.`);
  }
  const empty = brief ? [] : o.empty || [];
  if (empty.length) {
    // By gap, so three empty pipeline layers read as one line.
    const scope = r.extent === "inside" ? "inside the area" : `within ${r.assessed_within_km ?? runFurthest(r)} km`;
    const byGap = new Map();
    for (const e of empty) byGap.set(e.label, [...(byGap.get(e.label) || []), e]);
    for (const [label, es] of byGap) {
      out.push(es.length === 1
        ? `For ${lower(label)}, the atlas has ${es[0].title} (${es[0].publisher || "publisher not stated"}), but it has nothing ${scope}, so it isn't offered.`
        : `For ${lower(label)}, the atlas has ${es.length} layers (${list(es.map((e) => e.title))}), but none has anything ${scope}, so they aren't offered.`);
    }
  }
  if (o.nothing.length && !brief) out.push(`I looked in the atlas for ${list(o.nothing.map(lower))} and found no layer to offer.`);
  if (o.failed.length) out.push(`The atlas search for ${list(o.failed.map(lower))} didn't answer (${plainWhy(o.why_failed)}), so there's nothing to offer for ${o.failed.length === 1 ? "it" : "them"} yet.`);
  return out;
}

// Why the atlas didn't answer, in words for the person: a server's own error text ("D1_ERROR: D1 DB is overloaded…")
// stays in the run record and the log, not in the reply (30 Nov, Almondvale log).
export function plainWhy(why) {
  const w = String(why || "");
  if (!w) return "no reply";
  if (/overload|too many|rate.?limit|\b429\b|busy/i.test(w)) return "it was busy; try again in a minute";
  if (/timed? ?out|timeout/i.test(w)) return "it timed out";
  if (/\b[A-Z0-9]+_ERROR\b|\b5\d\d\b|exception|internal|failed to fetch|network/i.test(w)) return "it returned an error";
  return w.length > 80 ? "it returned an error" : w;
}

// For the project summary the conversation agent reads: what's on offer and waiting for the person.
export function offerSummary(r, siteName = null) {
  const open = (r.offer?.items || []).filter((x) => x.state === "offered");
  return open.length ? `${siteName ? `${r.id} of ${siteName}` : r.id}: layers offered after the run, waiting for the person (bring_in_layers): ${open.map((x) => `${x.id} ${x.dataset.title} (${x.dataset.publisher}), for ${lower(x.label)}`).join("; ")}` : null;
}

// Bringing layers in: get(dataset, opts) is the data tools' get_data on the run's place (js/datatools.js), which
// puts the features on the map as findings with their source, licence and date. Returns what came in, for the record
// (run.added) and for the reply. ids: offer item ids (L1), or ["all"]; an empty list declines the offer.
const capped = (out) => !!out.capped || (out.returned_by_service ?? 0) >= 500;
export async function bringIn(record, ids, { get, keep, keptOf = async () => null, placeName, placeIsPoint = false, now = () => new Date().toISOString() }) {
  const r = record.tobler_run;
  const o = r.offer;
  if (!o?.items?.length) return { run: r.id, not_available: `Nothing was offered after ${r.id}.` };
  const open = o.items.filter((x) => x.state === "offered");
  const want = (ids || []).map((x) => String(x).trim().toUpperCase());
  if (!want.length) {
    for (const x of open) x.state = "declined";
    o.state = "declined";
    return { run: r.id, declined: open.map((x) => x.dataset.title) };
  }
  const chosen = want.includes("ALL") ? open : open.filter((x) => want.includes(x.id));
  const unknown = want.filter((x) => x !== "ALL" && !o.items.some((y) => y.id === x));
  if (!chosen.length) return { run: r.id, not_available: unknown.length ? `${list(unknown)} ${unknown.length === 1 ? "isn't" : "aren't"} on offer for ${r.id}.` : `What was offered for ${r.id} has already been brought in or declined.` };
  // Held to the run's distances, as the card now assesses them (a re-assessment narrows them): inside only stays inside;
  // a point's distances are from the point, so its footprint is added.
  const reach = r.extent === "inside" ? 0 : (r.assessed_within_km ?? runFurthest(r));
  const within = r.extent === "inside" ? 0 : Math.min(50, reach + (placeIsPoint && reach > 0 ? (r.reach?.footprint_km ?? r.distances?.footprint_km) || 0 : 0));
  let k = record.features.filter((f) => f.properties?.role === "added").length;
  const added = await Promise.all(chosen.map(async (x) => {
    const id = keep({ id: x.dataset.atlas_id, title: x.dataset.title, publisher: x.dataset.publisher, licence: x.dataset.licence, capabilities: x.dataset.capabilities.length ? x.dataset.capabilities : ["query"], concepts: x.dataset.concepts || [] });
    let out;
    // The features themselves go on the record (role "added"), so the run shows them on the map with its own evidence,
    // apart from it, and they travel with the run's file.
    const collect = (list, meta) => {
      for (const c of list.slice(0, MAX_KEPT)) record.features.push({ type: "Feature", geometry: c.geometry, properties: {
        role: "added", fid: `A${++k}`, run: r.id, offer: x.id, name: c.name || c.type || "Unnamed feature", theme: x.topic, distance_km: c.distance_km,
        band: c.around_site ? "around the site" : runBand(c.relation === "adjacent" ? Math.max(c.distance_km, 1e-9) : c.distance_km, r), ...(c.around_site ? { surrounds: true } : relationPart(c)),
        dataset: meta.dataset, publisher: meta.publisher, licence: meta.licence, checked_at: meta.checked_at, ...(c.extra && Object.keys(c.extra).length ? { details: c.extra } : {}) } });
    };
    try { out = await get({ dataset: id, place: placeName, within_km: within, theme: x.topic, limit: 500, collect }); }
    catch (e) { out = { not_checked: String(e.message || e).slice(0, 160) }; }
    x.state = out.not_checked ? "failed" : "brought_in";
    // What Tobler keeps to read it again without the atlas (invariant 15), taken when it was found and fetched.
    const kept = await keptOf(x.dataset.atlas_id).catch(() => null);
    return {
      offer: x.id, for: x.label, topic: x.topic, dataset: x.dataset.title, publisher: x.dataset.publisher, licence: x.dataset.licence_short, licence_full: x.dataset.licence, licence_class: x.dataset.licence_class,
      atlas_id: x.dataset.atlas_id, ...(kept ? { kept } : {}), checked_at: out.checked_at || now(), within_km: within, scope: r.extent === "inside" ? "inside the area" : within === 0 ? "on the site" : `within ${within} km`,
      measured_from: placeIsPoint ? "the point" : r.extent === "inside" ? "inside the area" : "the site's edge",
      ...(out.not_checked ? { not_checked: String(out.not_checked).split(/(?<=\.)\s/)[0].slice(0, 160) } : {
        count: out.within_distance ?? 0, inside: out.on_site ?? out.inside_or_touching ?? 0,
        // A capped fetch is the service's first 500, not the nearest 500 (Heswall replay, 26 Nov: surface water flood
        // risk "nearest 11.9 km away"): the nearest then comes from the look before the offer, which looked close.
        nearest: (capped(out) ? (x.preview?.nearest || []) : (out.nearest || []).filter((n) => !n.around_site)).slice(0, 3).map((n) => ({ name: n.name, distance_km: n.distance_km, ...(n.relation ? { relation: n.relation } : {}), ...(n.on_edge ? { on_edge: n.on_edge } : {}), ...(n.precision_m ? { precision_m: n.precision_m } : {}) })),
        ...(capped(out) ? { capped: true } : {}), ...(out.time_note ? { time_note: out.time_note } : {}),
      }),
    };
  }));
  r.added = [...(r.added || []), ...added];
  o.state = o.items.some((x) => x.state === "offered") ? "open" : "done";
  return { run: r.id, site: r.site.name, what: r.budget ? null : r.study ? r.study.label.toLowerCase() : "screen", added, ...(unknown.length ? { not_on_offer: unknown } : {}) };
}

// Where a nearest feature is, in words (H4, 14 Dec): on the site, along or touching its edge, or how far away, from
// js/relation.js (a feature touching the edge at 0 km read "on the site" here).
const metres = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${Math.round(km * 10) / 10} km`);
const where = (n = {}) => {
  if (isOnSite(n)) return "on the site";
  const w = whereWords(n, metres);
  return w || (n.distance_km == null ? "distance not given" : `${distanceWords(n, metres)} away`);
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The reply after layers come in, written in code from what came back.
export function bringInReply(out) {
  if (out.not_available) return out.not_available;
  if (out.declined) return `OK, nothing brought in. ${out.declined.length === 1 ? "The layer stays" : "The layers stay"} listed on ${out.run}'s card as not checked.`;
  const lines = out.added.map((a) => {
    const head = `**${a.dataset}** (${a.publisher || "publisher not stated"}; ${a.licence_class === "unknown" ? licenceLabel(a.licence, "unknown") : a.licence}${a.licence_class === "open" || a.licence_class === "unknown" ? "" : ": not confirmed for commercial use"}; checked ${String(a.checked_at).slice(0, 10)})`;
    if (a.not_checked) return `- ${head}: not checked. ${a.not_checked}`;
    const scope = a.scope || (a.within_km === 0 ? "inside the area" : `within ${a.within_km} km`);
    if (!a.count) return `- ${head}: nothing ${scope} in this layer.`;
    // Features with no name of their own carry the layer's title: say the distance alone, once per distance.
    const named = a.nearest.map((n) => (n.name && n.name !== a.dataset ? `${n.name}, ${where(n)}` : where(n)));
    const near = named.length ? `; nearest ${[...new Set(named)].join("; ")}` : "";
    return `- ${head}: ${plural(a.count, "feature")} ${scope}${a.inside && a.within_km > 0 ? ` (${a.inside} on the site)` : ""}${near}${a.capped ? ". The service hit its limit, so there may be more" : ""}.`;
  });
  const ok = out.added.filter((a) => !a.not_checked);
  const from = out.added[0]?.measured_from === "the point" ? " Distances are from the point, not the screen's footprint." : "";
  const tail = [ok.some((a) => a.count) ? "What came in is on the map with its source." : "", from.trim(),
    ok.length ? `${out.run}'s decision and flags were made without ${ok.length === 1 ? "it" : "them"}. Explore ${ok.length === 1 ? "it" : "them"} on the map${out.what ? `; to have ${ok.length === 1 ? "it" : "them"} judged, ask me to re-run the ${out.what}, which will include ${ok.length === 1 ? "it" : "them"}` : ""}.` : ""].filter(Boolean).join(" ");
  return [`Brought in for ${out.run}:`, ...lines].join("\n") + (tail ? `\n\n${tail}` : "");
}
