// Deleting a place for good (20 Dec 2026; design: the claude.ai project's claude/delete-design-2026-12-20.md, with
// Rob's cards and the architect's review). The one owner of "delete a place": the page's Delete (drawer and card),
// the analyst's removals, a project's delete, and the daily run all come here; account deletion shares `eraseUnder`.
//
// Two kinds of delete (Rob, 20 Dec ~09:00):
//   erase now   the library's confirmed Delete: the place is erased in this request, as far as its budget goes.
//   soft        the card's bin (since 1 Jan), the analyst's remove_place, and a place replaced by a rebuilt one: hidden at once, erased by the daily
//               run once `erase_after` (7 days) has passed. Also the default for any caller that doesn't say, so an
//               older page never erases by accident.
// Either way the D1 row becomes a tombstone at once (`deleted_at`): can() refuses it, so the place leaves every list,
// MCP's desk and every read, and no write (the page, a stale tab, MCP) can bring it back (putPlace refuses an id with
// a row). One thing can, and only a soft one inside its 7 days: its owner's Undo (`restorePlace`, 24 Dec). The owner gets 410 for it (`GET /places/<id>`), so a browser copy of it can be dropped.
//
// Erasing, in this order, so a stop anywhere leaves something the daily run finds (`erased_at` is set last):
//   1. share links noted with this place (share_links.place_id): each stored run in tobler-runs goes, unless another
//      account noted the same object, and a `gone/<object>` marker is left so the link says it was deleted (410);
//   2. every object under p/<id>/ in tobler-places: bodies, full run records, slim copies;
//   3. the row keeps only its id and times (no name, tags, brief or body_key), `erased_at` set.
// The owner tuple stays, so account deletion still finds the tombstone and drops it. A tombstone erased more than 90
// days ago is pruned (row and tuples): by then stale tabs and links have expired.
// A place with another owner is never erased: only the caller's tuple goes (not reachable today; putPlace alone writes
// owners, one each).
//
// deps: { db, places: R2 tobler-places, runs: R2 tobler-runs | null, now, budget } (as deleteaccount.mjs).
import { can } from "./can.mjs";
import { PLACE_ID } from "../../js/placeid.js";

const iso = (ms) => new Date(ms).toISOString();
const DAY = 86_400_000;
export const GRACE_DAYS = 7;
export const PRUNE_DAYS = 90;
export const BUDGET = 600;
export const goneKey = (object) => `gone/${object}`;

