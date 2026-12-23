// The report (20 Nov): what the report page shows, worked out from a run record (full or slimmed for a link).
// Layout follows the outline in the plan ("Outputs", PDF), from the ESIA read: decision first, a site map, a map of
// numbered findings, one row per finding, the evidence and gaps, the method, sources and licences, the disclaimer.
// No DOM, so it can be tested; js/reportpage.js draws it.
import { runJoins, entityGroups, landItselfTopics } from "./joins.js";
import { CLASSES, sourceNote, headlineFor, isRelevanceRun, isDirect, inSentence, shortLabel, riskLine } from "./relevance.js";
import { relationPart } from "./relation.js";
import * as turf from "./vendor/turf.js";
import { topicInfo, topicOf } from "./findings.js";
import { groupGaps } from "./gaps.js";
import { budgetGaps } from "./developable.js";
import { noCheckGap, checksView, checkLine, bandLabel } from "./checks.js";
import { pageOneOf } from "./statement.js";
import * as M from "./measure.js";
import { classifyLicence } from "./licence.js";
import { OGL_LINE } from "./attribution.js";

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
// A finding's topic as the report names it. Frameworks (plan item 3c) will choose the heading; until then the neutral topic.
export const themeLabel = (t) => topicInfo(t).label;

// Where each finding's ID goes on the map: on each feature behind it, at the point nearest the site (a polygon the
// site sits in gets a point inside it). Features behind several flags carry all their IDs ("F-01, F-03").
export function findingLabels(record) {
  const r = record.tobler_run;
  const site = record.features.find((f) => f.properties.role === "site");
  const centre = site ? turf.centroid(site) : null;
  const byFid = new Map(record.features.filter((f) => f.properties.role === "evidence").map((f) => [f.properties.fid, f]));
  // One label per entity (the entity, step 6): a stream in twelve ways or a site in three parcels carries its number
  // once, on the part nearest the site's centre (js/joins.js entityGroups; a row in no entity is its own).
  const groups = entityGroups(record);
  const ids = new Map(); // group id → { ids, theme, fids }
  for (const fl of r.flags) for (const fid of fl.fids || []) {
    if (!byFid.has(fid)) continue;
    const g = groups.get(fid)?.id || fid;
    if (!ids.has(g)) ids.set(g, { ids: [], theme: fl.theme, fids: [] });
    const v = ids.get(g);
    if (!v.ids.includes(fl.id)) v.ids.push(fl.id);
    if (!v.fids.includes(fid)) v.fids.push(fid);
  }
  return turf.featureCollection([...ids.values()].map((v) => {
    const at = v.fids.map((fid) => ({ fid, pt: labelPoint(byFid.get(fid), centre) }));
    const best = centre && at.length > 1 ? at.sort((a, b) => M.distanceKm(centre, a.pt) - M.distanceKm(centre, b.pt))[0] : at[0];
    const f = byFid.get(best.fid);
    return turf.point(best.pt, { label: v.ids.join(", "), theme: v.theme, fid: best.fid, name: f.properties.name });
  }));
}
function labelPoint(f, centre) {
  const g = f.geometry;
  if (g.type === "Point") return g.coordinates;
  if (g.type === "MultiPoint") return g.coordinates[0];
  try {
    if (/LineString/.test(g.type) && centre) return M.nearestOnLine(f, centre).point;
    if (/Polygon/.test(g.type) && centre) {
      if (turf.booleanPointInPolygon(centre, f)) return centre.geometry.coordinates;
      return M.nearestOnLine(f, centre).point; // a polygon's nearest point is on one of its rings
    }
  } catch { /* fall through */ }
  return turf.pointOnFeature(f).geometry.coordinates;
}

