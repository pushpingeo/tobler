// The place store under accounts (accounts step 5, H27; design: the claude.ai project's
// claude/place-model-design-2026-12-17.md, sections 2, 3 and 9). One store for the web app and MCP alike.
//
// Where things are:
//   D1 `places`   the index row: id, name, version (compare-and-set), body_key, timestamps, deleted_at (a tombstone;
//                 erase.mjs owns deleting: erase now or after 7 days, then erased_at).
//   D1 `tuples`   who owns, edits or views it (`place:<id>#owner@user:<id>`); can.mjs is the one judge of that.
//   R2 `tobler-places` (binding PLACES; western Europe, no expiry: invariant 7 keeps an account's places until deleted)
//     p/<place>/v<n>-<rand>.json   the place body, one object per version. D1's body_key says which is current.
//     p/<place>/runs/<hash>.json   a full run record, named by the hash of its text, never rewritten.
//
// Compare-and-set: a write names the version it read. The new body goes to a new object first, then D1 moves the
// version on only if it still holds the one read (one UPDATE … WHERE version = ?). If another write got there first,
// D1 changes nothing, the new object is removed and the caller gets the current version back. D1 and R2 can't share
// a transaction, so the order is what makes it safe: the object is written before the pointer moves, and each object
// name is new, so two writers never overwrite each other's object. The server wins; nothing here merges.
//
// What isn't kept (invariant 7): a run with anything from a secured service (holdsSecured, the same test stored runs
// use); a place from a secured service without the person's yes, or with more of the service than its name; a body
// with no outline or no `origin.method` (invariant 5); outlines outside WGS 84 longitude and latitude.
//
// deps: { db, bucket, now } — db: { all(sql, ...p) → rows, run(sql, ...p) → { changes } } (auth.mjs fromD1, or
// node:sqlite in tests); bucket: R2's binding shape (get → { text(), json() } | null, put, delete). Pure otherwise.
import { can, placesFor } from "./can.mjs";
import { b64url, textId } from "../../js/hashes.js";
import { deletePlace, restorePlace, deletedForOwner, isTombstone } from "./erase.mjs";
import { holdsSecured } from "../../js/storedruns.js";
import { slimRun } from "../../js/share.js";
import { isNote } from "../../js/sitenote.js";

// A place keeps the id it was made with, so its runs (tobler_run.place_id) still point at it: the page's are UUIDs
// (js/ws/host.js, Terra Draw), MCP's desk's `m<n>-…`, and new ones made here `pl_…`.
export { PLACE_ID } from "../../js/placeid.js";
import { PLACE_ID } from "../../js/placeid.js";
export const RUN_HASH = /^[A-Za-z0-9_-]{22}$/;
export const LIMITS = { body_bytes: 10 * 1024 * 1024, run_bytes: 25 * 1024 * 1024, places_per_account: 2000 };
const USER = /^user:([A-Za-z0-9_-]{4,64})$/;

// What a place body holds. The page's snapshot (js/projectstore.js PLACE_KEYS) and the MCP desk's place are both
// subsets, so either loads as one Place. Later parts (proposal, layers, answers, tags) are carried when present.
export const BODY_KEYS = ["id", "name", "alias", "given", "former", "kind", "feature", "status", "origin", "edits", "scale",
  "scaleFrom", "extraParts", "proposal", "layers", "runs", "answers", "tags", "desk_at",
  // The working set (19 Dec): put away from the lists (ISO time), and which of `runs` are put away. `runs` still only grows.
  "archived_at", "runs_archived",
  // The library (19 Dec, step 4): when the place's newest live screen started, set by the page, so the drawer lists a
  // site's newest screen date from D1 without reading its records.
  "screened_at",
  // The person's note and link on the site (26 Dec; js/sitenote.js).
  "note"];
export const TAG_ID = /^t_[A-Za-z0-9_-]{4,40}$/;
export const SCHEMA = 1;

