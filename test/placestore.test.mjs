// Accounts step 5: the place store (web/accounts/places.mjs) on an in-memory SQLite (D1 is SQLite) and a fake R2.
// The design's tests (claude/place-model-design-2026-12-17.md, sections 8 and 9): a page-shaped and a desk-shaped place
// load as one Place; compare-and-set refuses a stale write; a desk is copied into its account once; a stranger sees
// nothing; signed out, /places answers nothing. And invariant 7 as Rob worded it on 18 Dec (06:44): a place from a
// secured service is kept only with a yes and without the service's address; a run with secured data never.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { putPlace, getPlace, listPlaces, putRun, getRun, deskPlaces, copyDeskOnce, handlePlaces, placeBody, newPlaceId, PLACE_ID, openLines, slimKey, runKey } from "../web/accounts/places.mjs";
import { sha256hex, COOKIE } from "../web/accounts/auth.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = {
  all: async (q, ...p) => sql.prepare(q).all(...p),
  run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }),
};
const objects = new Map();
const bucket = {
  get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null),
  head: async (k) => (objects.has(k) ? { key: k } : null),
  put: async (k, v) => { objects.set(k, String(v)); },
  delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
};
const T0 = Date.parse("2026-12-18T07:00:00Z");
const S = { db, bucket, now: T0 };
const ROB = "user:u_rob00001", ANA = "user:u_ana00002";
for (const [id, email] of [["u_rob00001", "rob@example.com"], ["u_ana00002", "ana@example.com"]])
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(id, email, "2026-12-17T00:00:00Z");

