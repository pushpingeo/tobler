// Moving the browser's projects into the account (accounts step 6, 18 Dec; design: the claude.ai project's
// claude/place-model-design-2026-12-17.md, section 9: "signing in offers to move the browser project into the account
// once, with a yes"; invariant 7: never both live). No DOM: js/ws/accountsync.js asks and calls. Only ever called
// signed in; signed out nothing here runs and nothing is sent.
//
// What it decides, and why (Rob's points, 18 Dec ~08:00; docs/decisions.md 18 Dec):
// - Which projects: every browser project with a site or a screen, except the signed-in page's own browser store
//   (LOCAL, step 5) and those already moved. `toAsk` leaves out those this account has already answered; `pending`
//   keeps them, for Settings → Account, where the person can change their mind.
// - Moved items are marked first: each moved place gets `moved_at`, the project `moved: { at, account, places,
//   stayed }`. A moved project is never opened again from the browser (signed in or out), so the browser copy isn't
//   live. The marked copies are deleted later, once read back (cleanMoved, below; Rob, 18 Dec ~10:28).
// - A place from a secured service moves only with its own yes (as step 5 asks it); without one it goes to LOCAL with
//   its screens, as step 5 keeps it. A screen that read a secured layer always stays in the browser (LOCAL).
// - A place id the account already has: the same outline and name means it was moved before (a move cut short), so
//   only missing screens are added; anything else isn't moved, stays in its browser project and is said why. Ids are
//   never changed: the screens' records name them and are immutable.
// - The project becomes a tag on each of its places (design section 2: project is a tag, not a container). Since step 7
//   of the working set (19 Dec) it goes as a `projects` row made first (`planProjects`, `ensureProject`), by an id
//   taken from the browser project's own, so a move cut short finds its project again. A project the person named whose
//   name a live account project already has is put to them in the move card: into that project, or a second one
//   ("Garvary (2)"); Rob's cards, 19 Dec ~21:30. An archived browser project moves in archived with its own time, its
//   sites and screens as they are (`archived_at`, `runs_archived`), so Restore brings them back.
// - A short name ("Area 1") the account's places already use takes the next free number, so "Area 1" means one site.
import { holdsSecured } from "./storedruns.js";

export const LOCAL = "account-local";

const securedPlace = (p) => p?.origin?.method === "service" && p.origin?.service?.secured === true;
const hasWork = (pr) => !!(pr?.places?.length || pr?.runs?.length);

/** Browser projects not yet in an account: every one with work in it but LOCAL and the moved. */
export const pending = (projects = []) => projects.filter((pr) => pr && pr.id !== LOCAL && !pr.moved && hasWork(pr));
/** Of those, the ones this account hasn't been asked about yet. */
export const toAsk = (projects = [], account) => pending(projects).filter((pr) => !pr.offered?.[account]);

/** For the card: per project, its sites, screens and its secured places (each needs its own yes). */
export function summarise(pr) {
  const places = (pr.places || []).filter((p) => !p.moved_at);
  return { id: pr.id, name: pr.name || "A project", updated_at: pr.updated_at, sites: places.length, screens: (pr.runs || []).length,
    archived: places.filter((p) => p.archived_at).length, ...(pr.archived_at ? { project_archived: true } : {}),
    secured: places.filter(securedPlace).map((p) => ({ id: p.id, name: p.name, layer: p.origin.service.layer || "a secured layer" })) };
}

