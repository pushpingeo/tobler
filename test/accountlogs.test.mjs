// Session logs as invariant 7 says since 17 Dec ~22:28: the places used go with their outlines as made (not a box and
// centre); signed out, an entry has no account id; signed in, tobler-web adds it from the session (never the page) and
// notes the day so deleting the account can find its entries. Page side (js/sharelog.js), tobler-web's /logs
// (web/accounts/logs.mjs, a fake API binding), and MCP's place entries (mcp/desk.mjs loggedDeskCall).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { placeEntry, placesUsed, geometryPrint, createLogSharer, MAX_OUTLINE_CHARS } from "../js/sharelog.js";
import { handleLogs, forgetAccountLogs } from "../web/accounts/logs.mjs";
import { sha256hex, COOKIE } from "../web/accounts/auth.mjs";
import { loggedDeskCall } from "../mcp/desk.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

// A drawn outline with full-precision vertices (no rounding to 4 decimals, no box).
const OUTLINE = { type: "Polygon", coordinates: [[[-3.6012345678, 55.9712345678], [-3.5901234567, 55.9711111111], [-3.5899876543, 55.9798765432], [-3.6012345678, 55.9712345678]]] };
const place = (id, name, geometry = OUTLINE, origin = { method: "drawn" }) => ({ id, name, alias: null, feature: { type: "Feature", properties: {}, geometry }, origin, status: "drawn" });

await test("a place's log entry carries its outline as made: every vertex, unrounded, WGS 84", async () => {
  const e = placeEntry(place("p1", "Kirkton"));
  assert.deepEqual(e.geometry, OUTLINE);
  assert.equal(e.crs, "EPSG:4326");
  assert.equal(e.made, "drawn");
  assert.ok(!("bbox" in e) && !("at" in e), "not a box or a centre");
});

await test("a secured service's place goes without its shape; a huge outline says so instead of being cut", async () => {
  const s = placeEntry(place("p2", "Ours", OUTLINE, { method: "service", service: { url: "https://x/arcgis/rest/services/S/FeatureServer", secured: true } }));
  assert.equal(s.geometry, null);
  assert.match(s.left_out, /secured/);
  assert.doesNotMatch(JSON.stringify(s), /arcgis/, "no service address");
  const ring = Array.from({ length: 30000 }, (_, i) => [-3.6 + i * 1e-9, 55.97 + Math.sin(i) * 1e-5]);
  const big = placeEntry(place("p3", "Huge", { type: "Polygon", coordinates: [[...ring, ring[0]]] }));
  assert.equal(big.geometry, null);
  assert.match(big.left_out, /too large/);
  assert.ok(MAX_OUTLINE_CHARS < 1_000_000);
});

await test("the places a turn used: made or changed in it, named by its tools, or in focus; each outline once until it changes", async () => {
  const a = place("a", "Site A"), b = place("b", "Site B"), c = place("c", "Site C");
  const before = new Map([[a.id, geometryPrint(a.feature.geometry)], [b.id, geometryPrint(b.feature.geometry)], [c.id, geometryPrint(c.feature.geometry)]]);
  const d = place("d", "New site");
  const sent = new Map();
  const used = placesUsed([a, b, c, d], { before, events: [{ tool: "screen_place", input: { place: "site b" } }], focus: null, sent });
  assert.deepEqual(used.map((p) => p.id), ["b", "d"], "B named by a tool, D made in the turn; A and C untouched");
  assert.deepEqual(placesUsed([a, b, c, d], { before, events: [{ tool: "screen_place", input: { place: "Site B" } }], sent }).map((p) => p.id), [], "already sent");
  b.feature.geometry = { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.58, 55.97], [-3.58, 55.99], [-3.6, 55.97]]] };
  assert.deepEqual(placesUsed([a, b, c, d], { before, events: [], focus: "Site B", sent }).map((p) => p.id), ["b"], "edited: sent again");
});

await test("place entries are sent whole, one each, to the URL asked at send time, same-origin with the cookie", async () => {
  const posts = [];
  let where = "https://tobler-api.example/logs";
  const sharer = createLogSharer({ url: () => where, enabled: () => true, fetchFn: async (u, o) => { posts.push({ u, o, body: JSON.parse(o.body) }); return { ok: true }; } });
  await Promise.all(sharer.sharePlaces([placeEntry(place("p1", "Kirkton"))]));
  assert.equal(posts[0].u, "https://tobler-api.example/logs");
  assert.equal(posts[0].o.credentials, undefined);
  assert.deepEqual(posts[0].body.log.place.geometry, OUTLINE, "not summarised to a box");
  where = "/logs";
  await sharer.share({ user: "hello", events: [] });
  assert.equal(posts[1].u, "/logs");
  assert.equal(posts[1].o.credentials, "same-origin");
  assert.equal(posts[1].body.account, undefined, "the page never names an account");
  assert.equal(posts[1].body.log.account, undefined);
});

