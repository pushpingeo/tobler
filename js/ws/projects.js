// Projects saved in this browser (js/projectstore.js): saving, picking up where the person left off, starting new.
import * as G from "../geometry.js";
import { runKey, sameKeyKind } from "../runkey.js";
import { listProjects, allProjects, placeSnapshot, projectName, newProjectId, movedOut, updateProject } from "../projectstore.js";
import { mergeProject, projectSites, createBases, learn, forgetSite, printOf, sitePrint, screenOf } from "../projectmerge.js";
import { startingSet } from "../workingset.js";
import { capFor, capWords } from "../browsercap.js";
import { mergeLayers } from "../placelayers.js";
import { W, $, store, places, counts, runs, changed, onRepaint } from "./state.js";
import { showRunOnMap, fitTo, whenMapIdle } from "./map.js";
import { newPlace, addShape, focusPlace, takeOffPlace } from "./places.js";
import { host } from "./host.js";
import { showRun, checkRuns, holdRun, openHeld, takeOffRuns } from "./runcard.js";
import { paintStatus, paintNote, refreshCard } from "./cards.js";
import { el, note } from "./chat.js";
import { expandSheet } from "./sheet.js";
import { CHANNEL } from "../runnav.js";
import { accountState, signedIn, accountsHere, openSignIn } from "./account.js";
import { restoreAccount, syncAccount, baselineRestored, offerMove, cleanMovedCopies, isSlim, isAway, readLibrary, sentWorkingSet, flushAccount, accountSaved, accountWhy, keepMine, takeSaved } from "./accountsync.js";
import { startSet, savedHere } from "./workingset.js";
import { sayUnsaved, replayNotes, afterSave } from "./keptwork.js";
import { runHash } from "../browsermove.js";

// ---- projects kept in this browser (js/projectstore.js) ---------------------------------------------------------
// The places and screens are saved as they change and put back on reload. Signed out, nothing leaves the browser. A
// new project keeps the old one, which the sites-and-screens strip can open again. Signed in (accounts step 5), the
// account keeps them instead (js/ws/accountsync.js), and the browser project is left as it was.
export let project;
let saveTimer = null;
// ---- the signed-out cap (H28: 5 projects of 5 sites; js/browsercap.js) --------------------------------------------
// The browser's projects, read on load and after each save or delete, so the check on a new site needs no wait.
let held = null;
let heldAt = 0;
const readHeld = async () => { try { held = await allProjects(); heldAt = Date.now(); } catch { held = null; } };
// After a save, the projects just written replace their old copies in `held`, rather than every project being read
// back in full after every save (the health review, 19 Dec: five projects of screens is megabytes each time). A full
// read still happens when there's nothing held yet, a write failed, or the last one is over a minute old (another tab
// of this browser may have changed a project meanwhile).
const keepHeld = (written, allOk) => {
  if (!held || !allOk || Date.now() - heldAt > 60000) return readHeld();
  for (const p of written) { const i = held.findIndex((x) => x.id === p.id); if (i >= 0) held[i] = p; else held.push(p); }
};
/** The browser's projects, read fresh (the library drawer, 19 Dec): every record, moved and LOCAL included. */
export async function heldNow() { await readHeld(); return held || []; }
/** Where new sites go, signed out (the library's New project makes the new one active). */
export function setActiveProject(id) { project.id = id || null; store.set("project", project.id); }
/** Room for `adding` more sites on this page? If not, the card says why and what to do, and nothing is made. */
// The active project's sites, open or not (the working set, 19 Dec: the cap counts the project, not the page).
const activeSites = () => projectSites((held || []).find((p) => p.id === project?.id) || null,
  { pageIds: [...places.keys()].filter((id) => (home.get(id) ?? project?.id) === project?.id), deleted: W.deleted });
