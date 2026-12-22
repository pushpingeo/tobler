// tobler-mcp's rules with fakes: keys, the JSON-RPC exchange, limits, the circuit breaker, stored runs and replies.
// No network, no container. node mcp/test/desk.test.mjs (from the repo's root)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rpc, keyFrom, whichKey, deskCall, screenCost, sha256hex, PROTOCOLS, INSTRUCTIONS, feedbackEntry, loggedDeskCall, callEntry } from "../desk.mjs";
import { screenText, planText, briefingText } from "../replies.mjs";

const TOOLS = JSON.parse(readFileSync("mcp/tools.json", "utf8")).tools;

// Keys: header, x-api-key or address. Keys live in D1 (test/keysd1.test.mjs); here, only the checks' derived keys.
const req = (path, headers = {}) => new Request(`https://mcp.example${path}`, { method: "POST", headers });
assert.deepEqual(keyFrom(req("/mcp", { authorization: "Bearer abc" })), { key: "abc", path: "/mcp" });
assert.deepEqual(keyFrom(req("/mcp", { "x-api-key": "abc" })), { key: "abc", path: "/mcp" });
assert.equal(keyFrom(req("/k/abcdefghijklmnopqrstuvwxyz012345/mcp")).key, "abcdefghijklmnopqrstuvwxyz012345");
assert.equal(keyFrom(req("/mcp")), null);
assert.equal(keyFrom(req("/k/short/mcp")), null, "a key in the address must be a real key's length");
assert.equal(keyFrom(req("/other", { authorization: "Bearer abc" })), null);
const KEY = "tk_test_0123456789abcdefghijklmnop";
assert.equal(await whichKey(KEY), null, "with no D1, a key nobody derived is refused");
assert.equal(await whichKey("nope"), null);
assert.equal(await whichKey(""), null);
const check = await sha256hex("tobler-mcp-check:s3cret");
assert.equal((await whichKey(check, { checkSecret: "s3cret" })).id, "deploy-check");
assert.equal(await whichKey(check, { checkSecret: "" }), null, "no secret, no deploy-check key");
{ const g = await whichKey(await sha256hex("tobler-mcp-grounding:s3cret"), { checkSecret: "s3cret" });
  assert.equal(g.id, "grounding-check"); assert.equal(g.screens_per_day, 20);
  assert.equal(feedbackEntry({ expected: "x", happened: "y" }, g).entry.page, "deploy-check", "the grounding check's feedback is skipped by the digest"); }

// JSON-RPC.
let r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, { tools: TOOLS });
assert.equal(r.result.protocolVersion, "2025-06-18");
assert.ok(r.result.capabilities.tools && /never work out distances/i.test(r.result.instructions));
r = await rpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } }, { tools: TOOLS });
assert.equal(r.result.protocolVersion, PROTOCOLS[0], "an unknown version gets ours");
assert.equal(await rpc({ jsonrpc: "2.0", method: "notifications/initialized" }, { tools: TOOLS }), null);
r = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/list" }, { tools: TOOLS });
assert.deepEqual(r.result.tools.map((t) => t.name), ["find_place", "make_place", "site_from_file", "list_places", "find_features_near", "measure", "plan_screen", "screen_place", "get_run", "get_briefing", "send_feedback"]);
assert.ok(r.result.tools.every((t) => t.inputSchema?.type === "object" && t.description.length > 40));
r = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "nope" } }, { tools: TOOLS });
assert.equal(r.error.code, -32602);
r = await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "list_places" } }, { tools: TOOLS, callTool: async () => { throw new Error("boom"); } });
assert.equal(r.result.isError, true, "a tool's failure is a tool result the host reads, not a protocol error");
r = await rpc({ jsonrpc: "2.0", id: 6, method: "resources/list" }, { tools: TOOLS });
assert.equal(r.error.code, -32601);
r = await rpc({ id: 7, method: "ping" }, { tools: TOOLS });
assert.equal(r.error.code, -32600, "not JSON-RPC 2.0");

