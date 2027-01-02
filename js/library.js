// The library (the working set, step 4; design: the claude.ai project's claude/working-set-design-2026-12-19.md, "The
// library", mock-up B; Rob's decisions 19 Dec): every project and site this account or browser keeps, with the archive.
// No DOM and no storage: js/ws/library.js gathers the rows from the account or this browser and does what's asked;
// js/ws/librarydrawer.js draws them.
//
// One shape for both (so the drawer never asks which it is):
//   project: { id, name, created_at?, archived_at? }
//   site:    { id, name, project (id or null), archived_at?, kind?, size?, screens, newest?, open,
//              runs?: [{ hash, id, at, archived }] (only once read) }
// The rules (Rob, 19 Dec ~06:45, as recommended): one project per site; archiving a project archives its live sites
// with the project's archive time, and restoring clears only sites carrying that same time, so a site archived on its
// own before stays archived (the account's rule, web/accounts/projects.mjs changeProject, kept the same here).

export const NONE = "none";
export const ARCHIVE = "archive";

const live = (x) => x && !x.archived_at;

/** Signed in, where new sites go (Rob's card, 19 Dec ~21:10): the project last picked in the drawer while it's a live
 *  project of the account, else none ("Not in a project"). picked: an id or null; projects: the account's list. */
export function newSitesInto(picked, projects = []) {
  if (!picked || picked === NONE) return null;
  return projects.some((p) => p && String(p.id) === String(picked) && !p.archived_at) ? String(picked) : null;
}

/** "Open all" for a project (Rob's card, 19 Dec ~21:10): its live sites not open yet, oldest first, so that, opened in
 *  turn, the newest ends up the most recently used and the nudge offers to put away what was open before. */
export function toOpenAll(projectId, sites = []) {
  return sites.filter((s) => s && !s.archived_at && !s.open && String(s.project) === String(projectId))
    .sort((a, b) => String(a.updated_at || a.newest || "").localeCompare(String(b.updated_at || b.newest || ""))).map((s) => s.id);
}

/** The side list: projects with live-site counts (live projects only, newest made first), "Not in a project", Archive. */
export function sideList({ projects = [], sites = [] } = {}) {
  const count = new Map();
  let none = 0;
  const known = new Set(projects.map((p) => String(p.id)));
  for (const s of sites) {
    if (!s) continue;
    if (s.archived_at) continue;
    const pid = s.project != null && known.has(String(s.project)) ? String(s.project) : null;
    if (pid) count.set(pid, (count.get(pid) || 0) + 1); else none++;
  }
  const rows = projects.filter(live)
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))) // newest first, as the account lists them
    .map((p) => ({ id: String(p.id), name: p.name || "A project", count: count.get(String(p.id)) || 0, created_at: p.created_at }));
  // The archive's count is what it lists: archived projects, and archived sites not inside one of them.
  const a = inView(ARCHIVE, { projects, sites });
  return { projects: rows, none, archive: a.projects.length + a.sites.length };
}

/** The sites listed for one view: a project's id, NONE, or ARCHIVE. Newest first. In the archive: the archived
 *  projects (each with its sites) and the archived sites not in one of them. */
export function inView(view, { projects = [], sites = [] } = {}) {
  const known = new Map(projects.map((p) => [String(p.id), p]));
  const newest = (a, b) => String(b.newest || b.updated_at || "").localeCompare(String(a.newest || a.updated_at || ""));
  if (view === ARCHIVE) {
    const gone = projects.filter((p) => p && p.archived_at);
    const goneIds = new Set(gone.map((p) => String(p.id)));
    return {
      projects: gone.map((p) => ({ ...p, sites: sites.filter((s) => s && String(s.project) === String(p.id)).sort(newest) })),
      sites: sites.filter((s) => s && s.archived_at && !goneIds.has(String(s.project))).sort(newest),
    };
  }
  const inProject = (s) => (view === NONE ? !(s.project != null && known.has(String(s.project))) : String(s.project) === String(view));
  return { projects: [], sites: sites.filter((s) => live(s) && inProject(s)).sort(newest) };
}

/** A site's screens split into live and archived, newest first. runs: [{ hash, id, what, at }]; away: archived hashes. */
export function screensOf(runs = [], away = []) {
  const set = new Set(away || []);
  const order = (a, b) => String(b.at || "").localeCompare(String(a.at || ""));
  const all = (runs || []).filter(Boolean).map((r) => ({ ...r, archived: !!(r.hash && set.has(r.hash)) }));
  return { live: all.filter((r) => !r.archived).sort(order), archived: all.filter((r) => r.archived).sort(order) };
}

/** The archive rule on a list of sites (bodies or snapshots): archive marks live ones with `at`; restore clears only
 *  those carrying `at`. Returns new objects for the ones that change, and leaves the rest as they are. */
export function archiveSites(list = [], at, { restore = false } = {}) {
  return list.map((s) => {
    if (!s) return s;
    if (!restore) return s.archived_at ? s : { ...s, archived_at: at };
    if (s.archived_at !== at) return s;
    const { archived_at, ...rest } = s;
    return rest;
  });
}

/** Archive or restore one screen: the hash list after the change (no duplicates; order kept). */
export function withScreen(away = [], hash, archived) {
  const set = [...new Set((away || []).filter(Boolean))];
  if (archived) return set.includes(hash) ? set : [...set, hash];
  return set.filter((h) => h !== hash);
}

