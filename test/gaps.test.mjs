// Gap grouping on the run card. Run with: npm test
import assert from "node:assert/strict";
import { gapKind, groupGaps, gapSummary } from "../js/gaps.js";

const cases = [
  ["Key Biodiversity Areas not checked", "couldnt"],
  ["Heritage not checked because Historic Environment Scotland fetches fail in the atlas", "couldnt"],
  ["OpenStreetMap timed out, so schools and clinics weren't checked", "couldnt"],
  ["NASA FIRMS service didn't respond", "couldnt"],
  ["No Indigenous Peoples data in the catalogue for Portugal", "nodata"],
  ["Fishing effort is not in the catalogue", "nodata"],
  ["No mapped data on land tenure or informal settlement here", "nodata"],
  ["Hindsight: today's map shows the built project", "caveat"],
  ["Stage assumed to be greenfield", "caveat"],
  ["The surroundings were not screened (inside the area only, as asked)", "caveat"],
  ["Seabird colonies from regional knowledge, not mapped data", "nodata"],
  ["Natural Earth borders are good to about a kilometre", "caveat"],
];
for (const [line, kind] of cases) assert.equal(gapKind(line), kind, line);

const g = groupGaps(
  ["Key Biodiversity Areas not checked", "No Indigenous Peoples data in the catalogue for Portugal", "Stage assumed"],
  [
    { dataset: "Key Biodiversity Areas", result: "not checked", why: "Service failed." },
    { dataset: "Scheduled monuments", publisher: "Historic Environment Scotland", result: "not checked", why: "The publisher's service didn't answer: 500. Report it as not checked." },
    { dataset: "Natura 2000", result: "features", count: 3 },
  ]);
assert.deepEqual(g.couldnt, ["Scheduled monuments (Historic Environment Scotland): The publisher's service didn't answer: 500.", "Key Biodiversity Areas not checked"], "tool failures first, not repeated when the analyst named them");
assert.deepEqual(g.nodata, ["No Indigenous Peoples data in the catalogue for Portugal"]);
assert.deepEqual(g.caveat, ["Stage assumed"]);
assert.equal(gapSummary(g), "What still needs checking: 2 not checked, 1 no data, 1 caveat");
assert.equal(gapSummary(groupGaps([], [])), "What still needs checking: nothing flagged");
console.log("gap tests passed");

// Evidence ids in the analyst's gap lines are dropped when shown (Rob's phone session, 6 Dec); only a bracket that
// holds nothing but ids goes, so a real name like the E45 road stays.
import { gapWords } from "../js/gaps.js";
assert.equal(gapWords("Permitted industrial sites (E25, E28) are about 1 km away; cumulative effects not assessed"), "Permitted industrial sites are about 1 km away; cumulative effects not assessed");
assert.equal(gapWords("Existing wind turbines (E104–E106) are about 2 km away"), "Existing wind turbines are about 2 km away");
assert.equal(gapWords("Radon on the site (evidence E3 and E9)."), "Radon on the site.");
assert.equal(gapWords("Class 2 (72%) on the site"), "Class 2 (72%) on the site");
assert.equal(gapWords("Radon (E3; about 3%) matters"), "Radon (E3; about 3%) matters", "an id beside other words stays");
assert.equal(gapWords("The E45 wasn't checked"), "The E45 wasn't checked");
assert.deepEqual(groupGaps(["Existing wind turbines (E104–E106) are about 2 km away"], []).caveat, ["Existing wind turbines are about 2 km away"]);
console.log("gap id tests passed");
