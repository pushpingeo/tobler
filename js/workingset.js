// The working set (19 Dec; design: the claude.ai project's claude/working-set-design-2026-12-19.md, Rob's decisions
// ~06:45): the sites open in the workspace (on the map, in the chat, in the tabs and in the analyst's summary). Every
// other site is kept, in the account or this browser, but not loaded. No DOM and no storage here: js/ws/workingset.js
// keeps the list and asks.
//
// - Ids only, most recently used first.
// - No hard cap (Rob): above SOFT_CAP open sites, the page asks whether to put the older ones away; it never does it
//   by itself.
// - A fresh page load opens only the working set; anything else is the person's choice (the switcher or the drawer).

export const SOFT_CAP = 3;
const uniq = (ids) => [...new Set((ids || []).filter((x) => x != null).map(String))];

/** Bring a site to the front (opened, made, or used). */
export const openIn = (ids, id) => uniq([id, ...(ids || [])]);
/** Take a site out (put away, archived or deleted). */
export const putAway = (ids, id) => uniq(ids).filter((x) => x !== String(id));
/** The open sites past the soft cap, oldest first: what the page offers to put away. */
export const pastCap = (ids, cap = SOFT_CAP) => uniq(ids).slice(cap).reverse();

/**
 * Which sites a fresh load opens. saved: the working set last kept (ids). library: every kept site,
 * [{ id, updated_at, archived_at?, screens? }] newest first. asked: a site the address asked for (?place=), opened first.
 * Saved ids that are gone or archived are dropped. With nothing saved, the newest site that has screens (else the newest
 * site): one site, never the whole library.
 */
export function startingSet({ saved = null, library = [], asked = null } = {}) {
  const live = library.filter((s) => s && !s.archived_at);
  const known = new Set(live.map((s) => String(s.id)));
  let ids = Array.isArray(saved) ? uniq(saved).filter((id) => known.has(id)) : [];
  if (!ids.length && !Array.isArray(saved)) {
    const first = live.find((s) => (s.screens ?? 0) > 0) || live[0];
    if (first) ids = [String(first.id)];
  }
  // A place asked for by address opens even when archived: the link names it on purpose.
  if (asked != null && library.some((s) => String(s.id) === String(asked))) ids = openIn(ids, asked);
  return ids;
}

/**
 * The analyst's line about sites kept but not open (design: names only, up to ten, newest first), or "" when there
 * are none. library: [{ id, name, archived_at?, project? }] newest first; projects: count of distinct projects named.
 */
export function alsoKeptLine(library = [], openIds = [], { max = 10, where = "kept" } = {}) {
  const open = new Set(uniq(openIds));
  const rest = library.filter((s) => s && !s.archived_at && !open.has(String(s.id)));
  if (!rest.length) return "";
  const projects = new Set(rest.map((s) => s.project).filter(Boolean)).size;
  const names = rest.slice(0, max).map((s) => s.name || "an unnamed site");
  const more = rest.length > max ? `, and ${rest.length - max} more` : "";
  return `Also ${where}, not open: ${rest.length} site${rest.length === 1 ? "" : "s"}${projects ? ` in ${projects} project${projects === 1 ? "" : "s"}` : ""} (newest: ${names.join(", ")}${more}). If the person names one, say it's in their sites and offer to open it; nothing about these sites is loaded.`;
}
