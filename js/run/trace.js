// Reading the analyst's answer and tracing its flags to the run's evidence (moved from js/ntrrun.js, H14, 14 Dec 2026; no logic changed).
import { CONF_ORDER, SEV_ORDER, bandOf, sevRank } from "../ntrrun.js";
import * as K from "../checks.js";
import { SEARCH_BAND } from "../siterole.js";
import { TOPIC_IDS, topicOf } from "../findings.js";
import * as U from "../units.js";
import { checkMaps, compareFlags, flagWords, relevanceOf, riskLine } from "../relevance.js";
import { findingId } from "./ids.js";
import { nearestOf } from "../statement.js";
import { positionsOf } from "../query.js";
import { layerReadResult } from "../statement.js";
import { relationPart } from "../relation.js";
import { runBand } from "../reach.js";

// A plain summary written in code from a result's decision, flags and gaps, for when the analyst's own write-up was
// cut off and only the result could be recovered. It says only what the result says.
export function summaryFromResult(json) {
  const lines = [];
  if (json?.decision) lines.push(`Decision: ${String(json.decision).trim()}.${json.decision_why ? ` ${String(json.decision_why).trim()}` : ""}`);
  const flags = Array.isArray(json?.flags) ? json.flags : [];
  if (flags.length) {
    lines.push("", flags.some((f) => f.severity) ? "Flags, most serious first:" : "Flags:");
    const rank = (f) => (SEV_ORDER[f.severity] ?? 3) * 3 + (CONF_ORDER[f.confidence] ?? 2);
    for (const f of [...flags].sort((a, b) => rank(a) - rank(b))) lines.push(`- ${f.relevance ? riskLine(f, (km) => U.dist(km, "metric")) : f.what ? [f.what, f.concern].filter(Boolean).join(": ") : f.risk}${f.next_step ? `. Next step: ${f.next_step}` : ""}`);
  } else lines.push("", "No flags raised.");
  const gaps = Array.isArray(json?.data_gaps) ? json.data_gaps.length : 0;
  if (gaps) lines.push("", `${gaps} gap${gaps === 1 ? "" : "s"} noted: see the gaps.`);
  lines.push("", "(AI review's write-up was cut off, so this summary was put together from its result.)");
  return lines.join("\n");
}
// The last ```json block in the reply (or the last {...} that parses).
export function parseResult(text) {
  const t = String(text || "");
  const re = /```(?:json)?\s*([\s\S]*?)```/g;
  const blocks = [];
  for (let m; (m = re.exec(t));) blocks.push({ body: m[1], start: m.index });
  for (const b of blocks.reverse()) { try { return { json: JSON.parse(b.body), summary: t.slice(0, b.start).trim() }; } catch { /* try the one before */ } }
  const i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i >= 0 && j > i) { try { return { json: JSON.parse(t.slice(i, j + 1)), summary: t.slice(0, i).trim() }; } catch { /* fall through */ } }
  return { json: null, summary: t.trim() };
}

// What the analyst named for the atlas search after the run: at most three, each { what, words, topic }.
export function readLookFor(v) {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => x && typeof x === "object" && x.what).slice(0, 3).map((x) => ({
    what: String(x.what).replace(/\s+/g, " ").trim().slice(0, 80),
    words: (Array.isArray(x.words) ? x.words : [x.words]).map((w) => String(w || "").replace(/\s+/g, " ").trim().slice(0, 40)).filter((w) => w.length >= 3).slice(0, 3),
    topic: TOPIC_IDS.includes(x.topic) ? x.topic : "context",
  })).filter((x) => x.words.length);
}

