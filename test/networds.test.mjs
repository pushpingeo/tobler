// The net figure's cautious words (Rob, 30 Nov; built 1 Dec): one function decides how sure the net is and writes
// the phrase, and every copy reads it: the summary and reply, the analyst's lines and get_run headline, the run
// comparison, the map feature, the share link and the data pack. Tested here at each far end (lesson 8).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { netBound, netWords, budgetSummary, budgetGaps, budgetRules, resolveDeductions } from "../js/developable.js";
import { gapsOf } from "../js/report.js";
import { gapSummary } from "../js/gaps.js";
import { budgetLines } from "../js/areabudget.js";
import { budgetHeadline } from "../js/run/reassess.js";
import { budgetFrom } from "../js/workflows/budget.js";
import { runDiff } from "../js/rundiff.js";
import { slimRun } from "../js/share.js";
import { parseSkill } from "../js/converse.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok", name); };
const row = (id, kind, state, x = {}) => ({ id, label: x.label || id, kind, state, ha: x.ha || 0, share: (x.ha || 0) / 15, buffer_m: 0, ...(x.why ? { why: x.why } : {}), ...(x.partly ? { partly: x.partly } : {}) });
const budget = (rows, soft = []) => {
  const taken = rows.reduce((t, r) => t + r.ha, 0);
  return { asset_label: "solar farm", asset_assumed: false, gross_ha: 15, net_ha: 15 - taken, net_share: (15 - taken) / 15, rows, soft, soft_ha: 0, changes: [] };
};
const slope = { id: "slope", label: "Steep ground", kind: "soft", state: "not_checked", why: "Tobler can't read slope across an area yet", ha: 0 };

test("exact: every row that comes off the net was checked; an unchecked soft row doesn't count", () => {
  const b = budget([row("a", "hard", "found", { label: "Open water", ha: 2.6 }), row("b", "buffer", "none"), row("c", "avoid", "none")], [slope]);
  assert.equal(netBound(b).bound, "exact");
  const w = netWords(b);
  assert.equal(w.figure, "12.4 ha");
  assert.equal(w.headline, "Net developable: 12.4 ha of 15.0 ha (83%).");
  assert.match(budgetSummary(b), /^Net developable area for a solar farm: 12\.4 ha of 15\.0 ha gross \(83%\)\. /);
  assert.match(budgetSummary(b), /Not checked: steep ground\.$/);
  assert.ok(budgetLines(b).includes("Net developable: 12.4 ha (83% of gross)"));
});

