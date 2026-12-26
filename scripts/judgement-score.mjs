// The judgement score: what the gate's own scoring (scripts/replay-score.mjs) doesn't look at. That one scores the
// checks. This one scores the analyst's single judgement call, from the same run records, in code. No network, no
// model, and no answer sheet except the gate's own scores.json (for flagRecall). Pure functions, so
// test/judgementscore.test.mjs can check them on made-up records.
//
// Four measures, each a property of a run record (review, 29 Nov):
//   words      a flag's risk line says where something is ("on the site", "at the site's edge", "0.69 km from"), and
//              the flag's own evidence says otherwise. Also the reverse: evidence on the site, and the line only
//              says "near".
//   coverage   a must check found something on the site or at its edge, and no flag cites it.
//   flagRecall of the must facts the gate scored found, how many a flag cites (by the feature, or by its check).
//   shape      how many flags, how many at the analyst's limit, how many rest only on things in range.
// And one across runs:
//   stability  the same site screened more than once: do the flags cite the same checks?
//
// It reports and never fails the gate. A threshold comes after Rob has read a few reports (invariant 9: no rule
// added to fix one case).
import { checksFor, sameName } from "./replay-score.mjs";

const ON_RELATIONS = new Set(["within", "crosses", "covers"]);
export const EDGE_KM = 0.05; // adjacent: outside, within 50 m of the edge (js/relation.js; Rob, 26 Nov)
// The analyst's limit: the run records it (flag_limit, from js/ntrrun.js FLAG_LIMIT, 12 since 29 Nov); runs from
// before carry none and had 8.
export const FLAG_LIMIT_BEFORE = 8;
const limitOf = (run) => run.flag_limit ?? FLAG_LIMIT_BEFORE;

// Words that place something, and stated distances: one list with the run's guard (js/placewords.js). Kept narrow
// where the score reads them: a miss is better than a false alarm here.
import { ON_WORDS, EDGE_WORDS, AROUND_WORDS, LOOSE_ON, NEAR_WORDS, statedDistances } from "../js/placewords.js";
import { riskLine } from "../js/relevance.js";
export { statedDistances };

// How one piece of a flag's evidence sits: "on", "edge" or "out", with its distance.
export function sits(e) {
  const d = e.distance_km ?? null;
  if (ON_RELATIONS.has(e.relation) || e.in_search_area || d === 0 && e.relation !== "adjacent") return { where: "on", km: 0 };
  if (e.relation === "adjacent" || (d != null && d <= EDGE_KM)) return { where: "edge", km: d ?? 0 };
  return { where: "out", km: d };
}
const close = (a, b) => Math.abs(a - b) <= Math.max(0.05, 0.1 * b) + 1e-9; // rounding in the line: 0.375 reads "0.38 km"

// Every distance the run measured, for telling "wrong" from "true, but not in this flag's evidence".
function measured(run, features = []) {
  const out = [];
  for (const f of features) if (f?.properties?.role === "evidence" && f.properties.distance_km != null) out.push(f.properties.distance_km);
  for (const c of run.checks || []) {
    if (c.nearest?.distance_km != null) out.push(c.nearest.distance_km);
    for (const k of c.classes || []) if (k.nearest_km != null) out.push(k.nearest_km);
    for (const f of c.features || []) if (f?.distance_km != null) out.push(f.distance_km);
  }
  return out;
}