// Flags cite evidence by id (plan item 1, 25 Nov): an evidence feature the run holds (E7, from the tool output's ref
// or the checks' lines) or a check that found something (its id, e.g. heritage.listed-buildings). Code fills in the
// name, distance, source, licence and date; the analyst never retypes them. A citation that doesn't resolve is kept
// as untraced, and a flag with nothing traced isn't raised: it becomes a gap (Rob, 25 Nov: "nothing disappears
// without a trace"). Before 25 Nov evidence was matched by name and distance after the fact: 43 of 296 items failed.
export const ID_LIKE = /^E\d+$|^[a-z][\w-]*(\.[\w-]+)+$/i; // E7, or a check id such as heritage.listed-buildings
// The value checks, by what they read (the card and seaMatters look for these words).
export const FROM_VALUES = { "topo.water-depth": "water depth", "topo.elevation": "elevation", "material.vessel-traffic": "vessel traffic" };
export const refOf = (e) => (typeof e === "string" ? e : e && typeof e === "object" ? (e.ref || e.id || null) : null);
// Where a check's finding is: on the site for a value or an inside answer, else the nearest it counted.
export function checkKm(c, sea) {
  if (c.answer === "value_at_site") return c.id === "material.vessel-traffic" && sea?.traffic?.busiest ? sea.traffic.busiest.distance_km : 0;
  if (c.answer === "inside" || c.irz) return c.inside === false ? null : 0;
  if (c.answer === "classes") { const ks = (c.classes || []).map((x) => (x.on_site ? 0 : x.nearest_km)).filter((v) => v != null); return ks.length ? Math.min(...ks) : null; }
  // A network layer present counts as the check's nearest where it's nearer (on the site: 0; the statement step).
  const n = nearestOf(c);
  return n ? (n.around ? 0 : n.distance_km) : null;
}
export function resolveRef(e, byFid, byCheck, d, sea) {
  const id = String(refOf(e) || "").trim().replace(/^\[|\]$/g, "");
  if (!ID_LIKE.test(id)) return { ref: (typeof e === "object" && e ? String(e.name || e.ref || e.id || "") : String(e || "")).slice(0, 120), traced: false, why: "not cited by id" };
  const p = byFid.get(id.toUpperCase());
  if (p) return { ref: p.fid, name: p.name, distance_km: p.distance_km, band: bandOf(p, d), ...(p.surrounds || p.in_search_area ? {} : relationPart(p)), dataset: p.dataset, publisher: p.publisher, licence: p.licence, checked: p.checked_at, fid: p.fid, traced: true,
    ...(p.in_search_area ? { in_search_area: true, ...(p.coverage != null ? { coverage: p.coverage } : {}), ...(p.side ? { side: p.side } : {}) } : {}) };
  const c = byCheck.get(id);
  if (c && c.state === "found") {
    const km = checkKm(c, sea);
    const srcs = (c.sources?.length ? c.sources : c.source ? [c.source] : []).filter((x) => x?.dataset && x.state !== "not_checked");
    return { ref: c.id, check: c.id, ...(FROM_VALUES[c.id] ? { from_values: FROM_VALUES[c.id] } : {}), name: `${c.label}: ${K.checkLine(c)}`.slice(0, 320), distance_km: km, band: km == null ? null : km === 0 ? (c.search_area ? SEARCH_BAND : "on site") : runBand(km, d),
      dataset: srcs.map((x) => x.dataset).join("; "), publisher: [...new Set(srcs.map((x) => x.publisher).filter(Boolean))].join("; "),
      licence: [...new Set(srcs.map((x) => x.licence).filter(Boolean))].join("; "), checked: srcs[0]?.checked_at || null, traced: true };
  }
  return { ref: id, traced: false, why: c ? `the check came back ${c.state === "none" ? "none found" : "not checked"}` : "not in this analysis" };
}

