// Accounts and places, step 2: the D1 schema (web/accounts/schema.sql) applied to an in-memory SQLite (D1 is
// SQLite), and can() (web/accounts/can.mjs) against it. Owner can, stranger can't; editors and viewers in between;
// deleted users and places can do and be nothing; a key acts as its user; "anyone with the link" is a viewer at most.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { can, relationOf, placesFor, subjectForKey, ACTIONS } from "../web/accounts/can.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p) };
const T = "2026-12-17T14:00:00Z";
const user = (id, email, deleted = null) => sql.prepare("INSERT INTO users (id, email, created_at, deleted_at) VALUES (?, ?, ?, ?)").run(id, email, T, deleted);
const place = (id, name, updated = T, deleted = null) => sql.prepare("INSERT INTO places (id, name, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?)").run(id, name, T, updated, deleted);
const tuple = (object, relation, subject) => sql.prepare("INSERT INTO tuples VALUES (?, ?, ?, ?)").run(object, relation, subject, T);
const key = (hash, userId, revoked = null) => sql.prepare("INSERT INTO keys (hash, user_id, label, created_at, revoked_at) VALUES (?, ?, ?, ?, ?)").run(hash, userId, "test", T, revoked);
const h = (c) => c.repeat(64);

user("u_rob00001", "rob@example.com");
user("u_ana00002", "ana@example.com");
user("u_ben00003", "ben@example.com");
user("u_old00004", "old@example.com", T);
place("pl_garvary1", "Garvary", "2026-12-17T15:00:00Z");
place("pl_almond02", "Almondvale", "2026-12-16T10:00:00Z");
place("pl_gone0003", "Deleted site", T, T);
tuple("place:pl_garvary1", "owner", "user:u_rob00001");
tuple("place:pl_garvary1", "editor", "user:u_ana00002");
tuple("place:pl_garvary1", "viewer", "user:u_ben00003");
tuple("place:pl_garvary1", "viewer", "link");
tuple("place:pl_almond02", "owner", "user:u_rob00001");
tuple("place:pl_gone0003", "owner", "user:u_rob00001");
tuple("place:pl_almond02", "owner", "user:u_old00004");

const allowed = async (subject, object) => {
  const out = [];
  for (const a of ACTIONS) if (await can(db, subject, a, object)) out.push(a);
  return out.join(",");
};

await test("the owner can view, edit, share and delete", async () => {
  assert.equal(await allowed("user:u_rob00001", "place:pl_garvary1"), "view,edit,share,delete");
});

await test("an editor can view and edit, not share or delete; a viewer can only view", async () => {
  assert.equal(await allowed("user:u_ana00002", "place:pl_garvary1"), "view,edit");
  assert.equal(await allowed("user:u_ben00003", "place:pl_garvary1"), "view");
});

await test("a stranger can do nothing", async () => {
  assert.equal(await allowed("user:u_ben00003", "place:pl_almond02"), "");
  assert.equal(await allowed("user:u_nobody99", "place:pl_garvary1"), "");
});

await test("anyone with the link can view, and only where a link tuple exists", async () => {
  assert.equal(await allowed("link", "place:pl_garvary1"), "view");
  assert.equal(await allowed("link", "place:pl_almond02"), "");
});

await test("a link is never more than a viewer, even if a tuple says otherwise", async () => {
  sql.prepare("INSERT INTO tuples VALUES ('place:pl_almond02', 'editor', 'link', ?)").run(T);
  assert.equal(await relationOf(db, "link", "place:pl_almond02"), "viewer");
  assert.equal(await allowed("link", "place:pl_almond02"), "view");
  sql.prepare("DELETE FROM tuples WHERE object = 'place:pl_almond02' AND subject = 'link'").run();
});

await test("the highest of several relations counts", async () => {
  tuple("place:pl_garvary1", "viewer", "user:u_ana00002");
  assert.equal(await relationOf(db, "user:u_ana00002", "place:pl_garvary1"), "editor");
});

await test("a deleted place: nobody can do anything, owner included", async () => {
  assert.equal(await allowed("user:u_rob00001", "place:pl_gone0003"), "");
});

await test("a deleted user can do nothing, even as an owner", async () => {
  assert.equal(await allowed("user:u_old00004", "place:pl_almond02"), "");
});

await test("anything malformed is refused, not guessed", async () => {
  assert.equal(await can(db, "user:u_rob00001", "rename", "place:pl_garvary1"), false);
  assert.equal(await can(db, "rob", "view", "place:pl_garvary1"), false);
  assert.equal(await can(db, "user:u_rob00001", "view", "pl_garvary1"), false);
  assert.equal(await can(db, "user:u_rob00001' OR 1=1 --", "view", "place:pl_garvary1"), false);
  assert.equal(await can(db, "user:u_rob00001", "view", "place:nope'--"), false);
  assert.equal(await can(db, undefined, "view", undefined), false);
});

await test("a key acts as its user; unknown, revoked, unattached and deleted-user keys act as nobody", async () => {
  key(h("a"), "u_rob00001");
  key(h("b"), "u_rob00001", T);
  key(h("c"), null);
  key(h("d"), "u_old00004");
  assert.equal(await subjectForKey(db, h("a")), "user:u_rob00001");
  assert.equal(await can(db, await subjectForKey(db, h("a")), "edit", "place:pl_garvary1"), true);
  assert.equal(await subjectForKey(db, h("b")), null);
  assert.equal(await subjectForKey(db, h("c")), null);
  assert.equal(await subjectForKey(db, h("d")), null);
  assert.equal(await subjectForKey(db, h("e")), null);
  assert.equal(await subjectForKey(db, "not-a-hash"), null);
  assert.equal(await can(db, await subjectForKey(db, h("b")), "view", "place:pl_garvary1"), false);
});

await test("a user's places: owned and shared, newest first, deleted ones left out, one row each", async () => {
  const rob = await placesFor(db, "user:u_rob00001");
  assert.deepEqual(rob.map((p) => [p.id, p.relation]), [["pl_garvary1", "owner"], ["pl_almond02", "owner"]]);
  const ana = await placesFor(db, "user:u_ana00002");
  assert.deepEqual(ana.map((p) => [p.id, p.relation]), [["pl_garvary1", "editor"]]);
  assert.deepEqual(await placesFor(db, "user:u_old00004"), []);
  assert.deepEqual(await placesFor(db, "link"), []);
});

await test("the schema holds the rules it states: one email per user, relations limited to three", async () => {
  assert.throws(() => user("u_dup00005", "rob@example.com"));
  assert.throws(() => tuple("place:pl_garvary1", "admin", "user:u_ben00003"));
});

await test("limits belong to the account, not the key (Rob, 17 Dec)", async () => {
  const cols = (t) => sql.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  for (const c of ["screens_per_day", "calls_per_day"]) {
    assert.ok(cols("users").includes(c), `users.${c}`);
    assert.ok(!cols("keys").includes(c), `keys has no ${c}`);
  }
  const [rob] = sql.prepare("SELECT screens_per_day, calls_per_day FROM users WHERE id = 'u_rob00001'").all();
  assert.deepEqual({ ...rob }, { screens_per_day: 10, calls_per_day: 500 });
});

console.log(`${n} accounts tests passed`);