// One row per finding, in the order shown on the card.
export function findingRows(run) {
  return run.flags.map((f) => ({
    id: f.id || "", risk: riskLine(f), theme: themeLabel(f.theme), colour: topicInfo(f.theme).colour,
    // A screen's finding carries its relevance class and source note, set in code (package E); older runs their rating.
    ...(f.relevance ? { relevance: f.relevance, relevance_badge: CLASSES[f.relevance.class]?.badge || f.relevance.class, source_note: sourceNote(f, { terms: true }) } : { severity: f.severity || "not rated", confidence: f.confidence }),
    nearest_km: f.nearest_km, why: f.why || "", next_step: f.next_step || "",
    relation: f.relation || null, confidence_capped: f.confidence_capped || null, ...(f.linkage ? { linkage: f.linkage } : {}),
    evidence: (f.evidence || []).map((e) => ({ name: e.name || "Unnamed", distance_km: e.distance_km, band: e.band, ...relationPart(e), dataset: e.dataset || "", publisher: e.publisher || "", checked: e.checked ? String(e.checked).slice(0, 10) : "", traced: !!e.traced,
      ...(e.check ? { check: e.check } : {}), ...(e.in_search_area ? { in_search_area: true, coverage: e.coverage ?? null, side: e.side ?? null } : {}) })),
  }));
}

// What was checked, failures first, then what was found, then what had nothing.
export function evidenceRows(run) {
  const order = { "not checked": 0, features: 1 };
  return [...run.checked].sort((a, b) => (order[a.result] ?? 2) - (order[b.result] ?? 2)).map((c) => ({
    source: c.dataset, publisher: c.publisher || "", result: c.result === "features" ? `${c.count ?? ""} found`.trim() : c.result,
    when: c.checked_at ? String(c.checked_at).slice(0, 10) : "", licence: c.licence || "", why: c.why || "", failed: c.result === "not checked",
  }));
}