export function roomFor(adding = 1) {
  const c = capFor({ accounts: accountsHere(), signedIn: signedIn() || !!project?.account, held: held || [], projectId: project?.id || null,
    sites: activeSites(), adding });
  if (!c) return true;
  showCapCard(c, adding);
  return false;
}
/** The same check for a tool: the words, or null when there's room. */
export function capMessage(adding = 1) {
  const c = capFor({ accounts: accountsHere(), signedIn: signedIn() || !!project?.account, held: held || [], projectId: project?.id || null, sites: activeSites(), adding });
  if (c) showCapCard(c, adding);
  return c ? capWords(c, adding) : null;
}
let capCard = null;
function showCapCard(c, adding) {
  capCard?.remove();
  const card = el("div", null, "msg analyst cap-card");
  card.append(el("p", capWords(c, adding)));
  const row = el("div", null, "picks");
  const go = el("button", "Sign in to save more", "chip primary"); go.type = "button"; go.dataset.op = "cap-signin";
  go.addEventListener("click", () => openSignIn());
  row.append(go);
  card.append(row);
  $("conversation").append(card);
  capCard = card;
  expandSheet();
  card.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
/** A place's own layers (step 2, js/placelayers.js): merged from runs' brought-in layers, full records only (a slim
 *  one has no `added`; it's merged when it's opened). Returns true if any place's list changed. */
export function fillLayers(records) {
  let any = false;
  for (const rec of records) {
    if (!rec?.tobler_run || (isSlim(rec) && !isAway(rec))) continue;
    if (mergeLayers(places.get(rec.tobler_run.place_id), rec)) any = true;
  }
  return any;
}
let resumeOffer = null; // { saved, card } while the person hasn't chosen Resume or Start new
// The repaint's last step (ws/state.js): what the page holds is saved once it's been drawn. The one owner of when a
// repaint saves (it was the site header's paint until H30's second step):
// - Signed out, an empty page saves nothing. A save there is taken as new work and would dismiss a pending "Pick up
//   where you left off?" (saveSoon, below), which must stay offered. A site or an analysis on the page is work to keep.
// - Signed in, an emptied page is still a change for the account (the last site deleted).
// - An analysis that landed or changed is saved without the usual wait: it's too big to hand over if the page is left.
let wait = 700;
function saveAfterRepaint(why) {
  wait = why?.has("runs") ? 0 : 700;
  if (signedIn() || places.size || runs.size) saveSoon();
}
let dirty = false; // something may have changed since the last save finished
/** Is anything on the page perhaps not kept yet? Asked as the page is left (js/ws/keptwork.js). */
export const maybeUnsaved = () => dirty || !!saving;
export function saveSoon() {
  if (project.restoring) return;
  dirty = true;
  // Signed in, the account keeps the page's places (js/ws/accountsync.js) and the browser project isn't saved: never
  // both live (invariant 7). Who's signed in is asked once on load; a save waits for the answer.
  if (signedIn() || project.account) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { dirty = false; syncAccount(); }, wait);
    return;
  }
  // New work before the person chose Resume or Start new: it's a new project, and the old one stays as it was.
  if (resumeOffer) startFresh();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveBrowser(); }, wait);
}

