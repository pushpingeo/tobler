// Which site is current after a turn (js/currentsite.js; F130, 24 Dec 2026), and what every part of the page reads.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { siteAfterRemoval, siteAfterTurn } from "../js/currentsite.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const sites = [{ id: "a", name: "Hill" }, { id: "b", name: "Loch", was: "Area 2" }, { id: "c", name: "New one" }];
const find = (v) => sites.find((s) => s.name === v || s.was === v) || undefined;
const call = (tool, input, output = {}, more = {}) => ({ tool, input, output, ...more });
const after = (...events) => siteAfterTurn(events, { find, siteOfRun: (run) => ({ R1: "a", R2: "b" })[run] ?? null });

test("the one site the tools worked on", () => {
  assert.equal(after(call("get_elevation", { place: "Loch" })), "b");
  assert.equal(after(call("find_data", { area: "Hill" }), call("get_data", { place: "Loch" }), call("get_data", { place: "Loch" })), "b");
  assert.equal(after(call("show_area", { area: "Hill" }, { map_moved: true })), "a");
  assert.equal(after(call("screen_site", { place: "Loch" }, { held: "plan", place: "Loch" })), "b");
  assert.equal(after(call("edit_place", { place: "Old name", rename: "Loch" }, { place: "Loch" })), "b", "renamed by the call");
});
test("several, or none: no change", () => {
  assert.equal(after(call("get_elevation", { place: "Hill" }), call("get_elevation", { place: "Loch" })), null);
  assert.equal(after(call("measure", { from: "Hill", to: "Loch" })), null, "how far apart are they?");
  assert.equal(after(), null);
  assert.equal(after(call("find_features_near", { anchor: "C3" })), null, "a search result isn't a site");
  assert.equal(after({ current_site: "Loch" }, { warning: "x" }), null, "the log's other lines");
});
test("a call that failed, and a removal, say nothing", () => {
  assert.equal(after(call("get_elevation", { place: "Hill" }, undefined, { error: "down" })), null);
  assert.equal(after(call("remove_place", { place: "Hill" }, { removed: "Hill" })), null);
  assert.equal(after(call("remove_place", { place: "Hill" }, { removed: "Hill" }), call("get_elevation", { place: "Loch" })), "b");
});
test("an analysis named by its number is its site's", () => {
  assert.equal(after(call("get_run", { run: "R1" }, { run: "R1", site: "Hill" })), "a");
  assert.equal(after(call("bring_in_layers", { run: "R2", layers: ["L1"] }, { run: "R2" })), "b");
});
test("what the analyst says wins, then a site made in the turn", () => {
  assert.equal(after(call("get_elevation", { place: "Hill" }), call("work_on_site", { place: "Loch" }, { place: "Loch" })), "b");
  assert.equal(after(call("get_place", { place: "Hill" }), call("make_place", { anchor: "C1" }, { place: "New one" })), "c");
  assert.equal(after(call("use_file_features", {}, { made: [{ place: "Hill" }, { place: "Loch" }] })), "b");
});
test("after one goes: the most recently used of the rest", () => {
  assert.equal(siteAfterRemoval(["a", "b", "c"], ["b", "c"]), "b");
  assert.equal(siteAfterRemoval(["a"], ["c"]), "c", "one the list doesn't know yet");
  assert.equal(siteAfterRemoval(null, []), null);
});
test("one reader of the current site: nothing on the page falls back to another", () => {
  for (const f of readdirSync(new URL("../js/ws/", import.meta.url))) {
    const text = readFileSync(new URL(`../js/ws/${f}`, import.meta.url), "utf8");
    for (const line of text.split("\n")) assert.doesNotMatch(line, /W\.focusName\)?[^;]*\|\|\s*(live\[0\]|\[\.\.\.places)/, `${f}: ${line.trim()}`);
  }
});
console.log(`${n} current site tests passed`);