// Every source the report relies on, once, with its licence.
// Splits "A; B; C" on semicolons outside brackets only: "OpenStreetMap: roads (completeness varies; Tobler's copy)" is
// one name.
function splitTop(text) {
  const out = []; let depth = 0, cur = "";
  const t = String(text);
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "(") depth++; else if (c === ")") depth = Math.max(0, depth - 1);
    if (c === ";" && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

export function sourcesOf(record) {
  // One row per layer (js/joins.js: its atlas id; a record from before step 4, its title), so two layers with one title
  // are two sources and one layer named twice is one.
  const J = runJoins(record);
  const rowOf = new Map((record.features || []).filter((f) => f.properties?.role === "evidence").map((f) => [String(f.properties.fid).toUpperCase(), f.properties]));
  const seen = new Map();
  const put = (src, dataset, publisher, licence, checked = "") => {
    if (!dataset) return;
    const k = J.layerKey(src ? { ...src, dataset: src.dataset || dataset } : { dataset });
    if (!seen.has(k)) seen.set(k, { dataset, publisher: publisher || src?.publisher || "", licence: licence || src?.licence || "", checked_at: checked || "", ...(src?.atlas_id ? { atlas_id: src.atlas_id } : {}) });
    else {
      const was = seen.get(k);
      if (!was.licence && licence) was.licence = licence;
      if (checked && (!was.checked_at || checked > was.checked_at)) was.checked_at = checked;
    }
  };
  const add = (dataset, publisher, licence, checked = "") => {
    if (!dataset) return;
    // A check that reads several layers names them in one line ("A; B; C"): list each layer once (Rob, 29 Nov:
    // repeats in the sources). Publishers pair with layers when there are as many; one publisher goes with all.
    const parts = splitTop(dataset);
    if (parts.length > 1) {
      const pubs = splitTop(publisher || "");
      parts.forEach((d, i) => add(d, pubs.length === parts.length ? pubs[i] : pubs.length === 1 ? pubs[0] : "", licence, checked));
      return;
    }
    put(null, dataset, publisher, licence, checked);
  };
  const checks = new Map((record.tobler_run.checks || []).map((c) => [c.id, c]));
  // Evidence the analyst named but the tools never returned isn't a source.
  for (const f of record.tobler_run.flags) for (const e of f.evidence || []) {
    if (!e.traced) continue;
    const row = e.fid ? rowOf.get(String(e.fid).toUpperCase()) : null;
    const c = !row && e.check ? checks.get(e.check) : null;
    if (row) put(J.sourceOf(row), e.dataset, e.publisher, e.licence, e.checked);
    // A whole check cited: each layer it read, by its own source row.
    // A source that names several layers in one line (the boundaries tool's "A; B") is split, as add() does (Fable).
    else if (c && (c.sources?.length || c.source)) for (const x of (c.sources?.length ? c.sources : [c.source]).filter((y) => y?.dataset && y.state !== "not_checked")) {
      if (J.legacy || splitTop(x.dataset).length > 1) add(x.dataset, x.publisher, x.licence, x.checked_at || e.checked);
      else put(x, x.dataset, x.publisher, x.licence, x.checked_at || e.checked);
    }
    else add(e.dataset, e.publisher, e.licence, e.checked);
  }
  for (const c of record.tobler_run.checked) if (c.result !== "not checked") {
    const src = J.sourceOfQuery(c.query);
    if (src) put(src, c.dataset, c.publisher, c.licence, c.checked_at);
    else add(c.dataset, c.publisher, c.licence, c.checked_at);
  }
  return [...seen.values()].sort((a, b) => a.dataset.localeCompare(b.dataset));
}

// What a run still leaves to check: the one list for the card and the report. A developable area's is by deduction
// (budgetGaps): its checks are the deductions' parts, so listing them too would say each gap twice in other words.
export const gapsOf = (run) => run?.budget ? (() => { const g = budgetGaps(run.budget); return { couldnt: g.lines, nodata: [], caveat: [], beyond_checks: 0, bits: g.bits }; })() : groupGaps(run.data_gaps || [], run.checked || [], [noCheckGap(run)], (run.checks || []).filter((c) => c.state === "not_checked").map((c) => c.label));
// The checks table (null for runs from before checks): the table a consultant would otherwise build by hand.
export const checksOf = (run, units = "metric") => checksView(run, units);

export function decisionText(run) {
  // A screen leads with its headline, written in code; "insufficient evidence" is its only decision (Rob, 27 Nov).
  if (isRelevanceRun(run)) return { head: headlineFor(run), why: run.decision ? `${cap(run.decision.value)}: ${run.decision.why}` : "", headline: true };
  return run.decision ? { head: `${cap(run.decision.value)}.`, why: [run.decision.why, run.decision.changed ? `Set by Tobler's rules, ${run.decision.changed}.` : ""].filter(Boolean).join(" ") } : null;
}

// The analyst's summary as paragraphs and lists (it writes light markdown).
export function summaryBlocks(text) {
  const blocks = [];
  for (const raw of String(text || "").split(/\n/)) {
    const line = raw.replace(/\*\*|__/g, "").replace(/^#+\s*/, "").trim();
    if (!line) { blocks.push(null); continue; }
    const item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    const last = blocks.at(-1);
    if (item) { if (last?.list) last.items.push(item[1]); else blocks.push({ list: true, items: [item[1]] }); }
    else if (last && !last.list && last.text) last.text += ` ${line}`;
    else blocks.push({ text: line });
  }
  // The analyst's lead-in to its JSON ("JSON block:", "## JSON", a stray fence) is how it hands the result to code,
  // not part of the write-up (Rob, 4 Dec: "JSON block" under a report's summary). Dropped from the end.
  const out = blocks.filter(Boolean);
  while (out.length && !out.at(-1).list && HANDOFF.test(out.at(-1).text)) out.pop();
  return out;
}
const HANDOFF = /^(`{3}\s*(json)?|((here is|here's|below is|then) )?(the )?(structured )?(json|result)( block| result| output)?( follows| below)?\s*[:.]?)$/i;

// The change log: earlier versions of this run's flags (re-assessments at other distances).
export function changeLog(run) {
  return (run.assessments || []).map((a) => ({ at: String(a.at || "").slice(0, 16).replace("T", " "), within_km: a.within_km,
    flags: Array.isArray(a.flags) ? a.flags.length : a.flags ?? 0, decision: a.decision?.value ?? a.decision ?? null }));
}

// ---- page 1 and topic pages (plan step 2d; Rob, 28 Nov) ---------------------------------------------------------------
// Page 1 stands alone: on the site, around the site by band, not checked. Every line is written here from the run's
// checks, never by the analyst. km: the page's distance formatter (units are for display); units: for band words.

// { onSite: [{ topic, label, line }], around: [{ band, from_km, to_km, items: [{ topic, label, line, nearest_km }] }],
//   notChecked: [{ topic, label, why, must }], noCheck: line|null, nothing: n }. The lines are the statement's
// (js/statement.js pageOneOf), so page one carries the same qualifiers as the card ("at least", partial, not checked on the site).
export function pageOne(run, { km = (v) => `${v} km`, units = "metric" } = {}) {
  return { ...pageOneOf(run, { km, units }), noCheck: noCheckGap(run) };
}

// Topic pages: one per topic with findings, in the card's order (the topic of F-01 first); then one per topic with the
// land itself on the site and no finding (radon, farmland grade, peat; Rob, 9 Dec 20:13), in the checks' order, marked
// land_only; then one page for every other topic checked, with its checks. rows: the findings' evidence, nearest first.
// record: the whole record, whose features say where the land itself is; without it, topics with findings only.
export function topicPages(run, units = "metric", record = null) {
  const view = checksView(run, units);
  const groupOf = (t) => view?.groups.find((g) => topicOf(g.topic) === t) || null;
  const flags = findingRows(run);
  const order = [];
  for (const f of run.flags || []) { const t = topicOf(f.theme || f.topic); if (t && !order.includes(t)) order.push(t); }
  const pages = order.map((t) => {
    const fs = flags.filter((f, i) => topicOf(run.flags[i].theme || run.flags[i].topic) === t);
    // A finding's class is set by its closest evidence (package E), so it's shown on that row only, not on every row.
    const rows = fs.flatMap((f) => f.evidence.filter((e) => e.name).map((e, i, all) => {
      const closest = all.reduce((a, b) => ((b.distance_km ?? 1e9) < (a.distance_km ?? 1e9) ? b : a), all[0]);
      return { ...e, flag: f.id, badge: e === closest ? f.relevance_badge || null : null };
    })).sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9));
    return { topic: t, label: topicInfo(t).label, colour: topicInfo(t).colour, findings: fs, rows, checks: groupOf(t)?.items || [] };
  });
  const land = record ? landItselfTopics(record, topicOf).filter((t) => !order.includes(t)) : [];
  for (const t of land) {
    order.push(t);
    pages.push({ topic: t, label: topicInfo(t).label, colour: topicInfo(t).colour, findings: [], rows: [], checks: groupOf(t)?.items || [], land_only: true });
  }
  const rest = (view?.groups || []).filter((g) => !order.includes(topicOf(g.topic))).map((g) => ({ topic: topicOf(g.topic), label: g.label && g.label !== g.topic ? g.label : topicInfo(topicOf(g.topic)).label, checks: g.items }));
  return { pages, rest };
}

// The report's headline (page 1, Rob 29 Nov: "more human readable"): what is on the site, then the nearest of the rest
// by name and distance. Written in code from the findings' classes and their closest evidence, never the analyst's
// words; the counts of checks go to Not checked. km: the page's distance formatter. Null for runs without classes.
const WORD = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const listOf = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
export function reportHeadline(run, { km = (v) => `${v} km`, nearby = 3 } = {}) {
  if (!isRelevanceRun(run)) return null;
  const flags = (run.flags || []).filter((f) => f.relevance);
  const where = run.site?.role === "search_area" ? "in the search area or right beside it" : "on the site or right beside it";
  const direct = [...new Set(flags.filter((f) => isDirect(f.relevance.class)).map((f) => inSentence(shortLabel(f.relevance.label))))];
  const near = flags.filter((f) => !isDirect(f.relevance.class)).sort((a, b) => (a.relevance.distance_km ?? 1e9) - (b.relevance.distance_km ?? 1e9));
  const lead = direct.length
    ? `${direct.length > 1 ? `${WORD[direct.length] || direct.length} kinds of constraint are` : "One kind of constraint is"} ${where}: ${listOf(direct)}.`
    : `Nothing the checks look for is ${where}.`;
  if (!near.length) return { lead, near: direct.length ? "Nothing else was found close enough to be flagged." : "" };
  const named = near.slice(0, nearby).map((f) => {
    const r = f.relevance, what = inSentence(shortLabel(r.label)), d = r.distance_km;
    const at = d > 0 ? km(d) : "at the edge";
    return r.nearest_name && !/^(?:[A-Z][^(]*\(.*\)|.*,\s*(?:England|Scotland|Wales|Great Britain))/.test(r.nearest_name) && r.nearest_name !== r.label
      ? `${r.nearest_name} (${what}, ${at})` : `${what} at ${at}`;
  });
  const more = near.length - named.length;
  return { lead, near: `Nearby: ${listOf(named)}${more ? `, and ${(WORD[more] || String(more)).toLowerCase()} more` : ""}.` };
}

// The sources appendix grouped (Rob, 29 Nov: the same licence wording repeated line after line): one entry per
// publisher and licence, its layers listed under it. A layer name's trailing "(publisher)" is dropped where it only
// repeats the publisher, and a qualifier every layer in the group shares (OpenStreetMap's "completeness varies; Tobler's
// copy, data as of …") is said once. Dates: one date, or the range.
export function sourceGroups(record) {
  const groups = new Map();
  for (const x of sourcesOf(record)) {
    const k = `${x.publisher}|${x.licence}`;
    if (!groups.has(k)) groups.set(k, { publisher: x.publisher, licence: x.licence, dates: [], layers: [] });
    const g = groups.get(k);
    let name = x.dataset;
    if (x.publisher) name = name.replace(new RegExp(`\\s*\\(${x.publisher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)$`), "");
    g.layers.push(name);
    if (x.checked_at) g.dates.push(String(x.checked_at).slice(0, 10));
  }
  return [...groups.values()].map((g) => {
    // A shared prefix ("OpenStreetMap: ") and a shared trailing qualifier "(…)" come out of each name.
    let layers = g.layers, prefix = "", note = "";
    const pre = layers.map((l) => l.match(/^([^:]{2,40}):\s+/)?.[1] || null);
    if (layers.length > 1 && pre.every((p) => p && p === pre[0])) { prefix = pre[0]; layers = layers.map((l) => l.slice(prefix.length).replace(/^:\s+/, "")); }
    const tail = layers.map((l) => l.match(/\s*\(([^()]*)\)$/)?.[1] || null);
    if (layers.length > 1 && tail.every((t) => t && t === tail[0])) { note = tail[0]; layers = layers.map((l) => l.replace(/\s*\([^()]*\)$/, "")); }
    const ds = [...new Set(g.dates)].sort();
    return { publisher: g.publisher, licence: g.licence, prefix, note, layers: [...new Set(layers)],
      queried: ds.length ? (ds.length > 1 ? `${ds[0]} to ${ds.at(-1)}` : ds[0]) : "" };
  }).sort((a, b) => (a.prefix || a.publisher || a.layers[0]).localeCompare(b.prefix || b.publisher || b.layers[0]));
}

// Sources, licences and the statements they ask for as one list (Rob, 23 Dec: the contamination report said each publisher
// twice). lines: attributionLines' (js/attribution.js). Returns { entries: [{ publisher, items: [{ layers, licence }],
// statements }], closing }. A publisher's own statement goes under its name, word for word. A plain credit is left out,
// because the entry already says the layer, publisher and licence. The OGL's line is said once, without its list of
// publishers. A statement shared by several publishers, or by one not in the list, is said after it, never dropped.
export function sourcesOnce(record, lines) {
  const by = new Map(), closing = [];
  for (const g of sourceGroups(record)) {
    const publisher = g.publisher || g.prefix || "Publisher not stated";
    if (!by.has(publisher)) by.set(publisher, { publisher, items: [], statements: [] });
    const link = classifyLicence(g.licence).link ? "licence given only as a link: " : "";
    by.get(publisher).items.push({ layers: `${g.prefix && g.prefix !== publisher ? `${g.prefix}: ` : ""}${g.layers.join("; ")}${g.note ? ` (${g.note})` : ""}`, licence: g.licence ? `${link}${g.licence}` : "Licence not stated" });
  }
  const same = (a, b) => a.replace(/[.\s]+$/, "").trim() === b.replace(/[.\s]+$/, "").trim();
  for (const l of lines) {
    if (l.from === "credit") continue;
    if (l.from === "licence") { closing.push(l.text.startsWith(OGL_LINE) ? OGL_LINE : l.text); continue; }
    const e = l.publishers.length === 1 ? by.get(l.publishers[0]) : null;
    if (!e) closing.push(l.text); else if (!same(l.text, e.publisher)) e.statements.push(l.text);
  }
  return { entries: [...by.values()].sort((a, b) => a.publisher.localeCompare(b.publisher)), closing };
}
