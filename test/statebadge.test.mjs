// The state badges (U2, 19 Dec): they mark the statement's qualifiers and never change its words.
import assert from "node:assert/strict";
import { statePieces } from "../js/statebadge.js";

const join = (ps) => ps.map((p) => p.text).join("");
const kinds = (t) => statePieces(t).filter((p) => p.kind).map((p) => `${p.kind}:${p.text}`);
const lines = [
  "not checked: not in Tobler's data yet",
  "at least 50 within 5 km (only a sample came back)",
  "none on the site in the sample that came back; present within 2 km",
  "Wind farms was only partly read, and nothing within reach was in the part that was, so this isn't a clear none",
  "2 within 1 km (1 on site, 1 at 0–100 m); nearest Surface water flooding (on site)",
  "",
];
for (const l of lines) assert.equal(join(statePieces(l)), l, "the words are unchanged");
assert.deepEqual(kinds(lines[0]), ["q-nc:not checked"]);
assert.deepEqual(kinds(lines[1]), ["q-least:at least", "q-part:only a sample came back"]);
assert.deepEqual(kinds(lines[2]), ["q-part:in the sample that came back"]);
assert.deepEqual(kinds(lines[3]), ["q-part:only partly read"]);
assert.deepEqual(kinds(lines[4]), []);
assert.deepEqual(kinds("Not checked beyond 100 m"), ["q-nc:Not checked"]);
console.log("6 state badge tests passed");
