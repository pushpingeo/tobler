// The contamination desk study's report, in the reports' new shape (V3 and V7, 23 Dec 2026): what each part says, worked out
// from the run record. No DOM, so it's tested apart from the page (js/deskreportview.js draws it). One order: the answer,
// the site today, the site on old maps, what was found and who to ask, then what's behind it.
//
// Who writes what (Rob's choice by card, 23 Dec): code writes the opening, the figures and the tables, the same every time from the
// same record; the AI review's words explain each linkage and what to do about it, and are said to be its own.
// The style is the house style: lead with what matters, say a thing once, the number and not the adjective, no tool talk.
import { whereWords, distanceWords, heldToPrecision, isOnSite } from "./relation.js";
import { andList } from "./words.js";
import { kmMetric as metres } from "./units.js";
import { checksView } from "./checks.js";
import { partlyRead, kindList, statementOf, sourceWords, areaShare } from "./statement.js";
import { editionsOf, OLD_MAPS_CHECK } from "./oldmaps.js";

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
const low = (s) => (s && /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s || "");
const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
// How much of what a consultant's own study finds this one found: ten sites in Great Britain with a published Phase 1 report, five
// used while it was built (11 of 63) and five kept back and run once (4 of 91), 26 Dec 2026. Said on the report's first page and on
// help/contamination.html (Rob, 26 Dec). The counts change only with a new run on sites not used before.
export const TESTED = "Early version. We tried it on ten sites in Great Britain where a consultant's own desk study is published. It found 15 of the 154 possible sources of contamination they named. Most of the rest come from later maps, commercial databases or a site visit, which it doesn't have. Use it as a first look, not in place of a desk study.";
// The same on the study's card, which people read first and may quote (Rob, 1 Jan; the reviewer's words).
export const TESTED_SHORT = "Early version: it found 15 of 154 sources named in consultants' own studies of ten sites. Expect missing sources. It doesn't replace a desk study.";

export const countWords = (n, one, many = one && `${one}s`) => `${NUMBERS[n] || n} ${n === 1 ? one : many}`;
export const listWords = andList;

export const isDeskStudy = (run) => run?.study?.id === "contamination-desk-study" && Array.isArray(run.checks);

// How far off a thing is, as the table and the figures say it. A position good only to 150 m never says 20 m.
export function farWords(f, dist = metres) {
  if (f.on_edge) return "At the edge";
  if (isOnSite(f)) return "On the site";
  if (f.distance_km == null) return "";
  if (heldToPrecision(f)) return cap(distanceWords(f, dist));
  return dist(f.distance_km);
}
const groupOf = (run, id) => (run.study.groups.find((g) => g.id === id)?.checks || []).map((c) => run.checks.find((r) => r.id === c)).filter(Boolean);

// The evidence a linkage's source rests on: the nearest thing it cites that a source check counted (a works, a permit, a tip),
// not an area the site lies in (a coal mining zone has a layer's words for a name). Null when it cites none.
export function sourceEvidence(run, flag) {
  return sourcesOf(run, flag)[0] || null;
}

// Everything a linkage's source check counted that it cites, nearest first.
const sourcesOf = (run, flag) => {
  const src = new Set(groupOf(run, "sources").filter((c) => c.answer === "count_by_band").flatMap((c) => (c.features || []).flatMap((f) => [f.fid, ...(f.part_fids || [])])).filter(Boolean));
  return (flag.evidence || []).filter((e) => e.fid && !e.check && src.has(e.fid)).sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9));
};
// A source that's an area the site lies in, not a place on the map: a coal mining risk area ({ label, share }). Only where the
// linkage names no such place. Saying "not mapped" there hid the fact a mining report turns on (F185).
export function sourceArea(run, flag) {
  if (sourceEvidence(run, flag)) return null;
  const cited = new Set((flag.evidence || []).map((e) => e.check).filter(Boolean));
  for (const c of groupOf(run, "sources")) {
    if (!cited.has(c.id) || c.state !== "found") continue;
    const st = statementOf(c);
    if (st.inside) return { label: c.label, share: st.share ?? null };
  }
  return null;
}
// A linkage's source and where it lies, in one line for the card. The report says the same in its figure (linkages, below).
export function sourceLine(run, flag, dist = metres) {
  const all = sourcesOf(run, flag), e = all[0];
  if (!e) return sourceWords({ area: sourceArea(run, flag) });
  const far = farWords(e, dist);
  const where = far === "On the site" ? (e.precision_m ? "mapped on the site" : "on the site") : /^(At|Within)/.test(far) ? low(far) : far ? `${far} away` : "";
  return sourceWords({ name: e.name, where, more: all.length - 1 });
}