// One flag's risk line against its own evidence. Returns the faults: [{ flag, kind, said, found }].
//   says_on_site     the line puts something on the site; nothing the flag cites is
//   says_edge        the line puts something at the edge; nothing cited is on the site or within 50 m
//   distance_wrong   a stated distance that nothing the run measured matches
//   distance_uncited a stated distance that's true of the run, but not of anything this flag cites
//   understates      something cited is on the site, and the line says only "near" or "close"
// "the main biodiversity issue", "the largest gap": a finding or a gap ranked by the review.
const RANKING = /\b(?:main|biggest|largest|key|major|critical|principal|greatest|most (?:important|significant|serious))\s+(?:\w+\s+){0,2}(?:issue|risk|constraint|concern|flag|finding|gap|limitation|question)s?\b/gi;
export function wordFaults(flag, all = []) {
  const ev = (flag.evidence || []).filter((e) => e.traced !== false).map((e) => ({ ...sits(e), name: e.name }));
  if (!ev.length) return [];
  // The line as printed: since 29 Nov code writes its place words (riskLine), in metres as the record keeps them.
  const risk = String(riskLine(flag) || "");
  const nearest = Math.min(...ev.map((e) => e.km ?? Infinity));
  const has = (w) => ev.some((e) => e.where === w);
  const faults = [], say = (kind, said, found) => faults.push({ flag: flag.id || null, kind, said, found });
  const on = ON_WORDS.test(risk), edge = EDGE_WORDS.test(risk), around = AROUND_WORDS.test(risk);
  const kmText = (km) => (km === Infinity || km == null ? "no distance" : `${+km.toFixed(2)} km`);
  if (on && !has("on")) say("says_on_site", risk.match(ON_WORDS)[0], `nearest cited evidence ${kmText(nearest)}`);
  if (edge && !on && !has("edge") && !has("on")) say("says_edge", risk.match(EDGE_WORDS)[0], `nearest cited evidence ${kmText(nearest)}`);
  // Understating: something cited is on the site, the line has a "near" word and nothing at all that could mean on it.
  if (!on && !around && has("on") && NEAR_WORDS.test(risk) && !LOOSE_ON.test(risk)) say("understates", risk, `cites ${ev.find((e) => e.where === "on").name || "something"} on the site`);
  for (const s of statedDistances(risk)) {
    const fits = (km) => km != null && (s.kind === "within" ? km <= s.km * 1.001 + 1e-9 : s.kind === "range" ? km >= s.km * 0.9 - 0.05 && km <= s.to_km * 1.1 + 0.05 : close(km, s.km));
    if (ev.some((e) => fits(e.km))) continue;
    say(all.some(fits) ? "distance_uncited" : "distance_wrong", s.text, `nearest cited evidence ${kmText(nearest)}`);
  }
  return faults;
}

// fid → check id, and which checks each flag cites (a check cited whole, or a feature one of its sources returned).
function citeMaps(run) {
  const fidCheck = new Map();
  for (const c of run.checks || []) for (const f of c.features || []) if (f?.fid) fidCheck.set(String(f.fid).toUpperCase(), c.id);
  const flagChecks = (flag) => new Set((flag.evidence || []).filter((e) => e.traced !== false)
    .map((e) => e.check || fidCheck.get(String(e.fid || e.ref || "").toUpperCase())).filter(Boolean));
  return { fidCheck, flagChecks };
}
export function citedChecks(run) {
  const { flagChecks } = citeMaps(run);
  const out = new Set();
  for (const f of run.flags || []) for (const id of flagChecks(f)) out.add(id);
  return out;
}

// Does a check's answer sit on the site or at its edge?
export function checkDirect(c) {
  if (c.state !== "found") return false;
  if (c.search_area) return true;
  if (c.answer === "inside" || c.irz) return c.inside !== false;
  if (c.answer === "classes") return (c.classes || []).some((k) => k.on_site || (k.nearest_km != null && k.nearest_km <= EDGE_KM));
  if (c.answer === "value_at_site") return false; // a depth or a height is a value, not a finding
  const n = c.nearest;
  return !!n && !n.around && (ON_RELATIONS.has(n.relation) || n.relation === "adjacent" || (n.distance_km != null && n.distance_km <= EDGE_KM));
}

// Must checks with something on the site or at its edge that no flag cites; other checks counted only.
export function coverage(run) {
  const cited = citedChecks(run);
  const direct = (run.checks || []).filter(checkDirect);
  const must = direct.filter((c) => c.must);
  return {
    must_direct: must.length,
    must_direct_flagged: must.filter((c) => cited.has(c.id)).length,
    must_direct_unflagged: must.filter((c) => !cited.has(c.id)).map((c) => ({ check: c.id, label: c.label, nearest: c.nearest?.name || null })),
    other_direct: direct.length - must.length,
    other_direct_flagged: direct.filter((c) => !c.must && cited.has(c.id)).length,
  };
}

// Of the must facts the gate scored found (scores.json rows for this site), how many a flag cites: by the feature
// itself (its name among the flag's evidence) or by its check.
export function flagRecall(rows = [], run) {
  const { flagChecks } = citeMaps(run);
  const found = rows.filter((r) => r.fact?.weight === "must" && (r.outcome === "found" || r.outcome === "found_elsewhere"));
  let byName = 0, byCheck = 0; const unflagged = [];
  for (const r of found) {
    // A found row's kind already matched a check, UK first, so the country kinds can only add, never change it.
    const ids = new Set(checksFor(r.fact.kind, "any", r.fact.feature).ids);
    const named = (run.flags || []).some((f) => (f.evidence || []).some((e) => e.traced !== false && r.name && e.name && sameName(r.name, e.name)));
    const checked = (run.flags || []).some((f) => [...flagChecks(f)].some((id) => ids.has(id)));
    if (named) byName++;
    if (named || checked) byCheck++; else unflagged.push({ feature: r.fact.feature, kind: r.fact.kind, found_as: r.name || null, km: r.distance_km ?? null });
  }
  return { must_found: found.length, flagged_by_name: byName, flagged: byCheck, unflagged };
}

