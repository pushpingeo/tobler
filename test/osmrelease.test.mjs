// A run says which release of Tobler's OpenStreetMap copy it read (invariant 15, phase 3, 16 Dec): the copy's answer
// carries `release`, and the record's `checked` rows keep it as `osm_release` (beside `via` and `data_as_of`), through
// the share link. Before this the meta had it and the record dropped it, so a re-run couldn't say which release it read.
import assert from "node:assert/strict";
const F = await import("./runfakes.mjs");
const { runScreening } = await import("../js/ntrrun.js");
const { chooseAsset } = await import("../js/reach.js");
const { slimRun } = await import("../js/share.js");
const G = await import("../js/geometry.js");

const NOW = () => "2026-12-16T09:00:00.000Z";
const C = [-1.08, 53.9];
const yard = { name: "York solar", feature: G.squareAround(C, 1, 0), origin: { method: "drawn" } };
const asked = [];
// The copy answers every kind it's asked for, with nothing in reach.
const copy = async (kinds) => { asked.push(...kinds); return { elements: [], kinds, release: "2026-12-09", data_as_of: "2026-12-08T21:21:32Z", capped: false }; };
const never = async () => { throw new Error("the model was called"); };
const out = await runScreening({ broughtIn: [], host: { ...F.host(), analyst: () => "off", osmSnapshot: copy }, site: yard,
  asset: chooseAsset(F.table, { asset_type: "solar", offshore: false, area_km2: 1 }), skill: F.skill, callClaude: never, runId: "R1",
  inputs: { asset_type: "solar", asset_label: "solar farm" }, now: NOW });
const rec = out.record || out;
const rows = rec.tobler_run.checked.filter((c) => c.via === "copy");
assert.ok(asked.length && rows.length, "the run asked the copy and kept its rows");
for (const c of rows) {
  assert.equal(c.osm_release, "2026-12-09", c.evidence);
  assert.equal(c.data_as_of, "2026-12-08T21:21:32Z", c.evidence);
}
const slim = slimRun(rec, { now: NOW });
const shared = slim.tobler_run.checked.filter((c) => c.via === "copy");
assert.equal(shared.length, rows.length, "the share link keeps every copy row");
assert.ok(shared.every((c) => c.osm_release === "2026-12-09" && c.data_as_of), "with its release and data date");
console.log(`ok a run keeps the OpenStreetMap copy's release (${rows.length} rows), through the share link`);
