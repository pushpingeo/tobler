// The library (the working set, step 4; js/library.js): the side list and views, the archive rule (archive marks live
// sites with the project's time; restore clears only those), screens split live and archived, and, signed out, a site
// moved between two browser projects with a mark so a stale page can't write it back (architect, 19 Dec, fault 1).
import assert from "node:assert/strict";
import { sideList, inView, screensOf, archiveSites, withScreen, whereKept, siteMeta, moveSite, newSitesInto, toOpenAll, NONE, ARCHIVE, binWords, deleteSiteWords, deleteProjectWords, namesMatch, dropSite } from "../js/library.js";
import { mergeProject } from "../js/projectmerge.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const T1 = "2026-12-19T10:00:00.000Z", T2 = "2026-12-19T11:00:00.000Z";

const projects = [{ id: "t_a", name: "Fife" }, { id: "t_b", name: "Lothian" }, { id: "t_c", name: "Old", archived_at: T1 }];
const sites = [
  { id: "1", name: "North", project: "t_a", screens: 2, newest: T2 },
  { id: "2", name: "South", project: "t_a", screens: 0, updated_at: T1 },
  { id: "3", name: "East", project: "t_b", archived_at: T2 },
  { id: "4", name: "Loose", project: null },
  { id: "5", name: "Ghost", project: "t_gone" }, // a project id the account doesn't list: not in a project
  { id: "6", name: "Old site", project: "t_c", archived_at: T1 },
];

test("the side list: live projects with live-site counts, not in a project, and the archive", () => {
  const s = sideList({ projects, sites });
  assert.deepEqual(s.projects.map((p) => [p.id, p.count]), [["t_a", 2], ["t_b", 0]]);
  assert.equal(s.none, 2);
  assert.equal(s.archive, 2, "what the archive lists: one archived project, and one site archived on its own");
});

test("views: a project's live sites newest first; not in a project; the archive by project and loose", () => {
  assert.deepEqual(inView("t_a", { projects, sites }).sites.map((s) => s.id), ["1", "2"]);
  assert.deepEqual(inView(NONE, { projects, sites }).sites.map((s) => s.id).sort(), ["4", "5"]);
  const a = inView(ARCHIVE, { projects, sites });
  assert.deepEqual(a.projects.map((p) => [p.id, p.sites.map((s) => s.id)]), [["t_c", ["6"]]]);
  assert.deepEqual(a.sites.map((s) => s.id), ["3"], "a site archived on its own, outside an archived project");
});

test("the archive rule: restore brings back only sites archived with the project", () => {
  const list = [{ id: "a" }, { id: "b", archived_at: T1 }];
  const gone = archiveSites(list, T2);
  assert.deepEqual(gone.map((s) => s.archived_at), [T2, T1], "already archived keeps its own time");
  const back = archiveSites(gone, T2, { restore: true });
  assert.deepEqual(back.map((s) => s.archived_at), [undefined, T1], "the one archived on its own stays archived");
  assert.equal(back[1], gone[1], "unchanged objects are left as they are");
});

test("screens: live and archived, newest first; archive and restore by hash", () => {
  const runs = [{ hash: "h1", id: "R1", at: T1 }, { hash: "h2", id: "R2", at: T2 }, { hash: "h3", id: "R3", at: "2026-12-19T12:00:00Z" }];
  const s = screensOf(runs, ["h2"]);
  assert.deepEqual(s.live.map((r) => r.id), ["R3", "R1"]);
  assert.deepEqual(s.archived.map((r) => r.id), ["R2"]);
  assert.deepEqual(withScreen(["h2"], "h1", true), ["h2", "h1"]);
  assert.deepEqual(withScreen(["h2", "h1"], "h1", true), ["h2", "h1"], "no duplicates");
  assert.deepEqual(withScreen(["h2", "h1"], "h2", false), ["h1"]);
});

test("words: where it's kept, and a site's line", () => {
  assert.equal(whereKept({ account: true }), "Saved in your account.");
  assert.match(whereKept({ projects: 3 }), /this browser only: 3 of 5 projects, up to 5 sites each/);
  const day = (t) => t.slice(5, 10);
  assert.equal(siteMeta({ size: "12 ha", screens: 2, newest: T2 }, day), "12 ha · 2 analyses, newest 12-19");
  assert.equal(siteMeta({ screens: 0 }, day), "No analyses yet");
  assert.equal(siteMeta({ size: "18.9 km²", screens: null }, day), "18.9 km²", "not known yet (no brief): says nothing, not \"No analyses yet\"");
  assert.equal(siteMeta({}, day), "");
});

// ---- signed out: moving a site between two browser projects ----------------------------------------------------
const snap = (id) => ({ id, name: `Site ${id}`, feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } } });
const run = (place, id) => ({ tobler_run: { id, place_id: place, started_at: T1 }, features: [] });
const A = { id: "p-a", name: "A", places: [snap("x"), snap("y")], runs: [run("x", "R1"), run("y", "R1"), run("x", "R2")] };
const B = { id: "p-b", name: "B", places: [snap("z")], runs: [run("z", "R1")], left: { x: "p-a" } };