// ---- signed out: each page site saved back to its own browser project (the working set, 19 Dec) ----------------
// home: page site id → the browser project it belongs to. Set when a site is loaded from a project, and for a site made
// here to the active project (project.id) at its first save. The merge (js/projectmerge.js) writes only what this page
// changed (F159), takes a site out only when it was deleted here (W.deleted), and only adds screens; each project is
// read and written in one transaction (updateProject), so two tabs can't interleave (architect, 19 Dec).
export const home = new Map();
const bases = createBases(); // what storage held when this page last read or wrote each site and analysis
const mine = new Set(); // sites changed in two tabs where the person chose this page's
// Sites on the page whose changes aren't in storage, and why: id → { why: "clash", theirs } | { why: "deleted" } |
// { why: "account" } (moved into an account) | { why: "failed" } (the browser didn't write). Rebuilt by every save.
const unsaved = new Map();
let saving = null, saveAgain = false;
export function saveBrowser() {
  if (saving) { saveAgain = true; return saving; }
  saving = (async () => {
    try {
      if ((await accountState()).signed_in) { project.account = true; await syncAccount(); return; }
      dirty = false;
      await writeBrowser();
      dirty ||= unsaved.size > 0;
    } finally {
      saving = null;
      if (saveAgain) { saveAgain = false; saveBrowser(); } else if (!project.account) afterSave();
    }
  })();
  return saving;
}
// The page's sites and analyses by the browser project they belong to: project id → { snaps, runs, deleted }. A site
// made here gets its home, and a project if there's none yet. No waiting: also asked for as the page is left.
function byProject() {
  const needsHome = [...places.keys()].some((id) => !home.has(id)) || [...runs.values()].some((e) => !home.has(e.record.tobler_run.place_id));
  if (needsHome && !project.id) { project.id = newProjectId(); project.created_at = new Date().toISOString(); store.set("project", project.id); }
  if (places.size) store.set("kept", "yes"); // this browser holds work, so the front address opens the app (about.html)
  for (const id of places.keys()) if (!home.has(id)) home.set(id, project.id);
  const by = new Map();
  const of = (pid) => { if (!by.has(pid)) by.set(pid, { snaps: new Map(), runs: [], deleted: new Set() }); return by.get(pid); };
  for (const p of places.values()) of(home.get(p.id)).snaps.set(String(p.id), placeSnapshot(p));
  for (const e of runs.values()) {
    if (e.held || isSlim(e.record)) continue; // never a slim copy (signed out there are none)
    const pid = home.get(e.record.tobler_run.place_id) ?? project.id;
    if (pid) of(pid).runs.push(e.record);
  }
  for (const id of W.deleted) if (home.has(id)) of(home.get(id)).deleted.add(id);
  by.delete(null); by.delete(undefined);
  return by;
}
const changedSites = (part) => [...part.snaps].filter(([id, s]) => sitePrint(s) !== bases.sites.get(id)?.page).map(([id]) => id);
async function writeBrowser({ following = false } = {}) {
  if (!places.size && !runs.size && !W.deleted.size) { unsaved.clear(); return; }
  const not = new Map(); // `unsaved`, rebuilt
  const written = [];
  let ok = true, moved = false;
  const goneProjects = deletedProjects();
  for (const [pid, part] of byProject()) {
    // Deleted in the library, here or in another tab (20 Dec): nothing is written back.
    if (goneProjects.has(String(pid))) { for (const id of changedSites(part)) not.set(id, { why: "deleted" }); continue; }
    const undone = new Set([...W.undone].filter((id) => part.snaps.has(String(id))));
    try {
      let out = null;
      const saved = await updateProject(pid, (cur) => {
        if (movedOut(cur)) return null; // moved into an account: never written again (never both live)
        out = mergeProject(cur, { pid, snaps: part.snaps, deleted: part.deleted, undone, pageRuns: part.runs, counts: pid === project.id ? { ...counts } : {}, bases, mine });
        // A name the person gave (the library's Rename or New project) stays; otherwise the first site's name.
        if (out.record && !out.record.named) out.record.name = projectName(out.record.places);
        return out.record;
      });
      if (saved) written.push(saved);
      if (!out) { for (const id of changedSites(part)) not.set(id, { why: "account" }); continue; }
      learn(bases, out, part.deleted);
      for (const id of undone) W.undone.delete(id);
      for (const id of part.snaps.keys()) if (!out.clashes.has(id)) mine.delete(id);
      for (const [id, theirs] of out.clashes) not.set(id, { why: "clash", theirs });
      for (const id of out.lost) not.set(id, { why: "deleted" });
      // Moved to another project in another tab: this page saves it there from now on.
      for (const [id, to] of out.moved) { home.set(id, to); moved = true; }
    } catch (e) {
      ok = false;
      for (const id of [...part.snaps.keys(), ...part.deleted]) not.set(String(id), { why: "failed" });
      console.warn("Couldn't save the project in this browser:", e);
    }
  }
  await keepHeld(written, ok);
  if (moved && !following) return writeBrowser({ following: true });
  unsaved.clear();
  for (const [id, x] of not) unsaved.set(id, x);
  sayUnsaved(unsaved);
}
/** Why a site's changes aren't in this browser ("clash", "deleted", …), or null when they are. */
export const whyUnsaved = (id) => unsaved.get(String(id))?.why || accountWhy(id);
/** What isn't kept yet, for a note left behind as the page goes (js/handover.js). No waiting: the page may be gone next. */
export function notKept() {
  const parts = [];
  for (const [pid, part] of byProject()) {
    parts.push({ pid,
      sites: changedSites(part).map((id) => ({ snap: part.snaps.get(id), stored: bases.sites.get(id)?.stored || null })),
      deleted: [...part.deleted].map(String).filter((id) => bases.sites.has(id) || saving), // not one already taken out
      undone: [...W.undone].map(String).filter((id) => part.snaps.has(id)),
      counts: pid === project.id ? { ...counts } : {} });
  }
  return parts;
}
/** Changed in two places, and the person chose. here: this page's version is saved. Else the saved one replaces it. */
export async function settleClash(id, here) {
  if (signedIn() || project.account) return here ? keepMine(id) : takeSaved(id, (got) => { takeOffRuns(id); takeOffPlace(id); showFromAccount(got); });
  if (!here) return reopenSaved(id);
  mine.add(String(id));
  return flushSave(id);
}
/** The site as it's saved now, in place of the page's copy, with its analyses. */
export async function reopenSaved(id) {
  if (!places.has(id)) return true;
  takeOffRuns(id);
  takeOffPlace(id);
  forgetSite(bases, id);
  unsaved.delete(String(id));
  return openFromBrowser(id);
}
// Browser projects deleted in the library (20 Dec): ids in localStorage, which every tab of this browser shares, so a tab
// still holding one of its sites can't write the project back as new. Ids only (invariant 7: nothing leaves the browser).
const GONE = "deleted-projects";
export function deletedProjects() { try { return new Set(JSON.parse(store.get(GONE) || "[]").map(String)); } catch { return new Set(); } }
export function markProjectDeleted(id) { const s = deletedProjects(); s.add(String(id)); store.set(GONE, JSON.stringify([...s].slice(-200))); }

