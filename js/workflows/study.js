// A study (the profile's skills_offered entry: the contamination desk study, 24 Nov): only its own checks, at its own
// scale, judged once with no tools; its record keeps its own groups, order and decision.
// The hooks are described in js/workflows/index.js.
import { distancesFromInputs, readDistances } from "../reach.js";
import { oneTurn, reachLines } from "../ntrrun.js";
import { readDecision } from "../industry.js";
import { reword } from "../siterole.js";
import { headline } from "../run/reassess.js";
import * as R from "../reference.js";
import { openLinkages, linkageLines, writeUps } from "../linkages.js";

// A study's prompt, by name: one sealed judgement from the checks, no tools (text in pushpingeo/tobler-skills).
export function studyPrompt(skill) {
  return { kind: "study", skill: { name: skill.name, version: skill.version } };
}

export function studyMessage({ siteName, describe, origin, reach, baseline, searchArea = null, study, linkages = null }) {
  return [
    `${study.label} for ${siteName}.`,
    `Site: ${R.summaryLine(describe)}.`,
    origin ? `How the site was found: ${origin}.` : null,
    searchArea ? `This is a search area, not the site's outline: ${searchArea}. Nothing is "on site": a record at distance 0 is "in the search area". Put one line in data_gaps saying the outline wasn't found.` : null,
    reachLines(reach),
    `The checks, by topic (found, none found, or not checked with the reason). The card groups them as ${study.groups.map((g) => g.label.toLowerCase()).join(", ")}:\n${baseline}`,
    study.full_study_adds?.length ? `Not in open records here (the card already lists these as what a full desk study would add, so don't repeat them in data_gaps): ${study.full_study_adds.join("; ")}.` : null,
    linkages ? linkageLines(linkages) : null,
  ].filter(Boolean).join("\n");
}

// A study's decision, settled in code from the linkages it raised (F119; Rob's choice by card, 23 Dec 2026), because the
// same records gave two answers from run to run. A linkage found decides it: likely where one is rated likely with
// medium or high confidence, else possible. With none, a source check that went unanswered makes it insufficient
// evidence; every one answered, no linkages. As before, when no source record could be read at all, or none covers the
// place, it's insufficient evidence whatever was written. flags: the record's own, after tracing, so a linkage that was
// dropped decides nothing. The words are the profile's (study.decisions), found by how they begin.
export function settleStudy(decision, { study, checks = [], flags = [] } = {}) {
  if (!decision) return decision;
  const INSUFFICIENT = "insufficient evidence";
  const word = (start) => (study.decisions || []).find((d) => d.startsWith(start)) || null;
  const sources = new Set(study.groups.find((g) => g.id === "sources")?.checks || []);
  const ran = checks.filter((c) => sources.has(c.id)), unanswered = ran.filter((c) => c.state === "not_checked");
  const settled = (value, why) => (value && value !== decision.value ? { ...decision, value, changed: `from ${decision.value}: ${why}` } : decision);
  if (!ran.length) return settled(INSUFFICIENT, "no source records cover this place");
  if (unanswered.length === ran.length) return settled(INSUFFICIENT, "none of the source records could be checked");
  if (flags.some((f) => f.linkage?.rating === "likely" && ["medium", "high"].includes(f.confidence))) return settled(word("likely linkages"), "a likely linkage was raised");
  if (flags.length) return settled(word("possible linkages"), unanswered.length ? "a possible linkage was raised, though some source records weren't checked" : "a possible linkage was raised");
  if (unanswered.length) return settled(INSUFFICIENT, "no linkage was raised, and some source records weren't checked");
  return settled(word("no linkages"), "no linkage was raised, and every source record was checked");
}

// The check ids a study (or a budget, whose groups are made the same way) runs.
export const groupChecks = (entry) => new Set(entry.groups.flatMap((g) => g.checks));

