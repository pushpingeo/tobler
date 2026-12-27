// Signed in, the page keeps places in the account (accounts step 5, 18 Dec; invariant 7 as Rob worded it 17 Dec
// ~22:28 and 18 Dec 06:44). js/ws/projects.js calls restoreAccount() on load and syncAccount() where it would save to
// the browser; signed out, neither is ever called and nothing here sends a request.
//
// - The account's places and their full run records are the page's places and runs (newest 50 places).
// - Never both live: signed in, the page doesn't save the browser project. Work from before signing in stays in the
//   browser until the person says yes to moving it in (offerMove, step 6, js/browsermove.js); moved, it's marked there
//   and never opened from the browser again.
// - A place from a secured service is kept in the account only with a yes, asked once on the page; the server keeps
//   its outline and the service's name, never its address. Without a yes it stays in this browser (LOCAL, below).
//   A run with data from a secured service always stays in this browser.
// - A save that meets a newer version (changed on another device or tab, or through MCP) is joined to it (js/sitejoin.js):
//   an analysis is always kept. The site itself changed on both sides: the account's stands and the page asks which to
//   save. Changed there only, or deleted there: said, once what's new here is kept (js/ws/keptwork.js; F161, 26 Dec).
// - Deleting a place on the page removes it from the account's list (soft: kept until the account is deleted).
import { placeApi, createTracker } from "../accountplaces.js";
import { placeSnapshot, saveProject, loadProject, allProjects, deleteProject, updateProject } from "../projectstore.js";
import { toAsk, pending, summarise, moveProject, markOffered, cleanMoved, planProjects, ensureProject, withoutMovedCopy, LOCAL as MOVE_LOCAL } from "../browsermove.js";
import { accountId, accountEmail } from "./account.js";
import { NotThisAccount, accountFetch, pageAccount } from "../accountfetch.js";
import { newSitesProject } from "./library.js";
import { mergeProject } from "../projectmerge.js";
import { holdsSecured } from "../storedruns.js";
import { W, $, places, runs } from "./state.js";
import { el, note, activity } from "./chat.js";
import { expandSheet } from "./sheet.js";
import { sayUnsaved } from "./keptwork.js";
import { itselfPrint } from "../sitejoin.js";
import { restText, restId, takeShapes, putShapesBack } from "../shapesaway.js";
import { analysisRef } from "../runname.js";
import { currentSite } from "./places.js";
import { onPhone } from "./device.js";
import { textId } from "../hashes.js";

export const DESK = 50; // the newest places opened, as MCP's desk
const LOCAL = MOVE_LOCAL; // this browser's project for what a signed-in page keeps here (secured, no yes)
const api = placeApi();
const T = createTracker();
const asking = new Set(); // secured places with a question on the page
const declined = new Set(); // secured places the person kept in this browser
const told = new Set(); // one-off notes already given (by key)
// The working set (19 Dec): which places the last save couldn't keep (refused, a conflict, a screen that didn't upload),
// so Put away can refuse to take one off the page before it's safely kept (architect review).
let unsaved = new Set(), syncFailed = false;
// What the account's answers mean for each site on the page: id → { why: "clash" | "behind" | "deleted", … } (sayUnsaved).
const asks = new Map();
let notUploaded = new Set(); // sites with an analysis the last save couldn't upload
const reopening = new Set(); // sites being swapped for the account's version: nothing of them is saved meanwhile
let busy = null, again = false;

const securedPlace = (p) => p?.origin?.method === "service" && p.origin?.service?.secured === true;
const tellOnce = (k, text) => { if (!told.has(k)) { told.add(k); note(text); } };

// ---- slim-first (Rob, 18 Dec ~21:30) -------------------------------------------------------------------------------
// The account opens with full records only for the screens the map shows (the server's openLines decides: the newest
// place with screens, and the place asked for). The others arrive slim (js/share.js slimRun: the flags' features,
// simplified) and are held without a card. A slim record is never shown on the map, opened in a tab, read by a re-run
// or saved back: fullRun() fetches the full record first. slimOf: record → { place, hash }.
//
// The other kind of not-whole record (H36, 26 Dec; js/shapesaway.js): on a phone, an analysis that isn't the current site's
// has its shapes away. It's the full record otherwise, with its card. One register for both, so whatever asks isSlim before
// drawing, re-running or saving is right for either; isAway tells them apart. slimOf: … { away: true, rest }: rest is the id of everything but its shapes.
const slimOf = new WeakMap();
export const isSlim = (record) => slimOf.has(record);
export const isAway = (record) => !!slimOf.get(record)?.away;
/** A slim screen's hash as the account names it (the library's screen archive, 19 Dec); null for a full record. */
export const heldHash = (record) => slimOf.get(record)?.hash || null;
const fetching = new Map(); // hash → promise of the full record
/** The full record for a slim one (the same record back if it isn't slim, or once its shapes are back). Throws if the
 *  account doesn't answer. */
