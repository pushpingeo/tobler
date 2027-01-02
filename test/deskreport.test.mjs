// The desk study's report in the new shape: what it says (js/deskreport.js) and the old map editions (js/oldmaps.js). V3, V7.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deskRecord } from "./fixtures/desk-record.mjs";
import * as D from "../js/deskreport.js";
import * as O from "../js/oldmaps.js";
import { oldMapPictures, OLD_MAP_PICTURES } from "../js/config.js";
let passed = 0; const test = (n, f) => { f(); passed++; console.log(`ok ${n}`); };
const rec = await deskRecord(), run = rec.tobler_run, clone = (x) => structuredClone(x);
const ask = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url))).skills_offered.find((x) => x.id === "contamination-desk-study");

test("the opening is code's: the decision, the sources by name and distance, what couldn't be read", () => {
  const o = D.opening(run);
  assert.equal(o.lead, "Possible linkages: investigate.");
  assert.match(o.text, /^Two possible contaminant linkages were found, and none is confirmed\. /);
  assert.match(o.text, /Wharf Lane Transfer Station \(on site\) and Partridge Gas Works \(within 150 m\)/);
  assert.match(o.text, /One source record couldn't be read: water pollution incidents\./);
  // Nothing the AI wrote is in it, so the same record always opens the same way.
  const other = clone(run); other.decision.why = "SOMETHING ELSE"; other.summary = "SOMETHING ELSE"; other.flags.forEach((f) => { f.why = f.risk = "SOMETHING ELSE"; });
  assert.deepEqual(D.opening(other), o);
});
test("with no linkage it never says the ground is clean", () => {
  const r = clone(run); r.flags = [];
  assert.match(D.opening(r).text, /No linkage was found in the records that could be read\. That isn't a clean bill of health: .* One source record couldn't be read/);
});
test("a linkage that cites no mapped source says so, not its receptor's distance", () => {
  const r = clone(run); r.flags[0].evidence = [{ fid: "S1", name: "A school", distance_km: 0.01 }];
  assert.equal(D.linkages(r)[0].figure, "Not mapped");
  assert.equal(D.linkages(run)[0].figure, "Within 150 m", "a label good to 150 m never says 30 m");
  assert.equal(D.linkages(run)[1].figure, "On the site");
});
test("the card's line names a linkage's source and where it is, never the nearest thing cited (F185)", () => {
  assert.equal(D.sourceLine(run, run.flags[0]), "Partridge Gas Works within 150 m");
  assert.equal(D.sourceLine(run, run.flags[1]), "Wharf Lane Transfer Station on the site");
  // The site is in a flood zone, cited for the pathway: it read "on or touching the site".
  const wet = clone(run.flags[0]); wet.nearest_km = 0; wet.evidence.push({ check: "water.flood-zones", name: "Flood zones: on the site", distance_km: 0 });
  assert.equal(D.sourceLine(run, wet), "Partridge Gas Works within 150 m");
  const two = clone(run.flags[0]); two.evidence.push({ fid: "E3", name: "Old Quarry", distance_km: 0.4, relation: "outside", precision_m: 150 });
  assert.equal(D.sourceLine(run, two), "Partridge Gas Works within 150 m, and 1 more");
  const far = clone(two); far.evidence = far.evidence.filter((e) => e.fid === "E3"); assert.match(D.sourceLine(run, far), /^Old Quarry 400 m away$/);
  const rough = clone(run.flags[0]); Object.assign(rough.evidence.find((e) => e.fid === "E1"), { distance_km: 0, relation: "within", precision_m: 150 });
  assert.equal(D.sourceLine(run, rough), "Partridge Gas Works mapped on the site", "an old map's point, good to 150 m, is never flatly on the site");
});
test("a source that's an area the site lies in is said with its share, on the card and in the report, never \"not mapped\"", () => {
  const r = clone(run), coal = { id: "hazards.coal-mining", topic: "hazards", label: "Coal mining: development high risk area", answer: "inside", state: "found", inside: true, site_share: 0.35, source: {}, sources: [] };
  r.checks.push(coal); r.study.groups.find((g) => g.id === "sources").checks.push(coal.id);
  r.flags[0].evidence = [{ check: coal.id, name: "Coal mining", distance_km: 0 }];
  const words = D.sourceLine(r, r.flags[0]); assert.equal(words, "coal mining: development high risk area, 35% of the site");
  assert.equal(D.linkages(r)[0].figure, "35% of the site");
  r.flags[0].evidence = []; assert.equal(D.sourceLine(r, r.flags[0]), "no source located");
});
test("the table holds every source, a linkage's always, and counts what it leaves out", () => {
  const all = D.sourceRows(run); assert.deepEqual(all.rows.map((x) => x.name), ["Wharf Lane Transfer Station", "Partridge Gas Works", "Old Quarry"]); assert.equal(all.more, 0);
  assert.deepEqual(all.rows[1].linkages, ["F-01"]);
  const cut = D.sourceRows(run, undefined, { limit: 1 }); assert.deepEqual(cut.rows.map((x) => x.name), ["Wharf Lane Transfer Station", "Partridge Gas Works"]); assert.equal(cut.more, 1);
});
test("what wasn't checked says why and who to ask, by nation", () => {
  assert.deepEqual(D.notChecked(run, ask), [{ id: "water.pollution-incidents", label: "Water pollution incidents", why: "the service didn't answer", ask: "Environment Agency" }]);
  const r = clone(run); r.data_gaps = ["Water pollution incidents not checked. Ask the regulator.", "Works drawn without a label aren't listed."];
  assert.deepEqual(D.otherLimits(r), ["Works drawn without a label aren't listed."]);
});
test("every edition read is listed, found on or not, oldest first, from the record alone", () => {
  const e = D.oldMapParts(rec); assert.deepEqual(e.map((x) => [x.years, x.found.length, !!x.tile_layer]), [["1888 to 1914", 2, true], ["1920 to 1939", 0, false], ["1951 to 1973", 1, true]]);
  // A record made before maps_read was kept: the editions come from what was found on them.
  const old = clone(rec); old.tobler_run.checks.forEach((c) => delete c.maps_read);
  assert.deepEqual(O.editionsOf(old).map((x) => [x.id, x.tile_layer, x.tile_z]), [["first", "https://old-maps.test/first/{z}/{x}/{y}.png", 16], ["later", "https://old-maps.test/later/{z}/{x}/{y}.png", 17]]);
});
test("an edition says what it wasn't read for, and one never read here never says none (F127)", () => {
  const [first, between, later] = D.oldMapParts(rec).map((e) => D.editionNote(e, "500 m"));
  assert.equal(first, "Two past uses found on this map within 500 m.");
  assert.equal(between, "The library holds no sheet of this edition here, so there was nothing to read.");
  assert.equal(later, "One past use found on this map within 500 m. Only part of this area was read. Not looked for on it, so not checked: dock or wharf; council, builders', stone or scrap yard.");
  const r = (m) => D.editionNote({ found: [], reading: O.readingOf(m) }, "500 m");
  assert.equal(r({ tiles_read: 2, tiles_not_checked: 7, complete: false }), "No past use found on the part of this map that was read.");
  assert.equal(r({ tiles_read: 0, tiles_no_map: 4, tiles_not_checked: 5, complete: false, kinds_not_looked_for: ["dock_wharf"] }), "Not checked: this edition hasn't been read here.");
  assert.equal(r({ complete: true }), "No past use found on this map within 500 m.", "a record from before the counts reads as it did");
  assert.match(D.opening(run).text, /Past land use \(old maps, Great Britain\) was only partly read\./);
});
test("a tile's address is taken apart only when it is one", () => { assert.equal(O.layerOfTile("https://example.org/map"), null); assert.equal(O.layerOfTile("http://x.test/1/2/3.png"), null); });
test("the old map pictures are on everywhere, one setting turns them off, and the credit claims no permission", () => {
  assert.equal(OLD_MAP_PICTURES, "on"); assert.doesNotMatch(O.NLS_CREDIT, /permission/i);
  for (const h of ["asktobler.com", "www.asktobler.com", "tobler-web.robdunfey.workers.dev", "pushpingeo.github.io", ""]) { assert.equal(oldMapPictures(h), true, h); assert.equal(oldMapPictures(h, "preview"), false, h); assert.equal(oldMapPictures(h, "off"), false, h); }
  assert.equal(oldMapPictures("beta.asktobler.com"), true);
  assert.equal(oldMapPictures("beta.asktobler.com", "off"), false); assert.equal(oldMapPictures("asktobler.com", "on"), true);
});
test("each place has one letter, whatever number of linkages name it (Rob's print, 23 Dec)", () => {
  const row = (fid, km, group) => ({ properties: { fid, name: fid.toLowerCase(), distance_km: km, ...(group ? { entity_group: group } : {}) } });
  const r = { study: { groups: [{ id: "sources", checks: ["c"] }] }, checks: [{ id: "c", features: [{ fid: "Q1" }, { fid: "Q2" }] }],
    flags: [{ id: "1", evidence: [{ fid: "S1" }, { fid: "Q2" }, { fid: "Q1" }] }, { id: "2", evidence: [{ fid: "Q1" }, { fid: "Q2" }, { fid: "GONE" }, { check: "c" }] }] };
  const p = D.places(r, [row("Q1", 0), row("Q2", 0.1), row("S1", 0, "g"), row("S2", 0.3, "g")]);
  assert.deepEqual(p.map((x) => [x.letter, x.name, x.linkages.join()]), [["A", "Q1", "1,2"], ["B", "Q2", "1,2"], ["C", "S1", "1"]]); // sources first
  assert.deepEqual(p[2].fids, ["S1", "S2"]); // one place's parts share its letter
});
{ // A shared link holds the old maps as the owner's copy does; an older link says its marks weren't carried (23 Dec).
  const { slimRun, encodeRun, decodeRun } = await import("../js/share.js");
  const link = await decodeRun(await encodeRun(slimRun(rec)));
  test("a shared link carries every past use on each old map, with its picture's address", () => {
    const got = (x) => D.oldMapParts(x).map((e) => [e.id, e.years, e.tile_layer, e.found.map((f) => f.fid).sort()]);
    assert.ok(got(rec).some((e) => e[3].length)); assert.deepEqual(got(link), got(rec)); assert.deepEqual(D.oldMapParts(link).map((e) => e.reading), D.oldMapParts(rec).map((e) => e.reading), "and what each map wasn't read for (F127)"); assert.equal(D.marksNotCarried(link), false); assert.equal(D.marksNotCarried(rec), false);
    const old = clone(link); for (const f of old.features) delete f.properties.details;
    assert.equal(D.marksNotCarried(old), true, "never read as none found");
  });
}

console.log(`${passed} desk report tests passed`);
