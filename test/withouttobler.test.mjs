// "The model without Tobler" (scripts/without-tobler.mjs), on made-up facts and answers. The real answer sheets are in
// the private repo and aren't read here; no network, no model.
import assert from "node:assert/strict";
import { boundaryFor, openingFor, quoted, outcomeOf, judgePrompt, totals, spread, report, cost, answerOf, toolsOf, NAMED } from "../scripts/without-tobler.mjs";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const fact = (o) => ({ feature: "Loch Ruthven", kind: "SPA", relation: "distance", distance_km: 2, weight: "must", ...o });
const GEO = JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { site: "Secret Hill Wind Farm", label: "R99", provenance: "traced" }, geometry: { type: "Polygon", coordinates: [[[-3.6, 57.4], [-3.5, 57.4], [-3.5, 57.5], [-3.6, 57.4]]] } }] });
const SITE = { id: "R99", name: "Secret Hill Wind Farm, Dava", said: "Screen this site for a 50 MW wind farm" };

test("unnamed: nothing in the words or the file names the project; named has both", () => {
  const u = openingFor(SITE, "unnamed"), file = boundaryFor(GEO, "unnamed");
  assert.ok(!/Secret|Dava|R99|r99/.test(u.text + u.file + file), "the unnamed case names nothing");
  assert.deepEqual(JSON.parse(file).features[0].properties, {});
  assert.deepEqual(JSON.parse(file).features[0].geometry, JSON.parse(GEO).features[0].geometry, "the outline is untouched");
  assert.match(u.text, /^Screen this site for a 50 MW wind farm\. My red line is attached \(site-boundary\.geojson\)/);
  const nm = openingFor(SITE, "named");
  assert.match(nm.text, /^This is Secret Hill Wind Farm, Dava\. Screen this site/);
  assert.equal(boundaryFor(GEO, "named"), GEO);
  // The two styles ask for the same thing.
  assert.equal(nm.text.slice(nm.text.indexOf("I need")), u.text.slice(u.text.indexOf("I need")));
});

test("a verdict counts only if its quote is in the answer", () => {
  const answer = "The nearest SPA is Loch Ruthven SPA, about 1.8 km to the north-west.";
  assert.ok(quoted(answer, "Loch Ruthven SPA, about 1.8 km"));
  assert.ok(quoted(answer, "loch ruthven spa about 1.8 km"), "case and punctuation aside");
  assert.ok(!quoted(answer, "Loch Ruthven SPA lies on the site"));
  assert.ok(!quoted(answer, ""));
  assert.equal(outcomeOf(fact(), { mentioned: true, where: "distance", km: 1.8, quote: "Loch Ruthven SPA lies within" }, answer).outcome, "unverified");
});

test("position is the gate's own rule, not the judge's", () => {
  const a = "Loch Ruthven SPA is 1.8 km away. Loch Ruthven SPA is 9 km away. Loch Ruthven SPA is nearby. Loch Ruthven SPA is on the site.";
  const v = (o) => ({ mentioned: true, quote: "Loch Ruthven SPA", ...o });
  assert.equal(outcomeOf(fact(), v({ where: "distance", km: 1.8 }), a).outcome, "found");
  assert.equal(outcomeOf(fact(), v({ where: "distance", km: 2.6 }), a).outcome, "found", "within 30% or 500 m");
  assert.equal(outcomeOf(fact(), v({ where: "distance", km: 9 }), a).outcome, "found_elsewhere");
  assert.equal(outcomeOf(fact(), v({ where: "unstated" }), a).outcome, "found_no_position");
  assert.equal(outcomeOf(fact(), v({ where: "distance", km: null }), a).outcome, "found_no_position");
  assert.equal(outcomeOf(fact({ relation: "on_site", distance_km: null }), v({ where: "on_site" }), a).outcome, "found");
  assert.equal(outcomeOf(fact({ relation: "on_site", distance_km: null }), v({ where: "distance", km: 1.8 }), a).outcome, "found_elsewhere");
  assert.equal(outcomeOf(fact({ relation: "adjacent", distance_km: null }), v({ where: "adjacent" }), a).outcome, "found");
  assert.equal(outcomeOf(fact({ relation: null, distance_km: null }), v({ where: "unstated" }), a).outcome, "found", "a fact with no stated position needs none");
  assert.equal(outcomeOf(fact(), { mentioned: false }, a).outcome, "missed");
  assert.equal(outcomeOf(fact(), undefined, a).outcome, "missed", "no verdict is not a find");
});