export function fullRun(record) {
  const s = slimOf.get(record);
  if (!s) return Promise.resolve(record);
  if (!fetching.has(s.hash)) {
    fetching.set(s.hash, (async () => {
      const r = await api.getRun(s.place, s.hash);
      if ([404, 410].includes(r.status)) throw new Error("it isn't in your account any more");
      if (r.status !== 200 || !r.body?.tobler_run) throw new Error(r.body?.error || `the analysis didn't load (error ${r.status})`);
      if (s.away) {
        if (!putShapesBack(record, r.body)) throw new Error("your account's copy lists other features");
        slimOf.delete(record);
        onWhole?.(record);
        return record;
      }
      T.runSent(r.body, s.hash);
      return r.body;
    })().finally(() => fetching.delete(s.hash)));
  }
  return fetching.get(s.hash);
}
let onWhole = null; // (record) → its shapes are back (js/ws/runcard.js makes its share link again)
export const whenWhole = (fn) => { onWhole = fn; };
const opening = new Map(); // record → promise
/** An analysis's shapes back before it's drawn, said while it's fetched. → whether they are; if not, it says why. */
export function openShapes(record) {
  if (!isAway(record)) return Promise.resolve(true);
  if (!opening.has(record)) {
    activity(`Opening ${analysisRef(record.tobler_run)} of ${record.tobler_run.site.name} from your account…`, true, "pulse");
    opening.set(record, fullRun(record).then(() => { activity(""); return true; }, (e) => {
      activity("");
      note(`${analysisRef(record.tobler_run)} of ${record.tobler_run.site.name} didn't open from your account: ${e instanceof TypeError ? "it couldn't be reached" : e.message}. The map is as it was.`); // a TypeError is the browser's "no connection"
      return false;
    }).finally(() => opening.delete(record)));
  }
  return opening.get(record);
}
// record → { hash, rest }: what this save left the account holding it as, and all but its shapes as that was sent (text, and
// its id). Filled by one save and emptied once letShapesGo has looked.
const keptAs = new Map();
const lent = new Map(); // record → how many are reading its shapes now
/** Read an analysis's shapes over something that waits (a data pack, a share link, a re-assessment): they're back first if they
 *  were away, and don't go until it's done, wherever the person goes meanwhile. Without it a data pack begun on one site and
 *  finished on another had no findings in it (the architect, 27 Dec). */
export function withShapes(record, read) {
  lent.set(record, (lent.get(record) || 0) + 1);
  const back = () => { const n = lent.get(record) - 1; if (n) lent.set(record, n); else lent.delete(record); };
  // Read at once where they're here, as nearly always: a copy to the clipboard has to start inside the click.
  return (isAway(record) ? fullRun(record).then(() => read(record)) : (async () => read(record))()).finally(back);
}
/** After a save, on a phone: the shapes of every analysis but the current site's go. Only one the account holds exactly as it
 *  is here, and nothing while a turn or an analysis is running: anything else stays whole, and is looked at after the next save. */
function letShapesGo() {
  const kept = new Map(keptAs);
  keptAs.clear();
  if (!onPhone() || W.busy || W.interim) return;
  const here = new Set([currentSite()?.id, W.shownRun ? runs.get(W.shownRun)?.record.tobler_run.place_id : null]);
  for (const e of runs.values()) {
    const rec = e.record, id = rec.tobler_run.place_id, k = kept.get(rec);
    if (!k || !e.card || isSlim(rec) || lent.has(rec) || here.has(id) || !T.lastRuns(id).includes(k.hash) || restText(rec) !== k.text) continue;
    takeShapes(rec);
    slimOf.set(rec, { place: id, hash: k.hash, away: true, rest: k.rest });
  }
}
let onFull = null; // (entry, full) → the page swaps it in (js/ws/runcard.js upgradeHeld)
export const whenFull = (fn) => { onFull = fn; };
/** Every slim screen of a place made full, before a re-run reads the place's earlier screens. */
export async function fullForPlace(id) {
  for (const e of [...runs.values()]) {
    if (e.record.tobler_run.place_id !== id || !isSlim(e.record)) continue;
    const full = await fullRun(e.record);
    onFull?.(e, full);
  }
}
/** Screens, studies, budgets and their plans wait until their place's earlier screens are full (they're compared and
 *  carried, and a plan lists the layers its place brought in: the health review, 19 Dec). */
export function guardScreening(s) {
  for (const k of ["screen", "study", "budget", "preview"]) {
    const f = s[k];
    if (typeof f !== "function") continue;
    s[k] = async function (...args) {
      const place = args.find((a) => a && typeof a === "object" && "feature" in a && "id" in a);
      if (place) await fullForPlace(place.id);
      return f.apply(this, args);
    };
  }
}

