// Signed out, the working set (19 Dec; design: the claude.ai project's claude/working-set-design-2026-12-19.md) can
// hold sites from several browser projects. Each project stays one IndexedDB record (js/projectstore.js), and a save
// merges the page back into each record it touches. The same merge keeps what a signed-in page holds in this browser
// beside the account (js/ws/accountsync.js, LOCAL). No DOM and no storage.
//
// The rules (architect reviews, 19 and 25 Dec):
// - A site leaves a record only when it was deleted on the page (a tombstone); its analyses go too and a `left` mark
//   stays. A site that isn't on the page (put away, never opened here, or not drawable) is left exactly as stored.
// - A page writes only what it changed (F159, 25 Dec). What storage held when the page last read or wrote each site and
//   analysis is remembered (createBases), and compared inside the transaction that writes: unchanged here, storage's
//   copy stays; changed here only, the page's is written; changed in both, neither: it's a clash, and the page asks.
//   (Optimistic concurrency, as signed in, with the content standing in for a version number, so nothing new is stored.)
// - Analyses only ever grow: one made in another tab survives a save from this one.
import { hash8 } from "./hashes.js";

/** What a stored thing says, as a short text: equal when the content is, whatever order its fields were written in. */
export function printOf(x) {
  const text = JSON.stringify(Object.keys(x || {}).sort().filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));
  return `${text.length}:${hash8(text)}`;
}

/** The same for a site. Its scale, where that's only worked out from its size, is left out: the page works it out a moment
 *  after opening, and that isn't a change anyone made. */
export const sitePrint = (s) => printOf(s?.scaleFrom === "size" ? { ...s, scale: undefined } : s);

/** What storage held when this page last read or wrote each site (by id) and analysis (by screenOf), and what the
 *  page's own copy was then: { stored, page, soft }. Two prints, since opening a site can add defaults to it. soft: the
 *  page's copy already had something code filled in (a site's layers), worth writing but never worth asking about. */
export const createBases = () => ({ sites: new Map(), runs: new Map() });

const prints = { sites: sitePrint, runs: printOf };

// One site or analysis: the page's print against storage's copy and what the page last knew. settled: the page's copy
// wins if it changed (the person said so, or there's nothing to compare with).
function verdict(mine, stored, base, settled, print) {
  if (stored == null) return "write"; // storage has none (a new one, or put back): nothing to clash with
  if (base && mine === base.page && !base.soft) return "keep"; // the usual case; storage's copy isn't even read through
  const there = print(stored);
  if (mine === there) return "same";
  if (base && mine === base.page) return there === base.stored ? "write" : "keep";
  return settled || (base && there === base.stored) ? "write" : "clash";
}

/**
 * One project's record after a save.
 * record: as stored now (null for a project not saved yet). pid: its id. snaps: Map id → snapshot of the page's sites
 * that belong to this project. deleted: ids deleted on this page. undone: ids put back after a removal: the mark goes.
 * pageRuns: the page's full run records that belong to this project. counts: the page's alias counters.
 * bases: what the page last knew (createBases); without it the page's copy wins everything, as LOCAL's does.
 * mine: ids of sites whose clash the person settled for the page's version.
 * → { record: what to write, or null when nothing changed;
 *     knows: { sites, runs }, Maps of id → print: what page and storage now agree on (learn);
 *     clashes: Map id → storage's snapshot, sites changed here and in storage, not written;
 *     lost: ids changed here but deleted elsewhere, not written; moved: Map id → the project a site was moved to }
 */
