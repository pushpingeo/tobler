// The current site: the one the header, the lit card, the chips, the tabs and "it" are about (W.focusName, moved only
// by setFocus in ws/state.js). Which site that is after a message is settled here, in code, from what the turn did
// (F130, 24 Dec 2026; the claude.ai project's claude/current-site-design-2026-12-24.md). Never by reading the person's
// words: code can't tell what "the other one" is, but the analyst can, and its tools say which site it worked on.
// When a turn called no tool at all, the reply itself is read, for one thing only: which open site the answer already
// on the screen is about (siteAfterReply; 25 Dec 2026, claude/reply-follows-design-2026-12-25.md). That reverses the
// first design's "not from the model's words", for that one case: "how big is the north one?" is answered from the
// summary, and the page stayed on the south one unless the analyst happened to call work_on_site.
// Pure, so the page, the follow-ups eval and try-requests share one rule.
import { areasIn, lengthsIn } from "./units.js";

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
 *   - else the one site its tools worked on. Two or more ("which is bigger?"), or none: no change;
 *   - and when no tool was called at all, the one site the reply is about (siteAfterReply), given reply and sites.
 * sites: () => the open sites as siteAfterReply reads them; asked for only then.
 */
export function siteAfterTurn(events, { find, siteOfRun = () => null, reply = null, sites = null }) {
  if (!calledATool(events)) return reply && sites ? siteAfterReply(reply, sites()) : null;
  const calls = events.filter((e) => e?.tool).map((e) => ({ tool: e.tool, output: e.output, ids: subjectsOf(e, { find, siteOfRun }).filter((x) => x != null) }));
  const said = calls.filter((c) => c.tool === "work_on_site" && c.ids.length).at(-1);
  if (said) return said.ids[0];
  const made = calls.flatMap(({ tool, output }) => (tool === "make_place" ? [output?.place] : tool === "use_file_features" ? (output?.made || []).map((m) => m.place) : []))
    .map((n) => (typeof n === "string" ? find(n)?.id : null)).filter((x) => x != null);
  if (made.length) return made.at(-1);
  const worked = [...new Set(calls.flatMap((c) => c.ids))];
  return worked.length === 1 ? worked[0] : null;
}

/** Whether a turn called any tool, failed ones included: a turn that did is never read by its reply. */
export const calledATool = (events) => (events || []).some((e) => e?.tool);

const EDGE = "[\\p{L}\\p{N}]";
const escaped = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A figure fits a measure within 3%, or within what rounding to a tenth of a hectare (10 m for a length) can move it.
const fits = (said, own, least) => own > 0 && Math.abs(said - own) <= Math.max(own * 0.03, least);

/**
 * The open site a reply is about, when it's plainly one: its id, or null. For a turn that called no tool.
 * sites: [{ id, names: [its name, then any alias or earlier name], km2 (an area's size) or km (a line's length), each a
 * number or a function worked out only if the reply states a figure }].
 *   - The reply names exactly one open site, by any of its names, written as the page writes it (case kept, so a site
 *     called "Site" isn't found in "the site"), not as part of a longer word or a longer name;
 *   - in a sentence that isn't a question ("Do you mean Dale Lane?" goes nowhere);
 *   - and states no other open site's size ("Low Farm is bigger, 120 ha against 55 ha" is about both).
 * Anything else: null, and the page stays where it is.
 */
export function siteAfterReply(text, sites) {
  // As the person reads it: emphasis marks gone, a name broken over a line joined up.
  let t = String(text ?? "").replace(/\*\*|__|`/g, "").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/[ \t]{2,}/g, " ");
  const all = (sites || []).flatMap((s) => [...new Set((s.names || []).filter((n) => typeof n === "string" && n.trim().length > 1).map((n) => n.trim()))].map((name) => ({ id: s.id, name })))
    .sort((a, b) => b.name.length - a.name.length);
  const found = new Map(); // site id → where it's named
  for (const { id, name } of all) {
    const re = new RegExp(`(?<!${EDGE})${escaped(name).replace(/\\?\s+/g, "\\s+")}(?!${EDGE})`, "gu");
    // Each name is blanked once found, longest first, so "Area 1" isn't found inside "Area 1 north", and a figure in a
    // name ("Field 12 ha") isn't read as a size.
    t = t.replace(re, (m, at) => { found.set(id, [...(found.get(id) || []), at]); return " ".repeat(m.length); });
  }
  if (found.size !== 1) return null;
  const [[id, places]] = [...found];
  // Named in a statement: the sentence a mention sits in doesn't end with a question mark.
  const stated = places.some((at) => { const end = t.slice(at).match(/[.!?](?=\s|$)|\n/); return !end || end[0] !== "?"; });
  if (!stated) return null;
  const size = (s, k) => (typeof s[k] === "function" ? s[k]() : s[k]);
  const areas = areasIn(t), lengths = lengthsIn(t);
  for (const s of sites) {
    if (s.id === id) continue;
    if (areas.length && s.km2 != null) { const own = size(s, "km2"); if (areas.some((a) => fits(a.km2, own, 0.0006))) return null; }
    if (lengths.length && s.km != null) { const own = size(s, "km"); if (lengths.some((l) => fits(l.km, own, 0.01))) return null; }
  }
  return id;
}

/** The current site once one has gone from the page (removed, deleted, closed): the most recently used of the rest, or
 *  null. order: ids, most recent first (the working set's); on: the ids still on the page. */
export function siteAfterRemoval(order, on) {
  const left = new Set([...on].map(String));
  return (order || []).map(String).find((id) => left.has(id)) ?? [...left].at(-1) ?? null;
}