/** Save now, and wait for it. → whether the site `id` is kept in this browser as it is on the page; with no id, whether
 *  everything is. Signed in: whether the account answered. */
export async function flushSave(id = null) {
  clearTimeout(saveTimer);
  if (signedIn() || project.account) { await flushAccount(null); return accountSaved(); }
  await saveBrowser();
  while (saving) await saving;
  return id == null ? !unsaved.size : !unsaved.has(String(id));
}

// The sites kept in this browser that a page could open: [{ id, name, updated_at, project, screens, snap, record }].
function browserSites(list = held || []) {
  const out = [];
  for (const rec of list) {
    if (!rec || movedOut(rec) || rec.id === "account-local") continue;
    for (const snap of rec.places || []) {
      if (snap.moved_at) continue; // in an account now (step 6)
      const mine = (rec.runs || []).filter((r) => r?.tobler_run?.place_id === snap.id);
      const newest = mine.map((r) => r.tobler_run.finished_at || "").sort().at(-1) || null;
      out.push({ id: String(snap.id), name: snap.name || snap.alias, updated_at: rec.updated_at, archived_at: snap.archived_at, project: rec.id, projectName: rec.name, screens: mine.length, newest, snap, record: rec });
    }
  }
  return out;
}
// A site's archived screens (the library, 19 Dec: `runs_archived`, hashes as the account names a record, runHash) stay
// in its project but don't come onto the page; their numbers stay taken, so a new screen never reuses one.
async function dropArchived(saved) {
  const away = new Map();
  for (const p of saved.places || []) if (p.runs_archived?.length) away.set(String(p.id), new Set(p.runs_archived));
  if (!away.size) return saved;
  const keep = [], reserve = [...(saved.reserve || [])];
  for (const r of saved.runs || []) {
    const set = away.get(String(r?.tobler_run?.place_id));
    if (set && set.has(await runHash(r))) { reserve.push(r.tobler_run.id); continue; }
    keep.push(r);
  }
  return { ...saved, runs: keep, reserve };
}
/** The project a site on the page is in, for the switcher's first line: { id, name } or null ("Not in a project").
 *  Signed in, its tag among the account's live projects; signed out, its browser record when the person named it (a
 *  record named only after its first site isn't a project they made: Rob, 20 Dec). */
export function projectOf(p) {
  if (!p) return null;
  if (signedIn() || project?.account) {
    const id = (p.tags || [])[0];
    const hit = id ? (W.projects || []).find((x) => x.id === id && !x.archived_at) : null;
    return hit ? { id: hit.id, name: hit.name } : null;
  }
  const rec = (held || []).find((r) => r.id === (home.get(p.id) ?? project?.id));
  return rec?.named && rec.name ? { id: rec.id, name: rec.name } : null;
}
/** For the switcher and the analyst's line (js/ws/workingset.js). */
export const browserKept = () => browserSites().map(({ snap, record, ...x }) => x);
/** Open a site kept in this browser onto the page, with its screens. */
export async function openFromBrowser(id) {
  await readHeld();
  const hit = browserSites().find((x) => x.id === String(id));
  if (!hit) { note("That site isn't saved in this browser any more."); return false; }
  const rs = (hit.record.runs || []).filter((r) => r?.tobler_run?.place_id === hit.snap.id);
  return applyRestore(await dropArchived({ places: [hit.snap], runs: rs, counts: hit.record.counts }), { homes: new Map([[hit.id, hit.record.id]]), adding: true });
}
/** Undo a removal (F132): the site as it was kept when it went, with its id. Signed in, the account is asked to take it back
 *  before it's next saved (accountsync.js syncOnce). */
