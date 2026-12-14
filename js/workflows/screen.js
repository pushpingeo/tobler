// The screen (the NTR constraints screen): every check that applies, judged once by the analyst, ordered and badged by
// relevance in code (package E). The analyst can be switched off, or capped, and the screen ends as checks only.
// The hooks are described in js/workflows/index.js.
import { ASSET_TYPES, chooseAsset, distancesFromInputs, readDistances } from "../reach.js";
import { ANALYST_OFF_SUMMARY, CAP_CODES, analystCappedSummary, firstMessage, oneTurn, screenPrompt } from "../ntrrun.js";
import { settleScreen } from "../industry.js";
import { headlineOf } from "../relevance.js";
import { headline } from "../run/reassess.js";
import * as K from "../checks.js";

const NO_FLAGS = () => ({ flags: [], data_gaps: [], checked: [] });
const ASK = "Reply now with only the JSON block, compact: at most 6 flags, each with a short next_step and at most 3 evidence ids (E-numbers or check ids, as the lines above give them); data_gaps at most 10 short lines; checked as []. Keep any thinking brief.";

export default {
  kind: "screen",
  byRelevance: true, interim: true, patient: false, topicGaps: true, broughtIn: true,

  // What a screen is for and how far the person said to look, from what was asked (and d0, where the site is).
  // site: what chooseAsset was given, kept for the run's inputs.
  setup({ catalogue, table }, { i, d0 }) {
    const assetId = ASSET_TYPES.includes(i.asset_type) && i.asset_type !== "other" ? i.asset_type : null;
    // Something the profile isn't built for (housing, a warehouse): screened at once as a general screen, and the
    // caveat travels with the run so the card and report say it, not only the chat (Rob, 22 Nov).
    const planned = !assetId && typeof i.planned === "string" && i.planned.trim() ? i.planned.replace(/\s+/g, " ").trim().slice(0, 60) : null;
    const num = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null);
    const site = { asset_type: assetId, offshore: !!d0.offshore, capacity_mw: num(i.capacity_mw), tip_height_m: num(i.tip_height_m), area_km2: d0.area_km2 ?? null };
    const asset = chooseAsset(table, { ...site, planned, countries: d0.countries || [] });
    const said = readDistances(distancesFromInputs(i), { catalogue });
    return { entry: null, asset, said, assetId, planned, site };
  },

  checksFor: () => null,
  reachFor: () => null,

  // One turn with no tools. The analyst switched off in Settings (Rob, 9 Dec) means no model call; a cap reached as
  // the analyst is asked (the visitor's or the day's allowance, the spending limit; 9 Dec) ends the screen as checks
  // only and says why, rather than losing the measured checks. Any other failure is thrown.
  async judge(run) {
    const { site, inputs, skill, callClaude, onEvent, fp, describe, reachRec, baselineLines, inside, searchNote, flagLimit, origin } = run;
    const repair = { prompt: screenPrompt(skill, flagLimit), ask: ASK };
    const off = () => ({ parsed: { json: NO_FLAGS(), summary: run.analystWhy ? analystCappedSummary(run.analystWhy) : ANALYST_OFF_SUMMARY }, repair });
    run.analystOff = typeof run.host?.analyst === "function" && run.host.analyst() === "off";
    if (run.analystOff) return off();
    const message = firstMessage({ siteName: site.name, describe, inputs, reach: reachRec, footprintNote: fp.note, origin, baseline: baselineLines.join("\n") || null, inside, searchArea: searchNote });
    try { return { res: await oneTurn({ callClaude, message, onEvent, prompt: screenPrompt(skill, flagLimit) }), repair }; }
    catch (e) {
      if (!CAP_CODES.has(e?.code)) throw e;
      run.analystOff = true;
      run.analystWhy = String(e.message || "").trim();
      run.analystCode = e.code;
      onEvent({ type: "analyst_capped", code: e.code, message: run.analystWhy });
      return off();
    }
  },

  // A screen has no decision word (Rob, 27 Nov): only "insufficient evidence", set in code, when a topic's must-checks
  // all came back not checked. Its headline is built from the flags' classes.
  settle(run, { checkResults, flags }) {
    const { inputs, catalogue, flagLimit } = run;
    return {
      kind: "ntr-screen", parts: {},
      decision: settleScreen({ checks: checkResults, topicLabel: (t) => K.topicLabel(catalogue, t) }),
      order: { order: "relevance", headline: { ...headlineOf(flags, checkResults), ...(run.analystOff ? { analyst_off: true, ...(run.analystWhy ? { analyst_capped: run.analystCode === "analyst_timeout" ? "timeout" : true } : {}) } : {}) }, flag_limit: flagLimit },
      stage: inputs.stage || "greenfield (assumed)", lookFor: true,
    };
  },

  headline,
};