export function mergeProject(record, { pid, snaps = new Map(), deleted = new Set(), undone = new Set(), pageRuns = [], counts = {}, now = new Date().toISOString(), name = null, bases = null, mine = new Set() } = {}) {
  const was = record || null;
  const gone = new Set([...deleted].map(String));
  const back = new Set([...undone].map(String));
  // A site moved to another project (js/library.js moveSite) or deleted, here or in another tab, left a mark: a page
  // still holding it doesn't write it, or its analyses, back. Undo takes a "deleted" mark off again.
  const left = { ...(was?.left || {}) };
  let changed = !was;
  for (const id of back) if (left[id] === "deleted" && !gone.has(id)) { delete left[id]; changed = true; }
  const marked = new Set(Object.keys(left).map(String));
  for (const id of gone) if ((was?.places || []).some((p) => String(p.id) === id)) { left[id] = "deleted"; changed = true; }
  const out = { record: null, knows: { sites: new Map(), runs: new Map() }, clashes: new Map(), lost: new Set(), moved: new Map() };
  const page = new Map([...snaps].map(([id, s]) => [String(id), s]));
  const settled = (id) => !bases || mine.has(id);
  // The page's copy against storage's: which one the record gets. Says so in `out`.
  const choose = (kind, key, site, ours, theirs) => {
    const mark = prints[kind](ours);
    const v = verdict(mark, theirs, bases?.[kind].get(key), settled(site), prints[kind]);
    if (v === "write" || v === "same") out.knows[kind].set(key, mark);
    if (v === "write") changed = true;
    if (v === "clash") out.clashes.set(site, out.clashes.get(site) || null);
    return v === "write" ? ours : theirs;
  };
  // A site gone from this record by someone else's hand: is there anything here that isn't kept?
  const elsewhere = (kind, key, site, ours) => {
    if (!marked.has(site) || gone.has(site)) return;
    if (left[site] !== "deleted") out.moved.set(site, left[site]);
    else if (!bases || prints[kind](ours) !== bases[kind].get(key)?.page) out.lost.add(site);
  };
  const skip = (id) => gone.has(id) || marked.has(id);

  const places = [];
  const seen = new Set();
  for (const p of was?.places || []) {
    const id = String(p.id);
    if (seen.has(id) || skip(id)) { changed = true; continue; }
    places.push(page.has(id) ? choose("sites", id, id, page.get(id), p) : p);
    seen.add(id);
  }
  for (const [id, s] of page) {
    if (skip(id)) elsewhere("sites", id, id, s);
    else if (!seen.has(id)) { places.push(choose("sites", id, id, s, null)); seen.add(id); }
  }
  const runs = [];
  const at = new Map();
  for (const r of was?.runs || []) {
    const k = screenOf(r);
    if (skip(siteOf(r)) || at.has(k)) { changed = true; continue; }
    at.set(k, runs.length);
    runs.push(r);
  }
  const done = new Set();
  for (const r of pageRuns) {
    const k = screenOf(r), site = siteOf(r);
    if (done.has(k)) continue;
    done.add(k);
    if (skip(site)) { elsewhere("runs", k, site, r); continue; }
    if (at.has(k)) runs[at.get(k)] = choose("runs", k, site, r, runs[at.get(k)]);
    else { at.set(k, runs.length); runs.push(choose("runs", k, site, r, null)); }
  }
  for (const id of out.clashes.keys()) out.clashes.set(id, places.find((p) => String(p.id) === id) || null);
  if (!was && !places.length && !runs.length) return out;
  const merged = { ...(was?.counts || {}) };
  for (const [k, v] of Object.entries(counts || {})) if ((v || 0) > (merged[k] || 0)) { merged[k] = v; changed = true; }
  if (!changed) return out;
  const { left: _, ...rest } = was || {};
  out.record = { ...rest, id: pid, name: name ?? was?.name ?? null, created_at: was?.created_at || now, updated_at: now, places, runs, counts: merged,
    ...(Object.keys(left).length ? { left } : {}) };
  return out;
}
const siteOf = (r) => String(r?.tobler_run?.place_id);
// One screen: its site, number and start time (a re-save of the same screen replaces; a different screen with the same
// number, made elsewhere, is kept beside it, and js/runkey.js says the clash when it's opened).
export const screenOf = (r) => `${r?.tobler_run?.place_id ?? "-"}|${r?.tobler_run?.id ?? ""}|${r?.tobler_run?.started_at ?? r?.tobler_run?.finished_at ?? ""}`;

/** After the write is done: what page and storage now agree on. What was written, never the page as it is by now. */
export function learn(bases, { knows }, deleted = new Set()) {
  for (const kind of ["sites", "runs"]) for (const [k, mark] of knows[kind]) bases[kind].set(k, { stored: mark, page: mark });
  for (const id of deleted) forgetSite(bases, id); // so Undo writes the site and its analyses as new
}
/** A site that has left the page, or storage: nothing is known of it or its analyses. */
export function forgetSite(bases, id) {
  bases.sites.delete(String(id));
  for (const k of [...bases.runs.keys()]) if (k.startsWith(`${id}|`)) bases.runs.delete(k);
}

/** How many sites the active project holds with the page's changes: what the 5 × 5 cap counts (js/browsercap.js). */
export function projectSites(record, { pageIds = [], deleted = new Set() } = {}) {
  const ids = new Set((record?.places || []).map((p) => String(p.id)));
  for (const id of pageIds) ids.add(String(id));
  for (const id of deleted) ids.delete(String(id));
  return ids.size;
}