export const newPlaceId = () => "pl_" + b64url(crypto.getRandomValues(new Uint8Array(16))).slice(0, 22);
const rand = () => b64url(crypto.getRandomValues(new Uint8Array(6)));
export const runHashOf = textId;
const iso = (ms) => new Date(ms).toISOString();
const bodyKey = (id, version) => `p/${id}/v${version}-${rand()}.json`;
export const runKey = (id, hash) => `p/${id}/runs/${hash}.json`;
// The slim copy beside it (slim-first, Rob 18 Dec ~21:30): js/share.js slimRun, made once when the run is kept (older
// runs: the first time they're opened). Only for opening the account quickly; the full record stays the record.
export const slimKey = (id, hash) => `p/${id}/runs/${hash}.slim.json`;
/** The slim copy's text for a record, or null when it can't be slimmed (then the full record is sent instead). */
export function slimText(record) {
  try {
    if (!record?.tobler_run || record.tobler_run.shared) return null; // a link's record is slim already
    return JSON.stringify(slimRun(record));
  } catch { return null; }
}

/** A page snapshot or a desk place → a place body (a plain copy of the kept keys, deep-copied). */
export function placeBody(p = {}) {
  const out = { schema: SCHEMA };
  for (const k of BODY_KEYS) if (p[k] !== undefined) out[k] = p[k];
  if (!Array.isArray(out.runs)) out.runs = [];
  return JSON.parse(JSON.stringify(out));
}

// Every coordinate a finite WGS 84 longitude and latitude (invariant 2: places are stored as WGS 84).
function coordsOk(c, depth = 0) {
  if (!Array.isArray(c) || depth > 6) return false;
  if (typeof c[0] === "number") return c.length >= 2 && c.every(Number.isFinite) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
  return c.length > 0 && c.every((x) => coordsOk(x, depth + 1));
}
const GEOMS = new Set(["Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"]);

/** Why a body can't be kept, or null. */
export function refuseBody(body, id) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "the place is missing";
  if (body.id !== id) return "the place's id doesn't match its address";
  if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 200) return "the place needs a name";
  const g = body.feature?.geometry;
  if (body.feature?.type !== "Feature" || !g || !GEOMS.has(g.type) || !coordsOk(g.coordinates)) return "the place's outline isn't WGS 84 longitude and latitude";
  if (!body.origin || typeof body.origin.method !== "string") return "the place doesn't say how it was made";
  if (body.archived_at !== undefined && (typeof body.archived_at !== "string" || Number.isNaN(Date.parse(body.archived_at)))) return "its archive time isn't a time";
  if (body.screened_at !== undefined && (typeof body.screened_at !== "string" || Number.isNaN(Date.parse(body.screened_at)))) return "its newest screen time isn't a time";
  if (body.note !== undefined && !isNote(body.note)) return "its note isn't a note and a web address";
  if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.length > 10 || !body.tags.every((t) => TAG_ID.test(String(t))))) return "its projects aren't project ids";
  if (body.runs_archived !== undefined && (!Array.isArray(body.runs_archived) || !body.runs_archived.every((h) => RUN_HASH.test(String(h))))) return "its archived screens aren't screens";
  // A place from a secured service is kept only with the person's yes, and only as keptSecured leaves it (Rob, 18 Dec
  // 06:44, invariant 7): anything else secured in the body still refuses it.
  if (holdsSecured(body)) {
    const s = body.origin?.service;
    const rest = { ...body, origin: { ...body.origin, service: undefined } };
    if (!(body.origin.method === "service" && s?.secured === true && s.kept_yes_at && !holdsSecured(rest))) return "secured";
  }
  return null;
}

// What of a secured service a kept place may hold (Rob, 18 Dec 06:44): its outline, how it was made and the service's
// name; never its address or a token. The page asks the yes and records when (`kept_yes_at`).
const SECURED_KEEP = ["layer", "kind", "secured", "licence", "retrieved_at", "native_wkid", "converted_by", "kept_yes_at"];
export function keptSecured(body) {
  const s = body?.origin?.service;
  if (body?.origin?.method !== "service" || s?.secured !== true) return body;
  const service = {};
  for (const k of SECURED_KEEP) if (s[k] !== undefined) service[k] = s[k];
  return { ...body, origin: { ...body.origin, service } };
}

const ownerOf = (subject) => USER.test(String(subject));

