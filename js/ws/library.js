// The library on the page (the working set, step 4; design: the claude.ai project's claude/working-set-design-2026-12-19.md,
// "The library", mock-up B; the rules: js/library.js; the drawer: js/ws/librarydrawer.js). Reads every project and site
// kept in the account or this browser, and does what the drawer asks: Open, Put away, Move to project, Rename, Archive
// and Restore (sites, screens, projects), New project, and Delete (sites and projects, live or archived, behind the
// drawer's confirm; 20 Dec, Rob's cards: erased for good, web/accounts/erase.mjs signed in).
//
// One adapter, two stores (architect, 19 Dec, option c, Rob's pick): signed in, the account (`/places`, `/projects`; a
// site's project is its body's `tags`); signed out, this browser's projects (one IndexedDB record per project; a site's
// project is the record holding it). The drawer never asks which. The later switch to one browser record per place
// changes only the browser half.
//
// Edits to a site that's open go through the page's own object and its save (the page's copy wins at the next save,
// architect fault 3); edits to a site that isn't open go straight to its store. Archiving an open site puts it away
// first. Signed out, nothing here sends a request (invariant 7).
import { NONE, archiveSites, withScreen, moveSite, newSitesInto, dropSite } from "../library.js";
import { analysisName, analysisRef } from "../runname.js";
import { capFor, capWords, CAP } from "../browsercap.js";
import { saveProject, updateProject, moveBetween, deleteProject as dropRecord, newProjectId, movedOut } from "../projectstore.js";
import { projectSites } from "../projectmerge.js";
import { runHash, LOCAL } from "../browsermove.js";
import * as M from "../measure.js";
import * as U from "../units.js";
import { W, places, runs, store, changed } from "./state.js";
import { signedIn, accountsHere, accountId } from "./account.js";
import { renameTo, withExtras, removePlace } from "./places.js";
import { takeOffRuns } from "./runcard.js";
import { project, flushSave, home, heldNow, setActiveProject, markProjectDeleted } from "./projects.js";
import { putAwaySite, openSite } from "./workingset.js";
import { accountApi, settled, heldHash, forgetMovedCopy } from "./accountsync.js";

const inAccount = () => signedIn() || !!project?.account;
const now = () => new Date().toISOString();
const done = (said) => ({ ok: true, said });
const no = (said) => ({ ok: false, said });

/** A site's size as the switcher says it (measured by js/measure.js; units by js/units.js). */
export function sizeOf(p) {
  if (!p?.feature?.geometry || p.kind === "Point") return "";
  const g = withExtras(p, p.feature.geometry);
  if (p.kind === "Line") return U.dist(M.lengthKm({ type: "Feature", properties: {}, geometry: g }));
  return U.area(M.areaKm2(g));
}
const screenOf = (r) => ({ id: r?.tobler_run?.id, what: analysisName(r?.tobler_run), at: r?.tobler_run?.started_at || r?.tobler_run?.finished_at || null });

// Hashes of browser run records, kept across reads (a record is re-read whole after every save): by site, number and
// start time, which a save never changes for one screen.
const hashes = new Map();
async function hashOf(r) {
  const k = `${r?.tobler_run?.place_id}|${r?.tobler_run?.id}|${r?.tobler_run?.started_at}|${r?.tobler_run?.finished_at}`;
  if (!hashes.has(k)) hashes.set(k, await runHash(r));
  return hashes.get(k);
}

// ---- reading --------------------------------------------------------------------------------------------------------

/**
 * Everything the drawer lists: { account, projects, sites, active, kept }. Signed out every site's screens are read
 * (they're in the same records); signed in, `details(ids)` fills a view's sites (size and screens) in one request.
 */
export async function readAll() {
  return inAccount() ? readAccount() : readBrowser();
}

