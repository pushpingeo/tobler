// Signed out, a save merges the page back into each browser project it touches (js/projectmerge.js; the working set,
// 19 Dec, with the architect's review): a site leaves only when deleted here; anything not on the page is untouched;
// screens only grow, so another tab's screen survives; a new site joins the active project.
import assert from "node:assert/strict";
import { mergeProject as merge, projectSites, createBases, learn, printOf, screenOf } from "../js/projectmerge.js";

import { packNote, notesLeft, noteKey, partAsPage } from "../js/handover.js";

let n = 0;
// What gets written; the record as it was when nothing is.
const mergeProject = (rec, o) => merge(rec, o).record;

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
  assert.equal(mergeProject(out, { pid: "p1", snaps: new Map([["a", site("a")]]), pageRuns: [run("a", "R9")] }), null, "nothing to write");
  const stale = mergeProject({ ...out, counts: {} }, { counts: { Area: 1 }, pid: "p1", snaps: new Map([["a", site("a")]]), pageRuns: [run("a", "R9")] });
  assert.deepEqual(ids(stale), ["b", "c"]);
  assert.ok(!stale.runs.some((r) => r.tobler_run.place_id === "a"));
  // An id deleted on the page that this record never held leaves no mark here.
  assert.equal(mergeProject(REC, { pid: "p1", deleted: new Set(["zz"]) }), null, "and nothing is written");
});

test("another tab's new screen and new site survive this tab's save", () => {
  const other = { ...REC, places: [...REC.places, site("d")], runs: [...REC.runs, run("a", "R5", "2026-12-19T11:00:00Z")] };
  const out = mergeProject(other, { pid: "p1", snaps: new Map([["a", site("a", "A new name")]]), pageRuns: [run("a", "R1")] });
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
  const out = mergeProject(REC, { pid: "p1", snaps: new Map([["a", site("a")]]), pageRuns: [run("a", "R4"), run("a", "R4")] });
  assert.equal(out.runs.filter((r) => r.tobler_run.id === "R4").length, 1);
});

test("the cap counts the active project's sites, open or not, less those deleted", () => {
  assert.equal(projectSites(REC, { pageIds: ["a", "n"] }), 4);
  assert.equal(projectSites(REC, { pageIds: ["n"], deleted: new Set(["a"]) }), 3);
  assert.equal(projectSites(null, { pageIds: ["n"] }), 1);
});

// ---- a page writes only what it changed (F159, 25 Dec) -------------------------------------------------------------
// A page that read `rec`: what it holds, and what storage held then.
const opened = (rec, ids = rec.places.map((p) => p.id)) => {
  const bases = createBases(), snaps = new Map(), pageRuns = structuredClone(rec.runs.filter((r) => ids.includes(r.tobler_run.place_id)));
  for (const p of rec.places) if (ids.includes(p.id)) { snaps.set(p.id, structuredClone(p)); bases.sites.set(p.id, { stored: printOf(p), page: printOf(p) }); }
  for (const r of pageRuns) bases.runs.set(screenOf(r), { stored: printOf(r), page: printOf(r) });
  return { pid: "p1", bases, snaps, pageRuns };
};
const nameIn = (rec, id) => rec.places.find((p) => p.id === id)?.name;
const changedElsewhere = (id, name) => ({ ...REC, places: REC.places.map((p) => (p.id === id ? { ...p, name } : p)) });