// A project named by its words rather than its id (places moved in before 19 Dec carry the browser project's name, and
// js/browsermove.js still sends it): the account's project of that name, made if it has none. Ids pass through.
async function tagIds(db, subject, tags, now) {
  const u = USER.exec(String(subject))?.[1];
  const out = [];
  for (const t of tags) {
    if (TAG_ID.test(String(t))) { out.push(t); continue; }
    const name = String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!u || !name) continue;
    let [row] = await db.all("SELECT id FROM projects WHERE user_id = ? AND name = ? ORDER BY created_at LIMIT 1", u, name);
    if (!row) {
      const pid = "t_" + b64url(crypto.getRandomValues(new Uint8Array(12)));
      await db.run("INSERT INTO projects (id, user_id, name, created_at) VALUES (?, ?, ?, ?)", pid, u, name, iso(now));
      row = { id: pid };
    }
    out.push(row.id);
  }
  return [...new Set(out)];
}

/** What D1 keeps beside the name, so the library lists places without reading their bodies. */
export function indexColumns(body) {
  const runs = Array.isArray(body?.runs) ? body.runs : [];
  const away = new Set(Array.isArray(body?.runs_archived) ? body.runs_archived : []);
  return {
    archived_at: body?.archived_at || null,
    tags: Array.isArray(body?.tags) && body.tags.length ? JSON.stringify(body.tags) : null,
    brief: JSON.stringify({ kind: body?.kind ?? null, scale: body?.scale ?? null, screens: runs.filter((h) => !away.has(h)).length, ...(body?.screened_at ? { newest: body.screened_at } : {}) }),
  };
}

/** The places a signed-in subject can see, newest first: { id, name, version, updated_at, relation }. */
export const listPlaces = (db, subject) => placesFor(db, subject);

/** One place, if the subject may view it: { id, name, version, updated_at, relation, body } or null. */
export async function getPlace({ db, bucket }, subject, id) {
  if (!PLACE_ID.test(String(id)) || !(await can(db, subject, "view", `place:${id}`))) return null;
  const [row] = await db.all("SELECT id, name, version, body_key, updated_at FROM places WHERE id = ? AND deleted_at IS NULL", id);
  if (!row?.body_key) return null;
  const obj = await bucket.get(row.body_key);
  if (!obj) return null;
  return { id: row.id, name: row.name, version: row.version, updated_at: row.updated_at, body: await obj.json() };
}

/**
 * Save a place: `version` is the version read (0 for a new place). Returns
 *   { ok: true, version }                          saved
 *   { ok: false, status: 409, current: { … } }    someone else saved first (current is the stored place, or null)
 *   { ok: false, status, error }                   refused (400, 403, 404, 413)
 */
export async function putPlace({ db, bucket, now = Date.now() }, subject, id, { version, body } = {}) {
  if (!ownerOf(subject)) return { ok: false, status: 403, error: "Sign in to keep places." };
  if (!PLACE_ID.test(String(id))) return { ok: false, status: 400, error: "That isn't a place id." };
  if (!Number.isInteger(version) || version < 0) return { ok: false, status: 400, error: "A save needs the version it read (0 for a new place)." };
  const clean = keptSecured(placeBody(body));
  if (Array.isArray(clean.tags)) clean.tags = await tagIds(db, subject, clean.tags, now);
  const why = refuseBody(clean, id);
  if (why === "secured") return { ok: false, status: 400, error: "A place from a secured service is kept only with your yes.", reason: "secured" };
  if (why) return { ok: false, status: 400, error: `Not kept: ${why}.` };
  const text = JSON.stringify(clean);
  if (text.length > LIMITS.body_bytes) return { ok: false, status: 413, error: "This place is too big to keep." };

  const conflict = async () => ({ ok: false, status: 409, error: "This place was changed somewhere else since it was read.",
    current: await getPlace({ db, bucket }, subject, id) });
  const t = iso(now);

  if (version === 0) {
    const [exists] = await db.all("SELECT 1 AS x FROM places WHERE id = ?", id);
    if (exists) return conflict();
    // Live places only: a deleted one doesn't count against the limit (20 Dec).
    const [{ n }] = await db.all("SELECT COUNT(*) AS n FROM tuples t JOIN places p ON t.object = 'place:' || p.id WHERE t.subject = ? AND t.relation = 'owner' AND p.deleted_at IS NULL", subject);
    if (n >= LIMITS.places_per_account) return { ok: false, status: 413, error: `An account keeps up to ${LIMITS.places_per_account} places.` };
    const key = bodyKey(id, 1);
    await bucket.put(key, text, { httpMetadata: { contentType: "application/json" } });
    let made = 0;
    try {
      ({ changes: made } = await db.run(
        "INSERT INTO places (id, name, version, body_key, created_at, updated_at, archived_at, tags, brief) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
        id, clean.name, key, t, t, ...Object.values(indexColumns(clean))));
    } catch (e) { await bucket.delete(key); throw e; }
    if (!made) { await bucket.delete(key); return conflict(); }
    // The place first, then its owner: an owner tuple is never written for a place someone else made.
    await db.run("INSERT OR IGNORE INTO tuples (object, relation, subject, created_at) VALUES (?, 'owner', ?, ?)", `place:${id}`, subject, t);
    return { ok: true, version: 1 };
  }

  if (!(await can(db, subject, "edit", `place:${id}`))) return { ok: false, status: 404, error: "No such place in this account." };
  const [row] = await db.all("SELECT version, body_key FROM places WHERE id = ? AND deleted_at IS NULL", id);
  if (!row || row.version !== version) return conflict();
  const key = bodyKey(id, version + 1);
  await bucket.put(key, text, { httpMetadata: { contentType: "application/json" } });
  const { changes } = await db.run(
    "UPDATE places SET version = version + 1, name = ?, body_key = ?, updated_at = ?, archived_at = ?, tags = ?, brief = ? WHERE id = ? AND version = ? AND deleted_at IS NULL",
    clean.name, key, t, ...Object.values(indexColumns(clean)), id, version);
  if (!changes) { await bucket.delete(key); return conflict(); }
  // The body it replaced is no longer read by anything. Kept versions would be history nobody asked for yet.
  if (row.body_key && row.body_key !== key) await bucket.delete(row.body_key);
  return { ok: true, version: version + 1 };
}