// Every object under a prefix, a page at a time. Each page costs one storage call.
export async function* listAll(bucket, opts, spend = () => {}) {
  let cursor;
  do {
    spend();
    const page = await bucket.list({ ...opts, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects || []) yield o;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

/** Delete every object under a prefix (1,000 at a time). Returns how many went. */
export async function eraseUnder(bucket, prefix, spend = () => {}) {
  const keys = [];
  for await (const o of listAll(bucket, { prefix }, spend)) keys.push(o.key);
  for (let i = 0; i < keys.length; i += 1000) { spend(); await bucket.delete(keys.slice(i, i + 1000)); }
  return keys.length;
}

/** A spender that throws `{ budget: true }` past `budget` storage calls. */
export function spender(budget = BUDGET) {
  let spent = 0;
  return (n = 1) => { spent += n; if (spent > budget) throw Object.assign(new Error("budget"), { budget: true }); };
}

/** Is this place a tombstone (deleted, erased or waiting)? */
export async function isTombstone(db, id) {
  if (!PLACE_ID.test(String(id || ""))) return false;
  const [row] = await db.all("SELECT deleted_at FROM places WHERE id = ?", String(id));
  return !!row?.deleted_at;
}

/** Has the subject (an owner) deleted this place? For the 410 the page reads. */
export async function deletedForOwner(db, subject, id) {
  if (!PLACE_ID.test(String(id || ""))) return false;
  const [row] = await db.all(
    `SELECT p.deleted_at FROM places p JOIN tuples t ON t.object = 'place:' || p.id
      WHERE p.id = ? AND t.subject = ? AND t.relation = 'owner'`, String(id), subject);
  return !!row?.deleted_at;
}

/**
 * Delete a place the subject owns. erase: true erases now (as far as the budget goes; the daily run finishes it);
 * false is soft, erased after GRACE_DAYS. Returns { ok, erased?, status?, error? }.
 */
export async function deletePlace(deps, subject, id, { erase = false } = {}) {
  const { db, now = Date.now() } = deps;
  if (!PLACE_ID.test(String(id)) || !(await can(db, subject, "delete", `place:${id}`))) return { ok: false, status: 404, error: "No such place in this account." };
  const object = `place:${id}`;
  const [{ others }] = await db.all("SELECT COUNT(*) AS others FROM tuples WHERE object = ? AND relation = 'owner' AND subject != ?", object, subject);
  if (others) { await db.run("DELETE FROM tuples WHERE object = ? AND subject = ?", object, subject); return { ok: true, erased: false }; }
  const after = erase ? iso(now) : iso(now + GRACE_DAYS * DAY);
  await db.run("UPDATE places SET deleted_at = ?, erase_after = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL", iso(now), after, iso(now), id);
  await forgetInWorkingSet(db, subject, [id]);
  if (!erase) return { ok: true, erased: false };
  const out = await erasePlace(deps, id, spender(deps.budget ?? BUDGET)).catch((e) => (e.budget ? { erased: false } : Promise.reject(e)));
  return { ok: true, erased: !!out.erased };
}

/**
 * Undo a soft delete (Rob, 23 Dec: a removal asked for in words has Undo). Only the owner's, and only while nothing has been
 * erased and its days aren't up; a confirmed Delete is due the moment it's made, so it never passes. One UPDATE
 * with every condition in it, so it can't cross the daily run. A place that isn't deleted is already as asked.
 */
export async function restorePlace({ db, now = Date.now() }, subject, id) {
  const none = { ok: false, status: 404, error: "No such place in this account." };
  if (!PLACE_ID.test(String(id || ""))) return none;
  const [row] = await db.all(`SELECT p.deleted_at FROM places p JOIN tuples t ON t.object = 'place:' || p.id
      WHERE p.id = ? AND t.subject = ? AND t.relation = 'owner'`, String(id), subject);
  if (!row) return none;
  if (!row.deleted_at) return { ok: true, restored: false };
  const { changes } = await db.run("UPDATE places SET deleted_at = NULL, erase_after = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL AND erased_at IS NULL AND erase_after > ?",
    iso(now), String(id), iso(now));
  return changes ? { ok: true, restored: true } : { ok: false, status: 410, error: "This site was deleted.", deleted: true };
}

/**
 * Delete many places at once (a project's): every row a tombstone in one UPDATE, then each erased within one budget;
 * the daily run finishes any left. Returns { places, erased }.
 */
export async function deletePlaces(deps, subject, ids, { erase = true } = {}) {
  const { db, now = Date.now() } = deps;
  const mine = [];
  for (const id of ids) if (PLACE_ID.test(String(id)) && (await can(db, subject, "delete", `place:${id}`))) mine.push(String(id));
  if (!mine.length) return { places: 0, erased: 0 };
  const after = erase ? iso(now) : iso(now + GRACE_DAYS * DAY);
  await db.run(`UPDATE places SET deleted_at = ?, erase_after = ?, updated_at = ? WHERE deleted_at IS NULL AND id IN (${mine.map(() => "?").join(",")})`,
    iso(now), after, iso(now), ...mine);
  await forgetInWorkingSet(db, subject, mine);
  let erased = 0;
  if (erase) {
    const spend = spender(deps.budget ?? BUDGET);
    try { for (const id of mine) if ((await erasePlace(deps, id, spend)).erased) erased++; }
    catch (e) { if (!e.budget) throw e; }
  }
  return { places: mine.length, erased };
}

async function forgetInWorkingSet(db, subject, ids) {
  const u = /^user:(.+)$/.exec(String(subject))?.[1];
  if (!u) return;
  const [row] = await db.all("SELECT places FROM working_sets WHERE user_id = ?", u);
  if (!row) return;
  let list = [];
  try { list = JSON.parse(row.places) || []; } catch { /* unreadable: left */ return; }
  const gone = new Set(ids.map(String));
  const next = list.filter((x) => !gone.has(String(x)));
  if (next.length !== list.length) await db.run("UPDATE working_sets SET places = ? WHERE user_id = ?", JSON.stringify(next), u);
}

/** Erase a tombstoned place's data (links, objects, then the row's contents). Safe to run twice. */
export async function erasePlace({ db, places, runs = null, now = Date.now() }, id, spend = () => {}) {
  const [row] = await db.all("SELECT deleted_at, erased_at FROM places WHERE id = ?", id);
  if (!row?.deleted_at) return { erased: false };
  // 1. Share links noted with this place.
  if (runs) {
    const links = await db.all("SELECT object, user_id FROM share_links WHERE place_id = ?", id);
    const owners = new Set((await db.all("SELECT subject FROM tuples WHERE object = ? AND relation = 'owner'", `place:${id}`)).map((r) => r.subject.replace(/^user:/, "")));
    for (const { object, user_id } of links) {
      if (!owners.has(user_id)) continue; // noted by another account: theirs to keep
      spend();
      const [{ others }] = await db.all("SELECT COUNT(*) AS others FROM share_links WHERE object = ? AND user_id != ?", object, user_id);
      if (!others) {
        await runs.delete(object);
        await runs.put(goneKey(object), "", { customMetadata: { deleted: iso(now) } });
      }
      await db.run("DELETE FROM share_links WHERE object = ? AND user_id = ?", object, user_id);
    }
  }
  // 2. Every object under the place.
  const objects = await eraseUnder(places, `p/${id}/`, spend);
  // 3. The row keeps its id and times only.
  await db.run("UPDATE places SET name = '', body_key = NULL, tags = NULL, brief = NULL, archived_at = NULL, erased_at = COALESCE(erased_at, ?) WHERE id = ?", iso(now), id);
  return { erased: true, objects };
}

/**
 * The daily run: erase every tombstone that's due (confirmed deletes cut short, soft ones past their grace, and
 * places deleted before 20 Dec, which have no erase_after: Rob's yes, 20 Dec ~09:00); list again the places erased in
 * the last day, for an object a write in flight put back; prune tombstones erased over PRUNE_DAYS ago.
 */
export async function sweepDeleted(deps) {
  const { db, now = Date.now() } = deps;
  const spend = spender(deps.budget ?? BUDGET);
  const out = { erased: 0, rechecked: 0, pruned: 0 };
  try {
    const due = await db.all("SELECT id FROM places WHERE deleted_at IS NOT NULL AND erased_at IS NULL AND (erase_after IS NULL OR erase_after <= ?) ORDER BY deleted_at", iso(now));
    for (const { id } of due) if ((await erasePlace(deps, id, spend)).erased) out.erased++;
    for (const { id } of await db.all("SELECT id FROM places WHERE erased_at IS NOT NULL AND erased_at > ?", iso(now - DAY))) {
      if (await eraseUnder(deps.places, `p/${id}/`, spend)) out.rechecked++;
    }
    for (const { id } of await db.all("SELECT id FROM places WHERE erased_at IS NOT NULL AND erased_at < ?", iso(now - PRUNE_DAYS * DAY))) {
      spend();
      await db.run("DELETE FROM places WHERE id = ?", id);
      await db.run("DELETE FROM tuples WHERE object = ?", `place:${id}`);
      out.pruned++;
    }
  } catch (e) { if (!e.budget) throw e; out.stopped = "budget"; }
  return out;
}
