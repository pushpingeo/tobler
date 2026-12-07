// The query: whether an answer was everything, and what a check may say from a sample (the consolidation, 8 Dec;
// CLAUDE.md invariant 12; fault 77). Run with: npm test
import assert from "node:assert/strict";
import { completenessOf, withCompleteness, sampledAnswers } from "../js/query.js";
import { fromSources } from "../js/checks.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };

const plan = (answer = "count_by_band", extra = {}) => ({ check: { id: "t", topic: "heritage", label: "Listed buildings", answer, must: true }, reach_km: 5, ...extra });
const src = (o = {}) => ({ title: "Listed buildings", region: "england", role: "primary", ...o });
const ans = (features, meta = {}, source = src()) => withCompleteness({ source, features, meta: { dataset: source.title, ...meta } });

test("one word for what a fetcher said: complete, capped, partial, failed", () => {
  assert.equal(completenessOf({ features: [], meta: {} }).completeness, "complete");
  assert.equal(completenessOf({ features: [], meta: { capped: false } }).completeness, "complete");
  const c = completenessOf({ features: [], meta: { capped: "The service returned its 500-feature limit for this box, so there may be more." } });
  assert.equal(c.completeness, "capped");
  assert.match(c.reason, /500-feature limit/);
  assert.equal(completenessOf({ features: [], meta: { capped: true } }).completeness, "capped", "the OpenStreetMap copy says only true");
  assert.equal(completenessOf({ features: [], meta: { partial: "Tiles 3 and 4 weren't read." } }).completeness, "partial");
  assert.equal(completenessOf({ not_checked: "The publisher's service didn't answer." }).completeness, "failed");
  // Written once into meta, so a check reads it rather than working it out.
  assert.equal(withCompleteness({ features: [], meta: { capped: true } }).meta.completeness, "capped");
  assert.deepEqual(withCompleteness({ not_checked: "x" }), { not_checked: "x" });
});

test("the record says which layer was sampled, and a check's answer is unchanged by it (step 1 records only)", () => {
  const r = fromSources(plan(), [ans([{ name: "Far", distance_km: 30 }], { capped: "The service returned its 500-feature limit for this box, so there may be more.", limit: 500 })]);
  assert.equal(r.sources[0].completeness, "capped");
  assert.equal(r.state, "none", "the rule that a sample is never none comes in step 2 (fault 77)");
  const c = fromSources(plan(), [ans([{ name: "Far", distance_km: 30 }])]);
  assert.equal(c.sources[0].completeness, undefined, "only a sample is marked on the source line");
});

test("sampledAnswers ignores failed and supplementary answers", () => {
  assert.equal(sampledAnswers([{ source: src(), not_checked: "x" }]).length, 0);
  assert.equal(sampledAnswers([ans([], { capped: true }, src({ supplementary: true }))]).length, 0);
  assert.equal(sampledAnswers([ans([], { capped: true })]).length, 1);
});

console.log(`${passed} query tests passed`);
