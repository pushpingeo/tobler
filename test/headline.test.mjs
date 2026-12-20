// U14 (Rob, 19 Dec, after the consultant reviewer): the run card's headline is one plain sentence. Flags (named when
// one or two sit on the site or at its edge, else their kinds), then what else the checks found on the site, every one
// named and "not raised as flags", then "N of M checks not checked". The gap leads when more than half weren't done.
// No feature counts. And the card's "What still needs checking" counts checks as the Checks line does.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { headlineFor } from "../js/relevance.js";
import { gapsOf } from "../js/report.js";
import { gapSummary } from "../js/gaps.js";

const run = (slug) => { const d = JSON.parse(readFileSync(new URL(`./fixtures/runs/${slug}.json`, import.meta.url), "utf8")); return (d.record || d).tobler_run; };
const km = (v) => `${+(+v).toFixed(2)} km`;
let n = 0; const test = (name, fn) => { fn(); n++; console.log("ok", name); };

test("real screens: flags by place, the rest of the site named, not checked in one word", () => {
  assert.equal(headlineFor(run("granary-wind-farm"), { dist: km }),
    "12 flags: 5 on the site or at its edge (Special Protection Areas, nationally designated sites, flood zones, lakes, ponds and reservoirs and overhead power lines) and 7 further out. Also found on the site, not raised as flags: radon potential and farmland grade. 6 of 42 checks not checked.");
  assert.equal(headlineFor(run("hackney-warehouse"), { dist: km }),
    "9 flags: 3 on the site or at its edge (schools and nurseries, homes and listed buildings) and 6 further out. Also found on the site, not raised as flags: SSSI Impact Risk Zones, radon potential and farmland grade. 5 of 41 checks not checked.");
  // A check a flag drew on (F-05's watercourses at Granary) isn't listed again as not raised.
  assert.doesNotMatch(headlineFor(run("granary-wind-farm")), /rivers|surface water/);
  // Every one named: never "and N more" for things on the site.
  assert.match(headlineFor(run("scoop-hill")), /not raised as flags: radon potential, main roads and railways\./);
  for (const s of ["granary-wind-farm", "hackney-warehouse", "scoop-hill", "bloco-6"]) {
    const t = headlineFor(run(s));
    assert.doesNotMatch(t, /nothing else|not flagged|nearby|couldn't|findings|features|sources/i, `${s}: ${t}`);
  }
});

test("more than half not checked: the gap leads", () => {
  assert.equal(headlineFor(run("bloco-6"), { dist: km }), "Little could be checked here: 13 of 16 checks not checked, 1 of them a required check. 1 flag: elevation on the site.");
});

test("one or two flags on the site are named, with where they sit", () => {
  const r = structuredClone(run("granary-wind-farm"));
  // One loch crossing the edge: named, with its kind and where it sits. One further out.
  r.flags = r.flags.filter((f) => ["F-04", "F-09"].includes(f.id));
  r.flags[0].relevance = { ...r.flags[0].relevance, nearest_name: "Loch Cracail Beag" };
  assert.match(headlineFor(r, { dist: km }), /^2 flags: Loch Cracail Beag \(lakes, ponds and reservoirs\) crossing the site's edge, under 1% of the site; 1 further out\. /);
  // Several of a kind: the kind, "at least one", never one name standing for all.
  r.flags = structuredClone(run("granary-wind-farm")).flags.filter((f) => ["F-01", "F-05"].includes(f.id));
  assert.match(headlineFor(r, { dist: km }), /^2 flags: Special Protection Areas, at least one on the site and overhead power lines, at least one on the site\. /);
});

test("no flags, none on the site, and the analyst off", () => {
  const r = structuredClone(run("granary-wind-farm"));
  r.flags = r.flags.filter((f) => f.relevance.class === "in_range");
  assert.match(headlineFor(r), /^7 flags, none on the site or at its edge: all are further out\./);
  r.flags = [];
  assert.match(headlineFor(r), /^No flags\. Also found on the site, not raised as flags: Special Protection Areas, /);
  r.headline = { ...r.headline, analyst_off: true };
  assert.match(headlineFor(r), /^Checks only: AI review is off, so no flags were raised\./);
});

test("what still needs checking counts checks, as the Checks line does", () => {
  const cases = { "granary-wind-farm": "6 checks not checked, 6 caveats", "hackney-warehouse": "5 checks not checked, 1 more that no check covers, 3 caveats",
    "scoop-hill": "7 checks not checked, 2 more that no check covers, 4 caveats", "bloco-6": "13 checks not checked, 1 more that no check covers, 3 caveats" };
  for (const [s, want] of Object.entries(cases)) {
    const r = run(s);
    const nc = r.checks.filter((c) => c.state === "not_checked").length;
    assert.equal(gapSummary(gapsOf(r), { checksNotChecked: nc }), `What still needs checking: ${want}`, s);
    assert.match(headlineFor(r), new RegExp(`\\b${nc} of ${r.checks.length} checks not checked`), `${s}: the headline's number is the same`);
  }
  // The analyst's "X not checked" beside the tools' line for X is one gap, not two; a gap no check covers stays.
  const g = gapsOf(run("granary-wind-farm"));
  assert.ok(!g.couldnt.some((x) => /^Peat and carbon-rich soils not checked|^Local Landscape Areas not checked/.test(x)), g.couldnt.join("\n"));
  assert.ok(gapsOf(run("scoop-hill")).couldnt.some((x) => /^Key Biodiversity Areas not checked/.test(x)));
  assert.ok(gapsOf(run("bloco-6")).couldnt.every((x) => !/^Water bodies and watercourses not checked/.test(x)));
});

console.log(`${n} headline tests passed`);
