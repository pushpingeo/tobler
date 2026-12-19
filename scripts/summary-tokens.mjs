// What the analyst's project summary costs per turn, before and after the working set (step 5, 19 Dec).
// Before: every kept place on the page (50), each with two screens, as the page did until 19 Dec.
// After: 2 open sites with their screens, plus the one "also kept" line naming up to ten of the other 48.
// Tokens are estimated from characters (no tokenizer here): about 3.5 characters a token for this kind of English with
// numbers and units; the ratio, not the absolute figure, is the point.
// Run: node scripts/summary-tokens.mjs
import { readFileSync } from "node:fs";
import * as R from "../js/reference.js";
import * as M from "../js/measure.js";
import { analystSummary } from "../js/placetools.js";
import { runLines } from "../js/outofdate.js";
import { alsoKeptLine } from "../js/workingset.js";

const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));
const square = (lon, lat, km) => {
  const e = M.destination([lon, lat], km, 90)[0];
  const no = M.destination([lon, lat], km, 0)[1];
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[lon, lat], [e, lat], [e, no], [lon, no], [lon, lat]]] } };
};
// Fifty sites scattered across West Lothian and Fife, 0.3 to 1.5 km a side, named the way people name them.
const NAMES = ["Philpstoun field", "Winchburgh East", "Linlithgow North", "Bridgend farm", "Kingscavil", "Ochiltree Mill", "Area 1", "Area 2", "Site 3", "Site 4"];
const sites = Array.from({ length: 50 }, (_, i) => ({
  id: `p${i}`, name: i < NAMES.length ? NAMES[i] : `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}`,
  status: "accepted", origin: { method: "drawn" }, scale: "site", project: `t_${i % 4}`,
  feature: square(-3.75 + (i % 10) * 0.04, 55.9 + Math.floor(i / 10) * 0.05, 0.3 + (i % 5) * 0.3),
}));
const screens = (list) => runLines(list.flatMap((p, i) => [1, 2].map((k) => ({ record: { tobler_run: { id: `R${i * 2 + k}`, place_id: p.id, site: { name: p.name, asset_label: "solar farm" }, flags: Array.from({ length: 3 + (i % 6) }, () => ({})), decision: { value: "proceed with conditions" } } }, siteName: p.name }))));
const notes = ["Units: metric (the record is metric; say distances as the person reads them)."];

const before = await analystSummary(ref, { places: sites, focus: sites[0].name, runs: screens(sites), notes });
const openSites = sites.slice(0, 2);
const after = await analystSummary(ref, { places: openSites, focus: sites[0].name, runs: screens(openSites), kept: alsoKeptLine(sites, openSites.map((s) => s.id)), notes });

const tok = (s) => Math.round(s.length / 3.5);
const row = (label, s) => console.log(`${label.padEnd(8)} ${String(s.split("\n").length).padStart(4)} lines ${String(s.length).padStart(7)} chars  ~${tok(s)} tokens`);
row("before", before);
row("after", after);
console.log(`saving   ~${tok(before) - tok(after)} tokens a turn (${Math.round((1 - after.length / before.length) * 100)}%)`);
if (process.argv.includes("--show")) console.log(`\n--- after ---\n${after}`);