// Cost: Haiku 5.5's rates; over 100,000 tokens, five times.
assert.equal(screenCost({ input_tokens: 50000, output_tokens: 6000 }).toFixed(4), "0.0080");
assert.equal(screenCost({ input_tokens: 120000, output_tokens: 6000 }).toFixed(4), "0.0750");

// A desk with fakes.
function setup({ spent = 0, screensAll = 0, code = "v1.CODE", engineFails = false } = {}) {
  const st = { desk: { places: [] }, counts: {}, usd: spent, all: screensAll, runs: new Map(), calls: [] };
  const deps = {
    base: "https://asktobler.com", capUsd: 6, capScreens: 60, now: () => Date.parse("2026-12-05T10:00:00Z"),
    loadDesk: async () => JSON.parse(JSON.stringify(st.desk)),
    saveDesk: async (d) => { st.desk = d; },
    engine: async (tool, args, desk, { code: c = null, checkOnly = false } = {}) => {
      st.calls.push({ tool, args, code: c, checkOnly });
      if (checkOnly) return args.hold ? { held: args.hold, result: { place: { name: args.place, area_km2: 1 }, will: { checks: 40, no_data: 3, range: "local", furthest_km: 5, asset_label: "solar farm" }, plan_id: "abcdefghijkl" }, desk } : { result: { plan_ok: true }, desk };
      if (engineFails) throw new Error("engine down");
      if (tool === "screen_place" && args.hold) return { held: args.hold, result: { place: { name: args.place, area_km2: 1 }, will: { checks: 40, no_data: 3, range: "local", furthest_km: 5, asset_label: "solar farm" }, plan_id: "abcdefghijkl" }, desk };
      if (tool === "screen_place") return { result: { site: args.place, asset: "solar farm", scope: "the site and its surroundings", distances: "0 m to 5 km", headline: "1 finding on the site.", flags: [{ risk: "Ancient woodland on the site", where: "on the site", source: "Natural England, OGL" }], checked: [{ dataset: "SSSI", publisher: "Natural England", result: "features" }, { dataset: "Flood zones", publisher: "EA", result: "not checked", why: "service down" }], data_gaps: [] }, desk: { ...desk, touched: true }, code, usage: { input_tokens: 40000, output_tokens: 5000 }, when: "2026-12-05T10:00:00Z", place: { name: args.place, area_km2: 1, where: "Scotland" } };
      if (tool === "plan_screen") return { result: { place: { name: args.place, area_km2: 1 }, will: { checks: 40, no_data: 3, range: "local", furthest_km: 5, asset_label: "solar farm" } }, desk };
      if (tool === "get_run") return { result: { site: "Test site", flags: [] } };
      if (tool === "get_briefing") return { result: { site: "Test site", seconds: 80, scenes: [{ title: "Test site", text: "A desk screen." }] } };
      return { result: { places: [] }, desk };
    },
    count: async (what, by) => { st.counts[what] = (st.counts[what] || 0) + by; if (what === "screens") st.all += by; return st.counts[what]; },
    ledger: { spent: async () => st.usd, screens: async () => st.all, add: async (u) => { st.usd += u; } },
    runs: { put: async (id, c, meta) => st.runs.set(id, { c, meta }), get: async (id) => st.runs.get(id)?.c || null },
    runIdOf: async () => "AAAAAAAAAAAAAAAAAAAAAA", checkCode: async (c) => { if (!c.startsWith("v1.")) throw new Error("not a run"); },
  };
  return { st, deps };
}
const key = { id: "rob", screens_per_day: 2, calls_per_day: 50 };

// A screen: counted, priced, stored under mcp/ with who ran it, the desk kept, and a reply with links and what wasn't checked.
let { st, deps } = setup();
r = await deskCall("screen_place", { place: "Test site", asset_type: "solar" }, key, deps);
assert.equal(st.counts.screens, 1);
assert.ok(st.usd > 0.006 && st.usd < 0.007, `spend recorded (${st.usd})`);
assert.equal(st.runs.get("AAAAAAAAAAAAAAAAAAAAAA").meta.key, "rob");
assert.equal(st.desk.touched, true);
const text = r.content[0].text;
assert.match(text, /Report: https:\/\/asktobler\.com\/report\?run=AAAAAAAAAAAAAAAAAAAAAA/);
assert.match(text, /Briefing .*video\?run=AAAAAAAAAAAAAAAAAAAAAA/);
assert.match(text, /Flood zones \(EA\): service down/);
assert.match(text, /not checked is not "none"/);
assert.match(text, /Kept for 90 days/);
assert.equal(r.structuredContent.run_id, "AAAAAAAAAAAAAAAAAAAAAA");

