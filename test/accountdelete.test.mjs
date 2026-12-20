// Accounts step 7: deleting an account (web/accounts/deleteaccount.mjs) on an in-memory SQLite (D1 is SQLite) and two
// fake R2 buckets. The design's test (claude/place-model-design-2026-12-17.md, section 9): after deleting, nothing of
// the user is left in D1 or R2; and another account's places and links are untouched. Session logs wait for the
// release's log store (it has no forget() yet): until then only the account's log_days and its deletion row remain,
// both holding the random id and no email; the daily run finishes them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { putPlace, putRun, newPlaceId, getPlace } from "../web/accounts/places.mjs";
import { deletePlace } from "../web/accounts/erase.mjs";
import { can } from "../web/accounts/can.mjs";
import { whichKey } from "../mcp/desk.mjs";
import { handleAccount, startDeletion, runDeletion, finishPending, deletionSummary } from "../web/accounts/deleteaccount.mjs";
import { sha256hex, COOKIE, sessionUser, handleAuth } from "../web/accounts/auth.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys = ON"); // D1 enforces foreign keys
  sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
  const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
  const bucket = () => {
    const m = new Map(); // key → { text, meta }
    return {
      m,
      get: async (k) => (m.has(k) ? { text: async () => m.get(k).text, json: async () => JSON.parse(m.get(k).text) } : null),
      head: async (k) => (m.has(k) ? { key: k } : null),
      put: async (k, v, o = {}) => { m.set(k, { text: String(v), meta: o.customMetadata || {} }); },
      delete: async (k) => { for (const x of [].concat(k)) m.delete(x); },
      // R2's list: two objects a page, so paging is exercised.
      list: async ({ prefix = "", cursor, include = [] } = {}) => {
        const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
        const from = cursor ? Number(cursor) : 0;
        const objects = all.slice(from, from + 2).map((key) => ({ key, ...(include.includes("customMetadata") ? { customMetadata: m.get(key).meta } : {}) }));
        return { objects, truncated: from + 2 < all.length, cursor: String(from + 2) };
      },
    };
  };
  return { sql, db, places: bucket(), runs: bucket() };
}

