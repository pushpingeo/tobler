// The working set on the page (19 Dec; design: the claude.ai project's claude/working-set-design-2026-12-19.md; the
// rules are js/workingset.js): which sites are open, Put away, Open from the kept list, the nudge above three, and what
// the analyst is told about the sites that aren't open. js/ws/projects.js loads and saves; this file keeps the list.
//
// - The list is W.openIds: ids, most recently used first. null until the load has decided, so nothing is written
//   over the last saved set before then.
// - Signed out it lives in localStorage (ids only, invariant 7); signed in, in the account (GET/PUT /working-set).
// - Put away saves first and refuses if the save didn't keep the site (architect, 19 Dec); nothing is deleted.
// - Above three open sites the page asks whether to put the oldest away; it never does it by itself (Rob).
import { openIn, putAway as without, pastCap, alsoKeptLine } from "../workingset.js";
import { W, $, store, places, runs, changed, onRepaint } from "./state.js";
import { el, note } from "./chat.js";
import { expandSheet } from "./sheet.js";
import { signedIn } from "./account.js";
import { takeOffPlace, focusPlace, openTray } from "./places.js";
import { takeOffRuns } from "./runcard.js";
import { project, flushSave, whyUnsaved, browserKept, openFromBrowser, openFromAccount } from "./projects.js";
import { showAsked } from "./keptwork.js";
import { keepWorkingSet, flushAccount, forgetPut, keptOnlyHere } from "./accountsync.js";

const KEY = "working-set";
const inAccount = () => signedIn() || !!project?.account;

/** The set last kept in this browser (signed out): ids, or null when none was ever kept. */
export function savedHere() {
  try { const v = JSON.parse(store.get(KEY) || "null"); return Array.isArray(v) ? v.map(String) : null; } catch { return null; }
}
function keep() {
  if (!W.openIds) return;
  if (inAccount()) keepWorkingSet(W.openIds);
  else store.set(KEY, JSON.stringify(W.openIds));
}
/** On load (js/workspace.js; invariant 16): the list's order joins the repaint as its first step. */
export function initWorkingSet() { onRepaint("set", reconcile); }
/** The load decided which sites are open (ids, most recent first). */
export function startSet(ids) { W.openIds = [...new Set((ids || []).map(String))]; keep(); }

/** Keep the list in step with the page: new sites join at the front, the site in focus comes to the front, sites gone
 *  from the page leave. Cheap; the first step of every repaint (ws/state.js), before anything is drawn. */
function reconcile() {
  if (!W.openIds) return;
  const on = [...places.values()]; // every site on the page is open, a suggestion included (it's kept like any other)
  const ids = new Set(on.map((p) => String(p.id)));
  let next = W.openIds.filter((id) => ids.has(id));
  const added = on.filter((p) => !next.includes(String(p.id)));
  for (const p of added) next = openIn(next, p.id);
  const focus = on.find((p) => p.name === W.focusName);
  if (focus && next[0] !== String(focus.id)) next = openIn(next, focus.id);
  if (next.join() === W.openIds.join()) return;
  W.openIds = next;
  keep();
  if (added.length) nudge();
}

// ---- the nudge above three (Rob: no hard cap; ask, never act) --------------------------------------------------------
let nudgeCard = null, nudged = "";
function nudge() {
  const away = pastCap(W.openIds);
  if (!away.length) { nudgeCard?.remove(); nudgeCard = null; return; }
  const oldest = places.get(away[0]);
  if (!oldest || nudged === away.join()) return;
  nudged = away.join();
  nudgeCard?.remove();
  const card = el("div", null, "msg analyst ws-nudge");
  card.append(el("p", `${W.openIds.length} sites are open. Close ${oldest.name}, the one you've used least lately? It stays saved.`));
  const row = el("div", null, "picks");
  const yes = el("button", `Close ${oldest.name}`, "chip primary"); yes.type = "button"; yes.dataset.op = "nudge-away";
  const no = el("button", "Keep them all open", "chip"); no.type = "button"; no.dataset.op = "nudge-keep";
  yes.addEventListener("click", async () => { card.remove(); nudgeCard = null; await putAwaySite(oldest.id); });
  no.addEventListener("click", () => { card.remove(); nudgeCard = null; });
  row.append(yes, no);
  card.append(row);
  $("conversation").append(card);
  nudgeCard = card;
  expandSheet();
}

