// The nightly atlas contract check's offline parts (H6 step 4): which layers a checkout binds, and what's wrong with a
// record. The live calls run in release-watch.yml.
import assert from "node:assert/strict";
import { boundIds, recordFaults, TOOLS } from "../scripts/atlas-contract.mjs";

const ids = boundIds(new URL("..", import.meta.url).pathname);
assert.ok(ids.size > 150, `the catalogue binds many layers (${ids.size})`);
assert.ok([...ids.values()].every((files) => files.length && files.every((f) => f.startsWith("catalogue/"))));
assert.ok([...ids.keys()].every((id) => /^[0-9a-f]{16}$/.test(id)), "atlas ids are 16 hex characters");
assert.deepEqual(recordFaults({ title: "x", publisher: "y", licence: "unknown", endpoints: [{}] }), []);
assert.deepEqual(recordFaults({ title: "x", publisher: "y", endpoints: [] }), ["no licence", "no endpoints"]);
assert.deepEqual(recordFaults(null), ["no record"]);
// The tools named are the ones tobler-api lets a page call (its ATLAS_TOOLS).
import { readFileSync } from "node:fs";
const worker = readFileSync(new URL("../worker/worker.js", import.meta.url), "utf8");
const allowed = JSON.parse(worker.match(/const ATLAS_TOOLS = new Set\((\[[^\]]*\])\)/)[1]);
assert.deepEqual([...TOOLS].sort(), [...allowed].sort());
console.log("atlas contract tests pass");
