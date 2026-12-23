// The desk study's decision is settled in code from the linkages raised (js/workflows/study.js settleStudy; F119, 23 Dec 2026).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../js/ntrrun.js"; // the workflows load through the run
import { settleStudy } from "../js/workflows/study.js";

const study = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url))).skills_offered.find((x) => x.id === "contamination-desk-study");
const [NONE, POSSIBLE, LIKELY, INSUFFICIENT] = study.decisions;
const ck = (id, state = "none") => ({ id, state });
const all = [ck("ground.landfill"), ck("ground.gb-land-use", "found"), ck("water.flood-zones", "not_checked")]; // a pathway unanswered isn't a source
const some = [ck("ground.landfill", "not_checked"), ck("ground.gb-land-use", "found")];
const lk = (rating, confidence = "medium") => ({ linkage: { rating }, confidence });
const settle = (value, checks, flags) => settleStudy({ value, why: "as written" }, { study, checks, flags });

// The same records and linkages give the same decision, whatever was written.
for (const wrote of study.decisions) {
  assert.equal(settle(wrote, all, []).value, NONE);
  assert.equal(settle(wrote, some, []).value, INSUFFICIENT);
  assert.equal(settle(wrote, some, [lk("possible", "low")]).value, POSSIBLE, "a linkage decides, though landfill wasn't checked");
  assert.equal(settle(wrote, all, [lk("possible"), lk("likely")]).value, LIKELY);
  assert.equal(settle(wrote, all, [lk("likely", "low")]).value, POSSIBLE, "likely with low confidence is possible");
  assert.equal(settle(wrote, [ck("ground.landfill", "not_checked")], [lk("likely")]).value, INSUFFICIENT, "nothing could be read");
  assert.equal(settle(wrote, [ck("water.flood-zones", "found")], [lk("likely")]).value, INSUFFICIENT, "no source record covers the place");
}
// A change says what it was changed from; no change says nothing.
assert.match(settle(INSUFFICIENT, some, [lk("possible")]).changed, /^from insufficient evidence: /);
assert.equal(settle(POSSIBLE, some, [lk("possible")]).changed, undefined);
assert.equal(settleStudy(null, { study }), null);
console.log("4 study decision tests passed");