let recs = []; // signed out: the records last read
async function readBrowser() {
  const all = await heldNow();
  recs = all.filter((r) => r && !movedOut(r) && r.id !== LOCAL);
  const projects = recs.map((r) => ({ id: r.id, name: r.name || "A project", created_at: r.created_at, updated_at: r.updated_at, ...(r.archived_at ? { archived_at: r.archived_at } : {}) }));
  const sites = [];
  for (const r of recs) {
    for (const snap of r.places || []) {
      if (snap.moved_at) continue;
      const id = String(snap.id);
      const p = places.get(id) || places.get(snap.id);
      const away = new Set(snap.runs_archived || []);
      const list = [];
      for (const rec of r.runs || []) if (String(rec?.tobler_run?.place_id) === id) list.push({ ...screenOf(rec), hash: await hashOf(rec) });
      const live = list.filter((x) => !away.has(x.hash));
      sites.push({ id, name: p?.name || snap.name || snap.alias, project: r.id, kind: snap.kind, size: sizeOf(p || snap),
        archived_at: (p || snap).archived_at, screens: live.length, newest: live.map((x) => x.at).filter(Boolean).sort().at(-1) || null,
        updated_at: r.updated_at, open: !!p, runs: list, away: [...away] });
    }
  }
  // Projects moved into an account (accounts step 6): said, so they're not a mystery, never opened from here.
  const moved = all.filter((r) => r && r.id !== LOCAL && movedOut(r)).map((r) => ({ name: r.name || "A project", at: (r.moved || r.partly_moved).at, part: !r.moved }));
  return { account: false, projects, sites, active: project.id, kept: recs.length, moved };
}

async function readAccount() {
  const api = accountApi();
  const [list, ps] = await Promise.all([api.list(), api.projects()]);
  if (list.status !== 200) throw new Error(list.body?.error || `the account's list didn't load (HTTP ${list.status})`);
  W.library = list.body?.places || [];
  const projects = (ps.status === 200 ? ps.body?.projects : []) || [];
  const sites = W.library.map((x) => {
    const p = places.get(String(x.id)) || places.get(x.id);
    return { id: String(x.id), name: p?.name || x.name, project: (p ? p.tags : x.tags)?.[0] || null, kind: x.brief?.kind || p?.kind,
      size: p ? sizeOf(p) : (sizes.get(String(x.id)) || ""), archived_at: p ? p.archived_at : x.archived_at,
      screens: x.brief ? x.brief.screens ?? 0 : null /* null: not known until details() reads it */, newest: x.brief?.newest || null, updated_at: x.updated_at, open: !!p };
  });
  W.projects = projects;
  return { account: true, projects, sites, active: newSitesProject(), kept: projects.length };
}

const sizes = new Map(); // signed in: a site's size once its body has been read
/** Signed in: sizes and screens for these sites, in one request (bodies, and every screen slim). → Map id → { size,
 *  runs: [{ hash, id, what, at }], away }. Signed out the rows already hold them. */
export async function details(ids) {
  const out = new Map();
  if (!inAccount() || !ids.length) return out;
  let cur = null;
  for await (const line of accountApi().open({ slim: true, full: "none", ids: ids.slice(0, 50) })) {
    if (line.place) {
      const b = line.place.body;
      cur = { size: sizeOf(b), runs: [], away: Array.isArray(b.runs_archived) ? b.runs_archived : [] };
      sizes.set(String(line.place.id), cur.size);
      out.set(String(line.place.id), cur);
    } else if (line.run && cur) cur.runs.push({ ...screenOf(line.record), hash: line.run.hash });
  }
  return out;
}