// ---- the project a browser project becomes in the account (working set, step 7, 19 Dec) -------------------------
const TAG = /^t_[A-Za-z0-9_-]{4,40}$/;
const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
/** The account project id for a browser project: from its own id, so a move cut short finds the same row. */
export function projectTag(pr) {
  const t = "t_" + String(pr?.id || "").replace(/^p-/, "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
  return TAG.test(t) ? t : null;
}
/** "Garvary" → "Garvary (2)", or the next number free among `names`. */
export function secondName(name, names = []) {
  const have = new Set(names.map(norm));
  const base = String(name || "A project").replace(/\s+\(\d+\)$/, "");
  for (let i = 2; ; i++) if (!have.has(norm(`${base} (${i})`))) return `${base} (${i})`;
}

/**
 * What each browser project becomes, before anything is sent. accountProjects: GET /projects's list.
 * Returns Map(browser id → { tag, name, archived_at?, existed, clash? }):
 * - existed: the account already has this project (a move cut short): its sites go there, nothing asked.
 * - clash: { id, name } of a live account project with the same name, only for a project the person named and that
 *   isn't archived (Rob, 19 Dec ~21:30): the card asks whether to put its sites in it. Otherwise `name` is free
 *   (a second "(2)" when any account project, archived included, holds it, so names stay told apart).
 */
export function planProjects(list = [], accountProjects = []) {
  const byId = new Map(accountProjects.map((p) => [p.id, p]));
  const names = accountProjects.map((p) => p.name);
  const out = new Map();
  for (const pr of list) {
    const tag = projectTag(pr);
    const name = String(pr.name || "A project").replace(/\s+/g, " ").trim().slice(0, 120) || "A project";
    if (tag && byId.has(tag)) { out.set(pr.id, { tag, name: byId.get(tag).name, existed: true }); continue; }
    const same = accountProjects.filter((p) => norm(p.name) === norm(name));
    const live = same.find((p) => !p.archived_at);
    const plan = { tag, name: same.length ? secondName(name, names) : name, existed: false, ...(pr.archived_at ? { archived_at: pr.archived_at } : {}) };
    if (live && pr.named && !pr.archived_at) plan.clash = { id: live.id, name: live.name };
    names.push(plan.name);
    out.set(pr.id, plan);
  }
  return out;
}

/**
 * The account project id this browser project's sites take. merge: the person chose to put them in the clashing
 * project. Makes the row if needed (with the browser id's tag; another account holding that id gets a fresh one).
 * Returns { id } or { error }.
 */
export async function ensureProject(plan, { api, merge = false }) {
  if (plan.clash && merge) return { id: plan.clash.id, merged: true };
  if (plan.existed) return { id: plan.tag };
  const make = async (id) => { const r = await api.makeProject(plan.name, id || undefined, plan.archived_at); return r; };
  let r = await make(plan.tag);
  if (r.status === 409) r = await make(null);
  if (r.status === 200 && r.body?.id) return { id: r.body.id };
  return { error: r.body?.error || `your account didn't make the project (HTTP ${r.status})` };
}

/** The project with this account's answer recorded (a new object; nothing else changes). */
export const markOffered = (pr, account, answer, at) => ({ ...pr, offered: { ...(pr.offered || {}), [account]: { answer, at } } });

const sameShape = (a, b) => a?.name === b?.name && JSON.stringify(a?.feature?.geometry) === JSON.stringify(b?.feature?.geometry);
const ALIAS = /^(Point|Line|Area) (\d+)$/;

/**
 * Move one project. deps: { api (js/accountplaces.js placeApi), tracker (createTracker), now }. `yesSecured`: the ids
 * of secured places the person said yes to; `aliasesInUse`: short names the account's places already hold (the page's); names given here are added
 * to it, so several projects moved in a row don't share one.
 * Returns { project (marked), local: { places, runs } for LOCAL, moved: [names], stayed: [{ name, why }],
 * runsMoved, runsStayed }. Places the account refuses or that collide stay unmarked in the project.
 */
export async function moveProject(pr, { api, tracker, now = new Date().toISOString(), account, yesSecured = new Set(), aliasesInUse = new Set(), projectId = null }) {
  const out = { local: { places: [], runs: [] }, moved: [], movedIds: [], openable: [], stayed: [], runsMoved: 0, runsStayed: 0 };
  const byPlace = new Map();
  for (const rec of pr.runs || []) {
    const id = rec?.tobler_run?.place_id;
    if (!byPlace.has(id)) byPlace.set(id, []);
    byPlace.get(id).push(rec);
  }
  const used = aliasesInUse;
  const nextAlias = (kind) => { let n = 1; while (used.has(`${kind} ${n}`)) n++; return `${kind} ${n}`; };
  const tag = pr.name || "A project";
  const places = [];
  for (const p of pr.places || []) {
    if (p.moved_at) { places.push(p); continue; }
    const runs = byPlace.get(p.id) || [];
    if (securedPlace(p) && !yesSecured.has(p.id)) {
      out.local.places.push(p); out.local.runs.push(...runs); out.runsStayed += runs.length;
      out.stayed.push({ name: p.name, why: "from a secured service, kept in this browser" });
      places.push({ ...p, moved_at: now, moved_to: "browser" }); // in LOCAL now: this project's copy isn't live either
      continue;
    }
    let snap = { ...p };
    if (securedPlace(p)) snap = { ...snap, origin: { ...p.origin, service: { ...p.origin.service, kept_yes_at: now } } };
    const m = ALIAS.exec(snap.alias || "");
    if (m && used.has(snap.alias)) snap.alias = nextAlias(m[1]);
    // One project per site (Rob, 19 Dec ~06:45): the project row's id when there is one (step 7), else its name (older
    // callers; the server makes or finds the row by name). Tags the browser copy carried (an account it came from) go.
    const tags = projectId ? [projectId] : [...new Set([...(Array.isArray(snap.tags) ? snap.tags : []), tag])];
    delete snap.moved_at; delete snap.moved_to;

    // Already in the account?
    let existing = [];
    const got = await api.get(p.id);
    if (got.status === 200) {
      const body = got.body.body;
      if (!sameShape(body, snap)) { out.stayed.push({ name: p.name, why: "your account already has a different site with this id" }); places.push(p); continue; }
      tracker.loaded(p.id, got.body.version, body);
      existing = body.runs || [];
      // A move cut short: the account's copy wins where it has a say (the person may have moved, archived or restored
      // it since); archived screens are the union of both.
      const away = [...new Set([...(body.runs_archived || []), ...(snap.runs_archived || [])])];
      snap = { ...snap, alias: body.alias ?? snap.alias,
        tags: projectId ? (body.tags?.length ? body.tags : tags) : [...new Set([...(body.tags || []), ...tags])] };
      if (projectId) { if (body.archived_at) snap.archived_at = body.archived_at; else delete snap.archived_at; }
      if (away.length) snap.runs_archived = away; else delete snap.runs_archived;
    } else snap.tags = tags;
    if (snap.alias) used.add(snap.alias);
    const { runs: _r, ...clean } = snap;
    let saved = await tracker.save(api, p.id, { ...clean, runs: existing });
    if (!(saved.saved || saved.unchanged)) {
      out.stayed.push({ name: p.name, why: saved.conflict ? "your account already has a site with this id" : (saved.error || "the account refused it") });
      places.push(p); continue;
    }
    const hashes = [...existing];
    for (const rec of runs) {
      if (holdsSecured(rec)) { out.local.runs.push(rec); out.runsStayed++; continue; }
      const h = await tracker.saveRun(api, p.id, rec);
      if (h) { if (!hashes.includes(h)) hashes.push(h); out.runsMoved++; }
      else out.runsStayed++; // not kept: it stays in this project's marked copy
    }
    saved = await tracker.save(api, p.id, { ...clean, runs: hashes });
    if (!(saved.saved || saved.unchanged)) { out.stayed.push({ name: p.name, why: saved.error || "the account refused its screens" }); places.push(p); continue; }
    out.moved.push(snap.name);
    out.movedIds.push(String(p.id));
    if (!snap.archived_at) out.openable.push(String(p.id)); // an archived site is kept, not opened
    places.push({ ...p, moved_at: now, moved_to: "account" });
  }
  const left = places.filter((p) => !p.moved_at).length;
  out.project = { ...pr, places, moved: left ? pr.moved : { at: now, account, places: out.moved.length, stayed: out.stayed },
    offered: { ...(pr.offered || {}), [account]: { answer: "yes", at: now } } };
  // Some places couldn't move: the project stays offerable for those alone (its moved ones are marked and skipped).
  if (left) out.project.partly_moved = { at: now, account, places: out.moved.length, stayed: out.stayed };
  return out;
}

// ---- step 7: deleting the browser's copies once the account is read back (Rob, 18 Dec ~10:28) --------------------
// A moved place, and its screens, leave the marked browser project only after the account has been read back and holds
// that place and every one of its screens. A screen is held when its fingerprint (the same SHA-256 the server names its
// record by, web/accounts/places.mjs runHashOf) is in the place's list and the record itself loads. Moved "to the
// browser" (a secured place without its yes) and secured screens are held when the signed-in page's own store (LOCAL)
// has an identical copy. Anything not moved, or not confirmed, stays; LOCAL is never touched. A project with nothing
// left is deleted; one whose moved places have all gone is an ordinary browser project again (it can be opened signed
// out, and offered in). Only projects this account moved are looked at: it can read back only its own places.

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** A run record's fingerprint, as the account names it: SHA-256 of the text sent, first 16 bytes, base64url. */
export async function runHash(record) {
  const text = typeof record === "string" ? record : JSON.stringify(record);
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).subarray(0, 16));
}