// Linkages opened by the rule keep its order (js/linkages.js: likely first, then stronger, then nearer), so their numbers don't
// move with the AI's severity; one the AI raised from a brought-in layer comes after them. 0 where neither is a rule's.
const byRule = (a, b) => { const n = (f) => (f.linkage?.opened ? Number(f.linkage.opened.slice(1)) : Infinity), x = n(a), y = n(b); return x === y ? 0 : x - y; };
// Returns { flags, not_raised }. evidence: the run's evidence features; ctx.checks: the run's check results.
// relevance: the topic order, for a screen ordered and badged by relevance (package E): the flag's class is set in code
// from its evidence, and the analyst's severity and confidence, if it sent any, aren't kept. Without it (a study, an
// old record) the order is severity, then confidence, as before.
export function traceResult(flags, evidence, d, { checks = [], sea = null, relevance = null } = {}) {
  const byFid = new Map(evidence.map((f) => [String(f.properties.fid).toUpperCase(), f.properties]));
  const byCheck = new Map((checks || []).map((c) => [c.id, c]));
  // A part of a counted entity (one designation in pieces: fault 64) is cited as the entity, once (the entity, step 5).
  const headOf = new Map();
  // A row that is itself a check's listed feature (another check counted it on its own) is cited as itself.
  const heads = new Set((checks || []).flatMap((c) => (c.features || []).map((f) => String(f.fid || "").toUpperCase())));
  for (const c of checks || []) for (const f of c.features || []) for (const pf of f.part_fids || []) if (f.fid && !heads.has(String(pf).toUpperCase())) headOf.set(String(pf).toUpperCase(), f.fid);
  const partsOf = new Map((checks || []).flatMap((c) => (c.features || []).filter((f) => f.fid && f.part_fids?.length).map((f) => [String(f.fid).toUpperCase(), f.part_fids])));
  const raw = new Map(); // traced flag → the analyst's own flag, for its what and concern
  const all = (flags || []).map((flag) => {
    const refs = (Array.isArray(flag.evidence) ? flag.evidence : []).map((e) => { const id = String(refOf(e) || "").trim().replace(/^\[|\]$/g, "").toUpperCase(); return headOf.has(id) ? headOf.get(id) : e; });
    const ev = refs.map((e) => resolveRef(e, byFid, byCheck, d, sea)).filter((e, i, a) => !e.fid || a.findIndex((x) => x.fid === e.fid) === i);
    const traced = ev.filter((e) => e.traced);
    const dists = traced.map((e) => e.distance_km).filter((v) => v != null);
    return {
      risk: String(flag.risk || [flag.what, flag.concern].filter(Boolean).join(": ")).trim(), theme: topicOf(flag.topic || flag.theme),
      ...(flag.linkage && typeof flag.linkage === "object" ? { linkage: {
        source: String(flag.linkage.source || "").slice(0, 160), pathway: String(flag.linkage.pathway || "").slice(0, 160), receptor: String(flag.linkage.receptor || "").slice(0, 160),
        rating: ["likely", "possible"].includes(flag.linkage.rating) ? flag.linkage.rating : "possible",
        ...(flag.linkage.opened ? { opened: flag.linkage.opened } : {}), ...(flag.linkage.doubt ? { doubt: String(flag.linkage.doubt).slice(0, 300) } : {}) } } : {}),
      ...(relevance ? {} : { confidence: CONF_ORDER[flag.confidence] != null ? flag.confidence : "low",
        severity: SEV_ORDER[flag.severity] != null ? flag.severity : null }), why: flag.why || "",
      next_step: String(flag.next_step || "").trim(), evidence: traced,
      // Every part of a cited entity, so the map highlights and the link keeps each part's shape (Fable, step 5).
      fids: [...new Set(traced.flatMap((e) => (e.fid ? [e.fid, ...(partsOf.get(String(e.fid).toUpperCase()) || [])] : [])))], nearest_km: dists.length ? Math.min(...dists) : null, traced: traced.length, untraced: ev.length - traced.length,
      ...(ev.length > traced.length ? { untraced_refs: ev.filter((e) => !e.traced).map((e) => `${e.ref || "?"} (${e.why})`) } : {}),
    };
  }).map((f, i) => (raw.set(f, (flags || [])[i]), f));
  const maps = relevance ? checkMaps(checks || [], evidence) : null;
  const kept = all.filter((f) => f.traced > 0)
    .map((f, i) => (relevance ? withWords({ ...f, relevance: relevanceOf(f.evidence, maps), _i: i }, raw.get(f), checks) : f))
    .sort(relevance ? compareFlags(relevance) : (a, b) => byRule(a, b) || sevRank(a) - sevRank(b) || CONF_ORDER[a.confidence] - CONF_ORDER[b.confidence] || (a.nearest_km ?? 1e9) - (b.nearest_km ?? 1e9))
    // Finding IDs follow the order shown, so F-01 is the same on the card, the map, the download and later the PDF.
    .map(({ _i, ...f }, i) => ({ id: findingId(i), ...f }));
  const not_raised = all.filter((f) => f.traced === 0).map((f) => ({ risk: f.risk, theme: f.theme, refs: f.untraced_refs || [] }));
  return { flags: kept, not_raised };
}
// A screen's flag (step 2, 29 Nov): the analyst's what and concern, checked, with risk kept as the line in metres for
// anything that still reads it. Every output builds the line itself with riskLine, in the person's units.
// checks: the run's check results, so a flag named after a check that found nothing reads as what it found (F98).
export function withWords(f, analyst, checks = null) {
  const w = flagWords(analyst || f, f.relevance, f, checks);
  const out = { ...f, ...w };
  if (!w.concern) delete out.concern;
  return { ...out, risk: riskLine(out, (km) => U.dist(km, "metric")) };
}
export const traceFlags = (flags, evidence, d, ctx = {}) => traceResult(flags, evidence, d, ctx).flags;
// The gap line for a flag that wasn't raised.
export const notRaisedGap = (n) => `Not raised as a flag, because its evidence didn't trace to anything this analysis found: ${n.risk.replace(/[.\s]+$/, "")}`;

