// The statement (js/statement.js): one writer for a check's answer. Commit 1 moved checkLine here unchanged; this was
// proved against the old code on a synthetic matrix of every answer kind and qualifier (10,488 lines, three units
// systems, both, nearest off) and on the gate's eight records (4,764 lines), with no difference (8 Dec). These tests
// keep the value's shape and the qualifiers that must always reach the reader.
import assert from "node:assert/strict";
import { statementOf, line, REASONS, whyOf, pageOneOf, cellsOf, sameAnswer } from "../js/statement.js";
import { encodeRun, decodeRun, slimRun } from "../js/share.js";
import { classifyEvidence } from "../js/relevance.js";
import { nearestOf } from "../js/statement.js";
import { checkLine } from "../js/checks.js";

const t = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };

await t("each kind of answer gives its own kind of statement", () => {
  assert.equal(statementOf({ state: "not_checked", reason: "capped" }).kind, "not_checked");
  assert.equal(statementOf({ state: "not_checked", reason: "capped" }).why, REASONS.capped);
  assert.equal(statementOf({ state: "found", answer: "value_at_site", text: "x" }).kind, "value");
  assert.equal(statementOf({ state: "found", answer: "classes", classes: [] }).kind, "classes");
  assert.equal(statementOf({ state: "found", answer: "count_by_band", irz: [], inside: false }).kind, "irz");
  assert.equal(statementOf({ state: "found", answer: "inside", inside: true }).kind, "inside");
  assert.equal(statementOf({ state: "found", answer: "count_by_band", count: 1 }).kind, "count");
});

await t("a capped count is a floor, in the value and the words", () => {
  const c = { state: "found", answer: "count_by_band", reach_km: 2, count: 12, capped: true, bands: [{ from_km: 0, to_km: 2, label: "0–2 km", count: 12 }] };
  assert.equal(statementOf(c).at_least, true);
  assert.match(line(statementOf(c)), /^12\+ within 2 km/);
  assert.equal(checkLine(c), line(statementOf(c)));
});

await t("a class check with only a sample nearby says the site isn't clear", () => {
  const c = { state: "found", answer: "classes", reach_km: 0.5, on_site_unclear: true, classes: [{ label: "Zone 2", on_site: false, nearest_km: 0.2 }] };
  assert.match(line(statementOf(c)), /on the site: not clear \(only a sample came back\)/);
});

