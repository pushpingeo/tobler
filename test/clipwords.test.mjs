// A reason is never cut mid-word (22 Dec: a printed report said "Scottish Water for pub").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { clipWords, WHY_MAX } from "../js/clipwords.js";
import { slimRun } from "../js/share.js";
import { notChecked } from "../js/checks.js";

test("short text is whole; long text ends at a word with an ellipsis", () => {
  assert.equal(clipWords("ask SEPA"), "ask SEPA");
  assert.equal(clipWords("ask Scottish Water for public supplies", 30), "ask Scottish Water for public…");
  assert.ok(clipWords("x".repeat(900)).length <= WHY_MAX);
});
test("every first sentence in the config fits, so no reason written there is ever cut", () => {
  const walk = (o, k = "") => { if (typeof o === "string") { if (/^(why|reason|note)$/.test(k)) assert.ok(o.split(/(?<=(?:\w{2}|\))\.)\s+(?=[A-Z])/)[0].length <= WHY_MAX, o); } else if (o && typeof o === "object") for (const [kk, v] of Object.entries(o)) walk(v, kk); };
  for (const f of readdirSync("catalogue/config").filter((x) => x.endsWith(".json"))) walk(JSON.parse(readFileSync(`catalogue/config/${f}`, "utf8")));
});
test("a not-checked reason reaches the record and the share link whole", () => {
  const why = "Scotland has no source protection zones: SEPA protects drinking water protected areas instead, which aren't the same thing; ask SEPA, and Scottish Water for public supplies about anything drawn near the site, and the council too";
  assert.ok(why.length > 200);
  const c = notChecked({ check: { id: "water.source-protection", topic: "water", label: "Groundwater source protection zones" }, sources: [] }, why);
  assert.equal(c.why, why);
  const rec = { type: "FeatureCollection", features: [], tobler_run: { schema: "tobler-run/3", id: "R1", flags: [], checked: [{ dataset: "d", result: "not checked", why }], checks: [{ id: "a", state: "not_checked", why }], data_gaps: [] } };
  const s = slimRun(rec).tobler_run;
  assert.equal(s.checks[0].why, why);
  assert.equal(s.checked[0].why, why);
});
