// The line under a failed turn (Tidy, 16 Dec): "Nothing was changed" only when no tool that can change the project
// was started. A failure after a place was made, a run ran or a layer came in says some of it may have happened.
import assert from "node:assert/strict";
import { failedTurnLine, runTurn, READ_ONLY } from "../js/converse.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const NOTHING = /Nothing was changed by this request/;

await test("no tools, or only lookups: nothing was changed", () => {
  assert.match(failedTurnLine("Network error."), NOTHING);
  assert.match(failedTurnLine("Network error.", { events: [{ model_round: 0 }, { tool: "find_place" }, { tool: "get_place", error: "x" }] }), NOTHING);
  assert.match(failedTurnLine("Network error", {}), /^That didn't work: Network error\. Nothing/);
});

await test("a changing tool ran (or failed) first: no claim that nothing changed", () => {
  for (const tool of ["make_place", "screen_site", "bring_in_layers", "remove_place", "edit_place", "run_study"]) {
    assert.ok(!READ_ONLY.has(tool));
    const ok = failedTurnLine("Overloaded", { events: [{ tool }], trace: true });
    assert.doesNotMatch(ok, NOTHING);
    assert.match(ok, /may have been done.*How I worked this out.*check your places/);
    assert.doesNotMatch(failedTurnLine("Overloaded", { events: [{ tool, error: "half way" }] }), NOTHING);
  }
});

await test("a direct run that threw before any event: not 'nothing changed'", () => {
  const t = failedTurnLine("Failed to fetch", { direct: { name: "screen_site", input: {} } });
  assert.doesNotMatch(t, NOTHING);
  assert.doesNotMatch(t, /How I worked this out/);
  assert.match(failedTurnLine("Failed to fetch", { direct: { name: "get_run" } }), NOTHING);
});

await test("end to end: a place made, then the model call fails", async () => {
  let calls = 0;
  const events = [];
  const callClaude = async () => {
    if (calls++ === 0) return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "make_place", input: {} }], usage: {} };
    throw new Error("Overloaded");
  };
  const err = await runTurn({ prompt: "", messages: [{ role: "user", content: "x" }], tools: [], exec: async () => ({ place: "Site A" }), callClaude, onEvent: (ev) => { if (ev.type === "tool") events.push({ tool: ev.name }); } }).catch((e) => e);
  assert.equal(err.message, "Overloaded");
  assert.doesNotMatch(failedTurnLine(err.message, { events, trace: true }), NOTHING);
});

console.log(`${passed} passed`);
