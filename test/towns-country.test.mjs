// Fault 97 (17 Dec): the towns layer names each town's country as Natural Earth spells it. Several Natural Earth
// features share a code (AUS with Ashmore and Cartier Is., FRA with Clipperton I., KAZ with Baikonur, BRA with
// Brazilian I.); the town packs must carry the country itself, never the territory, so "nearest town Silverdale
// (Ashmore and Cartier Is.)" can't come back.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { neNamesByIso3 } from "../scripts/ne-names.mjs";
import { nearestTowns } from "../js/reference.js";

const ne = JSON.parse(readFileSync(new URL("../data/ref/countries.json", import.meta.url), "utf8")).features;
const names = neNamesByIso3(ne);
for (const [iso, name] of [["AUS", "Australia"], ["FRA", "France"], ["KAZ", "Kazakhstan"], ["BRA", "Brazil"], ["GBR", "United Kingdom"]]) assert.equal(names.get(iso), name, iso);
assert.equal(names.has("-99"), false);
// The rule on its own: the sovereign's name wins whatever the order; else the first.
const f = (iso, name, sovereign) => ({ properties: { iso, name, sovereign } });
assert.equal(neNamesByIso3([f("AUS", "Ashmore and Cartier Is.", "Australia"), f("AUS", "Australia", "Australia")]).get("AUS"), "Australia");
assert.equal(neNamesByIso3([f("AUS", "Australia", "Australia"), f("AUS", "Coral Sea Is.", "Australia")]).get("AUS"), "Australia");
assert.equal(neNamesByIso3([f("XYZ", "One", "Else"), f("XYZ", "Two", "Else")]).get("XYZ"), "One");

// The built packs: no country name that is a territory sharing a country's code.
const territories = new Set(ne.map((x) => x.properties).filter((p) => p.iso && p.iso !== "-99" && names.get(p.iso) !== p.name).map((p) => p.name));
const dir = new URL("../data/ref/towns/", import.meta.url);
let packs = 0;
for (const file of readdirSync(dir).filter((x) => /^\d+_\d+\.json$/.test(x))) {
  const d = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
  for (const c of d.countries) assert.ok(!territories.has(c), `${file}: towns labelled "${c}"`);
  packs++;
}
assert.ok(packs > 800, `read ${packs} packs`);

// End to end: Silverdale, New South Wales, is in Australia.
const ref = { get: async (name) => {
  const j = JSON.parse(readFileSync(new URL(`../data/ref/${name}.json`, import.meta.url), "utf8"));
  if (name === "towns/index") return j;
  const ix = Object.fromEntries(j.fields.map((k, i) => [k, i]));
  return j.rows.map((r) => ({ lon: r[ix.lon], lat: r[ix.lat], name: r[ix.name], country: j.countries[r[ix.country]], pop: r[ix.pop] }));
} };
const near = await nearestTowns(ref, [150.59, -33.91], { n: 3 });
assert.ok(near?.length, "towns near Silverdale");
for (const t of near) assert.equal(t.country, "Australia", `${t.name}: ${t.country}`);
console.log(`towns country tests passed (${packs} packs; near Silverdale: ${near.map((t) => t.name).join(", ")})`);
