// What opens a contaminant linkage, and its rating, settled in code (js/linkages.js; F119, 23 Dec 2026).
import assert from "node:assert/strict";
import "../js/ntrrun.js"; // the trace loads through the run
import { readFileSync } from "node:fs";
import { openLinkages, linkageLines, writeUps, sourceWords } from "../js/linkages.js";

const study = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url))).skills_offered.find((x) => x.id === "contamination-desk-study");
// A site's records: [check, name, km, details, on the site]
function site(list, extra = []) {
  const rows = new Map(), by = new Map();
  list.forEach(([check, name, km, details = {}], i) => { const fid = `E${i + 1}`; rows.set(fid, { fid, name, distance_km: km, details }); by.set(check, [...(by.get(check) || []), { fid, name, distance_km: km }]); });
  return { study, rows, checks: [...[...by].map(([id, features]) => ({ id, label: id, topic: "ground-soil", state: "found", answer: "count_by_band", features })), ...extra] };
}
const map = "ground.gb-land-use", permit = "air.permitted-sites";
const old = (category, concern, accuracy_m = 150) => ({ category, concern, accuracy_m, years: "1888–1914" });
const brief = (L) => L.opened.map((k) => [k.kind, k.rating, k.confidence]);

// Strong: the position's accuracy is allowed for. Medium: as measured. Weak: never alone.
assert.deepEqual(brief(openLinkages(site([[map, "Tar Works", 0.4, old("chemical_tar_oil", "high")]]))), [["chemical, tar or oil works", "possible", "medium"]]);
assert.equal(openLinkages(site([[map, "Tar Works", 0.41, old("chemical_tar_oil", "high")]])).opened.length, 0);
assert.equal(openLinkages(site([[map, "Tar Works", 0.31, old("chemical_tar_oil", "high", 50)]])).opened.length, 0, "a better position is allowed less");
assert.equal(openLinkages(site([[map, "Pottery", 0.25, old("brick_tile_lime_cement", "medium")]])).opened.length, 1);
assert.equal(openLinkages(site([[map, "Pottery", 0.26, old("brick_tile_lime_cement", "medium")]])).opened.length, 0);
assert.equal(openLinkages(site([[map, "Corn Mill", 0, old("mill_other", "low")]])).opened.length, 0);

// Likely: a strong source on or next to the site; a rough position holds it to medium confidence, an official record doesn't.
assert.deepEqual(brief(openLinkages(site([[map, "Tannery", 0.05, old("tannery_leather", "high")]]))), [["tannery or leather works", "likely", "medium"]]);
assert.equal(openLinkages(site([[map, "Tannery", 0.06, old("tannery_leather", "high")]])).opened[0].rating, "possible");
assert.deepEqual(brief(openLinkages(site([["ground.landfill", "Old Tip", 0]]))), [["ground.landfill", "likely", "high"]]);
assert.deepEqual(brief(openLinkages(site([[permit, "Yard", 0, { licence_type: "75kte HCI Waste TS" }]]))).map((x) => x.slice(1)), [["possible", "high"]], "a permit is medium: possible, however near");
assert.deepEqual(brief(openLinkages(site([[permit, "Tip", 0.02, { licence_type: "Landfill taking other wastes" }]]))).map((x) => x.slice(1)), [["likely", "high"]], "but a landfill's permit is a landfill");
// A search area's outline isn't known, so nothing is next to the site.
assert.equal(openLinkages({ ...site([["ground.landfill", "Old Tip", 0]]), searchArea: true }).opened[0].rating, "possible");

