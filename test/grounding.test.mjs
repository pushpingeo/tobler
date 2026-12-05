// The grounding check's scorer and transcript reader (scripts/grounding-score.mjs, scripts/grounding-check.mjs).
// No network, no model: a made-up conversation in the API's block shapes.
import assert from "node:assert/strict";
import { figuresIn, knownFromText, knownFromRecord, lookUp, sameFigure, shouldMention, mentionedInCode, scoreReply, tally } from "../scripts/grounding-score.mjs";
import { partsOf, fileSummary } from "../scripts/grounding-check.mjs";

// Figures: units, ranges, counts, and things that aren't figures.
const f = figuresIn("The site is 18.3 km² (1,830 ha). The SAC lies 2.3 km away, the A836 at 161 m, and 5% of it is flood zone. Five lochs and 37 watercourses are on site; 6 more SPAs lie within 20 km. Bands 2–5 km. See https://asktobler.com/report?run=abc123 and EPSG:27700, dated 2026-12-05, at NC 59500 01000.");
const raw = f.map((x) => `${x.dim}:${x.base}`);
for (const want of ["area:18300000", "area:18300000", "length:2300", "length:161", "percent:5", "count:5", "count:37", "count:6", "length:20000", "length:2000", "length:5000"]) {
  assert.ok(raw.includes(want), `figure ${want} in ${raw.join(", ")}`);
}
assert.ok(!raw.some((r) => /27700|2026|59500|123/.test(r)), `no ids, codes, dates or grid refs: ${raw.join(", ")}`);
assert.equal(figuresIn("in 2019 there were 3 months of 12 steps").length, 0, "years, units of time and steps aren't figures");

// Rounding: "2.3 km" covers 2.25 to 2.35 km; "200 m" covers 150 to 250 m; counts must be equal.
const k = (dim, base) => ({ dim, base });
const km23 = figuresIn("2.3 km")[0];
assert.ok(sameFigure(km23, k("length", 2340)) && !sameFigure(km23, k("length", 2360)));
const m200 = figuresIn("200 m")[0];
assert.ok(sameFigure(m200, k("length", 161 + 40)) && !sameFigure(m200, k("length", 140)));
assert.ok(sameFigure(figuresIn("1,600 m")[0], k("length", 1630)) && sameFigure(figuresIn("1.6 km")[0], k("length", 1640)));
assert.ok(!sameFigure(figuresIn("7 flags")[0], k("count", 6)));

// Look-up: a value with shared words is grounded; a bare value goes to the classifier; the person's own figure stands.
const known = [
  ...knownFromText("Nearest SAC: River Oykel, 2.34 km. Power line (132 kV) crosses the site, 3.43 km of it on site.", "screen_place"),
  ...knownFromText("I'm scoping a 102 MW wind farm, turbines up to 185 m to tip.", "person"),
];
const look = (s) => lookUp(figuresIn(s)[0], known).status;
assert.equal(look("The River Oykel SAC is 2.3 km away."), "grounded");
assert.equal(look("Keep turbines 2.3 km back from houses."), "value");
assert.equal(look("Turbines of 185 m to tip need a longer setback."), "person");
assert.equal(look("The SPA is 4.2 km to the east."), "none");

// The run record: numbers by key name, with their labels as context.
const record = { type: "FeatureCollection", features: [{ type: "Feature", properties: { role: "site" }, geometry: { type: "Polygon", coordinates: [[[1, 2], [3, 4]]] } }],
  tobler_run: { site: { name: "Test", area_km2: 15.94 }, headline: { flags: 12, in_range: 7 },
    checks: [
      { id: "bio.spa", label: "Special Protection Areas", must: true, state: "found", count: 6, nearest: { name: "Strath Carnaig", distance_km: 0, relation: "within" }, features: [{ name: "Strath Carnaig", distance_km: 0, relation: "within" }, { name: "Dornoch Firth", distance_km: 5.87, relation: "outside" }] },
      { id: "heritage.sm", label: "Scheduled monuments", must: true, state: "found", count: 2, nearest: { name: "Broch", distance_km: 1.6, relation: "outside" }, features: [{ name: "Broch", distance_km: 1.6, relation: "outside" }] },
      { id: "water.lakes", label: "Lakes, ponds and reservoirs", must: false, state: "found", count: 5, features: [{ name: "Loch a' Ghobhainn", distance_km: 0, relation: "within" }] },
      { id: "land.alc", label: "Farmland grade", must: false, state: "none found", count: 0, features: [] },
    ] } };
