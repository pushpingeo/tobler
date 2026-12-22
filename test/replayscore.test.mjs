// The replay gate's scoring (scripts/replay-score.mjs), on made-up run records. The real replay set's answers are
// in eval/replay/ and aren't read here.
import assert from "node:assert/strict";
import { checksFor, sameName, nameTokens, inPlace, consonantKey, namedDifferently, namedByCouncil, sameRoadNumber, scoreFact, scoreSite, regressions, gateReport, belowThreshold } from "../scripts/replay-score.mjs";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };

const ev = (name, dataset, km) => ({ type: "Feature", geometry: null, properties: { role: "evidence", name, dataset, distance_km: km } });
const record = (checks, evidence = []) => ({ tobler_run: { checks }, features: [{ type: "Feature", properties: { role: "site" } }, ...evidence] });
const chk = (id, state, dataset, extra = {}) => ({ id, state, reach_km: 10, sources: [{ dataset, state: state === "not_checked" ? "not_checked" : "answered" }], ...extra });
const fact = (o) => ({ feature: "X", kind: "SAC", relation: "on_site", distance_km: null, weight: "must", ...o });

test("kinds map to checks; combined kinds take both; unknown kinds have none", () => {
  assert.deepEqual(checksFor("SAC / SSSI").ids, ["bio.sac", "bio.national-sites"]);
  assert.equal(checksFor("SAC / SSSI").mode, "name");
  assert.equal(checksFor("homes").mode, "class");
  assert.deepEqual(checksFor("core path").ids, []);
  assert.deepEqual(checksFor("potential SPA").ids, ["bio.spa"]);
  // F80: a zone kind goes to what it guards, read from the fact's name; an aerodrome's stays with the aerodrome check.
  assert.deepEqual(checksFor("safeguarding zone", null, "Major hazard pipeline consultation zone").ids, ["material.pipelines"]);
  assert.deepEqual(checksFor("technical safeguarding", null, "Gas pipeline (HSE consultation zone)").ids, ["material.pipelines"]);
  assert.deepEqual(checksFor("safeguarding zone", null, "Eskdalemuir seismic array (consultation zone)").ids, ["material.aerodrome-safeguarding"]);
  assert.deepEqual(checksFor("aerodrome safeguarding", null, "Pipeline Road airfield").ids, ["material.aerodrome-safeguarding"]);
  assert.deepEqual(checksFor("safeguarding zone").ids, ["material.aerodrome-safeguarding"]);
});

test("names match on their distinctive words, not the designation words", () => {
  assert.ok(sameName("Caithness and Sutherland Peatlands SAC", "Caithness & Sutherland Peatlands"));
  assert.ok(sameName("East Halladale Flows Wild Land Area", "East Halladale Flows"));
  assert.ok(sameName("Halladale Bridge hut circles (SM3304)", "Halladale Bridge, hut circles 700m NNW of"));
  assert.ok(!sameName("Caithness Lochs SPA", "Caithness and Sutherland Peatlands"), "one shared word isn't a match");
  assert.ok(!sameName("A836", "A83"), "road numbers match exactly");
  assert.ok(sameName("Lochgoin Monument (LB12509)", "Lochgoyn Monument"), "a long word may differ by one letter");
  assert.ok(sameName("Thame Lane railway bridge (Grade II)", "Thame Lane Bridge (DCL5657)"), "one extra word in a name of three or more");
  assert.ok(!sameName("Loch Ulagadale", "Loch Ulladale Farm"), "two-word names get no allowance for a missing word");
  assert.ok(!sameName("Moss", "Mose"), "short words must match exactly");
  assert.deepEqual(nameTokens("Residential properties"), ["residential", "properties"]);
  assert.deepEqual(nameTokens("Special Area of Conservation"), []);
});

test("in place: closer than a turbine-measured distance is fine; much further isn't", () => {
  assert.ok(inPlace({ relation: "distance", distance_km: 3 }, 2.1));
  assert.ok(inPlace({ relation: "distance", distance_km: 3 }, 3.8));
  assert.ok(!inPlace({ relation: "distance", distance_km: 3 }, 4.5));
  assert.ok(inPlace({ relation: "adjacent" }, 0.3));
  assert.ok(!inPlace({ relation: "on_site" }, 0.2));
});