await t("partial records never read as a clear none", () => {
  const c = { state: "none", answer: "count_by_band", reach_km: 1, only_partial: true, partial: "3 councils" };
  assert.match(line(statementOf(c)), /isn't a clear answer/);
});

await t("distances follow the reader's units; both keeps the metric value beside them", () => {
  const c = { state: "found", answer: "count_by_band", reach_km: 2, count: 1, bands: [], nearest: { name: "X", distance_km: 1.5, relation: "outside" } };
  assert.match(line(statementOf(c), { units: "imperial" }), /mi/);
  assert.match(line(statementOf(c), { units: "imperial", both: true }), /km/);
  assert.doesNotMatch(line(statementOf(c), { nearest: false }), /nearest/);
});

// Commit 3: readers move to the statement.
const capNone = { id: "w", label: "Surface water", state: "not_checked", reason: "capped", reach_km: 0.5, none_within_km: 0.1,
  sampled: { dataset: "SEPA surface water", limit: 500 }, why: "none within 100 m (complete data); from 100 m to 500 m SEPA surface water sent only part of what it holds (its first 500), so that band isn't a clear none" };
await t("a capped none's words come from its values, so they follow the reader's units", () => {
  assert.equal(whyOf(statementOf(capNone)), capNone.why);
  const im = whyOf(statementOf(capNone), { units: "imperial" });
  assert.doesNotMatch(im, /\d m\b/); assert.match(im, /ft/);
});
await t("an old record with only stored words still reads them", () => {
  const { sampled, ...old } = capNone;
  assert.equal(whyOf(statementOf(old)), capNone.why);
});
await t("page one carries the qualifiers: at least, partial records, not clear", () => {
  const run = { checks: [
    { id: "a", label: "Listed buildings", topic: "heritage", state: "found", answer: "count_by_band", reach_km: 2, count: 12, capped: true, bands: [{ from_km: 0, to_km: 2, label: "0–2 km", count: 12 }], nearest: { name: "X", distance_km: 0.5 } },
    { id: "b", label: "Sewage", topic: "water", state: "found", answer: "count_by_band", reach_km: 1, count: 2, partial: "SEPA's register", bands: [{ label: "on site", count: 2 }], nearest: { name: "Y", distance_km: 0 } },
    { id: "c", label: "Surface water", topic: "water", state: "found", answer: "classes", reach_km: 0.5, on_site_unclear: true, classes: [{ label: "Medium", on_site: false, nearest_km: 0.2 }] },
  ] };
  const p = pageOneOf(run);
  assert.match(p.around[0].items[0].line, /^at least 12/);
  assert.match(p.onSite.find((x) => x.label === "Sewage").line, /partial records/);
  assert.match(p.onSite.find((x) => x.label === "Surface water").line, /not clear/);
});
await t("the data pack says whether a count is exact or a floor", () => {
  assert.equal(cellsOf(statementOf({ state: "found", answer: "count_by_band", count: 12, capped: true })).count_is, "at least");
  assert.equal(cellsOf(statementOf({ state: "found", answer: "count_by_band", count: 3 })).count_is, "exact");
});
await t("a re-run's diff compares answers, not words", () => {
  const { sampled, ...old } = capNone;
  assert.equal(sameAnswer({ ...capNone, why: "other words" }, capNone), true);
  assert.equal(sameAnswer(capNone, { ...capNone, none_within_km: 0.2 }), false);
});
await t("a link keeps a capped none's values", async () => {
  const rec = { type: "FeatureCollection", tobler_run: { id: "r", site: { name: "S" }, flags: [], checked: [], data_gaps: [], checks: [capNone] }, features: [] };
  const back = await decodeRun(await encodeRun(slimRun(rec)));
  assert.deepEqual(back.tobler_run.checks[0].sampled, capNone.sampled);
});

// Commit 4: the network answer.
const nnnOn = { name: "Natuurnetwerk Nederland (NNN)", why: "is a network of parcels", on_site: true, site_share: 0.18 };
const nnnCheck = { id: "bio.national-sites", label: "Nationally designated sites", topic: "biodiversity", must: true, state: "found", answer: "count_by_band", reach_km: 5, count: 0, bands: [], presence: [nnnOn] };
await t("a network on the site reads in Rob's words, and a flag citing the check classes on the site", () => {
  assert.equal(line(statementOf(nnnCheck)), "on the site (18% of it), and present out to 5 km. Natuurnetwerk Nederland (NNN) is a network of parcels, so it isn't counted.");
  assert.equal(nearestOf(nnnCheck).distance_km, 0);
  const r = classifyEvidence({ ref: nnnCheck.id, check: nnnCheck.id, name: "x", distance_km: 0 }, { byCheck: new Map([[nnnCheck.id, nnnCheck]]) });
  assert.equal(r.class, "on_site");
});
await t("page one shows a network on the site, or 'present' in its nearest's band; the pack says it isn't counted", () => {
  const p = pageOneOf({ checks: [nnnCheck, { ...nnnCheck, id: "b", label: "B", presence: [{ ...nnnOn, on_site: false, site_share: undefined, nearest_km: 1.2 }] }] });
  assert.match(p.onSite[0].line, /on the site \(18% of it\)/);
  assert.match(p.around[0].items[0].line, /^present: Natuurnetwerk/);
  assert.match(cellsOf(statementOf(nnnCheck)).qualifiers, /not counted/);
});
await t("a link keeps a network's presence", async () => {
  const rec = { type: "FeatureCollection", tobler_run: { id: "r", site: { name: "S" }, flags: [], checked: [], data_gaps: [], checks: [nnnCheck] }, features: [] };
  const back = await decodeRun(await encodeRun(slimRun(rec)));
  assert.deepEqual(back.tobler_run.checks[0].presence, nnnCheck.presence);
});

await t("a network's nearest keeps its own name when it has one (R11: Windy Hill), and never the stock one", async () => {
  const { fromSources } = await import("../js/checks.js");
  const plan = { check: { id: "community.homes", label: "Nearest homes", answer: "count_by_band", topic: "community-health", kind: "network" }, reach_km: 2, source: {} };
  const f = (name, km, unnamed) => ({ name, distance_km: km, ...(unnamed ? { unnamed: true } : {}), extra: {} });
  const r = fromSources(plan, [{ source: { osm: "homes", kind: "network", region: "World" }, features: [f("Windy Hill", 0.013), f("Homes (residential land)", 0.26, true)], meta: { dataset: "OpenStreetMap: residential land (completeness varies)" } }]);
  assert.equal(r.presence[0].nearest_name, "Windy Hill");
  assert.match(line(statementOf(r)), /nearest 13 m \(Windy Hill\)\. Residential land in OpenStreetMap is mapped as patches/);
});
