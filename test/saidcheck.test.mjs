// The AI review's words held against the record (js/saidcheck.js, V3, 22 Dec 2026). The sentences are real ones from gate
// runs, right and wrong, with the counts and shares their records had.
import assert from "node:assert/strict";
import { claimsIn, correctSaid, leftOut, settleSaid } from "../js/saidcheck.js";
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
test("a right sentence is never turned into a wrong one (the cold read before v4)", () => {
  const more = [...checks, { id: "community.schools", label: "Schools", state: "found", reach_km: 2, count: 12, bands: [{ count: 0 }, band(0, 2, 12)] }, { id: "material.substations", label: "Substations", state: "found", reach_km: 5, count: 4, bands: [{ count: 0 }, band(0, 5, 4)] }];
  for (const t of [
    // Some of them, or the scheme's own, or counted somewhere the record can't say.
    "Three scheduled monuments are intervisible with the ridge and need a setting assessment.", "Two scheduled monuments lie north of the site.",
    "Three scheduled monuments within 5 km are intervisible with the ridge.", "The setting of three scheduled monuments within 5 km, all on high ground, could change.",
    "The proposed 15 turbines would be seen alongside existing wind farms.", "The scheme is for 15 turbines up to 185 m to tip.", "15 turbines are proposed within the site.",
    "The project includes 2 substations on the site.", "Only one school is within walking distance.", "One school lies within 2 km.", "Two scheduled monuments lie within 2 km of the village.", "The site falls within 2 SSSI impact risk zones.",
    // Near it, part of it, or something else that covers the site.
    "The site lies within Flood Zone 1, with Flood Zones 2 and 3 along the burn.", "Flood Zone 1 covers the site.", "The site is within 2 km of the River Oykel SAC.", "It is within 6 km of a second SAC.", "It lies within an SAC.",
    "The site is inside the catchment of the River Tweed SAC.", "The site lies within the River Tweed SAC catchment.", "The site lies within Highland, close to an SAC.",
    "The SSSI clips the north-east corner, while deep peat is mapped across the site.", "Deep peat and flood zones cover the site.", "The buffer around the SAC covers the site.", "Flood zones cover the site access.", "The track crosses an SSSI, and forestry is mapped across the site.",
  ]) assert.equal(correctSaid(t, more).text, t);
});
test("the forms real reviews used are still put right", () => {
  for (const [t, to] of [
    ["The site lies within West Halladale SSSI, with East Halladale and Strathy Coast SSSIs close by.", "A small part of the site lies within West Halladale SSSI, with East Halladale and Strathy Coast SSSIs close by."],
    ["Peatland designated sites (SAC, SSSI) cover the site.", "Peatland designated sites (SAC, SSSI) cover a small part of the site."],
    ["Medium and low likelihood river flood zones are mapped over the site.", "Medium and low likelihood river flood zones are mapped over a small part of the site."],
    ["**Nearby:** a local landscape designation, two scheduled monuments and a listed church within about 2 km, and past quarry workings.", "**Nearby:** a local landscape designation, five scheduled monuments and a listed church within about 2 km, and past quarry workings."],
  ]) assert.equal(now(t), to);
});
test("two counts in one sentence: only the wrong one changes, wherever its digits also turn up (25 Dec)", () => {
  assert.equal(now("There are 28 scheduled monuments within 5 km, and 8 scheduled monuments within 2 km."), "There are 28 scheduled monuments within 5 km, and 5 scheduled monuments within 2 km.");
  assert.equal(now("5 scheduled monuments lie within 2 km, and 5 scheduled monuments lie within 5 km."), "5 scheduled monuments lie within 2 km, and 28 scheduled monuments lie within 5 km.");
  const both = correctSaid("There are 25 scheduled monuments within 5 km, and 8 scheduled monuments within 2 km.", checks);
  assert.equal(both.text, "There are 28 scheduled monuments within 5 km, and 5 scheduled monuments within 2 km.", "both wrong: both put right");
  assert.deepEqual(both.changes.map((c) => c.record), [28, 5]);
  assert.equal(now("Flood zones cover the site. Flood zones cover the site."), "Flood zones cover a small part of the site. Flood zones cover a small part of the site.", "said twice");
});
const wide = [...checks,
  { id: "bio.ancient-woodland", label: "Ancient woodland", state: "found", reach_km: 1, count: 26, bands: [{ count: 8 }, band(0, 1, 18)], features: [{ distance_km: 0, site_share: 0.01 }] },
  { id: "water.watercourses", label: "Rivers, streams and ditches", state: "found", reach_km: 0.5, count: 11, bands: [{ count: 4 }, band(0, 0.5, 7)] },
  { id: "hazards.coal-mining", label: "Coal mining: development high risk area", state: "found", site_share: 0.0007 },
  { id: "heritage.parks-gardens", label: "Registered parks and gardens", state: "found", reach_km: 2, count: 1, bands: [{ count: 1 }], features: [{ distance_km: 0, site_share: 0.441 }] },
];
const put = (t, own) => correctSaid(t, wide, own).text;
test("a part written as the whole in the other words reviews use (F139)", () => {
  for (const [t, to] of [
    ["The site lies in a coal development high-risk area.", "A small part of the site lies in a coal development high-risk area."],
    ["The whole site is within the coal development high-risk area.", "A small part of the site is within the coal development high-risk area."],
    ["The whole site is inside the Oxford Green Belt.", "Most of the site is inside the Oxford Green Belt."],
    ["Most of the site lies in the registered park.", "Part of the site lies in the registered park."],
    ["Flood zones cover the whole site.", "Flood zones cover a small part of the site."],
  ]) assert.equal(put(t), to);
  assert.equal(put("The designation covers the site, so works need consent.", "bio.sac"), "The designation covers a small part of the site, so works need consent.");
  assert.equal(put("The designation covers the site, so works need consent."), "The designation covers the site, so works need consent.", "whose, if no flag says");
});
test("counts of the kinds only a few of which the review is shown (F141)", () => {
  assert.equal(put("Three ancient woodlands are on the site."), "Eight ancient woodlands are on the site.");
  assert.equal(put("3 watercourses are on the site."), "4 watercourses are on the site.");
});
test("right sentences in the new words stay as they are", () => {
  for (const t of ["Four watercourses and lochs within 500 m.", "Three ancient woodlands on the site are over 5 ha.", "Three ancient woodlands on the site's northern edge would be affected.", "Most of the site is in the Green Belt.", "The site is in range of three SPAs.", "The site is in Flood Zone 1.",
    "The site is in an SAC catchment.", "The site lies in England, near an SAC.", "The site is partly in a coal development high-risk area.", "The site is not in a coal development high-risk area.", "Whether the site is in a coal development high-risk area isn't known.", "If the site is in an SAC, a licence is needed.",
    "Three watercourses along the boundary can't be placed as on or off the site.", "The whole site is Class 2.", "Two of the ancient woodlands are on the site.", "The largest three ancient woodlands are on the site.", "Bird flight across the site isn't covered by the SPA."]) assert.equal(put(t), t);
});
test("kilometres written as metres (F141): only a part of a metre that is a distance in the record", () => {
  const c = [{ id: "heritage.scheduled-monuments", state: "found", features: [{ distance_km: 0.19 }, { distance_km: 0.21 }] }];
  assert.equal(correctSaid("The monument lies 0.19 m from the edge, the bridge at 0.21 m.", c).text, "The monument lies 190 m from the edge, the bridge at 210 m.");
  for (const t of ["Flood depths of 0.3 m are possible.", "It is 0.19 km away.", "A bank 0.19 m high.", "It is 10.19 m away."]) assert.equal(correctSaid(t, c).text, t);
});
test("part metres that are a depth, a height or a survey stay as written, whatever lies that many kilometres off (the cold read before v5)", () => {
  const c = [{ id: "heritage.listed-buildings", state: "found", features: [0.19, 0.25, 0.31, 0.48].map((distance_km) => ({ distance_km })) }];
  for (const t of ["Peat deeper than 0.5 m is a carbon-rich soil.", "Peat of 0.5 m or more.", "Flood depths of 0.3 m or more are modelled.", "LiDAR at 0.5 m shows ridge and furrow.", "LiDAR at 0.25 m shows banks.", "The peat is 0.25 m.", "Sea level rise of 0.31 m is planned for.", "A 0.5 m LiDAR survey."]) assert.equal(correctSaid(t, c).text, t);
  assert.equal(correctSaid("A school is about 0.2 m away.", c).text, "A school is about 200 m away.");
  assert.equal(correctSaid("Peat is likely. The mill is 0.25 m north of the site.", c).text, "Peat is likely. The mill is 250 m north of the site.");
});
test("what's on the site and left out of the summary, or named only as nearby, is added from the record (F140)", () => {
  const some = wide.filter((c) => ["heritage.parks-gardens", "bio.ancient-woodland"].includes(c.id));
  assert.deepEqual(leftOut("A conservation area and a registered park, all nearby.\nEight ancient woodlands are on the site.", some).map((x) => x.words), ["Registered parks and gardens (1, 44% of the site)"]);
  assert.deepEqual(leftOut("**On the site:** a registered park (44%) and ancient woodland.", some), []);
  assert.deepEqual(leftOut("**On the site**\n- A registered park.\n- Ancient woodland.", some), [], "a heading speaks for its bullets");
  assert.deepEqual(leftOut("**On the site**\n- A registered park.\n\n**Nearby**\n- Ancient woodland.", some).map((x) => x.check), ["bio.ancient-woodland"]);
  const r = settleSaid({ summary: "The registered park is nearby." }, some, { screen: true });
  assert.equal(r.summary, "The registered park is nearby.\n\n**Also on the site, from the checks:** Ancient woodland (8, 1% of the site); Registered parks and gardens (1, 44% of the site).");
  assert.equal(r.changed[0].said, null);
  assert.equal(settleSaid({ summary: "The registered park is nearby." }, some).summary, "The registered park is nearby.", "a study or a budget has its own summary");
});
test("the record's own numbers", () => {
  assert.equal(countWithin(checks[0], { km: 2 }), 5); assert.equal(countWithin(checks[0], { km: 3 }), null, "no band ends there"); assert.equal(countWithin(checks[0], { km: 10 }), null, "past its reach");
  assert.equal(countWithin(checks[2], { on: true }), 3); assert.equal(shareOnSite(checks[4]).toFixed(3), "0.017");
});
test("a result's summary, gaps and reasons are put right, and each change is recorded where it was made", () => {
  const r = settleSaid({ summary: "Flood zones cover the site.", data_gaps: ["25 scheduled monuments in range, so a setting study is needed"], flags: [{ id: "F-01", why: "The site lies within an SAC." }, { id: "F-02" }] }, checks);
  assert.deepEqual(r.changed.map((c) => [c.where, c.check]), [["summary", "water.flood-zones"], ["gap", "heritage.scheduled-monuments"], ["F-01", "bio.sac"]]);
  assert.equal(r.flags[0].why, "A small part of the site lies within an SAC."); assert.equal(r.changed[2].said, "The site lies within an SAC."); assert.equal(r.flags[1].why, undefined);
});
console.log(`${n} said-check tests passed`);
