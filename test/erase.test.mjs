// Deleting a place for good (20 Dec; web/accounts/erase.mjs; design: the claude.ai project's
// claude/delete-design-2026-12-20.md, with the architect's smallest proving tests). On an in-memory SQLite (D1 is
// SQLite) and two fake R2 buckets that page their lists, so paging and budgets are exercised.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { putPlace, putRun, newPlaceId, getPlace, handlePlaces } from "../web/accounts/places.mjs";
import { deletePlace, restorePlace, erasePlace, sweepDeleted, spender, goneKey, GRACE_DAYS } from "../web/accounts/erase.mjs";
import { startDeletion, runDeletion } from "../web/accounts/deleteaccount.mjs";
import { sha256hex, COOKIE } from "../web/accounts/auth.mjs";
import { encodeRun } from "../js/share.js";
import { runIdOf } from "../js/storedruns.js";
import worker from "../web/worker.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-20T09:00:00Z");
const ROB = "u_rob0000000000000000001", ANA = "u_ana0000000000000000002";
const square = (x = -3.6, y = 55.97, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
const place = (id, name = "Linlithgow North") => ({ id, name, feature: square(), origin: { method: "drawn" }, status: "accepted" });
const record = (id, k = 1) => ({ type: "FeatureCollection", tobler_run: { schema: "tobler-run/1", id: `R${k}`, place_id: id, site: { name: "Linlithgow North" }, flags: [] }, features: [] });

function fixture() {
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys = ON");
  sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
  const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
  // As Cloudflare's D1 binding, for the Worker (fromD1).
  const d1 = { prepare: (q) => ({ bind: (...p) => ({ all: async () => ({ results: sql.prepare(q).all(...p) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...p).changes) } }) }) }) };
  const bucket = () => {
    const m = new Map();
    return {
      m,
      get: async (k) => (m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)), body: m.get(k) } : null),
      head: async (k) => (m.has(k) ? { key: k } : null),
      put: async (k, v) => { m.set(k, String(v)); },
      delete: async (k) => { for (const x of [].concat(k)) m.delete(x); },
      list: async ({ prefix = "", cursor } = {}) => {
        const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
        const from = cursor ? Number(cursor) : 0;
        return { objects: all.slice(from, from + 2).map((key) => ({ key })), truncated: from + 2 < all.length, cursor: String(from + 2) };
      },
    };
  };
  for (const [id, email] of [[ROB, "rob@example.com"], [ANA, "ana@example.com"]]) sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(id, email, "2026-12-17T00:00:00Z");
  const places = bucket(), runs = bucket();
  return { sql, db, d1, places, runs, deps: { db, places, runs, now: T0 }, S: { db, bucket: places, now: T0 } };
}

// A site of Rob's with two screens kept, and two share links noted against it.
async function seed(f, { links = true } = {}) {
  const id = newPlaceId();
  assert.ok((await putPlace(f.S, `user:${ROB}`, id, { version: 0, body: place(id) })).ok);
  for (const k of [1, 2]) assert.ok((await putRun(f.S, `user:${ROB}`, id, JSON.stringify(record(id, k)))).ok);
  if (links) for (const o of [`web/a${id.slice(0, 8)}`, `mcp/b${id.slice(0, 8)}`]) {
    await f.runs.put(o, "v1.code");
    f.sql.prepare("INSERT INTO share_links (object, user_id, made_at, place_id) VALUES (?, ?, ?, ?)").run(o, ROB, "2026-12-20T00:00:00Z", id);
  }
  return id;
}
const under = (b, id) => [...b.m.keys()].filter((k) => k.startsWith(`p/${id}/`));

await test("erase now leaves nothing under p/<id>/, a nameless tombstone, its links gone with a marker each", async () => {
  const f = fixture();
  const id = await seed(f);
  assert.ok(under(f.places, id).length >= 3, "a body and two runs before");
  const out = await deletePlace(f.deps, `user:${ROB}`, id, { erase: true });
  assert.deepEqual(out, { ok: true, erased: true });
  assert.deepEqual(under(f.places, id), []);
  const row = f.sql.prepare("SELECT * FROM places WHERE id = ?").get(id);
  assert.equal(row.name, ""); assert.equal(row.body_key, null); assert.equal(row.tags, null); assert.equal(row.brief, null);
  assert.ok(row.deleted_at && row.erased_at);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM share_links WHERE place_id = ?").get(id).c, 0);
  for (const o of [`web/a${id.slice(0, 8)}`, `mcp/b${id.slice(0, 8)}`]) { assert.ok(!f.runs.m.has(o)); assert.ok(f.runs.m.has(goneKey(o))); }
  assert.equal(await getPlace(f.S, `user:${ROB}`, id), null);
  assert.equal((await putPlace(f.S, `user:${ROB}`, id, { version: 0, body: place(id) })).status, 409, "a stale tab can't make it again");
  assert.equal((await putPlace(f.S, `user:${ROB}`, id, { version: 1, body: place(id) })).status, 404);
});