export function shape(run) {
  const flags = run.flags || [], cls = (f) => f.relevance?.class || null;
  const direct = flags.filter((f) => ["on_site", "at_edge", "in_search_area"].includes(cls(f))).length;
  return { flags: flags.length, limit: limitOf(run), at_limit: flags.length >= limitOf(run), direct, in_range_only: flags.length - direct,
    beyond_range: flags.filter((f) => cls(f) === "beyond_range").length, not_raised: (run.not_raised || []).length };
}

export function judgeSite(id, record, rows = []) {
  const run = record.tobler_run || {};
  const all = measured(run, record.features || []);
  const words = (run.flags || []).flatMap((f) => wordFaults(f, all));
  const words_by_code = (run.flags || []).filter((f) => f.what).length;
  // Since 29 Nov code writes the place words; where the analyst wrote some anyway, code used its own name for the thing
  // or left the concern off the line. Counted, so the gate shows how often the analyst still reaches for them.
  const overruled = (run.flags || []).filter((f) => f.overruled?.length).map((f) => ({ flag: f.id || null, parts: f.overruled.map((o) => o.part), said: f.overruled.map((o) => o.said) }));
  // The summary, gaps and reasons (22 Dec, V3): what code put right (js/saidcheck.js), and words that rank a finding,
  // which the skill asks for none of and code leaves alone.
  const said_corrected = (run.said_corrected || []).map((c) => ({ where: c.where, check: c.check, said: c.said }));
  const ranked = [...String(run.summary || "").matchAll(RANKING)].map((m) => m[0]);
  return { id, said_corrected, ranked, flags_checked: (run.flags || []).length, words, words_by_code, overruled, coverage: coverage(run), flag_recall: flagRecall(rows, run), shape: shape(run),
    cited_checks: [...citedChecks(run)].sort() };
}

// The same site screened more than once: runs is [{ label, cited: [check ids] }]. Jaccard overlap of the cited
// checks, pair by pair; "always" and "sometimes" say which checks hold steady.
export function stability(runs = []) {
  if (runs.length < 2) return null;
  const sets = runs.map((r) => new Set(r.cited));
  const pairs = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const inter = [...sets[i]].filter((x) => sets[j].has(x)).length, union = new Set([...sets[i], ...sets[j]]).size;
    pairs.push(union ? inter / union : 1);
  }
  const every = new Set(sets.flatMap((s) => [...s]));
  const always = [...every].filter((x) => sets.every((s) => s.has(x))).sort();
  return { runs: runs.map((r) => r.label), overlap: +(pairs.reduce((a, b) => a + b, 0) / pairs.length).toFixed(2), lowest: +Math.min(...pairs).toFixed(2),
    always, sometimes: [...every].filter((x) => !always.includes(x)).sort() };
}

const FAULT_WORDS = { says_on_site: "says on the site; the evidence isn't", says_edge: "says at the edge; the evidence isn't", understates: "evidence on the site; the line says only near",
  distance_wrong: "a distance nothing in the run matches", distance_uncited: "a distance that's in the run, but not in this flag's evidence" };