const movedBy = (pr) => (pr?.moved || pr?.partly_moved)?.account || null;
const bare = ({ moved_at, moved_to, ...p }) => p;

/**
 * What to do with this account's moved projects. deps: { api (placeApi), account ("user:<id>"), local (the LOCAL
 * project or null) }. Never writes; returns [{ project, action: "delete" | "put" | "keep", cleared, kept: [{ name, why }] }].
 */
export async function cleanMoved(projects = [], { api, account, local = null }) {
  const localPlaces = new Map((local?.places || []).map((p) => [p.id, p]));
  const localRuns = new Set((local?.runs || []).map((r) => JSON.stringify(r)));
  const out = [];
  for (const pr of projects) {
    if (!pr || pr.id === LOCAL || movedBy(pr) !== account) continue;
    const byPlace = new Map();
    for (const rec of pr.runs || []) {
      const id = rec?.tobler_run?.place_id;
      if (!byPlace.has(id)) byPlace.set(id, []);
      byPlace.get(id).push(rec);
    }
    const keepPlaces = [], gone = new Set(), kept = [];
    for (const p of pr.places || []) {
      if (!p.moved_at) { keepPlaces.push(p); continue; }
      const recs = byPlace.get(p.id) || [];
      const why = await heldWhy(p, recs, { api, localPlaces, localRuns });
      if (why) { keepPlaces.push(p); kept.push({ name: p.name, why }); continue; }
      gone.add(p.id);
    }
    if (!gone.size) { out.push({ project: pr, action: "keep", cleared: 0, kept }); continue; }
    const runs = (pr.runs || []).filter((r) => !gone.has(r?.tobler_run?.place_id));
    if (!keepPlaces.length && !runs.length) { out.push({ project: pr, action: "delete", cleared: gone.size, kept }); continue; }
    const next = { ...pr, places: keepPlaces, runs };
    // Nothing marked is left: an ordinary browser project again.
    if (!keepPlaces.some((p) => p.moved_at)) { delete next.moved; delete next.partly_moved; }
    out.push({ project: next, action: "put", cleared: gone.size, kept });
  }
  return out;
}

