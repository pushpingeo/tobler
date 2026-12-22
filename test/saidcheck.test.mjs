// The AI review's words held against the record (js/saidcheck.js, V3, 22 Dec 2026). The sentences are real ones from gate
// runs, right and wrong, with the counts and shares their records had.
import assert from "node:assert/strict";
import { claimsIn, correctSaid, settleSaid } from "../js/saidcheck.js";
import { countWithin, shareOnSite } from "../js/statement.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log("ok", name); };
const band = (from_km, to_km, count) => ({ from_km, to_km, count });
const checks = [
  { id: "heritage.scheduled-monuments", label: "Scheduled monuments", state: "found", reach_km: 5, count: 28, bands: [{ label: "on site", count: 0 }, band(0.5, 1, 1), band(1, 2, 4), band(2, 5, 23)] },
  { id: "heritage.listed-buildings", label: "Listed buildings", state: "found", reach_km: 2, count: 130, capped: true, bands: [{ count: 10 }, band(0, 2, 120)] },
  { id: "community.buildings", label: "Buildings near the site", state: "found", reach_km: 0.5, count: 0, bands: [band(0, 0.1, 0)], presence: [{ counted: true, on_site_count: 3, off_site_count: 30, bands: [band(0, 0.1, 4), band(0.1, 0.5, 26)] }] },
  { id: "material.wind-turbines", label: "Existing wind turbines", state: "found", reach_km: 45, count: 802, bands: [band(0, 10, 2), band(10, 45, 800)] },
  { id: "water.flood-zones", label: "Flood zones", state: "found", classes: [{ on_site: true, coverage: 0.008 }, { on_site: true, coverage: 0.009 }, { on_site: false, coverage: null }] },
  { id: "bio.sac", label: "Special Areas of Conservation", state: "found", features: [{ distance_km: 0, site_share: 0.0079 }, { distance_km: 6 }] },
  { id: "bio.national-sites", label: "SSSI", state: "found", features: [{ distance_km: 0, site_share: 0.0002 }] },
  { id: "land.green-belt", label: "Green belt", state: "found", features: [{ distance_km: 0, site_share: 0.83 }] },
  { id: "heritage.world-heritage", label: "World Heritage Sites", state: "found", features: [{ around: true, distance_km: null }] },
];
const verdicts = (t) => claimsIn(t, checks).map((c) => c.verdict).join();
const now = (t) => correctSaid(t, checks).text;

test("a count the record doesn't have takes the record's", () => {
  assert.equal(now("25 scheduled monuments lie within 5 km, so setting needs assessing."), "28 scheduled monuments lie within 5 km, so setting needs assessing.");
  assert.equal(now("There are 25 scheduled monuments in range."), "There are 28 scheduled monuments in range.");
});
test("a count the record has is left alone, whichever of its totals was meant", () => {
  for (const t of ["28 scheduled monuments within 5 km.", "Five scheduled monuments within 2 km.", "23 scheduled monuments lie further out.", "802 existing turbines within 45 km.", "3 buildings are on the site and 30 are within 500 m.", "30 buildings lie within 500 m."]) assert.equal(verdicts(t), "agrees", t);
});
test("what can't be compared for certain is never corrected", () => {
  for (const t of ["Two more scheduled monuments lie to the north.", "About 25 scheduled monuments are near.", "40 listed buildings within 2 km.", "9 scheduled monuments within 3 km."]) { assert.equal(verdicts(t), "unclear", t); assert.equal(now(t), t); }
  assert.equal(verdicts("The site has 185 m turbines."), "", "a size isn't a count");
});
test("a site said to be inside, or covered by, what touches a sliver of it", () => {
  assert.equal(now("The site sits inside the Caithness and Sutherland Peatlands, which is an SAC, and it contains an SSSI."), "A small part of the site sits inside the Caithness and Sutherland Peatlands, which is an SAC, and it contains an SSSI.");
  assert.equal(now("- **Flood zones:** river flood zones (1 in 200 and 1 in 1,000 years) cover the site, so tracks need care."), "- **Flood zones:** river flood zones (1 in 200 and 1 in 1,000 years) cover a small part of the site, so tracks need care.");
});
test("one that's mostly inside, one whose share isn't recorded, and one already said in part are left alone", () => {
  assert.equal(verdicts("The site is inside the Oxford Green Belt."), "agrees");
  assert.equal(verdicts("The site lies within the World Heritage Site."), "unclear");
  for (const t of ["River flood zones cover part of the site.", "Flood zones cover 2% of the site.", "No SAC covers the site.", "The site sits inside an SSSI impact risk zone.", "The A83 runs across the site."]) assert.equal(now(t), t);
});
test("the record's own numbers", () => {
  assert.equal(countWithin(checks[0], { km: 2 }), 5); assert.equal(countWithin(checks[0], { km: 3 }), null, "no band ends there"); assert.equal(countWithin(checks[0], { km: 10 }), null, "past its reach");
  assert.equal(countWithin(checks[2], { on: true }), 3); assert.equal(shareOnSite(checks[4]).toFixed(3), "0.017");
});
test("a result's summary, gaps and reasons are put right, and each change is recorded where it was made", () => {
  const r = settleSaid({ summary: "Flood zones cover the site.", data_gaps: ["25 scheduled monuments in range need a setting study"], flags: [{ id: "F-01", why: "The site lies within an SAC." }, { id: "F-02" }] }, checks);
  assert.deepEqual(r.changed.map((c) => [c.where, c.check]), [["summary", "water.flood-zones"], ["gap", "heritage.scheduled-monuments"], ["F-01", "bio.sac"]]);
  assert.equal(r.flags[0].why, "A small part of the site lies within an SAC."); assert.equal(r.changed[2].said, "The site lies within an SAC."); assert.equal(r.flags[1].why, undefined);
});
console.log(`${n} said-check tests passed`);
