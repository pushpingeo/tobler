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

export const COMPLETENESS = ["complete", "capped", "partial", "failed"];

// What a fetcher said, as one word with its reason. answer: { not_checked } | { features, meta }, where meta may hold
// capped (true, or the fetcher's own sentence), partial (a sentence), limit and returned (numbers).
export function completenessOf(answer = {}) {
  if (answer.not_checked) return { completeness: "failed", reason: String(answer.not_checked) };
  const m = answer.meta || {};
  if (COMPLETENESS.includes(m.completeness)) return { completeness: m.completeness, ...(m.completeness_reason ? { reason: m.completeness_reason } : {}), ...(m.limit ? { limit: m.limit } : {}) };
  if (m.partial) return { completeness: "partial", reason: typeof m.partial === "string" ? m.partial : "Only part of the source was read." };
  if (m.capped) {
    return { completeness: "capped", reason: typeof m.capped === "string" ? m.capped : "The service stopped at its limit, so there may be more.",
      ...(m.limit ? { limit: m.limit } : {}), ...(m.returned != null ? { returned: m.returned } : {}) };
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

// The sentence for a check that can't say "none" because what came back was a sample.
export function sampledWhy(sampled = []) {
  const one = sampled[0];
  const c = completenessOf(one);
  const who = one?.meta?.dataset || one?.source?.title || "The service";
  const first = sampled.length > 1 ? `${who} and ${sampled.length - 1} more` : who;
  return c.completeness === "partial"
    ? `${first} was only partly read, and nothing within reach was in the part that was, so this isn't a clear none`
    : `${first} sent back only part of what it holds here${c.limit ? ` (its first ${c.limit})` : ""}, and none of that part is within reach, so this isn't a clear none`;
}
