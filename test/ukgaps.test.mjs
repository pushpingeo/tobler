// The tester's three UK gaps, bound 9 Dec 2026 (claude/green-belt-reply-2026-12-09.md, claude/uk-gaps-reply-2026-12-09.md):
// England's surface water flooding, Green Belt in each nation, and conservation areas with Historic England's "no data"
// placeholders. What each nation's site plans, and how the answer reads.
import assert from "node:assert/strict";
import * as K from "../js/checks.js";
import { practiceIndex } from "../js/reach.js";
import { statementOf, line } from "../js/statement.js";
import { LADDER } from "../js/reach.js";
import { readCatalogue, readConfigFiles } from "./catalogue.mjs";

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log("ok", name); };
const catalogue = readCatalogue();
const files = readConfigFiles();
const practice = practiceIndex({ "United Kingdom": { part: "uk", rows: files.uk.practice } }, ["United Kingdom"]);
const UK = ["United Kingdom"];
const box = (lon, lat, d = 0.005) => [lon - d, lat - d, lon + d, lat + d];
const plansAt = (lon, lat, areas, scale = "regional") => K.planChecks(catalogue, { bbox: box(lon, lat), countries: UK, offshore: false, sea: false, areas }, scale, { practice });
const planOf = (plans, id) => plans.find((p) => p.check.id === id);
const ids = (p) => p.sources.map((s) => s.atlas_id || s.id || s.region);

// Wimborne Minster's solar site (the tester, 9 Dec): in England, in Dorset's share of South West Hampshire Green Belt.
const wimborne = plansAt(-1.99, 50.8, { England: 0 });

t("England: Green Belt from MHCLG, named as the Green Belt, and a must-check", () => {
  const gb = planOf(wimborne, "land.green-belt");
  assert.equal(gb.must, true);
  assert.deepEqual(gb.sources.map((s) => s.atlas_id), ["3564abcf6e20b945"]);
  const s = gb.sources[0];
  assert.equal(s.name_field, "GB_Name", "the Green Belt, not the council (LAD_NM)");
  assert.equal(s.name_suffix, " Green Belt");
  const r = K.fromSources(gb, [{ source: s, features: [{ name: "South West Hampshire Green Belt", distance_km: 0, relation: "within", extra: { LAD_NM: "Dorset" } }], meta: { dataset: s.record.title, fetched_km: 0 } }], LADDER);
  assert.equal(r.state, "found");
  assert.equal(line(statementOf(r)), "the site is inside South West Hampshire Green Belt");
});

t("England: surface water from the EA's current map, three bands, high before medium before low", () => {
  const sw = planOf(wimborne, "water.surface-water");
  assert.ok(sw.sources.some((s) => s.atlas_id === "41de546bf15fc7fa"));
  assert.ok(!sw.sources.some((s) => s.pending), "no longer 'isn't in Tobler's data yet'");
  const s = sw.sources.find((x) => x.atlas_id === "41de546bf15fc7fa");
  assert.equal(s.class_field, "risk_band");
  const f = (band, d, cov) => ({ name: "x", distance_km: d, relation: d ? "outside" : "crosses", coverage: cov, extra: { risk_band: band } });
  const r = K.fromSources(sw, [{ source: s, features: [f("Low", 0, 0.2), f("Medium", 0.1, null), f("High", 0.3, null), f("Other", 0, 0.1)], meta: { dataset: s.record.title, fetched_km: 0.5 } }], LADDER);
  assert.deepEqual(r.classes.map((c) => c.label.split(" likelihood")[0]), ["Surface water, high", "Surface water, medium", "Surface water, low"]);
  assert.equal(r.classes[2].on_site, true);
});

t("England: conservation areas from Historic England and the gap-filler; Scotland's from the Spatial Hub", () => {
  const ca = planOf(wimborne, "heritage.conservation-areas");
  assert.deepEqual(ca.sources.map((s) => s.atlas_id), ["80e7b5e449003b93", "3eaf87babe29452a"]);
  assert.equal(ca.sources[0].no_data.value, "No data available for publication by HE");
  const sc = planOf(plansAt(-3.19, 55.95, { Scotland: 0 }), "heritage.conservation-areas");
  assert.deepEqual(sc.sources.map((s) => s.atlas_id), ["28bb28f4c35862b3"]);
});

// The conservation area check at a site, with what Historic England sent (its placeholders apart, as get_data returns
// them) and what the gap-filler sent.
const ca = planOf(wimborne, "heritage.conservation-areas");
const [he, gaps] = ca.sources;
const answer = ({ noData = [], heFound = [], gapFound = [] }) => K.fromSources(ca, [
  { source: he, features: heFound, meta: { dataset: he.record.title, publisher: "Historic England", fetched_km: 5, ...(noData.length ? { no_data: noData } : {}) } },
  { source: gaps, features: gapFound, meta: { dataset: gaps.record.title, publisher: "planning.data.gov.uk", fetched_km: 5 } }], LADDER);
const area = (name, d) => ({ name, distance_km: d, relation: d ? "outside" : "within", extra: {} });

t("a site in a council Historic England has no data for, and nobody fills: not checked, never none", () => {
  const r = answer({ noData: [{ authority: "Wakefield", distance_km: 0 }] });
  assert.equal(r.state, "not_checked");
  assert.equal(r.reason, "partly");
  assert.match(r.why, /Historic England has no data for Wakefield/);
  assert.match(line(statementOf(r)), /^not checked: Historic England has no data for Wakefield/);
});