const T0 = Date.parse("2026-12-18T11:00:00Z");
const square = (x = -3.6, y = 55.97, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
const place = (id, name) => ({ id, name, feature: square(), origin: { method: "drawn" }, status: "accepted" });
const ROB = "u_rob0000000000000000001", ANA = "u_ana0000000000000000002";
const KEY_ROB = "a".repeat(64), KEY_ROB2 = "b".repeat(64), KEY_ANA = "c".repeat(64);
const run = (placeId, n) => JSON.stringify({ tobler_run: { place_id: placeId, n } });

// Two accounts with everything an account can hold.
async function seed(f) {
  const { sql, db, places, runs } = f;
  const S = { db, bucket: places, now: T0 };
  for (const [id, email] of [[ROB, "rob@example.com"], [ANA, "ana@example.com"]]) sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(id, email, "2026-12-17T00:00:00Z");
  for (const [hash, user, label] of [[KEY_ROB, ROB, "rob"], [KEY_ROB2, ROB, null], [KEY_ANA, ANA, "ana"]])
    sql.prepare("INSERT INTO keys (hash, user_id, label, created_at) VALUES (?, ?, ?, ?)").run(hash, user, label, "2026-12-17T00:00:00Z");
  const ids = { rob: [newPlaceId(), newPlaceId(), "m3-abcd12"], ana: [newPlaceId()] };
  for (const id of ids.rob) { assert.ok((await putPlace(S, `user:${ROB}`, id, { version: 0, body: place(id, `Rob ${id.slice(0, 5)}`) })).ok); }
  // A second version, so an old body could be left behind; and a screen for each.
  assert.ok((await putPlace({ ...S, now: T0 + 1 }, `user:${ROB}`, ids.rob[0], { version: 1, body: { ...place(ids.rob[0], "Renamed") } })).ok);
  for (const id of ids.rob) assert.ok((await putRun(S, `user:${ROB}`, id, run(id, 1))).ok);
  // A body left behind by an interrupted write (an object with no pointer): it's under the place, so it goes too.
  await places.put(`p/${ids.rob[0]}/v9-leftover.json`, "{}");
  // One soft-deleted (the analyst's: its objects wait 7 days), so account deletion must find a tombstone's objects.
  assert.ok((await deletePlace({ db, places, runs, now: T0 }, `user:${ROB}`, ids.rob[1])).ok);
  // Ana's place, which Rob can view (ahead of sharing); and Ana's screen.
  assert.ok((await putPlace(S, `user:${ANA}`, ids.ana[0], { version: 0, body: place(ids.ana[0], "Ana's") })).ok);
  assert.ok((await putRun(S, `user:${ANA}`, ids.ana[0], run(ids.ana[0], 1))).ok);
  sql.prepare("INSERT INTO tuples (object, relation, subject, created_at) VALUES (?, 'viewer', ?, ?)").run(`place:${ids.ana[0]}`, `user:${ROB}`, "2026-12-18T00:00:00Z");
  // Sessions and a sign-in token.
  const token = "t".repeat(43);
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(await sha256hex(token), ROB, "2026-12-18T00:00:00Z", "2027-01-17T00:00:00Z");
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(await sha256hex("u".repeat(43)), ANA, "2026-12-18T00:00:00Z", "2027-01-17T00:00:00Z");
  sql.prepare("INSERT INTO login_tokens (hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)").run("h1", "rob@example.com", "2026-12-18T00:00:00Z", "2026-12-18T00:15:00Z");
  sql.prepare("INSERT INTO login_tokens (hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)").run("h2", "ana@example.com", "2026-12-18T00:00:00Z", "2026-12-18T00:15:00Z");
  // Share links: noted ones (web and MCP), one also noted by Ana (the same run shared by both), an older MCP link and
  // picture named only in R2's metadata, Ana's own, and a signed-out web link (no row: ownerless).
  for (const [k, meta] of [["web/robweb", {}], ["mcp/robmcp", { key: "rob" }], ["web/both", {}], ["mcp/robold", { key: "rob" }], ["mcp/img/robpic.png", { key: "rob" }],
    [`mcp/oldkey2`, { key: `key-${KEY_ROB2.slice(0, 8)}` }], ["mcp/anamcp", { key: "ana" }], ["web/anon", {}], [`mcp/desk/${KEY_ROB}.json`, { key: "rob" }], [`mcp/desk/${KEY_ANA}.json`, { key: "ana" }]])
    await runs.put(k, "code", { customMetadata: meta });
  for (const [o, u] of [["web/robweb", ROB], ["mcp/robmcp", ROB], ["web/both", ROB], ["web/both", ANA], ["mcp/anamcp", ANA]])
    sql.prepare("INSERT INTO share_links (object, user_id, made_at) VALUES (?, ?, ?)").run(o, u, "2026-12-18T00:00:00Z");
  sql.prepare("INSERT INTO desk_copies (key_hash, user_id, copied_at) VALUES (?, ?, ?)").run(KEY_ROB, ROB, "2026-12-18T00:00:00Z");
  sql.prepare("INSERT INTO log_days (user_id, day) VALUES (?, ?)").run(ROB, "2026-12-17");
  sql.prepare("INSERT INTO log_days (user_id, day) VALUES (?, ?)").run(ROB, "2026-12-18");
  sql.prepare("INSERT INTO log_days (user_id, day) VALUES (?, ?)").run(ANA, "2026-12-18");
  // Projects and working sets (19 Dec): Rob's go with him (robLeft sweeps every table), Ana's stay.
  sql.prepare("INSERT INTO projects (id, user_id, name, created_at) VALUES (?, ?, ?, ?)").run("t_robproj1", ROB, "Rob's farms", "2026-12-18T00:00:00Z");
  sql.prepare("INSERT INTO projects (id, user_id, name, created_at) VALUES (?, ?, ?, ?)").run("t_anaproj1", ANA, "Ana's", "2026-12-18T00:00:00Z");
  sql.prepare("INSERT INTO working_sets (user_id, places, updated_at) VALUES (?, ?, ?)").run(ROB, JSON.stringify(ids.rob), "2026-12-18T00:00:00Z");
  sql.prepare("INSERT INTO working_sets (user_id, places, updated_at) VALUES (?, ?, ?)").run(ANA, JSON.stringify(ids.ana), "2026-12-18T00:00:00Z");
  return { ids, token };
}

// Every row in every table that names Rob (his id, his email, his keys' hashes, his places' ids).
function robLeft(f, ids) {
  const { sql } = f;
  const tables = sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  const marks = [ROB, "rob@example.com", ...ids.rob];
  const hits = [];
  for (const t of tables) for (const row of sql.prepare(`SELECT * FROM ${t}`).all()) {
    const text = JSON.stringify(row);
    if (marks.some((m) => text.includes(m))) hits.push(`${t}: ${text}`);
    if (t === "keys" && (row.hash === KEY_ROB || row.hash === KEY_ROB2) && (row.user_id || row.label || !row.revoked_at)) hits.push(`keys (not a bare revoked marker): ${text}`);
  }
  const r2 = [...f.places.m.keys()].filter((k) => ids.rob.some((id) => k.includes(id)))
    .concat([...f.runs.m.keys()].filter((k) => ["web/robweb", "mcp/robmcp", "mcp/robold", "mcp/img/robpic.png", "mcp/oldkey2", `mcp/desk/${KEY_ROB}.json`].includes(k)));
  return { hits, r2 };
}

const notYet = { forgetLogs: async () => { throw new Error('The RPC receiver does not implement the method "forget".'); } };
const forgot = [];
const ready = { forgetLogs: async (a) => { forgot.push(a); return { ok: true, deleted: 3 }; } };

await test("deleting an account removes its places, bodies, runs, keys, sessions, tokens and links; logs wait for the release", async () => {
  const f = fixture();
  const { ids } = await seed(f);
  const before = await deletionSummary(f.db, ROB);
  assert.deepEqual(before, { places: 2, keys: 2, links: 3 }, "the dialog's counts: live places, keys, noted links");
  const anaPlaceBefore = await getPlace({ db: f.db, bucket: f.places }, `user:${ANA}`, ids.ana[0]);
  await startDeletion({ db: f.db, now: T0 }, ROB);
  // From this moment the account can do nothing: its places, its keys, its sessions.
  assert.equal(await can(f.db, `user:${ROB}`, "view", `place:${ids.rob[0]}`), false);
  assert.equal(await whichKey("x", { db: { all: async () => f.sql.prepare(`SELECT k.label, k.user_id, k.revoked_at, u.screens_per_day, u.calls_per_day, u.deleted_at FROM keys k LEFT JOIN users u ON u.id = k.user_id WHERE k.hash = ?`).all(KEY_ROB) } }), null);
  const out = await runDeletion({ db: f.db, places: f.places, runs: f.runs, api: notYet, now: T0 }, ROB);
  assert.equal(out.finished, true);
  assert.equal(out.logs, "waiting");
  assert.deepEqual(out.removed, { places: 3, objects: 3 * 2 + 1, links: 5, keys: 2 }, JSON.stringify(out.removed));
  const left = robLeft(f, ids);
  assert.deepEqual(left.r2, [], "nothing of Rob's in R2");
  // Only the log_days rows and the deletion row, both just the random id, wait for the log store.
  assert.deepEqual(left.hits.map((h) => h.split(":")[0]).sort(), ["account_deletions", "log_days", "log_days"], left.hits.join("\n"));
  assert.ok(!left.hits.some((h) => h.includes("rob@example.com")), "no email anywhere");
  // The keys are bare revoked markers: whichKey refuses them even though mcp/keys.json would know them.
  const fileKeys = [{ id: "rob", sha256: await sha256hex("rob-key"), revoked: false }];
  f.sql.prepare("UPDATE keys SET hash = ? WHERE hash = ?").run(fileKeys[0].sha256, KEY_ROB);
  const d1 = { all: async (q, ...p) => f.sql.prepare(q).all(...p) };
  assert.equal(await whichKey("rob-key", { keys: fileKeys, db: d1 }), null, "the file can't bring a deleted account's key back");
  // Ana is untouched: her place, its screen, her links (including the one both noted), her key, session, token, logs.
  assert.deepEqual(await getPlace({ db: f.db, bucket: f.places }, `user:${ANA}`, ids.ana[0]), anaPlaceBefore);
  assert.ok([...f.places.m.keys()].some((k) => k.startsWith(`p/${ids.ana[0]}/runs/`)));
  for (const k of ["web/both", "mcp/anamcp", "web/anon", `mcp/desk/${KEY_ANA}.json`]) assert.ok(f.runs.m.has(k), k);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM share_links WHERE user_id = ?").get(ANA).c, 2);
  assert.ok(f.sql.prepare("SELECT 1 FROM keys WHERE hash = ? AND user_id = ? AND revoked_at IS NULL").get(KEY_ANA, ANA));
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?").get(ANA).c, 1);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM login_tokens WHERE email = 'ana@example.com'").get().c, 1);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM log_days WHERE user_id = ?").get(ANA).c, 1);

  // After the release: the daily run finishes, and nothing of Rob is left at all.
  const daily = await finishPending({ db: f.db, places: f.places, runs: f.runs, api: ready, now: T0 + 864e5 });
  assert.deepEqual(daily.map((x) => [x.user_id, x.logs]), [[ROB, "done"]]);
  assert.deepEqual(forgot, [{ account: ROB, days: ["2026-12-17", "2026-12-18"] }]);
  assert.deepEqual(robLeft(f, ids).hits, []);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM account_deletions").get().c, 0);
  assert.deepEqual(await finishPending({ db: f.db, places: f.places, runs: f.runs, api: ready, now: T0 }), [], "nothing left to do");
});