test("at most: any unchecked row, of any kind that comes off the net, and the count names them", () => {
  for (const kind of ["hard", "buffer", "avoid"]) {
    const b = budget([row("a", "hard", "found", { label: "Open water", ha: 2.6 }), row("b", "buffer", "none"), row("x", kind, "not_checked", { label: "Flood Zone 3", why: "the service didn't answer" })], [slope]);
    assert.equal(netBound(b).bound, "at_most", kind);
    const w = netWords(b);
    assert.equal(w.figure, "at most 12.4 ha");
    assert.equal(w.share, "at most 83%");
    assert.equal(w.headline, "Net developable: at most 12.4 ha of 15.0 ha. 1 of 3 deductions not checked.");
    assert.equal(w.map_label, "Net developable area (at most)");
    const s = budgetSummary(b);
    assert.match(s, /^Net developable area for a solar farm: at most 12\.4 ha of 15\.0 ha gross\. 1 of 3 deductions wasn't checked \(flood zone 3\), so the real figure could be lower\./);
    assert.ok(!/\(\d+%\)/.test(s), "no bare percentage beside a ceiling");
    assert.match(s, /Also not checked: steep ground\.$/);
    assert.ok(budgetLines(b).includes("Net developable: at most 12.4 ha (1 of 3 deductions not checked: flood zone 3)"));
  }
});

test("at most: a partly checked row counts, and is said to be partly checked", () => {
  const b = budget([row("a", "hard", "found", { label: "Statutory nature sites", ha: 3, partly: "NatureScot: no reply" }), row("b", "buffer", "not_checked", { label: "Pipelines", why: "no data" }), row("c", "hard", "none")]);
  const w = netWords(b);
  assert.equal(w.bound, "at_most");
  assert.match(w.sentence, /2 of 3 deductions weren't fully checked \(statutory nature sites, partly checked; pipelines\)/);
});

test("not worked out: no hard deduction checked; no figure, no share, no map label; gross only", () => {
  // The whole site still "left", as on S16 (Overpass down) and S30 (Malaysia): it used to read 100%.
  const b = budget([row("a", "hard", "not_checked", { why: "no data" }), row("b", "buffer", "not_checked", { why: "no data" }), row("c", "avoid", "none")], [slope]);
  const w = netWords(b);
  assert.equal(w.bound, "unknown");
  assert.equal(w.figure, "not worked out");
  assert.equal(w.share, "");
  assert.equal(w.map_label, null);
  const s = budgetSummary(b);
  assert.match(s, /^Net developable area for a solar farm: not worked out\. Gross area 15\.0 ha\. None of the 2 "can't build" and "keep clear" deductions could be checked\./);
  assert.ok(!/100%|15\.0 ha of/.test(s) && !/Nothing in the data checked/.test(s), s);
  assert.ok(!budgetLines(b).some((l) => /100%/.test(l)));
  // One hard row partly checked is a ceiling, not "unknown".
  b.rows[0] = row("a", "hard", "none", { partly: "one source failed" });
  assert.equal(netBound(b).bound, "at_most");
});

test("a budget with no hard rows left (the person left them out) is judged on what remains", () => {
  assert.equal(netBound(budget([row("c", "avoid", "none")])).bound, "exact");
  assert.equal(netBound(budget([row("c", "avoid", "not_checked", { why: "x" })])).bound, "at_most");
});

test("units: the page passes its own hectares formatter", () => {
  const b = budget([row("a", "hard", "not_checked", { why: "x" }), row("b", "hard", "found", { ha: 3 })]);
  assert.equal(netWords(b, { ha: (v) => `${(v * 2.4710538).toFixed(1)} acres` }).figure, "at most 29.7 acres");
});

// The run: the real skill's rules on a square field with no data at all, then with one check answered.
const sk = parseSkill(readFileSync(new URL("../skills/developable-area/SKILL.md", import.meta.url), "utf8"));
const rules = resolveDeductions(budgetRules(sk), { asset_type: "solar" });
const site = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.975], [-3.6, 55.975], [-3.6, 55.97]]] } };
const run = (plans, results) => budgetFrom({ budget: rules, plans, results, layerAnswers: new Map(), keyOf: (s) => s.atlas_id, catalogue: { checks: [] }, site });
const record = (out, id = "R1") => ({ type: "FeatureCollection", features: [{ ...site, properties: { role: "site", name: "Field" } }, ...out.features],
  tobler_run: { schema: 1, id, kind: "developable-area", skill: {}, site: { name: "Field" }, flags: [], checks: [], checked: [], data_gaps: [], budget: out.budget, asked: {}, reach: {} } });

test("the run: nothing checked gives net_bound unknown, keeps net_ha, and draws no net shape", () => {
  const out = run([], new Map());
  assert.equal(out.budget.net_bound, "unknown");
  assert.equal(out.budget.net_ha, out.budget.gross_ha, "net_ha stays in the record");
  assert.ok(!out.features.some((f) => f.properties.part === "net"), "no net outline");
  const head = budgetHeadline(record(out));
  assert.equal(head.net, "not worked out");
  assert.equal(head.net_bound, "unknown");
  assert.ok(!("net_ha" in head) && !("net_share" in head), "the analyst gets no figure to repeat");
  assert.ok(!/100%/.test(JSON.stringify(head)));
});

