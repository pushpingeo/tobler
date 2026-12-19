// Accounts step 5 through MCP: a key on an account keeps its sites in the account (mcp/accountdesk.mjs), so a place
// made on the web is listed by list_places for the same account, and one made through MCP is on the web. The desk is
// copied in once. Compare-and-set holds across the two. D1 is node:sqlite, R2 and the engine are fakes; deskCall is
// the real one. node mcp/test/accountdesk.test.mjs (from the repo's root)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { deskCall, sha256hex } from "../desk.mjs";
import { accountDesk } from "../accountdesk.mjs";
import { putPlace, getPlace, listPlaces, newPlaceId } from "../../web/accounts/places.mjs";

const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync("web/accounts/schema.sql", "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
const objects = new Map();
const bucket = {
  get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null),
  head: async (k) => (objects.has(k) ? {} : null), put: async (k, v) => { objects.set(k, String(v)); }, delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
};
sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run("u_rob00001", "rob@example.com", "2026-12-17T00:00:00Z");
const ROB = "user:u_rob00001";
const S = { db, bucket, now: Date.parse("2026-12-18T07:00:00Z") };
const square = (x, y, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });

// The key's old desk, as tobler-runs held it before accounts: two sites and some candidates.
let oldDesk = { places: [
  { id: "m1-k0001", name: "Garvary", alias: "Area 1", feature: square(-4.1, 58.0), origin: { method: "words" }, status: "proposed", edits: [], desk_at: "2026-12-10T10:00:00.000Z" },
  { id: "m2-k0002", name: "Almondvale", alias: "Area 2", feature: square(-3.5, 55.9), origin: { method: "drawn" }, status: "accepted", edits: [], desk_at: "2026-12-11T10:00:00.000Z" },
], candidates: [{ id: "C7" }], next_candidate: 7, next_place: 2 };
const lines = [];
const key = { id: "rob", hash: await sha256hex("tk_rob_key_0123456789abcdef"), account: "u_rob00001", screens_per_day: 10, calls_per_day: 500 };
const desks = () => accountDesk(key, { db, bucket, now: () => S.now, oldDesk: { get: async () => JSON.parse(JSON.stringify(oldDesk)), put: async (d) => { oldDesk = d; } }, log: (l) => lines.push(l) });

// A fake engine: list_places lists the desk; make_place adds a site as the real one does (m<n>-… ids).
const engine = async (tool, args, desk) => {
  if (tool === "list_places") return { result: { places: desk.places.map((p) => ({ name: p.name })) }, desk };
  if (tool === "make_place") {
    desk.next_place = (desk.next_place || 0) + 1;
    desk.places.push({ id: `m${desk.next_place}-mcp${desk.next_place}x`, name: args.name, alias: `Area ${desk.next_place}`, feature: square(-3.6, 55.97), origin: { method: "words" }, status: "proposed", edits: [] });
    return { result: { place: { name: args.name } }, desk };
  }
  if (tool === "rename") { desk.places.find((p) => p.name === args.from).name = args.to; return { result: { ok: true }, desk }; }
  return { result: {}, desk };
};
const call = (name, args = {}) => { const d = desks(); return deskCall(name, args, key, { ...d, engine, count: async () => 1, ledger: {}, runs: {}, base: "https://beta.asktobler.com" }); };
const names = async () => JSON.parse((await call("list_places")).content[0].text).places.map((p) => p.name);

let n = 0;
const ok = (m) => { n++; console.log(`ok ${m}`); };

// The first call copies the old desk in, once, with a log line; the candidates stay on the key's own desk.
assert.deepEqual(await names(), ["Garvary", "Almondvale"]);
assert.deepEqual(lines, ["desk copied into account u_rob00001 for key rob: 2 places"]);
assert.deepEqual(oldDesk.places, [], "the key's own desk holds no places any more");
assert.equal(oldDesk.copied, true);
assert.deepEqual(oldDesk.candidates, [{ id: "C7" }]);
assert.deepEqual((await listPlaces(db, ROB)).map((r) => r.id).sort(), ["m1-k0001", "m2-k0002"]);
await names();
assert.equal(lines.length, 1, "copied once");
ok("a key's desk is copied into its account once, with a log line");

// A place made on the web is listed by list_places for the same account.
const web = newPlaceId();
assert.ok((await putPlace(S, ROB, web, { version: 0, body: { id: web, name: "Linlithgow Loch", feature: square(-3.6, 55.97), origin: { method: "drawn" }, status: "accepted" } })).ok);
assert.ok((await names()).includes("Linlithgow Loch"));
ok("a place made on the web is listed by list_places for the same account");