await test("a deletion that stops part-way is carried on, and runs twice safely", async () => {
  const f = fixture();
  const { ids } = await seed(f);
  await startDeletion({ db: f.db, now: T0 }, ROB);
  const first = await runDeletion({ db: f.db, places: f.places, runs: f.runs, api: ready, now: T0, budget: 3 }, ROB);
  assert.equal(first.finished, false);
  assert.equal(first.stopped, "budget");
  assert.ok(f.sql.prepare("SELECT 1 FROM users WHERE id = ? AND deleted_at IS NOT NULL").get(ROB), "still marked deleted while it finishes");
  await startDeletion({ db: f.db, now: T0 + 5 }, ROB); // a second press: nothing changes
  const rest = await finishPending({ db: f.db, places: f.places, runs: f.runs, api: ready, now: T0 + 10 });
  assert.equal(rest[0].finished, true);
  assert.deepEqual(robLeft(f, ids), { hits: [], r2: [] });
});

await test("the email can sign up again afterwards, as a new account", async () => {
  const f = fixture();
  await seed(f);
  await startDeletion({ db: f.db, now: T0 }, ROB);
  await runDeletion({ db: f.db, places: f.places, runs: f.runs, api: ready, now: T0 }, ROB);
  const mailer = { sent: [], send: async (m) => { mailer.sent.push(m); } };
  const H = { origin: "https://beta.asktobler.com", "content-type": "application/json" };
  const r = await handleAuth(new Request("https://beta.asktobler.com/auth/link", { method: "POST", headers: H, body: JSON.stringify({ email: "rob@example.com" }) }), { db: f.db, mailer, limiter: null, now: T0 + 1000 });
  assert.equal(r.status, 200);
  const t = /t=([A-Za-z0-9_-]{43})/.exec(mailer.sent[0].text)[1];
  const v = await handleAuth(new Request("https://beta.asktobler.com/auth/verify", { method: "POST", headers: { origin: "https://beta.asktobler.com" }, body: new URLSearchParams({ t }) }), { db: f.db, mailer, now: T0 + 2000 });
  assert.equal(v.status, 303);
  const [u] = f.sql.prepare("SELECT id FROM users WHERE email = 'rob@example.com'").all();
  assert.ok(u && u.id !== ROB, "a new account, with a new id");
});