// The key's daily screens, then refused (and the refused one isn't counted); other tools still work.
await deskCall("screen_place", { place: "Test site", asset_type: "solar" }, key, deps);
r = await deskCall("screen_place", { place: "Test site", asset_type: "solar" }, key, deps);
assert.equal(r.isError, true);
assert.match(r.content[0].text, /used its 2 screenings for today, so this screening didn't run and wasn't counted/);
assert.equal(st.counts.screens, 2, "a refused screen gives its count back");
r = await deskCall("plan_screen", { place: "Test site", asset_type: "solar" }, key, deps);
assert.match(r.content[0].text, /40 checks, out to 5 km/);
assert.match(r.content[0].text, /3 checks have no data source/);
assert.match(r.content[0].text, /ask before running screen_place/);

// The circuit breaker: spend or screens across all keys.
({ st, deps } = setup({ spent: 6.01 }));
r = await deskCall("screen_place", { place: "Test site" }, key, deps);
assert.equal(r.isError, true);
assert.match(r.content[0].text, /reached its spending limit for today, shared by everyone testing it, so this screening didn't run and wasn't counted\. It resets at midnight UTC\. plan_screen, find_place, the map and earlier analyses still work\./);
assert.ok(st.calls.every((c) => c.checkOnly), "with the breaker open, only the plan is checked: no screen runs");
({ st, deps } = setup({ screensAll: 60 }));
r = await deskCall("screen_place", { place: "Test site" }, key, deps);
assert.equal(r.isError, true);
assert.match(r.content[0].text, /reached its limit of 60 screenings for today/, "says which ceiling");

// A failed screen isn't counted against the key.
({ st, deps } = setup({ engineFails: true }));
await assert.rejects(deskCall("screen_place", { place: "Test site" }, key, deps), /engine down/);
assert.equal(st.counts.screens, 0);

// A run too big to store: no links, and the reply says so.
({ st, deps } = setup({ code: null }));
r = await deskCall("screen_place", { place: "Test site" }, key, deps);
assert.match(r.content[0].text, /too big to store/);
assert.equal(st.runs.size, 0);

// Reading runs: a bad or unknown id is a plain refusal; a stored one is read through the engine with its code.
({ st, deps } = setup());
r = await deskCall("get_run", { run_id: "x" }, key, deps);
assert.equal(r.isError, true);
assert.match(r.content[0].text, /saved for 90 days/);
st.runs.set("BBBBBBBBBBBBBBBBBBBBBB", { c: "v1.STORED" });
r = await deskCall("get_run", { run_id: "BBBBBBBBBBBBBBBBBBBBBB" }, key, deps);
assert.equal(st.calls.at(-1).code, "v1.STORED");
assert.equal(r.structuredContent.site, "Test site");
r = await deskCall("get_briefing", { run_id: "BBBBBBBBBBBBBBBBBBBBBB" }, key, deps);
assert.match(r.content[0].text, /^Test site: A desk screen\./);
assert.match(r.content[0].text, /video\?run=BBBBBBBBBBBBBBBBBBBBBB/);
assert.match(r.content[0].text, /written by code/);

// Calls per day.
({ st, deps } = setup());
const few = { ...key, calls_per_day: 1 };
await deskCall("list_places", {}, few, deps);
r = await deskCall("list_places", {}, few, deps);
assert.match(r.content[0].text, /used its 1 calls for today/);

