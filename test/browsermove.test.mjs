// Accounts step 6: the browser's projects moved into the account (js/browsermove.js), against the real place store
// (web/accounts/places.mjs) on an in-memory SQLite and a fake R2, through the page's own client (js/accountplaces.js).
// Rob's points (18 Dec ~08:00): moved items are marked, never deleted; a "no" is remembered per account; several
// projects; a secured place needs its own yes and secured screens stay; a place id the account already has; LOCAL.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { putPlace, getPlace, listPlaces, putRun, getRun, runHashOf } from "../web/accounts/places.mjs";
import { placeApi, createTracker } from "../js/accountplaces.js";
import { pending, toAsk, summarise, moveProject, markOffered, cleanMoved, runHash, LOCAL } from "../js/browsermove.js";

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
};
const S = { db, bucket };
const ROB = "user:u_rob00001", ANA = "user:u_ana00002";
for (const [id, email] of [["u_rob00001", "rob@example.com"], ["u_ana00002", "ana@example.com"]])
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(id, email, "2026-12-17T00:00:00Z");

// The page's client, with fetch answered by the store as the signed-in subject (what tobler-web's /places does).
function apiAs(subject) {
  return placeApi(async (path, opts = {}) => {
    const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    const [, id, sub, hash] = parts;
    const m = opts.method || "GET";
    let status = 200, body;
    if (parts.length === 2 && m === "GET") { body = await getPlace(S, subject, id); if (!body) { status = 404; body = { error: "no" }; } }
    else if (parts.length === 2 && m === "PUT") { const b = JSON.parse(opts.body); const o = await putPlace(S, subject, id, b); status = o.ok ? 200 : o.status; body = o; }
    else if (parts.length === 4 && sub === "runs" && m === "GET") { const t = await getRun(S, subject, id, hash); if (t == null) { status = 404; body = {}; } else body = JSON.parse(t); }
    else if (parts.length === 3 && sub === "runs") { const o = await putRun(S, subject, id, opts.body); status = o.ok ? 200 : o.status; body = o; }
    else { status = 404; body = {}; }
    return { status, json: async () => body };
  });
}