// ---- the account's place bodies (sites that aren't open) -------------------------------------------------------------
// Read, change and write with the version read; a 409 (another tab or device saved first) reads it again once.
async function editBody(id, change) {
  const api = accountApi();
  for (let i = 0; i < 2; i++) {
    const got = await api.get(id);
    if (got.status !== 200) return no("That site isn't in your account any more.");
    const body = change({ ...got.body.body });
    if (!body) return done("");
    const r = await api.put(id, got.body.version, body);
    if (r.status === 200) return done("");
    if (r.status !== 409) return no(r.body?.error || `Your account didn't keep the change (HTTP ${r.status}).`);
  }
  return no("That site was changed somewhere else at the same time. Try again.");
}
// Signed out: one site's snapshot in its record.
async function editSnap(pid, id, change) {
  let found = false;
  await updateProject(pid, (rec) => {
    if (!rec || movedOut(rec)) return null;
    const places = (rec.places || []).map((s) => { if (String(s.id) !== String(id)) return s; found = true; return change({ ...s }) || s; });
    return found ? { ...rec, places, updated_at: now() } : null;
  });
  return found ? done("") : no("That site isn't saved in this browser any more.");
}
const recOf = (id) => home.get(id) || home.get(String(id)) || recs.find((r) => (r.places || []).some((s) => String(s.id) === String(id)))?.id || null;
const busyNo = () => no("Tobler is still working; try again once it has answered.");

// ---- sites ----------------------------------------------------------------------------------------------------------

export async function open(id) { return (await openSite(id)) ? done("") : no(""); }
/** Open every site in `ids` (a project's, from js/library.js toOpenAll). One at a time; the nudge above three asks once
 *  they're in (Rob's card, 19 Dec ~21:10: no cap, a nudge). */
export async function openAll(ids = []) {
  if (W.busy) return busyNo();
  let n = 0;
  for (const id of ids) if (await openSite(id)) n++;
  if (!ids.length) return done("");
  return n === ids.length ? done("") : no(n ? `Opened ${n} of ${ids.length}; the rest stay saved. Try again in a moment.` : "Nothing opened just now. Try again in a moment.");
}
export async function putAway(id) { return (await putAwaySite(id)) ? done("") : no(""); }