// The screen reply never claims "none" for a source that wasn't checked.
assert.doesNotMatch(screenText({ site: "S", checked: [{ dataset: "A", result: "not checked" }], flags: [] }), /none found/i);
// An experimental country's line reaches the host (H1), second, after what was screened.
assert.match(screenText({ site: "S", experimental: "Experimental: Tobler's checks for Australia are a draft.", flags: [] }).split("\n")[1], /^Experimental: Tobler's checks for Australia/);
assert.doesNotMatch(screenText({ site: "S", flags: [] }), /Experimental/);
// What sits on the site in no flag is said with its answer (F60, 22 Dec), and nothing is said when there's none.
{ const t = screenText({ site: "S", checked: [], flags: [], on_site_not_flagged: ["Radon: 1 to 3% of homes at or above the action level (all of the site)"] });
  assert.match(t, /Also found on the site by the checks, not raised as flags:\n- Radon: 1 to 3% of homes/);
  assert.doesNotMatch(screenText({ site: "S", flags: [] }), /not raised as flags/); }
// What a host's model reads is the text (9 Dec, a tester driving the server by hand): a flag's caveat and next step,
// and the layers offered after the run, were in structuredContent only.
{
  const t = screenText({ site: "S", checked: [], flags: [{ risk: "Landfill on the site", where: "on the site", why: "One record's name doesn't read like a landfill, so check its source.", next_step: "a ground investigation" }],
    offered_after_run: [{ id: "L1", for: "Surface water flooding", dataset: "Risk of Flooding from Surface Water", publisher: "Environment Agency", licence: "OGL v3", state: "offered" }, { id: "L2", for: "Peat", dataset: "P", state: "added" }] });
  assert.match(t, /Note: One record's name doesn't read like a landfill/);
  assert.match(t, /Next step: a ground investigation\./);
  assert.match(t, /Not used in this screen: the atlas lists a layer[^\n]*\n- Surface water flooding: Risk of Flooding from Surface Water \(Environment Agency\), licence as stated: OGL v3/);
  assert.doesNotMatch(t, /- Peat: P/, "only layers still on offer are listed");
}
// The plan names every check, how far it looks and what has no data, so there is something to say yes to.
{
  const t = planText({ place: { name: "S" }, plan_id: "abc", will: { checks: 3, no_data: 1, range: "500 m to 5 km, by check", furthest_km: 5, asset_label: "solar farm", changes: ["every count check to 5 km (was 500 m to 20 km, by check)"],
    list: [{ check: "bio.sac", topic: "Biodiversity", label: "Special Areas of Conservation", reach_km: 5, must: true }, { check: "bio.sssi-irz", topic: "Biodiversity", label: "SSSI Impact Risk Zones", reach_km: 0 },
      { check: "water.surface-water", topic: "Water", label: "Surface water flooding", reach_km: 0.5, no_data: "England's surface water map isn't in Tobler's data yet" }] } });
  assert.match(t, /- Biodiversity: Special Areas of Conservation \(5 km, must\); SSSI Impact Risk Zones \(on the site\)/);
  assert.match(t, /will come back "not checked" \(never "none"\):\n- Surface water flooding: England's surface water map isn't in Tobler's data yet/);
  assert.match(t, /Changed from the defaults, as asked: every count check to 5 km/);
  // A plan from an older engine (no list) still reads as before.
  assert.match(planText({ place: { name: "S" }, plan_id: "abc", will: { checks: 3, no_data: 1, range: "r", furthest_km: 5 } }), /1 check has no data source for this place/);
}
// The briefing's first scene opens with the site's name already: not said twice.
assert.ok(briefingText({ seconds: 60, scenes: [{ title: "S", text: "S: a desk screen for a solar farm." }, { title: "The site", text: "It covers 70 ha." }] }, { id: "R".repeat(22), base: "https://a.example" }).startsWith("S: a desk screen for a solar farm.\n\nThe site: It covers 70 ha."));
// A flag's source is said once (the grounding rerun, 6 Dec, read "Source: Source: …").
{
  const t = screenText({ site: "S", checked: [], flags: [{ risk: "R", where: "on the site", source: "Source: A; also B." }] });
  assert.ok(t.includes("Source: A; also B.") && !/Source:\s*Source:/.test(t), t);
}
console.log("mcp desk tests passed");

// Feedback (5 Dec): stored as one session-log entry the digest reads; needs expected and happened; capped per day;
// the deploy check's own is marked so the digest skips it; nothing reaches the engine.
{
  const { st, deps } = setup();
  const sent = [];
  deps.feedback = async (e) => sent.push(e);
  let r = await deskCall("send_feedback", { expected: "a map  of the flags", happened: "only text", asked: "screen my site", run_id: "AAAAAAAAAAAAAAAAAAAAAA", kind: "missing" }, key, deps);
  assert.ok(!r.isError && /Sent to Tobler/.test(r.content[0].text) && /fb-20261205-/.test(r.structuredContent.ref));
  assert.equal(sent.length, 1);
  const b = JSON.parse(sent[0].body);
  assert.deepEqual({ ...b.feedback, ref: "x" }, { on: "mcp", key: "rob", ref: "x", expected: "a map of the flags", happened: "only text", asked: "screen my site", kind: "missing", run: "AAAAAAAAAAAAAAAAAAAAAA" });
  assert.equal(sent[0].page, "mcp");
  assert.equal(sent[0].session, "mcp-rob-2026-12-05");
  assert.equal(st.calls.length, 0, "feedback never starts the engine");
  r = await deskCall("send_feedback", { expected: "x" }, key, deps);
  assert.equal(r.isError, true, "what happened is needed");
  r = await deskCall("send_feedback", { expected: "x", happened: "y", kind: "rude", run_id: "short" }, key, deps);
  const b2 = JSON.parse(sent.at(-1).body).feedback;
  assert.ok(!("kind" in b2) && !("run" in b2), "an unknown kind or a bad run id is dropped, not stored");
  for (let i = 0; i < 18; i++) await deskCall("send_feedback", { expected: "x", happened: "y" }, key, deps);
  r = await deskCall("send_feedback", { expected: "x", happened: "y" }, key, deps);
  assert.equal(r.isError, true, "20 a day per key");
  assert.match(r.content[0].text, /20 pieces of feedback today/);
  assert.equal(feedbackEntry({ expected: "x", happened: "y" }, { id: "deploy-check" }).entry.page, "deploy-check");
  delete deps.feedback;
  r = await deskCall("send_feedback", { expected: "x", happened: "y" }, key, deps);
  assert.equal(r.isError, true, "no store, a plain refusal");
  assert.match(INSTRUCTIONS, /send_feedback\. Send it only with their yes/);
  const t = TOOLS.find((x) => x.name === "send_feedback");
  assert.deepEqual(t.inputSchema.required, ["expected", "happened"]);
  assert.match(t.description, /only when the person asks/);
}
console.log("feedback tests passed");

// A screen held for its plan (fault 55): nothing counted, the plan comes back with its id and says why.
{
  const before = await deps.count("screens", 0);
  const h = await deskCall("screen_place", { place: "Test site", hold: "changed" }, key, deps);
  assert.ok(!h.isError && /Nothing was run/.test(h.content[0].text) && /plan_id abcdefghijkl/.test(h.content[0].text), h.content[0].text.slice(0, 200));
  assert.equal(await deps.count("screens", 0), before, "a held screen isn't counted");
  // With today's screens used up, a changed plan still comes back as the plan (not as "limit reached").
  const full = setup({ spent: 100 });
  const h2 = await deskCall("screen_place", { place: "Test site", hold: "changed" }, key, full.deps);
  assert.ok(!h2.isError && /Nothing was run/.test(h2.content[0].text), h2.content[0].text.slice(0, 160));
  const h3 = await deskCall("screen_place", { place: "Test site" }, key, full.deps);
  assert.ok(h3.isError && /spending limit for today/.test(h3.content[0].text), "a matching plan over the limit is refused as before");
  console.log("held-plan tests passed");
}

// What the host reads of a run (faults 57, 58, 61): each kind's own nearest; no page settings; no page run id.
{
  const { nearestOfEach, forHost } = await import("../replies.mjs");
  const f = { evidence: [
    { name: "A836", distance_km: 1.088, dataset: "OpenStreetMap: main roads (completeness varies; Tobler's copy)" },
    { name: "Far North Line", distance_km: 1.3, dataset: "OpenStreetMap: railways (completeness varies)" },
    { name: "Main roads: 2 within 2 km (2 at 1–2 km); nearest A836, 1.1 km", distance_km: 1.088, dataset: "OpenStreetMap: main roads (completeness varies)" },
  ] };
  assert.equal(nearestOfEach(f), "A836, 1.09 km (main roads); Far North Line, 1.3 km (railways)");
  assert.equal(nearestOfEach({ evidence: [f.evidence[0]] }), "", "one kind needs no list");
  // F82: an old map's label nearer than its precision reads "within 150 m", as its check line does.
  assert.equal(nearestOfEach({ evidence: [
    { name: "Old shaft", distance_km: 0.04, precision_m: 150, dataset: "Historic maps: mines and quarries", traced: true },
    { name: "A71", distance_km: 0.6, dataset: "OpenStreetMap: main roads", traced: true },
  ] }), "Old shaft, within 150 m (Historic maps: mines and quarries); A71, 600 m (main roads)");
  // A count line's nearest wins over a further cited feature of the same kind (6 Dec, R6's scheduled monuments).
  const hes = "Scheduled Monuments, Scotland (Historic Environment Scotland)";
  const g = { evidence: [
    { name: "Listed buildings: 19 within 2 km (1 on site); nearest Laverhay Farmhouse and Steading (on site)", distance_km: 0, dataset: "Listed Buildings, Scotland (Historic Environment Scotland)" },
    { name: "Laverhay Farmhouse and Steading", distance_km: 0, dataset: "Listed Buildings, Scotland (Historic Environment Scotland)" },
    { name: "Scheduled monuments: 153 within 10 km (1 on site, 1 at 0–100 m); nearest Laverhay Cottage, enclosure 480m NNE of (on site)", distance_km: 0, dataset: hes },
    { name: "Poldean, standing stone 110m SSW of", distance_km: 0.01, dataset: hes }] };
  assert.equal(nearestOfEach(g), "Laverhay Farmhouse and Steading, on or touching the site (Listed Buildings); Laverhay Cottage, enclosure 480m NNE of, on or touching the site (Scheduled Monuments)");
  // A count line joining two sources says nothing about which one its nearest is.
  const j = { evidence: [
    { name: "Main roads: 18 within 2 km; nearest M9 (next to the site, 40 m)", distance_km: 0.04, dataset: "OpenStreetMap: main roads (completeness varies; copy); OpenStreetMap: B roads (completeness varies; copy)" },
    { name: "B8046", distance_km: 0.5, dataset: "OpenStreetMap: B roads (completeness varies; copy)" },
    { name: "M9", distance_km: 0.04, dataset: "OpenStreetMap: main roads (completeness varies; copy)" }] };
  assert.equal(nearestOfEach(j), "M9, 40 m (main roads); B8046, 500 m (B roads)");
  assert.equal(nearestOfEach({ evidence: [{ name: "Main roads: 3 within 2 km; nearest A9, 1.2 km", distance_km: 1.2, dataset: "OpenStreetMap: main roads (x)" }, { name: "A1", distance_km: 1.5, dataset: "OpenStreetMap: main roads (x)" }, { name: "Railway", distance_km: 2, dataset: "OpenStreetMap: railways (x)" }] }),
    "A9, 1.2 km (main roads); Railway, 2 km (railways)", "a distance after the name is dropped");
  const d = forHost({ run: "R1", site: "S",
    checked: [{ why: "This dataset's licence is non-commercial (e.g. WDPA). Tobler leaves it out unless the person switches on non-commercial data in settings. Use another source, or" }],
    data_gaps: ["Peat not checked (non-commercial licence, off in Settings); the main gap", "Peat was not checked (non-commercial licence, off).",
      "Peat and carbon-rich soils were not checked (non-commercial licence); peat depth affects foundations, so switch it on in Settings if you want it."],
    checks: ["Peat and carbon-rich soils: not checked: non-commercial licence: off unless switched on in Settings", "Offshore wind farms: not checked: The publisher's service didn't answer: atlas: wfs: the server answered in XML. Report it as not checked, not as n"] });
  assert.equal(d.run, undefined, "no page run id");
  const all = JSON.stringify(d);
  assert.ok(!/settings|WDPA|another source, or|Report it as/i.test(all), all);
  assert.match(d.data_gaps[2], /peat depth affects foundations\.$/);
  assert.match(d.checked[0].why, /non-commercial/);
  console.log("host-reading tests passed");
}

// Every tool call is logged (5 Dec): tool, inputs, outcome, time, run id; never a file's contents or feedback's words;
// a failed or missing log never changes the reply; Tobler's own check keys are marked so the digest skips them.
{
  const { st, deps } = setup();
  const logged = [];
  let t = Date.parse("2026-12-05T10:00:00Z");
  deps.now = () => (t += 250);
  deps.log = async (e) => logged.push(e);
  const body = (i) => JSON.parse(logged[i].body).mcp;
  const plain = await deskCall("screen_place", { place: "Test site" }, key, setup().deps);
  let r = await loggedDeskCall("screen_place", { place: "Test site", asset_type: "solar" }, key, deps);
  assert.equal(r.content[0].text, plain.content[0].text, "the reply is the same with logging on");
  let m = body(0);
  assert.equal(m.tool, "screen_place"); assert.equal(m.key, "rob"); assert.equal(m.ok, true);
  assert.equal(m.run_id, "AAAAAAAAAAAAAAAAAAAAAA"); assert.equal(m.counts.flags, 1); assert.ok(m.ms > 0);
  assert.equal(logged[0].session, "mcp-rob-2026-12-05"); assert.equal(logged[0].page, "mcp"); assert.equal(logged[0].visitor, "mcp:rob");
  r = await loggedDeskCall("screen_place", { place: "Test site", hold: "unseen" }, key, deps);
  assert.equal(body(1).held, "unseen", "a screen held for its plan is logged as held");
  const secret = "PROPRIETARY-OUTLINE ".repeat(500);
  await loggedDeskCall("site_from_file", { files: [{ name: "red line.geojson", text: secret }, { name: "b.zip", base64: "QUJDRA==" }], name: "Site" }, key, deps);
  m = body(2);
  assert.deepEqual(m.args.files, [{ name: "red line.geojson", bytes: secret.length }, { name: "b.zip", bytes: 4 }]);
  assert.ok(!logged[2].body.includes("PROPRIETARY"), "a file's contents never reach the log");
  deps.feedback = async () => {};
  await loggedDeskCall("send_feedback", { expected: "my private words", happened: "other words", kind: "missing" }, key, deps);
  assert.ok(!logged[3].body.includes("private words"), "feedback's words are its own entry, not the call's");
  assert.equal(body(3).args.kind, "missing");
  await loggedDeskCall("find_place", { query: "x".repeat(900), also: Array.from({ length: 30 }, (_, i) => `p${i}`) }, key, deps);
  m = body(4);
  assert.ok(m.args.query.length <= 200); assert.equal(m.args.also.length, 11); assert.equal(m.args.also.at(-1), "(20 more)");
  const failing = setup({ engineFails: true }).deps;
  failing.log = async (e) => logged.push(e);
  await assert.rejects(loggedDeskCall("screen_place", { place: "Test site" }, key, failing), /engine down/);
  assert.equal(body(5).error, "engine down", "a thrown call is logged, then thrown on");
  const broken = setup().deps;
  broken.log = () => { throw new Error("log down"); };
  r = await loggedDeskCall("list_places", {}, key, broken);
  assert.ok(!r.isError, "a log that throws doesn't change the reply");
  broken.log = async () => { throw new Error("log down"); };
  r = await loggedDeskCall("list_places", {}, key, broken);
  assert.ok(!r.isError, "a log that rejects doesn't change the reply");
  r = await loggedDeskCall("list_places", {}, key, setup().deps);
  assert.ok(!r.isError, "no log at all is fine");
  assert.equal(callEntry("list_places", {}, { id: "grounding-check" }).page, "deploy-check", "Tobler's own checks are skipped by the digest");
  assert.equal(JSON.parse(callEntry("get_run", { run_id: "x" }, key, { result: { content: [{ text: "No run" }], isError: true } }).body).mcp.error, "No run");
  console.log("mcp call-log tests passed");
}