/** The account's places and runs, plus what this browser keeps beside them: { places, runs, counts, shown, total }. */
export async function restoreAccount({ full = null, ids = null, local = true } = {}) {
  const out = { places: [], runs: [], counts: { Point: 0, Line: 0, Area: 0 }, shown: 0, total: 0 };
  // One request (tobler-web's openLines): the newest DESK places, newest first, each followed by its full runs. The
  // page puts places back oldest first, as before.
  const got = [];
  let cur = null, whole = null;
  for await (const line of api.open({ slim: true, full, ids })) {
    if (line.total != null) { out.total = line.total; continue; }
    if (line.place) {
      const { schema, runs: hashes = [], ...snap } = line.place.body;
      T.loaded(line.place.id, line.place.version, line.place.body);
      cur = { snap, runs: [], away: new Set(Array.isArray(snap.runs_archived) ? snap.runs_archived : []) };
      got.push(cur);
      continue;
    }
    if (line.run && line.record && cur && line.run.place === cur.snap.id) {
      // An archived screen (the library, 19 Dec) stays in the account and off the page; its number stays taken.
      if (cur.away.has(line.run.hash)) { (out.reserve ||= []).push(line.record?.tobler_run?.id); continue; }
      // A slim copy is a share link's shape, which leaves out the site's id: the page's copy gets it back, so the screen is
      // known by its site and number (js/runkey.js) like its full record. Never saved back (slim, above).
      if (line.run.slim) { slimOf.set(line.record, { place: line.run.place, hash: line.run.hash }); if (line.record.tobler_run && line.record.tobler_run.place_id == null) line.record.tobler_run.place_id = line.run.place; }
      else {
        T.runSent(line.record, line.run.hash);
        // On a phone only the analysis about to be shown is held whole: the first site's that has one, as the page picks it
        // (js/ws/projects.js applyRestore), or the site asked for.
        if (onPhone() && cur.snap.id !== full && whole !== null && whole !== cur.snap.id) {
          slimOf.set(line.record, { place: cur.snap.id, hash: line.run.hash, away: true, rest: await restId(line.record) });
          takeShapes(line.record);
        } else whole ??= cur.snap.id;
      }
      cur.runs.push(line.record);
    }
  }
  for (const g of got.reverse()) { out.places.push(g.snap); out.runs.push(...g.runs); }
  out.shown = out.places.length;
  // What a signed-in page kept in this browser (secured places without a yes, and their runs): its places always open
  // (they can't be put away: nothing else keeps them), its screens only with their site.
  try {
    const kept = await loadProject(LOCAL);
    if (local) for (const p of kept?.places || []) { declined.add(p.id); out.places.push(p); }
    const open = new Set(out.places.map((p) => String(p.id)));
    out.runs.push(...(kept?.runs || []).filter((r) => open.has(String(r?.tobler_run?.place_id))));
  } catch { /* no browser store */ }
  // Aliases go on from the highest number kept ("Area 3" → the next is "Area 4").
  for (const p of out.places) {
    const m = /^(Point|Line|Area) (\d+)$/.exec(p.alias || "");
    if (m) out.counts[m[1]] = Math.max(out.counts[m[1]], +m[2]);
  }
  return out;
}

/** Once the account's places are on the page: their current shape is what the account holds, so nothing is re-sent. */
export function baselineRestored(ids) {
  // Only the ones just opened: another site on the page may have a change that isn't saved yet.
  const opened = new Set(ids.map(String));
  for (const p of places.values()) if (opened.has(String(p.id)) && T.has(p.id)) { const at = screenedAt(p.id); T.baseline(p.id, { ...placeSnapshot(p), ...(at ? { screened_at: at } : {}), runs: T.lastRuns(p.id) }); }
}