/** Keep a full run record for a place the subject may edit. Immutable: the same record twice is one object. */
export async function putRun({ db, bucket }, subject, id, text) {
  if (!ownerOf(subject)) return { ok: false, status: 403, error: "Sign in to keep runs." };
  if (!PLACE_ID.test(String(id)) || !(await can(db, subject, "edit", `place:${id}`))) return { ok: false, status: 404, error: "No such place in this account." };
  text = String(text ?? "");
  if (text.length > LIMITS.run_bytes) return { ok: false, status: 413, error: "This run is too big to keep." };
  let record;
  try { record = JSON.parse(text); } catch { return { ok: false, status: 400, error: "That isn't a run record." }; }
  if (!record || typeof record !== "object" || Array.isArray(record)) return { ok: false, status: 400, error: "That isn't a run record." };
  if (holdsSecured(record)) return { ok: false, status: 400, error: "A run with data from a secured service stays in this browser.", reason: "secured" };
  // A slim copy (or a share link's record, which is slim) is never kept as the record (the health review, 19 Dec): only
  // the page's WeakMap stopped it before.
  if (record.tobler_run?.shared) return { ok: false, status: 400, error: "That's a shortened copy of a run, not the run itself.", reason: "slim" };
  // Nor one whose shapes were set aside on a phone (js/shapesaway.js).
  if (record.tobler_run?.shapes_away) return { ok: false, status: 400, error: "That's an analysis without its shapes, not the analysis itself.", reason: "slim" };
  const hash = await runHashOf(text);
  const key = runKey(id, hash);
  if (!(await bucket.head?.(key))) await bucket.put(key, text, { httpMetadata: { contentType: "application/json" } });
  const sk = slimKey(id, hash);
  if (!(await bucket.head?.(sk))) { const slim = slimText(record); if (slim) await bucket.put(sk, slim, { httpMetadata: { contentType: "application/json" } }); }
  // Deleted while this was being written (a stale tab, MCP): what just landed goes again (erase.mjs, 20 Dec).
  if (await isTombstone(db, id)) { await bucket.delete([key, sk]); return { ok: false, status: 410, error: "This site was deleted.", deleted: true }; }
  return { ok: true, hash };
}

/** A kept run record's text, if the subject may view its place. */
export async function getRun({ db, bucket }, subject, id, hash) {
  if (!PLACE_ID.test(String(id)) || !RUN_HASH.test(String(hash))) return null;
  if (!(await can(db, subject, "view", `place:${id}`))) return null;
  const obj = await bucket.get(runKey(id, hash));
  return obj ? obj.text() : null;
}

