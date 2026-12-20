// Accounts step 6: the browser's projects moved into the account (js/browsermove.js), against the real place store
// (web/accounts/places.mjs) on an in-memory SQLite and a fake R2, through the page's own client (js/accountplaces.js).
// Rob's points (18 Dec ~08:00): moved items are marked, never deleted; a "no" is remembered per account; several
// projects; a secured place needs its own yes and secured screens stay; a place id the account already has; LOCAL.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { putPlace, getPlace, listPlaces, putRun, getRun, runHashOf } from "../web/accounts/places.mjs";
import { placeApi, createTracker } from "../js/accountplaces.js";
import { pending, toAsk, summarise, moveProject, markOffered, cleanMoved, runHash, LOCAL, planProjects, ensureProject, projectTag, secondName, withoutMovedCopy } from "../js/browsermove.js";
import { deletePlace, deletedForOwner } from "../web/accounts/erase.mjs";
import { makeProject, listProjects, changeProject } from "../web/accounts/projects.mjs";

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
    if (parts.length === 2 && m === "GET") { body = await getPlace(S, subject, id); if (!body) { status = (await deletedForOwner(db, subject, id)) ? 410 : 404; body = { error: "no" }; } }
    else if (parts.length === 2 && m === "PUT") { const b = JSON.parse(opts.body); const o = await putPlace(S, subject, id, b); status = o.ok ? 200 : o.status; body = o; }
    else if (parts.length === 4 && sub === "runs" && m === "GET") { const t = await getRun(S, subject, id, hash); if (t == null) { status = 404; body = {}; } else body = JSON.parse(t); }
    else if (parts.length === 3 && sub === "runs") { const o = await putRun(S, subject, id, opts.body); status = o.ok ? 200 : o.status; body = o; }
    else if (parts[0] === "projects" && parts.length === 1 && m === "GET") body = { projects: await listProjects(db, subject) };
    else if (parts[0] === "projects" && parts.length === 1 && m === "POST") { const b = JSON.parse(opts.body); const o = await makeProject(S, subject, b); status = o.ok ? 200 : o.status; body = o; }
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

// ---- working set, step 7 (19 Dec): project names as rows, archived state as it is, the same-name question ----------
const ED = "user:u_ed000003";
sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run("u_ed000003", "ed@example.com", "2026-12-17T00:00:00Z");
const accountProjects = async (s) => (await apiAs(s).projects()).body.projects;

await test("step 7: a browser project becomes a projects row by its own id; a move cut short finds it again", async () => {
  assert.equal(projectTag({ id: "p-mk3abc-a1b2c" }), "t_mk3abc-a1b2c");
  assert.equal(secondName("Garvary", ["Garvary"]), "Garvary (2)");
  assert.equal(secondName("Garvary", ["garvary", "Garvary (2)"]), "Garvary (3)");
  const a = place("North", "Area 1"), b = place("South", "Area 2");
  const pr = { ...project("p-w7aaa-11111", "Winchburgh", [a, b], [run(a)]), named: true };
  let plans = planProjects([pr], await accountProjects(ED));
  const plan = plans.get(pr.id);
  assert.deepEqual({ tag: plan.tag, name: plan.name, existed: plan.existed, clash: plan.clash }, { tag: "t_w7aaa-11111", name: "Winchburgh", existed: false, clash: undefined });
  const into = await ensureProject(plan, { api: apiAs(ED) });
  assert.equal(into.id, "t_w7aaa-11111");
  // Cut short after the first place: the second try plans the same row, asks nothing and doesn't make another.
  await moveProject({ ...pr, places: [a] }, deps(ED, { projectId: into.id }));
  plans = planProjects([pr], await accountProjects(ED));
  assert.equal(plans.get(pr.id).existed, true);
  assert.equal(plans.get(pr.id).clash, undefined, "its own project is never a clash");
  const again = await ensureProject(plans.get(pr.id), { api: apiAs(ED) });
  const out = await moveProject(pr, deps(ED, { projectId: again.id }));
  assert.deepEqual(out.moved, ["North", "South"]);
  const rows = (await accountProjects(ED)).filter((x) => x.name === "Winchburgh");
  assert.equal(rows.length, 1, "one project, not two");
  for (const p of [a, b]) assert.deepEqual((await getPlace(S, ED, p.id)).body.tags, ["t_w7aaa-11111"]);
  assert.deepEqual(out.openable.sort(), [a.id, b.id].sort(), "live sites join the working set");
});

