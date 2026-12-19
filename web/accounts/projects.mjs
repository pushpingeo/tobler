// Projects and the working set under accounts (19 Dec; design: the claude.ai project's
// claude/working-set-design-2026-12-19.md). Rob, 19 Dec ~06:45: one project per site; archiving a project archives
// its sites and restoring brings them back; the open sites follow you between devices.
//
//   D1 `projects`      id, user_id, name, created_at, archived_at. A place says which it's in (its body's `tags`).
//   D1 `working_sets`  the account's open sites, ids only, most recently used first.
//
// Archiving a project writes each of its live places' bodies with the project's archive time (through putPlace, so
// compare-and-set and invariant 7's checks hold); restoring clears it only from places carrying that same time, so a
// site archived on its own before stays archived.
//
// deps: { db, bucket, now } as places.mjs.
import { getPlace, putPlace, removePlace, TAG_ID, PLACE_ID } from "./places.mjs";

const USER = /^user:([A-Za-z0-9_-]{4,64})$/;
const iso = (ms) => new Date(ms).toISOString();
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const newProjectId = () => "t_" + b64url(crypto.getRandomValues(new Uint8Array(12)));
export const LIMITS = { projects_per_account: 200, name_chars: 120, working_set: 30 };
const uid = (subject) => USER.exec(String(subject))?.[1] || null;
const cleanName = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** The account's projects, newest first: [{ id, name, created_at, archived_at? }]. */
export async function listProjects(db, subject) {
  const u = uid(subject);
  if (!u) return [];
  const rows = await db.all("SELECT id, name, created_at, archived_at FROM projects WHERE user_id = ? ORDER BY created_at DESC", u);
  for (const r of rows) if (!r.archived_at) delete r.archived_at;
  return rows;
}

export async function makeProject({ db, now = Date.now() }, subject, { name, id, archived_at } = {}) {
  const u = uid(subject);
  if (!u) return { ok: false, status: 403, error: "Sign in to keep projects." };
  const n = cleanName(name);
  if (!n || n.length > LIMITS.name_chars) return { ok: false, status: 400, error: "A project needs a name." };
  if (id !== undefined && !TAG_ID.test(String(id))) return { ok: false, status: 400, error: "That isn't a project id." };
  // An archived browser project moves in archived (step 7, 19 Dec), with its own archive time: its sites carry that
  // time, so Restore brings them back (changeProject's rule). Never a time ahead of now.
  if (archived_at !== undefined && (typeof archived_at !== "string" || Number.isNaN(Date.parse(archived_at)) || Date.parse(archived_at) > now + 60_000))
    return { ok: false, status: 400, error: "That archive time isn't a time." };
  const [{ c }] = await db.all("SELECT COUNT(*) AS c FROM projects WHERE user_id = ?", u);
  if (c >= LIMITS.projects_per_account) return { ok: false, status: 413, error: `An account keeps up to ${LIMITS.projects_per_account} projects.` };
  const pid = id || newProjectId();
  // A browser project moved in keeps its id; an id another account holds is refused rather than shared.
  const [taken] = await db.all("SELECT user_id FROM projects WHERE id = ?", pid);
  if (taken) return taken.user_id === u ? { ok: true, id: pid, existed: true } : { ok: false, status: 409, error: "That project id is taken." };
  await db.run("INSERT INTO projects (id, user_id, name, created_at, archived_at) VALUES (?, ?, ?, ?, ?)", pid, u, n, iso(now), archived_at ? new Date(archived_at).toISOString() : null);
  return { ok: true, id: pid };
}

async function ownProject(db, subject, id) {
  const u = uid(subject);
  if (!u || !TAG_ID.test(String(id))) return null;
  const [row] = await db.all("SELECT id, name, created_at, archived_at FROM projects WHERE id = ? AND user_id = ?", id, u);
  return row || null;
}

// The live (or, restoring, the archived-with-this-time) places owned by the subject and tagged with the project.
async function placesIn(db, subject, id) {
  return db.all(
    `SELECT p.id, p.version, p.archived_at FROM tuples t JOIN places p ON t.object = 'place:' || p.id
      WHERE t.subject = ? AND t.relation = 'owner' AND p.deleted_at IS NULL AND p.tags LIKE ?`, subject, `%"${id}"%`);
}

// Write a place's body with a change, retrying once on a conflict (another tab saved first: theirs is read again).
async function editBody(deps, subject, placeId, change) {
  for (let i = 0; i < 2; i++) {
    const got = await getPlace(deps, subject, placeId);
    if (!got) return false;
    const body = change({ ...got.body });
    if (!body) return true;
    const out = await putPlace(deps, subject, placeId, { version: got.version, body });
    if (out.ok) return true;
    if (out.status !== 409) return false;
  }
  return false;
}

/** Rename, archive or restore a project: { name?, archived? (true | false) }. */
export async function changeProject(deps, subject, id, { name, archived } = {}) {
  const { db, now = Date.now() } = deps;
  const row = await ownProject(db, subject, id);
  if (!row) return { ok: false, status: 404, error: "No such project in this account." };
  if (name !== undefined) {
    const n = cleanName(name);
    if (!n || n.length > LIMITS.name_chars) return { ok: false, status: 400, error: "A project needs a name." };
    await db.run("UPDATE projects SET name = ? WHERE id = ?", n, id);
  }
  let places = 0, failed = 0;
  if (archived === true && !row.archived_at) {
    const t = iso(now);
    await db.run("UPDATE projects SET archived_at = ? WHERE id = ?", t, id);
    for (const p of await placesIn(db, subject, id)) {
      if (p.archived_at) continue;
      (await editBody(deps, subject, p.id, (b) => (b.archived_at ? null : { ...b, archived_at: t }))) ? places++ : failed++;
    }
  } else if (archived === false && row.archived_at) {
    const t = row.archived_at;
    await db.run("UPDATE projects SET archived_at = NULL WHERE id = ?", id);
    for (const p of await placesIn(db, subject, id)) {
      if (p.archived_at !== t) continue;
      (await editBody(deps, subject, p.id, (b) => { if (b.archived_at !== t) return null; const { archived_at, ...rest } = b; return rest; })) ? places++ : failed++;
    }
  }
  return { ok: true, places, ...(failed ? { failed } : {}) };
}