// Why a moved place can't leave the browser yet, or null when the account (or LOCAL) holds it and all its screens.
async function heldWhy(p, recs, { api, localPlaces, localRuns }) {
  if (p.moved_to === "browser") {
    const lp = localPlaces.get(p.id);
    if (!lp || JSON.stringify(bare(lp).feature) !== JSON.stringify(bare(p).feature)) return "not found in this browser's signed-in store";
    return recs.every((r) => localRuns.has(JSON.stringify(r))) ? null : "a screen isn't in this browser's signed-in store";
  }
  const got = await api.get(p.id);
  // Deleted from the account (20 Dec, Rob's card): the account answers 410 to its owner, and the copy here goes too, so
  // deleting the account later can't bring it back as a browser site.
  if (got.status === 410) return null;
  if (got.status !== 200 || !got.body?.body) return got.status === 404 ? "not in the account" : `the account didn't answer (${got.status})`;
  const listed = new Set(got.body.body.runs || []);
  for (const rec of recs) {
    if (holdsSecured(rec)) { if (!localRuns.has(JSON.stringify(rec))) return "a secured screen isn't in this browser's signed-in store"; continue; }
    const h = await runHash(rec);
    if (!listed.has(h)) return "a screen isn't in the account";
    const r = await api.getRun(p.id, h);
    if (r.status !== 200) return "a screen didn't load from the account";
  }
  return null;
}

/** A site deleted from the account (20 Dec): a browser project record without the copy of it kept when it was moved in
 *  (and its screens), so neither report?place= nor a later account deletion brings it back; null when there's none.
 *  Other browsers drop theirs at their next signed-in load (heldWhy's 410). Pure. */
export function withoutMovedCopy(pr, id) {
  const sid = String(id);
  if (!pr || !(pr.places || []).some((p) => String(p.id) === sid && p.moved_at)) return null;
  const places = pr.places.filter((p) => String(p.id) !== sid);
  const next = { ...pr, places, runs: (pr.runs || []).filter((r) => String(r?.tobler_run?.place_id) !== sid) };
  if (!places.some((p) => p.moved_at)) { delete next.moved; delete next.partly_moved; }
  return next;
}