await test("soft (the analyst's): hidden at once, objects kept until the grace passes, then the daily run erases", async () => {
  const f = fixture();
  const id = await seed(f);
  assert.deepEqual(await deletePlace(f.deps, `user:${ROB}`, id), { ok: true, erased: false });
  assert.equal(await getPlace(f.S, `user:${ROB}`, id), null);
  assert.ok(under(f.places, id).length >= 3);
  assert.equal((await sweepDeleted({ ...f.deps, now: T0 + (GRACE_DAYS - 1) * DAY })).erased, 0, "not before 7 days");
  assert.equal((await sweepDeleted({ ...f.deps, now: T0 + GRACE_DAYS * DAY + 1 })).erased, 1);
  assert.deepEqual(under(f.places, id), []);
});

await test("Undo: a soft delete comes back whole inside its 7 days, for its owner only; never after an erase (F132)", async () => {
  const f = fixture(), rob = `user:${ROB}`;
  const id = await seed(f);
  assert.deepEqual(await restorePlace(f.deps, rob, id), { ok: true, restored: false }, "not deleted: nothing to do");
  await deletePlace(f.deps, rob, id);
  assert.equal((await restorePlace(f.deps, `user:${ANA}`, id)).status, 404, "someone else's");
  assert.deepEqual(await restorePlace({ ...f.deps, now: T0 + 6 * DAY }, rob, id), { ok: true, restored: true });
  const got = await getPlace(f.S, rob, id);
  assert.equal(got.version, 1); assert.equal(got.name, "Linlithgow North");
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM share_links WHERE place_id = ?").get(id).c, 2, "its links still work");
  assert.equal((await sweepDeleted({ ...f.deps, now: T0 + 30 * DAY })).erased, 0, "the daily run leaves it alone");
  assert.ok((await putPlace(f.S, rob, id, { version: 1, body: place(id) })).ok, "and it saves again");
  await deletePlace(f.deps, rob, id);
  assert.equal((await restorePlace({ ...f.deps, now: T0 + GRACE_DAYS * DAY }, rob, id)).status, 410, "its days are up, erased yet or not");
  const gone = await seed(f);
  await deletePlace({ ...f.deps, budget: 1 }, rob, gone, { erase: true });
  assert.equal((await restorePlace(f.deps, rob, gone)).status, 410, "a confirmed Delete, even one cut short");
});

await test("a stop at every point is finished by the daily run, links included", async () => {
  for (let budget = 1; budget <= 8; budget++) {
    const f = fixture();
    const id = await seed(f);
    await deletePlace({ ...f.deps, budget }, `user:${ROB}`, id, { erase: true });
    await sweepDeleted({ ...f.deps, now: T0 + 1000 });
    assert.deepEqual(under(f.places, id), [], `budget ${budget}: objects`);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM share_links WHERE place_id = ?").get(id).c, 0, `budget ${budget}: links`);
    assert.ok(f.sql.prepare("SELECT erased_at FROM places WHERE id = ?").get(id).erased_at, `budget ${budget}: erased_at`);
  }
});

await test("places deleted before today (no erase_after) are erased by the daily run (Rob, 20 Dec)", async () => {
  const f = fixture();
  const id = await seed(f, { links: false });
  f.sql.prepare("UPDATE places SET deleted_at = '2026-12-18T10:00:00.000Z' WHERE id = ?").run(id); // as removePlace left it
  assert.equal((await sweepDeleted(f.deps)).erased, 1);
  assert.deepEqual(under(f.places, id), []);
});

await test("a write landing after the erase is removed: putRun says 410, the daily run lists yesterday's again", async () => {
  const f = fixture();
  const id = await seed(f, { links: false });
  await deletePlace(f.deps, `user:${ROB}`, id, { erase: true });
  // putRun's own check (can()) refuses outright; one in flight past it is caught after its put.
  assert.equal((await putRun(f.S, `user:${ROB}`, id, JSON.stringify(record(id, 3)))).ok, false);
  await f.places.put(`p/${id}/runs/late.json`, "{}"); // a slim copy written mid-stream (readSlim)
  assert.equal((await sweepDeleted({ ...f.deps, now: T0 + 3600_000 })).rechecked, 1);
  assert.deepEqual(under(f.places, id), []);
});

await test("a link another account noted stays; a place with another owner keeps everything", async () => {
  const f = fixture();
  const id = await seed(f);
  const shared = `web/a${id.slice(0, 8)}`;
  f.sql.prepare("INSERT INTO share_links (object, user_id, made_at, place_id) VALUES (?, ?, ?, ?)").run(shared, ANA, "2026-12-20T00:00:00Z", id);
  await deletePlace(f.deps, `user:${ROB}`, id, { erase: true });
  assert.ok(f.runs.m.has(shared), "Ana shared the same run: it stays");
  assert.ok(!f.runs.m.has(goneKey(shared)));
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM share_links WHERE object = ? AND user_id = ?").get(shared, ANA).c, 1);

  const g = fixture();
  const two = await seed(g, { links: false });
  g.sql.prepare("INSERT INTO tuples (object, relation, subject, created_at) VALUES (?, 'owner', ?, ?)").run(`place:${two}`, `user:${ANA}`, "2026-12-20T00:00:00Z");
  assert.deepEqual(await deletePlace(g.deps, `user:${ROB}`, two, { erase: true }), { ok: true, erased: false });
  assert.ok(under(g.places, two).length >= 3, "Ana still owns it");
  assert.ok(await getPlace(g.S, `user:${ANA}`, two));
  assert.equal(await getPlace(g.S, `user:${ROB}`, two), null);
});