function askSecured(p) {
  if (asking.has(p.id) || declined.has(p.id)) return;
  asking.add(p.id);
  const card = el("div", null, "msg analyst secured-keep");
  card.append(el("p", `${p.name} came from your organisation's secured service (${p.origin.service.layer}). Keep it in your Tobler account? Tobler keeps its outline and the layer's name, never the service's address. Screens that read secured layers stay in this browser either way.`));
  const row = el("div", null, "picks");
  const yes = el("button", "Keep it in my account", "chip primary"); yes.type = "button"; yes.dataset.op = "secured-keep";
  const no = el("button", "Keep it in this browser only", "chip"); no.type = "button"; no.dataset.op = "secured-local";
  yes.addEventListener("click", () => { p.origin.service.kept_yes_at = new Date().toISOString(); asking.delete(p.id); card.remove(); syncAccount(); });
  no.addEventListener("click", () => { declined.add(p.id); asking.delete(p.id); card.remove(); note(`${p.name} stays in this browser only.`); syncAccount(); });
  row.append(yes, no);
  card.append(row);
  $("conversation").append(card);
  expandSheet();
  card.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// When a place's newest screen on the page started (archived screens aren't on the page): the library's date (19 Dec),
// kept in its body so the account lists it without reading records. The same for a save and the restore's baseline.
function screenedAt(id) {
  let at = null;
  for (const e of runs.values()) {
    const r = e.record?.tobler_run;
    if (r?.place_id !== id) continue;
    const t = r.started_at || r.finished_at;
    if (t && (!at || t > at)) at = t;
  }
  return at;
}

// A site as the account would keep it, or why it isn't sent: "local" (secured, kept in this browser), "ask" (secured,
// not answered yet), "reopening". One owner, so a save made while leaving sends nothing an ordinary one wouldn't.
function forAccount(p) {
  if (securedPlace(p) && declined.has(p.id)) return { why: "local" };
  if (securedPlace(p) && !p.origin.service.kept_yes_at) return { why: "ask" };
  if (reopening.has(p.id)) return { why: "reopening" };
  // A site made on this page (the account has never held it) goes into the project last picked in the drawer (Rob's
  // card, 19 Dec ~21:10); none picked, or that project archived or gone: "Not in a project".
  if (!T.has(p.id) && !(p.tags || []).length) { const into = newSitesProject(); if (into) p.tags = [into]; }
  const snap = placeSnapshot(p);
  const at = screenedAt(p.id);
  if (at) snap.screened_at = at;
  return { snap };
}
// A site deleted on the page leaves the account. True when the account no longer has it.
async function takeOut(id, how = {}) {
  const r = await api.remove(id, { erase: W.erase.has(id), ...how });
  if (![200, 404, 410].includes(r.status)) return false;
  forgetPut(id);
  if (W.erase.has(id)) await forgetMovedCopy(id);
  return true;
}
const deletedHere = () => T.ids().filter((id) => !places.has(id) && W.deleted.has(id));

async function syncOnce() {
  const local = { places: [], runs: [] };
  const failed = new Set(), stuck = new Set();
  const byPlace = new Map();
  for (const e of runs.values()) {
    const rec = e.record;
    const id = rec?.tobler_run?.place_id;
    if (!id) continue;
    if (!byPlace.has(id)) byPlace.set(id, []);
    byPlace.get(id).push(rec);
  }
  // Sites put back after a removal (F132): the account takes them back first, or it would refuse them as deleted. What it
  // then holds is read again, so the save that follows starts from its version and its analyses.
  for (const id of [...W.undone]) {
    const { status, body } = await api.restore(id);
    if (status >= 500) throw new Error(body?.error || `HTTP ${status}`);
    if (status === 200 && !T.has(id)) { const got = await api.get(id); if (got.status === 200) T.loaded(id, got.body.version, got.body.body); }
    W.undone.delete(id); // 404: the account never held it, and it's saved as a new one
  }
  for (const p of places.values()) {
    const { why, snap } = forAccount(p);
    if (why === "local") { local.places.push(placeSnapshot(p)); local.runs.push(...(byPlace.get(p.id) || [])); continue; }
    if (why === "reopening") continue;
    if (why) { if (why === "ask") askSecured(p); failed.add(p.id); continue; }
    // The place first (a run can only be kept for a place the account has), then its runs, then the place again
    // with their hashes if they changed.
    let out = await T.save(api, p.id, { ...snap, runs: T.lastRuns(p.id) });
    if (!handle(p, out)) { failed.add(p.id); continue; }
    // Start from what the account already lists for this place: a screen the page didn't load (a restore that stopped
    // part-way) is never dropped from the account by a save. The page has no way to remove a screen, so a list only
    // grows (step 7, 18 Dec: once moved copies leave the browser, a dropped screen would be lost for good).
    const hashes = [...T.lastRuns(p.id)], had = hashes.length;
    for (const rec of byPlace.get(p.id) || []) {
      // Changed while its shapes were away (marked out of date, an offer answered): they come back first, then it's saved whole.
      if (isAway(rec) && await restId(rec) !== slimOf.get(rec)?.rest) {
        try { await fullRun(rec); }
        catch (e) { if (e instanceof NotThisAccount) throw e; failed.add(p.id); stuck.add(p.id); continue; }
      }
      // A slim screen is already in the account under its hash; it's never sent back (only the full record is kept).
      if (isSlim(rec)) { const h = slimOf.get(rec).hash; if (!hashes.includes(h)) hashes.push(h); continue; }
      if (holdsSecured(rec)) { local.runs.push(rec); tellOnce(`run-secured:${p.id}`, `An analysis of ${p.name} read a secured layer, so it stays in this browser, not in your account.`); continue; }
      const text = onPhone() ? restText(rec) : null;
      const h = await T.saveRun(api, p.id, rec);
      if (h && text) keptAs.set(rec, { hash: h, text, rest: await textId(text) });
      if (!h) { failed.add(p.id); stuck.add(p.id); }
      if (h && !hashes.includes(h)) hashes.push(h);
    }
    if (stuck.has(p.id) && await T.gone(api, p.id)) { handle(p, { gone: true }); continue; }
    out = await T.save(api, p.id, { ...snap, runs: hashes });
    if (!handle(p, out, { added: hashes.length > had }) || out.clash) failed.add(p.id);
  }
  unsaved = failed; notUploaded = stuck;
  // Said last, once each analysis is in the account: a reload straight after loses nothing.
  sayUnsaved(asks);
  // Places deleted on the page leave the account's list: only those deleted (a tombstone, W.deleted), never one that's
  // merely not on the page (put away, or one whose shape couldn't be drawn or whose opening stopped part-way).
  for (const id of deletedHere()) await takeOut(id);
  // What stays in this browser (never both live: only what the account doesn't hold). Merged, not rewritten: the
  // secured screens of a site that's put away (or was never opened on this page) stay as they were.
  if (local.places.length || local.runs.length) {
    try {
      // No bases: this page's copy wins, as it always has here (F164: two signed-in tabs, one secured site).
      await updateProject(LOCAL, (cur) => mergeProject(cur, { pid: LOCAL, snaps: new Map(local.places.map((p) => [String(p.id), p])),
        deleted: W.deleted, pageRuns: local.runs, name: "Saved in this browser while signed in" }).record);
    } catch { /* no browser store: it lives in this page only */ }
  }
}

/** A site deleted for good from the account (20 Dec): this browser's moved-in copy of it goes too (js/browsermove.js). */
export async function forgetMovedCopy(id) {
  try { for (const pr of await allProjects()) { const next = withoutMovedCopy(pr, id); if (next) await saveProject(next); } }
  catch { /* no browser store: nothing kept here */ }
}

// ---- the working set, signed in (19 Dec) ---------------------------------------------------------------------------
/** The account's places (the library) and its last working set: { library, saved } (saved null when never kept). */
export async function readLibrary() {
  const [list, ws, ps] = await Promise.all([api.list(), api.workingSet(), api.projects().catch(() => null)]);
  if (list.status !== 200) throw new Error(list.body?.error || `the account's list didn't load (HTTP ${list.status})`);
  if (ps?.status === 200) W.projects = ps.body?.projects || []; // where new sites go is read against these (js/ws/library.js)
  return { library: list.body?.places || [], saved: ws.status === 200 && ws.body?.updated_at ? ws.body.places || [] : null };
}
let setTimer = null, setSent = null, setNext = null;
/** Keep the working set in the account (debounced; the same list isn't sent twice). */
export function keepWorkingSet(ids) {
  if (halted) return;
  clearTimeout(setTimer);
  setNext = ids;
  setTimer = setTimeout(async () => {
    setNext = null;
    const text = JSON.stringify(ids);
    if (text === setSent) return;
    const r = await api.putWorkingSet(ids).catch(() => null);
    if (r?.status === 200) setSent = text;
  }, 1200);
}
export const sentWorkingSet = (ids) => { setSent = JSON.stringify(ids); };
/** Save now and wait until every save asked for so far has run. → whether the place `id` is safely kept. */
export async function flushAccount(id) {
  await syncAccount();
  while (busy) await busy;
  return !syncFailed && !unsaved.has(id) && T.has(id);
}
/** Did the last save reach the account? (js/ws/projects.js flushSave) */
export const accountSaved = () => !syncFailed;
/** A site put away, after its save: this page stops tracking it (belt and braces: syncOnce deletes only tombstones). */
export function forgetPut(id) { T.forget(id); if (asks.delete(String(id))) sayUnsaved(asks); }
/** Why a site on the page isn't as the account holds it ("clash", "behind", "deleted"), or null. */
export const accountWhy = (id) => asks.get(String(id))?.why || null;
/** Changed here and somewhere else, and the person chose this page's. Changed there yet again since, it's asked again. */
export async function keepMine(id) {
  T.settle(id);
  await settled();
  if (syncFailed) throw new Error("your account didn't answer");
}
/** The account's version for the page: everything here saved first, then read, then `swap(got)` puts it on the page. */
export async function takeSaved(id, swap) {
  await settled();
  if (syncFailed) throw new Error("your account didn't answer");
  if (notUploaded.has(id)) throw new Error("an analysis of it isn't saved yet");
  const putBack = T.hold(id);
  reopening.add(id);
  let got = null;
  try {
    got = await restoreAccount({ ids: [id], local: false });
    if (!got.places.length) throw new Error("it isn't in your account any more");
    swap(got);
  } catch (e) { if (places.has(id)) putBack(); throw e; } finally { reopening.delete(id); }
  asks.delete(String(id));
}
/** Can this site be put away? A secured place kept only in this browser can't: nothing else keeps it while signed in. */
export const keptOnlyHere = (id) => declined.has(id);
/** The library (19 Dec): the account's API for the drawer's reads and its edits to sites that aren't open. */
export const accountApi = () => api;
/** A site's save is pending or done: wait for every save asked for so far (the drawer edits only sites not open). */
export async function settled() { await syncAccount(); while (busy) await busy; }

// What a save's answer means for the page. Returns whether to go on with this place. added: an analysis went with it.
function handle(p, out, { added = false } = {}) {
  const id = String(p.id), was = asks.get(id);
  asks.delete(id);
  if (out.gone) { asks.set(id, { why: "deleted", account: true }); return false; }
  if (out.clash || out.behind) asks.set(id, { why: out.clash ? "clash" : "behind", account: true, theirs: out.theirs, mark: itselfPrint(out.theirs), added: added || !!was?.added });
  if (out.saved || out.unchanged) return true;
  tellOnce(`refused:${p.id}`, `${p.name} couldn't be saved to your account: ${out.error}`);
  return false;
}

// Once the account is deleted (step 7), this page sends nothing more to it before it reloads.
let halted = false;
export const haltSync = () => { halted = true; };

// ---- another tab signed out, or in as someone else (F158, 25 Dec) ---------------------------------------------------
// tobler-web refuses this page's requests (js/accountfetch.js), and the first refusal stops the save before it has used
// up anything it would need again: an Undo, a deletion, a site's version (architect, 25 Dec). Nothing is written to the
// browser's own store instead (invariant 7: never both live), so the work is on this page only, and the note says so.
// Not latched: the next change tries again, and so does coming back to this tab.
let awayCard = null; // the note saying so, brought into view: it can come while the person is reading further down
let away = null; // why this page's account isn't the browser's now: "other-account" | "signed-out" | null
function notThem(reason) {
  if (away === reason) return;
  away = reason;
  const who = accountEmail() || "the account this page opened with";
  awayCard?.remove();
  awayCard = el("div", null, "msg analyst away-note");
  awayCard.setAttribute("role", "alert");
  awayCard.append(el("p", `${reason === "other-account" ? "This browser is now signed in to a different account" : "This browser has been signed out"}, so changes on this page aren't being saved. Keep this tab open: sign in as ${who} in another tab, then come back here and they'll be saved. Reloading or closing it loses them.`));
  $("conversation").append(awayCard);
  expandSheet();
  awayCard.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
function backAsThem() {
  if (!away) return;
  away = null;
  awayCard?.remove();
  awayCard = null;
  note(`Signed in as ${accountEmail() || "you"} again.${unsaved.size ? "" : " The changes on this page are saved."}`);
  if (W.openIds) keepWorkingSet(W.openIds);
}
// Coming back to the tab: who is the browser signed in as now? Asked at most every few seconds, signed in only.
let lookedAt = 0;
async function lookAgain() {
  if (!pageAccount() || halted || document.visibilityState !== "visible" || Date.now() - lookedAt < 3000) return;
  lookedAt = Date.now();
  let now;
  try { now = await (await accountFetch("/auth/me")).json(); } catch { return; } // no answer: the next save will say
  if (!now?.available) return;
  if (now.signed_in && now.id === pageAccount()) { if (away) syncAccount(); return; }
  notThem(now.signed_in ? "other-account" : "signed-out");
}
/** Called once by js/workspace.js (invariant 16). */
export function initAccountSync() {
  window.addEventListener("focus", lookAgain);
  document.addEventListener("visibilitychange", lookAgain);
}

/** Save what changed to the account. Calls made while a save runs are folded into one more save after it. */
export function syncAccount() {
  if (halted) return Promise.resolve();
  if (busy) { again = true; return busy; }
  busy = (async () => {
    try { syncFailed = false; await syncOnce(); backAsThem(); letShapesGo(); }
    catch (e) {
      syncFailed = true;
      if (e instanceof NotThisAccount) { notThem(e.reason); return; }
      tellOnce("sync-failed", `Your account didn't answer, so the latest changes aren't saved yet (${e.message}). They'll be tried again with the next change.`); }
    finally {
      busy = null;
      if (again) { again = false; syncAccount(); }
    }
  })();
  return busy;
}

// ---- leaving the page, signed in (F160, 25 Dec) ----------------------------------------------------------------------
// A page being left gets no answers: what it needs kept has to go out at once, each request standing alone. So every
// site that differs from what was last sent goes now, naming the version held, through the same tracker (a page that
// comes back carries on from the answers), with what was deleted, put back, and the list of open sites.
// `keepalive` is the browser's promise to finish a request after the page has gone, for 64 KB in all; asked for more it
// refuses the request outright, so past that a plain one is sent, which Chrome finished in every try but nothing promises.
// Not covered: a second change to a site whose save is still on its way, and an analysis still uploading.
const KEEP_BYTES = 60000;
export const accountBusy = () => !!busy;
export function leaveAccount() {
  if (halted || away || !pageAccount()) return;
  let room = KEEP_BYTES;
  const how = (body = "") => { const n = new Blob([JSON.stringify(body)]).size + 200; if (n > room) return {}; room -= n; return { keepalive: true }; };
  const quiet = (sent) => sent.catch(() => {}); // the page is going; if it stays, the next save says what's wrong
  for (const id of deletedHere()) quiet(takeOut(id, how()));
  for (const id of W.undone) quiet(api.restore(id, how()));
  for (const p of places.values()) {
    const { snap } = forAccount(p);
    if (!snap || T.flying(p.id) || W.undone.has(p.id)) continue; // one put back is asked for above: its version isn't known
    const body = { ...snap, runs: T.lastRuns(p.id) };
    if (T.differs(p.id, body)) quiet(T.save(api, p.id, body, how(body)).then((out) => { handle(p, out); sayUnsaved(asks); }));
  }
  if (setNext && JSON.stringify(setNext) !== setSent) quiet(api.putWorkingSet(setNext, how(setNext)));
}

// ---- step 6: the browser's projects offered into the account (js/browsermove.js says what moves and how) ----------
// On the first signed-in load with browser projects this account hasn't been asked about, one card asks, with a yes.
// A "no" is remembered per account on each project and not asked again; Settings → Account keeps a line with the
// projects still in this browser and a button that asks again (Rob's points, 18 Dec ~08:00).
let moveCard = null, moveWired = false;
const plural = (n, w, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
const analyses = (n) => plural(n, "analysis", "analyses");

function paintMoveLine(n) {
  const line = document.querySelector("#account .move-line");
  if (!line) return;
  if (!moveWired) {
    moveWired = true;
    line.querySelector('[data-op="account-move"]').addEventListener("click", () => { document.getElementById("settings")?.close?.(); offerMove({ all: true }); });
  }
  line.hidden = !n;
  line.querySelector(".move-count").textContent = n ? `${plural(n, "project")} in this browser ${n === 1 ? "isn't" : "aren't"} in your account.` : "";
}

/** Offer the browser's projects into the account. all: every project not moved yet (Settings), else only new ones. */
export async function offerMove({ all = false } = {}) {
  const account = accountId();
  if (!account) return;
  let projects;
  try { projects = await allProjects(); } catch { return; }
  paintMoveLine(pending(projects).length);
  const list = all ? pending(projects) : toAsk(projects, account);
  if (moveCard) { moveCard.scrollIntoView({ block: "nearest" }); return; }
  if (!list.length) return;
  // What each project becomes in the account (step 7 of the working set): its own row, or, where the person named it and
  // a live account project has the name, their choice in this card. Without the account's list nothing is offered this
  // time (it's asked again on the next load), rather than guessing at a clash.
  let plans;
  try {
    const r = await api.projects();
    if (r.status !== 200) return;
    plans = planProjects(list, r.body?.projects || []);
  } catch { return; }
  if (moveCard) return;
  const sums = list.map(summarise);
  const sites = sums.reduce((a, x) => a + x.sites, 0), screens = sums.reduce((a, x) => a + x.screens, 0);
  const card = el("div", null, "msg analyst move-offer");
  moveCard = card;
  card.append(el("p", `This browser holds ${list.length === 1 ? "a project" : plural(list.length, "project")} from before you signed in (${plural(sites, "site")}${screens ? `, ${analyses(screens)}` : ""}). Move ${list.length === 1 ? "it" : "them"} into your account? ${list.length === 1 ? "It" : "They"}'ll open from your account wherever you sign in. This browser keeps a marked copy and stops using it.`));
  const box = el("div", null, "move-list");
  for (const x of sums) {
    const lab = el("label", null, "move-project");
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = true; cb.dataset.project = x.id;
    const away = x.project_archived ? " (an archived project; it stays archived)" : x.archived ? ` (${x.archived} archived; ${x.archived === 1 ? "it stays" : "they stay"} archived)` : "";
    lab.append(cb, el("span", `${x.name}: ${plural(x.sites, "site")}${x.screens ? `, ${analyses(x.screens)}` : ""}${away}`));
    box.append(lab);
    const plan = plans.get(x.id);
    if (plan?.clash) {
      // Rob, 19 Dec ~21:30: asked here, into that project ticked.
      const q = el("div", null, "move-clash");
      q.dataset.project = x.id;
      q.append(el("span", `Your account already has a project called ${plan.clash.name}.`));
      for (const [val, words, on] of [["merge", `Put these sites in it`, true], ["second", `Keep them as a second project, ${plan.name}`, false]]) {
        const rl = el("label", null, "move-choice");
        const rb = document.createElement("input"); rb.type = "radio"; rb.name = `move-clash-${x.id}`; rb.value = val; rb.checked = on;
        rl.append(rb, el("span", words));
        q.append(rl);
      }
      box.append(q);
    }
    for (const s of x.secured) {
      const sl = el("label", null, "move-secured");
      const sc = document.createElement("input"); sc.type = "checkbox"; sc.checked = false; sc.dataset.secured = s.id; sc.dataset.project = x.id;
      sl.append(sc, el("span", `Keep ${s.name} in my account too. It came from your organisation's secured service (${s.layer}): Tobler keeps its outline and the layer's name, never the service's address. Unticked, it stays in this browser.`));
      box.append(sl);
    }
  }
  card.append(box);
  if (sums.some((x) => x.secured.length)) card.append(el("p", "Screens that read secured layers stay in this browser either way.", "hint-line"));
  const row = el("div", null, "picks");
  const yes = el("button", "Move into my account", "chip primary"); yes.type = "button"; yes.dataset.op = "move-yes";
  const no = el("button", "Keep them in this browser", "chip"); no.type = "button"; no.dataset.op = "move-no";
  row.append(yes, no);
  card.append(row);
  const now = () => new Date().toISOString();
  const finish = () => { card.remove(); moveCard = null; };
  no.addEventListener("click", async () => {
    yes.disabled = no.disabled = true;
    const at = now();
    for (const pr of list) { try { await saveProject(markOffered(pr, account, "no", at)); } catch { /* no browser store */ } }
    finish();
    note(`${list.length === 1 ? "It stays" : "They stay"} in this browser, not shown while you're signed in. Settings → Account can move ${list.length === 1 ? "it" : "them"} in later.`);
    paintMoveLine(list.length);
  });
  yes.addEventListener("click", async () => {
    yes.disabled = no.disabled = true;
    yes.textContent = "Moving…";
    const ticked = new Set([...box.querySelectorAll("input[data-project]:not([data-secured])")].filter((c) => c.checked).map((c) => c.dataset.project));
    const yesSecured = new Set([...box.querySelectorAll("input[data-secured]")].filter((c) => c.checked && ticked.has(c.dataset.project)).map((c) => c.dataset.secured));
    const at = now();
    const aliases = new Set([...places.values()].map((p) => p.alias).filter(Boolean));
    const tracker = createTracker();
    const local = { places: [], runs: [] };
    const moved = [], stayed = [], movedIds = [], openable = [];
    let runsMoved = 0, runsStayed = 0, failed = null;
    for (const pr of list) {
      if (!ticked.has(pr.id)) { try { await saveProject(markOffered(pr, account, "no", at)); } catch { /* no store */ } continue; }
      try {
        const merge = box.querySelector(`input[name="move-clash-${CSS.escape(pr.id)}"]:checked`)?.value === "merge";
        const into = await ensureProject(plans.get(pr.id), { api, merge });
        if (into.error) throw new Error(into.error);
        const out = await moveProject(pr, { api, tracker, now: at, account, yesSecured, aliasesInUse: aliases, projectId: into.id });
        openable.push(...out.openable);
        local.places.push(...out.local.places); local.runs.push(...out.local.runs);
        moved.push(...out.moved); movedIds.push(...(out.movedIds || [])); stayed.push(...out.stayed); runsMoved += out.runsMoved; runsStayed += out.runsStayed;
        // The browser keeps its place on the side (LOCAL) before this project's copy is marked: nothing is lost.
        if (out.local.places.length || out.local.runs.length) await keepLocal(out.local);
        await saveProject(out.project);
      } catch (e) { failed = e.message; break; }
    }
    finish();
    const parts = [];
    if (moved.length) parts.push(`Moved ${plural(moved.length, "site")}${runsMoved ? ` and ${analyses(runsMoved)}` : ""} into your account.`);
    for (const s of stayed) parts.push(`${s.name} stays in this browser (${s.why}).`);
    if (runsStayed) parts.push(`${analyses(runsStayed)} stayed in this browser.`);
    if (failed) parts.push(`The move stopped: ${failed}. What moved is in your account; the rest stays here, and Settings → Account can try again.`);
    note(parts.join(" ") || "Nothing needed moving.");
    // Reload so the page shows what the account and this browser now hold (and step 5's sync, which rewrites LOCAL from
    // the page, starts from all of it).
    // What was moved opens with the sites already open (the working set, 19 Dec): the person just chose it.
    // Archived sites moved as they are: kept in the account, not opened.
    if (openable.length) { try { await api.putWorkingSet([...new Set([...openable, ...(W.openIds || [])])].slice(0, 30)); } catch { /* the switcher lists them */ } }
    if (moved.length || local.places.length || local.runs.length) { note("Reloading to open them…"); setTimeout(() => location.reload(), 1200); }
  });
  // First, above the welcome card, as "Pick up where you left off?" is: the question needs to be seen.
  $("conversation").prepend(card);
  expandSheet();
  card.scrollIntoView({ block: "start" });
}

// Add to the signed-in page's own browser store (step 5's LOCAL), keeping what's there.
async function keepLocal({ places: ps, runs: rs }) {
  let cur = null;
  try { cur = await loadProject(LOCAL); } catch { /* none yet */ }
  const have = new Set((cur?.places || []).map((p) => p.id));
  const runText = new Set((cur?.runs || []).map((r) => JSON.stringify(r)));
  const t = new Date().toISOString();
  await saveProject({ id: LOCAL, name: "Saved in this browser while signed in", created_at: cur?.created_at || t, updated_at: t, counts: cur?.counts || {},
    places: [...(cur?.places || []), ...ps.filter((p) => !have.has(p.id)).map(({ moved_at, moved_to, ...p }) => p)],
    runs: [...(cur?.runs || []), ...rs.filter((r) => !runText.has(JSON.stringify(r)))] });
}

// ---- step 7: the browser's moved copies leave once the account is read back (js/browsermove.js cleanMoved) --------
// Run after the account's places have opened, signed in only. Quiet: nothing is asked and nothing is said unless
// something couldn't be confirmed (then it stays, as it was). Returns what was done, for the browser check.
export async function cleanMovedCopies() {
  const account = accountId();
  if (!account) return { cleared: 0, deleted: 0, kept: [] };
  let projects, local = null;
  try { projects = await allProjects(); local = await loadProject(LOCAL); } catch { return { cleared: 0, deleted: 0, kept: [] }; }
  const done = { cleared: 0, deleted: 0, kept: [] };
  let plan = [];
  try { plan = await cleanMoved(projects, { api, account, local }); } catch (e) { console.warn("Moved copies not checked:", e); return done; }
  for (const x of plan) {
    done.kept.push(...x.kept);
    try {
      if (x.action === "delete") { await deleteProject(x.project.id); done.deleted++; done.cleared += x.cleared; }
      else if (x.action === "put") { await saveProject(x.project); done.cleared += x.cleared; }
    } catch { /* no browser store: left as it was */ }
  }
  if (done.cleared) console.info(`Moved copies cleared from this browser: ${done.cleared} site(s), ${done.deleted} project(s) emptied.`);
  if (done.kept.length) console.info(`Moved copies kept in this browser until the account confirms them: ${done.kept.map((k) => `${k.name} (${k.why})`).join("; ")}`);
  return done;
}