// What the tools actually checked, from their replies (ground truth for the card, beside the model's own list).
export function checkedFrom(tool, input, out) {
  const q = input.query ? { query: input.query } : {};
  if (tool === "get_data") {
    if (!out) return null;
    return { ...q, evidence: input.theme || "", dataset: out.dataset || input.dataset, publisher: out.publisher || "", licence: out.licence || "", checked_at: out.checked_at,
      // A sample with nothing in reach isn't "none in dataset" (the query, fault 77): js/query.js says which word.
      ...layerReadResult(out), count: out.within_distance || 0, ...(out.geodesy ? { positions: positionsOf({ geodesy: out.geodesy }) } : {}),
      ...(out.outline_detail && !out.not_checked ? { outline_detail: out.outline_detail } : {}),
      // How many features the service sent for the box, before any filter or reach (F101, 14 Dec): without it a
      // "none" can't be told apart afterwards from a service that sent nothing at all.
      ...(!out.not_checked && out.returned_by_service != null ? { returned_by_service: out.returned_by_service } : {}),
      // Who read it (invariant 15, phase 2): the publisher's service, the atlas, or the atlas after the publisher failed.
      ...(!out.not_checked && out.read_by ? { read_by: out.read_by } : {}) };
  }
  if (tool === "find_features_near") {
    if (!out) return null;
    const srcs = out.sources || [];
    const failed = srcs.filter((s) => s.not_checked || s.error).map((s) => `${s.source}: ${s.not_checked || s.error}`);
    return { ...q, evidence: input.theme || "", dataset: `${input.feature_type} (atlas and OpenStreetMap)`, publisher: srcs.map((s) => s.source).join(", "), licence: "",
      result: out.found ? "features" : failed.length === srcs.length && srcs.length ? "not checked" : "none in dataset", count: out.found || 0, ...(failed.length ? { why: failed.join("; ").slice(0, 300) } : {}) };
  }
  if (tool === "find_data" && out?.not_checked) return { evidence: input.text, dataset: `catalogue search "${input.text}"`, publisher: "AI Living World Atlas", result: "not checked", why: out.not_checked };
  return null;
}