await test("/account: same origin, signed in, the typed email must match; the cookie is cleared", async () => {
  const f = fixture();
  const { ids, token } = await seed(f);
  const deps = { db: f.db, places: f.places, runs: f.runs, api: notYet, now: T0 };
  const req = (path, { method = "GET", origin = "https://beta.asktobler.com", body, cookie = token } = {}) => new Request(`https://beta.asktobler.com${path}`,
    { method, headers: { ...(origin ? { origin } : {}), ...(cookie ? { cookie: `${COOKIE}=${cookie}` } : {}), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal((await handleAccount(req("/account/summary", { cookie: null }), deps)).status, 401);
  assert.deepEqual(await (await handleAccount(req("/account/summary"), deps)).json(), { places: 2, keys: 2, links: 3 });
  assert.equal((await handleAccount(req("/account/delete", { method: "POST", origin: "https://elsewhere.example", body: { email: "rob@example.com" } }), deps)).status, 403);
  assert.equal((await handleAccount(req("/account/delete", { method: "POST", body: { email: "ana@example.com" } }), deps)).status, 400);
  assert.equal((await handleAccount(req("/account/delete", { method: "POST", body: {} }), deps)).status, 400);
  assert.ok(f.sql.prepare("SELECT 1 FROM users WHERE id = ? AND deleted_at IS NULL").get(ROB), "a refused confirmation deletes nothing");
  f.sql.prepare("UPDATE users SET email = 'Rob@Example.com' WHERE id = ?").run(ROB); // a row not made by sign-in
  const res = await handleAccount(req("/account/delete", { method: "POST", body: { email: " rob@example.COM " } }), deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { deleted: true, finished: true, logs: "waiting" });
  assert.match(res.headers.get("set-cookie"), new RegExp(`^${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`));
  assert.equal(await sessionUser(f.db, req("/"), T0), null, "the old cookie signs in no one");
  assert.deepEqual(robLeft(f, ids).r2, []);
});

console.log(`\n${n} tests passed`);
