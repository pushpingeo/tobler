// Who may do what to a place (accounts and places, step 2; design: the claude.ai project's
// claude/place-model-design-2026-12-17.md, section 10). The one owner of that question: nothing else decides it.
//
// Relationship tuples (the Zanzibar shape, as in OpenFGA and SpiceDB): `place:<id>#<relation>@<subject>`, held in the
// `tuples` table (web/accounts/schema.sql). Relations rank owner > editor > viewer; an action needs a rank:
//   view: viewer · edit: editor · share, delete: owner.
// Subjects: `user:<id>` (a signed-in person) or `link` (anyone holding the place's link: viewer at most).
// A key acts as its user (`subjectForKey`). A deleted user or a deleted place can do and be nothing.
// Licences: sharing a place shares its layers. That check belongs to the share step (later), beside can(), not in it.
//
// `db` is a small adapter, `all(sql, ...params) → rows`, so D1 (`fromD1`) and node:sqlite (the tests) both fit.
// Pure: no clock, no network, no globals.

const RANK = { viewer: 1, editor: 2, owner: 3 };
const NEEDS = { view: 1, edit: 2, share: 3, delete: 3 };
const ID = "[A-Za-z0-9_-]{4,64}";
const USER = new RegExp(`^user:(${ID})$`);
const PLACE = new RegExp(`^place:(${ID})$`);
const HASH = /^[0-9a-f]{64}$/;

export const ACTIONS = Object.keys(NEEDS);

/** D1 → the adapter: `env.DB` in a Worker. */
export const fromD1 = (d1) => ({ all: async (sql, ...p) => (await d1.prepare(sql).bind(...p).all()).results || [] });

const validSubject = (s) => s === "link" || USER.test(String(s));

/** The subject a key acts as: its user, or null (unknown, revoked, not attached, or its user deleted). */
export async function subjectForKey(db, keyHash) {
  if (!HASH.test(String(keyHash))) return null;
  const [row] = await db.all(
    "SELECT k.user_id FROM keys k JOIN users u ON u.id = k.user_id WHERE k.hash = ? AND k.revoked_at IS NULL AND u.deleted_at IS NULL",
    keyHash);
  return row?.user_id ? `user:${row.user_id}` : null;
}

/** The highest relation `subject` has to `object`, or null. Deleted places and deleted users have none. */
export async function relationOf(db, subject, object) {
  const p = PLACE.exec(String(object));
  if (!p || !validSubject(subject)) return null;
  const [place] = await db.all("SELECT deleted_at FROM places WHERE id = ?", p[1]);
  if (!place || place.deleted_at) return null;
  const u = USER.exec(subject);
  if (u) {
    const [user] = await db.all("SELECT deleted_at FROM users WHERE id = ?", u[1]);
    if (!user || user.deleted_at) return null;
  }
  const rows = await db.all("SELECT relation FROM tuples WHERE object = ? AND subject = ?", object, subject);
  let best = null;
  for (const { relation } of rows) if (RANK[relation] && (!best || RANK[relation] > RANK[best])) best = relation;
  // "Anyone with the link" is never more than a viewer, whatever a tuple says.
  if (subject === "link" && best) best = "viewer";
  return best;
}

/** May `subject` do `action` to `object`? False for anything malformed. */
export async function can(db, subject, action, object) {
  if (!NEEDS[action]) return false;
  const rel = await relationOf(db, subject, object);
  return !!rel && RANK[rel] >= NEEDS[action];
}

/** The places a user can see, newest first, with the user's relation to each. */
const parse = (t, dflt) => { try { return t ? JSON.parse(t) : dflt; } catch { return dflt; } };
export async function placesFor(db, subject) {
  const u = USER.exec(String(subject));
  if (!u) return [];
  const [user] = await db.all("SELECT deleted_at FROM users WHERE id = ?", u[1]);
  if (!user || user.deleted_at) return [];
  const rows = await db.all(
    `SELECT p.id, p.name, p.version, p.updated_at, p.archived_at, p.tags, p.brief, t.relation FROM tuples t
       JOIN places p ON t.object = 'place:' || p.id
      WHERE t.subject = ? AND p.deleted_at IS NULL`, subject);
  const by = new Map();
  for (const r of rows) {
    const had = by.get(r.id);
    if (!had || RANK[r.relation] > RANK[had.relation]) by.set(r.id, r);
  }
  for (const r of by.values()) {
    r.tags = parse(r.tags, []); r.brief = parse(r.brief, null);
    if (!r.archived_at) delete r.archived_at;
  }
  return [...by.values()].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}