const square = (x = -3.6, y = 55.97, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
// As the page keeps it (js/projectstore.js placeSnapshot) and as the MCP desk keeps it (mcp/engine.mjs).
const pagePlace = (id) => ({ id, name: "Linlithgow Loch", alias: "Area 1", given: "the loch", feature: square(), status: "accepted", origin: { method: "drawn" }, edits: [], scale: "local", extraParts: [] });
const deskPlace = (id) => ({ id, name: "Garvary", alias: "Area 1", given: "Garvary wind farm", feature: square(-4.1, 58.0), origin: { method: "words", source: "find_place" }, status: "proposed", edits: [], desk_at: "2026-12-10T10:00:00.000Z" });

await test("a page-shaped and a desk-shaped place both load as one Place", async () => {
  const a = newPlaceId();
  assert.ok(PLACE_ID.test(a) && PLACE_ID.test("m3-miz8q1") && PLACE_ID.test("0f8b6c1e-3a2d-4c5e-9f00-1234567890ab") && !PLACE_ID.test("../x"));
  assert.deepEqual(await putPlace(S, ROB, a, { version: 0, body: pagePlace(a) }), { ok: true, version: 1 });
  assert.deepEqual(await putPlace(S, ROB, "m3-miz8q1", { version: 0, body: deskPlace("m3-miz8q1") }), { ok: true, version: 1 });
  const [p, q] = [await getPlace(S, ROB, a), await getPlace(S, ROB, "m3-miz8q1")];
  for (const x of [p, q]) {
    assert.equal(x.version, 1);
    assert.equal(x.body.schema, 1);
    assert.equal(x.body.feature.type, "Feature");
    assert.ok(typeof x.body.origin.method === "string");
    assert.deepEqual(x.body.runs, []);
  }
  assert.deepEqual(p.body.feature, pagePlace(a).feature, "kept as made, never simplified");
  assert.deepEqual(Object.keys(placeBody(pagePlace(a))).sort(), Object.keys(p.body).sort());
  assert.deepEqual((await listPlaces(db, ROB)).map((r) => r.relation), ["owner", "owner"]);
});

await test("compare-and-set refuses a stale write, and the loser leaves no object behind", async () => {
  const id = newPlaceId();
  await putPlace(S, ROB, id, { version: 0, body: pagePlace(id) });
  const before = objects.size;
  assert.deepEqual(await putPlace({ ...S, now: T0 + 1000 }, ROB, id, { version: 1, body: { ...pagePlace(id), name: "Renamed" } }), { ok: true, version: 2 });
  assert.equal(objects.size, before, "the replaced body is removed; one object per place");
  const stale = await putPlace(S, ROB, id, { version: 1, body: { ...pagePlace(id), name: "From an old tab" } });
  assert.equal(stale.status, 409);
  assert.equal(stale.current.version, 2);
  assert.equal(stale.current.body.name, "Renamed", "the server wins; nothing merges");
  assert.equal(objects.size, before);
  // Two writers that both read version 2: one wins, the other is refused, and the stored body is the winner's.
  const [x, y] = await Promise.all([
    putPlace(S, ROB, id, { version: 2, body: { ...pagePlace(id), name: "Tab A" } }),
    putPlace(S, ROB, id, { version: 2, body: { ...pagePlace(id), name: "Tab B" } }),
  ]);
  assert.deepEqual([x.ok, y.ok].sort(), [false, true]);
  const won = x.ok ? "Tab A" : "Tab B";
  assert.equal((await getPlace(S, ROB, id)).body.name, won);
  assert.equal(objects.size, before);
  // A new place with an id that's taken is a conflict, not an overwrite.
  assert.equal((await putPlace(S, ANA, id, { version: 0, body: pagePlace(id) })).status, 409);
  assert.equal((await getPlace(S, ROB, id)).body.name, won);
});

await test("a stranger can't read, list or write another account's place; signed out can't keep anything", async () => {
  const id = newPlaceId();
  await putPlace(S, ROB, id, { version: 0, body: pagePlace(id) });
  assert.equal(await getPlace(S, ANA, id), null);
  assert.ok(!(await listPlaces(db, ANA)).some((r) => r.id === id));
  assert.equal((await putPlace(S, ANA, id, { version: 1, body: pagePlace(id) })).status, 404);
  assert.equal((await putRun(S, ANA, id, "{}")).status, 404);
  assert.equal((await putPlace(S, "link", id, { version: 1, body: pagePlace(id) })).status, 403);
  assert.equal((await putPlace(S, null, newPlaceId(), { version: 0, body: pagePlace("x") })).status, 403);
});

await test("only WGS 84 outlines that say how they were made are kept", async () => {
  const id = newPlaceId();
  const bad = (body) => putPlace(S, ROB, id, { version: 0, body: { ...pagePlace(id), ...body } });
  assert.equal((await bad({ feature: square(530000, 180000, 100) })).status, 400, "grid metres aren't WGS 84");
  assert.equal((await bad({ origin: {} })).status, 400, "invariant 5: how it was made");
  assert.equal((await bad({ feature: { type: "Feature", geometry: { type: "Polygon", coordinates: [] } } })).status, 400);
  assert.equal((await bad({ name: "" })).status, 400);
  assert.equal((await putPlace(S, ROB, id, { version: 0, body: pagePlace("other") })).status, 400, "id must match");
  assert.equal(await getPlace(S, ROB, id), null);
});

await test("a secured service's place: kept only with a yes, and without the service's address", async () => {
  const id = newPlaceId();
  const service = { url: "https://services.arcgis.com/ORG/arcgis/rest/services/Sites/FeatureServer/0", host: "services.arcgis.com", layer: "Sites", layer_id: 0, feature_ids: [7], secured: true, licence: "your own or your organisation's data", retrieved_at: "2026-12-18T06:50:00Z" };
  const body = { ...pagePlace(id), origin: { method: "service", service } };
  const no = await putPlace(S, ROB, id, { version: 0, body });
  assert.equal(no.status, 400);
  assert.equal(no.reason, "secured");
  const yes = await putPlace(S, ROB, id, { version: 0, body: { ...body, origin: { method: "service", service: { ...service, kept_yes_at: "2026-12-18T06:51:00Z" } } } });
  assert.deepEqual(yes, { ok: true, version: 1 });
  const kept = (await getPlace(S, ROB, id)).body.origin.service;
  assert.equal(kept.layer, "Sites");
  assert.equal(kept.secured, true);
  for (const k of ["url", "host", "layer_id", "feature_ids"]) assert.equal(kept[k], undefined, `${k} isn't kept`);
  assert.ok(![...objects.values()].some((t) => t.includes("services.arcgis.com")), "no object holds the address");
  // Secured data elsewhere in the body still refuses it, yes or not.
  const id2 = newPlaceId();
  assert.equal((await putPlace(S, ROB, id2, { version: 0, body: { ...pagePlace(id2), extraParts: [{ secured: true }] } })).reason, "secured");
});

await test("full run records: kept by hash, once; a run with secured data never", async () => {
  const id = newPlaceId();
  await putPlace(S, ROB, id, { version: 0, body: pagePlace(id) });
  const record = JSON.stringify({ tobler_run: { site: { name: "Linlithgow Loch" } }, flags: [{ id: "F1" }], big: "x".repeat(5000) });
  const a = await putRun(S, ROB, id, record);
  const b = await putRun(S, ROB, id, record);
  assert.ok(a.ok && a.hash === b.hash);
  assert.equal(await getRun(S, ROB, id, a.hash), record, "the full record, as sent");
  assert.equal(await getRun(S, ANA, id, a.hash), null);
  assert.equal((await putRun(S, ROB, id, JSON.stringify({ layers: [{ secured: true }] }))).reason, "secured");
  assert.equal((await putRun(S, ROB, id, "not json")).status, 400);
});

await test("a desk is copied into its account once, keeping its ids", async () => {
  const keyHash = await sha256hex("a-tobler-key");
  const desk = { places: [deskPlace("m1-abcd1"), deskPlace("m2-abcd2"), { ...deskPlace("m4-abcd4"), origin: { method: "service", service: { secured: true } } }] };
  const first = await copyDeskOnce(S, ANA, keyHash, desk);
  assert.deepEqual(first, { copied: 2, skipped: 1, already: false });
  assert.deepEqual(await copyDeskOnce(S, ANA, keyHash, desk), { copied: 0, skipped: 0, already: true });
  const ids = (await listPlaces(db, ANA)).map((r) => r.id);
  assert.ok(ids.includes("m1-abcd1") && ids.includes("m2-abcd2"));
  const [row] = sql.prepare("SELECT places, skipped FROM desk_copies WHERE key_hash = ?").all(keyHash);
  assert.deepEqual({ ...row }, { places: 2, skipped: 1 });
  // A desk id another place already has gets a new id rather than touching that place.
  const other = await sha256hex("another-key");
  await copyDeskOnce(S, ROB, other, { places: [deskPlace("m1-abcd1")] });
  assert.equal((await getPlace(S, ANA, "m1-abcd1")).body.name, "Garvary");
  assert.equal((await listPlaces(db, ROB)).filter((r) => r.name === "Garvary" && /^pl_/.test(r.id)).length, 1);
});

await test("a place made on the web is on the same account's MCP desk", async () => {
  const id = newPlaceId();
  await putPlace(S, ANA, id, { version: 0, body: { ...pagePlace(id), name: "Made on the web" } });
  const { places, versions } = await deskPlaces(S, ANA);
  const p = places.find((x) => x.id === id);
  assert.ok(p, "on the desk");
  assert.equal(p.name, "Made on the web");
  assert.equal(p.schema, undefined);
  assert.equal(versions.get(id), 1);
  assert.ok(!(await deskPlaces(S, ROB)).places.some((x) => x.id === id), "not on another account's desk");
});

// /places through tobler-web: the session cookie, the origin check, and nothing at all signed out.
const ORIGIN = "https://beta.asktobler.com";
const token = "t".repeat(43);
sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(await sha256hex(token), "u_rob00001", "2026-12-18T00:00:00Z", "2027-01-18T00:00:00Z");
const req = (path, { method = "GET", body, cookie = true, origin = ORIGIN } = {}) => new Request(ORIGIN + path, { method,
  headers: { ...(cookie ? { cookie: `${COOKIE}=${token}` } : {}), ...(origin ? { origin } : {}), "content-type": "application/json" },
  ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
const call = async (r) => { const res = await handlePlaces(r, S); return { status: res.status, json: await res.json().catch(() => null) }; };

await test("/places: signed out answers 401 and keeps nothing; a cross-origin write is refused", async () => {
  const id = newPlaceId();
  assert.equal((await call(req("/places", { cookie: false }))).status, 401);
  assert.equal((await call(req(`/places/${id}`, { method: "PUT", cookie: false, body: { version: 0, body: pagePlace(id) } }))).status, 401);
  assert.equal((await call(req(`/places/${id}`, { method: "PUT", origin: "https://evil.example", body: { version: 0, body: pagePlace(id) } }))).status, 403);
  assert.equal((await call(req(`/places/${id}`, { method: "PUT", origin: null, body: { version: 0, body: pagePlace(id) } }))).status, 403);
  assert.equal(await getPlace(S, ROB, id), null);
  assert.equal((await handlePlaces(req("/places"), { db: null, bucket })).status, 404, "where accounts aren't open");
});

await test("/places: save, list, reopen, a stale save, and a run", async () => {
  const id = newPlaceId();
  const put = await call(req(`/places/${id}`, { method: "PUT", body: { version: 0, body: pagePlace(id) } }));
  assert.deepEqual(put, { status: 200, json: { version: 1 } });
  assert.ok((await call(req("/places"))).json.places.some((p) => p.id === id));
  assert.equal((await call(req(`/places/${id}`))).json.body.name, "Linlithgow Loch");
  const stale = await call(req(`/places/${id}`, { method: "PUT", body: { version: 0, body: pagePlace(id) } }));
  assert.equal(stale.status, 409);
  assert.equal(stale.json.current.version, 1);
  const run = await call(req(`/places/${id}/runs`, { method: "POST", body: { flags: [] } }));
  assert.equal(run.status, 200);
  const back = await handlePlaces(req(`/places/${id}/runs/${run.json.hash}`), S);
  assert.deepEqual(await back.json(), { flags: [] });
  // Deleted softly (the analyst's, and any caller that doesn't say: 20 Dec): gone from the list and refused after, its
  // objects kept for the daily run (7 days); the owner reads 410, so a browser copy can go.
  const kept = objects.size;
  assert.equal((await call(req(`/places/${id}`, { method: "DELETE" }))).status, 200);
  assert.ok(!(await call(req("/places"))).json.places.some((p) => p.id === id));
  assert.deepEqual(await call(req(`/places/${id}`)), { status: 410, json: { error: "This site was deleted.", deleted: true } });
  assert.equal((await call(req(`/places/${id}`, { method: "PUT", body: { version: 1, body: pagePlace(id) } }))).status, 404, "a deleted place takes no writes");
  assert.equal((await call(req(`/places/${id}`, { method: "DELETE", origin: "https://evil.example" }))).status, 403);
  assert.equal(objects.size, kept);
});

await test("/places?open=1: one request opens the newest places with their full runs; signed out, nothing", async () => {
  const { readLines } = await import("../js/accountplaces.js");
  const id = newPlaceId();
  await call(req(`/places/${id}`, { method: "PUT", body: { version: 0, body: pagePlace(id) } }));
  // A record kept with a line break between tokens (as a pretty-printed one would be) still arrives on its own line.
  const record = { tobler_run: { id: "R1", place_id: id }, flags: [], note: "a\nb" };
  const text = JSON.stringify(record, null, 1);
  const { hash } = await putRun(S, ROB, id, text);
  await putPlace(S, ROB, id, { version: 1, body: { ...pagePlace(id), runs: [hash, "missingmissingmissing12"] } });
  const res = await handlePlaces(req("/places?open=1"), S);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/plain/, "a type Cloudflare compresses");
  const lines = [];
  for await (const l of readLines(res.body)) lines.push(l);
  const listed = await listPlaces(db, ROB);
  assert.deepEqual(lines[0], { total: listed.length, shown: Math.min(50, listed.length) });
  const places = lines.filter((l) => l.place);
  assert.deepEqual(places.map((l) => l.place.id), listed.slice(0, 50).map((r) => r.id), "newest first, as the list");
  const at = lines.findIndex((l) => l.place?.id === id);
  assert.deepEqual(lines[at + 1], { run: { place: id, hash }, record }, "its run follows it, whole");
  assert.ok(!lines[at + 2]?.run, "a run the store doesn't hold is left out, not invented");
  assert.equal(lines.filter((l) => l.run).length, 1);
  // Signed out: nothing. (Reads from another site are left to the browser, as for every GET here: no CORS header.)
  assert.equal((await handlePlaces(req("/places?open=1", { cookie: false }), S)).status, 401);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

// Slim-first (Rob, 18 Dec ~21:30): a kept run gets a slim copy beside it; opening slim sends full records only for the
// newest place with screens (and the one asked for), the rest slim and marked; an older run gets its slim copy on first open.
await test("slim-first: full for the map's screens, slim (marked) for the rest; slim copies made once", async () => {
  const user = "user:u_slim0003";
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run("u_slim0003", "slim@example.com", "2026-12-17T00:00:00Z");
  const rec = JSON.parse(readFileSync(new URL("./fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8"));
  const base = rec.record || rec;
  const ids = [], hashes = [];
  for (let i = 0; i < 3; i++) {
    const id = newPlaceId();
    const r = structuredClone(base); r.tobler_run.id = `R${i + 1}`; r.tobler_run.place_id = id;
    await putPlace({ ...S, now: T0 + 1000 * i }, user, id, { version: 0, body: { ...pagePlace(id), runs: [] } });
    const out = await putRun(S, user, id, JSON.stringify(r));
    assert.ok(out.ok);
    ids.push(id); hashes.push(out.hash);
    await putPlace({ ...S, now: T0 + 1000 * i + 500 }, user, id, { version: 1, body: { ...pagePlace(id), runs: [out.hash] } });
  }
  // Kept with a slim copy beside it, much smaller, marked as shared.
  const slimText = objects.get(slimKey(ids[0], hashes[0]));
  assert.ok(slimText && slimText.length < objects.get(runKey(ids[0], hashes[0])).length / 3);
  assert.ok(JSON.parse(slimText).tobler_run.shared);
  // An older run, kept before slim copies: made on first open, then stored.
  objects.delete(slimKey(ids[1], hashes[1]));
  const lines = []; for await (const l of openLines(S, user, { slim: true })) lines.push(JSON.parse(l));
  const runs = lines.filter((l) => l.run);
  assert.equal(runs.length, 3);
  const newest = ids[2];
  assert.ok(runs.every((l) => (l.run.place === newest) === !l.run.slim), "only the newest place's screen is full");
  assert.ok(runs.filter((l) => l.run.slim).every((l) => l.record.tobler_run.shared));
  assert.ok(objects.has(slimKey(ids[1], hashes[1])), "the older run's slim copy is kept for next time");
  // The place asked for (?place=) is full too.
  const asked = []; for await (const l of openLines(S, user, { slim: true, full: ids[0] })) asked.push(JSON.parse(l));
  assert.ok(asked.find((l) => l.run?.place === ids[0]) && !asked.find((l) => l.run?.place === ids[0]).run.slim);
  // Without slim, as before: every record full, nothing marked.
  const all = []; for await (const l of openLines(S, user)) all.push(JSON.parse(l));
  assert.ok(all.filter((l) => l.run).every((l) => !l.run.slim && !l.record.tobler_run.shared));
  // The full record is still what getRun gives.
  assert.ok(!JSON.parse(await getRun(S, user, ids[0], hashes[0])).tobler_run.shared);
});

await test("a slim copy is never kept as a run's record (the health review, 19 Dec)", async () => {
  const id = newPlaceId();
  await putPlace(S, ROB, id, { version: 0, body: pagePlace(id) });
  const out = await putRun(S, ROB, id, JSON.stringify({ tobler_run: { id: "S1", place_id: id, shared: true }, features: [] }));
  assert.equal(out.status, 400);
  assert.equal(out.reason, "slim");
});

console.log(`${n} place store tests passed`);
