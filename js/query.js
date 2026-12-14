// The query: one question put to one source for one run, and whether the answer was everything (the consolidation,
// 7 Dec 2026; docs/conceptual-model.md "Queries, entities and statements"; CLAUDE.md invariant 12).
//
// Every layer a run reads is kept as an answer in js/ntrrun.js (`layerAnswers`: { features, meta } or
// { not_checked }). The fetchers (get_data in js/datatools.js, the OpenStreetMap copy and Overpass in
// js/osmchecks.js) each say in their own way whether they stopped short; this module is the one place that turns what
// they said into one word, and the one place that says whether a "none" can stand on a set of answers.
//
//   complete  the service returned everything it holds in the box asked for;
//   capped    it stopped at a limit (ours, or the server's own page limit), so the features are a sample in the
//             server's order, never the nearest N (lesson 4);
//   partial   some tiles, pages or regions weren't read;
//   failed    it didn't answer: the answer's not_checked says why.

import { kmMetric as dist } from "./units.js";

// Why a read failed, in words a person reads (F81, 14 Dec). A fetch stopped by its timer throws the runtime's own
// sentence ("The operation was aborted due to timeout", "signal timed out"), which reached the not-checked list as is.
// Every place that turns a caught error into a `why` passes it through here; the rest of the message is kept, cut short.
const RAW_ERRORS = [
  [/(?:TimeoutError:\s*)?(?:The operation was aborted due to timeout|signal timed out|The user aborted a request\.?|This operation was aborted|AbortError:?\s*)/gi, "timed out"],
];
export function failureWords(e, max = 160) {
  const raw = e?.name === "TimeoutError" || e?.name === "AbortError" ? "timed out" : String(e?.message ?? e ?? "no answer");
  const words = RAW_ERRORS.reduce((t, [re, to]) => t.replace(re, to), raw).replace(/\btimed out(?:\s*\(?timed out\)?)+/gi, "timed out").trim();
  return (words || "no answer").slice(0, max);
}

export const COMPLETENESS = ["complete", "capped", "partial", "failed"];

// What a fetcher said, as one word with its reason. answer: { not_checked } | { features, meta }, where meta may hold
// capped (true, or the fetcher's own sentence), partial (a sentence), limit and returned (numbers).
export function completenessOf(answer = {}) {
  if (answer.not_checked) return { completeness: "failed", reason: String(answer.not_checked) };
  const m = answer.meta || {};
  const closeIn = m.complete_within_km != null ? { complete_within_km: m.complete_within_km } : {};
  // The wide question failed and was asked again close in (Rob, 10 Dec): partial, the close-in distance it answered
  // to beside it, and wide_failed so the words say the service didn't answer rather than "sent only part".
  const failedWide = m.wide_failed ? { wide_failed: true } : {};
  if (COMPLETENESS.includes(m.completeness)) return { completeness: m.completeness, ...(m.completeness_reason ? { reason: m.completeness_reason } : {}), ...(m.limit ? { limit: m.limit } : {}), ...(["capped", "partial"].includes(m.completeness) ? { ...closeIn, ...failedWide } : {}) };
  if (m.partial) return { completeness: "partial", reason: typeof m.partial === "string" ? m.partial : "Only part of the source was read.", ...closeIn, ...failedWide };
  if (m.capped) {
    return { completeness: "capped", reason: typeof m.capped === "string" ? m.capped : "The service stopped at its limit, so there may be more.",
      ...(m.limit ? { limit: m.limit } : {}), ...(m.returned != null ? { returned: m.returned } : {}), ...closeIn };
  }
  return { completeness: "complete" };
}

// The answer with its completeness written into its meta, once (js/ntrrun.js fetchLayers calls this for every layer
// it reads, so a check never has to work it out).
export function withCompleteness(answer = {}) {
  if (answer.not_checked) return answer;
  const c = completenessOf(answer);
  return { ...answer, meta: { ...(answer.meta || {}), completeness: c.completeness, ...(c.reason ? { completeness_reason: c.reason } : {}), ...(c.limit ? { limit: c.limit } : {}) } };
}

// Whether "none found" can stand on these answers: every answer that counts (not supplementary) said it was complete.
// A sample with nothing in reach isn't a none (fault 77, 7 Dec): the feature on the site may be one the server
// didn't send. Answers: [{ source, meta }], the ones that answered.
export function sampledAnswers(answers = []) {
  return answers.filter((a) => !a.source?.supplementary && ["capped", "partial"].includes(completenessOf(a).completeness));
}