test("found, found elsewhere, missed and not checked are told apart", () => {
  const ds = "Special Areas of Conservation (Scotland)";
  const f = fact({ feature: "Caithness and Sutherland Peatlands SAC" });
  assert.equal(scoreFact(f, record([chk("bio.sac", "found", ds)], [ev("Caithness and Sutherland Peatlands", ds, 0)])).outcome, "found");
  assert.equal(scoreFact(f, record([chk("bio.sac", "found", ds)], [ev("Caithness and Sutherland Peatlands", ds, 1.2)])).outcome, "found_elsewhere");
  assert.equal(scoreFact(f, record([chk("bio.sac", "found", ds)], [ev("River Thurso", ds, 2)])).outcome, "missed");
  assert.equal(scoreFact(f, record([chk("bio.sac", "none", ds)])).outcome, "missed");
  assert.equal(scoreFact(f, record([chk("bio.sac", "not_checked", ds, { why: "NatureScot didn't answer" })])).outcome, "not_checked");
  assert.equal(scoreFact(f, record([])).outcome, "check_not_run");
  assert.equal(scoreFact(fact({ kind: "core path" }), record([])).outcome, "no_check");
});

test("named differently: same consonants once the fact's kind word, spaces and vowels are set aside", () => {
  // Made-up names in the shape of the drift seen: vowels change, words join or split.
  // Named by its council (9 Dec): the document's "East Ayrshire Local Landscape Area" is the layer's "Uplands and
  // Moorlands", whose local_authority is East Ayrshire. Only the whole council name, only a council or authority field.
  const lla = (council) => ({ name: "Uplands and Moorlands", details: { site_name: "Uplands and Moorlands", local_authority: council } });
  assert.ok(namedByCouncil({ feature: "East Ayrshire Local Landscape Area", kind: "local landscape designation" }, lla("East Ayrshire")));
  assert.ok(!namedByCouncil({ feature: "East Ayrshire Local Landscape Area" }, lla("South Ayrshire")), "another council");
  assert.ok(!namedByCouncil({ feature: "Ayrshire Local Landscape Area" }, lla("East Ayrshire")), "part of a council name");
  assert.ok(!namedByCouncil({ feature: "Local Landscape Area" }, lla("East Ayrshire")), "no council named");
  assert.ok(!namedByCouncil({ feature: "East Ayrshire Local Landscape Area" }, { name: "x", details: { site_name: "East Ayrshire" } }), "not a council field");
  assert.ok(namedDifferently({ feature: "Loch Achadale", kind: "loch" }, "Loch Achadail"));
  assert.ok(namedDifferently({ feature: "Lochbrae Reservoir", kind: "reservoir" }, "Loch Brae"));
  assert.ok(namedDifferently({ feature: "Allt na Mhorag", kind: "watercourse" }, "Allt na Mhòrag"), "accents fold");
  assert.ok(!namedDifferently({ feature: "Loch Achadale", kind: "loch" }, "Loch Achadale Farm"), "an extra word is another place");
  assert.ok(!namedDifferently({ feature: "Glenbarr Burn", kind: "watercourse" }, "Stream"), "a generic name never stands in");
  assert.ok(!namedDifferently({ feature: "Unnamed burn", kind: "watercourse" }, "Water body"));
  assert.ok(!namedDifferently({ feature: "A836", kind: "A road" }, "A863"), "numbers never");
  assert.equal(consonantKey("Loch Ard", "loch"), null, "too short to say: fewer than four consonants");
});

