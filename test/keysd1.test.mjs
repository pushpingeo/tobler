// MCP keys in D1 (accounts step 4, 17 Dec; mcp/keys.json, the fallback for one release, retired 21 Dec); limits per
// account. On the D1 schema in an in-memory SQLite (D1 is SQLite), with mcp/desk.mjs's whichKey and deskCall and
// scripts/keys-d1.mjs's SQL.
//   a key acts as its account; a key D1 doesn't hold is refused; a key revoked in D1 fails at once (no deploy); two
//   keys on one account share one daily count; D1 unreadable → "can't say" (KeysUnreadable), never "unknown key".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { whichKey, KeysUnreadable, allowanceOf, deskCall, sha256hex, DEFAULT_LIMITS } from "../mcp/desk.mjs";
import { addSql, revokeSql, attachSql } from "../scripts/keys-d1.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p) };
const execLines = (text) => { for (const line of text.trim().split("\n")) sql.exec(line); };

const ROB = "tk_rob_0123456789abcdefghijklmn", ROB2 = "tk_rob_second_0123456789abcdefg", BRUCE = "tk_bruce_0123456789abcdefghijk", OLD = "tk_old_0123456789abcdefghijklmn";
const USER = "u_RobRobRobRobRobRobRob1";
sql.prepare("INSERT INTO users (id, email, screens_per_day, calls_per_day, created_at) VALUES (?, ?, 4, 3, ?)").run(USER, "rob@example.com", "2026-12-17T21:00:00Z");

await test("a key D1 doesn't hold is refused, whatever it once was", async () => {
  assert.equal(await whichKey(ROB, { db }), null);
  assert.equal(await whichKey(OLD, { db }), null);
});

await test("keys added to D1: rob's acts as the only account, with its limits; one on no account keeps the defaults", async () => {
  const text = addSql({ label: "rob", hash: await sha256hex(ROB), now: "2026-12-17T22:00:00.000Z" }) + addSql({ label: "bruce", hash: await sha256hex(BRUCE), now: "2026-12-17T22:00:00.000Z" });
  assert.ok(text.trim().split("\n").every((l) => /;$/.test(l)), "one statement per line");
  assert.doesNotMatch(text, /tk_/, "no key, only hashes");
  execLines(text);
  sql.exec(attachSql("rob", "only"));
  const k = await whichKey(ROB, { db });
  assert.deepEqual({ ...k, hash: undefined }, { id: "rob", hash: undefined, account: USER, from: "d1", screens_per_day: 4, calls_per_day: 3 }, "the account's limits");
  const b = await whichKey(BRUCE, { db });
  assert.equal(b.from, "d1");
  assert.equal(b.account, null);
  assert.equal(b.calls_per_day, DEFAULT_LIMITS.calls_per_day, "a key on no account keeps the default limits");
});

await test("\"only\" attaches nothing when there isn't exactly one account", async () => {
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run("u_Other0000000000000000", "x@example.com", "2026-12-17T21:00:00Z");
  sql.exec(attachSql("bruce", "only"));
  assert.equal(sql.prepare("SELECT user_id FROM keys WHERE label = 'bruce'").get().user_id, null);
  sql.exec("DELETE FROM users WHERE id = 'u_Other0000000000000000'");
  assert.throws(() => attachSql("bruce", "rob@example.com"), /owner must be/);
});

await test("a key revoked in D1 fails at once: no deploy", async () => {
  execLines(addSql({ label: "rob-laptop", hash: await sha256hex(ROB2), owner: USER, now: "2026-12-17T22:05:00.000Z" }));
  assert.equal((await whichKey(ROB2, { db })).account, USER);
  execLines(revokeSql("bruce", "2026-12-17T22:10:00.000Z"));
  assert.equal(await whichKey(BRUCE, { db }), null);
});

await test("a key whose account is deleted is refused", async () => {
  sql.prepare("UPDATE users SET deleted_at = ? WHERE id = ?").run("2026-12-17T23:00:00Z", USER);
  assert.equal(await whichKey(ROB, { db }), null);
  sql.prepare("UPDATE users SET deleted_at = NULL WHERE id = ?").run(USER);
});

await test("D1 unreadable: nobody can say, so it throws (the Worker answers 503); Tobler's own check keys still work", async () => {
  const down = { all: async () => { throw new Error("D1 down"); } };
  await assert.rejects(() => whichKey(ROB, { db: down }), (e) => e instanceof KeysUnreadable && /D1 down/.test(e.message));
  const check = await sha256hex("tobler-mcp-check:s3cret");
  assert.equal((await whichKey(check, { db: down, checkSecret: "s3cret" })).id, "deploy-check");
  assert.equal(await whichKey("", { db: down }), null, "no key is no key");
});

await test("two keys on one account share one daily count", async () => {
  const counts = new Map(); // the day's Ledger: allowanceOf(key):what → n (mcp/worker.js Ledger.bump)
  const deps = (key) => ({
    base: "https://beta.asktobler.com", now: () => Date.parse("2026-12-17T22:00:00Z"),
    loadDesk: async () => ({ places: [] }), saveDesk: async () => {},
    engine: async () => ({ result: { places: [] }, desk: { places: [] } }),
    count: async (what, by) => { const k = `${allowanceOf(key)}:${what}`; counts.set(k, (counts.get(k) || 0) + by); return counts.get(k); },
    ledger: { spent: async () => 0, screens: async () => 0, add: async () => {} },
    runs: { put: async () => {}, get: async () => null }, runIdOf: async () => "x", checkCode: async () => {},
  });
  const a = await whichKey(ROB, { db }), b = await whichKey(ROB2, { db });
  assert.equal(allowanceOf(a), allowanceOf(b));
  assert.equal(a.calls_per_day, 3);
  const call = (k) => deskCall("list_places", {}, k, deps(k));
  for (const k of [a, b, a]) assert.notEqual((await call(k)).isError, true);
  const fourth = await call(b);
  assert.equal(fourth.isError, true, "the fourth call across both keys is refused");
  assert.match(fourth.content[0].text, /This account has used its 3 calls/);
  // An unattached key counts on its own.
  execLines(addSql({ label: "other", hash: await sha256hex(OLD), now: "2026-12-17T22:20:00.000Z" }));
  const k3 = await whichKey(OLD, { db });
  assert.notEqual(allowanceOf(k3), allowanceOf(a));
  assert.notEqual((await call(k3)).isError, true);
});

console.log(`\n${n} keys-in-D1 tests passed`);
