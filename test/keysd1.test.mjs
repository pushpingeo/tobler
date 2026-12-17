// Accounts step 4 (17 Dec): MCP keys in D1, the file as fallback for one release; limits per account. On the D1 schema
// in an in-memory SQLite (D1 is SQLite), with mcp/desk.mjs's whichKey and deskCall and scripts/keys-d1.mjs's SQL.
//   an old key (file only) still works; an imported key acts as its account; a key revoked in D1 fails at once, though
//   the file still lists it (no deploy); two keys on one account share one daily count; D1 unreadable → the file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { whichKey, allowanceOf, deskCall, sha256hex, DEFAULT_LIMITS } from "../mcp/desk.mjs";
import { importSql, addSql, revokeSql, attachSql } from "../scripts/keys-d1.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p) };
const execLines = (text) => { for (const line of text.trim().split("\n")) sql.exec(line); };

const ROB = "tk_rob_0123456789abcdefghijklmn", ROB2 = "tk_rob_second_0123456789abcdefg", BRUCE = "tk_bruce_0123456789abcdefghijk", OLD = "tk_old_0123456789abcdefghijklmn";
const file = { keys: [
  { id: "rob", sha256: await sha256hex(ROB), screens_per_day: 10, calls_per_day: 500, made: "2026-12-05" },
  { id: "bruce", sha256: await sha256hex(BRUCE), screens_per_day: 10, calls_per_day: 500, made: "2026-12-05" },
  { id: "gone", sha256: await sha256hex(OLD), revoked: true, made: "2026-12-05" },
] };
const USER = "u_RobRobRobRobRobRobRob1";
sql.prepare("INSERT INTO users (id, email, screens_per_day, calls_per_day, created_at) VALUES (?, ?, 4, 3, ?)").run(USER, "rob@example.com", "2026-12-17T21:00:00Z");

await test("before the import: an old key still works from the file, a revoked one doesn't", async () => {
  const k = await whichKey(ROB, { keys: file.keys, db });
  assert.equal(k.from, "file");
  assert.equal(k.account, null);
  assert.equal(await whichKey(OLD, { keys: file.keys, db }), null);
});

await test("the import: every key in, revoked as revoked, rob's attached to the only account; a re-run changes nothing", async () => {
  const text = importSql(file, { ownerLabel: "rob", owner: "only", now: "2026-12-17T22:00:00.000Z" });
  assert.ok(text.trim().split("\n").every((l) => /;$/.test(l)), "one statement per line");
  assert.doesNotMatch(text, /tk_/, "no key, only hashes");
  execLines(text);
  execLines(text);
  const rows = sql.prepare("SELECT label, user_id, revoked_at FROM keys ORDER BY label").all();
  assert.deepEqual(rows.map((r) => [r.label, r.user_id, !!r.revoked_at]), [["bruce", null, false], ["gone", null, true], ["rob", USER, false]]);
  const k = await whichKey(ROB, { keys: file.keys, db });
  assert.deepEqual({ ...k, hash: undefined }, { id: "rob", hash: undefined, account: USER, from: "d1", screens_per_day: 4, calls_per_day: 3 }, "the account's limits, not the file's");
  const b = await whichKey(BRUCE, { keys: file.keys, db });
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

await test("a key revoked in D1 fails at once, though mcp/keys.json still lists it: no deploy", async () => {
  execLines(addSql({ label: "rob-laptop", hash: await sha256hex(ROB2), owner: USER, now: "2026-12-17T22:05:00.000Z" }));
  assert.equal((await whichKey(ROB2, { keys: file.keys, db })).account, USER, "a key added to D1 works with no file line");
  execLines(revokeSql("bruce", "2026-12-17T22:10:00.000Z"));
  assert.ok(file.keys.find((k) => k.id === "bruce" && !k.revoked), "the file still has it");
  assert.equal(await whichKey(BRUCE, { keys: file.keys, db }), null);
});

await test("a key whose account is deleted is refused", async () => {
  sql.prepare("UPDATE users SET deleted_at = ? WHERE id = ?").run("2026-12-17T23:00:00Z", USER);
  assert.equal(await whichKey(ROB, { keys: file.keys, db }), null);
  sql.prepare("UPDATE users SET deleted_at = NULL WHERE id = ?").run(USER);
});

await test("D1 unreadable: the file answers, and says so", async () => {
  const seen = [];
  const k = await whichKey(ROB, { keys: file.keys, db: { all: async () => { throw new Error("D1 down"); } }, onDbError: (e) => seen.push(e.message) });
  assert.equal(k.from, "file");
  assert.deepEqual(seen, ["D1 down"]);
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
  const a = await whichKey(ROB, { keys: file.keys, db }), b = await whichKey(ROB2, { keys: file.keys, db });
  assert.equal(allowanceOf(a), allowanceOf(b));
  assert.equal(a.calls_per_day, 3);
  const call = (k) => deskCall("list_places", {}, k, deps(k));
  for (const k of [a, b, a]) assert.notEqual((await call(k)).isError, true);
  const fourth = await call(b);
  assert.equal(fourth.isError, true, "the fourth call across both keys is refused");
  assert.match(fourth.content[0].text, /This account has used its 3 calls/);
  // An unattached key counts on its own.
  const k3 = await whichKey(OLD, { keys: [{ id: "other", sha256: await sha256hex(OLD) }], db: null });
  assert.notEqual(allowanceOf(k3), allowanceOf(a));
  assert.notEqual((await call(k3)).isError, true);
});

console.log(`\n${n} keys-in-D1 tests passed`);