// One kind is one linkage, whatever its number; the strongest and nearest lead; the order is the same whichever way the records come.
const many = [[map, "B Cement", 0.2, old("brick_tile_lime_cement", "medium")], [map, "A Cement", 0.18, old("brick_tile_lime_cement", "medium")], [map, "Far Cement", 0.44, old("brick_tile_lime_cement", "medium")], [map, "Gas Works", 0.18, old("gas_works", "high")]];
const L = openLinkages(site(many));
assert.deepEqual(L.opened.map((k) => [k.id, k.kind, k.members.map((m) => m.name)]), [["S1", "gas works", ["Gas Works"]], ["S2", "brick, tile, lime or cement works", ["A Cement", "B Cement"]]]);
assert.deepEqual(openLinkages(site([...many].reverse())).opened.map((k) => k.members.map((m) => m.name)), L.opened.map((k) => k.members.map((m) => m.name)));
// A coal mining zone and an old shaft are one matter; the zone alone opens one too, never likely.
const zone = { id: "hazards.coal-mining", label: "Coal mining: development high risk area", topic: "hazards", state: "found", answer: "inside", inside: true };
const mine = openLinkages(site([[map, "Old Shaft", 0.09, old("mine_shaft", "medium")]], [zone]));
assert.deepEqual(brief(mine), [["mine or shaft", "possible", "medium"]]); assert.equal(mine.opened[0].members.length, 2);
assert.deepEqual(brief(openLinkages(site([], [zone]))), [["coal mining", "possible", "medium"]]);
// Pathways and receptors open nothing; nor does a check that wasn't answered. More than the most is said, not lost.
assert.equal(openLinkages(site([["community.schools", "School", 0]], [{ id: "ground.landfill", state: "not_checked", features: [] }])).opened.length, 0);
const eight = ["gas_works", "chemical_tar_oil", "tannery_leather", "waste_sewage_refuse", "metal_works_foundry", "textile_dye_bleach", "engineering_works", "railway_land"].map((k, i) => [map, k, 0.1, old(k, i < 6 ? "high" : "medium")]);
const E = openLinkages(site(eight)); assert.equal(E.opened.length, 6); assert.deepEqual(E.more.map((k) => k.kind), ["engineering works", "railway land"]);
assert.match(linkageLines(E), /engineering works/);
// A study with no rule leaves it to the AI.
assert.equal(openLinkages({ study: { ...study, linkage_rule: undefined } }), null); assert.equal(linkageLines(null), "");

// What the AI is told: ids, plain kinds, how good a position is; and that nothing opened one.
const told = linkageLines(L);
assert.match(told, /S1, gas works \(possible, medium confidence\): E4 Gas Works 180 m, position good to about 150 m, 1888–1914/);
assert.match(told, /S2, .*Further off: E3 Far Cement 440 m/);
assert.match(linkageLines(openLinkages(site([[map, "Pottery", 0.3, old("brick_tile_lime_cement", "medium")]]))), /No record opens a linkage[\s\S]*not a linkage[\s\S]*Pottery 300 m/);

// The write-ups: the AI's words, code's source, rating, confidence and evidence, whatever it wrote for them.
const wrote = [{ source_id: "s2", risk: "Lime", linkage: { source: "fuel tanks", pathway: "soil", receptor: "pupils", rating: "likely" }, confidence: "high", severity: "medium", evidence: ["E9", "E3", "[E4]"], why: "w", next_step: "n", doubt: " a weak  source " }, { risk: "Radon", evidence: ["E9"] }, { source_id: "S2", risk: "again", evidence: [] }, { risk: "From the person's layer", linkage: { rating: "likely" }, evidence: [{ id: "[e20]" }] }];
const w = writeUps(L, wrote, (id) => id === "E20");
assert.deepEqual(w.flags.map((f) => f.linkage.rating), ["possible", "possible", "possible"]);
assert.deepEqual(w.flags[1].linkage, { source: "Brick, tile, lime or cement works: A Cement and B Cement", pathway: "soil", receptor: "pupils", rating: "possible", opened: "S2", doubt: "a weak source" });
assert.equal(w.flags[1].confidence, "medium"); assert.deepEqual(w.flags[1].evidence, ["E2", "E1", "E9"]);
// E3 is further off and E4 is another linkage's: the AI can't add a source.
assert.match(w.flags[0].why, /didn't write it up/); assert.equal(w.unwritten, 1);
assert.deepEqual(w.set_aside, ["Radon", "again"]);
assert.equal(writeUps(L, null).flags.length, 2, "a reply with no flags still leaves the linkages");
assert.ok(sourceWords({ kind: "mine or shaft", members: Array.from({ length: 9 }, (_, i) => ({ name: `A very long name for an old pit, number ${i}` })) }).length <= 160);
// The record's order is the rule's, whatever severity the AI gave.
const flag = (opened, severity) => ({ risk: opened || "own", linkage: { rating: "possible", ...(opened ? { opened } : {}) }, severity, confidence: "medium", evidence: ["E1"] });
const { traceResult } = await import("../js/run/trace.js");
const ev = [{ properties: { fid: "E1", name: "x", distance_km: 1 } }];
assert.deepEqual(traceResult([flag("S2", "high"), flag(null, "high"), flag("S1", "low")], ev, { asset: null }).flags.map((f) => f.risk), ["S1", "S2", "own"]);
assert.deepEqual(traceResult([{ ...flag(null, "low"), risk: "a" }, { ...flag(null, "high"), risk: "b" }], ev, { asset: null }).flags.map((f) => f.risk), ["b", "a"], "a study without the rule keeps severity's order");
console.log("linkage tests passed");