/**
 * Delete a project and its sites (the library, 19 Dec; Rob ~18:10: "Delete project + its sites", only from the
 * archive, behind a confirm). Refused unless the project is archived. Each site goes as deleting it on the page does
 * (removePlace: soft, erased with the account); then the project's row. A site in the project that's live again
 * (restored on its own) is deleted too: it carries the project, and the confirm named it.
 */
export async function deleteProject(deps, subject, id) {
  const { db } = deps;
  const row = await ownProject(db, subject, id);
  if (!row) return { ok: false, status: 404, error: "No such project in this account." };
  if (!row.archived_at) return { ok: false, status: 409, error: "Archive the project first; only archived projects can be deleted." };
  let places = 0, failed = 0;
  for (const p of await db.all(
    `SELECT p.id FROM tuples t JOIN places p ON t.object = 'place:' || p.id
      WHERE t.subject = ? AND t.relation = 'owner' AND p.deleted_at IS NULL AND p.tags LIKE ?`, subject, `%"${id}"%`)) {
    (await removePlace(deps, subject, p.id)).ok ? places++ : failed++;
  }
  if (failed) return { ok: false, status: 500, error: `${failed} of its sites couldn't be deleted; the project stays.`, places };
  await db.run("DELETE FROM projects WHERE id = ? AND user_id = ?", id, uid(subject));
  return { ok: true, places };
}

/** The account's working set: { places: [ids], updated_at } (empty when never saved). */
export async function getWorkingSet(db, subject) {
  const u = uid(subject);
  if (!u) return { places: [] };
  const [row] = await db.all("SELECT places, updated_at FROM working_sets WHERE user_id = ?", u);
  if (!row) return { places: [] };
  let places = [];
  try { places = JSON.parse(row.places); } catch { /* an unreadable row reads as empty */ }
  return { places: Array.isArray(places) ? places.filter((x) => PLACE_ID.test(String(x))) : [], updated_at: row.updated_at };
}

export async function putWorkingSet({ db, now = Date.now() }, subject, places) {
  const u = uid(subject);
  if (!u) return { ok: false, status: 403, error: "Sign in to keep your open sites." };
  if (!Array.isArray(places) || places.length > LIMITS.working_set || !places.every((x) => PLACE_ID.test(String(x))))
    return { ok: false, status: 400, error: "That isn't a list of sites." };
  const ids = [...new Set(places.map(String))];
  await db.run(
    "INSERT INTO working_sets (user_id, places, updated_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET places = excluded.places, updated_at = excluded.updated_at",
    u, JSON.stringify(ids), iso(now));
  return { ok: true };
}

// ---- tobler-web's /projects and /working-set (the page, signed in) ------------------------------------------------
//   GET   /projects            { projects: [{ id, name, created_at, archived_at? }] }
//   POST  /projects            { name, id? } → { id }
//   PATCH /projects/<id>       { name?, archived? } → { places }   (archived: true archives its sites, false restores)
//   DELETE /projects/<id>      an archived project and its sites → { places }; 409 when it isn't archived
//   GET   /working-set         { places: [ids], updated_at? }
//   PUT   /working-set         { places: [ids] }
import { sameOrigin, sessionUser } from "./auth.mjs";
const HEAD = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: HEAD });
const answer = ({ ok, status, ...rest }) => reply(rest, ok ? 200 : status);

export async function handleProjects(request, { db, bucket, now = Date.now() }) {
  if (!db || !bucket) return reply({ error: "Not found" }, 404);
  if (!sameOrigin(request)) return reply({ error: "Projects are saved from Tobler's own pages." }, 403);
  const user = await sessionUser(db, request, now);
  if (!user) return reply({ error: "Sign in to keep projects." }, 401);
  const deps = { db, bucket, now };
  const parts = new URL(request.url).pathname.split("/").filter(Boolean);
  const m = request.method;
  const body = async () => { try { return await request.json(); } catch { return null; } };
  if (parts[0] === "working-set" && parts.length === 1) {
    if (m === "GET") return reply(await getWorkingSet(db, user.subject));
    if (m === "PUT") { const b = await body(); return answer(await putWorkingSet(deps, user.subject, b?.places)); }
  }
  if (parts[0] === "projects") {
    if (parts.length === 1 && m === "GET") return reply({ projects: await listProjects(db, user.subject) });
    if (parts.length === 1 && m === "POST") { const b = await body(); return answer(await makeProject(deps, user.subject, { name: b?.name, id: b?.id, archived_at: b?.archived_at })); }
    if (parts.length === 2 && m === "DELETE") return answer(await deleteProject(deps, user.subject, parts[1]));
    if (parts.length === 2 && m === "PATCH") { const b = await body(); return answer(await changeProject(deps, user.subject, parts[1], { name: b?.name, archived: b?.archived })); }
  }
  return reply({ error: "Not found" }, 404);
}