export async function rename(site, name) {
  const to = String(name || "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!to) return no("A site needs a name.");
  const p = places.get(site.id);
  if (p) { renameTo(p, to); changed("places"); return done(`Renamed to ${p.name}.`); }
  const change = (b) => (b.name === to ? null : { ...b, former: [...new Set([...(b.former || []), b.name])], name: to });
  const r = inAccount() ? await editBody(site.id, change) : await editSnap(recOf(site.id), site.id, change);
  return r.ok ? done(`Renamed to ${to}.`) : r;
}

/** Move a site to a project (signed in: also NONE, out of any project). */
export async function moveTo(site, pid) {
  const p = places.get(site.id);
  if (p && W.busy) return busyNo();
  if (inAccount()) {
    const tags = pid && pid !== NONE ? [pid] : [];
    if (p) { p.tags = tags; changed("places"); return done(""); }
    return editBody(site.id, (b) => ({ ...b, tags }));
  }
  if (!pid || pid === NONE) return no("Without an account every site is in a project.");
  const from = recOf(site.id);
  const target = recs.find((r) => r.id === pid);
  if (!target) return no("That project isn't saved in this browser any more.");
  // The 5 x 5 cap (H28): the project it goes to needs room.
  const c = capFor({ accounts: accountsHere(), signedIn: false, held: recs, projectId: pid, sites: projectSites(target), adding: 1 });
  if (c) return no(capWords(c));
  if (p && !(await flushSave(p.id))) return no(`${p.name} couldn't be saved just now, so it stays where it is.`);
  let out;
  try { out = await moveBetween(from, pid, (a, b) => moveSite(a, b, site.id, now())); }
  catch (e) { return no(`The move didn't finish, and nothing changed (${e.message}).`); }
  if (!out || out.error) return no(out?.error || "The move didn't finish, and nothing changed.");
  if (p) home.set(p.id, pid); // this page saves it to its new project from now on
  return done(`Moved to ${target.name}.`);
}

/** Archive (or restore) a site. An open one is put away first, with its archive time, and stays open if that fails. */
export async function archiveSite(site, on = true) {
  const p = places.get(site.id);
  const t = now();
  if (on && p) {
    if (W.busy) return busyNo();
    p.archived_at = t;
    if (!(await putAwaySite(p.id, { quiet: true }))) { delete p.archived_at; return no(`${p.name} couldn't be saved just now, so it stays open and isn't archived.`); }
    return done(`Archived ${site.name}. It's in the archive, where Restore brings it back.`);
  }
  if (!on && p) { delete p.archived_at; changed("places"); return done(`Restored ${site.name}.`); }
  const change = (b) => { if (on) return b.archived_at ? null : { ...b, archived_at: t }; if (!b.archived_at) return null; const { archived_at, ...rest } = b; return rest; };
  const r = inAccount() ? await editBody(site.id, change) : await editSnap(recOf(site.id), site.id, change);
  return r.ok ? done(on ? `Archived ${site.name}.` : `Restored ${site.name}. Open it to put it on the map.`) : r;
}

/** Archive (or restore) one screen of a site, by its hash. An open site's screen leaves the page (its number stays
 *  taken); a restored one comes back when the site is opened again, so an open site is put away and opened. */
export async function archiveScreen(site, screen, on = true) {
  const p = places.get(site.id);
  if (p) {
    if (W.busy) return busyNo();
    p.runs_archived = withScreen(p.runs_archived, screen.hash, on);
    if (on) {
      const keys = new Set();
      for (const [k, e] of runs) {
        if (e.record.tobler_run.place_id !== p.id) continue;
        if ((heldHash(e.record) || await runHash(e.record)) === screen.hash) keys.add(k);
      }
      takeOffRuns(p.id, keys);
      changed("runs");
      return done(`Archived ${analysisRef(screen)}.`);
    }
    if (!(await putAwaySite(p.id, { quiet: true }))) return no(`${p.name} couldn't be saved just now; ${analysisRef(screen)} comes back next time it opens.`);
    await openSite(p.id);
    return done(`Restored ${analysisRef(screen)}.`);
  }
  const change = (b) => ({ ...b, runs_archived: withScreen(b.runs_archived, screen.hash, on) });
  const r = inAccount() ? await editBody(site.id, change) : await editSnap(recOf(site.id), site.id, change);
  return r.ok ? done(on ? `Archived ${analysisRef(screen)}.` : `Restored ${analysisRef(screen)}.`) : r;
}

/** Delete a site for good (the drawer confirms first; Rob's cards, 20 Dec). Open: through the page's own removal, then
 *  saved at once, with no Undo (the card's bin has one). Kept: signed in, erased from the account now; signed out, out of its browser record
 *  with its screens and a mark so a stale tab can't write it back. */
export async function deleteSite(site) {
  const p = places.get(site.id);
  if (p) {
    if (W.busy) return busyNo();
    W.erase.add(String(p.id));
    removePlace(p.id);
    return (await flushSave(p.id)) ? done(`Deleted ${site.name}.`) : no(`${site.name} is off the page, but this browser didn't save just now; it goes at the next save.`);
  }
  if (inAccount()) {
    const r = await accountApi().remove(site.id, { erase: true });
    if (![200, 404, 410].includes(r.status)) return no(r.body?.error || `Your account didn't delete it (HTTP ${r.status}).`);
    W.library = (W.library || []).filter((x) => String(x.id) !== String(site.id));
    await forgetMovedCopy(site.id);
    return done(`Deleted ${site.name}.`);
  }
  let out = null;
  const pid = recOf(site.id);
  if (pid) await updateProject(pid, (rec) => (!rec || movedOut(rec) ? null : (out = dropSite(rec, site.id, now()))));
  return out ? done(`Deleted ${site.name} from this browser.`) : no("That site isn't saved in this browser any more.");
}

// ---- projects -------------------------------------------------------------------------------------------------------

export async function newProject(name) {
  const n = String(name || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!n) return no("A project needs a name.");
  if (inAccount()) {
    const r = await accountApi().makeProject(n);
    if (r.status !== 200) return no(r.body?.error || `Your account didn't make it (HTTP ${r.status}).`);
    W.projects = [{ id: r.body.id, name: n, created_at: now() }, ...(W.projects || [])];
    pick(r.body.id);
    return { ...done(`Made ${n}. Sites you make now go into it.`), id: r.body.id };
  }
  const c = capFor({ accounts: accountsHere(), signedIn: false, held: recs, projectId: null, sites: 0 });
  if (c) return no(capWords(c));
  const id = newProjectId(), t = now();
  await saveProject({ id, name: n, named: true, created_at: t, updated_at: t, places: [], runs: [], counts: {} });
  setActiveProject(id);
  return { ...done(`Made ${n}. Sites you make now go into it.`), id };
}

export async function renameProject(id, name) {
  const n = String(name || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!n) return no("A project needs a name.");
  if (inAccount()) {
    const r = await accountApi().changeProject(id, { name: n });
    return r.status === 200 ? done(`Renamed to ${n}.`) : no(r.body?.error || `Your account didn't keep it (HTTP ${r.status}).`);
  }
  await updateProject(id, (rec) => (rec && !movedOut(rec) ? { ...rec, name: n, named: true, updated_at: now() } : null));
  return done(`Renamed to ${n}.`);
}

/** Archive (or restore) a project with its sites (Rob, 19 Dec: restore brings back the ones archived with it). Its open
 *  sites are put away first, with the project's archive time; if one can't be, nothing is archived. */
export async function archiveProject(id, on = true, { name = "the project" } = {}) {
  if (W.busy) return busyNo();
  // Its open sites are put away first (saved, then off the page); the store then archives them all with the project's
  // one time, so Restore brings back exactly those (a site archived on its own before keeps its own time).
  if (on) {
    const openHere = [...places.values()].filter((p) => (inAccount() ? (p.tags || [])[0] === id : (home.get(p.id) ?? project.id) === id));
    for (const p of openHere) if (!(await putAwaySite(p.id, { quiet: true }))) return no(`${p.name} couldn't be saved just now, so ${name} isn't archived.`);
  }
  if (inAccount()) {
    await settled();
    const r = await accountApi().changeProject(id, { archived: !!on });
    if (r.status !== 200) return no(r.body?.error || `Your account didn't keep it (HTTP ${r.status}).`);
    const failed = r.body?.failed ? ` ${r.body.failed} of its sites didn't change; try again.` : "";
    W.projects = (W.projects || []).map((p) => (p.id === id ? { ...p, archived_at: on ? now() : undefined } : p)); // new sites don't go into an archived project
    return done(`${on ? "Archived" : "Restored"} ${name}${on ? " and its sites" : " and the sites archived with it"}.${failed}`);
  }
  const t = now();
  await updateProject(id, (rec) => {
    if (!rec || movedOut(rec)) return null;
    if (on) return rec.archived_at ? null : { ...rec, archived_at: t, places: archiveSites(rec.places, t), updated_at: t };
    if (!rec.archived_at) return null;
    const { archived_at, ...rest } = rec;
    return { ...rest, places: archiveSites(rec.places, archived_at, { restore: true }), updated_at: t };
  });
  if (on && project.id === id) setActiveProject(null); // new sites don't go into an archived project
  return done(on ? `Archived ${name} and its sites.` : `Restored ${name} and the sites archived with it.`);
}

/** Delete a project and its sites, live or archived (Rob's cards, 20 Dec; the drawer confirms first, the name typed when
 *  it holds sites). Its open sites are put away first; if one can't be, nothing is deleted. */
export async function deleteProject(id, { name = "the project" } = {}) {
  if (W.busy) return busyNo();
  const openHere = [...places.values()].filter((p) => (inAccount() ? (p.tags || [])[0] === id : (home.get(p.id) ?? project.id) === id));
  for (const p of openHere) if (!(await putAwaySite(p.id, { quiet: true }))) return no(`${p.name} couldn't be saved just now, so ${name} isn't deleted.`);
  if (inAccount()) {
    await settled();
    const r = await accountApi().deleteProject(id);
    if (r.status !== 200) return no(r.body?.error || `Your account didn't delete it (HTTP ${r.status}).`);
    W.library = (W.library || []).filter((x) => (x.tags || [])[0] !== id);
    W.projects = (W.projects || []).filter((p) => p.id !== id);
    return done(`Deleted ${name} and its ${r.body.places} site${r.body.places === 1 ? "" : "s"}.`);
  }
  if (!recs.some((r) => r.id === id)) return no("That project isn't saved in this browser any more.");
  markProjectDeleted(id); // before the record goes: a tab still holding one of its sites can't write it back
  if (project.id === id) setActiveProject(null);
  for (const [sid, pid] of home) if (pid === id) home.delete(sid);
  await dropRecord(id);
  return done(`Deleted ${name} from this browser.`);
}

/** Download a project's live sites (or those in no project) for a GIS, with their notes and links (js/sitespack.js; Rob, 26
 *  Dec). An open site is taken as it is on the page. If one can't be read nothing is saved: a file that quietly lacks a
 *  site would be believed. rows: the drawer's own rows. asset: the page's fetch of a stamped file. */
export async function downloadSites(rows, { project = "", archived = 0, asset, status = () => {} }) {
  const kept = new Map();
  if (!inAccount()) for (const r of await heldNow()) if (r && !movedOut(r) && r.id !== LOCAL) for (const s of r.places || []) if (!s.moved_at) kept.set(String(s.id), s);
  const api = inAccount() ? accountApi() : null, out = new Array(rows.length), missing = [];
  let i = 0, read = 0;
  const reader = async () => {
    while (i < rows.length) {
      const at = i++, id = String(rows[at].id);
      let s = places.get(id) || places.get(rows[at].id) || kept.get(id);
      if (!s && api) { const got = await api.get(id).catch(() => null); if (got?.status === 200) s = got.body.body; }
      if (s?.feature?.geometry) out[at] = s; else missing.push(rows[at].name);
      if (rows.length > 10) status(`Reading ${++read} of ${rows.length} sites…`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, reader));
  if (missing.length) return no(`Nothing was downloaded: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""} couldn't be read just now. Try again in a moment.`);
  status("Writing the files…");
  const [{ saveSitesPack }, grids] = await Promise.all([import("../sitespack.js"), fetch(asset("catalogue/grids.json")).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })]);
  const saved = await saveSitesPack(out, { project, archived, grids });
  return done(`Saved ${saved.name} (${saved.size}): ${saved.sites} site${saved.sites === 1 ? "" : "s"}. Unzip it, then open the .qgs in QGIS or add the .gpkg in ArcGIS Pro.`);
}

// ---- signed in: where new sites go (Rob's card, 19 Dec ~21:10) -------------------------------------------------------
// The project last picked in the drawer, kept in this browser per account (an id only, like the working set signed out),
// read against the account's projects (W.projects, from the drawer or the load): an archived or deleted one is none.
const pickKey = () => `new-sites:${accountId() || "account"}`;
/** Where new sites go signed in: a live project's id, or null ("Not in a project"). */
export function newSitesProject() { return newSitesInto(store.get(pickKey()) || null, W.projects || []); }
/** The drawer picked a project (or NONE): new sites made signed in go there. Signed out the active project is the
 *  browser record a site is saved into, set by New project, so picking only shows it. */
export function pick(id) {
  if (!inAccount()) return;
  store.set(pickKey(), id && id !== NONE ? String(id) : "");
}

export { CAP };
