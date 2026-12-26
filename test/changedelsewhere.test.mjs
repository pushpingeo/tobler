// A site changed on two devices (F161, 26 Dec): the join (js/sitejoin.js) and the page's tracker (js/accountplaces.js),
// against the real place store (web/accounts/places.mjs) on an in-memory SQLite and a fake R2.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { putPlace, getPlace, putRun, BODY_KEYS } from "../web/accounts/places.mjs";
import { deletePlace, restorePlace, deletedForOwner } from "../web/accounts/erase.mjs";
import { placeApi, createTracker } from "../js/accountplaces.js";
import { joinSite, itselfPrint, ITSELF, FILED, NOT_THE_PAGES } from "../js/sitejoin.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const sql = new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
const objects = new Map();
const bucket = { get: async (k) => (objects.has(k) ? { text: async () => objects.get(k), json: async () => JSON.parse(objects.get(k)) } : null), head: async (k) => (objects.has(k) ? {} : null),
  put: async (k, v) => { objects.set(k, String(v)); }, delete: async (k) => { for (const x of [].concat(k)) objects.delete(x); },
  list: async ({ prefix = "" } = {}) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) };
const S = { db, bucket }, ANA = "user:u_ana00001", BEN = "user:u_ben00002";
for (const s of [ANA, BEN]) sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(s.slice(5), `${s.slice(5)}@example.com`, "2026-12-17T00:00:00Z");
let puts = 0, before = null; // before: run once, just before the next write reaches the store (another device getting in first)
const api = placeApi(async (path, opts = {}) => {
  const [, id, sub] = path.split("/").filter(Boolean), m = opts.method || "GET";
  let status = 200, body;
  if (m === "GET") { body = await getPlace(S, ANA, id); if (!body) { status = (await deletedForOwner(db, ANA, id)) ? 410 : 404; body = {}; } }
  else if (sub === "runs") { body = await putRun(S, ANA, id, opts.body); status = body.ok ? 200 : body.status; }
  else { puts++; if (before) { const f = before; before = null; await f(); } body = await putPlace(S, ANA, id, JSON.parse(opts.body)); status = body.ok ? 200 : body.status; }
  return { status, json: async () => body };
});
const H = (c) => c.repeat(22);
let u = 0;
const square = (x) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, 55], [x + 0.01, 55], [x + 0.01, 55.01], [x, 55]]] } });
const site = (extra = {}) => ({ id: `00000000-0000-4000-8000-${String(++u).padStart(12, "0")}`, name: "North", alias: "Area 1", kind: "Area", feature: square(-3), status: "accepted", origin: { method: "drawn" }, edits: [], runs: [], ...extra });
/** A site in the account, opened on `k` devices: each has a tracker that has loaded it. */
async function opened(k = 1, extra = {}) {
  const b = site(extra);
  await putPlace(S, ANA, b.id, { version: 0, body: b });
  const got = await getPlace(S, ANA, b.id);
  return { b, id: b.id, now: async () => (await getPlace(S, ANA, b.id))?.body, T: Array.from({ length: k }, () => { const T = createTracker(); T.loaded(b.id, got.version, got.body); T.baseline(b.id, b); return T; }) };
}
const join = (page, was, held, base = was) => joinSite({ page, was, held, agreed: itselfPrint(base) });

await test("the join: the site itself goes whole to whichever side changed it, and is a clash only when both did", () => {
  const b = site();
  const [mine, theirs] = [{ ...b, name: "Mine" }, { ...b, feature: square(-2) }];
  assert.deepEqual(join(b, b, b), { body: null, clash: false, behind: false }, "nothing changed: nothing to send");
  assert.equal(join(mine, b, b).body.name, "Mine");
  assert.deepEqual(join(b, b, theirs), { body: null, clash: false, behind: true });
  const c = join({ ...mine, runs: [H("a")] }, b, theirs);
  assert.ok(c.clash && !c.behind && c.body.name === "North" && c.body.runs[0] === H("a"), "the account's site, with the analysis");
  assert.deepEqual(c.body.feature, theirs.feature, "never a name from one and an outline from the other");
  assert.deepEqual(join(mine, b, mine), { body: null, clash: false, behind: false }, "the same change on both");
});

