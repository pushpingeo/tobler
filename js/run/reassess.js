// Re-assessing a run at a new distance, and its headline (moved from js/ntrrun.js, H14, 14 Dec 2026; no logic changed).
import { settleSaid } from "../saidcheck.js";
import * as CC from "../countryconfig.js";
import * as K from "../checks.js";
import * as U from "../units.js";
import { applySearchArea, reword, whereText } from "../siterole.js";
import { bandOf, isArea, roomy, screenPrompt } from "../ntrrun.js";
import { budgetLines } from "../areabudget.js";
import { headlineOf, headlineFor, isRelevanceRun, riskLine } from "../relevance.js";
import { isLegacy, kmText, reachLine, runDistancesLine } from "../reach.js";
import { lineKeys } from "../lines.js";
import { netWords } from "../developable.js";
import { notRaisedGap, parseResult, traceResult } from "./trace.js";
import { readDecision, settleDecision, settleScreen } from "../industry.js";
import { topicOf } from "../findings.js";

export const evidenceOf = (record) => record.features.filter((f) => f.properties.role === "evidence");

// The slider: findings up to km, nearest first.
export function evidenceWithin(record, km) {
  return evidenceOf(record).filter((f) => f.properties.distance_km != null && f.properties.distance_km <= km + 1e-9)
    .sort((a, b) => a.properties.distance_km - b.properties.distance_km);
}

// "First school at 1.3 km": the nearest finding of each topic within km.
export function nearestByTheme(record, km) {
  const out = new Map();
  for (const f of evidenceWithin(record, km)) if (!f.properties.surrounds && !out.has(topicOf(f.properties.theme))) out.set(topicOf(f.properties.theme), f.properties);
  return [...out.entries()].map(([theme, p]) => ({ theme, name: p.name, distance_km: p.distance_km }));
}

// Whether a flag's traced evidence is all beyond km (the flag still stands as written; the card says so).
export function flagBeyond(flag, km) {
  if (!flag.fids?.length) return false;
  return flag.nearest_km != null && flag.nearest_km > km + 1e-9;
}

