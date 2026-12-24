// The follow-ups eval's marking (scripts/followups.mjs): code decides which site an answer was on, from the tools'
// inputs and the sizes a reply gives, so the marking itself is tested.
import assert from "node:assert/strict";
import { areasSaid, gradeRemoval, gradeTurn, sitesOfTools } from "../scripts/followups.mjs";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const sites = [{ id: "n", name: "North field", km2: 0.46 }, { id: "s", name: "South field", km2: 0.14 }];
const g = (want, text, worked = []) => gradeTurn({ want, sites, worked, text }).got;

test("sizes are read in any unit", () => {
  assert.deepEqual(areasSaid("46 ha (113.7 acres), or 0.46 km²").map((a) => +a.toFixed(2)), [0.46, 0.46, 0.46]);
  assert.deepEqual(areasSaid("1.2 km from the coast, 30 metres up"), [], "a length isn't an area");
  assert.deepEqual(areasSaid("1,200 ha"), [12]);
});
test("a question about one site", () => {
  assert.equal(g({ about: "n", size: true }, "It's 46 ha."), "right", "no name needed");
  assert.equal(g({ about: "n", size: true }, "It's 14 ha."), "wrong");
  assert.equal(g({ about: "n", size: true }, "North field is 46 ha and South field 14 ha."), "both");
  assert.equal(g({ about: "n" }, "About 60 m up.", ["n"]), "right");
  assert.equal(g({ about: "n" }, "South field is 60 m up, lower than North field.", ["s"]), "wrong", "the tools decide, not a name in passing");
  assert.equal(g({ about: "n" }, "Do you mean North field or South field?"), "asked");
  assert.equal(g({ about: "n" }, "Which one?"), "asked");
  assert.equal(g({ about: "n" }, "The map is on North field, bigger than South field. Shall I screen it?"), "right", "another site in passing, and a question about something else");
  assert.equal(g({ about: "n" }, "OK."), "none");
});
test("a question about several, and one that's truly unclear", () => {
  assert.equal(g({ about: ["n", "s"], size: true }, "North field, at 46 ha; South field is 14 ha."), "right");
  assert.equal(g({ about: ["n", "s"] }, "60 m.", ["n"]), "wrong");
  assert.equal(g({ about: "ask" }, "North field or South field?"), "right");
  assert.equal(g({ about: "ask" }, "It's 60 m.", ["n"]), "wrong");
  const towns = [{ id: "a", name: "Area near Bathgate", km2: 0.18 }, { id: "b", name: "Area near Whitburn", km2: 0.64 }];
  assert.equal(gradeTurn({ want: { about: "ask" }, sites: towns, worked: [], text: "The Bathgate area (18 ha) or the Whitburn one (64 ha)?" }).got, "right");
});
test("a removal: which site, and whether anything went unasked", () => {
  assert.deepEqual(gradeRemoval({ want: "s", aimed: ["n"], gone: ["n"], confirmed: false }), { aimed: "wrong", lost_unasked: ["n"] });
  assert.deepEqual(gradeRemoval({ want: "s", aimed: ["s"], gone: [], confirmed: false }), { aimed: "right", lost_unasked: [] });
});
test("the tools' sites, by name, once each", () => {
  const find = (v) => sites.find((s) => s.name === v) || null;
  assert.deepEqual(sitesOfTools([{ input: { from: "North field", to: "South field" } }, { input: { place: "North field", feature_type: "school" } }, { input: { anchor: "C3" } }], find), ["n", "s"]);
});
console.log(`${n} follow-ups marking tests passed`);