// tobler-web's /logs, on the D1 schema with a fake API binding.
const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
const USER = "u_Kirkton0000000000000AB";
const TOKEN = "s".repeat(43);
const NOW = Date.parse("2026-12-17T22:30:00Z");
sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(USER, "rob@example.com", "2026-12-17T21:00:00Z");
sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(await sha256hex(TOKEN), USER, "2026-12-17T21:00:00Z", "2027-01-16T21:00:00Z");
const calls = [];
const api = {
  log: async (a) => { calls.push(a); return { status: 200, ok: true, day: "2026-12-17" }; },
  forgetLogs: async (a) => { calls.push({ forget: a }); return { ok: true, deleted: 5 }; },
};
const ORIGIN = "https://beta.asktobler.com";
const post = (body, { cookie = null, origin = ORIGIN } = {}) => handleLogs(new Request(`${ORIGIN}/logs`, { method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7", ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body) }), { db, api, now: NOW });
const turn = { session: "sess-0000-0001", seq: 0, page: "/", log: { user: "hi", events: [] } };

await test("signed out: the entry goes on with no account id, and no day is noted", async () => {
  const r = await post(turn);
  assert.equal(r.status, 200);
  assert.equal(calls.at(-1).account, null);
  assert.equal(calls.at(-1).ip, "203.0.113.7");
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM log_days").get().n, 0);
});

await test("signed in: the account's id comes from the session, the day is noted; a body can't name an account", async () => {
  const r = await post({ ...turn, seq: 1, account: "u_SomeoneElse00000000000", log: { place: placeEntry(place("p1", "Kirkton")) } }, { cookie: `${COOKIE}=${TOKEN}` });
  assert.equal(r.status, 200);
  assert.equal(calls.at(-1).account, USER);
  assert.deepEqual(calls.at(-1).log.place.geometry, OUTLINE, "a signed-in entry carries the outline as made");
  assert.deepEqual(sql.prepare("SELECT user_id, day FROM log_days").all().map((r) => ({ ...r })), [{ user_id: USER, day: "2026-12-17" }]);
  const forged = await post({ ...turn, seq: 2, account: USER });
  assert.equal(forged.status, 200);
  assert.equal(calls.at(-1).account, null, "a body naming an account, signed out: no account");
});

await test("a cross-origin post is refused; where accounts or the API aren't connected, /logs isn't there", async () => {
  const before = calls.length;
  assert.equal((await post(turn, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post(turn, { origin: null })).status, 403);
  assert.equal((await handleLogs(new Request(`${ORIGIN}/logs`, { method: "POST", headers: { origin: ORIGIN }, body: "{}" }), { db: null, api })).status, 404);
  assert.equal((await handleLogs(new Request(`${ORIGIN}/logs`, { method: "POST", headers: { origin: ORIGIN }, body: "{}" }), { db, api: null })).status, 404);
  assert.equal(calls.length, before);
});

await test("deleting an account's logs visits the days it wrote on, within retention, then clears the record", async () => {
  sql.prepare("INSERT INTO log_days (user_id, day) VALUES (?, ?), (?, ?), (?, ?)").run(USER, "2026-12-01", USER, "2026-08-01", "u_Other0000000000000000", "2026-12-17");
  const out = await forgetAccountLogs(db, api, USER, { now: NOW });
  assert.deepEqual(calls.at(-1), { forget: { account: USER, days: ["2026-12-01", "2026-12-17"] } }, "August is past 90 days: its store is already empty");
  assert.deepEqual(out, { deleted: 5, days: 2 });
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM log_days WHERE user_id = ?").get(USER).n, 0);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM log_days").get().n, 1, "nobody else's");
  await assert.rejects(forgetAccountLogs(db, { forgetLogs: async () => ({ ok: false, message: "no" }) }, "u_Other0000000000000000", { now: NOW }), /not deleted/);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM log_days").get().n, 1, "a failed deletion keeps the record, so it can be tried again");
});

await test("MCP: a place a call made is logged with its outline as made; an untouched one isn't", async () => {
  const entries = [];
  const old = place("m1-old", "Old site");
  let desk = { places: [old] };
  const deps = {
    base: "https://beta.asktobler.com", now: () => NOW,
    loadDesk: async () => JSON.parse(JSON.stringify(desk)), saveDesk: async (d) => { desk = d; },
    engine: async (tool, a, d) => ({ result: { name: "New site" }, desk: { places: [...d.places, place("m2-new", "New site")] } }),
    count: async () => 1, ledger: { spent: async () => 0, screens: async () => 0, add: async () => {} },
    runs: { put: async () => {}, get: async () => null }, runIdOf: async () => "x", checkCode: async () => {},
    log: (e) => { entries.push(e); },
  };
  await loggedDeskCall("make_place", { name: "New site" }, { id: "rob", account: USER }, deps);
  const places = entries.map((e) => JSON.parse(e.body)).filter((b) => b.place);
  assert.deepEqual(places.map((b) => b.place.id), ["m2-new"]);
  assert.deepEqual(places[0].place.geometry, OUTLINE);
});

console.log(`\n${n} session-log tests passed`);