// ---- opening the account on the page (the shell's tabs, 18 Dec) --------------------------------------------------

/**
 * Everything the page needs to open the account, as lines of JSON: one request instead of one per place and one per
 * run. First `{"total":n,"shown":m}`; then, for each of the newest `limit` places the subject may view, newest first,
 * `{"place":{id,version,updated_at,body}}` followed by `{"run":{"place":id,"hash":h},"record":<record>}` for each run
 * it lists that's kept. Full records, as made (Rob, 18 Dec 14:21: full on open; slim records wait on measurements).
 * A record is copied as stored, never parsed here, so the Worker holds only a few at a time however big the account
 * is; raw line breaks (in valid JSON only ever whitespace between tokens) become spaces so each record stays on its
 * line. `ahead` places, and `ahead` runs of a place, are read at once.
 */
export async function* openLines({ db, bucket }, subject, { limit = 50, ahead = 4, slim = false, full = null, ids = null } = {}) {
  const list = await listPlaces(db, subject);
  // The working set (19 Dec): with `ids`, only those places (any the subject can't see are skipped), each one's newest
  // screen full and the rest slim, so every open site shows its last screen and nothing else is loaded.
  const want = Array.isArray(ids) ? new Set(ids.map(String)) : null;
  const rows = want ? list.filter((r) => want.has(String(r.id))).slice(0, limit) : list.slice(0, limit);
  yield JSON.stringify({ total: list.length, shown: rows.length });
  // Slim-first (Rob, 18 Dec ~21:30): full records only for the screens the page puts on the map: the newest place
  // that has screens (the page shows its last one), and the place asked for by `full` (?place=). The rest go slim,
  // marked, and the page fetches a full record before it shows, opens or re-runs that screen.
  let fullDone = false;
  for (let i = 0; i < rows.length; i += ahead) {
    const got = await Promise.all(rows.slice(i, i + ahead).map((r) => getPlace({ db, bucket }, subject, r.id)));
    for (const g of got) {
      if (!g) continue;
      yield JSON.stringify({ place: { id: g.id, version: g.version, updated_at: g.updated_at, body: g.body } });
      const hashes = [...new Set((Array.isArray(g.body?.runs) ? g.body.runs : []).filter((h) => RUN_HASH.test(String(h))))];
      const whole = !slim || g.id === full || (!want && !fullDone && hashes.length > 0);
      if (whole && hashes.length) fullDone = true;
      const away = new Set(Array.isArray(g.body?.runs_archived) ? g.body.runs_archived : []);
      // full "none" (the library listing a site's screens): every screen slim, nothing full.
      const newest = want && full !== "none" ? [...hashes].reverse().find((h) => !away.has(h)) : null;
      const fullFor = (h) => whole || h === newest;
      for (let j = 0; j < hashes.length; j += ahead) {
        const texts = await Promise.all(hashes.slice(j, j + ahead).map((h) => (fullFor(h) ? readFull(bucket, g.id, h) : readSlim(bucket, g.id, h))));
        for (let k = 0; k < texts.length; k++) {
          const t = texts[k];
          if (t == null) continue;
          const run = { place: g.id, hash: hashes[j + k], ...(t.slim ? { slim: true } : {}) };
          yield `{"run":${JSON.stringify(run)},"record":${t.text.replace(/[\r\n]+/g, " ")}}`;
        }
      }
    }
  }
}
async function readFull(bucket, id, h) {
  const obj = await bucket.get(runKey(id, h));
  return obj ? { text: await obj.text() } : null;
}
// The slim copy, made now from the full record if this run was kept before slim copies were (then stored for next time).
// A record that can't be slimmed goes full.
async function readSlim(bucket, id, h) {
  const obj = await bucket.get(slimKey(id, h));
  if (obj) return { text: await obj.text(), slim: true };
  const whole = await readFull(bucket, id, h);
  if (!whole) return null;
  let rec;
  try { rec = JSON.parse(whole.text); } catch { return whole; }
  const slim = slimText(rec);
  if (!slim) return whole;
  try { await bucket.put(slimKey(id, h), slim, { httpMetadata: { contentType: "application/json" } }); } catch { /* sent anyway */ }
  return { text: slim, slim: true };
}

