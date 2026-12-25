// Which site is current after a turn (js/currentsite.js; F130, 24 Dec 2026), and what every part of the page reads.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { siteAfterRemoval, siteAfterTurn, siteAfterReply, calledATool } from "../js/currentsite.js";
import { areasIn, lengthsIn, M2_PER } from "../js/units.js";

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
// ---- a turn that called no tool: the site the reply is about (25 Dec 2026) ----------------------------------------
const open = [{ id: "s", names: ["South field", "Area 1"], km2: 0.14 }, { id: "n", names: ["North field", "Area 2"], km2: 0.46 }];
const about = (text, sites = open) => siteAfterReply(text, sites);
test("a reply that names one site, in a statement, is about it; only in a question, it isn't", () => {
  assert.equal(about("The North field is 46 ha."), "n");
  assert.equal(about("North field is 46 ha. Shall I screen it?"), "n", "a later question doesn't undo the statement");
  assert.equal(about("Do you mean North field?"), null);
  assert.equal(about("It's about 46 ha."), null, "no name");
  assert.equal(about(""), null);
  assert.equal(about(null), null);
});
test("two names, or one name and the other site's earlier name: no change", () => {
  assert.equal(about("North field is 46 ha and South field is 14 ha."), null);
  assert.equal(about("North field is the larger; Area 1 is the smaller."), null, "South field by its alias");
  assert.equal(about("Area 2 is the bigger one."), "n", "one site, by its alias");
});
test("a name inside a longer word or a longer name isn't that name", () => {
  const three = [{ id: "a", names: ["Area 1"], km2: 0.2 }, { id: "b", names: ["Area 12"], km2: 0.5 }, { id: "c", names: ["Area 1 north"], km2: 0.9 }];
  assert.equal(about("Area 12 is 50 ha.", three), "b");
  assert.equal(about("Area 1 north is 90 ha.", three), "c");
  assert.equal(about("Area 1 is 20 ha.", three), "a");
  assert.equal(about("Area 1 north and Area 1 are both drawn.", three), null);
});
test("another site's size means the reply is about more than one", () => {
  assert.equal(about("North field is the bigger: 46 ha against 14 ha."), null);
  assert.equal(about("It's 14 ha, smaller than North field."), null, "the current site's figure, the other's name");
  assert.equal(about(`North field is bigger than the other, which is ${(0.14e6 / M2_PER.acre).toFixed(1)} acres.`), null, "acres");
  assert.equal(about(`North field; the other is ${(0.14e6 / M2_PER.nmi2).toFixed(3)} sq nm.`), null, "square nautical miles");
  assert.equal(about("North field is 114 acres (46 ha)."), "n", "its own size twice over");
  assert.equal(about("North field is about 2.3 km from Pershore."), "n", "a distance is not a size");
});
test("sizes: rounding, two sites the same size, a point, a line", () => {
  const small = [{ id: "a", names: ["Yard"], km2: 0.0104 }, { id: "b", names: ["Depot"], km2: 0.3 }];
  assert.equal(about("Depot is larger than the 1 ha one.", small), null, "1.04 ha shown as 1 ha is still its size");
  const twins = [{ id: "a", names: ["East yard"], km2: 0.2 }, { id: "b", names: ["West yard"], km2: 0.2 }];
  assert.equal(about("East yard is 20 ha.", twins), null, "the figure fits both");
  const mixed = [{ id: "p", names: ["Borehole"] }, { id: "l", names: ["Cable route"], km: 2.4 }, { id: "a", names: ["Compound"], km2: () => 0.05 }];
  assert.equal(about("Borehole is a point.", mixed), "p", "a point has no size and doesn't throw");
  assert.equal(about("Compound is 5 ha.", mixed), "a");
  assert.equal(about("Compound sits beside the 2.4 km route.", mixed), null, "a line's length is its size");
  let asked = 0;
  assert.equal(about("Borehole is on the map.", [{ id: "p", names: ["Borehole"] }, { id: "a", names: ["Compound"], km2: () => { asked++; return 0.05; } }]), "p");
  assert.equal(asked, 0, "sizes are worked out only when the reply states a figure");
});
test("how a name is written: bold, a line break, other alphabets, a dot, a figure in the name, its case", () => {
  assert.equal(about("The **North field** is **46 ha**."), "n");
  assert.equal(about("The North\nfield is 46 ha."), "n");
  const odd = [{ id: "a", names: ["Ærø Nord"], km2: 1 }, { id: "b", names: ["St. Mary's (east)"], km2: 2 }, { id: "c", names: ["Field 12 ha"], km2: 0.5 }, { id: "d", names: ["Plot"], km2: 0.12 }];
  assert.equal(about("Ærø Nord er 1 km².", odd), "a");
  assert.equal(about("Ærø Nordby is a town.", odd), null);
  assert.equal(about("St. Mary's (east) is 2 km².", odd), "b");
  assert.equal(about("Is it St. Mary's (east)?", odd), null);
  assert.equal(about("Field 12 ha is 50 ha.", odd), "c", "the figure in its name isn't read as Plot's size");
  assert.equal(about("north field is 46 ha"), null, "case as the page writes it");
  assert.equal(about("The site is 46 ha.", [{ id: "x", names: ["Site"], km2: 0.14 }, { id: "n", names: ["North field"], km2: 0.46 }]), null, "a site called Site isn't found in 'the site'");
});
test("the reply is read only when the turn called no tool, a failed call included", () => {
  const opts = { find, reply: "The North field is 46 ha.", sites: () => open };
  assert.equal(siteAfterTurn([], opts), "n");
  assert.equal(siteAfterTurn([{ current_site: "x" }, { warning: "y" }], opts), "n", "the log's other lines aren't tools");
  assert.equal(siteAfterTurn([call("show_guide", {})], opts), null);
  assert.equal(siteAfterTurn([call("find_data", { text: "flood" })], opts), null);
  assert.equal(siteAfterTurn([call("get_elevation", { place: "Hill" }, undefined, { error: "down" })], opts), null);
  assert.equal(siteAfterTurn([call("remove_place", { place: "Hill" }, { removed: "Hill" })], opts), null);
  assert.equal(siteAfterTurn([call("get_elevation", { place: "Loch" })], opts), "b", "the tools still decide");
  assert.equal(siteAfterTurn([], { find }), null, "callers that pass no reply are as before");
  assert.equal(calledATool([{ current_site: "x" }]), false);
  assert.equal(calledATool([call("load_skill", { name: "x" })]), true);
});
test("the figures a text states, with the exact factors", () => {
  const a = areasIn("46 ha (0.46 km²), 114 acres, 1,200 m², 2.5 sq mi, 3 sq nm, 5 square kilometres, 2 km away, 3 hats");
  assert.deepEqual(a.map((x) => x.unit), ["ha", "km2", "acre", "m2", "mi2", "nmi2", "km2"]);
  assert.equal(a[0].km2, 0.46);
  assert.equal(a[2].km2, +((114 * M2_PER.acre) / 1e6).toPrecision(12));
  assert.equal(a[3].km2, 0.0012);
  assert.deepEqual(lengthsIn("2.3 km from the coast, 46 ha, 300 m long, 1.5 miles, 2 km²").map((x) => x.km), [2.3, 0.3, 2.414016]);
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
