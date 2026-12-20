// The site header's words (js/sitetree.js switcherHead; Rob, 20 Dec ~13:10 for the empty state).
import assert from "node:assert/strict";
import { switcherHead } from "../js/sitetree.js";

const empty = switcherHead([]);
assert.deepEqual(empty, { project: "Projects and sites", extra: "", site: "", count: "No sites open" });
assert.deepEqual(switcherHead([{ name: "Gone", orphan: true }]), empty, "an orphan alone counts as nothing open");

const two = switcherHead([{ name: "Alpha", project: { id: 1, name: "Linlithgow" } }, { name: "Gamma", project: null }], "Alpha");
assert.deepEqual(two, { project: "Linlithgow", extra: "+1 project", site: "Alpha", count: "2 open" });
assert.equal(switcherHead([{ name: "Gamma", project: null }]).project, "No project");
console.log("sitetree: 4 passed");