let u = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++u).padStart(12, "0")}`;
const square = (x = -3.6, y = 55.97, d = 0.01) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] } });
const place = (name, alias, extra = {}) => ({ id: uuid(), name, alias, feature: square(-3.6 + u / 100), status: "accepted", origin: { method: "drawn" }, edits: [], ...extra });
const run = (p, extra = {}) => ({ tobler_run: { place_id: p.id, site: { name: p.name } }, findings: [], ...extra });
const securedOrigin = { method: "service", features: [{ label: "Site 7" }], service: { url: "https://services.arcgis.com/SECRETORG/arcgis/rest/services/S/FeatureServer/0", host: "services.arcgis.com", layer: "Sites", secured: true, licence: "your own or your organisation's data" } };
const project = (id, name, ps, rs = []) => ({ id, name, created_at: "2026-12-10T10:00:00Z", updated_at: "2026-12-10T11:00:00Z", places: ps, runs: rs, counts: {} });
const AT = "2026-12-18T08:30:00.000Z";
const deps = (subject, extra = {}) => ({ api: apiAs(subject), tracker: createTracker(), now: AT, account: subject, ...extra });

await test("which projects are offered: work in it, not LOCAL, not moved; a 'no' isn't asked again but stays pending", async () => {
  const a = project("p-a", "Loch", [place("Loch", "Area 1")]);
  const empty = project("p-e", "Empty", []);
  const local = project(LOCAL, "Kept in this browser while signed in", [place("Org", "Area 9")]);
  const moved = { ...project("p-m", "Old", [place("Old", "Area 2")]), moved: { at: AT } };
  const said = markOffered(project("p-s", "Said no", [place("No", "Area 3")]), ROB, "no", AT);
  const all = [a, empty, local, moved, said];
  assert.deepEqual(pending(all).map((p) => p.id), ["p-a", "p-s"]);
  assert.deepEqual(toAsk(all, ROB).map((p) => p.id), ["p-a"], "a 'no' from this account isn't asked again");
  assert.deepEqual(toAsk(all, ANA).map((p) => p.id), ["p-a", "p-s"], "another account on this browser is asked");
  assert.equal(said.places.length, 1, "a 'no' changes nothing but the mark");
});

await test("a project moves: places with their outline as made, screens as full records, the project as a tag; marked, not deleted", async () => {
  const p1 = place("Loch", "Area 1"), p2 = place("Peel", "Area 2");
  const r1 = run(p1);
  const pr = project("p-1", "Linlithgow", [p1, p2], [r1]);
  const out = await moveProject(pr, deps(ROB));
  assert.deepEqual(out.moved, ["Loch", "Peel"]);
  assert.equal(out.runsMoved, 1);
  const got = await getPlace(S, ROB, p1.id);
  assert.deepEqual(got.body.feature.geometry, p1.feature.geometry, "outline as made");
  // The project is a tag on its places: by id since 19 Dec, the account's project of that name (made on the way in).
  const [proj] = sql.prepare("SELECT id FROM projects WHERE user_id = 'u_rob00001' AND name = 'Linlithgow'").all();
  assert.ok(proj, "a project named Linlithgow");
  assert.deepEqual(got.body.tags, [proj.id], "the project is a tag on its places");
  assert.deepEqual((await getPlace(S, ROB, p2.id)).body.tags, [proj.id], "the same project for both");
  assert.equal(got.body.runs.length, 1);
  assert.equal(JSON.parse(objects.get(`p/${p1.id}/runs/${got.body.runs[0]}.json`)).tobler_run.place_id, p1.id, "the screen kept whole, still pointing at its place");
  // Marked, nothing deleted.
  assert.equal(out.project.places.length, 2);
  assert.equal(out.project.runs.length, 1);
  assert.ok(out.project.places.every((p) => p.moved_at === AT && p.moved_to === "account"));
  assert.equal(out.project.moved.at, AT);
  assert.equal(out.project.offered[ROB].answer, "yes");
  assert.deepEqual(pending([out.project]), [], "a moved project is never offered again");
});

await test("a short name the account already uses takes the next free number, across several projects", async () => {
  const aliases = new Set(["Area 1", "Area 2"]);
  const a = place("A", "Area 1"), b = place("B", "Area 1"), c = place("C", "Point 1");
  await moveProject(project("p-2", "One", [a]), deps(ROB, { aliasesInUse: aliases }));
  await moveProject(project("p-3", "Two", [b, c]), deps(ROB, { aliasesInUse: aliases }));
  assert.equal((await getPlace(S, ROB, a.id)).body.alias, "Area 3");
  assert.equal((await getPlace(S, ROB, b.id)).body.alias, "Area 4");
  assert.equal((await getPlace(S, ROB, c.id)).body.alias, "Point 1");
});

await test("a secured place moves only with its own yes, without the service's address; secured screens stay", async () => {
  const s1 = place("Org site", "Area 5", { origin: securedOrigin });
  const s2 = place("Org two", "Area 6", { origin: securedOrigin });
  const open = place("Open", "Area 7");
  const securedRun = run(open, { findings: [{ source: { secured: true } }] });
  const s1run = run(s1);
  const pr = project("p-4", "Mixed", [s1, s2, open], [securedRun, s1run, run(open)]);
  assert.deepEqual(summarise(pr).secured.map((x) => x.name), ["Org site", "Org two"]);
  const out = await moveProject(pr, deps(ROB, { yesSecured: new Set([s1.id]) }));
  const kept = await getPlace(S, ROB, s1.id);
  assert.ok(kept && kept.body.origin.service.kept_yes_at === AT && kept.body.origin.service.layer === "Sites");
  assert.ok(!JSON.stringify(kept.body).includes("SECRETORG") && !JSON.stringify(kept.body).includes("services.arcgis.com"), "never the address or host");
  assert.equal(await getPlace(S, ROB, s2.id), null, "no yes: not in the account");
  assert.deepEqual(out.local.places.map((p) => p.name), ["Org two"], "it goes to the signed-in page's browser store");
  assert.ok(out.local.runs.includes(securedRun), "a screen that read a secured layer stays in the browser");
  assert.equal((await getPlace(S, ROB, open.id)).body.runs.length, 1, "the open place's other screen moved");
  assert.ok(out.project.moved, "everything is accounted for: moved or kept in this browser's own store");
  assert.ok(!JSON.stringify([...objects.values()]).includes("SECRETORG"), "nothing in R2 holds the service's address");
});

await test("a place id the account already has: same site means a move cut short (screens added); different stays", async () => {
  const same = place("Same", "Area 8"), diff = place("Diff", "Area 9");
  // A move cut short: Same was saved, without its screen; Diff's id holds another site in the account.
  assert.ok((await putPlace(S, ROB, same.id, { version: 0, body: { ...same, runs: [] } })).ok);
  assert.ok((await putPlace(S, ROB, diff.id, { version: 0, body: { ...diff, name: "Something else" } })).ok);
  const pr = project("p-5", "Again", [same, diff], [run(same)]);
  const out = await moveProject(pr, deps(ROB));
  assert.equal((await getPlace(S, ROB, same.id)).body.runs.length, 1, "the missing screen was added");
  assert.equal((await getPlace(S, ROB, diff.id)).body.name, "Something else", "the account's site isn't overwritten");
  assert.deepEqual(out.stayed.map((s) => s.name), ["Diff"]);
  assert.ok(!out.project.moved && out.project.partly_moved, "partly moved: what's left is still offered");
  assert.equal(out.project.places.find((p) => p.id === diff.id).moved_at, undefined);
  assert.deepEqual(summarise(out.project).sites, 1, "only the place that stayed is offered next time");
  // Another account's place with the same id: refused by the store, stays here.
  const anas = place("Ana's", "Area 1");
  assert.ok((await putPlace(S, ANA, anas.id, { version: 0, body: anas })).ok);
  const out2 = await moveProject(project("p-6", "Clash", [{ ...anas, name: "Mine" }]), deps(ROB));
  assert.deepEqual(out2.stayed.map((s) => s.name), ["Mine"]);
  assert.equal((await getPlace(S, ANA, anas.id)).body.name, "Ana's", "the other account's place is untouched");
  assert.equal((await listPlaces(db, ROB)).some((r) => r.id === anas.id), false);
});

await test("step 7: a moved copy leaves the browser only once the account holds the place and every screen", async () => {
  const api = apiAs(ROB);
  const sq = (x) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, 55], [x + 0.01, 55], [x + 0.01, 55.01], [x, 55.01], [x, 55]]] } });
  const mk = (id, name, x) => ({ id, name, feature: sq(x), status: "accepted", origin: { method: "drawn" } });
  const ids = ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002", "10000000-0000-4000-8000-000000000003"];
  const runA = { tobler_run: { place_id: ids[0], n: 1 } }, runB = { tobler_run: { place_id: ids[1], n: 1 } };
  const pr = { id: "p-clean", name: "Clean", places: [mk(ids[0], "A", -3), mk(ids[1], "B", -3.1), mk(ids[2], "C", -3.2)], runs: [runA, runB], counts: {} };
  // The page's fingerprint is the server's.
  assert.equal(await runHash(runA), await runHashOf(JSON.stringify(runA)));
  const moved = await moveProject({ ...pr, places: pr.places.slice(0, 2) }, { api, tracker: createTracker(), now: "2026-12-18T11:00:00Z", account: ROB });
  // C wasn't moved (it was added later); B's screen goes missing from the account (as a restore cut short might do).
  const marked = { ...moved.project, places: [...moved.project.places, mk(ids[2], "C", -3.2)], runs: [runA, runB] };
  const b = await getPlace(S, ROB, ids[1]);
  assert.ok((await putPlace(S, ROB, ids[1], { version: b.version, body: { ...b.body, runs: [] } })).ok);
  let plan = await cleanMoved([marked], { api, account: ROB });
  assert.equal(plan[0].action, "put");
  assert.deepEqual(plan[0].project.places.map((p) => p.name), ["B", "C"], "A goes; B (a screen not in the account) and C (not moved) stay");
  assert.deepEqual(plan[0].project.runs, [runB]);
  assert.deepEqual(plan[0].kept, [{ name: "B", why: "a screen isn't in the account" }]);
  assert.ok(plan[0].project.moved || plan[0].project.partly_moved, "B is still marked, so the project stays marked");
  // Another account can't clear it, and nothing is read for it.
  assert.deepEqual(await cleanMoved([marked], { api: apiAs(ANA), account: ANA }), []);
  // Once B's screen is back, B goes too; C is left as an ordinary project.
  const b2 = await getPlace(S, ROB, ids[1]);
  assert.ok((await putPlace(S, ROB, ids[1], { version: b2.version, body: { ...b2.body, runs: [await runHash(runB)] } })).ok);
  plan = await cleanMoved([plan[0].project], { api, account: ROB });
  assert.equal(plan[0].action, "put");
  assert.deepEqual(plan[0].project.places.map((p) => p.name), ["C"]);
  assert.ok(!plan[0].project.moved && !plan[0].project.partly_moved, "nothing marked is left: an ordinary project again");
  // A project whose every place is confirmed is deleted; a place the account doesn't hold stays.
  const whole = { ...marked, places: marked.places.slice(0, 1), runs: [runA] };
  assert.equal((await cleanMoved([whole], { api, account: ROB }))[0].action, "delete");
  const ghost = { ...whole, places: [{ ...mk("10000000-0000-4000-8000-0000000000ff", "Ghost", -4), moved_at: "x", moved_to: "account" }], runs: [] };
  assert.equal((await cleanMoved([ghost], { api, account: ROB }))[0].action, "keep");
  // Moved to this browser's signed-in store: goes only when LOCAL has an identical copy.
  const toLocal = { ...whole, places: [{ ...mk(ids[2], "C", -3.2), moved_at: "x", moved_to: "browser" }], runs: [] };
  assert.equal((await cleanMoved([toLocal], { api, account: ROB, local: { places: [] } }))[0].action, "keep");
  assert.equal((await cleanMoved([toLocal], { api, account: ROB, local: { id: LOCAL, places: [mk(ids[2], "C", -3.2)], runs: [] } }))[0].action, "delete");
});

console.log(`${n} tests passed`);
