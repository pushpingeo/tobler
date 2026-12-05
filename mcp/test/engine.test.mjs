// The MCP engine, offline: every fetch fails and the model returns an empty judgement (as the gate's --offline), so
// this proves the plumbing, not an answer. Needs the private skills at worker/private (or TOBLER_SKILLS_DIR), as the
// gate does. Run from the repo's root: node mcp/test/engine.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../engine.mjs";
import { withManifest } from "../../scripts/private-skills.mjs";

const readCore = await withManifest(async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : JSON.parse(readFileSync(path, "utf8"))));
let modelCalls = 0;
const engine = createEngine({
  readCore,
  callClaude: async () => { modelCalls++; return { content: [{ type: "text", text: "Offline.\n```json\n{\"decision\":\"\",\"decision_why\":\"\",\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```" }], usage: { input_tokens: 1000, output_tokens: 100 }, stop_reason: "end_turn" }; },
  atlas: async () => { throw new Error("offline"); },
  epsg: async () => { throw new Error("offline"); },
  fetchFn: async () => { throw new Error("offline"); },
});
const desk = {};
const coordsIn = (o) => JSON.stringify(o).match(/"coordinates"\s*:/);

// Typed coordinates come back as a candidate (read in code, not searched for).
let r = await engine.call("find_place", { query: "55.9776, -3.6011" }, desk);
const c = r.result.candidates?.[0];
assert.ok(c?.id, `a candidate from typed coordinates (${JSON.stringify(r.result).slice(0, 200)})`);
assert.equal(desk.next_candidate, 1);
assert.ok(!coordsIn(r.result), "no coordinate lists in what the host reads");

// A 1 km² square on it, then a second call finds another candidate numbered on (C2, not C1 again).
r = await engine.call("make_place", { anchor: c.id, shape: "square", area_km2: 1, words: "a 1 km² site at 55.9776, -3.6011", match: "none", reason: "typed coordinates", name: "Test site", site_defined: true }, desk);
assert.equal(desk.places.length, 1, JSON.stringify(r.result).slice(0, 300));
assert.equal(r.result.place_now?.name, "Test site");
assert.ok(r.result.place_now.area_km2 > 0.99 && r.result.place_now.area_km2 < 1.01, `about 1 km² (${r.result.place_now.area_km2})`);
assert.ok(!coordsIn(r.result), "make_place's reply has no outline");
r = await engine.call("find_place", { query: "56.0, -3.5" }, desk);
assert.equal(r.result.candidates?.[0]?.id, "C2", "candidates are numbered on across calls");
assert.equal(desk.candidates.length, 2);

// The plan: no model call, nothing fetched.
r = await engine.call("plan_screen", { place: "Test site", asset_type: "solar" }, desk);
assert.equal(modelCalls, 0, "a plan asks no model");
assert.ok(r.result.will?.checks > 0, `the plan lists checks (${JSON.stringify(r.result.will)})`);

// The screen: one judgement, a record, a share code.
r = await engine.call("screen_place", { place: "Test site", asset_type: "solar" }, desk);
assert.equal(modelCalls, 1, "one judgement");
assert.ok(r.code && r.code.startsWith("v1."), "a share code to store");
assert.ok(Array.isArray(r.result.checked) && r.result.checked.length, "what was checked");
// Offline, every source that needs the network is "not checked", never "none found" (Tobler's own reference files
// still answer).
assert.ok(r.result.checked.filter((x) => !/Tobler reference/.test(x.dataset)).every((x) => x.result === "not checked"), "offline, nothing is 'none found'");
assert.ok(!coordsIn(r.result), "the run's detail has no coordinates");
const code = r.code;

// A run read back from its stored code, and its briefing, written by code.
r = await engine.call("get_run", {}, desk, { code });
assert.equal(r.result.site, "Test site");
r = await engine.call("get_briefing", {}, desk, { code });
assert.ok(r.result.scenes?.length, JSON.stringify(r.result).slice(0, 200));
assert.ok(r.result.scenes.every((s) => s.title && s.text), "each scene is a title and its text");
assert.ok(!coordsIn(r.result), "the briefing has no positions");

// Unknown place, unknown tool.
await assert.rejects(engine.call("screen_place", { place: "Nowhere", asset_type: "solar" }, desk), /No place called "Nowhere"/);
await assert.rejects(engine.call("delete_everything", {}, desk), /Unknown tool/);
console.log("mcp engine tests passed");