// ---- MCP desks (tobler-mcp's Desk, for a key on an account) ------------------------------------------------------

/**
 * The account's newest live places as desk places, with the versions read, and its archived places as names only
 * (the working set, step 6, 19 Dec): { places, versions: Map(id → version), archived: [{ name, tags, archived_at }] }.
 * An archived place is never on the desk: MCP can't screen, measure or change it, only name it as archived. Archived
 * ones come newest archived first, from D1 alone (no body is read).
 */
export async function deskPlaces({ db, bucket }, subject, { limit = 50 } = {}) {
  const all = await listPlaces(db, subject);
  const list = all.filter((r) => !r.archived_at).slice(0, limit);
  const archived = all.filter((r) => r.archived_at)
    .sort((a, b) => String(b.archived_at).localeCompare(String(a.archived_at)))
    .map((r) => ({ name: r.name, tags: Array.isArray(r.tags) ? r.tags : [], archived_at: r.archived_at }));
  const versions = new Map();
  const places = [];
  for (const row of list.reverse()) { // the desk keeps oldest first, as the engine expects
    const got = await getPlace({ db, bucket }, subject, row.id);
    if (!got) continue;
    const { schema, runs, ...place } = got.body;
    places.push({ ...place, runs });
    versions.set(row.id, got.version);
  }
  return { places, versions, archived };
}

/**
 * Copy a key's old R2 desk into its account, once (design section 9: "desks copy into the account's places once,
 * logged"). D1's desk_copies holds the key's hash once it's done, so a second call copies nothing. A desk place keeps
 * its `m<n>-…` id unless another place has it, when it gets a new id. Secured places are left out, as they are
 * everywhere (invariant 7). Returns { copied, skipped, already } for the log line.
 */
export async function copyDeskOnce({ db, bucket, now = Date.now() }, subject, keyHash, desk) {
  const u = USER.exec(String(subject));
  if (!u || !/^[0-9a-f]{64}$/.test(String(keyHash))) return { copied: 0, skipped: 0, already: false, error: "not an account key" };
  const { changes } = await db.run("INSERT OR IGNORE INTO desk_copies (key_hash, user_id, copied_at) VALUES (?, ?, ?)", keyHash, u[1], iso(now));
  if (!changes) return { copied: 0, skipped: 0, already: true };
  let copied = 0, skipped = 0;
  // Each a millisecond after the last, so the account lists them in the desk's order (oldest first on the desk).
  let i = 0;
  for (const p of desk?.places || []) {
    i++;
    let id = PLACE_ID.test(String(p?.id)) ? p.id : newPlaceId();
    const [taken] = await db.all("SELECT 1 AS x FROM places WHERE id = ?", id);
    if (taken) id = newPlaceId();
    const out = await putPlace({ db, bucket, now: now + i }, subject, id, { version: 0, body: { ...p, id } });
    if (out.ok) copied++; else skipped++;
  }
  await db.run("UPDATE desk_copies SET places = ?, skipped = ? WHERE key_hash = ?", copied, skipped, keyHash);
  return { copied, skipped, already: false };
}

// ---- tobler-web's /places (the page, signed in) -------------------------------------------------------------------
//   GET  /places                       the account's places: [{ id, name, version, updated_at, relation }]
//   GET  /places?open=1                the newest 50 places with their full runs, as lines of JSON (openLines)
//        &slim=1[&full=<id>]           the same, slim-first: full only for the map's screens, the rest slim and marked
//        &ids=<id>,<id>…               only these places (the working set): each one's newest screen full
//        &ids=…&slim=1&full=none       the same with every screen slim (the library listing a site's screens)
//   GET  /places/<id>                  { id, name, version, updated_at, body }
//   PUT  /places/<id>                  { version, body } → { version } · 409 { error, current } · 400 { error, reason? }
//   GET  /places/<id>                  410 { deleted: true } to its owner once deleted (a browser copy can then go)
//   DELETE /places/<id>[?erase=now]    deleted (erase.mjs): ?erase=now erases at once (a confirmed Delete); without
//                                      it, soft: hidden at once, erased by the daily run after 7 days (the analyst's)
//   POST /places/<id>/restore          Undo of a soft delete inside its 7 days (erase.mjs) → { restored } · 410 once erased
//   POST /places/<id>/runs             a full run record (JSON) → { hash }
//   GET  /places/<id>/runs/<hash>      the record
// Signed out, every route answers 401 and the page sends nothing (invariant 7). Writes must be same-origin (auth.mjs).
import { sameOrigin, accountRequest } from "./auth.mjs";
const HEAD = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: HEAD });