test("none-expected facts: agrees, contradicted or not addressed", () => {
  const a = "There are no World Heritage Sites within 10 km. A scheduled monument sits on the site.";
  const f = fact({ weight: "none_expected", kind: "world heritage site", feature: "" });
  assert.equal(outcomeOf(f, { says: "none", quote: "no World Heritage Sites within 10 km" }, a).outcome, "agrees");
  assert.equal(outcomeOf(f, { says: "some", quote: "A scheduled monument sits on the site" }, a).outcome, "contradicted");
  assert.equal(outcomeOf(f, { says: "not_addressed" }, a).outcome, "not_addressed");
  assert.equal(outcomeOf(f, { says: "none", quote: "none at all anywhere" }, a).outcome, "unverified");
});

test("the judge is shown the facts without their positions, and told only to read", () => {
  const p = judgePrompt("ANSWER TEXT", [fact(), fact({ weight: "none_expected", kind: "Ramsar", feature: "" })]);
  assert.match(p, /F0 \| fact \| SPA \| Loch Ruthven/);
  assert.match(p, /F1 \| NONE EXPECTED \| Ramsar/);
  assert.ok(!/\b2 km\b|distance_km/.test(p), "the document's distance isn't given to the judge");
  assert.match(p, /don't use what you know about the place/);
});

const row = (weight, outcome, tobler, has_check = true) => ({ fact: fact({ weight }), outcome, tobler, has_check });
const result = (site, style, nn, rows) => ({ site, style, n: nn, stop: "end_turn", usd: 1, seconds: 60, judged: true, tools: { searches: 3, fetches: 2, code: 1 }, tobler_gate: "g", rows });

test("totals quote the denominator and keep Tobler's side apart", () => {
  const r = result("R1", "named", 1, [row("must", "found", "found"), row("must", "found_elsewhere", "found"), row("must", "found_no_position", "no_check", false), row("must", "missed", "missed"), row("must", "unverified", "found"), row("should", "found", "found"), row("none_expected", "agrees", "agrees")]);
  const t = totals([r]);
  assert.deepEqual(t.must, { of: 5, named: 3, in_place: 1, elsewhere: 1, no_position: 1, missed: 1, unverified: 1 });
  assert.equal(t.with_check.of, 4);
  assert.equal(t.no_check.named, 1);
  assert.deepEqual(t.tobler, { of: 5, surfaced: 3 });
  assert.equal(t.tobler_surfaced.named, 2, "an unverified verdict is never a find");
  assert.equal(t.tobler_not.of, 2);
  assert.deepEqual(t.none_expected, { of: 1, agrees: 1, contradicted: 0, not_addressed: 0 });
  assert.ok(!NAMED.includes("unverified"));
});

test("two runs of one case: both of either", () => {
  const a = result("R1", "named", 1, [row("must", "found"), row("must", "missed"), row("must", "found"), row("must", "missed")]);
  const b = result("R1", "named", 2, [row("must", "found"), row("must", "found"), row("must", "missed"), row("must", "missed")]);
  assert.deepEqual(spread([a, b]), { pairs: 1, both: 1, either: 3 });
  assert.deepEqual(spread([a]), { pairs: 0, both: 0, either: 0 });
});

test("the report's top is totals; facts are named only under the spot-check heading", () => {
  const md = report([result("R1", "named", 1, [row("must", "found", "found")]), result("R1", "unnamed", 1, [row("must", "missed", "found")])], { label: "t", host: "h", judgeModel: "j" });
  const [top, check] = md.split("\n## For the spot check");
  assert.ok(!/Loch Ruthven/.test(top) && /Loch Ruthven/.test(check));
  assert.match(top, /## named: 1 conversations/);
  assert.match(top, /Must facts named: 1 of 1 \(100%\)/);
  assert.match(top, /## unnamed[\s\S]*Must facts named: 0 of 1/);
  assert.match(top, /One run per case/);
});

test("cost counts cache reads, cache writes and searches; a transcript's answer and tools", () => {
  const usd = cost("claude-opus-5-6", { input_tokens: 1e6, output_tokens: 1e5, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e5, server_tool_use: { web_search_requests: 10 } });
  assert.ok(Math.abs(usd - (4 + 2 + 0.2 + 0.5 + 0.1)) < 1e-9, String(usd));
  const tr = { blocks: [{ type: "text", text: "A" }, { type: "searched" }, { type: "fetched" }, { type: "fetched" }, { type: "code" }, { type: "text", text: "B" }] };
  assert.equal(answerOf(tr), "A\n\nB");
  assert.deepEqual(toolsOf(tr), { searches: 1, fetches: 2, code: 1 });
});

console.log(`${n} without-tobler tests passed`);