test("an older page's save leaves alone what it didn't change: a name, an outline, an analysis", () => {
  const page = opened(REC);
  page.snaps.get("b").name = "B south";
  const now = { ...changedElsewhere("a", "A north"), runs: [run("a", "R1", undefined, { added: ["layer"] }), ...REC.runs.slice(1)] };
  now.places[2] = { ...now.places[2], feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [5, 5] } } };
  const out = merge(now, page);
  assert.deepEqual(out.record.places.map((p) => p.name), ["A north", "B south", "c"]);
  assert.deepEqual(out.record.places[2].feature.geometry.coordinates, [5, 5]);
  assert.deepEqual(out.record.runs[0].tobler_run.added, ["layer"]);
  assert.equal(out.clashes.size + out.lost.size + out.moved.size, 0);
  learn(page.bases, out);
  assert.equal(merge(out.record, page).record, null, "saved again: nothing to write");
});
test("nothing changed on the page: nothing is written, whatever changed elsewhere", () => assert.equal(merge(changedElsewhere("a", "A north"), opened(REC)).record, null));
test("the same site changed in both: not written, and said; the other sites are; the person's choice then wins", () => {
  const page = opened(REC);
  page.snaps.get("a").name = "A here"; page.snaps.get("b").name = "B here";
  const now = changedElsewhere("a", "A there");
  const out = merge(now, page);
  assert.deepEqual([nameIn(out.record, "a"), nameIn(out.record, "b")], ["A there", "B here"]);
  assert.equal(out.clashes.get("a").name, "A there");
  learn(page.bases, out);
  assert.equal(merge(out.record, page).clashes.size, 1, "asked for as long as it isn't settled");
  assert.equal(nameIn(merge(out.record, { ...page, mine: new Set(["a"]) }).record, "a"), "A here");
});
test("changed to the same thing in both, or put back in another key order: no question", () => {
  const page = opened(REC);
  page.snaps.get("a").name = "Same";
  assert.equal(merge(changedElsewhere("a", "Same"), page).clashes.size, 0);
  const turned = { ...REC, places: REC.places.map((p) => Object.fromEntries(Object.entries(p).reverse())) };
  const two = opened(REC); two.snaps.get("a").name = "Mine";
  assert.equal(nameIn(merge(turned, two).record, "a"), "Mine");
});
test("an analysis changed in both is asked about with its site; a new one is kept all the same", () => {
  const page = opened(REC);
  page.pageRuns[0].tobler_run.replaced_by = "R9"; page.pageRuns.push(run("a", "R9"));
  const now = { ...REC, runs: [run("a", "R1", undefined, { added: ["x"] }), ...REC.runs.slice(1)] };
  const out = merge(now, page);
  assert.deepEqual([...out.clashes.keys()], ["a"]);
  assert.ok(rids(out.record).includes("R9"));
});
test("what code filled in on opening is written, and never asked about", () => {
  const page = opened(REC);
  page.snaps.get("a").layers = [{ atlas_id: "l" }];
  Object.assign(page.bases.sites.get("a"), { page: printOf(page.snaps.get("a")), soft: true });
  assert.equal(merge(REC, page).record.places[0].layers.length, 1);
  const out = merge(changedElsewhere("a", "A north"), page);
  assert.equal(out.record, null); assert.equal(out.clashes.size, 0);
});
test("a scale worked out from the size isn't a change; one the person set is", () => {
  const rec = { ...REC, places: REC.places.map((p) => ({ ...p, scaleFrom: "size" })) }, page = opened(rec);
  page.snaps.get("a").scale = "local";
  assert.equal(merge(rec, page).record, null);
  Object.assign(page.snaps.get("a"), { scale: "regional", scaleFrom: "person" });
  assert.equal(merge(rec, page).record.places[0].scale, "regional");
});
test("deleted elsewhere: a change here is said not to be kept; no change, nothing to say", () => {
  const gone = merge(REC, { ...opened(REC), deleted: new Set(["a"]) }).record;
  assert.equal(merge(gone, opened(REC)).lost.size, 0);
  const page = opened(REC); page.snaps.get("a").name = "A here";
  const out = merge(gone, page);
  assert.deepEqual([...out.lost], ["a"]); assert.equal(out.record, null);
});
test("moved to another project elsewhere: the page is told where", () => {
  const from = { ...REC, places: REC.places.slice(1), runs: REC.runs.slice(1), left: { a: "p2" } };
  assert.equal(merge(from, opened(REC)).moved.get("a"), "p2");
});
test("Undo after the removal was saved brings the site back, with its analyses", () => {
  const page = opened(REC);
  const del = merge(REC, { ...page, snaps: new Map([...page.snaps].filter(([id]) => id !== "a")), deleted: new Set(["a"]) });
  learn(page.bases, del, new Set(["a"]));
  assert.equal(merge(del.record, page).record, null, "without the Undo it stays deleted");
  const out = merge(del.record, { ...page, undone: new Set(["a"]) }).record;
  assert.deepEqual(ids(out).sort(), ["a", "b", "c"]); assert.deepEqual(rids(out), ["R1", "R2", "R3"]); assert.equal(out.left, undefined);
});

// ---- the note a page leaves (F160, js/handover.js) -------------------------------------------------------------------
const memory = () => { const m = new Map(); return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
test("a note goes in once; twice changes nothing; changed since, it's asked about", () => {
  const part = { pid: "p1", sites: [{ snap: { ...site("a"), name: "A last" }, stored: printOf(REC.places[0]) }, { snap: site("n"), stored: null }], deleted: ["b"], undone: [], counts: {} };
  const store = memory();
  store.setItem("tobler.project", "p1"); store.setItem(noteKey("x"), JSON.stringify(packNote([part], { project: "p1" }))); store.setItem(noteKey("bad"), "{");
  const [{ note }] = notesLeft(store);
  assert.equal(store.length, 2, "one that can't be read is dropped; nothing else is touched");
  const once = merge(REC, partAsPage(note.parts[0]));
  assert.deepEqual(once.record.places.map((p) => p.name), ["A last", "c", "n"]);
  const twice = merge(once.record, partAsPage(note.parts[0]));
  assert.equal(twice.record, null); assert.equal(twice.clashes.size, 0);
  assert.equal(merge(changedElsewhere("a", "A there"), partAsPage(note.parts[0])).clashes.size, 1);
  assert.equal(packNote([{ pid: "p1", sites: [], deleted: [], undone: [] }]), null);
});

console.log(`${n} tests passed`);
