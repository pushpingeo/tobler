// The statement (js/statement.js): one writer for a check's answer. Commit 1 moved checkLine here unchanged; this was
// proved against the old code on a synthetic matrix of every answer kind and qualifier (10,488 lines, three units
// systems, both, nearest off) and on the gate's eight records (4,764 lines), with no difference (8 Dec). These tests
// keep the value's shape and the qualifiers that must always reach the reader.
import assert from "node:assert/strict";
import { statementOf, line, REASONS } from "../js/statement.js";
import { checkLine } from "../js/checks.js";

const t = (name, fn) => { try { fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };

t("each kind of answer gives its own kind of statement", () => {
  assert.equal(statementOf({ state: "not_checked", reason: "capped" }).kind, "not_checked");
  assert.equal(statementOf({ state: "not_checked", reason: "capped" }).why, REASONS.capped);
  assert.equal(statementOf({ state: "found", answer: "value_at_site", text: "x" }).kind, "value");
  assert.equal(statementOf({ state: "found", answer: "classes", classes: [] }).kind, "classes");
  assert.equal(statementOf({ state: "found", answer: "count_by_band", irz: [], inside: false }).kind, "irz");
  assert.equal(statementOf({ state: "found", answer: "inside", inside: true }).kind, "inside");
  assert.equal(statementOf({ state: "found", answer: "count_by_band", count: 1 }).kind, "count");
});

t("a capped count is a floor, in the value and the words", () => {
  const c = { state: "found", answer: "count_by_band", reach_km: 2, count: 12, capped: true, bands: [{ from_km: 0, to_km: 2, label: "0–2 km", count: 12 }] };
  assert.equal(statementOf(c).at_least, true);
  assert.match(line(statementOf(c)), /^12\+ within 2 km/);
  assert.equal(checkLine(c), line(statementOf(c)));
});

t("a class check with only a sample nearby says the site isn't clear", () => {
  const c = { state: "found", answer: "classes", reach_km: 0.5, on_site_unclear: true, classes: [{ label: "Zone 2", on_site: false, nearest_km: 0.2 }] };
  assert.match(line(statementOf(c)), /on the site: not clear \(only a sample came back\)/);
});

t("partial records never read as a clear none", () => {
  const c = { state: "none", answer: "count_by_band", reach_km: 1, only_partial: true, partial: "3 councils" };
  assert.match(line(statementOf(c)), /isn't a clear answer/);
});

t("distances follow the reader's units; both keeps the metric value beside them", () => {
  const c = { state: "found", answer: "count_by_band", reach_km: 2, count: 1, bands: [], nearest: { name: "X", distance_km: 1.5, relation: "outside" } };
  assert.match(line(statementOf(c), { units: "imperial" }), /mi/);
  assert.match(line(statementOf(c), { units: "imperial", both: true }), /km/);
  assert.doesNotMatch(line(statementOf(c), { nearest: false }), /nearest/);
});