test("the run: one hard check answered gives at_most, on the record, the feature, the headline and the share link", () => {
  const plans = [{ check: { id: "water.water-bodies" }, sources: [] }];
  const out = run(plans, new Map([["water.water-bodies", { state: "none" }]]));
  const b = out.budget;
  assert.equal(b.net_bound, "at_most");
  assert.equal(b.net_open.length, b.rows.length - 1);
  const net = out.features.find((f) => f.properties.part === "net");
  assert.equal(net.properties.label, "Net developable area (at most)");
  assert.equal(net.properties.net_bound, "at_most");
  const rec = record(out);
  const head = budgetHeadline(rec);
  assert.match(head.net, /^at most \d/);
  assert.equal(head.net_share, "", "nothing taken off yet: no \"at most 100%\"");
  // The far end: the slimmed run a share link carries.
  const slim = slimRun(rec);
  assert.equal(slim.tobler_run.budget.net_bound, "at_most");
  assert.equal(slim.features.find((f) => f.properties.part === "net").properties.net_bound, "at_most");
  // A record from before the field existed reads the same, from its rows.
  const old = structuredClone(b); delete old.net_bound; delete old.net_open;
  assert.equal(netWords(old).bound, "at_most");
});

test("the run comparison uses the same words", () => {
  const a = record(run([], new Map()), "R1");
  const b = record(run([{ check: { id: "water.water-bodies" }, sources: [] }], new Map([["water.water-bodies", { state: "none" }]])), "R2");
  const d = runDiff(a, b);
  assert.ok(JSON.stringify(d).includes("Net area: was not worked out, now at most "), JSON.stringify(d).slice(0, 400));
});

test("a deduction with one check not checked is partly checked, and the net is at most (Rob, 21 Dec)", () => {
  // Statutory nature sites reads four checks. One failing outright used to leave "checked, nothing to take off" and an
  // exact net beside a gap that only the checks' own box showed.
  const ids = rules.deductions.find((d) => d.id === "nature-sites").checks;
  assert.ok(ids.length > 1);
  const plans = rules.deductions.flatMap((d) => d.checks).map((id) => ({ check: { id, label: id === ids[0] ? "Special Areas of Conservation" : id }, sources: [] }));
  const results = new Map(plans.map((p) => [p.check.id, { state: "none" }]));
  results.set(ids[0], { state: "not_checked", why: "JNCC didn't answer." });
  const b = run(plans, results).budget;
  const row = b.rows.find((r) => r.id === "nature-sites");
  assert.equal(row.state, "none");
  assert.equal(row.partly, "Special Areas of Conservation not checked (JNCC didn't answer)");
  assert.equal(b.net_bound, "at_most");
  assert.match(netWords(b).headline, /^Net developable: at most .* 1 of \d+ deductions not fully checked\.$/);
  assert.ok(budgetGaps(b).lines.includes("Statutory nature sites, partly checked: Special Areas of Conservation not checked (JNCC didn't answer)"));
});

test("what still needs checking, by deduction: a shared reason once, the count in deductions, one list for card and report", () => {
  const osm = "Tobler's copy of OpenStreetMap couldn't be read (timed out after 45 s).";
  const b = budget([row("a", "hard", "not_checked", { label: "Open water", why: osm }), row("b", "hard", "not_checked", { label: "Existing buildings", why: osm }),
    row("c", "buffer", "none", { label: "Main roads and railways", partly: "OpenStreetMap: b road didn't answer" }), row("d", "hard", "found", { label: "Statutory nature sites", ha: 2 })], [slope]);
  const g = budgetGaps(b);
  assert.deepEqual(g.lines, [
    "Open water, existing buildings: Tobler's copy of OpenStreetMap couldn't be read (timed out after 45 s)",
    "Steep ground: Tobler can't read slope across an area yet",
    "Main roads and railways, partly checked: OpenStreetMap: b road didn't answer"]);
  assert.equal(g.count, 3);
  const groups = gapsOf({ budget: b, data_gaps: [], checked: [{ dataset: "OpenStreetMap: homes", result: "not checked", why: osm }], checks: [] });
  assert.deepEqual(groups.couldnt, g.lines, "the checks' own lines aren't listed beside the deductions'");
  assert.equal(gapSummary(groups, { checksNotChecked: 7 }), "What still needs checking: 3 not checked, 1 partly checked");
  assert.equal(gapSummary(gapsOf({ budget: budget([row("d", "hard", "found", { ha: 2 })]) })), "What still needs checking: nothing flagged");
});

console.log(`networds: ${passed} passed`);