// Rows the model would read as one line (the same source, name, kind and band: radon's 1 km cells, a flood layer's
// polygons, each its own row since step 3 keyed rows by the publisher's id), sent once at the nearest, with how many
// there are. Only what the model reads: the record keeps every row, and the ref cited is a real one.
export function sameLines(ev) {
  const by = new Map();
  const keys = lineKeys(ev);
  for (const e of [...ev].sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9))) {
    const k = keys.get(e);
    const had = by.get(k);
    if (had) had.rows = (had.rows || 1) + 1; else by.set(k, { ...e });
  }
  return [...by.values()];
}
// Re-assess on tap: the stored evidence within km, no new fetching, one model call without tools.
export async function reassess({ record, km, skill, callClaude: call, now = () => new Date().toISOString() }) {
  const callClaude = roomy(call);
  const run = record.tobler_run;
  // An old run (near/close/wider) narrows its bands as before; a new one keeps its ladder, and only the distance the
  // flags are written for changes.
  const legacy = isLegacy(run);
  const d = legacy ? { ...run.distances, wider: km, close: Math.min(run.distances.close, km), near: Math.min(run.distances.near, km), set_by: "person",
    reasons: [`re-assessed from the stored evidence within ${km} km (fetched to ${run.fetched_to_km} km)`, ...run.distances.reasons] } : null;
  const bandsBy = legacy ? { distances: d } : run;
  const evAll = evidenceWithin(record, km).map((f) => {
    const p = f.properties;
    return { ref: p.fid, name: p.name, type: p.type, theme: topicOf(p.theme), distance_km: p.distance_km, band: bandOf(p, bandsBy), ...(p.entities ? { entities: p.entities } : {}), ...(p.queries ? { queries: p.queries } : {}), ...(p.in_search_area ? { in_search_area: whereText(p) } : {}), dataset: p.dataset, publisher: p.publisher, licence: p.licence, checked: p.checked_at, ...(p.details ? { details: p.details } : {}) };
  });
  // Lines by entity or query (js/lines.js); the ids themselves never reach the model.
  const ev = sameLines(evAll).map(({ entities, queries, ...x }) => x);
  const insideOnly = km === 0 && isArea(record.features.find((f) => f.properties.role === "site"));
  const where = insideOnly ? "inside the area (inside it or touching its edge)" : `within ${km} km of the footprint edge`;
  const message = [
    `Re-assess the screen of ${run.site.name} for findings ${where}.${insideOnly ? " The person chose to look inside the area only." : ""} No tools: use only the evidence below, which was fetched in the original run.`,
    `Site: ${run.site.summary}; ${run.site.footprint}. Setting: ${run.site.setting}. Asset type: ${run.site.asset_label}. Stage: ${run.site.stage}.`,
    run.site.role === "search_area" ? "The site's outline wasn't found, so this is a search area: evidence marked \"in the search area\" may or may not be on the site. Say \"in the search area\" with the share it covers (coverage), never \"on site\"." : null,
    legacy ? `Distances now: ${runDistancesLine({ distances: d })}.` : `Distances now: findings within ${kmText(km)} of the site's edge. In the original run ${reachLine(run.reach)}; the checks below keep those reaches.`,
    `Evidence ${insideOnly ? "inside the area" : `within ${km} km`} (${ev.length} things; "rows": N means one thing found as N rows (a site in parts, a stream in several ways) or N features from one source with the same name and band, and "ref" is the nearest of them):\n${JSON.stringify(ev)}`,
    run.checks?.length ? `The checks (cite one that found something by its id in square brackets):\n${run.checks.map((c) => `- [${c.id}] ${c.label}: ${K.checkLine(c, { caveat: true })}`).join("\n")}` : null,
    `What the original run checked:\n${JSON.stringify(run.checked.map((c) => ({ dataset: c.dataset, publisher: c.publisher, result: c.result, ...(c.why ? { why: c.why } : {}) })))}`,
    `Gaps from the original run:\n${JSON.stringify(run.data_gaps)}`,
    insideOnly
      ? "Write the short summary and the JSON block as the method says. Features outside the area are out of scope for this view (they were found and stay in the run); gaps still stand."
      : "Write the short summary and the JSON block as the method says. Features beyond the new distance are out of scope; gaps still stand.",
  ].filter(Boolean).join("\n\n");
  const resp = await callClaude({ prompt: screenPrompt(skill), messages: [{ role: "user", content: message }] });
  const text = (resp.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  const parsed = parseResult(text);
  if (!parsed.json) throw new Error("The re-assessment came back without a readable result. The earlier flags are unchanged.");
  run.assessments.push({ at: now(), within_km: run.assessed_within_km, flags: run.flags, decision: run.decision ?? null, ...(run.headline ? { headline: run.headline } : {}), summary: run.summary, ...(legacy ? { distances: run.distances } : {}) });
  const byRelevance = isRelevanceRun(run);
  const traced = traceResult(parsed.json.flags, evidenceOf(record), bandsBy, { checks: run.checks || [], sea: run.sea || null, relevance: byRelevance ? Object.keys(run.topic_labels || {}) : null });
  run.flags = traced.flags;
  const searchArea = run.site.role === "search_area";
  if (searchArea) run.flags = applySearchArea(run.flags, new Map(evidenceOf(record).map((f) => [f.properties.fid, f.properties])));
  if (byRelevance) { run.decision = settleScreen({ checks: run.checks || [], topicLabel: (t) => run.topic_labels?.[t] || t }); run.headline = headlineOf(run.flags, run.checks || []); }
  else run.decision = settleDecision(readDecision(parsed.json.decision, searchArea ? reword(parsed.json.decision_why) : parsed.json.decision_why), { checked: run.checked, flags: run.flags, ...(run.checks ? { checks: run.checks } : {}) }); // a decision written for the old distance no longer stands
  run.data_gaps = [...(Array.isArray(parsed.json.data_gaps) ? parsed.json.data_gaps.map(String) : run.data_gaps.filter((g) => !/^Not raised as a flag/.test(g))), ...traced.not_raised.map(notRaisedGap)];
  if (traced.not_raised.length) run.not_raised = traced.not_raised; else delete run.not_raised;
  run.summary = searchArea ? reword(parsed.summary) : parsed.summary;
  // The review's words held against the record, as a first screen's are (js/ntrrun.js settleRecord).
  const said = settleSaid(run, searchArea ? [] : run.checks || []);
  Object.assign(run, { summary: said.summary, data_gaps: said.data_gaps, flags: said.flags });
  if (said.changed.length) run.said_corrected = said.changed; else delete run.said_corrected;
  if (legacy) run.distances = d;
  run.assessed_within_km = km;
  for (const f of evidenceOf(record)) f.properties.band = bandOf(f.properties, bandsBy);
  run.usage = { input_tokens: (run.usage?.input_tokens || 0) + (resp.usage?.input_tokens || 0), output_tokens: (run.usage?.output_tokens || 0) + (resp.usage?.output_tokens || 0) };
  return record;
}

// What the conversation's tool gets back: the headline, as data only. The reply after a run is written in code
// (js/runreply.js) and ends the turn, so nothing here tells the model what to say (plan item 1, 25 Nov).
export function headline(record) {
  const r = record.tobler_run;
  const rel = isRelevanceRun(r);
  const byConf = { high: 0, medium: 0, low: 0 };
  if (!rel) r.flags.forEach((f) => { byConf[f.confidence]++; });
  const notChecked = r.checked.filter((c) => c.result === "not checked");
  return {
    run: r.id, site: r.site.name, ...(CC.experimentalLine(r.config) ? { experimental: CC.experimentalLine(r.config) } : {}), scope: r.extent === "inside" ? "inside the area only" : "the site and its surroundings", distances: r.extent === "inside" ? "none (inside the area only)" : runDistancesLine(r), ...(r.reach?.changes?.length ? { your_changes: r.reach.changes.map((c) => c.line) } : {}), ...(r.reach?.not_used?.length ? { not_used: r.reach.not_used.map((n) => n.line) } : {}), asset: `${r.site.asset_label}${r.site.asset_assumed ? " (assumed)" : ""}`, stage: r.site.stage,
    ...(r.decision ? { decision: r.decision.value } : {}),
    flags: r.flags.length, ...(rel ? { headline: headlineFor(r) } : { by_confidence: byConf }),
    top_flags: r.flags.slice(0, 5).map((f) => ({ id: f.id, risk: riskLine(f, U.dist), ...(rel ? { relevance: f.relevance?.class || null } : { ...(f.severity ? { severity: f.severity } : {}), confidence: f.confidence }), theme: f.theme, nearest_km: f.nearest_km })),
    evidence_features: evidenceOf(record).length, sources_checked: r.checked.length, not_checked: notChecked.map((c) => c.dataset).slice(0, 6), gaps: r.data_gaps.length,
    ...(r.parse_error ? { problem: r.parse_error } : {}),
    ...(r.replaces ? { replaces: { run: r.replaces.run, why: r.replaces.why, ...(r.replaces.diff ? { changed: r.replaces.diff.lines } : {}), ...(r.replaces.checks_changed ? { checks_changed: r.replaces.checks_changed } : {}) } } : {}),
    ...(r.follows ? { follows: r.follows } : {}),
    ...(r.checks ? { checks: K.checksSummary(r.checks).replace(/^Checks: /, "") } : {}),
    ...(r.site.role === "search_area" ? { site_is: `a search area: ${r.site.role_why}` } : {}),
  };
}

// What the conversation agent gets back from an area budget: names and numbers only.
export function budgetHeadline(record) {
  const r = record.tobler_run, b = r.budget;
  const nc = [...b.rows, ...b.soft].filter((x) => x.state === "not_checked").map((x) => `${x.label} (${x.why})`);
  const biggest = [...b.rows].sort((x, y) => y.ha - x.ha)[0];
  const nw = netWords(b, { ha: (v) => `${v} ha` });
  return {
    run: r.id, site: r.site.name, asset: `${b.asset_label}${b.asset_assumed ? " (assumed: no asset type given)" : ""}`,
    gross_ha: b.gross_ha, net: nw.figure, net_bound: nw.bound, ...(nw.bound === "unknown" ? {} : { net_ha: b.net_ha, net_share: nw.share }), soft_ha: b.soft_ha,
    budget: budgetLines(b), ...(biggest?.ha > 0 ? { biggest_deduction: `${biggest.label}, ${biggest.ha} ha` } : {}),
    not_checked: nc, ...(b.changes.length ? { your_changes: b.changes } : {}),
    ...(b.unknown?.length ? { not_rules: b.unknown } : {}),
    ...(r.replaces ? { replaces: { run: r.replaces.run, why: r.replaces.why } } : {}),
  };
}