/** What the drawer's top line says about where things are kept. */
export function whereKept({ account = false, projects = 0, cap = null } = {}) {
  if (account) return "Saved in your account.";
  const c = cap || { projects: 5, sites: 5 };
  return `Saved in this browser only: ${projects} of ${c.projects} projects, up to ${c.sites} sites each (archived ones count). Sign in to save more.`;
}

/** One site's meta line: size, screens (count and newest date), and whether it's open. screens null: not known yet
 *  (signed in, before its details are read), so nothing is said rather than "No analyses yet" (Rob, 20 Dec ~14:10). */
export function siteMeta(s, day = (t) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "")) {
  const n = s.screens;
  const screens = n == null ? "" : n ? `${n} ${n === 1 ? "analysis" : "analyses"}${s.newest ? `, newest ${day(s.newest)}` : ""}` : "No analyses yet";
  return [s.size || "", screens].filter(Boolean).join(" · ");
}

// ---- signed out: one browser record per project (js/projectstore.js) ----------------------------------------------
// The architect's option (c), Rob 19 Dec: the drawer works over today's records; the switch to one record per place is
// its own later step. A site moved between two projects leaves a mark in the one it left (`left`: id → project), so a
// page or another tab still holding it with a stale home can't write it back (js/projectmerge.js honours it).

/** Move a site, with its screens, from one project record to another. Pure: returns { from, to } to write, or an
 *  { error }. Screens without a site id can't follow (they stay). */
export function moveSite(from, to, id, now = new Date().toISOString()) {
  const sid = String(id);
  if (!from || !to) return { error: "That project isn't saved in this browser any more." };
  if (String(from.id) === String(to.id)) return { error: "It's in that project already." };
  const snap = (from.places || []).find((p) => String(p.id) === sid);
  if (!snap) return { error: "That site isn't in the project any more." };
  const mine = (r) => String(r?.tobler_run?.place_id) === sid;
  const runs = (from.runs || []).filter(mine);
  const left = { ...(from.left || {}), [sid]: String(to.id) };
  const toLeft = { ...(to.left || {}) };
  delete toLeft[sid];
  const toRuns = [...(to.runs || [])];
  const seen = new Set(toRuns.map((r) => JSON.stringify(r)));
  for (const r of runs) if (!seen.has(JSON.stringify(r))) toRuns.push(r);
  return {
    from: { ...from, places: (from.places || []).filter((p) => String(p.id) !== sid), runs: (from.runs || []).filter((r) => !mine(r)), left, updated_at: now },
    to: { ...to, places: [...(to.places || []).filter((p) => String(p.id) !== sid), snap], runs: toRuns, left: toLeft, updated_at: now },
  };
}

// ---- deleting (20 Dec; design: the claude.ai project's claude/delete-design-2026-12-20.md; Rob's cards) ------------
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** What can't be called back, said in every delete confirm (the architect's review: long links, session logs). */
export function deleteNote({ account = false } = {}) {
  return account
    ? "Share links made from its analyses while you were signed in stop working. Long links, and links made while signed out, can't be called back, and session logs (if you share sessions) keep its outline for up to 90 days."
    : "Links already shared can't be called back, and session logs (if you share sessions) keep its outline for up to 90 days.";
}
/** The bin's confirm (the card's and the map toolbar's; Rob, 1 Jan, U28): the site can be put back until the page is reloaded,
 *  and the account erases it after 7 days, as when it's asked for in words. The library's Delete still erases at once. */
export function binWords({ name, screens = 0, account = false }) {
  return `Delete ${name || "this site"}${screens ? ` and its ${many(screens, "analysis", "analyses")}` : ""}?\n\nYou can undo this until you reload the page. ${account
    ? "Your account erases it after 7 days, and share links made from its analyses while you were signed in stop working then. To erase it now, use Delete in All sites and projects. Long links, and links made while signed out, can't be called back, and session logs (if you share sessions) keep its outline for up to 90 days."
    : deleteNote({ account })}`;
}
/** A site's plain confirm (Rob's card: plain for a site, naming its screens). */
export function deleteSiteWords({ name, screens = 0, account = false }) {
  return `Delete ${name || "this site"}${screens ? ` and its ${many(screens, "analysis", "analyses")}` : ""} from ${account ? "your account" : "this browser"}? This can't be undone.\n\n${deleteNote({ account })}`;
}
/** A project's confirm: the words, and whether its name must be typed (Rob's card: when it holds sites). */
export function deleteProjectWords({ name, sites = 0, screens = 0, account = false }) {
  const what = sites ? `, with its ${many(sites, "site")}${screens ? ` and ${many(screens, "analysis", "analyses")}` : ""}` : "";
  return { typed: sites > 0, words: `Delete ${name} from ${account ? "your account" : "this browser"}${what}? This can't be undone.`, note: deleteNote({ account }) };
}
/** Does what was typed match the project's name? Case and spacing ignored. */
export const namesMatch = (typed, name) => String(typed || "").replace(/\s+/g, " ").trim().toLowerCase() === String(name || "").replace(/\s+/g, " ").trim().toLowerCase() && !!String(name || "").trim();
/** A browser project record without one site and its screens, with a `left` mark so a stale tab can't write it back
 *  (js/projectmerge.js). Pure; null when the site isn't there. */
export function dropSite(record, id, now = new Date().toISOString()) {
  const sid = String(id);
  if (!record || !(record.places || []).some((p) => String(p.id) === sid)) return null;
  return { ...record, places: record.places.filter((p) => String(p.id) !== sid), runs: (record.runs || []).filter((r) => String(r?.tobler_run?.place_id) !== sid),
    left: { ...(record.left || {}), [sid]: "deleted" }, updated_at: now };
}