// A place made through MCP is in the account, for the web.
await call("make_place", { name: "Bathgate Hills" });
const made = (await listPlaces(db, ROB)).find((r) => r.name === "Bathgate Hills");
assert.ok(made, "kept in the account");
assert.equal((await getPlace(S, ROB, made.id)).body.origin.method, "words");
ok("a place made through MCP is kept in the account");

// Listing changes nothing, so nothing is written.
const before = sql.prepare("SELECT id, version FROM places ORDER BY id").all().map((r) => `${r.id}@${r.version}`).join();
await names();
assert.equal(sql.prepare("SELECT id, version FROM places ORDER BY id").all().map((r) => `${r.id}@${r.version}`).join(), before);
ok("a call that changes no place writes none");

// Compare-and-set across the web and MCP: the web saves between the desk's read and its write, and the desk loses.
{
  const d = desks();
  const desk = await d.loadDesk();
  const p = desk.places.find((x) => x.name === "Linlithgow Loch");
  assert.ok((await putPlace(S, ROB, web, { version: 1, body: { ...p, name: "Linlithgow Loch (edited on the web)" } })).ok);
  p.name = "Linlithgow Loch (renamed through MCP)";
  await assert.rejects(d.saveDesk(desk), /changed somewhere else/);
  assert.equal((await getPlace(S, ROB, web)).body.name, "Linlithgow Loch (edited on the web)", "the server's copy stands");
}
ok("compare-and-set refuses the desk's stale write");

// Nothing is deleted: a place the engine leaves off the desk stays in the account.
{
  const d = desks();
  const desk = await d.loadDesk();
  desk.places = desk.places.slice(1);
  await d.saveDesk(desk);
  assert.equal((await listPlaces(db, ROB)).length, 4);
}
ok("a place left off the desk stays in the account");

// The working set, step 6 (19 Dec): an archived place is off the desk, named only in `archived`; project names come
// with the desk for reading; neither is written back to the key's own desk, and archiving changes no version.
{
  sql.prepare("INSERT INTO projects (id, user_id, name, created_at) VALUES (?, ?, ?, ?)").run("t_loch01", "u_rob00001", "Loch walks", "2026-12-19T08:00:00Z");
  const loch = await getPlace(S, ROB, web);
  assert.ok((await putPlace(S, ROB, web, { version: loch.version, body: { ...loch.body, tags: ["t_loch01"], archived_at: "2026-12-19T09:00:00.000Z" } })).ok);
  const bh = (await listPlaces(db, ROB)).find((r) => r.name === "Bathgate Hills");
  const g = await getPlace(S, ROB, bh.id);
  assert.ok((await putPlace(S, ROB, bh.id, { version: g.version, body: { ...g.body, tags: ["t_loch01"] } })).ok);
  let seen = null;
  const d = desks();
  const r = await deskCall("list_places", {}, key, { ...d, engine: async (tool, a, desk) => { seen = desk; return { result: { places: desk.places.map((p) => ({ name: p.name })) }, desk }; }, count: async () => 1, ledger: {}, runs: {}, base: "" });
  const listed = JSON.parse(r.content[0].text).places.map((p) => p.name);
  assert.ok(!listed.includes("Linlithgow Loch (edited on the web)"), `the archived place is off the desk (${listed})`);
  assert.equal(listed.length, 3);
  assert.deepEqual(seen.archived, [{ name: "Linlithgow Loch (edited on the web)", tags: ["t_loch01"], archived_at: "2026-12-19T09:00:00.000Z" }]);
  assert.deepEqual(seen.projects, { t_loch01: "Loch walks" });
  assert.equal(seen.places.find((p) => p.name === "Bathgate Hills").tags[0], "t_loch01", "a place's tags reach the engine");
  assert.equal(oldDesk.archived, undefined, "archived names aren't kept on the key's desk");
  assert.equal(oldDesk.projects, undefined, "project names aren't kept on the key's desk");
  const versions = sql.prepare("SELECT id, version FROM places ORDER BY id").all().map((x) => `${x.id}@${x.version}`).join();
  await names();
  assert.equal(sql.prepare("SELECT id, version FROM places ORDER BY id").all().map((x) => `${x.id}@${x.version}`).join(), versions, "the archived place isn't written");
  // The desk is the newest 50 live places: an archived one never takes a live one's slot.
  const { deskPlaces } = await import("../../web/accounts/places.mjs");
  const dp = await deskPlaces(S, ROB, { limit: 3 });
  assert.equal(dp.places.length, 3, "three live places fill a desk of three");
  assert.ok(dp.places.every((p) => !p.archived_at));
}
ok("archived places are off the desk, named apart; project names come with it and aren't stored on the key");

console.log(`${n} account desk tests passed`);
