// Projects kept in this browser (js/projectstore.js): saving, picking up where the person left off, starting new.
import { runKey, sameKeyKind } from "../runkey.js";
import { saveProject, loadProject, listProjects, allProjects, placeSnapshot, projectName, newProjectId, movedOut, deleteProject } from "../projectstore.js";
import { capFor, capWords } from "../browsercap.js";
import { mergeLayers } from "../placelayers.js";
import { $, store, places, counts, runs } from "./state.js";
import { showRunOnMap, fitTo, whenMapIdle } from "./map.js";
import { splitParts, newPlace, addShape, focusPlace } from "./places.js";
import { host } from "./host.js";
import { paintTree, showRun, checkRuns, holdRun, openHeld } from "./runcard.js";
import { paintStatus, refreshCard } from "./cards.js";
import { el, note } from "./chat.js";
import { expandSheet } from "./sheet.js";
import { CHANNEL } from "../runnav.js";
import { accountState, signedIn, accountsHere } from "./account.js";
import { restoreAccount, syncAccount, baselineRestored, offerMove, cleanMovedCopies, isSlim } from "./accountsync.js";

// ---- projects kept in this browser (js/projectstore.js) ---------------------------------------------------------
// The places and screens are saved as they change and put back on reload. Signed out, nothing leaves the browser. A
// new project keeps the old one, which the sites-and-screens strip can open again. Signed in (accounts step 5), the
// account keeps them instead (js/ws/accountsync.js), and the browser project is left as it was.
export let project;
let saveTimer = null;
// ---- the signed-out cap (H28: 5 projects of 5 sites; js/browsercap.js) --------------------------------------------
// The browser's projects, read on load and after each save or delete, so the check on a new site needs no wait.
let held = null;
const readHeld = async () => { try { held = await allProjects(); } catch { held = null; } };
/** Room for `adding` more sites on this page? If not, the card says why and what to do, and nothing is made. */
export function roomFor(adding = 1) {
  const c = capFor({ accounts: accountsHere(), signedIn: signedIn() || !!project?.account, held: held || [], projectId: project?.id || null,
    sites: places.size, adding });
  if (!c) return true;
  showCapCard(c, adding);
  return false;
}
/** The same check for a tool: the words, or null when there's room. */
export function capMessage(adding = 1) {
  const c = capFor({ accounts: accountsHere(), signedIn: signedIn() || !!project?.account, held: held || [], projectId: project?.id || null, sites: places.size, adding });
  if (c) showCapCard(c, adding);
  return c ? capWords(c, adding) : null;
}
let capCard = null;
function showCapCard(c, adding) {
  capCard?.remove();
  const card = el("div", null, "msg analyst cap-card");
  card.append(el("p", capWords(c, adding)));
  const row = el("div", null, "picks");
  const go = el("button", "Sign in to keep more", "chip primary"); go.type = "button"; go.dataset.op = "cap-signin";
  go.addEventListener("click", () => { $("gear").click(); document.getElementById("account")?.scrollIntoView({ block: "nearest" }); });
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
  let changed = false;
  for (const rec of records) {
    if (!rec?.tobler_run || isSlim(rec)) continue;
    if (mergeLayers(places.get(rec.tobler_run.place_id), rec)) changed = true;
  }
  return changed;
}
/** Delete a project kept in this browser (signed out; from Earlier projects, after a confirm). */
export async function removeProject(id) {
  if (!id || id === project?.id) return;
  await deleteProject(id);
  await readHeld();
  try { project.earlier = (await listProjects()).filter((p) => p.id !== project.id); } catch { /* as it was */ }
  paintTree();
}
let resumeOffer = null; // { saved, card } while the person hasn't chosen Resume or Start new
export function saveSoon() {
  if (project.restoring) return;
  // Signed in, the account keeps the page's places (js/ws/accountsync.js) and the browser project isn't saved: never
  // both live (invariant 7). Who's signed in is asked once on load; a save waits for the answer.
  if (signedIn() || project.account) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { syncAccount(); }, 700);
    return;
  }
  // New work before the person chose Resume or Start new: it's a new project, and the old one stays as it was.
  if (resumeOffer) startFresh();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if ((await accountState()).signed_in) { project.account = true; syncAccount(); return; }
    if (!places.size && !runs.size) return;
    if (!project.id) { project.id = newProjectId(); project.created_at = new Date().toISOString(); store.set("project", project.id); }
    const list = [...places.values()];
    try {
      await saveProject({ id: project.id, name: projectName(list), created_at: project.created_at || new Date().toISOString(), updated_at: new Date().toISOString(),
        places: list.map(placeSnapshot), runs: [...runs.values()].map((e) => e.record), counts: { ...counts } });
      await readHeld();
    } catch (e) { console.warn("Couldn't save the project in this browser:", e); }
  }, 700);
}
export async function restoreProject() {
  await readHeld();
  if ((await accountState()).signed_in) { project.account = true; return restoreFromAccount(); }
  // ?place= (a report's or briefing's Map, js/runnav.js): the browser project holding that place, opened at once.
  if (project.openPlace) {
    let holder = null;
    try { holder = (await allProjects()).find((p) => !movedOut(p) && p.id !== "account-local" && (p.places || []).some((x) => x.id === project.openPlace)); } catch { /* no store */ }
    if (holder) { project.id = holder.id; project.openNow = true; store.set("project", holder.id); }
    else note("That site isn't kept in this browser. Sign in if it's in your account.");
  }
  try { project.earlier = (await listProjects()).filter((p) => p.id !== project.id); } catch { project.earlier = []; }
  if (!project.id) { paintTree(); return; }
  let saved = null;
  try { saved = await loadProject(project.id); } catch { /* no store: start empty */ }
  // Moved into an account (step 6): the browser copy is marked, never opened or saved over (never both live). The page
  // starts a new project instead.
  if (movedOut(saved)) {
    project.id = null; store.set("project", null);
    try { project.earlier = await listProjects(); } catch { /* as above */ }
    paintTree(); return;
  }
  if (!saved || (!saved.places?.length && !saved.runs?.length)) { paintTree(); return; }
  // Ask first (Rob, 24 Nov): restored run cards without their conversation looked like stray old runs. The page opens
  // empty, with one line offering the last project back.
  let chosen = null;
  try { chosen = sessionStorage.getItem("tobler-open-project"); sessionStorage.removeItem("tobler-open-project"); } catch { /* no session storage */ }
  if (chosen === project.id || project.openNow) { applyRestore(saved); return; }
  offerResume(saved);
  paintTree();
}
// Signed in: the account's places and runs, opened at once (they're the account's, not a choice between projects).
// Work kept in the browser from before signing in isn't shown here: offerMove (step 6) asks, once, whether to move it in.
async function restoreFromAccount() {
  project.earlier = [];
  let saved;
  try { saved = await restoreAccount({ full: project.openPlace || null }); }
  catch (e) { note(`Your account's places didn't load: ${e.message}. Reload to try again; places made now are saved to your account.`); paintTree(); return; }
  if (saved.places.length || saved.runs.length) {
    const more = saved.total > saved.shown ? ` (the newest ${saved.shown} of ${saved.total})` : "";
    applyRestore(saved, { where: `from your account${more}` });
    baselineRestored();
    if (fillLayers([...runs.values()].map((e) => e.record))) saveSoon();
  } else paintTree();
  // The browser's copies of what was moved in leave once the account is read back (step 7), before the offer counts
  // what's still here.
  project.cleaned = cleanMovedCopies().catch(() => null).finally(() => offerMove());
}
function offerResume(saved) {
  const nSites = saved.places?.length || 0, nRuns = saved.runs?.length || 0;
  const card = el("div", null, "msg analyst resume");
  const when = saved.updated_at ? new Date(saved.updated_at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "";
  card.append(el("p", `Pick up where you left off? ${saved.name || "Your last project"}: ${nSites} site${nSites === 1 ? "" : "s"}${nRuns ? `, ${nRuns} screen${nRuns === 1 ? "" : "s"}` : ""}${when ? `, last changed ${when}` : ""}.`));
  const row = el("div", null, "picks");
  const resume = el("button", "Resume", "chip primary"); resume.type = "button"; resume.dataset.op = "resume";
  const fresh = el("button", "Start new", "chip"); fresh.type = "button"; fresh.dataset.op = "fresh";
  resume.addEventListener("click", () => { const s = resumeOffer?.saved; card.remove(); resumeOffer = null; if (s) applyRestore(s); });
  fresh.addEventListener("click", () => startFresh());
  row.append(resume, fresh);
  card.append(row);
  $("conversation").prepend(card); // first, above the welcome card: someone coming back sees it before the pitch
  resumeOffer = { saved, card };
  expandSheet(); // on a phone the sheet starts lowered; the question needs to be seen
}
// Start new without a reload: the last project stays saved and listed under Sites and screens.
function startFresh() {
  if (!resumeOffer) return;
  const { saved, card } = resumeOffer;
  resumeOffer = null;
  card.remove();
  project.id = null; project.created_at = null;
  store.set("project", null);
  project.earlier = [{ id: saved.id, name: saved.name, updated_at: saved.updated_at, sites: saved.places?.length || 0, screens: saved.runs?.length || 0 }, ...project.earlier.filter((x) => x.id !== saved.id)];
  paintTree();
}
function applyRestore(saved, { where = "kept in this browser" } = {}) {
  project.restoring = true;
  project.created_at = saved.created_at;
  const notShown = [];
  try {
    for (const snap of saved.places || []) {
      const mode = snap.feature.geometry.type === "Point" ? "point" : /LineString/.test(snap.feature.geometry.type) ? "linestring" : "polygon";
      const { main } = splitParts(snap.feature.geometry);
      const bad = addShape(snap.id, main, mode);
      if (bad) { notShown.push(`${snap.name || snap.alias || "a site"} (${bad.reason})`); continue; }
      const p = newPlace(snap.id, snap.feature, { status: snap.status, origin: snap.origin, extraParts: snap.extraParts || [], name: snap.name, given: snap.given });
      Object.assign(p, { alias: snap.alias, edits: snap.edits || [], former: snap.former, scale: snap.scale, scaleFrom: snap.scaleFrom || p.scaleFrom, ...(snap.layers ? { layers: snap.layers } : {}),
        ...(snap.tags ? { tags: snap.tags } : {}), ...(snap.archived_at ? { archived_at: snap.archived_at } : {}), ...(snap.runs_archived ? { runs_archived: snap.runs_archived } : {}) });
      paintStatus(p);
      refreshCard(p);
    }
    Object.assign(counts, saved.counts || {});
    // Slim-first (18 Dec): a screen the account sent slim is held without a card until it's picked (Sites and screens);
    // only the full ones, the screens the map shows, get their cards now.
    let held = 0;
    const clashes = [];
    for (const record of saved.runs || []) {
      // Two different screens of one site given the same number (made in two tabs or on two devices at once): the
      // first is kept on the page and the second said, never overwritten (js/runkey.js; architect, 19 Dec). The same
      // screen saved again (the same start time) replaces its older copy.
      const had = runs.get(runKey(record));
      if (had && had.record !== record && sameKeyKind(had.record, record) === "clash") { clashes.push(record); continue; }
      if (isSlim(record)) { host.screening.reserve(record.tobler_run.id); holdRun(record); held++; continue; }
      host.screening.restore(record);
      showRun(record);
    }
    checkRuns();
    // Back to where they were: the newest screen on the map, or the last site, once the map has settled.
    // A held (slim) screen is never shown on the map: the newest full one is (the health review, 19 Dec).
    const last = [...runs.values()].filter((e) => !e.held).at(-1);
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
    whenMapIdle(back);
    const nSites = (saved.places?.length || 0) - notShown.length, nRuns = saved.runs?.length || 0;
    note(`Picked up where you left off: ${nSites} site${nSites === 1 ? "" : "s"}${nRuns ? ` and ${nRuns} screen${nRuns === 1 ? "" : "s"}` : ""}, ${where}.${held ? ` ${held === 1 ? "One earlier screen is" : `${held} earlier screens are`} under Sites and screens; pick one to open it.` : ""}`);
    if (clashes.length) note(`${clashes.map((r) => `${r.tobler_run.site?.name || "A site"} has two screens called ${r.tobler_run.id}`).join("; ")} (made at the same time in two places). The first is shown; ${clashes.length === 1 ? "the other is" : "the others are"} still kept${project.account ? " in your account" : ""}.`);
    // A site that can't go on the map is said, never skipped quietly (F102: it was dropped with no message).
    if (notShown.length) note(`${notShown.length === 1 ? "One site" : `${notShown.length} sites`} couldn't be shown on the map: ${notShown.join("; ")}. ${notShown.length === 1 ? "It's still kept, and its screens load" : "They're still kept, and their screens load"} as usual.`);
  } finally {
    project.restoring = false;
  }
  // Older places get their layers once from their screens (Rob, 19 Dec). Signed in, after the baseline (below), so the
  // account is sent the filled list; signed out, the browser project keeps it at the next save.
  if (!project.account && fillLayers([...runs.values()].map((e) => e.record))) saveSoon();
  paintTree();
}
// A new project: the current one stays saved; the page starts again empty.
export function newProject() {
  // At the signed-out cap (H28) a new project can't start: the card says why, and nothing changes.
  const c = capFor({ accounts: accountsHere(), signedIn: signedIn() || !!project?.account, held: held || [], projectId: null, sites: 0 });
  if (c) { showCapCard(c, 1); return; }
  store.set("project", null);
  location.reload();
}
export function openProject(id) {
  if (project.earlier?.find((p) => p.id === id)?.moved_at) return; // in an account now: never opened from the browser
  store.set("project", id);
  // Opened from the list on purpose: restore it at once, without asking (offerResume, above).
  try { sessionStorage.setItem("tobler-open-project", id); } catch { /* private mode: it asks instead */ }
  location.reload();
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