test("move: the site and its screens go to the other project; the one it left keeps a mark", () => {
  const out = moveSite(A, B, "x", T2);
  assert.deepEqual(out.from.places.map((p) => p.id), ["y"]);
  assert.deepEqual(out.from.runs.map((r) => r.tobler_run.place_id), ["y"]);
  assert.deepEqual(out.from.left, { x: "p-b" });
  assert.deepEqual(out.to.places.map((p) => p.id), ["z", "x"]);
  assert.equal(out.to.runs.filter((r) => r.tobler_run.place_id === "x").length, 2);
  assert.deepEqual(out.to.left, {}, "moving back clears the old mark where it lands");
  assert.ok(moveSite(A, A, "x").error);
  assert.ok(moveSite(A, B, "nope").error);
  assert.ok(moveSite(null, B, "x").error);
});

test("a stale page (or another tab) can't write a moved site, or its screens, back into the project it left", () => {
  const { from } = moveSite(A, B, "x", T2);
  const out = mergeProject(from, { pid: "p-a", snaps: new Map([["x", snap("x")], ["y", snap("y")]]), pageRuns: [run("x", "R3"), run("y", "R2")] }).record;
  assert.deepEqual(out.places.map((p) => p.id), ["y"]);
  assert.ok(!out.runs.some((r) => r.tobler_run.place_id === "x"));
  assert.ok(out.runs.some((r) => r.tobler_run.id === "R2" && r.tobler_run.place_id === "y"));
});

test("signed in, new sites go into the project last picked while it's live; else none (Rob's card, 19 Dec ~21:10)", () => {
  const ps = [{ id: "t_live" }, { id: "t_gone", archived_at: "2026-12-19T00:00:00Z" }];
  assert.equal(newSitesInto("t_live", ps), "t_live");
  assert.equal(newSitesInto("t_gone", ps), null, "an archived project takes no new sites");
  assert.equal(newSitesInto("t_deleted", ps), null);
  assert.equal(newSitesInto(NONE, ps), null);
  assert.equal(newSitesInto(null, ps), null);
});

test("Open all: a project's live sites not open, oldest first so the newest ends up most recent", () => {
  const sites = [
    { id: "a", project: "t_1", updated_at: "2026-12-19T10:00:00Z" },
    { id: "b", project: "t_1", updated_at: "2026-12-18T10:00:00Z" },
    { id: "c", project: "t_1", open: true },
    { id: "d", project: "t_1", archived_at: "2026-12-01T00:00:00Z" },
    { id: "e", project: "t_2" },
  ];
  assert.deepEqual(toOpenAll("t_1", sites), ["b", "a"]);
  assert.deepEqual(toOpenAll("t_3", sites), []);
});

test("delete (20 Dec): the confirm words, the typed name, and a site dropped from its browser record", () => {
  const a = deleteSiteWords({ name: "Linlithgow North", screens: 3, account: true });
  assert.match(a, /^Delete Linlithgow North and its 3 analyses from your account\? This can't be undone\./);
  assert.match(a, /stop working/); assert.match(a, /Long links/); assert.match(a, /90 days/);
  assert.match(deleteSiteWords({ name: "West field", screens: 0 }), /^Delete West field from this browser\?/);
  assert.match(deleteSiteWords({ name: "W", screens: 1 }), /its 1 analysis from/);
  // The bin's (1 Jan): undone until a reload, and the account's 7 days said where there's an account.
  assert.match(binWords({ name: "W", screens: 2, account: true }), /^Delete W and its 2 analyses\?\n\nYou can undo this until you reload the page\. Your account erases it after 7 days, and share links/);
  const b = binWords({ name: "W" }); assert.match(b, /^Delete W\?\n\nYou can undo/); assert.ok(!/account|7 days|can't be undone/.test(b));
  const p = deleteProjectWords({ name: "Garvary", sites: 2, screens: 5, account: false });
  assert.equal(p.typed, true); assert.match(p.words, /with its 2 sites and 5 analyses\? This can't be undone\.$/);
  assert.equal(deleteProjectWords({ name: "Empty", sites: 0 }).typed, false);
  assert.ok(namesMatch(" garvary  ", "Garvary")); assert.ok(!namesMatch("Garv", "Garvary")); assert.ok(!namesMatch("", ""));
  const rec = { id: "p1", places: [{ id: "a" }, { id: "b" }], runs: [{ tobler_run: { place_id: "a", id: "R1" } }, { tobler_run: { place_id: "b", id: "R1" } }] };
  const out = dropSite(rec, "a", "2026-12-20T10:00:00Z");
  assert.deepEqual(out.places.map((p) => p.id), ["b"]);
  assert.deepEqual(out.runs.map((r) => r.tobler_run.place_id), ["b"]);
  assert.equal(out.left.a, "deleted");
  assert.equal(dropSite(rec, "zz"), null);
});

console.log(`${n} library tests passed`);
