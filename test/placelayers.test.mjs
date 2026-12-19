// Step 2 (Rob, 19 Dec): a place keeps the layers brought in for it, filled once from older runs, marked with the run;
// a removed layer stays removed; readings are values (a capped one is never "none"); MCP's view is add-only.
import assert from "node:assert/strict";
import { layersFromRun, mergeLayers, removeLayer, liveLayers, layerRows, layersForMcp, layersForRun } from "../js/placelayers.js";
import { placeSnapshot } from "../js/projectstore.js";
import { placeBody } from "../web/accounts/places.mjs";

const run = (id, place, { added = [], brought_in = [], at = "2026-12-18T10:00:00Z" } = {}) =>
  ({ type: "FeatureCollection", features: [], tobler_run: { id, place_id: place, started_at: at, finished_at: at, added, brought_in } });
const lay = (aid, extra = {}) => ({ atlas_id: aid, dataset: `Layer ${aid}`, publisher: "Natural England", licence: "OGL v3", licence_class: "open", topic: "biodiversity", for: "ancient woodland", kept: { url: "https://x" }, checked_at: "2026-12-18T10:01:00Z", count: 3, inside: 1, ...extra });

// From a run: its added layers (not the failed ones) and what it carried in, each marked with the run.
const r1 = run("R1", "p1", { added: [lay("a"), lay("b", { not_checked: "HTTP 503" }), { dataset: "no id" }] });
const got = layersFromRun(r1);
assert.deepEqual(got.map((l) => l.atlas_id), ["a"]);
assert.equal(got[0].from_run, "R1"); assert.equal(got[0].brought_at, "2026-12-18T10:01:00Z"); assert.equal(got[0].count, undefined, "a reading isn't a layer's property");
const r2 = run("R2", "p1", { brought_in: [lay("a")], added: [lay("c")], at: "2026-12-19T09:00:00Z" });

// Merging: once per layer, never across places, and a removal stays.
const p = { id: "p1" };
assert.ok(mergeLayers(p, r1)); assert.ok(mergeLayers(p, r2));
assert.deepEqual(p.layers.map((l) => [l.atlas_id, l.from_run]), [["a", "R1"], ["c", "R2"]]);
assert.equal(mergeLayers(p, r1), false, "reading the same runs again changes nothing");
assert.equal(mergeLayers({ id: "other" }, r1), false, "another place's run isn't merged");
assert.ok(removeLayer(p, "a", () => "2026-12-19T12:00:00Z"));
assert.equal(mergeLayers(p, r1), false, "a removed layer isn't brought back by an old run");
assert.deepEqual(liveLayers(p).map((l) => l.atlas_id), ["c"]);
assert.equal(removeLayer(p, "a"), false);
// A place with no runs' layers still gets an (empty) list once, so "filled" is recorded.
const q = { id: "p2" }; mergeLayers(q, run("R3", "p2")); assert.deepEqual(q.layers, []);

// Rows for the Data tab: the latest reading of each, as values; capped stays capped; removed last.
const r4 = run("R4", "p1", { added: [lay("c", { capped: true, count: 500 })], at: "2026-12-19T15:00:00Z" });
const rows = layerRows(p, [r1, r2, r4]);
assert.deepEqual(rows.map((x) => x.atlas_id), ["c", "a"]);
assert.deepEqual(rows[0].reading, { run: "R4", checked_at: "2026-12-18T10:01:00Z", count: 500, inside: 1, capped: true });
assert.ok(rows[1].removed_at);
const failed = layerRows({ id: "p1", layers: [{ atlas_id: "b" }] }, [r1])[0].reading;
assert.equal(failed.not_checked, "HTTP 503"); assert.equal(failed.count, undefined, "a failed reading has no count, never 0");

// It travels: the browser project and the account's place body both keep it.
assert.deepEqual(placeSnapshot({ ...p, card: {} }).layers, JSON.parse(JSON.stringify(p.layers)));
assert.deepEqual(placeBody(p).layers, p.layers);
// MCP: live layers only, add-only fields.
assert.deepEqual(layersForMcp(p), [{ dataset: "Layer c", publisher: "Natural England", licence: "OGL v3", for: "ancient woodland", from_run: "R2", brought_at: "2026-12-18T10:01:00Z" }]);

// Part 2: what a later run reads. The place's live layers, plus any its runs hold that the list hasn't picked up yet;
// a removed one stays out; the place itself isn't changed; in the run's broughtIn shape.
const before = JSON.stringify(p);
const forRun = layersForRun(p, [r1, r2, run("R5", "p1", { added: [lay("d")] }), run("R6", "other", { added: [lay("e")] })]);
assert.deepEqual(forRun.map((l) => l.atlas_id), ["c", "d"], "live layers plus R5's new one; not the removed a, not another place's e");
assert.equal(JSON.stringify(p), before, "the place isn't changed");
assert.deepEqual(Object.keys(forRun[0]).sort(), ["atlas_id", "dataset", "for", "kept", "licence", "licence_full", "publisher", "topic"]);
assert.deepEqual(layersForRun({ id: null, layers: [lay("x")] }), [], "an unsaved place has no layers to carry");
// A layer carried in that this run couldn't read stays the place's (the next run asks again); a failed bring-in doesn't.
const r7 = run("R7", "p3", { brought_in: [lay("f", { not_checked: "HTTP 503" })], added: [lay("g", { not_checked: "timed out" })] });
assert.deepEqual(layersFromRun(r7).map((l) => l.atlas_id), ["f"]);
console.log("placelayers: ok");

// Put back (the Data tab's "Layers kept for this site", 19 Dec): a removed layer is live again; a live one can't be "put back".
{
  const { restoreLayer } = await import("../js/placelayers.js");
  const s = { id: "p9", layers: [{ atlas_id: "x", removed_at: "2026-12-19T12:00:00Z" }, { atlas_id: "y" }] };
  assert.ok(restoreLayer(s, "x"));
  assert.deepEqual(liveLayers(s).map((l) => l.atlas_id), ["x", "y"]);
  assert.equal(restoreLayer(s, "y"), false);
  assert.equal(restoreLayer(s, "none"), false);
}

// A place's project and what's put away survive a save (the working set, 19 Dec: signed in, a moved place lost its
// project tag at its first save because placeSnapshot didn't carry it).
{
  const snap = placeSnapshot({ id: "p7", name: "Kept", tags: ["t_farms01"], archived_at: "2026-12-19T10:00:00Z", runs_archived: ["a".repeat(22)], card: {} });
  assert.deepEqual([snap.tags, snap.archived_at, snap.runs_archived], [["t_farms01"], "2026-12-19T10:00:00Z", ["a".repeat(22)]]);
}