// The opening: the decision in the study's own words, what it rests on, and what couldn't be read.
export function opening(run, dist = metres) {
  const value = run.decision?.value || "";
  const flags = run.flags || [], sources = groupOf(run, "sources"), un = sources.filter((c) => c.state === "not_checked");
  const seen = new Map();
  for (const f of flags) { const e = sourceEvidence(run, f); if (e && !seen.has(e.name)) seen.set(e.name, e); }
  const from = [...seen.values()].sort((a, b) => a.distance_km - b.distance_km).slice(0, 3);
  const lead = !run.decision ? "This study has no recorded decision." : `${cap(value)}.`;
  const lines = [];
  if (flags.length) {
    const what = flags.some((f) => f.linkage?.rating === "likely") ? "contaminant linkage" : "possible contaminant linkage";
    lines.push(`${cap(countWords(flags.length, what))} ${flags.length === 1 ? "was" : "were"} found, and none is confirmed.`);
    if (from.length) lines.push(`${from.length === 1 ? "The nearest source is" : "The nearest sources are"} ${listWords(from.map((e) => `${e.name} (${low(placeOf(e, dist))})`))}.`);
  } else lines.push(un.length ? "No linkage was found in the records that could be read." : `${cap(countWords(sources.length, "source record"))} ${sources.length === 1 ? "was" : "were"} read for this place, and no linkage was found.`);
  if (!flags.length) lines.push("That isn't a clean bill of health: a past use that no record shows wouldn't appear here.");
  if (un.length) lines.push(`${cap(countWords(un.length, "source record"))} couldn't be read: ${listWords(un.map((c) => low(c.label)))}.`);
  const part = sources.filter((c) => c.state !== "not_checked" && partlyRead(c));
  if (part.length) lines.push(`${cap(listWords(part.map((c, i) => (i ? low(c.label) : c.label))))} ${part.length === 1 && !/s$/.test(part[0].label) ? "was" : "were"} only partly read.`);
  return { lead, text: lines.join(" ") };
}
const placeOf = (e, dist) => whereWords(e, dist) || (heldToPrecision(e) ? distanceWords(e, dist) : dist(e.distance_km));

// Each linkage: the figure beside it (how far its source is; how much of the site a risk area covers, where that's the source;
// "Not mapped" where it names no source a check found, never the distance of whatever else it cites), its parts, and the AI review's words.
export function linkages(run, dist = metres) {
  return (run.flags || []).map((f) => {
    const e = sourceEvidence(run, f), a = e ? null : sourceArea(run, f), l = f.linkage || {};
    return { id: f.id, figure: e ? farWords(e, dist) : a ? cap(areaShare(a)) : "Not mapped", source: cap(l.source || f.risk), pathway: l.pathway || "", receptor: l.receptor || "",
      rating: l.rating || "", confidence: f.confidence || "", risk: f.risk, why: f.why || "", next: f.next_step || "" };
  });
}

// The places on the maps, each with a letter of its own (Rob, 23 Dec: two quarries both marked "1, 2" said nothing). A number
// is a linkage, a letter is a place; one place can be in several linkages. evidence: the rows the maps draw, one place's
// parts sharing an entity_group. Lettered in the linkages' order, each one's sources first, then by distance.
export function places(run, evidence) {
  const src = new Set(groupOf(run, "sources").flatMap((c) => (c.features || []).flatMap((f) => [f.fid, ...(f.part_fids || [])])).filter(Boolean));
  const keyOf = (p) => p.entity_group || p.fid, drawn = new Map(evidence.map((f) => [f.properties.fid, f.properties])), members = new Map();
  for (const p of drawn.values()) members.set(keyOf(p), [...(members.get(keyOf(p)) || []), p]);
  const out = new Map();
  for (const f of run.flags || []) {
    const cited = [...new Set((f.evidence || []).filter((e) => e.fid && !e.check && drawn.has(e.fid)).map((e) => keyOf(drawn.get(e.fid))))]
      .map((key) => ({ key, parts: members.get(key) })).map((x) => ({ ...x, source: x.parts.some((p) => src.has(p.fid)), km: Math.min(...x.parts.map((p) => p.distance_km ?? 1e9)) }));
    for (const x of cited.sort((a, b) => b.source - a.source || a.km - b.km)) {
      if (!out.has(x.key)) out.set(x.key, { letter: letterOf(out.size), name: cap(x.parts[0].name), fids: x.parts.map((p) => p.fid), linkages: [] });
      out.get(x.key).linkages.push(f.id);
    }
  }
  return [...out.values()];
}
const letterOf = (n) => (n < 26 ? "" : String.fromCharCode(64 + Math.floor(n / 26))) + String.fromCharCode(65 + (n % 26));

