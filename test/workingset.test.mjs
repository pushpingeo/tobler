// The working set's rules (js/workingset.js; Rob's decisions 19 Dec ~06:45): ids only, newest first; no hard cap, the
// page asks above three; a fresh load opens only the working set, never the whole library.
import assert from "node:assert/strict";
import { openIn, putAway, pastCap, startingSet, alsoKeptLine, SOFT_CAP } from "../js/workingset.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };

test("open brings a site to the front once; put away takes it out", () => {
  assert.deepEqual(openIn(["a", "b"], "c"), ["c", "a", "b"]);
  assert.deepEqual(openIn(["a", "b"], "b"), ["b", "a"]);
  assert.deepEqual(putAway(["a", "b", "c"], "b"), ["a", "c"]);
  assert.deepEqual(openIn(null, 7), ["7"], "ids are strings");
});

test("no hard cap: past three, the oldest are offered, nothing is taken", () => {
  assert.equal(SOFT_CAP, 3);
  assert.deepEqual(pastCap(["a", "b", "c"]), []);
  assert.deepEqual(pastCap(["e", "d", "c", "b", "a"]), ["a", "b"], "oldest first");
  assert.equal(openIn(["d", "c", "b", "a"], "e").length, 5, "opening a fifth keeps all five");
});

const lib = [
  { id: "n1", name: "Newest, no screens", screens: 0 },
  { id: "s1", name: "Screened", screens: 2 },
  { id: "arch", name: "Archived", screens: 1, archived_at: "2026-12-18T00:00:00Z" },
  { id: "old", name: "Old", screens: 1 },
];

test("a fresh load: the saved set, minus what's gone or archived", () => {
  assert.deepEqual(startingSet({ saved: ["old", "gone", "arch", "s1"], library: lib }), ["old", "s1"]);
  assert.deepEqual(startingSet({ saved: [], library: lib }), [], "an emptied set stays empty");
});

test("never saved: one site, the newest with screens; never the whole library", () => {
  assert.deepEqual(startingSet({ library: lib }), ["s1"]);
  assert.deepEqual(startingSet({ library: [{ id: "x" }, { id: "y" }] }), ["x"]);
  assert.deepEqual(startingSet({ library: [] }), []);
});

test("?place= opens first, even archived; an unknown one is ignored", () => {
  assert.deepEqual(startingSet({ saved: ["s1"], library: lib, asked: "arch" }), ["arch", "s1"]);
  assert.deepEqual(startingSet({ saved: ["s1"], library: lib, asked: "nope" }), ["s1"]);
});

test("the analyst's line: names only, up to ten, newest first; open and archived left out", () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, name: `Site ${i}`, project: i < 6 ? "t_a" : "t_b" }));
  const line = alsoKeptLine(many, ["p0"]);
  assert.match(line, /^Also kept, not open: 13 sites in 2 projects \(newest: Site 1, Site 2,/);
  assert.match(line, /Site 10, and 3 more\)/);
  assert.ok(!/Site 0\b/.test(line), "the open site isn't listed");
  assert.equal(alsoKeptLine(lib.filter((s) => s.id === "arch"), []), "", "archived only: no line");
  assert.ok(!/\d+\.\d|°|\[/.test(line), "names only: no coordinates (invariant 3)");
});

console.log(`${n} working set tests passed`);