test("named differently counts as found only where the document puts it, and says so", () => {
  const ds = "OpenStreetMap: water bodies";
  const f = fact({ feature: "Loch Achadale", kind: "loch", relation: "adjacent" });
  const near = scoreFact(f, record([chk("water.water-bodies", "found", ds)], [ev("Lake", ds, 0), ev("Loch Achadail", ds, 0)]));
  assert.equal(near.outcome, "found");
  assert.equal(near.named_differently, true);
  assert.equal(near.name, "Loch Achadail");
  const far = scoreFact(f, record([chk("water.water-bodies", "found", ds)], [ev("Loch Achadail", ds, 3)]));
  assert.equal(far.outcome, "missed", "named differently and somewhere else is not the same loch");
  const exact = scoreFact(f, record([chk("water.water-bodies", "found", ds)], [ev("Loch Achadale", ds, 0)]));
  assert.equal(exact.named_differently, undefined, "a plain name match isn't flagged");
  const other = scoreFact(f, record([chk("water.water-bodies", "found", ds)], [ev("Loch Garvan", ds, 0)]));
  assert.equal(other.outcome, "missed", "a different real name is another loch");
  const site = scoreSite({ id: "T1", name: "Test", expected: [f] }, record([chk("water.water-bodies", "found", ds)], [ev("Loch Achadail", ds, 0)]));
  assert.equal(site.must.surfaced, 1);
  assert.equal(site.must.named_differently, 1);
  const rep = gateReport([site]);
  assert.match(rep, /1 named differently/);
  assert.match(rep, /## Found, named differently[\s\S]*Loch Achadale \(next to\): run has Loch Achadail, 0 km/);
});

test("by position alone: an unnamed feature of the same check, on the site or next to it only", () => {
  const ds = "OpenStreetMap: rivers";
  const burn = fact({ feature: "Allt Beag (headwaters)", kind: "watercourse", relation: "on_site" });
  const on = scoreFact(burn, record([chk("water.watercourses", "found", ds)], [ev("Stream", ds, 0), ev("River Dulnain", ds, 0)]));
  assert.equal(on.outcome, "found");
  assert.equal(on.by_position, true);
  assert.equal(on.name, "Stream");
  assert.equal(scoreFact(burn, record([chk("water.watercourses", "found", ds)], [ev("River Dulnain", ds, 0)])).outcome, "missed", "named, and another name");
  assert.equal(scoreFact(burn, record([chk("water.watercourses", "found", ds)], [ev("Stream", ds, 0.3)])).outcome, "missed", "not on the site");
  assert.equal(scoreFact(burn, record([chk("water.watercourses", "found", ds)], [ev("Stream", "SACs", 0)])).outcome, "missed", "another check's feature");
  const far = fact({ feature: "Allt Beag", kind: "watercourse", relation: "distance", distance_km: 3 });
  assert.equal(scoreFact(far, record([chk("water.watercourses", "found", ds)], [ev("Stream", ds, 1)])).outcome, "missed", "further out, position says too little");
  const named = scoreFact(burn, record([chk("water.watercourses", "found", ds)], [ev("Allt Beag", ds, 0), ev("Stream", ds, 0)]));
  assert.equal(named.by_position, undefined, "a name match wins");
  const site = scoreSite({ id: "T2", name: "Test", expected: [burn] }, record([chk("water.watercourses", "found", ds)], [ev("Stream", ds, 0)]));
  assert.equal(site.must.by_position, 1);
  assert.match(gateReport([site]), /1 by position alone[\s\S]*## Found by position alone[\s\S]*Allt Beag \(headwaters\) \(on site\): the source has an unnamed Stream, 0 km/);
});

test("evidence counts only from the check's own datasets", () => {
  const f = fact({ feature: "Caithness and Sutherland Peatlands SAC" });
  const r = record([chk("bio.sac", "none", "SACs")], [ev("Caithness and Sutherland Peatlands", "SPAs", 0)]);
  assert.equal(scoreFact(f, r).outcome, "missed", "an SPA of the same name isn't the SAC");
});

test("beyond reach when the check didn't look out as far as the document", () => {
  const f = fact({ kind: "scheduled monument", feature: "The Borg", relation: "within", distance_km: 10 });
  assert.equal(scoreFact(f, record([chk("heritage.scheduled-monuments", "found", "SM", { reach_km: 5 })])).outcome, "beyond_reach");
});

test("class facts: homes by any feature, peat by its classes", () => {
  const homes = fact({ feature: "27 Upper Bighouse (nearest house)", kind: "homes", relation: "distance", distance_km: 1 });
  assert.equal(scoreFact(homes, record([chk("community.homes", "found", "OSM buildings")], [ev("house", "OSM buildings", 0.8)])).outcome, "found");
  const peat = fact({ feature: "Blanket bog", kind: "peat habitat" });
  assert.equal(scoreFact(peat, record([chk("ground.peat", "found", "Carbon and peatland 2016", { classes: [{ label: "Class 1", on_site: true }] })])).outcome, "found");
  assert.equal(scoreFact(peat, record([chk("ground.peat", "found", "Carbon and peatland 2016", { classes: [{ label: "Class 1", on_site: false, nearest_km: 2 }] })])).outcome, "found_elsewhere");
});

test("none expected: agrees, or contradicted by a feature within the distance", () => {
  const f = { feature: "Residential properties", kind: "homes", relation: "absent", distance_km: 1, weight: "none_expected" };
  assert.equal(scoreFact(f, record([chk("community.homes", "found", "B")], [ev("house", "B", 1.6)])).outcome, "agrees");
  assert.equal(scoreFact(f, record([chk("community.homes", "found", "B")], [ev("house", "B", 0.4)])).outcome, "contradicted");
  assert.equal(scoreFact(f, record([chk("community.homes", "not_checked", "B")])).outcome, "not_checked");
});

test("a site's recall leaves gaps out of the denominator, and regressions are found", () => {
  const ds = "SAC";
  const exp = { id: "T1", name: "Test", expected: [
    fact({ feature: "Alpha Moss SAC" }), fact({ feature: "Beta Moss SAC" }), fact({ kind: "core path", feature: "Path" }),
  ] };
  const s1 = scoreSite(exp, record([chk("bio.sac", "found", ds)], [ev("Alpha Moss", ds, 0), ev("Beta Moss", ds, 0)]));
  const s2 = scoreSite(exp, record([chk("bio.sac", "found", ds)], [ev("Alpha Moss", ds, 0)]));
  assert.equal(s1.must.recall, 1);
  assert.equal(s2.must.scored, 2); assert.equal(s2.must.surfaced, 1); assert.equal(s2.must.no_check, 1);
  assert.deepEqual(regressions([s2], [s1]), ["T1: Beta Moss SAC was found, now missed"]);
  assert.deepEqual(regressions([s2], null), []);
  const md = gateReport([s2], { label: "test", regressed: regressions([s2], [s1]) });
  assert.match(md, /1 of 2 that Tobler has a check for \(50%\)/);
  assert.match(md, /T1: \*\*Beta Moss SAC\*\* \(SAC, on site\): missed/);
  // The threshold: a missed must fact fails it; a gap (no check) never does.
  assert.deepEqual(belowThreshold([s1]), []);
  assert.deepEqual(belowThreshold([s2]), ["T1: Beta Moss SAC missed"]);
  assert.match(md, /Threshold \(every must fact with a check surfaced\):\*\* failed, 1 not surfaced/);
  assert.match(gateReport([s1]), /Threshold \(every must fact with a check surfaced\):\*\* met/);
});

test("country gates: the country kinds apply only to a sheet with a country, so the UK set scores as before", () => {
  assert.deepEqual(checksFor("Natura 2000 site").ids, []);
  assert.deepEqual(checksFor("Natura 2000 site", "NL").ids, ["bio.sac", "bio.spa"]);
  assert.deepEqual(checksFor("landfill").ids, []);
  assert.deepEqual(checksFor("landfill", "AU").ids, ["ground.landfill"]);
  assert.equal(checksFor("bushfire prone area", "AU").mode, "class");
  assert.deepEqual(checksFor("wetland", "US").ids, []);
  // A UK kind keeps its UK check when a country is given.
  assert.deepEqual(checksFor("SAC", "NL").ids, ["bio.sac"]);
  const f = { feature: "Bushfire prone area", kind: "bushfire prone area", relation: "on_site", distance_km: 0, weight: "must" };
  assert.equal(scoreSite({ id: "X", name: "x", expected: [f] }, record([])).rows[0].outcome, "no_check");
  assert.equal(scoreSite({ id: "X", name: "x", country: "AU", expected: [f] }, record([])).rows[0].outcome, "check_not_run");
});

test("a numbered road: the document spells it out, the source gives its number (22 Dec, H19 and F95)", () => {
  const road = (feature, relation = "on_site") => fact({ feature, kind: "road", relation });
  assert.ok(sameRoadNumber(road("Interstate 10"), "I 10 (Pearl Harbor Memorial Highway)"));
  assert.ok(sameRoadNumber(road("State Route 95"), "US 95 / AZ 95 (San Luis–Yuma–Quartzsite Highway)"));
  assert.ok(sameRoadNumber(road("New York State Route 12E"), "NY 12E"));
  assert.ok(!sameRoadNumber(road("Case Road"), "NY 12E"), "a road with no number never matches by number");
  assert.ok(!sameRoadNumber(road("A9"), "M9"), "the A9 is not the M9");
  assert.ok(!sameRoadNumber(road("A83"), "A836 (High Street)"));
  assert.ok(!sameRoadNumber(fact({ feature: "Interstate 10", kind: "river" }), "I 10"), "roads only");
  // In a run: found and flagged where the document puts it; not found from 235 m when the document says on site.
  const rec = (km) => record([chk("material.main-roads", "found", "OSM roads")], [ev("I 10 (Pearl Harbor Memorial Highway)", "OSM roads", km)]);
  const on = scoreFact(road("Interstate 10"), rec(0));
  assert.equal(on.outcome, "found");
  assert.equal(on.named_differently, true);
  assert.equal(scoreFact(road("Interstate 10"), rec(0.235)).outcome, "missed");
});

console.log(`${n} replay-score tests passed`);