export function judgementReport(sites, { label = "", steady = null } = {}) {
  const sum = (fn) => sites.reduce((a, s) => a + fn(s), 0);
  const flags = sum((s) => s.flags_checked), faulty = sum((s) => new Set(s.words.map((w) => w.flag)).size);
  const L = [`# Judgement score: ${label}`, "",
    "*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*", "",
    `**Risk lines that disagree with their own evidence:** ${faulty} of ${flags} flags.`,
    `**Must checks with something on the site or at its edge, cited by a flag:** ${sum((s) => s.coverage.must_direct_flagged)} of ${sum((s) => s.coverage.must_direct)}.`,
    `**Must facts the gate found, cited by a flag:** ${sum((s) => s.flag_recall.flagged)} of ${sum((s) => s.flag_recall.must_found)} (${sum((s) => s.flag_recall.flagged_by_name)} by the feature itself, the rest by its check).`,
    `**Said in a summary, a gap or a reason and put right by code:** ${sum((s) => (s.said_corrected || []).length)}. **Summaries that rank a finding or a gap** ("main issue"): ${sites.filter((s) => s.ranked?.length).length} of ${sites.length}.`,
    `**Lines whose place words code wrote:** ${sum((s) => s.words_by_code || 0)} of ${flags}. **Of those, where the analyst wrote place words anyway (overruled):** ${sum((s) => (s.overruled || []).length)}.`,
    `**Screens at the analyst's flag limit** (${[...new Set(sites.map((s) => s.shape.limit))].join(" or ")}): ${sites.filter((s) => s.shape.at_limit).length} of ${sites.length}.`, "",
    "| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |", "|---|---|---|---|---|---|---|---|",
    ...sites.map((s) => `| ${s.id} | ${s.shape.flags} | ${new Set(s.words.map((w) => w.flag)).size} | ${s.coverage.must_direct_flagged} of ${s.coverage.must_direct} | ${s.flag_recall.flagged} of ${s.flag_recall.must_found} | ${s.shape.direct} | ${s.shape.in_range_only} | ${s.shape.at_limit ? "yes" : "no"} |`), ""];
  const list = (title, rows) => { if (rows.length) L.push(`## ${title}`, "", ...rows, ""); };
  list("Risk lines that disagree with their evidence", sites.flatMap((s) => s.words.map((w) => `- ${s.id} ${w.flag}: ${FAULT_WORDS[w.kind]}. Said: "${w.said}". ${w.found}.`)));
  list("Said in the summary, a gap or a reason, and put right by code", sites.flatMap((s) => (s.said_corrected || []).map((c) => `- ${s.id} ${c.where} (${c.check}): ${c.said ? `"${c.said}"` : "left out; added by code"}`)));
  list("Analyst place words overruled", sites.flatMap((s) => (s.overruled || []).map((o) => `- ${s.id} ${o.flag}: ${o.parts.map((p, i) => `${p === "what" ? "the thing's name replaced by the check's" : "the concern left off the line"} (said "${o.said[i]}")`).join("; ")}.`)));
  list("Must checks with something on the site or at its edge, in no flag", sites.flatMap((s) => s.coverage.must_direct_unflagged.map((c) => `- ${s.id}: ${c.label || c.check}${c.nearest ? ` (${c.nearest})` : ""}`)));
  list("Must facts the gate found, in no flag", sites.flatMap((s) => s.flag_recall.unflagged.map((u) => `- ${s.id}: ${u.feature} (${u.kind})${u.km != null ? `, ${u.km} km` : ""}`)));
  if (steady?.length) {
    L.push("## The same site, screened more than once", "", `Runs: ${steady[0].runs.join(", ")}. Overlap is the share of cited checks two runs have in common (1 is identical). Runs with different labels may differ in code as well as in the model's call; a true repeat is the same commit screened again.`, "",
      "| Site | Overlap | Lowest pair | Cited every time | Cited in some runs only |", "|---|---|---|---|---|",
      ...steady.map((s) => `| ${s.id} | ${s.overlap} | ${s.lowest} | ${s.always.length} | ${s.sometimes.join(", ") || "none"} |`), "");
  }
  L.push("## What this doesn't measure", "", "- Whether a flag matters, or its next step is right: that's the consultant's judgement.",
    "- A line naming two things (\"a monument and a listed building on the site\") passes if either is on the site.",
    "- The summary and the \"why\" text: only the risk line, which is what the card, the map key and the report print.",
    "- Since 29 Nov the line's place words are code's, so a fault in it is code's or a fault in the analyst's what or concern that the guard missed.", "");
  return L.join("\n");
}

// node scripts/judgement-score.mjs --label=<gate label> [--also=<label>,<label>]   [--dir=<set>]   (reads tobler-skills' eval/replay/runs/, writes judgement.md and judgement.json there)
if (import.meta.url === `file://${process.argv[1]}`) {
  const { readFileSync, writeFileSync, existsSync } = await import("node:fs");
  const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
  const { PRIVATE_DIR } = await import("./private-skills.mjs");
  const DIR = `${(arg("dir") || `${PRIVATE_DIR}/eval/replay`).replace(/\/$/, "")}/runs/`;
  const label = arg("label") || JSON.parse(readFileSync(`${DIR}latest.json`, "utf8")).label;
  const also = (arg("also") || "").split(",").filter(Boolean);
  const read = (l, f) => (existsSync(`${DIR}${l}/${f}`) ? JSON.parse(readFileSync(`${DIR}${l}/${f}`, "utf8")) : null);
  const scores = read(label, "scores.json") || [];
  const sites = scores.map((s) => judgeSite(s.id, read(label, `${s.id}.json`).record, s.rows));
  const steady = also.length ? sites.map((s) => {
    const runs = [{ label, cited: s.cited_checks }, ...also.map((l) => { const r = read(l, `${s.id}.json`); return r ? { label: l, cited: [...citedChecks(r.record.tobler_run)] } : null; }).filter(Boolean)];
    const st = stability(runs); return st ? { id: s.id, ...st } : null;
  }).filter(Boolean) : null;
  const report = judgementReport(sites, { label, steady });
  writeFileSync(`${DIR}${label}/judgement.json`, JSON.stringify({ label, sites, steady }, null, 1));
  writeFileSync(`${DIR}${label}/judgement.md`, report);
  console.log(report);
}
