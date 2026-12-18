// Signed in, the page keeps places in the account (accounts step 5, 18 Dec; invariant 7 as Rob worded it 17 Dec
// ~22:28 and 18 Dec 06:44). js/ws/projects.js calls restoreAccount() on load and syncAccount() where it would save to
// the browser; signed out, neither is ever called and nothing here sends a request.
//
// - The account's places and their full run records are the page's places and runs (newest 50 places).
// - Never both live: signed in, the page doesn't save the browser project. Work from before signing in stays in the
//   browser, untouched, until step 6 offers to move it.
// - A place from a secured service is kept in the account only with a yes, asked once on the page; the server keeps
//   its outline and the service's name, never its address. Without a yes it stays in this browser (LOCAL, below).
//   A run with data from a secured service always stays in this browser.
// - The account wins: a save that meets a newer version (changed in another tab, or through MCP) isn't kept, the page
//   says so, and that place stops saving until a reload shows the kept version. Nothing merges.
// - Deleting a place on the page removes it from the account's list (soft: kept until the account is deleted).
import { placeApi, createTracker } from "../accountplaces.js";
import { placeSnapshot, saveProject, loadProject } from "../projectstore.js";
import { holdsSecured } from "../storedruns.js";
import { $, places, runs } from "./state.js";
import { el, note } from "./chat.js";
import { expandSheet } from "./sheet.js";

export const DESK = 50; // the newest places opened, as MCP's desk
const LOCAL = "account-local"; // this browser's project for what a signed-in page keeps here (secured, no yes)
const api = placeApi();
const T = createTracker();
const asking = new Set(); // secured places with a question on the page
const declined = new Set(); // secured places the person kept in this browser
const told = new Set(); // one-off notes already given (by key)
let busy = null, again = false;

const securedPlace = (p) => p?.origin?.method === "service" && p.origin?.service?.secured === true;
const tellOnce = (k, text) => { if (!told.has(k)) { told.add(k); note(text); } };

/** The account's places and runs, plus what this browser keeps beside them: { places, runs, counts, shown, total }. */
export async function restoreAccount() {
  const out = { places: [], runs: [], counts: { Point: 0, Line: 0, Area: 0 }, shown: 0, total: 0 };
  const { status, body } = await api.list();
  if (status !== 200) throw new Error(body?.error || `the account's places didn't load (HTTP ${status})`);
  const list = body.places || [];
  out.total = list.length;
  for (const row of list.slice(0, DESK).reverse()) {
    const got = await api.get(row.id);
    if (got.status !== 200) continue;
    const { schema, runs: hashes = [], ...snap } = got.body.body;
    T.loaded(row.id, got.body.version, got.body.body);
    out.places.push(snap);
    for (const h of hashes) {
      const r = await api.getRun(row.id, h);
      if (r.status === 200 && r.body) { T.runSent(r.body, h); out.runs.push(r.body); }
    }
  }
  out.shown = out.places.length;
  // What a signed-in page kept in this browser (secured places without a yes, and their runs).
  try {
    const local = await loadProject(LOCAL);
    for (const p of local?.places || []) { declined.add(p.id); out.places.push(p); }
    out.runs.push(...(local?.runs || []));
  } catch { /* no browser store */ }
  // Aliases go on from the highest number kept ("Area 3" → the next is "Area 4").
  for (const p of out.places) {
    const m = /^(Point|Line|Area) (\d+)$/.exec(p.alias || "");
    if (m) out.counts[m[1]] = Math.max(out.counts[m[1]], +m[2]);
  }
  return out;
}

/** Once the account's places are on the page: their current shape is what the account holds, so nothing is re-sent. */
export function baselineRestored() {
  for (const p of places.values()) if (T.has(p.id)) T.baseline(p.id, { ...placeSnapshot(p), runs: T.lastRuns(p.id) });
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

async function syncOnce() {
  const local = { places: [], runs: [] };
  const byPlace = new Map();
  for (const e of runs.values()) {
    const rec = e.record;
    const id = rec?.tobler_run?.place_id;
    if (!id) continue;
    if (!byPlace.has(id)) byPlace.set(id, []);
    byPlace.get(id).push(rec);
  }
  for (const p of places.values()) {
    if (securedPlace(p) && declined.has(p.id)) { local.places.push(placeSnapshot(p)); local.runs.push(...(byPlace.get(p.id) || [])); continue; }
    if (securedPlace(p) && !p.origin.service.kept_yes_at) { askSecured(p); continue; }
    if (T.conflicted(p.id)) continue;
    const snap = placeSnapshot(p);
    // The place first (a run can only be kept for a place the account has), then its runs, then the place again
    // with their hashes if they changed.
    let out = await T.save(api, p.id, { ...snap, runs: T.lastRuns(p.id) });
    if (!handle(p, out)) continue;
    const hashes = [];
    for (const rec of byPlace.get(p.id) || []) {
      if (holdsSecured(rec)) { local.runs.push(rec); tellOnce(`run-secured:${p.id}`, `A screen of ${p.name} read a secured layer, so it stays in this browser, not in your account.`); continue; }
      const h = await T.saveRun(api, p.id, rec);
      if (h) hashes.push(h);
    }
    out = await T.save(api, p.id, { ...snap, runs: hashes });
    handle(p, out);
  }
  // Places deleted on the page leave the account's list.
  for (const id of T.ids()) {
    if (places.has(id)) continue;
    const r = await api.remove(id);
    if (r.status === 200 || r.status === 404) T.forget(id);
  }
  // What stays in this browser (never both live: only what the account doesn't hold).
  if (local.places.length || local.runs.length) {
    try { await saveProject({ id: LOCAL, name: "Kept in this browser while signed in", created_at: new Date().toISOString(), updated_at: new Date().toISOString(), places: local.places, runs: local.runs, counts: {} }); }
    catch { /* no browser store: it lives in this page only */ }
  }
}

// What a save's answer means for the page. Returns whether to go on with this place.
function handle(p, out) {
  if (out.saved || out.unchanged) return true;
  if (out.conflict) {
    if (!out.already) note(`${p.name} was changed somewhere else (another tab, or through Claude or ChatGPT) since this page opened it. Your account keeps that version; changes to it here aren't saved. Reload to see the kept version.`);
    return false;
  }
  tellOnce(`refused:${p.id}`, `${p.name} couldn't be saved to your account: ${out.error}`);
  return false;
}

/** Save what changed to the account. Calls made while a save runs are folded into one more save after it. */
export function syncAccount() {
  if (busy) { again = true; return busy; }
  busy = (async () => {
    try { await syncOnce(); }
    catch (e) { tellOnce("sync-failed", `Your account didn't answer, so the latest changes aren't saved yet (${e.message}). They'll be tried again with the next change.`); }
    finally {
      busy = null;
      if (again) { again = false; syncAccount(); }
    }
  })();
  return busy;
}
