import assert from "node:assert/strict";
import { tableStart, readTable } from "../js/replytable.js";

// The reply from 8 Dec, East Calder wind farms (shortened).
const lines = [
  "| Name | Status | Distance |",
  "|---|---|---|",
  "| Camilty | Application | 3.8 km |",
  "| Harburnhead Wind Farm (BGS record) | Listed as wind onshore, status not stated | 6.3 km |",
  "| Muirhall wind Farm Extension | Installed | 11.8 km |",
];
assert.equal(tableStart(lines), 0);
const t = readTable(lines);
assert.deepEqual(t.head, ["Name", "Status", "Distance"]);
assert.equal(t.body.length, 3);
assert.deepEqual(t.body[0], ["Camilty", "Application", "3.8 km"]);
assert.deepEqual(t.align, ["left", "left", "right"]);
assert.deepEqual(t.rest, []);

// A lead-in line, a table, then a line after it.
const mixed = ["The nearest three:", "| A | B |", "| :-- | --: |", "| x | 1 |", "| y |", "That's all."];
assert.equal(tableStart(mixed), 1);
const m = readTable(mixed.slice(1));
assert.deepEqual(m.align, ["left", "right"]);
assert.deepEqual(m.body[1], ["y", ""]);
assert.deepEqual(m.rest, ["That's all."]);

// Escaped pipes stay in the cell; pipes in ordinary prose aren't a table.
assert.deepEqual(readTable(["| a \\| b | c |", "|--|--|", "| 1 | 2 |"]).head, ["a | b", "c"]);
assert.equal(tableStart(["Use the A | B toggle", "then carry on"]), -1);
assert.equal(tableStart(["| just one row |"]), -1);

console.log("replytable: ok");
