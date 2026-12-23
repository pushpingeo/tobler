// One works on several map editions is one (js/identity.js rule 5; F87, 23 Dec 2026).
import assert from "node:assert/strict";
import { labelGroups, groupEntities, LABEL_KM, PLAIN_LABEL_KM } from "../js/identity.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };
// Points a number of metres north and east of a spot at 56°N.
const pt = (name, edition, n, e, label_class = "") => ({ layer: "svc:m", name, edition, label_class, unnamed: true, geometry: { type: "Point", coordinates: [-4 + e / 62400, 56 + n / 111350] } });
const groups = (list) => { const g = labelGroups(list); const by = new Map(); list.forEach((x, i) => { const k = g.has(i) ? `g${g.get(i)}` : `s${i}`; (by.get(k) || by.set(k, []).get(k)).push(i); }); return [...by.values()].map((v) => v.join("")).sort(); };

test("the same name on two editions within 200 m is one works; further off, two", () => {
  assert.deepEqual(groups([pt("Partridge Saw Mills", "a", 0, 0), pt("PARTRIDGE SAW MILLS.", "b", 100, 40)]), ["01"]);
  assert.deepEqual(groups([pt("Partridge Saw Mills", "a", 0, 0), pt("Partridge Saw Mills", "b", 230, 0)]), ["0", "1"]);
});
test("plain words are held to 100 m, and the category's own words are plain, so a new kind needs no change", () => {
  assert.deepEqual(groups([pt("Old Quarry", "a", 0, 0), pt("Old Quarry", "b", 80, 0)]), ["01"]);
  assert.deepEqual(groups([pt("Old Quarry", "a", 0, 0), pt("Old Quarry", "b", 150, 0)]), ["0", "1"]);
  assert.deepEqual(groups([pt("Zinc Smelter", "a", 0, 0, "zinc_smelter"), pt("Zinc Smelter", "b", 150, 0, "zinc_smelter")]), ["0", "1"]);
});
test("two works of one name on one map stay two, whatever another map shows between them", () => {
  assert.deepEqual(groups([pt("Corporation Yard", "b", 0, 0), pt("Corporation Yard", "b", 90, 0), pt("Corporation Yard", "a", 45, 0)]).length, 2);
  assert.deepEqual(groups([pt("Old Shaft", "a", 0, 0), pt("Old Shaft", "a", 60, 0)]), ["0", "1"]);
});
test("one label read twice, or filed under two categories, is one", () => {
  assert.deepEqual(groups([pt("Cleansing Depot", "a", 0, 0, "depot"), pt("Cleansing Depot", "a", 9, 5, "refuse")]), ["01"]);
});
test("different names, and labels with no edition or no words, never join", () => {
  assert.deepEqual(groups([pt("Phoenix Works", "a", 0, 0), pt("Globe Works", "b", 0, 0)]), ["0", "1"]);
  assert.deepEqual(groups([pt("Gas Works", null, 0, 0), pt("Gas Works", "b", 0, 0)]), ["0", "1"]);
  assert.deepEqual(groups([pt("(no label)", "a", 0, 0), pt("(no label)", "b", 0, 0)]), ["0", "1"]);
  assert.deepEqual(groups([pt("Unlabelled quarry or pit", "a", 0, 0), pt("Unlabelled quarry or pit", "b", 0, 0)]), ["0", "1"]);
});
test("the order the labels arrive in doesn't change the answer", () => {
  const l = [pt("Tramway Depot", "a", 0, 0), pt("Tramway Depot", "b", 42, 34), pt("Tramway Depot", "c", 22, 72), pt("Tramway Depot", "c", 300, 0)];
  assert.equal(groups(l).length, 2); assert.equal(groups([...l].reverse()).length, 2);
});
test("the entity takes the group, and a layer with no editions is as before", () => {
  const a = [pt("Silk Mill", "a", 0, 0), pt("Silk Mill", "b", 20, 0)]; const g = labelGroups(a); a.forEach((x, i) => { x.label_group = g.get(i); });
  const [one] = groupEntities(a); assert.deepEqual(one.members, [0, 1]); assert.ok(one.why.has("editions"));
  assert.equal(groupEntities([pt("Silk Mill", "a", 0, 0), pt("Silk Mill", "b", 20, 0)]).length, 2);
});
assert.ok(PLAIN_LABEL_KM < LABEL_KM);
console.log(`${passed} label group tests passed`);
