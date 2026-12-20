// The working set's store (19 Dec; claude.ai project claude/working-set-design-2026-12-19.md, build step 1): D1 keeps
// each place's archive time, project and brief beside its name; projects are names, archived with their sites and
// restored with exactly those; the working set is ids only, kept per account. On an in-memory SQLite and a fake R2.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { putPlace, getPlace, listPlaces, newPlaceId } from "../web/accounts/places.mjs";
import { listProjects, makeProject, changeProject, deleteProject, getWorkingSet, putWorkingSet, handleProjects } from "../web/accounts/projects.mjs";
import { sha256hex, COOKIE } from "../web/accounts/auth.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
const objects = new Map();
const bucket = {
  get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null),
  head: async (k) => (objects.has(k) ? { key: k } : null),
  put: async (k, v) => { objects.set(k, String(v)); },
  delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
  list: async ({ prefix = "" } = {}) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
};
const T0 = Date.parse("2026-12-19T09:00:00Z");
const S = { db, bucket, now: T0 };
const ROB = "user:u_rob00001", ANA = "user:u_ana00002";
for (const [id, email] of [["u_rob00001", "rob@example.com"], ["u_ana00002", "ana@example.com"]])
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(id, email, "2026-12-17T00:00:00Z");
const square = (x = -3.6, y = 55.97, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
const place = (id, extra = {}) => ({ id, name: `Site ${id.slice(-4)}`, feature: square(), origin: { method: "drawn" }, kind: "wind", scale: "local", runs: [], ...extra });
const H = (c) => c.repeat(22);

await test("D1 keeps the archive time, project and brief beside the name; the list returns them", async () => {
  const a = newPlaceId(), b = newPlaceId();
  await putPlace(S, ROB, a, { version: 0, body: place(a, { tags: ["t_farms01"], runs: [H("a"), H("b")], runs_archived: [H("a")] }) });
  await putPlace({ ...S, now: T0 + 1 }, ROB, b, { version: 0, body: place(b, { archived_at: "2026-12-19T08:00:00.000Z" }) });
  const rows = await listPlaces(db, ROB);
  const ra = rows.find((r) => r.id === a), rb = rows.find((r) => r.id === b);
  assert.deepEqual(ra.tags, ["t_farms01"]);
  assert.deepEqual(ra.brief, { kind: "wind", scale: "local", screens: 1 }, "an archived screen isn't counted");
  assert.equal(ra.archived_at, undefined);
  assert.equal(rb.archived_at, "2026-12-19T08:00:00.000Z");
  assert.deepEqual(rb.tags, []);
  // An update moves the columns with the body.
  await putPlace(S, ROB, b, { version: 1, body: place(b, { tags: ["t_farms01"] }) });
  const rb2 = (await listPlaces(db, ROB)).find((r) => r.id === b);
  assert.equal(rb2.archived_at, undefined);
  assert.deepEqual(rb2.tags, ["t_farms01"]);
  assert.equal((await getPlace(S, ROB, b)).body.archived_at, undefined);
});

await test("bad archive times, project ids and archived screens are refused", async () => {
  const c = newPlaceId();
  for (const extra of [{ archived_at: "soon" }, { tags: "t_farms01" }, { runs_archived: ["x"] }]) {
    const out = await putPlace(S, ROB, c, { version: 0, body: place(c, extra) });
    assert.equal(out.status, 400, JSON.stringify(extra));
  }
});

await test("projects: made, renamed, listed per account; a moved-in id is kept, another account's refused", async () => {
  const made = await makeProject(S, ROB, { name: "  Farms   in Fife " });
  assert.ok(made.ok && /^t_/.test(made.id));
  assert.equal((await makeProject(S, ROB, { name: "Moved", id: "t_farms01" })).id, "t_farms01");
  assert.ok((await makeProject(S, ROB, { name: "Again", id: "t_farms01" })).existed);
  assert.equal((await makeProject(S, ANA, { name: "Mine", id: "t_farms01" })).status, 409);
  assert.equal((await makeProject(S, ROB, { name: "   " })).status, 400);
  assert.deepEqual((await changeProject(S, ROB, made.id, { name: "Fife farms" })).ok, true);
  const list = await listProjects(db, ROB);
  assert.deepEqual(list.map((p) => p.name).sort(), ["Fife farms", "Moved"]);
  assert.deepEqual(await listProjects(db, ANA), []);
  assert.equal((await changeProject(S, ANA, made.id, { name: "x" })).status, 404, "a stranger can't rename it");
});

await test("archiving a project archives its live sites; restoring brings back exactly those", async () => {
  const lone = newPlaceId();
  await putPlace(S, ROB, lone, { version: 0, body: place(lone, { tags: ["t_farms01"], archived_at: "2026-12-18T00:00:00.000Z" }) });
  const out = await changeProject({ ...S, now: T0 + 5000 }, ROB, "t_farms01", { archived: true });
  assert.deepEqual(out, { ok: true, places: 2 });
  const rows = (await listPlaces(db, ROB)).filter((r) => r.tags.includes("t_farms01"));
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.archived_at));
  assert.equal((await listProjects(db, ROB)).find((p) => p.id === "t_farms01").archived_at, new Date(T0 + 5000).toISOString());
  const back = await changeProject(S, ROB, "t_farms01", { archived: false });
  assert.deepEqual(back, { ok: true, places: 2 });
  const after = (await listPlaces(db, ROB)).filter((r) => r.tags.includes("t_farms01"));
  assert.deepEqual(after.filter((r) => r.archived_at).map((r) => r.id), [lone], "the site archived on its own stays archived");
});