await test("the join: what's filed with a site is joined, never asked about", () => {
  const b = site({ runs: [H("a"), H("b")], runs_archived: [H("a")], layers: [{ atlas_id: "l1" }], tags: ["t_old1"] });
  const theirs = { ...b, runs: [H("a"), H("b"), H("c")], runs_archived: [H("a"), H("b")], layers: [{ atlas_id: "l1" }, { atlas_id: "l2" }], tags: ["t_new1"] };
  let j = join({ ...b, runs: [...b.runs, H("d")], runs_archived: undefined, layers: [{ atlas_id: "l1", removed_at: "x" }] }, b, theirs);
  assert.ok(!j.clash && !j.behind);
  assert.deepEqual([...j.body.runs].sort(), ["a", "b", "c", "d"].map(H), "analyses only grow");
  assert.deepEqual(j.body.runs_archived, [H("b")], "restored here, archived there: both stand");
  assert.deepEqual(j.body.layers, [{ atlas_id: "l1", removed_at: "x" }, { atlas_id: "l2" }]);
  assert.deepEqual(j.body.tags, ["t_new1"]);
  assert.deepEqual(join({ ...b, tags: ["t_mine"] }, b, b).body.tags, ["t_mine"]);
  assert.equal(join(b, b, { ...b, archived_at: "2026-12-26T00:00:00Z", runs: [...b.runs, H("c")] }).body, null, "archived there stays archived");
  const p = site({ status: "proposed" });
  assert.equal(join({ ...p, name: "Mine" }, p, { ...p, status: "accepted" }).body.status, "accepted");
  assert.ok(!join({ ...p, status: "accepted" }, p, { ...p, name: "Theirs" }).clash, "accepting by running an analysis asks nothing");
  assert.equal(join({ ...b, screened_at: "2026-12-26T01:00:00Z" }, b, { ...b, screened_at: "2026-12-26T02:00:00Z" }).body, null, "the later analysis");
});

await test("every field the account keeps has a rule in the join; a note is part of the site itself", () => {
  assert.deepEqual([...BODY_KEYS].sort(), [...ITSELF, ...FILED, ...NOT_THE_PAGES].sort(), "a new field on a site: say in js/sitejoin.js how it's joined");
  const b = site(), note = { text: "ECU1", at: "2026-12-26T08:00:00Z" };
  assert.deepEqual(join({ ...b, note }, b, { ...b, runs: [H("a")] }).body.note, note, "a note here, an analysis there: both stand");
  assert.deepEqual(join({ ...b, runs: [H("a")] }, b, { ...b, note }).body.note, note);
  assert.ok(join({ ...b, note }, b, { ...b, name: "Theirs" }).clash, "a note here and a rename there is asked about, never dropped");
});

await test("an analysis of a site renamed, or reshaped, elsewhere is kept, and theirs stands", async () => {
  for (const change of [{ name: "North field" }, { feature: square(-2) }]) {
    const { b, id, now, T: [A, B] } = await opened(2);
    assert.ok((await A.save(api, id, { ...b, ...change })).saved);
    const out = await B.save(api, id, { ...b, runs: [H("a")] });
    assert.ok(out.saved && out.behind && !out.clash);
    const body = await now();
    assert.deepEqual(body.runs, [H("a")]);
    for (const k of Object.keys(change)) assert.deepEqual(body[k], change[k]);
    const calls = puts;
    assert.ok((await B.save(api, id, { ...b, runs: [H("a")] })).behind && puts === calls, "said again, with nothing sent");
    // A change to the site here now is a clash, not an overwrite.
    const c = await B.save(api, id, { ...b, name: "Mine", runs: [H("a")] });
    assert.ok(c.clash && (await now()).name !== "Mine");
  }
});

await test("an analysis on each: both kept, whichever saves next", async () => {
  const { b, id, now, T: [A, B] } = await opened(2);
  await A.save(api, id, { ...b, runs: [H("a")] });
  assert.deepEqual(await B.save(api, id, { ...b, runs: [H("b")] }), { saved: true, version: 3 });
  await A.save(api, id, { ...b, name: "North a", runs: [H("a")] });
  const body = await now();
  assert.ok(body.name === "North a" && body.runs.length === 2, "a rename by a page that never saw b's analysis doesn't drop it");
  assert.deepEqual([...A.lastRuns(id)].sort(), [H("a"), H("b")]);
});

