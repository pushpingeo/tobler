// Whether a run has a briefing, in a file of its own so pages that only need to know (the workspace's tabs,
// js/tabrules.js) don't load the briefing's writer (js/briefing.js, which re-exports this).
import { isRelevanceRun } from "./relevance.js";

// A briefing is for a constraints screen ordered by relevance. Not an area budget, a study or a run from before 27 Nov.
export const canBrief = (record) => { const r = record?.tobler_run; return !!r && isRelevanceRun(r) && !r.budget && r.kind !== "budget" && Array.isArray(r.flags) && !!r.site; };
