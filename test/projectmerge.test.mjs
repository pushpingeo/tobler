// Signed out, a save merges the page back into each browser project it touches (js/projectmerge.js; the working set,
// 19 Dec, with the architect's review): a site leaves only when deleted here; anything not on the page is untouched;
// screens only grow, so another tab's screen survives; a new site joins the active project.
import assert from "node:assert/strict";
import { mergeProject, projectSites } from "../js/projectmerge.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const site = (id, name = id) => ({ id, name, feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0, 0] } } });
const run = (place, id, at = "2026-12-19T10:00:00Z", extra = {}) => ({ tobler_run: { id, place_id: place, started_at: at, ...extra }, features: [] });
const REC = { id: "p1", name: "One", created_at: "2026-12-01", updated_at: "2026-12-01", counts: { Area: 3 },
  places: [site("a"), site("b"), site("c")], runs: [run("a", "R1"), run("b", "R2"), run("c", "R3")] };
const ids = (out) => out.places.map((p) => p.id);
const rids = (out) => out.runs.map((r) => r.tobler_run.id).sort();

test("sites not on the page (put away, never opened, or not drawable) are left exactly as stored", () => {
  const out = mergeProject(REC, { pid: "p1", snaps: new Map([["a", { ...site("a"), name: "A edited" }]]), pageRuns: [run("a", "R1"), run("a", "R4")] });
  assert.deepEqual(out.places.map((p) => p.name), ["A edited", "b", "c"]);
  assert.deepEqual(out.places[1], REC.places[1]);
  assert.deepEqual(rids(out), ["R1", "R2", "R3", "R4"]);
});

test("a site leaves only when deleted on the page; its screens go with it and a mark stops a stale tab (20 Dec)", () => {
  const out = mergeProject(REC, { pid: "p1", snaps: new Map([["b", site("b")]]), deleted: new Set(["a"]), pageRuns: [run("a", "R1")] });
  assert.deepEqual(ids(out), ["b", "c"]);
  assert.ok(!out.runs.some((r) => r.tobler_run.place_id === "a"), "no orphaned screens");
  assert.equal(out.left.a, "deleted");
  // Another tab still holding the deleted site and a screen of it saves: neither comes back.
  const stale = mergeProject(out, { pid: "p1", snaps: new Map([["a", site("a")]]), pageRuns: [run("a", "R9")] });
  assert.deepEqual(ids(stale), ["b", "c"]);
  assert.ok(!stale.runs.some((r) => r.tobler_run.place_id === "a"));
  // An id deleted on the page that this record never held leaves no mark here.
  assert.equal(mergeProject(REC, { pid: "p1", deleted: new Set(["zz"]) }).left, undefined);
});

test("another tab's new screen and new site survive this tab's save", () => {
  const other = { ...REC, places: [...REC.places, site("d")], runs: [...REC.runs, run("a", "R5", "2026-12-19T11:00:00Z")] };
  const out = mergeProject(other, { pid: "p1", snaps: new Map([["a", site("a")]]), pageRuns: [run("a", "R1")] });
  assert.deepEqual(ids(out), ["a", "b", "c", "d"]);
  assert.deepEqual(rids(out), ["R1", "R2", "R3", "R5"]);
});

test("the page's copy of a screen wins for the same screen; a different screen with the same number is kept beside it", () => {
  const out = mergeProject(REC, { pid: "p1", snaps: new Map([["a", site("a")]]), pageRuns: [run("a", "R1", undefined, { replaced_by: "R4" }), run("a", "R1", "2026-12-19T12:00:00Z")] });
  const r1 = out.runs.filter((r) => r.tobler_run.id === "R1");
  assert.equal(r1.length, 2);
  assert.equal(r1[0].tobler_run.replaced_by, "R4");
});

test("a new site joins the active project; a new project with nothing in it isn't written", () => {
  const out = mergeProject(REC, { pid: "p1", snaps: new Map([["n", site("n")]]), counts: { Area: 2, Point: 1 } });
  assert.deepEqual(ids(out), ["a", "b", "c", "n"]);
  assert.deepEqual(out.counts, { Area: 3, Point: 1 }, "counters only go up");
  assert.equal(mergeProject(null, { pid: "p9" }), null);
  const fresh = mergeProject(null, { pid: "p9", snaps: new Map([["n", site("n")]]), name: "New", now: "T" });
  assert.equal(fresh.id, "p9"); assert.equal(fresh.created_at, "T"); assert.equal(fresh.name, "New");
});

test("the same screen twice is kept once", () => {
  const out = mergeProject(REC, { pid: "p1", snaps: new Map([["a", site("a")]]), pageRuns: [run("a", "R1"), run("a", "R1")] });
  assert.equal(out.runs.filter((r) => r.tobler_run.id === "R1").length, 1);
});

test("the cap counts the active project's sites, open or not, less those deleted", () => {
  assert.equal(projectSites(REC, { pageIds: ["a", "n"] }), 4);
  assert.equal(projectSites(REC, { pageIds: ["n"], deleted: new Set(["a"]) }), 3);
  assert.equal(projectSites(null, { pageIds: ["n"] }), 1);
});

console.log(`${n} tests passed`);