// What came back as a sample, as values (the statement step): the check keeps them, and js/statement.js writes the
// words in the reader's units. dataset: the first sampled answer's; more: how many others; limit: its limit;
// partial: read in part (tiles, pages) rather than stopped at a limit.
export function sampledOf(sampled = []) {
  const one = sampled[0];
  const c = completenessOf(one);
  return { dataset: one?.meta?.dataset || one?.source?.title || "The service", ...(sampled.length > 1 ? { more: sampled.length - 1 } : {}),
    ...(c.limit && !c.wide_failed ? { limit: c.limit } : {}), ...(c.completeness === "partial" ? { partial: true } : {}),
    ...(sampled.some((a) => completenessOf(a).wide_failed) ? { failed_beyond: true } : {}) };
}

// How far out a set of sampled answers is complete after all (the close-in re-ask, Rob 8 Dec): the smallest distance
// within which every sampled answer was asked again and came back whole, or null when any of them wasn't (then the
// check stays "not checked (capped)"). Within it, a none is a real none; beyond it, only a sample came back.
export function completeWithinKm(sampled = []) {
  if (!sampled.length) return null;
  const ks = sampled.map((a) => completenessOf(a)).map((c) => (["capped", "partial"].includes(c.completeness) ? c.complete_within_km ?? null : null));
  return ks.every((k) => k != null) ? Math.min(...ks) : null;
}

// The sources list's word for one get_data reply (js/ntrrun.js checkedFrom): a sample with nothing in reach is "not
// checked", even when it was whole close in (that distance goes beside it); only a whole answer with nothing is "none".
export function layerReadResult(out = {}) {
  if (out.not_checked) return { result: "not checked", why: out.not_checked };
  if (out.within_distance) return { result: "features" };
  // A placeholder for "no data here" in reach (js/datatools.js no_data): what the layer holds elsewhere isn't a none.
  if (out.no_data_areas?.length) return { result: "not checked", why: `No data from ${[...new Set(out.no_data_areas.map((x) => x.authority || "part of the area"))].join(", ")} in this layer.` };
  const k = out.complete_within_km;
  if (out.wide_failed) return { result: "not checked", ...(k != null ? { complete_within_km: k } : {}),
    why: k != null ? `None within ${dist(k)} (complete data); beyond that the service didn't answer.` : "The service didn't answer for the full reach, and asked closer in it sent only part, so this isn't a clear none." };
  if (!out.capped) return { result: "none in dataset" };
  return { result: "not checked", ...(k != null ? { complete_within_km: k } : {}),
    why: k != null ? `None within ${dist(k)} (complete data); beyond that only a sample came back.` : `${out.capped} None of what came back is within reach, so this isn't a clear none.` };
}

// A check's completeness from its sources (the data pack's columns, 8 Dec): the worst of the primary queries that
// were asked (failed, then partial, then capped, then complete), with that query's reason and limit. Null for a run
// before 8 Dec (its sources don't carry the query's word), never "complete" by default.
const WORST = ["failed", "partial", "capped", "complete"];
export function checkCompleteness(sources = []) {
  const qs = sources.filter((x) => x?.query_completeness && !x.supplementary);
  if (!qs.length) return null;
  const w = qs.slice().sort((a, b) => WORST.indexOf(a.query_completeness) - WORST.indexOf(b.query_completeness))[0];
  return { completeness: w.query_completeness, ...(w.query_reason ? { reason: w.query_reason } : {}), ...(w.service_limit ? { limit: w.service_limit } : {}) };
}

// How an answer's positions were reached (phase B, 12 Dec 2026; js/nativefeatures.js writes the record), as values for
// the record, the share link and the data pack: the status, its accuracy, the CRS read and the operation applied.
// Words are written from these by js/statement.js and the method line; never typed here.
export function positionsOf(answer = {}) {
  const g = answer?.meta?.geodesy || answer?.geodesy;
  if (!g?.status) return null;
  return {
    status: g.status,
    ...(g.accuracy_m != null ? { accuracy_m: g.accuracy_m } : {}),
    ...(g.native_crs ? { native_crs: g.native_crs } : {}),
    ...(g.operation ? { operation: { code: g.operation.code, name: g.operation.name, rule: g.operation.rule ?? null, ...(g.operation.parametric ? { parametric: true } : {}) } } : {}),
    ...(g.features_outside_area ? { features_outside_area: g.features_outside_area } : {}),
    ...(g.outside_model ? { outside_model: true } : {}),
    ...(g.simplified?.tolerance_m != null ? { simplified_m: g.simplified.tolerance_m } : {}),
    ...(g.parts ? { parts: g.parts } : {}),
  };
}
// The run's positions by status (the report's method line, MCP get_run): { status: count }.
export function positionsCount(sources = []) {
  const out = {};
  for (const s of sources) if (s?.positions?.status) out[s.positions.status] = (out[s.positions.status] || 0) + 1;
  return out;
}
