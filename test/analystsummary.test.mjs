// The analyst's context (the working set, step 5, 19 Dec; design: the claude.ai project's
// claude/working-set-design-2026-12-19.md, "What the chat and the analyst see"). With 50 places kept and 2 open, the
// summary the analyst reads each turn (js/placetools.js analystSummary) describes only the open sites and their
// screens, then one line naming up to ten kept but not open, newest first, with archived sites left out.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../js/reference.js";
import * as M from "../js/measure.js";
import { analystSummary } from "../js/placetools.js";
import { runLines } from "../js/outofdate.js";
import { alsoKeptLine } from "../js/workingset.js";

const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

// A square of side km with its south-west corner at [lon, lat] (near Linlithgow).
const square = (lon, lat, km) => {
  const e = M.destination([lon, lat], km, 90)[0];
  const no = M.destination([lon, lat], km, 0)[1];
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[lon, lat], [e, lat], [e, no], [lon, no], [lon, lat]]] } };
};
const place = (id, name, i) => ({ id, name, status: "accepted", feature: square(-3.6 + i * 0.03, 55.97, 0.6), origin: { method: "drawn" }, scale: "site" });
const run = (placeId, id, siteName, flags = 2, now = siteName) => ({ record: { tobler_run: { id, place_id: placeId, site: { name: siteName, asset_label: "solar farm" }, flags: Array.from({ length: flags }, () => ({})) } }, siteName: now });

await test("a site chosen by hand since the last message is said, once there's another to mix it up with (F130)", async () => {
  const two = [place("a", "Alpha", 0), place("b", "Beta", 1)];
  assert.match(await analystSummary(ref, { places: two, focus: "Beta", byHand: true }), /the person went to Beta on the page/);
  assert.doesNotMatch(await analystSummary(ref, { places: two, focus: "Beta" }), /went to/);
  assert.doesNotMatch(await analystSummary(ref, { places: two.slice(0, 1), focus: "Alpha", byHand: true }), /went to/);
});

// 50 kept, newest first: k0 and k1 are the open ones; every seventh is archived; four projects.
const library = Array.from({ length: 50 }, (_, i) => ({
  id: `k${i}`, name: `Kept site ${i}`, project: `t_${i % 4}`, ...(i % 7 === 3 ? { archived_at: "2026-12-18T00:00:00Z" } : {}),
}));
const open = [place("k0", "Kept site 0", 0), place("k1", "Kept site 1", 1)];
// The page's screens: k0's R1 and R2 (its R3 is archived, so it never came onto the page) and k1's R1.
const pageRuns = runLines([run("k0", "R1", "Kept site 0"), run("k0", "R2", "Kept site 0"), run("k1", "R1", "Kept site 1")]);
const summary = await analystSummary(ref, { places: open, focus: "Kept site 0", runs: pageRuns, kept: alsoKeptLine(library, ["k0", "k1"]), notes: ["Units: metric."] });

await test("only the open sites are described, one line each", async () => {
  const placeLines = summary.split("\n").filter((l) => /^- Kept site \d+ (\[in focus\] )?\(accepted\)/.test(l));
  assert.deepEqual(placeLines.map((l) => l.match(/^- (Kept site \d+)/)[1]), ["Kept site 0", "Kept site 1"]);
  assert.match(summary, /- Kept site 0 \[in focus\] \(accepted\)/);
});

await test("the screens listed are the page's only: no archived screen", async () => {
  const runList = summary.split("\n").filter((l) => /^- R\d+ of /.test(l));
  assert.deepEqual(runList.map((l) => l.match(/^- (R\d+ of [^:]+):/)[1]), ["R1 of Kept site 0", "R2 of Kept site 0", "R1 of Kept site 1"]);
  assert.ok(!/R3/.test(summary));
});

await test("one 'also kept' line: ten names, newest first, open and archived left out", async () => {
  const kept = summary.split("\n").filter((l) => l.startsWith("Also kept"));
  assert.equal(kept.length, 1);
  const live = library.filter((s) => !s.archived_at && !["k0", "k1"].includes(s.id));
  assert.equal(live.length, 41);
  assert.match(kept[0], new RegExp(`^Also kept, not open: 41 sites in 4 projects \\(newest: ${live.slice(0, 10).map((s) => s.name).join(", ")}, and 31 more\\)`));
  for (const s of library.filter((x) => x.archived_at)) assert.ok(!new RegExp(`\\b${s.name}\\b`).test(summary), `${s.name} is archived`);
  // Beyond the ten named, no kept site is mentioned anywhere in the summary.
  for (const s of live.slice(10)) assert.ok(!new RegExp(`\\b${s.name}\\b`).test(summary), `${s.name} isn't among the ten`);
});

await test("a screen reads under its site's name now, with the name it was screened under when that differs", async () => {
  const [same, renamed] = runLines([run("k0", "R1", "Kept site 0"), run("k1", "R1", "Granary", 3, "West field")]);
  assert.equal(same, "- R1 of Kept site 0: solar farm, 2 flags (current)");
  assert.equal(renamed, "- R1 of West field (screened as Granary): solar farm, 3 flags (current)");
  assert.equal(runLines([{ record: run("k1", "R1", "Granary").record }])[0], "- R1: Granary, solar farm, 2 flags (current)", "an older caller without the site's name is unchanged");
});

await test("names, sizes and a centre only: no coordinate lists (invariant 3)", async () => {
  assert.ok(!/\[\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*\]/.test(summary));
});

await test("no kept sites beyond the open ones: no 'also kept' line", async () => {
  const s = await analystSummary(ref, { places: open, runs: pageRuns, kept: alsoKeptLine(library.slice(0, 2), ["k0", "k1"]) });
  assert.ok(!/Also kept/.test(s));
});

console.log(`${n} analyst summary tests passed`);