// ---- Put away ------------------------------------------------------------------------------------------------------
let moving = false;
/** Take a site off the page, kept. Saved first; refused (and said) if that save didn't keep it. */
export async function putAwaySite(id, { quiet = false } = {}) {
  const p = places.get(id);
  if (!p || moving) return false;
  // A turn or a screen may be about this site: a screen landing for a site that's gone would never be saved.
  if (W.busy) { note(`Tobler is still working on ${p.name}. Close it when it's done.`); return false; }
  moving = true;
  try {
    let ok;
    if (inAccount()) {
      if (keptOnlyHere(id)) { note(`${p.name} is saved in this browser only, so it stays open.`); return false; }
      ok = await flushAccount(id);
    } else ok = await flushSave(id);
    if (!ok && whyUnsaved(id) === "clash") { note(`Choose which version of ${p.name} to keep, then close it.`); showAsked(id); return false; }
    if (!ok) { note(`${p.name} couldn't be saved just now, so it stays open. Try again in a moment.`); return false; }
    if (!places.has(id) || W.busy) return false; // changed while saving: leave it as it is
    // In one go after the save (architect): stop tracking, then take its screens and the site off the page.
    if (inAccount()) { forgetPut(id); remember(p); }
    takeOffRuns(id);
    takeOffPlace(id);
    W.openIds = without(W.openIds || [], id);
    keep();
    if (!quiet) note(`Closed ${p.name}. It's saved ${inAccount() ? "in your account" : "in this browser"}.`);
    changed("set");
    return true;
  } finally { moving = false; }
}
// Signed in, a site put away stays listed as kept (the library is read once on load).
function remember(p) {
  if (W.library.some((x) => String(x.id) === String(p.id))) return;
  const screens = [...runs.values()].filter((e) => e.record.tobler_run.place_id === p.id).length;
  W.library.unshift({ id: p.id, name: p.name, updated_at: new Date().toISOString(), tags: p.tags || [], brief: { kind: p.kind, screens } });
}

// ---- Open ----------------------------------------------------------------------------------------------------------
/** Bring a kept site onto the page, with its screens (no reload). */
export async function openSite(id) {
  if (places.has(id)) { const p = places.get(id); focusPlace(p); return true; }
  if (moving) return false;
  if (W.busy) { note("Tobler is still working; open the site when it's done."); return false; }
  moving = true;
  try {
    const ok = inAccount() ? await openFromAccount(id) : await openFromBrowser(id);
    if (!ok) return false;
    W.openIds = openIn(W.openIds || [], id);
    keep();
    changed("set");
    nudge();
    return true;
  } finally { moving = false; }
}

/** New site: the drawing tools open; the person draws, finds or drops a file as usual. */
export function newSite() { openTray(true); $("tools")?.scrollIntoView({ block: "nearest" }); }

// ---- what's kept but not open ----------------------------------------------------------------------------------------
/** [{ id, name, updated_at, project, screens }] newest first: the account's library signed in, this browser's projects
 *  signed out; never the sites on the page, never archived ones. */
export function keptSites() {
  const open = new Set([...places.keys()].map(String));
  const all = inAccount()
    ? W.library.map((x) => ({ id: String(x.id), name: x.name, updated_at: x.updated_at, archived_at: x.archived_at, project: x.tags?.[0] || null, screens: x.brief?.screens ?? null, newest: x.brief?.newest || null }))
    : browserKept();
  return all.filter((x) => !x.archived_at && !open.has(String(x.id)) && !W.deleted.has(String(x.id)))
    .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
}
/** The analyst's one line about them (names only, up to ten; js/workingset.js). "" when there are none. */
export const keptLine = () => alsoKeptLine(keptSites(), W.openIds || [], { where: inAccount() ? "saved in the account" : "saved in this browser" });