// The table of sources: everything the source checks found, nearest first, with what it is, how far, and which linkage
// it's in. limit: how many rows are shown; the rest are counted, never dropped in silence.
export function sourceRows(run, dist = metres, { limit = 24 } = {}) {
  const inFlag = new Map();
  for (const f of run.flags || []) for (const e of f.evidence || []) if (e.fid) inFlag.set(e.fid, [...(inFlag.get(e.fid) || []), f.id]);
  const rows = [];
  for (const c of groupOf(run, "sources")) for (const f of c.features || []) {
    if (c.answer !== "count_by_band") continue;
    const ids = [...new Set([f.fid, ...(f.part_fids || [])].flatMap((x) => inFlag.get(x) || []))].sort();
    rows.push({ name: cap(f.name), what: cap(f.say || String(f.detail || low(c.label)).replace(/_/g, " ")), far: farWords(f, dist), km: f.distance_km ?? 0, record: c.label, check: c.id, linkages: ids, fids: [f.fid, ...(f.part_fids || [])] });
  }
  rows.sort((a, b) => a.km - b.km || (a.name < b.name ? -1 : 1));
  // A linkage's source is always in the table, however many nearer things there are.
  const top = rows.slice(0, limit), late = rows.slice(limit).filter((r) => r.linkages.length);
  const more = Math.max(0, rows.length - top.length - late.length);
  const total = groupOf(run, "sources").reduce((n, c) => n + (c.answer === "count_by_band" ? c.features?.length || 0 : 0), 0);
  // A shared link carries ten of a check's features: the counts say how many there were.
  const counted = groupOf(run, "sources").reduce((n, c) => n + (c.answer === "count_by_band" && c.state === "found" ? c.features_total ?? c.features?.length ?? 0 : 0), 0);
  return { rows: [...top, ...late], more: more + Math.max(0, counted - total) };
}
// Checks that answer in words (coal mining, flood zones, homes): the check's own line, one owner (js/statement.js).
export function answerRows(run, group, units = "metric") {
  const view = checksView(run, units)?.groups.find((g) => g.topic === group);
  const byId = new Map(run.checks.map((c) => [c.id, c]));
  return (view?.items || []).filter((i) => i.state !== "not_checked" && (group !== "sources" || byId.get(i.id)?.answer !== "count_by_band" || i.state === "none")).map((i) => ({ label: i.label, line: i.line, state: i.state, source: i.source }));
}

// What wasn't checked, why, and who holds it. ask: the study's entry in the profile (who_to_ask, regulators).
export function notChecked(run, ask = {}) {
  const nation = nationOf(run), regulator = ask.regulators?.[nation] || "The environment regulator";
  const groups = new Set(run.study.groups.flatMap((g) => g.checks));
  return run.checks.filter((c) => c.state === "not_checked" && groups.has(c.id)).map((c) => ({ id: c.id, label: c.label, why: String(c.why || "").replace(/\.$/, ""), ask: (ask.who_to_ask?.[c.id] || "").replace("{regulator}", regulator) }));
}
// The nation the site is in, from the layers that answered for one nation alone.
export function nationOf(run) {
  const seen = new Map();
  for (const c of run.checks || []) for (const s of [c.source, ...(c.sources || [])]) if (["England", "Scotland", "Wales", "Northern Ireland"].includes(s?.region)) seen.set(s.region, (seen.get(s.region) || 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

// The AI review's own notes on limits, without those that repeat the not-checked table.
export function otherLimits(run) {
  const words = (x) => new Set(String(x).toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4 && w !== "checked"));
  const listed = notChecked(run).map((g) => words(g.label));
  return (run.data_gaps || []).filter((g) => !(/n[o']t (been )?checked|unchecked|couldn't be/i.test(g) && listed.some((n) => { const w = words(g); return [...n].filter((x) => w.has(x)).length >= Math.min(2, n.size); })));
}

// A shared link that holds none of the old maps' records though the run found some.
export function marksNotCarried(record) {
  const r = record.tobler_run, c = (r.checks || []).find((x) => x.id === OLD_MAPS_CHECK);
  return !!r.shared && !!(c?.features_total || c?.count) && !(record.features || []).some((f) => f.properties?.details?.map);
}

// What an edition's caption says was found on it, never "none" where it wasn't read (F127). n: the past uses on it; reach: in words.
export function editionNote(e, reach) {
  const n = e.found.length, r = e.reading, some = r.read === "part";
  if (r.read === "none" && !n) return r.no_sheet ? "The library holds no sheet of this edition here, so there was nothing to read." : "Not checked: this edition hasn't been read here.";
  const lead = n ? `${cap(countWords(n, "past use"))} found on this map within ${reach}.` : `No past use found ${some ? "on the part of this map that was read" : `on this map within ${reach}`}.`;
  return [lead, some && n ? "Only part of this area was read." : "", r.not_for.length ? `Not looked for on it, so not checked: ${kindList(r.not_for)}.` : ""].filter(Boolean).join(" ");
}
// The old maps section: each edition, with what the study found on it.
export function oldMapParts(record) {
  const rows = new Map((record.features || []).map((f) => [f.properties?.fid, f.properties]));
  return editionsOf(record).map((e) => ({ ...e, found: e.fids.map((id) => rows.get(id)).filter(Boolean).sort((a, b) => a.distance_km - b.distance_km).map((p) => ({ fid: p.fid, name: p.name, tile: p.details?.map_tile || null })) }));
}