await test("step 7: archived sites and screens move as they are; an archived project moves archived and Restore brings it back", async () => {
  const T = "2026-12-15T09:00:00.000Z";
  const live = place("Kept open", "Area 3"), gone = place("Put by", "Area 4", { archived_at: "2026-12-14T08:00:00.000Z" });
  const r1 = run(live, { n: 1 }), r2 = run(live, { n: 2 });
  const h2 = await runHash(r2);
  const pr = project("p-arch1-aaaaa", "Old works", [{ ...live, runs_archived: [h2] }, gone], [r1, r2]);
  const sum = summarise(pr);
  assert.equal(sum.archived, 1);
  const into = await ensureProject(planProjects([pr], await accountProjects(ED)).get(pr.id), { api: apiAs(ED) });
  const out = await moveProject(pr, deps(ED, { projectId: into.id }));
  assert.deepEqual(out.openable, [live.id], "the archived site isn't opened");
  const L = (await getPlace(S, ED, live.id)).body, G = (await getPlace(S, ED, gone.id)).body;
  assert.deepEqual(L.runs_archived, [h2], "an archived screen stays archived");
  assert.ok(L.runs.includes(h2) && L.runs.length === 2, "and is still in the account");
  assert.equal(G.archived_at, "2026-12-14T08:00:00.000Z");
  const [row] = (await listPlaces(db, ED)).filter((r) => r.id === live.id);
  assert.equal((typeof row.brief === "string" ? JSON.parse(row.brief) : row.brief).screens, 1, "the library counts live screens only");
  // A whole archived project, sites carrying its time (as js/library.js archiveSites leaves them).
  const s1 = place("Pond", "Area 5", { archived_at: T }), s2 = place("Ditch", "Area 6", { archived_at: "2026-12-01T00:00:00.000Z" });
  const ap = { ...project("p-arch2-bbbbb", "Closed job", [s1, s2]), named: true, archived_at: T };
  assert.equal(summarise(ap).project_archived, true);
  const plan = planProjects([ap], await accountProjects(ED)).get(ap.id);
  assert.equal(plan.archived_at, T);
  const got = await ensureProject(plan, { api: apiAs(ED) });
  await moveProject(ap, deps(ED, { projectId: got.id }));
  const pj = (await accountProjects(ED)).find((x) => x.id === got.id);
  assert.equal(pj.archived_at, T, "the project arrives archived, with its own time");
  const r = await changeProject(S, ED, got.id, { archived: false });
  assert.ok(r.ok);
  assert.equal((await getPlace(S, ED, s1.id)).body.archived_at, undefined, "Restore brings back the sites archived with it");
  assert.equal((await getPlace(S, ED, s2.id)).body.archived_at, "2026-12-01T00:00:00.000Z", "one archived on its own stays archived");
  // A time ahead of now is refused.
  assert.equal((await makeProject(S, ED, { name: "Future", archived_at: "2999-01-01T00:00:00Z" })).status, 400);
});

await test("step 7: cleanMoved counts archived screens as in the account", async () => {
  const p = place("Archived screens", "Area 7");
  const ra = run(p, { n: 1 }), rb = run(p, { n: 2 });
  const pr = project("p-arch3-ccccc", "Screens", [{ ...p, runs_archived: [await runHash(ra), await runHash(rb)] }], [ra, rb]);
  const into = await ensureProject(planProjects([pr], await accountProjects(ED)).get(pr.id), { api: apiAs(ED) });
  const out = await moveProject(pr, deps(ED, { projectId: into.id }));
  const plan = await cleanMoved([out.project], { api: apiAs(ED), account: ED });
  assert.equal(plan[0].action, "delete", "both archived screens are held, so the browser copy can go");
});