t("the gap-filler covers the council: its answer stands (none, or what it found)", () => {
  const none = answer({ noData: [{ authority: "Leeds", distance_km: 0 }] });
  assert.equal(none.state, "none");
  assert.ok(!none.partly);
  const found = answer({ noData: [{ authority: "Leeds", distance_km: 0 }], gapFound: [area("Chapel Allerton", 1.2)] });
  assert.equal(found.state, "found");
  assert.equal(found.count, 1);
});

t("a council the gap-filler maps only in part, and a hole beyond reach", () => {
  const r = answer({ noData: [{ authority: "Greenwich", distance_km: 0.3 }], heFound: [area("Blackheath", 0.8)] });
  assert.equal(r.state, "found");
  assert.match(r.partly, /Greenwich maps only some of its conservation areas/);
  const far = answer({ noData: [{ authority: "Wakefield", distance_km: 7 }] });
  assert.equal(far.state, "none", "a placeholder beyond the check's 5 km reach changes nothing");
  assert.equal(far.sources[0].no_data?.[0], "Wakefield", "the sources list still says where the layer had no data");
});

const gbAt = (lon, lat, areas) => planOf(plansAt(lon, lat, areas), "land.green-belt");
// A policy line answers as the run does (js/ntrrun.js answerLayerChecks): a whole answer with nothing in it.
const policyAnswer = (x) => ({ source: x, features: [], meta: { dataset: x.record.title, publisher: x.record.publisher, completeness: "complete" } });
const answerGb = (p, extra = []) => K.fromSources(p, [...p.sources.filter((x) => x.policy).map(policyAnswer), ...p.sources.filter((x) => x.pending).map((x) => ({ source: x })), ...extra], LADDER);

t("Wales: no Green Belt designated outside Newport, said as policy with its source; not a must", () => {
  const p = gbAt(-3.6, 52.3, { Wales: 0 });
  assert.equal(p.must, false);
  const r = answerGb(p);
  assert.equal(r.state, "none");
  assert.equal(line(statementOf(r)), "no Green Belt is designated in Wales outside Newport (Future Wales, 2021; green wedges are a council designation, not Green Belt)");
  assert.equal(r.source.publisher, "Welsh Government");
});

t("Wales near Cardiff: the Future Wales caveat; in Newport: not checked, Newport's isn't published", () => {
  const cardiff = answerGb(gbAt(-3.18, 51.48, { Wales: 0, Cardiff: 0 }));
  assert.equal(cardiff.state, "none");
  assert.match(line(statementOf(cardiff)), /outside Newport.*; Future Wales \(policies 22 and 34\)/);
  const newport = answerGb(gbAt(-3.0, 51.58, { Wales: 0, Newport: 0 }));
  assert.equal(newport.state, "not_checked");
  assert.match(newport.why, /isn't published as GIS data/);
});

t("Northern Ireland: not applicable, PPS 21", () => {
  const r = answerGb(gbAt(-6.5, 54.6, { "Northern Ireland": 0 }));
  assert.equal(r.state, "none");
  assert.match(line(statementOf(r)), /^not applicable in Northern Ireland: PPS 21/);
});

t("Scotland: the Spatial Hub's layer; South Ayrshire has Green Belt Tobler can't use: not checked there", () => {
  const p = gbAt(-4.63, 55.46, { Scotland: 0, "South Ayrshire": 0 });
  assert.equal(p.must, false);
  assert.deepEqual(p.sources.map((s) => s.atlas_id || s.id), ["f7e8eea9a381b07e", undefined]);
  const r = answerGb(p, [{ source: p.sources[0], features: [], meta: { dataset: "Green Belt, Scotland", fetched_km: 0 } }]);
  assert.equal(r.state, "not_checked");
  assert.match(r.why, /South Ayrshire|Ayrshire/);
  const fife = gbAt(-3.2, 56.2, { Scotland: 0 });
  assert.deepEqual(fife.sources.map((s) => s.atlas_id), ["f7e8eea9a381b07e"]);
});

// Six councils whose plans were read in part, or not at all (F85, 22 Dec): the none says so; elsewhere it's plain.
t("Scotland: green belt 'none' says when it rests on a plan read in part, or not read", () => {
  const at = (lon, lat, council) => { const p = gbAt(lon, lat, { Scotland: 0, [council]: 0 }); return answerGb(p, [{ source: p.sources[0], features: [], meta: { dataset: "Green Belt, Scotland", completeness: "complete", fetched_km: 0 } }]); };
  for (const [lon, lat, council, words] of [[-4.2, 57.48, "Highland", /read only in part/], [-3.6, 55.07, "Dumfries and Galloway", /read only in part/], [-2.8, 55.6, "Scottish Borders", /read only in part/],
    [-2.96, 58.98, "Orkney Islands", /hasn't been read/], [-1.2, 60.2, "Shetland Islands", /hasn't been read/], [-6.4, 58.2, "Na h-Eileanan Siar", /hasn't been read/]]) {
    const r = at(lon, lat, council), l = line(statementOf(r));
    assert.equal(r.state, "none", council);
    assert.match(l, words, council); assert.match(l, /isn't a clear answer/, council);
  }
  const fife = gbAt(-3.2, 56.2, { Scotland: 0 });
  assert.doesNotMatch(line(statementOf(answerGb(fife, [{ source: fife.sources[0], features: [], meta: { dataset: "Green Belt, Scotland", completeness: "complete", fetched_km: 0 } }]))), /clear answer/);
});

console.log(`${passed} UK gap tests passed`);