export function putBack(snap) {
  if (!applyRestore({ places: [snap], runs: [] }, { adding: true, undo: true })) return false;
  W.undone.add(String(snap.id));
  changed("places");
  return true;
}
/** Open a site from the account onto the page (its newest screen full, the rest slim). */
export async function openFromAccount(id) {
  let got;
  try { got = await restoreAccount({ ids: [id], local: false }); }
  catch (e) { note(`That site didn't open from your account: ${e.message}. Try again in a moment.`); return false; }
  if (!got.places.length) { note("That site isn't in your account any more."); return false; }
  return showFromAccount(got);
}
function showFromAccount(got) {
  const ok = applyRestore(got, { adding: true, where: "from your account" });
  baselineRestored(got.places.map((p) => p.id));
  if (fillLayers([...runs.values()].map((e) => e.record))) changed("places");
  return ok;
}
// These sites as this browser holds them now, with their screens, ready for applyRestore; null when there's nothing.
async function gatherSet(ids) {
  const kept = new Map(browserSites().map((x) => [x.id, x]));
  const active = project.id ? (held || []).find((p) => p.id === project.id) : null;
  const chosen = ids.map((id) => kept.get(id)).filter(Boolean);
  const homes = new Map(chosen.map((x) => [x.id, x.project]));
  const open = new Set(homes.keys());
  const runsOf = [];
  const records = new Set(chosen.map((x) => x.record));
  if (active && !movedOut(active)) records.add(active);
  for (const rec of records) {
    const own = new Set((rec.places || []).map((p) => String(p.id)));
    for (const r of rec.runs || []) {
      const pid = r?.tobler_run?.place_id;
      // A site's screens come with it; screens of a site deleted from the active project still show, marked removed.
      if (open.has(String(pid)) || (rec.id === project.id && !own.has(String(pid)))) { runsOf.push(r); if (!homes.has(pid)) homes.set(pid, rec.id); }
    }
  }
  if (!chosen.length && !runsOf.length) return null;
  runsOf.sort((x, y) => String(x.tobler_run.finished_at || "").localeCompare(String(y.tobler_run.finished_at || "")));
  const countsOf = {};
  for (const rec of records) for (const [k, v] of Object.entries(rec.counts || {})) countsOf[k] = Math.max(countsOf[k] || 0, v);
  const newest = [...records].map((x) => x.updated_at).sort().at(-1);
  return dropArchived({ name: chosen.length ? projectName(chosen.map((x) => x.snap)) : active?.name, updated_at: newest, created_at: active?.created_at, places: [...chosen].reverse().map((x) => x.snap), runs: runsOf, counts: countsOf, homes, order: chosen.map((x) => x.id) });
}
let settled = false;
/** Whether what was kept has been opened (or offered) yet: nothing is sent for the person before it has. */
export const projectSettled = () => settled;
export async function restoreProject() {
  // What a page left behind when it was closed or reloaded goes into its browser project first, signed in or not (F160).
  const askWhatsLeft = await replayNotes();
  try { await openKept(); } finally { settled = true; askWhatsLeft(); }
}
async function openKept() {
  await readHeld();
  if ((await accountState()).signed_in) { project.account = true; return restoreFromAccount(); }
  // Signed out, the page opens the working set (19 Dec): the sites last open, from whichever browser projects hold
  // them, never a whole project by itself. Nothing kept yet: the active project's sites, as before.
  const kept = new Map(browserSites().map((x) => [x.id, x]));
  store.set("kept", kept.size ? "yes" : null);
  const active = project.id ? (held || []).find((p) => p.id === project.id) : null;
  if (active && movedOut(active)) { project.id = null; store.set("project", null); } // in an account now: never opened here
  // A project opened on purpose (Earlier projects, or a report's ?open=): its sites are the set, opened at once.
  let picked = null;
  try { picked = sessionStorage.getItem("tobler-open-project"); sessionStorage.removeItem("tobler-open-project"); } catch { /* no session storage */ }
  if (picked && picked === project.id) project.openNow = true;
  let ids = savedHere();
  if (ids === null || project.openNow) ids = (project.id ? [...kept.values()].filter((x) => x.project === project.id).map((x) => x.id) : []).reverse();
  ids = ids.filter((id) => kept.has(id));
  // ?place= (a report's or briefing's Map, js/runnav.js): that site opens first, at once.
  if (project.openPlace) {
    if (kept.has(project.openPlace)) { ids = startingSet({ saved: ids, library: [...kept.values()], asked: project.openPlace }); project.openNow = true; }
    else note("That site isn't saved in this browser. Sign in if it's in your account.");
  }
  try { project.earlier = (await listProjects()).filter((p) => p.id !== project.id); } catch { project.earlier = []; }
  const saved = await gatherSet(ids);
  if (!saved) { startSet([]); changed("set"); return; }
  // Ask first (Rob, 24 Nov): restored run cards without their conversation looked like stray old runs. The page opens
  // empty, with one line offering the working set back.
  if (project.openNow) { applyRestore(saved, { homes: saved.homes, order: saved.order }); return; }
  offerResume(saved);
  changed("load"); // the load has decided: the header shows if a site was drawn meanwhile (and that work is saved)
}
// Signed in: the account's working set (19 Dec): GET /places (the library) and GET /working-set, then only those
// places (GET /places?open=1&ids=…), the newest screen of each full. Work kept in the browser from before signing in
// isn't shown here: offerMove (step 6) asks, once, whether to move it in.
async function restoreFromAccount() {
  project.earlier = [];
  let saved;
  try {
    const lib = await readLibrary();
    W.library = lib.library;
    sentWorkingSet(lib.saved);
    const ids = startingSet({ saved: lib.saved, asked: project.openPlace || null,
      library: lib.library.map((x) => ({ id: String(x.id), updated_at: x.updated_at, archived_at: x.archived_at, screens: x.brief?.screens ?? 0 })) });
    saved = await restoreAccount({ full: project.openPlace || null, ids });
    saved.order = ids;
  }
  catch (e) { note(`Your account's places didn't load: ${e.message}. Reload to try again; places made now are saved to your account.`); changed("load"); return; }
  if (saved.places.length || saved.runs.length) {
    const more = saved.total > saved.shown ? `; ${saved.total - saved.shown} more ${saved.total - saved.shown === 1 ? "is" : "are"} saved there, and the site list opens ${saved.total - saved.shown === 1 ? "it" : "them"}` : "";
    applyRestore(saved, { where: `from your account${more}`, order: saved.order });
    baselineRestored(saved.places.map((p) => p.id));
    if (fillLayers([...runs.values()].map((e) => e.record))) changed("places");
  } else { startSet([]); changed("set"); }
  // The browser's copies of what was moved in leave once the account is read back (step 7), before the offer counts
  // what's still here.
  project.cleaned = cleanMovedCopies().catch(() => null).finally(() => offerMove());
}
function offerResume(saved) {
  const nSites = saved.places?.length || 0, nRuns = saved.runs?.length || 0;
  const card = el("div", null, "msg analyst resume");
  const when = saved.updated_at ? new Date(saved.updated_at).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "";
  card.append(el("p", `Pick up where you left off? ${saved.name || "Your last sites"}${nSites > 1 ? ` and ${nSites - 1} more` : ""}: ${nSites} site${nSites === 1 ? "" : "s"}${nRuns ? `, ${nRuns} ${nRuns === 1 ? "analysis" : "analyses"}` : ""}${when ? `, last changed ${when}` : ""}.`));
  const row = el("div", null, "picks");
  const resume = el("button", "Resume", "chip primary"); resume.type = "button"; resume.dataset.op = "resume";
  const fresh = el("button", "Start new", "chip"); fresh.type = "button"; fresh.dataset.op = "fresh";
  resume.addEventListener("click", async () => {
    const had = resumeOffer?.saved;
    card.remove();
    resumeOffer = null;
    if (!had) return;
    // Read again: the offer may have stood here while another tab changed a site (F159).
    await readHeld();
    const s = (await gatherSet(had.order || [])) || had;
    applyRestore(s, { homes: s.homes, order: s.order });
  });
  fresh.addEventListener("click", () => startFresh());
  row.append(resume, fresh);
  card.append(row);
  $("conversation").prepend(card); // first, above the welcome card: someone coming back sees it before the pitch
  resumeOffer = { saved, card };
  expandSheet(); // on a phone the sheet starts lowered; the question needs to be seen
}
// Start new without a reload: the last sites stay kept, listed in the site switcher; nothing is open and no project
// is active, so a new site starts a new project.
function startFresh() {
  if (!resumeOffer) return;
  const { card } = resumeOffer;
  resumeOffer = null;
  card.remove();
  if (project.id) project.earlier = [...(project.earlier || []).filter((x) => x.id !== project.id), ...(held || []).filter((p) => p.id === project.id && !movedOut(p))
    .map((p) => ({ id: p.id, name: p.name, updated_at: p.updated_at, sites: p.places?.length || 0, screens: p.runs?.length || 0 }))];
  project.id = null; project.created_at = null;
  store.set("project", null);
  startSet([]);
  changed("set");
}
// adding (the working set's Open): one site joins the page as it is, without the "picked up" note or moving the view
// for anything else. homes (signed out): which browser project each site and screen belongs to. order: the working
// set's ids, most recent first. Returns whether anything came onto the page.
function applyRestore(saved, { where = "saved in this browser", homes = null, order = null, adding = false, undo = false } = {}) {
  project.restoring = true;
  if (!adding) project.created_at = saved.created_at;
  const notShown = [];
  const before = new Set(runs.keys());
  // What storage holds, before the page adds its defaults: what a save compares with (js/projectmerge.js). Not for a
  // site put back by Undo, which storage may no longer hold, nor signed in, where the account's versions do this.
  const read = project.account || undo ? null : { sites: (saved.places || []).map((x) => [String(x.id), sitePrint(x)]), runs: (saved.runs || []).map((r) => [r, printOf(r)]) };
  try {
    for (const snap of saved.places || []) {
      const mode = snap.feature.geometry.type === "Point" ? "point" : /LineString/.test(snap.feature.geometry.type) ? "linestring" : "polygon";
      const bad = addShape(snap.id, G.toTool(snap.feature.geometry).outline, mode);
      if (bad) { notShown.push(`${snap.name || snap.alias || "a site"} (${bad.reason})`); continue; }
      if (homes?.has(snap.id)) home.set(snap.id, homes.get(snap.id));
      const p = newPlace(snap.id, snap.feature, { status: snap.status, origin: snap.origin, extraParts: snap.extraParts || [], name: snap.name, given: snap.given });
      Object.assign(p, { alias: snap.alias, edits: snap.edits || [], former: snap.former, scale: snap.scale, scaleFrom: snap.scaleFrom || p.scaleFrom, ...(snap.layers ? { layers: snap.layers } : {}),
        ...(snap.tags ? { tags: snap.tags } : {}), ...(snap.archived_at ? { archived_at: snap.archived_at } : {}), ...(snap.runs_archived ? { runs_archived: snap.runs_archived } : {}), ...(snap.note ? { note: snap.note } : {}) });
      paintStatus(p);
      paintNote(p);
      refreshCard(p);
    }
    for (const [k, v] of Object.entries(saved.counts || {})) counts[k] = Math.max(counts[k] || 0, v || 0);
    for (const id of saved.reserve || []) host.screening.reserve(id); // archived screens: numbers stay taken
    if (homes) for (const r of saved.runs || []) { const pid = r?.tobler_run?.place_id; if (homes.has(pid) && !home.has(pid)) home.set(pid, homes.get(pid)); }
    // Slim-first (18 Dec): a screen the account sent slim is held without a card until it's picked (the screen list on the tabs);
    // only the full ones, the screens the map shows, get their cards now.
    let held = 0;
    const clashes = [];
    for (const record of saved.runs || []) {
      // Two different screens of one site given the same number (made in two tabs or on two devices at once): the
      // first is kept on the page and the second said, never overwritten (js/runkey.js; architect, 19 Dec). The same
      // screen saved again (the same start time) replaces its older copy.
      const had = runs.get(runKey(record));
      if (had && had.record !== record && sameKeyKind(had.record, record) === "clash") { clashes.push(record); continue; }
      if (isSlim(record) && !isAway(record)) { host.screening.reserve(record.tobler_run.id); holdRun(record); held++; continue; }
      host.screening.restore(record);
      showRun(record);
    }
    checkRuns();
    for (const [id, stored] of read?.sites || []) if (places.has(id)) bases.sites.set(id, { stored, page: sitePrint(placeSnapshot(places.get(id))) });
    for (const [r, stored] of read?.runs || []) if (runs.get(runKey(r))?.record === r) bases.runs.set(screenOf(r), { stored, page: printOf(r) });
    const sayClashes = () => { if (clashes.length) note(`${clashes.map((r) => `${r.tobler_run.site?.name || "A site"} has two analyses numbered ${r.tobler_run.id}`).join("; ")} (made at the same time in two places). The first is shown; ${clashes.length === 1 ? "the other is" : "the others are"} still saved${project.account ? " in your account" : ""}.`); };
    if (adding) {
      const snap = (saved.places || [])[0];
      const p = snap && places.get(snap.id);
      if (!p) { if (notShown.length) note(`${notShown[0]} couldn't be shown on the map. It's still saved.`); return false; }
      const mine = [...runs.entries()].filter(([k, e]) => !before.has(k) && e.record.tobler_run.place_id === p.id);
      const newest = mine.map(([, e]) => e).filter((e) => !e.held).at(-1);
      focusPlace(p, { scroll: false });
      if (newest) showRunOnMap(newest.record); else fitTo(p.feature, { maxZoom: 14 });
      const n = mine.length;
      if (undo) { note(`Put ${p.name} back.`); return true; }
      note(`Opened ${p.name}${n ? ` with ${n === 1 ? "its analysis" : `its ${n} analyses`}` : ""}, ${where}.${mine.some(([, e]) => e.held) ? " Its earlier analyses open from the list on the Report tab." : ""}`);
      sayClashes();
      return true;
    }
    // Back to where they were: the newest screen on the map, or the last site, once the map has settled.
    // A held (slim) screen is never shown on the map: the newest full one is (the health review, 19 Dec).
    const last = [...runs.values()].filter((e) => !e.held && !isAway(e.record)).at(-1);
    const lastPlace = [...places.values()].at(-1);
    const back = () => {
      if (project.openPlace && showPlace(project.openPlace, { instant: true })) return;
      if (last) showRunOnMap(last.record, { instant: true, keepFocus: true });
      else if (lastPlace) fitTo(lastPlace.feature, { maxZoom: 14, instant: true });
    };
    // The newest screen's site comes into focus with it, so the tabs show it (18 Dec); set while restoring, so it
    // isn't taken for an edit.
    const lastSite = last?.record.tobler_run.place_id != null ? places.get(last.record.tobler_run.place_id) : null;
    if (lastSite && !project.openPlace) focusPlace(lastSite, { scroll: false });
    back();
    // Once more when the map has settled, unless the person has gone somewhere else by then (U28: it took them back).
    const touches = W.touches;
    whenMapIdle(() => { if (W.touches === touches) back(); });
    const nSites = (saved.places?.length || 0) - notShown.length, nRuns = saved.runs?.length || 0;
    note(`Picked up where you left off: ${nSites} site${nSites === 1 ? "" : "s"}${nRuns ? ` and ${nRuns} ${nRuns === 1 ? "analysis" : "analyses"}` : ""}, ${where}.${held ? ` ${held === 1 ? "One earlier analysis is" : `${held} earlier analyses are`} saved with ${held === 1 ? "its site" : "their sites"}: open the Report tab and pick ${held === 1 ? "it" : "one"} from the list.` : ""}`);
    sayClashes();
    // A site that can't go on the map is said, never skipped quietly (F102: it was dropped with no message).
    if (notShown.length) note(`${notShown.length === 1 ? "One site" : `${notShown.length} sites`} couldn't be shown on the map: ${notShown.join("; ")}. ${notShown.length === 1 ? "It's still saved, and its analyses load" : "They're still saved, and their analyses load"} as usual.`);
  } finally {
    project.restoring = false;
  }
  // Older places get their layers once from their screens (Rob, 19 Dec). Signed in, after the baseline (below), so the
  // account is sent the filled list; signed out, the browser project keeps it at the save that follows the repaint
  // asked for below.
  if (!project.account) {
    fillLayers([...runs.values()].map((e) => e.record));
    for (const id of places.keys()) { // what that filled in is worth writing, never worth asking about
      const base = bases.sites.get(String(id)), page = base && sitePrint(placeSnapshot(places.get(id)));
      if (base && page !== base.page) Object.assign(base, { page, soft: true });
    }
  }
  // The working set is what's on the page now, in the order it was kept (a site that couldn't be drawn isn't open, and
  // stays kept as stored: the save never takes out a site that wasn't deleted here).
  if (!adding) {
    const onPage = [...places.keys()].map(String);
    startSet([...(order || []).map(String).filter((id) => onPage.includes(id)), ...onPage.reverse().filter((id) => !(order || []).map(String).includes(id))]);
  }
  changed("places");
  return true;
}
// A place on the map: its newest screen, or the place itself. False when the page doesn't hold it.
function showPlace(id, { instant = false } = {}) {
  const run = [...runs.values()].reverse().find((e) => e.record.tobler_run.place_id === id && !e.record.tobler_run.interim);
  // Asked for by place (a report's Map tab, ?place=): that site comes into focus, so its tabs show.
  if (run && !run.card) { openHeld(run); return true; } // held (slim-first): opened from the account first
  if (run) { showRunOnMap(run.record, { instant }); return true; }
  const p = places.get(id);
  if (p) { focusPlace(p, { scroll: false }); fitTo(p.feature, { maxZoom: 14, instant }); return true; }
  return false;
}