await test("a stranger can't delete; the working set forgets the site; the limit counts live places only", async () => {
  const f = fixture();
  const id = await seed(f, { links: false });
  assert.equal((await deletePlace(f.deps, `user:${ANA}`, id, { erase: true })).status, 404);
  f.sql.prepare("INSERT INTO working_sets (user_id, places, updated_at) VALUES (?, ?, ?)").run(ROB, JSON.stringify([id, "pl_other"]), "2026-12-20T00:00:00Z");
  await deletePlace(f.deps, `user:${ROB}`, id, { erase: true });
  assert.deepEqual(JSON.parse(f.sql.prepare("SELECT places FROM working_sets WHERE user_id = ?").get(ROB).places), ["pl_other"]);
  const { LIMITS } = await import("../web/accounts/places.mjs");
  const was = LIMITS.places_per_account;
  LIMITS.places_per_account = 1;
  try { const x = newPlaceId(); assert.ok((await putPlace(f.S, `user:${ROB}`, x, { version: 0, body: place(x) })).ok, "the deleted one doesn't count"); }
  finally { LIMITS.places_per_account = was; }
});

await test("tombstones are pruned 90 days after erasing; account deletion after erases leaves no rows", async () => {
  const f = fixture();
  const id = await seed(f, { links: false });
  await deletePlace(f.deps, `user:${ROB}`, id, { erase: true });
  const keep = await seed(f, { links: false });
  await deletePlace(f.deps, `user:${ROB}`, keep, { erase: true });
  f.sql.prepare("UPDATE places SET erased_at = '2026-09-01T00:00:00.000Z' WHERE id = ?").run(id);
  assert.equal((await sweepDeleted(f.deps)).pruned, 1);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM places WHERE id = ?").get(id).c, 0);
  await startDeletion({ db: f.db, now: T0 }, ROB);
  assert.ok((await runDeletion({ ...f.deps, api: null }, ROB)).finished);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM places").get().c, 0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS c FROM tuples").get().c, 0);
});

await test("through the Worker: DELETE ?erase=now erases; /runs refuses a deleted site's screen and says 410 for its link", async () => {
  const f = fixture();
  const token = "t".repeat(43);
  f.sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(await sha256hex(token), ROB, "2026-12-18T00:00:00Z", "2099-01-01T00:00:00Z");
  const env = { ACCOUNTS: f.d1, PLACES: f.places, RUNS: f.runs, ASSETS: { fetch: async () => new Response("asset") } };
  const req = (path, { method = "GET", body } = {}) => new Request(`https://asktobler.com${path}`, { method, headers: { origin: "https://asktobler.com", cookie: `${COOKIE}=${token}`, ...(body ? { "content-type": "text/plain" } : {}) }, ...(body ? { body } : {}) });
  const id = await seed(f, { links: false });
  // A link noted before 20 Dec has no place; storing it again (signed in) fills it.
  const code = await encodeRun(record(id));
  const rid = await runIdOf(code);
  f.sql.prepare("INSERT INTO share_links (object, user_id, made_at) VALUES (?, ?, ?)").run(`web/${rid}`, ROB, "2026-12-18T00:00:00Z");
  assert.equal((await worker.fetch(req("/runs", { method: "POST", body: code }), env)).status, 200);
  assert.equal(f.sql.prepare("SELECT place_id FROM share_links WHERE object = ?").get(`web/${rid}`).place_id, id, "the upsert filled place_id");

  assert.equal((await worker.fetch(req(`/places/${id}?erase=now`, { method: "DELETE" }), env)).status, 200);
  assert.deepEqual(under(f.places, id), []);
  assert.ok(!f.runs.m.has(`web/${rid}`));
  let r = await worker.fetch(req(`/runs/${rid}`), env);
  assert.equal(r.status, 410); assert.match((await r.json()).error, /deleted by whoever shared it/);
  r = await worker.fetch(req("/runs", { method: "POST", body: code }), env);
  assert.equal(r.status, 410, "a stale tab's Copy link doesn't store it again");
  assert.ok(!f.runs.m.has(`web/${rid}`));
  const other = await encodeRun(record(id, 7));
  assert.equal((await worker.fetch(req("/runs", { method: "POST", body: other }), env)).status, 410, "nor a new screen of the deleted site");
  r = await worker.fetch(req(`/places/${id}`), env);
  assert.equal(r.status, 410);
});

console.log(`${n} erase tests passed`);
