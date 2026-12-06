// The trigger check (scripts/trigger-check.mjs): how a candidate changes the tool list, and how a reply is scored.
// No network, no model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { variant, scoreReply, tallyRows, systemFor } from "../scripts/trigger-check.mjs";
import { INSTRUCTIONS } from "../mcp/desk.mjs";

const base = JSON.parse(readFileSync(new URL("../mcp/tools.json", import.meta.url), "utf8")).tools;

// The current variant is the tool list exactly as tobler-mcp offers it, prefixed.
const cur = variant("current", base, INSTRUCTIONS, null);
assert.equal(cur.tools.length, base.length);
assert.equal(cur.tools[0].name, "tobler_" + base[0].name);
assert.equal(cur.tools[0].description, base[0].description);
assert.deepEqual(cur.tools[0].input_schema, base[0].inputSchema);
assert.equal(cur.instructions, INSTRUCTIONS);

// A candidate puts its lead in front, replaces the first line of the instructions, and leaves the rest alone.
const c = variant("c9", base, INSTRUCTIONS, { instructions_first_line: "NEW FIRST", lead: { measure: "LEAD." } });
const m = c.tools.find((t) => t.name === "tobler_measure"), m0 = base.find((t) => t.name === "measure");
assert.equal(m.description, "LEAD. " + m0.description);
assert.equal(c.instructions.split("\n")[0], "NEW FIRST");
assert.deepEqual(c.instructions.split("\n").slice(1), INSTRUCTIONS.split("\n").slice(1));
assert.equal(c.tools.find((t) => t.name === "tobler_find_place").description, base.find((t) => t.name === "find_place").description);
assert.throws(() => variant("c9", base, INSTRUCTIONS, { lead: { no_such_tool: "x" } }));
assert.throws(() => variant("c9", base, INSTRUCTIONS, null));
assert.ok(systemFor("X").includes("<instructions>\nX\n</instructions>"));

// Scoring: the first Tobler tool, decoys apart.
assert.deepEqual(scoreReply([{ type: "text", text: "Let me look" }, { type: "tool_use", name: "web_search" }, { type: "tool_use", name: "tobler_find_place" }]),
  { calls: ["web_search", "tobler_find_place"], used: true, first: "find_place", web: true });
assert.deepEqual(scoreReply([{ type: "text", text: "GIS is…" }]), { calls: [], used: false, first: null, web: false });

// Tally: hits on use, false triggers on skip, errors apart.
const t = tallyRows([
  { model: "m", variant: "v", expect: "use", used: true }, { model: "m", variant: "v", expect: "use", used: false },
  { model: "m", variant: "v", expect: "skip", used: true }, { model: "m", variant: "v", expect: "skip", error: "x" },
]);
assert.deepEqual(t["m · v"], { use: [1, 2], skip: [1, 1], errors: 1 });
console.log("trigger-check tests passed");