// The report and briefing pages ask, over a BroadcastChannel, whether a workspace holds their run's place, so their
// Map tab can go back to this tab rather than open a second workspace (js/runnav.js; Rob, 4 Dec; by place since the
// shell's tabs, 18 Dec). The tab that answers shows the place. An older page asks by project.
function answerViews() {
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (e) => {
      const m = e.data;
      if (m?.ask !== "map" || !m.id) return;
      if (m.place ? places.has(m.place) : (!m.project || m.project === project.id)) {
        ch.postMessage({ mapFor: m.id });
        if (m.place) showPlace(m.place);
      }
    };
  } catch { /* no BroadcastChannel: the Map tab opens the workspace instead */ }
}

export function initProjects() {
  onRepaint("save", saveAfterRepaint); // the save is the repaint's last step (ws/state.js)
  answerViews();
  project = { id: store.get("project") || null, created_at: null, restoring: false, earlier: [] };
  // ?open=<project>: the Map tab of a report or briefing (js/runnav.js) asks for its run's project back, at once. The
  // address is put back without it, so a reload doesn't ask again.
  const q = new URLSearchParams(location.search);
  const open = q.get("open");
  if (open && /^[\w-]{1,80}$/.test(open)) {
    project.id = open; project.openNow = true; store.set("project", open);
  }
  // ?place=<id> (since 18 Dec): the place a report's Map tab asked for. Opened from the account signed in, or from
  // the browser project holding it signed out (restoreProject), then shown on the map.
  const place = q.get("place");
  if (place && /^[\w-]{1,80}$/.test(place)) project.openPlace = place;
  if (open || place) { const u = new URL(location.href); u.searchParams.delete("open"); u.searchParams.delete("place"); history.replaceState(history.state, "", u.href); }
}