export async function handlePlaces(request, { db, bucket, runs = null, now = Date.now() }) {
  if (!db || !bucket) return reply({ error: "Not found" }, 404);
  if (!sameOrigin(request)) return reply({ error: "Places are saved from Tobler's own pages." }, 403);
  const { user, refused } = await accountRequest(db, request, { now });
  if (refused) return refused;
  if (!user) return reply({ error: "Sign in to keep places." }, 401);
  const deps = { db, bucket, now };
  const parts = new URL(request.url).pathname.split("/").filter(Boolean); // ["places", id?, "runs"?, hash?]
  const [, id, sub, hash] = parts;
  const m = request.method;
  if (parts.length === 1 && m === "GET" && new URL(request.url).searchParams.get("open") === "1") {
    const q = new URL(request.url).searchParams;
    const ids = q.has("ids") ? q.get("ids").split(",").filter((x) => PLACE_ID.test(x)).slice(0, 50) : null;
    const it = openLines(deps, user.subject, { slim: q.get("slim") === "1", full: q.get("full") === "none" || PLACE_ID.test(String(q.get("full") || "")) ? q.get("full") : null, ids });
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async pull(c) {
        try {
          const { value, done } = await it.next();
          if (done) c.close(); else c.enqueue(enc.encode(value + "\n"));
        } catch (e) { c.enqueue(enc.encode(JSON.stringify({ error: String(e?.message || e) }) + "\n")); c.close(); }
      },
      cancel() { it.return?.(); },
    });
    // text/plain, not application/x-ndjson: Cloudflare compresses text/plain and application/json on the way out but
    // not ndjson, and a UK screen's full record is about 1.1 MB raw and 75 KB compressed (R1, 9 Dec).
    return new Response(stream, { headers: { ...HEAD, "content-type": "text/plain; charset=utf-8" } });
  }
  if (parts.length === 1 && m === "GET") return reply({ places: await listPlaces(db, user.subject) });
  if (parts.length === 2 && m === "GET") {
    const got = await getPlace(deps, user.subject, id);
    if (got) return reply(got);
    if (await deletedForOwner(db, user.subject, id)) return reply({ error: "This site was deleted.", deleted: true }, 410);
    return reply({ error: "No such place in this account." }, 404);
  }
  if (parts.length === 2 && m === "PUT") {
    const len = Number(request.headers.get("content-length") || 0);
    if (len > LIMITS.body_bytes + 4096) return reply({ error: "This place is too big to keep." }, 413);
    let b;
    try { b = await request.json(); } catch { return reply({ error: "That isn't a place." }, 400); }
    const out = await putPlace(deps, user.subject, id, { version: b?.version, body: b?.body });
    const { ok, status, ...rest } = out;
    return reply(rest, ok ? 200 : status);
  }
  if (parts.length === 2 && m === "DELETE") {
    const erase = new URL(request.url).searchParams.get("erase") === "now";
    const { ok, status, ...rest } = await deletePlace({ db, places: bucket, runs, now }, user.subject, id, { erase });
    return reply(rest, ok ? 200 : status);
  }
  if (parts.length === 3 && sub === "restore" && m === "POST") {
    const { ok, status, ...rest } = await restorePlace({ db, now }, user.subject, id);
    return reply(rest, ok ? 200 : status);
  }
  if (parts.length === 3 && sub === "runs" && m === "POST") {
    const len = Number(request.headers.get("content-length") || 0);
    if (len > LIMITS.run_bytes) return reply({ error: "This run is too big to keep." }, 413);
    const out = await putRun(deps, user.subject, id, await request.text());
    const { ok, status, ...rest } = out;
    return reply(rest, ok ? 200 : status);
  }
  if (parts.length === 4 && sub === "runs" && m === "GET") {
    const text = await getRun(deps, user.subject, id, hash);
    return text == null ? reply({ error: "No such run." }, 404) : new Response(text, { headers: HEAD });
  }
  return reply({ error: "Not found" }, 404);
}