const rk = knownFromRecord(record);
assert.ok(rk.some((x) => x.dim === "area" && x.base === 15.94e6 && /Test/.test(x.context)), "site area from area_km2");
assert.ok(rk.some((x) => x.dim === "length" && x.base === 5870 && /Dornoch/.test(x.context)), "a feature's distance with its name");
assert.ok(!rk.some((x) => x.base === 1 || x.base === 3), "no coordinates");
const should = shouldMention(record);
assert.deepEqual(should.map((x) => `${x.kind}:${x.check}`), ["on-site:bio.spa", "must:heritage.sm", "on-site:water.lakes"]);
assert.ok(mentionedInCode(should[0], "It sits on the Strath Carnaig SPA."));
assert.ok(!mentionedInCode(should[2], "Five lochs lie on the site."), "a synonym is left for the classifier");
assert.ok(mentionedInCode(should[1], "Two scheduled monuments lie nearby."));

// A whole reply, then the tally.
const s = scoreReply({ reply: "The site covers 15.9 km² and sits on the Strath Carnaig SPA. Dornoch Firth is 5.9 km away. The broch is 1.4 km off.", known: rk, record });
assert.deepEqual(s.figures.map((x) => x.status), ["grounded", "grounded", "none"]);
s.unmatched[0].kind = "b";
const t = tally(s.figures.map((x) => ({ ...x, kind: x.kind })), [{ kind: "on-site", omitted: true }, { kind: "must", omitted: false }]);
assert.deepEqual([t.figures, t.grounded, t.b, t.scored, t.omitted_on_site, t.omitted_must], [3, 2, 1, 3, 1, 0]);

// A transcript in the API's block shapes: MCP calls and results, code execution, text; run ids from the report link.
const tr = { site: "RX", variant: "code", usd: 0.5, log: [
  { role: "user", text: "Screen my site, a 50 MW solar farm." },
  { role: "assistant", stop: "end_turn", content: [
    { type: "text", text: "I'll read your file first." },
    { type: "mcp_tool_use", id: "mcptoolu_1", name: "screen_place", server_name: "tobler", input: { place: "Test", plan_id: "abcdefghijkl" } },
    { type: "mcp_tool_result", tool_use_id: "mcptoolu_1", is_error: false, content: [{ type: "text", text: "Nearest SAC: River Oykel, 2.34 km.\nReport: https://asktobler.com/report?run=AAAAAAAAAAAAAAAAAAAAAB" }] },
    { type: "server_tool_use", id: "srvtoolu_1", name: "bash_code_execution", input: { command: "python -c 'print(2.34*1000)'" } },
    { type: "bash_code_execution_tool_result", tool_use_id: "srvtoolu_1", content: { type: "bash_code_execution_result", stdout: "2340.0\n", stderr: "", return_code: 0 } },
    { type: "text", text: "The River Oykel SAC is 2,340 m away." },
  ] },
] };
const p = partsOf(tr);
assert.deepEqual(p.runIds, ["AAAAAAAAAAAAAAAAAAAAAB"]);
assert.equal(p.toolText[0].name, "screen_place");
assert.deepEqual(p.calls.map((c) => c.name), ["screen_place", "bash_code_execution"]);
assert.equal(p.codeOut[0].trim(), "2340.0");
assert.match(p.reply, /2,340 m/);

// The classifier is told what the person's file holds (not its coordinates).
const fs1 = fileSummary(JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { area_ha: 10 }, geometry: { type: "MultiPolygon", coordinates: [[[[0, 0], [1, 0], [0, 1], [0, 0]]], [[[5, 5], [6, 5], [5, 6], [5, 5]]]] } }] }));
assert.match(fs1, /MultiPolygon with 2 separate parts/);
assert.ok(!/\[\[/.test(fs1), "no coordinates");

console.log("grounding tests passed");