// A study travels with its own groups and labels, so the card, report and share link need no profile.
export const studyPart = (study, checkResults) => ({ study: { id: study.id, label: study.label, groups: study.groups.map((g) => ({ id: g.id, label: g.label, checks: g.checks.filter((c) => checkResults.some((r) => r.id === c)) })), full_study_adds: study.full_study_adds || [] } });

// What the rule opened, and what the AI raised that it didn't open: kept on the record, so nothing goes without a trace.
const linkagePart = ({ linkages: L, linkageNotes: n }) => (L ? { linkages_opened: L.opened.map(({ id, kind, check, rating, strength, confidence, members }) => ({ id, kind, check, rating, strength, confidence, fids: members.map((m) => m.fid).filter(Boolean) })),
  ...(L.more.length ? { linkages_not_shown: L.more.map((k) => k.kind) } : {}), ...(n?.unwritten ? { linkages_unwritten: n.unwritten } : {}), ...(n?.set_aside?.length ? { set_aside: n.set_aside } : {}) } : {});

const ASK = "Reply now with only the JSON block, compact: the decision and its reason in one line; every linkage listed above, by its id, each with severity and a short next_step, and at most 3 evidence ids each (E-numbers or check ids, as the lines above give them); data_gaps at most 10 short lines; checked as []. Keep any thinking brief.";

export default {
  kind: "study",
  byRelevance: false, interim: false, patient: true, topicGaps: false, broughtIn: true, fixedIds: true,

  // A study has no asset: it runs at its own scale (site scale for the desk study: records on and close to the site
  // matter most), each check to its own reach, with the person's distances if they gave any.
  setup({ catalogue }, { entry, i }) {
    return {
      entry,
      asset: { id: null, label: entry.label.toLowerCase(), row: false, setting: "onshore", scale: entry.scale || "local", footprint_km: 0.1, extends: [],
        scale_why: `the ${entry.label.toLowerCase()} looks at records on and close to the site, so each check uses its site-scale reach` },
      said: readDistances(distancesFromInputs(i), { catalogue }),
    };
  },

  checksFor: groupChecks,
  reachFor: () => null,

  // One turn with no tools. A study has no checks-only form: a failure is thrown.
  async judge(run) {
    const { site, skill, study, callClaude, onEvent, describe, reachRec, baselineLines, searchNote, origin } = run;
    // What opens a linkage, and its rating, is code's (js/linkages.js), from the profile's rule; a study without one leaves it to the AI.
    run.linkages = openLinkages({ study, checks: run.checkResults, rows: new Map(run.evidence.map((f) => [f.properties.fid, f.properties])), searchArea: !!searchNote });
    const message = studyMessage({ siteName: site.name, describe, origin, reach: reachRec, baseline: baselineLines.join("\n"), searchArea: searchNote, study, linkages: run.linkages });
    return { res: await oneTurn({ callClaude, message, onEvent, prompt: studyPrompt(skill) }), repair: { prompt: studyPrompt(skill), ask: run.linkages ? `${linkageLines(run.linkages)}\n\n${ASK}` : ASK } };
  },

  // The record's linkages: those the records opened, written up by the AI (before its evidence is traced).
  written(run, flags) {
    if (!run.linkages) return flags;
    const brought = new Set(run.evidence.filter((f) => (f.properties.queries || []).some((q) => q.startsWith("q:in:"))).map((f) => String(f.properties.fid).toUpperCase()));
    const w = writeUps(run.linkages, flags, (id) => brought.has(id));
    run.linkageNotes = { set_aside: w.set_aside, unwritten: w.unwritten };
    return w.flags;
  },

  settle(run, { checkResults, parsed, flags = [] }) {
    const { study, inputs, searchArea } = run;
    return {
      kind: study.id, parts: { ...studyPart(study, checkResults), ...linkagePart(run) },
      decision: settleStudy(readDecision(parsed.json?.decision, searchArea ? reword(parsed.json?.decision_why) : parsed.json?.decision_why, study.decisions), { study, checks: checkResults, flags }),
      order: {}, stage: inputs.stage || "", lookFor: false,
    };
  },

  headline,
};