await test("step 7: a named project whose name a live account project has is asked; merge or a second (2)", async () => {
  assert.ok((await makeProject(S, ED, { name: "Garvary" })).ok);
  assert.ok((await makeProject(S, ED, { name: "Philpstoun", archived_at: "2026-12-10T00:00:00Z" })).ok);
  const g = place("Turbine field", "Area 8"), h = place("Track", "Area 9");
  const named = { ...project("p-garv1-ddddd", " garvary ", [g]), named: true };
  const unnamed = { ...project("p-garv2-eeeee", "Garvary", [h]) }; // its name is only its first site's: never asked
  const archivedOne = { ...project("p-garv3-fffff", "Garvary", [place("Old", "Area 10", { archived_at: AT })]), named: true, archived_at: AT };
  const philp = { ...project("p-phil1-ggggg", "Philpstoun", [place("P", "Area 11")]), named: true };
  const plans = planProjects([named, unnamed, archivedOne, philp], await accountProjects(ED));
  const live = (await accountProjects(ED)).find((x) => x.name === "Garvary");
  assert.deepEqual(plans.get(named.id).clash, { id: live.id, name: "Garvary" }, "case and spacing ignored");
  assert.equal(plans.get(named.id).name, "garvary (2)", "their own spelling, numbered");
  assert.equal(plans.get(unnamed.id).clash, undefined, "a default name isn't asked");
  assert.equal(plans.get(unnamed.id).name, "Garvary (3)", "names stay told apart");
  assert.equal(plans.get(archivedOne.id).clash, undefined, "an archived browser project isn't put into a live one");
  assert.equal(plans.get(philp.id).clash, undefined, "an archived account project never matches");
  assert.equal(plans.get(philp.id).name, "Philpstoun (2)");
  // Merge: into the account's Garvary; no new row.
  const m = await ensureProject(plans.get(named.id), { api: apiAs(ED), merge: true });
  assert.equal(m.id, live.id);
  await moveProject(named, deps(ED, { projectId: m.id }));
  assert.deepEqual((await getPlace(S, ED, g.id)).body.tags, [live.id]);
  // A second: its own row, "Garvary (3)" for the unnamed one.
  const sec = await ensureProject(plans.get(unnamed.id), { api: apiAs(ED) });
  await moveProject(unnamed, deps(ED, { projectId: sec.id }));
  const names = (await accountProjects(ED)).map((x) => x.name).sort();
  assert.deepEqual(names.filter((x) => x.startsWith("Garvary")), ["Garvary", "Garvary (3)"]);
  // Another account already holding the browser id's tag: a fresh id, not a shared project.
  assert.ok((await makeProject(S, ANA, { name: "Ana's", id: "t_shared-hhhhh" })).ok);
  const clashId = await ensureProject({ tag: "t_shared-hhhhh", name: "Mine", existed: false }, { api: apiAs(ED) });
  assert.ok(clashId.id && clashId.id !== "t_shared-hhhhh");
});

await test("a site deleted from the account (20 Dec): its moved copy here is dropped, on the next load (410) or at once", async () => {
  const api = apiAs(ROB);
  const ids = ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002"];
  const sq = (x) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, 55], [x + 0.01, 55], [x + 0.01, 55.01], [x, 55.01], [x, 55]]] } });
  const mk = (id, name, x) => ({ id, name, feature: sq(x), status: "accepted", origin: { method: "drawn" } });
  const runA = { tobler_run: { place_id: ids[0], n: 1 } };
  const pr = { id: "p-gone", name: "Gone", places: [mk(ids[0], "A", -2), mk(ids[1], "B", -2.1)], runs: [runA], counts: {} };
  const moved = await moveProject(pr, { api, tracker: createTracker(), now: "2026-12-20T09:00:00Z", account: ROB });
  // Deleted for good from the account, then a second B screen goes missing so B stays.
  assert.ok((await deletePlace({ db, places: { ...bucket, list: async ({ prefix }) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) }, runs: null, now: Date.now() }, ROB, ids[0], { erase: true })).ok);
  assert.equal((await api.get(ids[0])).status, 410);
  const plan = await cleanMoved([moved.project], { api, account: ROB });
  // A (deleted: 410) and B (confirmed) both leave, so the whole record goes.
  assert.equal(plan[0].action, "delete");
  assert.equal(plan[0].cleared, 2);
  // At once, in the browser that deleted it.
  const next = withoutMovedCopy(moved.project, ids[0]);
  assert.deepEqual(next.places.map((p) => p.id), [ids[1]]);
  assert.deepEqual(next.runs, []);
  assert.ok(next.moved || next.partly_moved, "B is still marked moved");
  assert.equal(withoutMovedCopy(moved.project, "nope"), null);
});

console.log(`${n} tests passed`);
