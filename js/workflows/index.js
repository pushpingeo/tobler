// The run's workflows (H14, 14 Dec 2026): a screen, a study and an area budget share the six stages in js/ntrrun.js;
// what differs between them is asked of the run's workflow, never branched on inside a stage.
//
// Each workflow is one object:
//   kind        "screen", "study" or "budget"
//   setup(ctx, { entry, sk, place, i, d0 })  what a run of this kind is for: its asset, the person's distances read for
//               it, the entry openRun is given (null for a screen), and its own extras. Shared by a run and its preview.
//   checksFor(entry)  the check ids this kind runs (a Set), or null for every check that applies.
//   reachFor(run)     a per-check reach that wins over every other (id → km), or null.
//   judge(run)        the one judgement: { res } (a model turn) or { parsed } (no model), with { repair } for a cut-off
//                     reply ({ prompt, ask }) and, for a budget, { budgetOut }.
//   written(run, flags)  optional: the flags the record keeps, from the ones the AI wrote, before their evidence is traced
//                     (a study's linkages are opened and rated by code: js/linkages.js).
//   settle(run, { checkResults, parsed, flags })  the record's kind-specific fields: kind, parts (study, budget),
//                     decision, order (relevance order and headline), stage, look_for.
//   headline(record)  what the conversation agent gets back.
// And a few traits, each read by one stage: byRelevance (settle and trace: order and badge flags by relevance),
// interim (the page's early draw), patient (Overpass's patient wait: nobody watches a sealed study), topicGaps ("topics
// with no check"), broughtIn (layers the person brought in are fetched again), fixedIds
// (evidence numbered by the plan's order, not by which source answered first, so the same records are the same words).
import screen from "./screen.js";
import study from "./study.js";
import budget from "./budget.js";

export const WORKFLOWS = { screen, study, budget };

// The workflow for a run's entry: none is a screen; an entry with a budget plan, or a budget's own profile entry, is a
// budget; any other entry is a study.
export function workflowOf(entry) {
  if (!entry) return screen;
  return entry.budget || entry.kind === "budget" ? budget : study;
}
