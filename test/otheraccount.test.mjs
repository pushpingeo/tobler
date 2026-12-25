// F158 (25 Dec): the page names the account it loaded with, and tobler-web refuses when the session is another's
// (js/accountfetch.js, web/accounts/auth.mjs accountRequest). Every account route is asked five ways; a refusal must
// change nothing in D1 or R2. The page's own part, in a browser: scripts/browser-state.mjs S4.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handlePlaces, putPlace } from "../web/accounts/places.mjs";
import { handleProjects, makeProject } from "../web/accounts/projects.mjs";
import { handleAccount } from "../web/accounts/deleteaccount.mjs";
import { handleLogs } from "../web/accounts/logs.mjs";
import { sha256hex, COOKIE } from "../web/accounts/auth.mjs";
import worker from "../web/worker.js";
import { encodeRun } from "../js/share.js";
import { ACCOUNT_HEADER, NOBODY, accountFetch, accountHeaders, setPageAccount, pageAccount, NotThisAccount } from "../js/accountfetch.js";
import { placeApi, createTracker } from "../js/accountplaces.js";
import { storeCode } from "../js/storedruns.js";
import { createLogSharer } from "../js/sharelog.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
// D1's own shape too, for tobler-web itself (/runs).
const d1 = { prepare: (q) => ({ bind: (...p) => ({ all: async () => ({ results: sql.prepare(q).all(...p) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...p).changes) } }) }) }) };
const objects = new Map();
const bucket = {
  get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null),
  head: async (k) => (objects.has(k) ? { key: k } : null), put: async (k, v) => { objects.set(k, String(v)); },
  delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
  list: async ({ prefix = "" } = {}) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
};
const logged = [];
const api = { log: async (x) => { logged.push(x); return { ok: true, status: 200, day: "2026-12-25" }; }, forgetLogs: async () => ({ ok: true, deleted: 0 }) };
const BEA = "u_bea00001", CARL = "u_carl0002", ORIGIN = "https://asktobler.com";
const token = {};
for (const [id, email] of [[BEA, "bea@example.com"], [CARL, "carl@example.com"]]) {
  token[id] = id.padEnd(43, "x");
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(id, email, "2026-12-17T00:00:00Z");
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(await sha256hex(token[id]), id, "2026-12-17T00:00:00Z", "2099-01-01T00:00:00Z");
}
const place = (id) => ({ id, name: "Field", alias: "Area 1", feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [-3.6, 55.97] } }, status: "accepted", origin: { method: "drawn" }, edits: [] });
const HERS = "pl_carl000000000001", NEW = "pl_new0000000000001";
await putPlace({ db, bucket }, `user:${CARL}`, HERS, { version: 0, body: place(HERS) });
const project = (await makeProject({ db }, `user:${CARL}`, { name: "Farms" })).id;
const req = (path, { method = "GET", body, session = CARL, as } = {}) => new Request(ORIGIN + path, { method,
  headers: { origin: ORIGIN, ...(session ? { cookie: `${COOKIE}=${token[session]}` } : {}), ...(as ? { [ACCOUNT_HEADER]: as } : {}) },
  ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
const code = await encodeRun(JSON.parse(readFileSync(new URL("./fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8")));
const places = (r) => handlePlaces(r, { db, bucket }), projects = (r) => handleProjects(r, { db, bucket });
const account = (r) => handleAccount(r, { db, places: bucket, runs: bucket, api }), logs = (r) => handleLogs(r, { db, api });
const runs = (r) => worker.fetch(r, { ACCOUNTS: d1, RUNS: bucket });
// Destructive ones last: with the right name each is served, so the order matters only for the "served" pass.
const ROUTES = [
  [places, "/places"], [places, "/places?open=1"], [places, `/places/${HERS}`],
  [places, `/places/${NEW}`, { method: "PUT", body: { version: 0, body: place(NEW) } }],
  [places, `/places/${HERS}/runs`, { method: "POST", body: { flags: [] } }],
  [places, `/places/${HERS}/runs/${"A".repeat(22)}`],
  [places, `/places/${NEW}`, { method: "DELETE" }], [places, `/places/${NEW}/restore`, { method: "POST" }],
  [projects, "/projects"], [projects, "/projects", { method: "POST", body: { name: "New" } }],
  [projects, `/projects/${project}`, { method: "PATCH", body: { name: "Renamed" } }],
  [projects, "/working-set"], [projects, "/working-set", { method: "PUT", body: { places: [NEW] } }],
  [projects, `/projects/${project}`, { method: "DELETE" }],
  [account, "/account/summary"], [logs, "/logs", { method: "POST", body: { session: "s", seq: 0, page: "/", log: {} } }],
  [runs, "/runs", { method: "POST", body: code }],
  [account, "/account/delete", { method: "POST", body: { email: "carl@example.com" } }],
];
const TABLES = sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
const world = () => JSON.stringify([TABLES.map((t) => sql.prepare(`SELECT * FROM "${t}"`).all()), [...objects], logged.length]);

await test("another account's session: every route refuses with 412, and nothing is read out, written or logged", async () => {
  const before = world();
  for (const [handle, path, opts = {}] of ROUTES) {
    const r = await handle(req(path, { ...opts, as: BEA }));
    const what = `${opts.method || "GET"} ${path}`;
    assert.equal(r.status, 412, what);
    assert.equal((await r.json()).reason, "other-account", what);
    assert.equal(world(), before, `${what} changed nothing`);
  }
});

await test("named, but the session has ended: every route says 401 signed-out and nothing changes", async () => {
  const before = world();
  for (const [handle, path, opts = {}] of ROUTES) {
    const r = await handle(req(path, { ...opts, session: null, as: BEA }));
    assert.equal(r.status, 401, `${opts.method || "GET"} ${path}`);
    assert.equal((await r.json()).reason, "signed-out");
  }
  assert.equal(world(), before);
});

await test("a page that loaded signed out, then someone signs in: account routes refuse; its log and its link are nobody's", async () => {
  for (const [handle, path, opts = {}] of ROUTES.filter(([h]) => h !== logs && h !== runs)) assert.equal((await handle(req(path, { ...opts, as: NOBODY }))).status, 412, path);
  const at = logged.length;
  assert.equal((await logs(req("/logs", { method: "POST", body: { session: "s", seq: 1, page: "/", log: {} }, as: NOBODY }))).status, 200);
  assert.equal(logged[at].account, null, "no account id on a signed-out page's log");
  assert.equal((await runs(req("/runs", { method: "POST", body: code, as: NOBODY }))).status, 200);
  assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM share_links").get().c, 0, "the link isn't noted as Carl's");
  assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM log_days").get().c, 0);
});

await test("the right name, or none (a page from before the deploy): served as before", async () => {
  for (const as of [undefined, CARL]) {
    const last = as === CARL;
    for (const [handle, path, opts = {}] of ROUTES) {
      if (!last && (opts.method === "DELETE" || path === "/account/delete" || /restore/.test(path))) continue;
      const r = await handle(req(path, { ...opts, as }));
      assert.ok(![401, 412].includes(r.status), `${opts.method || "GET"} ${path} as ${as}: ${r.status}`);
      await r.text();
    }
  }
  assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM users WHERE deleted_at IS NULL AND id = ?").get(CARL).c, 0, "the last one deleted the account, as asked");
  assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM users WHERE deleted_at IS NULL AND id = ?").get(BEA).c, 1);
});

await test("the page: no name until it knows; then the first answer stands", async () => {
  assert.deepEqual(accountHeaders(), {});
  setPageAccount(BEA);
  setPageAccount(CARL); // /auth/me asked again after another tab signed in
  assert.equal(pageAccount(), BEA);
  assert.deepEqual(accountHeaders(), { [ACCOUNT_HEADER]: BEA });
  const nobody = await import("../js/accountfetch.js?signed-out");
  nobody.setPageAccount(null);
  assert.deepEqual(nobody.accountHeaders(), { [ACCOUNT_HEADER]: NOBODY });
});

await test("the page: every account call sends the name; a refusal is thrown, so nothing takes it for a conflict or a deletion", async () => {
  const calls = [];
  const answer = (status) => async (path, o = {}) => { calls.push({ path, name: o.headers?.[ACCOUNT_HEADER] }); return new Response(JSON.stringify({ reason: "other-account", id: "A".repeat(22) }), { status }); };
  const refusing = placeApi(answer(412));
  for (const [k, args] of Object.entries({ list: [], get: ["x"], workingSet: [], putWorkingSet: [[]], projects: [], makeProject: ["n"], changeProject: ["x", {}], deleteProject: ["x"], put: ["x", 1, {}], remove: ["x"], restore: ["x"], putRun: ["x", "{}"], getRun: ["x", "h"] }))
    await assert.rejects(refusing[k](...args), (e) => e instanceof NotThisAccount && e.reason === "other-account", k);
  await assert.rejects(refusing.open().next(), NotThisAccount);
  assert.deepEqual(Object.keys(refusing).length, 14, "a new call is added to this test");
  await assert.rejects(accountFetch("/places", {}, answer(401)), (e) => e.reason === "signed-out");
  const T = createTracker();
  T.loaded("x", 3, { id: "x", name: "a" });
  await assert.rejects(T.save(refusing, "x", { id: "x", name: "b" }), NotThisAccount);
  assert.equal(T.conflicted("x"), false, "not marked as changed elsewhere");
  assert.deepEqual(await T.save({ put: async (id, version) => ({ status: 200, body: { version: version + 1 } }) }, "x", { id: "x", name: "b" }), { saved: true, version: 4 }, "saved from the version it had, once it's them again");
  assert.equal(await storeCode("v1.x", { fetchFn: answer(200), origin: ORIGIN }), "A".repeat(22));
  await createLogSharer({ url: "/logs", enabled: () => true, fetchFn: answer(200) }).share({ a: 1 });
  assert.ok(calls.every((c) => c.name === BEA), calls.filter((c) => c.name !== BEA).map((c) => c.path).join());
  await createLogSharer({ url: "https://tobler-api.example/logs", enabled: () => true, fetchFn: answer(200) }).share({ a: 1 });
  assert.equal(calls.at(-1).name, undefined, "never to another host");
});
console.log(`${n} other-account tests passed`);
