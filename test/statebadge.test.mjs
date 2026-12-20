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

// Tied to the statement's own words (the health review, 19 Dec): each qualifier the statement holds as a value is
// badged in the line it writes, so new wording there can't drop a badge without this failing.
const { statementOf, line } = await import("../js/statement.js");
const capped = { state: "found", answer: "count_by_band", reach_km: 2, count: 12, capped: true, bands: [{ from_km: 0, to_km: 2, label: "0–2 km", count: 12 }] };
assert.equal(statementOf(capped).at_least, true);
assert.ok(kinds(line(statementOf(capped))).some((k) => k.startsWith("q-least:")), `at_least → q-least: ${line(statementOf(capped))}`);
const nc = { state: "not_checked", reason: "failed", reach_km: 1 };
assert.ok(kinds(line(statementOf(nc))).some((k) => k.startsWith("q-nc:")), `not_checked → q-nc: ${line(statementOf(nc))}`);
const sample = { state: "found", answer: "classes", reach_km: 0.5, on_site_unclear: true, classes: [{ label: "Zone 2", on_site: false, nearest_km: 0.2 }] };
assert.ok(kinds(line(statementOf(sample))).some((k) => k.startsWith("q-part:")), `a sample → q-part: ${line(statementOf(sample))}`);
assert.deepEqual(kinds("12+ within 2 km"), ["q-least:12+"]);
assert.deepEqual(kinds("1,000+ within 5 km"), ["q-least:1,000+"]);
assert.deepEqual(kinds("A1+ road"), [], "a + inside a name isn't a count");
console.log("7 state badge tests passed");