await test("the working set: ids only, per account, replaced whole", async () => {
  assert.deepEqual(await getWorkingSet(db, ROB), { places: [] });
  const [a, b] = [newPlaceId(), newPlaceId()];
  assert.ok((await putWorkingSet(S, ROB, [a, b, a])).ok);
  assert.deepEqual((await getWorkingSet(db, ROB)).places, [a, b]);
  assert.ok((await putWorkingSet(S, ROB, [b])).ok);
  assert.deepEqual((await getWorkingSet(db, ROB)).places, [b]);
  assert.deepEqual(await getWorkingSet(db, ANA), { places: [] });
  assert.equal((await putWorkingSet(S, ROB, ["../x"])).status, 400);
  assert.equal((await putWorkingSet(S, ROB, "nope")).status, 400);
});

await test("/projects and /working-set: signed out 401, cross-origin 403, signed in works", async () => {
  const token = "r".repeat(43);
  sql.prepare("INSERT INTO sessions (hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(await sha256hex(token), "u_rob00001", "2026-12-19T00:00:00Z", "2027-01-19T00:00:00Z");
  const req = (path, { method = "GET", body, cookie = true, origin = "https://beta.asktobler.com" } = {}) =>
    new Request(`https://beta.asktobler.com${path}`, { method, headers: { origin, "content-type": "application/json", ...(cookie ? { cookie: `${COOKIE}=${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal((await handleProjects(req("/projects", { cookie: false }), S)).status, 401);
  assert.equal((await handleProjects(req("/working-set", { method: "PUT", body: { places: [] }, origin: "https://evil.example" }), S)).status, 403);
  const made = await (await handleProjects(req("/projects", { method: "POST", body: { name: "From the page" } }), S)).json();
  assert.ok(/^t_/.test(made.id));
  assert.equal((await handleProjects(req(`/projects/${made.id}`, { method: "PATCH", body: { name: "Renamed" } }), S)).status, 200);
  const list = await (await handleProjects(req("/projects"), S)).json();
  assert.ok(list.projects.some((p) => p.name === "Renamed"));
  const id = newPlaceId();
  assert.equal((await handleProjects(req("/working-set", { method: "PUT", body: { places: [id] } }), S)).status, 200);
  assert.deepEqual((await (await handleProjects(req("/working-set"), S)).json()).places, [id]);
});

await test("openLines with ids: only the working set, each one's newest screen full (an archived screen skipped)", async () => {
  const { openLines, putRun } = await import("../web/accounts/places.mjs");
  const fx = JSON.parse(readFileSync(new URL("./fixtures/runs/granary-wind-farm.json", import.meta.url), "utf8"));
  const base = fx.record || fx;
  const [a, b, c] = [newPlaceId(), newPlaceId(), newPlaceId()];
  const hashes = {};
  for (const id of [a, b, c]) {
    await putPlace(S, ROB, id, { version: 0, body: place(id) });
    hashes[id] = [];
    for (const k of [1, 2, 3]) hashes[id].push((await putRun(S, ROB, id, JSON.stringify((() => { const r = structuredClone(base); r.tobler_run.id = `R${k}`; r.tobler_run.place_id = id; return r; })()))).hash);
  }
  await putPlace(S, ROB, a, { version: 1, body: place(a, { runs: hashes[a] }) });
  await putPlace(S, ROB, b, { version: 1, body: place(b, { runs: hashes[b], runs_archived: [hashes[b][2]] }) });
  await putPlace(S, ROB, c, { version: 1, body: place(c, { runs: hashes[c] }) });
  const lines = []; for await (const l of openLines(S, ROB, { slim: true, ids: [a, b] })) lines.push(JSON.parse(l));
  const placesSent = lines.filter((l) => l.place).map((l) => l.place.id);
  assert.deepEqual(placesSent.sort(), [a, b].sort(), "only the working set");
  const full = lines.filter((l) => l.run && !l.run.slim).map((l) => l.run.hash);
  assert.deepEqual(full.sort(), [hashes[a][2], hashes[b][1]].sort(), "each one's newest live screen full, the rest slim");
  const none = []; for await (const l of openLines(S, ROB, { slim: true, ids: [] })) none.push(JSON.parse(l));
  assert.equal(none.filter((l) => l.place).length, 0, "an empty working set opens nothing");
  assert.ok(none[0].total >= 3, "the total still says how many are kept");
  const slimOnly = []; for await (const l of openLines(S, ROB, { slim: true, ids: [a], full: "none" })) slimOnly.push(JSON.parse(l));
  assert.equal(slimOnly.filter((l) => l.run && !l.run.slim).length, 0, "full none: every screen slim (the library's list)");
  assert.equal(slimOnly.filter((l) => l.run).length, 3);
});

await test("the newest screen time travels to the list's brief; a bad time is refused", async () => {
  const a = newPlaceId();
  await putPlace(S, ROB, a, { version: 0, body: place(a, { screened_at: "2026-12-18T10:00:00.000Z" }) });
  assert.equal((await listPlaces(db, ROB)).find((r) => r.id === a).brief.newest, "2026-12-18T10:00:00.000Z");
  assert.equal((await putPlace(S, ROB, a, { version: 1, body: place(a, { screened_at: "soon" }) })).status, 400);
});

await test("delete a project, live or archived (20 Dec): its sites are erased and the row goes; a stranger can't", async () => {
  const made = await makeProject(S, ROB, { name: "To go" });
  const [x, y, z] = [newPlaceId(), newPlaceId(), newPlaceId()];
  await putPlace(S, ROB, x, { version: 0, body: place(x, { tags: [made.id] }) });
  await putPlace(S, ROB, y, { version: 0, body: place(y, { tags: [made.id] }) });
  await putPlace(S, ROB, z, { version: 0, body: place(z, { tags: ["t_other001"] }) });
  assert.equal((await deleteProject(S, ANA, made.id)).status, 404, "a stranger can't");
  const out = await deleteProject(S, ROB, made.id);
  assert.equal(out.ok, true); assert.equal(out.places, 2);
  const left = (await listPlaces(db, ROB)).map((r) => r.id);
  assert.ok(!left.includes(x) && !left.includes(y) && left.includes(z), "its sites leave the list; another project's stay");
  assert.ok(!(await listProjects(db, ROB)).some((p) => p.id === made.id));
  assert.equal(await getPlace(S, ROB, x), null, "a deleted site can't be read");
  assert.equal(out.erased, 2);
  assert.ok(![...objects.keys()].some((k) => k.startsWith(`p/${x}/`) || k.startsWith(`p/${y}/`)), "nothing of its sites left in R2");
  assert.ok([...objects.keys()].some((k) => k.startsWith(`p/${z}/`)), "another project's site untouched");
  // An archived project goes the same way.
  const old = await makeProject(S, ROB, { name: "Old" });
  const w = newPlaceId();
  await putPlace(S, ROB, w, { version: 0, body: place(w, { tags: [old.id] }) });
  await changeProject(S, ROB, old.id, { archived: true });
  assert.equal((await deleteProject(S, ROB, old.id)).places, 1);
});

console.log(`${n} project store tests passed`);
