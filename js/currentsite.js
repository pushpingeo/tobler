// The current site: the one the header, the lit card, the chips, the tabs and "it" are about (W.focusName, moved only
// by setFocus in ws/state.js). Which site that is after a message is settled here, in code, from what the turn did
// (F130, 24 Dec 2026; the claude.ai project's claude/current-site-design-2026-12-24.md). Not from the model's words,
// and not by reading the person's: code can't tell what "the other one" is, but the analyst can, and its tools say
// which site it worked on. Pure, so the page, the follow-ups eval and try-requests share one rule.

// The input that names the site a tool works on. A tool that isn't here says nothing about the current site
// (remove_place on purpose: "get rid of the other one" isn't going to it).
const SUBJECT = {
  work_on_site: "place", find_features_near: "anchor", get_data: "place", get_elevation: "place", get_place: "place", edit_place: "place",
  show_area: "area", measure: "from", screen_site: "place", run_study: "place", ask_asset_type: "place", offer_skills: "place",
};

/** The sites (ids) one tool call worked on; none when it failed or isn't about a site. find: a name → its place or
 *  nothing; siteOfRun: (run, site named) → a place id, for the tools that name an analysis. */
function subjectsOf({ tool, input = {}, output, error }, { find, siteOfRun }) {
  if (error || !output) return [];
  const id = (name) => (typeof name === "string" ? find(name)?.id ?? null : null);
  if (tool === "get_run") return [id(output.site)];
  if (tool === "bring_in_layers") return [siteOfRun(input.run, input.site)];
  if (!Object.hasOwn(SUBJECT, tool)) return [];
  // What the tool says it worked on, where it does (a place renamed by the call), else what it was given.
  const own = id(output.place) ?? id(input[SUBJECT[tool]]);
  return tool === "measure" && input.to ? [own, id(input.to)] : [own];
}

/**
 * The current site after a turn: its id, or null for no change. events: the turn's tool calls, in order
 * ({ tool, input, output, error }).
 *   - the analyst said which (work_on_site): that one, the last time it said;
 *   - else a site made in the turn: the last;
 *   - else the one site its tools worked on. Two or more ("which is bigger?"), or none: no change.
 */
export function siteAfterTurn(events, { find, siteOfRun = () => null }) {
  const calls = events.filter((e) => e?.tool).map((e) => ({ tool: e.tool, output: e.output, ids: subjectsOf(e, { find, siteOfRun }).filter((x) => x != null) }));
  const said = calls.filter((c) => c.tool === "work_on_site" && c.ids.length).at(-1);
  if (said) return said.ids[0];
  const made = calls.flatMap(({ tool, output }) => (tool === "make_place" ? [output?.place] : tool === "use_file_features" ? (output?.made || []).map((m) => m.place) : []))
    .map((n) => (typeof n === "string" ? find(n)?.id : null)).filter((x) => x != null);
  if (made.length) return made.at(-1);
  const sites = [...new Set(calls.flatMap((c) => c.ids))];
  return sites.length === 1 ? sites[0] : null;
}

/** The current site once one has gone from the page (removed, deleted, closed): the most recently used of the rest, or
 *  null. order: ids, most recent first (the working set's); on: the ids still on the page. */
export function siteAfterRemoval(order, on) {
  const left = new Set([...on].map(String));
  return (order || []).map(String).find((id) => left.has(id)) ?? [...left].at(-1) ?? null;
}