await test("a clash: the account's stands till it's answered; the page's is saved over the version shown and no other", async () => {
  const { b, id, now, T: [A, B] } = await opened(2);
  await A.save(api, id, { ...b, name: "Theirs" });
  const mine = { ...b, name: "Mine", runs: [H("a")] };
  assert.equal((await B.save(api, id, mine)).theirs.name, "Theirs");
  assert.ok((await B.save(api, id, { ...mine, runs: [H("a"), H("b")] })).clash, "a later analysis is kept, and it's still a clash");
  assert.ok((await now()).name === "Theirs" && (await now()).runs.length === 2);
  // Changed there again between the question and the answer: asked again.
  await A.save(api, id, { ...b, name: "Theirs again" });
  B.settle(id);
  const again = await B.save(api, id, mine);
  assert.ok(again.clash && again.theirs.name === "Theirs again" && (await now()).name === "Theirs again");
  B.settle(id);
  assert.ok((await B.save(api, id, mine)).saved);
  assert.ok((await now()).name === "Mine" && (await now()).runs.length === 2);
  assert.deepEqual(await B.save(api, id, mine), { unchanged: true });
});

await test("a third device gets in between the read and the write: joined to that one too, and only one save flies", async () => {
  const { b, id, now, T: [A, B, C] } = await opened(3);
  await A.save(api, id, { ...b, runs: [H("a")] });
  let again = 0;
  before = async function other() { if (again++ < 2) { await C.save(api, id, { ...b, runs: [H("c"), H(String(again))] }); before = other; } };
  const going = B.save(api, id, { ...b, runs: [H("b")] });
  assert.ok(B.flying(id));
  assert.ok((await going).saved && !B.flying(id));
  before = null;
  for (const h of ["a", "b", "c"].map(H)) assert.ok((await now()).runs.includes(h), h);
});

await test("deleted elsewhere: said, never sent as new; nor is a site this account can't see", async () => {
  const { b, id, now, T: [B] } = await opened(1);
  await deletePlace({ db, places: bucket }, ANA, id, {});
  assert.deepEqual(await B.save(api, id, { ...b, runs: [H("a")] }), { gone: true });
  assert.deepEqual(await createTracker().save(api, id, b), { gone: true }, "a page that never knew its version, too");
  assert.equal(await now(), undefined);
  assert.equal(await B.gone(api, id), true);
  await restorePlace({ db }, ANA, id); // put back there: the page carries on
  assert.ok((await B.save(api, id, { ...b, runs: [H("a")] })).saved && (await now()).runs.length === 1);
  await deletePlace({ db, places: bucket }, ANA, id, { erase: true });
  assert.deepEqual(await B.save(api, id, { ...b, name: "Mine" }), { gone: true }, "erased for good");
  const theirs = site();
  await putPlace(S, BEN, theirs.id, { version: 0, body: theirs });
  const out = await createTracker().save(api, theirs.id, { ...theirs, name: "Mine" });
  assert.ok(out.refused && !out.gone && (await getPlace(S, BEN, theirs.id)).body.name === "North");
});

await test("a secured site: the address the account strips isn't a change anyone made", async () => {
  const service = { url: "https://x/SECRET", layer: "Sites", secured: true, kept_yes_at: "2026-12-26T00:00:00Z" };
  const b = site({ origin: { method: "service", service } });
  const [A, B] = [createTracker(), createTracker()];
  assert.ok((await B.save(api, b.id, b)).saved);
  const got = await getPlace(S, ANA, b.id);
  A.loaded(b.id, got.version, got.body);
  await A.save(api, b.id, { ...got.body, runs: [H("a")] });
  const out = await B.save(api, b.id, { ...b, name: "Mine" });
  assert.ok(out.saved && !out.clash && !out.behind);
  const body = (await getPlace(S, ANA, b.id)).body;
  assert.ok(body.name === "Mine" && body.runs.length === 1 && !JSON.stringify(body).includes("SECRET"));
});
console.log(`${n} changed-elsewhere tests passed`);
