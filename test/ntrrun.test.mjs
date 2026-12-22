// Tests for sealed NTR runs, the run record, the slider helpers, re-assessment and scale-aware distances.
// Atlas and model are faked; the site is a 10 km square field west of Shetland (Rosebank-like).
import { headlineFor, classifyEvidence, checkMaps, placeWords } from "../js/relevance.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as R from "../js/reference.js";
import { createPlaceTools } from "../js/placetools.js";
import { parseSkill } from "../js/converse.js";
import { chooseAsset, readDistances, runBand, runDistancesLine, ladderBand, runRings } from "../js/reach.js";
import { answerLayerChecks, runScreening, openRun, gatherChecks, fetchChecks, traceChecks, judge, settleRecord, footprintOf, RUN_SCHEMA } from "../js/ntrrun.js";
import { evidenceKey } from "../js/run/ids.js";
import { sameLines, evidenceWithin, nearestByTheme, flagBeyond, reassess, headline } from "../js/run/reassess.js";
import { createScreening } from "../js/run/session.js";
import { parseResult, traceFlags, traceResult, notRaisedGap } from "../js/run/trace.js";
import * as G from "../js/geometry.js";
import { siteChange, rerunInput, runLines, outOfDateText } from "../js/outofdate.js";
import * as K from "../js/checks.js";
import { loadCatalogue } from "../js/countryconfig.js";
import { buildScreenConfig } from "../js/screenconfig.js";
import { laeaInverse } from "../js/areabudget.js";
import { budgetRules, resolveDeductions, classMatches } from "../js/developable.js";
import { BUDGET_RULE_IDS, BUDGET_ASSETS } from "../js/placetools.js";
import { finishTurn, changedLine } from "../js/runreply.js";
import { readCatalogue } from "./catalogue.mjs";
import * as M from "../js/measure.js";
// The plan comes first (plan step 2, 1 Dec): a first run of a skill on a place is held with what it would do, and
// the card's button sends it. This is that button; anything that isn't a plan comes back as it is.
const go = async (t, tool, input) => { const o = await t.exec(tool, input); if (o?.held !== "plan") return o; t.approvePending(input.place); return t.exec(tool, input); };

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b} (±${tol})`);

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const table = JSON.parse(read("../catalogue/assets.json"));
const trusted = JSON.parse(read("../catalogue/trusted.json"));
const checksCat = readCatalogue();
const BASELINE_IDS = new Set(checksCat.checks.flatMap((c) => c.sources.map((s) => s.atlas_id)).filter(Boolean));
// The screen's skill is private (B3): the page has its name and version from tobler-api's /skills (a stand-in here).
const MANIFEST = JSON.parse(read("fixtures/skills-manifest.json")).skills;
const privateSkill = (n) => ({ ...MANIFEST.find((x) => x.name === n), private: true });
const skill = privateSkill("ntr-screening");
const ref = R.createReference(async (n) => JSON.parse(read(`../data/ref/${n}.json`)));

const FIELD = [-3.95, 60.98];
const square = G.squareAround(FIELD, 100, 0); // 10 km square
const east = (km) => M.destination(FIELD, 5 + km, 90);

// Fake atlas: pipelines (one inside, one 1.5 km out, one 30 km out), wrecks (2 km and 45 km), a failing heritage layer.
const atlasCalls = [];
async function atlas(tool, args) {
  atlasCalls.push([tool, args]);
  if (tool === "find_datasets" && /pipeline/i.test(args.text || "")) return { matches: 1, results: [{ id: "pipe", title: "UKCS pipelines (WGS84)", publisher: "North Sea Transition Authority", capabilities: ["query"], licence: "NSTA Open User Licence" }] };
  if (tool === "find_datasets" && /wreck/i.test(args.text || "")) return { matches: 2, results: [
    { id: "wreck", title: "Worldwide wreck locations (UK Hydrographic Office)", publisher: "EMODnet Human Activities", capabilities: ["query"], licence: "Creative Commons CC-BY 4.0" },
    { id: "broken", title: "Heritage Ship Wrecks", publisher: "EMODnet Human Activities", capabilities: ["query"], licence: "Creative Commons CC-BY 4.0" }] };
  if (tool === "find_datasets") return { matches: 0, results: [] };
  // Crown Estate Scotland's pipelines layer is the subsea pipelines check's source: the same lines, so a screen run from
  // the conversation (no layers brought in) still has pipelines to judge.
  if (tool === "fetch_features" && (args.id === "pipe" || args.id === "c026fa004eab396c")) {
    const line = (a, b, name) => ({ type: "Feature", geometry: { type: "LineString", coordinates: [a, b] }, properties: { PIPE_NAME: name, Lease_Description: name } });
    return { returned: 3, features: [
      line(FIELD, M.destination(FIELD, 2, 0), "Rosebank 9 inch Production flowline 1"),
      line(east(1.5), M.destination(east(1.5), 2, 0), "West of Shetland Pipeline"),
      line(east(30), M.destination(east(30), 2, 0), "Clair export"),
    ] };
  }
  if (tool === "fetch_features" && args.id === "wreck") return { returned: 2, features: [
    { type: "Feature", geometry: { type: "Point", coordinates: east(2) }, properties: { name: "TROLDFOS (POSSIBLY)", date_sunk: "19170418" } },
    { type: "Feature", geometry: { type: "Point", coordinates: east(45) }, properties: { name: "FAR WRECK" } },
  ] };
  if (tool === "fetch_features" && args.id === "broken") throw new Error("atlas: fetch failed");
  // Boundaries: a Faroe–UK treaty line 12 km west of the field, and one far away (an antimeridian line the box query
  // also returns). Baseline layers: one protected area 20 km north; the others answer empty.
  if (tool === "fetch_features" && args.id === "9760b5061ea298eb") return { returned: 2, features: [
    { type: "Feature", geometry: { type: "LineString", coordinates: [M.destination(FIELD, 17, -90), M.destination(M.destination(FIELD, 17, -90), 30, 0)] },
      properties: { line_name: "Faeroe (Denmark) - United Kingdom", line_type: "Treaty", territory1: "Faeroe", sovereign1: "Denmark", territory2: "United Kingdom", sovereign2: "United Kingdom" } },
    { type: "Feature", geometry: { type: "LineString", coordinates: [[179, 65], [-179, 66]] }, properties: { line_name: "Russia - Alaska (United States)", line_type: "Treaty" } }] };
  if (tool === "fetch_features" && args.id === "154dfce48e32f9ee") return { returned: 1, features: [
    { type: "Feature", geometry: M.circle(M.destination(FIELD, 28, 0), 3).geometry, properties: { name: "Faroe-Shetland Sponge Belt", desig_eng: "Nature Conservation Marine Protected Area" } }] };
  // MARPOL's "North West European waters": a wide area the field lies within (around the site, not on it).
  if (tool === "fetch_features" && args.id === "751ddc65885f897d") return { returned: 1, features: [
    { type: "Feature", geometry: turf.bboxPolygon([-15, 48, 10, 64]).geometry, properties: { name: "North West European waters" } }] };
  // UK sites: JNCC's offshore layer holds SACs and MPAs together; NatureScot's SAC layer has the same SAC under its
  // own code field, so the check counts it once.
  const wyville = M.circle(M.destination(FIELD, 40, -60), 8).geometry;
  if (tool === "fetch_features" && args.id === "1d6371b702df0abc") return { returned: 2, features: [
    { type: "Feature", geometry: wyville, properties: { SITE_NAME: "Wyville Thomson Ridge", SITE_CODE: "UK0030354", SITE_STATU: "SAC" } },
    { type: "Feature", geometry: M.circle(M.destination(FIELD, 28, 0), 3).geometry, properties: { SITE_NAME: "Faroe-Shetland Sponge Belt", SITE_CODE: "UKNCMPA015", SITE_STATU: "NCMPA" } }] };
  if (tool === "fetch_features" && args.id === "7d382e1686a08bff") return { returned: 1, features: [
    { type: "Feature", geometry: wyville, properties: { NAME: "Wyville Thomson Ridge", PA_CODE: "UK0030354" } }] };
  if (tool === "fetch_features" && BASELINE_IDS.has(args.id)) return { returned: 0, features: [] };
  throw new Error(`unexpected ${tool} ${JSON.stringify(args)}`);
}
const host = (nonCommercial = true) => ({ ref, readers: { default: "atlas" }, anchors: [], headers: {}, atlas, firms: null, trusted, checks: checksCat, esriLicence: () => false, nonCommercial: () => nonCommercial, fetchFn: async () => ({ ok: true, json: async () => [] }), places: () => [], findPlace: () => null, skillText: () => "" });

// Flags cite evidence by id (25 Nov). In a scripted run the ids come from what the run showed the model: refIn finds
// a feature's id by name in the messages so far (a tool result's "ref", or "E7 Name" in the checks' lines).
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function refIn(req, name) {
  const texts = (req?.messages || []).flatMap((m) => (typeof m.content === "string" ? [m.content] : m.content.flatMap((b) => (b.type === "tool_result" ? [String(b.content)] : b.type === "text" ? [b.text] : []))));
  for (const t of texts) {
    const m = t.match(new RegExp(`"ref":"(E\\d+)"[^{}]*?"name":"${esc(name)}"`, "i")) || t.match(new RegExp(`\\b(E\\d+) ${esc(name)} `, "i"));
    if (m) return m[1];
  }
  return name;
}
const RESULT = (extra = "", ref = (n) => n) => `Rosebank screened as an offshore oil field (assumed greenfield).

\`\`\`json
{"site":{"place":"Area 1"},"distances_km":{"near":2,"close":10,"wider":50},
 "flags":[
  {"risk":"Wreck close to the field could need a survey and avoidance zone","theme":"PS8","confidence":"medium","why":"heritage and safety",
   "evidence":["${ref("TROLDFOS (POSSIBLY)")}"]},
  {"risk":"Existing pipelines on and near site (simultaneous operations)","theme":"PS4","confidence":"high","why":"SIMOPS",
   "evidence":["${ref("Rosebank 9 inch Production flowline 1")}","${ref("West of Shetland Pipeline")}"]},
  {"risk":"Seabird colonies on Shetland may be in spill reach","theme":"PS6","confidence":"low","why":"regional knowledge",
   "evidence":["Foula seabird colony (regional knowledge)"]}${extra}
 ],
 "checked":[],"data_gaps":["Key Biodiversity Areas not checked","Heritage Ship Wrecks not checked (service failed)"]}
\`\`\``;

// A scripted model: find data, then fetch (asking for less than the wider band, which the run overrides), then answer.
function scriptedModel(script) {
  const calls = [];
  let i = 0;
  const fn = async (req) => {
    calls.push(req);
    const step = script[Math.min(i++, script.length - 1)];
    return typeof step === "function" ? step(req) : step;
  };
  fn.calls = calls;
  return fn;
}
const use = (id, name, input) => ({ type: "tool_use", id, name, input });
const toolTurn = (...uses) => ({ stop_reason: "tool_use", content: uses, usage: { input_tokens: 1000, output_tokens: 50 } });
const final = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 2000, output_tokens: 400 } });
// Since 26 Nov the screen's analyst has no tools: the pipelines, wrecks and the failing wreck layer come in as layers
// the person brought in after an earlier run (the same fetches the analyst used to make), and one call judges them.
const standardScript = () => scriptedModel([(req) => final(RESULT("", (n) => refIn(req, n)))]);
const BROUGHT = [
  { atlas_id: "pipe", dataset: "UKCS pipelines (WGS84)", publisher: "North Sea Transition Authority", licence: "NSTA Open User Licence", topic: "community-health", for: "Pipelines" },
  { atlas_id: "wreck", dataset: "Worldwide wreck locations (UK Hydrographic Office)", publisher: "EMODnet Human Activities", licence: "Creative Commons CC-BY 4.0", topic: "heritage", for: "Shipwrecks" },
  { atlas_id: "broken", dataset: "Heritage Ship Wrecks", publisher: "EMODnet Human Activities", licence: "Creative Commons CC-BY 4.0", topic: "heritage", for: "Shipwrecks" },
];
const site = { name: "Area 1", feature: square, origin: { method: "words", words: "Rosebank", confidence: "high", match: "name_and_type", shape: "feature", anchor: { name: "Rosebank", source: { title: "UKCS offshore hydrocarbon fields (WGS84)", publisher: "North Sea Transition Authority", licence: "not stated" } } } };

await test("the asset for a run: offshore oil field at global scale, with the reason and its footprint (reach tests: test/reach.test.mjs)", () => {
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  assert.equal(d.scale, "global");
  assert.equal(d.footprint_km, 5);
  assert.match(d.scale_why, /offshore oil or gas field offshore/);
  assert.equal(d.row, true);
});

await test("bands: one ladder, and old runs keep theirs", () => {
  assert.deepEqual([0, 0.05, 1.9, 7, 49, 51].map((k) => ladderBand(k, 50)), ["on site", "0–100 m", "1–2 km", "5–10 km", "30–50 km", "beyond"]);
  const old = { distances: { near: 2, close: 10, wider: 50 } };
  assert.deepEqual([0, 1.9, 2, 7, 49, 51].map((k) => runBand(k, old)), ["on site", "near", "near", "close", "wider", "beyond"]);
});

await test("parseResult takes the last JSON block and keeps the summary above it", () => {
  const p = parseResult(RESULT());
  assert.equal(p.json.flags.length, 3);
  assert.match(p.summary, /^Rosebank screened/);
  assert.equal(parseResult("no json here").json, null);
});

await test("the interim record: what code knows before the model judges, and asking for it changes nothing (9 Dec)", async () => {
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const args = () => ({ broughtIn: BROUGHT, host: host(), site, asset: d, skill, callClaude: standardScript(), model: "claude-haiku-5-5", runId: "R1",
    inputs: { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field", asset_assumed: true }, now: () => "2026-11-18T05:00:00Z" });
  const plain = await runScreening(args());
  let interimP = null, modelCalledBefore = null, calls = 0;
  const a = args(); const model = a.callClaude;
  const asked = await runScreening({ ...a, callClaude: (...x) => { calls++; return model(...x); },
    onEvent: (ev) => { if (ev.type === "checks_done") { modelCalledBefore = calls; interimP = ev.record(); } } });
  const interim = await interimP;
  // It arrives before the model is asked, holds every check and evidence row the finished run holds, and no judgement.
  assert.equal(modelCalledBefore, 0);
  assert.equal(interim.tobler_run.interim, true);
  assert.deepEqual(interim.tobler_run.flags, []);
  assert.equal(interim.tobler_run.summary, "");
  assert.deepEqual(interim.tobler_run.checks, asked.tobler_run.checks);
  assert.deepEqual(interim.features.map((f) => f.properties.fid), asked.features.map((f) => f.properties.fid));
  assert.deepEqual(interim.tobler_run.checked, asked.tobler_run.checked);
  // Asking for it leaves the finished record exactly as a run that never asked.
  // (Wall-clock fields aside: a tool's own time and the moment a source was read.)
  const still = (rec) => JSON.parse(JSON.stringify(rec, (k, v) => (k === "ms" || k === "checked_at" ? undefined : v)));
  assert.deepEqual(still(asked), still(plain));
  assert.equal(asked.tobler_run.interim, undefined);
});

let record;
await test("sealed run: each check to its own reach, brought-in layers to the furthest, records evidence with provenance, traces flags, reports what failed", async () => {
  atlasCalls.length = 0;
  const model = standardScript();
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  record = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: d, skill, callClaude: model, model: "claude-haiku-5-5", runId: "R1",
    inputs: { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field", asset_assumed: true }, now: () => "2026-11-18T05:00:00Z" });
  // The brought-in layers are fetched to the furthest any check looks (50 km here).
  const fetches = atlasCalls.filter(([t]) => t === "fetch_features");
  // Layers brought in go out to the wider band, for the slider; the checks fetch only to their own reach
  // (24 Nov: a busy layer fetched wide undercounted what was in reach), up to 500 features.
  assert.ok(fetches.filter(([, x]) => BASELINE_IDS.has(x.id)).every(([, x]) => x.limit === 500));
  // Each layer's wide fetch reaches out that far; a second, near fetch (site plus 2 km, fault 63) may follow when
  // something is near the site, for shapes fine enough to measure overlaps from.
  const span = ([w, , e]) => M.distanceKm([w, FIELD[1]], [e, FIELD[1]]);
  const byId = new Map();
  for (const [, a] of fetches.filter(([, x]) => !BASELINE_IDS.has(x.id))) byId.set(a.id, [...(byId.get(a.id) || []), span(a.bbox)]);
  for (const [id, spans] of byId) {
    assert.ok(Math.max(...spans) > 100 + 10, `bbox wide enough for ${id}: ${spans}`);
    assert.ok(spans.length <= 2, `at most one near fetch for ${id}`);
  }
  const r = record.tobler_run;
  assert.equal(record.type, "FeatureCollection");
  assert.equal(r.schema, RUN_SCHEMA);
  assert.equal(r.skill.version, skill.version);
  assert.equal(r.site.confidence, "high");
  assert.equal(r.site.anchor_source.publisher, "North Sea Transition Authority");
  assert.equal(r.fetched_to_km, 50);
  // Evidence: 3 pipelines (inside, 1.5, 30 km) + 2 wrecks (2, 45 km), kept to 50 km for the slider, plus the baseline:
  // the Faroe–UK boundary (12 km), a protected area (20 km) and MARPOL's North West European waters, which the field
  // lies within: "around the site", not "on site". The UK layers add a SAC (from NatureScot and from JNCC) and the
  // Sponge Belt again from JNCC: evidence keeps each source's feature (provenance); the checks count each site once.
  // The subsea pipelines check (Crown Estate Scotland, to 10 km) adds the two near lines again, under its own source.
  const ev = record.features.filter((f) => f.properties.role === "evidence");
  assert.equal(ev.length, 13, ev.map((f) => `${f.properties.name} ${f.properties.distance_km}`).join("; "));
  const nwe = ev.find((f) => f.properties.name === "North West European waters").properties;
  assert.equal(nwe.band, "around the site");
  assert.equal(nwe.surrounds, true);
  assert.ok(nwe.area_km2 > 1000);
  assert.match(model.calls[0].messages[0].content, /North West European waters \(a wide area it lies within\)/);
  assert.equal(model.calls[0].prompt.kind, "screen"); // its text (around_site) is checked in pushpingeo/tobler-skills (B3)
  for (const f of ev) for (const k of ["fid", "dataset", "publisher", "licence", "checked_at", "theme", "band", "distance_km"]) assert.ok(f.properties[k] != null && f.properties[k] !== "", `${k} on ${f.properties.name}`);
  assert.equal(ev.find((f) => /TROLDFOS/i.test(f.properties.name)).properties.theme, "heritage");
  assert.equal(ev.find((f) => /flowline/.test(f.properties.name)).properties.band, "on site");
  assert.equal(record.features[0].properties.role, "site");
  // Flags: ordered by relevance class, set in code (package E): no severity or confidence kept; evidence cited by id,
  // filled in from the run's features; the regional-knowledge flag cites nothing the run holds, so it isn't raised:
  // it's a gap, with what it cited (25 Nov).
  assert.deepEqual(r.flags.map((f) => f.relevance.class), ["on_site", "in_range"]);
  assert.equal(r.order, "relevance");
  assert.ok(r.flags.every((f) => f.severity === undefined && f.confidence === undefined && f.relevance));
  assert.equal(r.flags[0].theme, "community-health");
  assert.equal(r.flags[0].traced, 2);
  assert.equal(r.flags[0].evidence[0].name, "Rosebank 9 inch Production flowline 1");
  assert.equal(r.flags[0].evidence[0].distance_km, 0);
  assert.equal(r.flags[0].evidence[1].band, "1–2 km");
  // The analyst cited the check's copy of the line (it comes first in its brief): Crown Estate Scotland's.
  assert.equal(r.flags[0].evidence[1].publisher, "Crown Estate Scotland");
  assert.match(r.flags[0].evidence[1].licence, /Open Government/);
  assert.match(model.calls.at(-1).messages[0].content, /Brought in by the person after an earlier run[\s\S]*E\d+ Troldfos/i, "the analyst saw evidence ids in the brought-in lines");
  assert.equal(model.calls.length, 1, "one judgement");
  assert.equal(r.not_raised.length, 1);
  assert.match(r.not_raised[0].risk, /Seabird colonies/);
  assert.match(r.not_raised[0].refs[0], /Foula seabird colony.*not cited by id/);
  // What was checked comes from the tools: the failing layer is "not checked", never "none".
  const broken = r.checked.find((c) => c.dataset === "Heritage Ship Wrecks");
  assert.equal(broken.result, "not checked");
  assert.match(broken.why, /didn't answer/);
  assert.equal(r.checked.find((c) => c.dataset === "UKCS pipelines (WGS84)").count, 3);
  assert.deepEqual(r.data_gaps, ["Key Biodiversity Areas not checked", "Heritage Ship Wrecks not checked (service failed)",
    "Not raised as a flag, because its evidence didn't trace to anything this analysis found: Seabird colonies on Shetland may be in spill reach"]);
  // The model saw the run's distances and the fence rule, and no place-making tools.
  const first = model.calls[0];
  assert.match(first.messages[0].content, /Search distances: each check looks out its own distance from the site's edge: [^\n]*\(defaults for an offshore oil or gas field\)\. The furthest any check looked is 50 km/);
  assert.equal(r.reach.scale, "global");
  assert.equal(r.distances, undefined, "near, close and wider are gone");
  assert.match(first.messages[0].content, /assumed: say so/);
  assert.deepEqual(first.prompt, { kind: "screen", skill: { name: skill.name, version: skill.version }, flag_limit: 12 }); // text: tobler-skills (B3)
  assert.equal(first.tools, undefined, "no tools");
});

await test("slider helpers: findings within a distance, nearest per theme, flags beyond the distance", () => {
  // Counts include the wide area around the site (at 0 km); "nearest per theme" leaves it out.
  assert.equal(evidenceWithin(record, 50).length, 13, "with the UK layers (two sites, each from two sources) and the pipelines check's own copy of the near lines");
  assert.equal(evidenceWithin(record, 40).length, 12);
  assert.equal(evidenceWithin(record, 10).length, 6);
  assert.deepEqual(nearestByTheme(record, 10).map((x) => `${x.theme} ${x.name} ${x.distance_km}`), ["material-assets Rosebank 9 inch Production flowline 1 0", "community-health Rosebank 9 inch Production flowline 1 0", "heritage Troldfos (Possibly) 2"], "one per topic; old theme values read as topics");
  const [pipes, wreck] = record.tobler_run.flags;
  assert.equal(flagBeyond(pipes, 1), false);
  assert.equal(flagBeyond(wreck, 1), true);
});

await test("re-assess on tap: one call, no tools, only the stored evidence within the new distance; history kept", async () => {
  const model = scriptedModel([(req) => final(`Within 1 km only the field's own lines matter.\n\n\`\`\`json\n{"flags":[{"risk":"Existing flowlines on site","theme":"PS4","confidence":"high","evidence":["${refIn(req, "Rosebank 9 inch Production flowline 1")}"]}],"data_gaps":["Key Biodiversity Areas not checked"]}\n\`\`\``)]);
  const before = atlasCalls.length;
  await reassess({ record, km: 1, skill, callClaude: model, now: () => "2026-11-18T05:05:00Z" });
  assert.equal(atlasCalls.length, before, "no new fetching");
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].tools, undefined, "no tools");
  const sent = model.calls[0].messages[0].content;
  assert.match(sent, /Rosebank 9 inch Production flowline 1/);
  assert.doesNotMatch(sent, /TROLDFOS|West of Shetland Pipeline/i);
  const r = record.tobler_run;
  assert.equal(r.assessed_within_km, 1);
  assert.equal(r.flags.length, 1);
  assert.equal(r.flags[0].traced, 1);
  assert.equal(r.assessments.length, 1);
  assert.equal(r.assessments[0].flags.length, 2, "the earlier flags (the untraced one was never raised)");
  assert.equal(r.reach.furthest_km, 50, "each check's reach is kept: the slider only changes what the flags are written for");
  assert.match(sent, /Distances now: findings within 1 km of the site's edge/);
  assert.equal(r.fetched_to_km, 50, "the slider can still go back out to 50 km");
});

await test("a point site is screened as a footprint circle, and the run says so", () => {
  const d = chooseAsset(table, { asset_type: "platform", offshore: true });
  const fp = footprintOf(turf.point(FIELD), d);
  assert.equal(fp.feature.geometry.type, "Polygon");
  assert.ok(Math.abs(M.areaKm2(fp.feature) - Math.PI * 0.25) < 0.02);
  assert.match(fp.note, /0.5 km footprint/);
});

await test("screen_site from the conversation: needs a place, runs sealed, returns the headline, get_run gives detail", async () => {
  const h = host();
  const list = [{ name: "Area 1", feature: square, origin: site.origin, status: "accepted", edits: [] }];
  h.places = () => list;
  h.findPlace = (n) => list.find((p) => p.name.toLowerCase() === String(n).toLowerCase());
  const shown = [];
  h.screening = createScreening({ host: h, table, skill, callClaude: standardScript(), onRun: (rec) => shown.push(rec) });
  const t = createPlaceTools(h);
  await assert.rejects(t.exec("screen_site", { place: "Area 9", asset_type: "oil-gas-field" }), /No place called "Area 9"/);
  // The plan first (1 Dec): held, with what the run would do worked out by the run's own first two stages.
  const plan = await t.exec("screen_site", { place: "Area 1", asset_type: "oil-gas-field", assumed: true });
  assert.equal(plan.held, "plan");
  assert.equal(shown.length, 0, "nothing ran, and nothing was fetched for the plan");
  const out = await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field", assumed: true });
  assert.equal(out.run, "R1");
  // The plan shown is the plan the run followed: the same checks, the same distances, the same gaps.
  const ran = shown[0].tobler_run;
  assert.equal(plan.will.checks, ran.checks.length);
  assert.equal(plan.will.range, ran.reach.range);
  assert.equal(plan.will.furthest_km, ran.reach.furthest_km);
  assert.ok(plan.will.no_data <= ran.checks.filter((c) => c.state === "not_checked").length, "every check with no data here is among the run's not checked");
  assert.equal(plan.will.asset_label, "offshore oil or gas field");
  // The gap search (9 Dec): it starts while the model judges, on the interim record, through an atlas that remembers
  // its answers for the run. So the offer is what a fresh search of the finished record gives, and no catalogue
  // search is asked of the atlas twice.
  {
    const { offerFor } = await import("../js/bringin.js");
    const finds = atlasCalls.filter(([tool]) => tool === "find_datasets").map(([, a]) => JSON.stringify(a));
    assert.ok(finds.length > 0, "the run searched the catalogue for its gaps");
    assert.equal(new Set(finds).size, finds.length, "each catalogue search asked once, though the gaps were searched early and again after the judgement");
    const fresh = await offerFor(shown[0], { atlas, catalogue: checksCat, allow: { esri: false, nonCommercial: true }, trusted: null });
    const still = (o) => JSON.parse(JSON.stringify({ ...o, at: null }));
    assert.deepEqual(still(shown[0].tobler_run.offer), still(fresh));
  }
  // Run from the conversation, with nothing brought in: the pipelines come from their check; the wreck the result cites
  // was never fetched, so that flag isn't raised.
  assert.equal(out.flags, 1);
  assert.equal(out.by_confidence, undefined, "a screen has no confidence counts (package E)");
  assert.match(out.headline, /^1 flag: .*\. \d+ of \d+ checks not checked|^1 flag: .*All \d+ checks answered/);
  assert.equal(out.top_flags[0].relevance, "on_site");
  assert.match(out.distances, /each check looks out its own distance/);
  assert.equal(out.asset, "offshore oil or gas field (assumed)");
  assert.ok(shown[0].tobler_run.not_raised.some((n) => /wreck/i.test(n.risk)));
  assert.ok(!JSON.stringify(out).includes("coordinates"), "no geometry to the conversation");
  assert.equal(shown.length, 1);
  const g = await t.exec("get_run", {});
  assert.equal(g.run, "R1");
  assert.equal(g.flags[0].evidence[0].traced, true);
  assert.equal(g.flags[0].theme, "community-health", "PS codes from the IFC skill read as topics");
  assert.equal(g.flags[0].relevance, "on_site");
  assert.ok(g.flags[0].where && g.flags[0].source && g.flags[0].severity === undefined);
});

await test("a place's own layers are read by every later screen and study (step 2 part 2, Rob 19 Dec), and the plan says so", async () => {
  const { planLines } = await import("../js/runreply.js");
  const { WORKFLOWS } = await import("../js/workflows/index.js");
  // A place saved with its layers (as after a reload: no run of it in the session). The removed one isn't read.
  const p1 = { id: "p1", ...site, layers: [{ ...BROUGHT[0], from_run: "R9", brought_at: "2026-12-18T10:00:00Z" }, { ...BROUGHT[1], from_run: "R9", brought_at: "2026-12-18T10:00:00Z", removed_at: "2026-12-19T08:00:00Z" }] };
  const svc = createScreening({ host: host(), table, skill, callClaude: standardScript(), onRun: () => {} });
  const will = await svc.preview({ asset_type: "oil-gas-field", assumed: true }, p1);
  assert.deepEqual(will.brought_in, [{ dataset: BROUGHT[0].dataset, publisher: BROUGHT[0].publisher }], "the plan lists the place's live layers");
  await svc.screen({ asset_type: "oil-gas-field", assumed: true }, p1);
  const r1 = [...svc.runs.values()].at(-1).tobler_run;
  assert.deepEqual((r1.brought_in || []).map((b) => b.atlas_id), ["pipe"], "the screen read the place's layer, not the removed one");
  // A layer brought in after a different kind of run (a study) is read by the next screen: was same-kind only.
  const p2 = { id: "p2", ...site };
  const svc2 = createScreening({ host: host(), table, skill, callClaude: standardScript(), onRun: () => {} });
  svc2.restore({ type: "FeatureCollection", features: [], tobler_run: { id: "R4", kind: "contamination-desk-study", place_id: "p2", started_at: "2026-12-18T09:00:00Z", finished_at: "2026-12-18T09:05:00Z", added: [{ ...BROUGHT[1], checked_at: "2026-12-18T09:10:00Z", count: 2 }] } });
  await svc2.screen({ asset_type: "oil-gas-field", assumed: true }, p2);
  const r2 = [...svc2.runs.values()].at(-1).tobler_run;
  assert.deepEqual((r2.brought_in || []).map((b) => b.atlas_id), ["wreck"]);
  assert.equal(p2.layers, undefined, "the session reads the place's layers, it doesn't write them (the page does)");
  // Area budgets never read them.
  assert.equal(WORKFLOWS.budget.broughtIn, false);
  // The plan card's words.
  const words = planLines({ tool: "screen_site", place: "Area 1", made: "drawn on the map", will: { ...will, brought_in: [{ dataset: "Pipelines" }, { dataset: "Wrecks" }] } });
  assert.match(words.lines.at(-1)[1], /checks against public data, and 2 layers you added: Pipelines and Wrecks\. Each/);
  assert.doesNotMatch(planLines({ tool: "screen_site", place: "Area 1", made: "drawn", will: { ...will, brought_in: undefined } }).lines.at(-1)[1], /brought in/);
});

await test("outside the profile (housing): screened at once as a general screen; the caveat is in the run, the analyst's brief and a re-run", async () => {
  const h = host();
  const p = { id: "p1", name: "Area 1", feature: square, origin: site.origin, status: "accepted", edits: [] };
  h.places = () => [p];
  h.findPlace = (n) => (String(n).toLowerCase() === "area 1" ? p : null);
  h.profile = () => ({ id: "energy", wording: { outside: "A general screen: built for environmental and energy sites." } });
  const shown = [], firsts = [];
  const script = standardScript();
  h.screening = createScreening({ host: h, table, skill, callClaude: (req) => { if (req.messages.length === 1) firsts.push(String(req.messages[0].content)); return script(req); }, onRun: (rec) => shown.push(rec) });
  const t = createPlaceTools(h);
  const out = await go(t, "screen_site", { place: "Area 1", asset_type: "other", planned: "  housing   estate " });
  assert.equal(out.asset, "housing estate");
  const r = shown[0].tobler_run;
  assert.equal(r.site.asset_label, "housing estate");
  assert.equal(r.site.asset_assumed, false, "the person said what's planned");
  assert.equal(r.site.outside_profile, "A general screen: built for environmental and energy sites.");
  assert.equal(r.inputs.planned, "housing estate");
  assert.match(firsts[0], /outside what the method was built for/);
  assert.equal(rerunInput(shown[0]).planned, "housing estate", "a re-run keeps it");
  // A general screen with nothing planned stays as before: no caveat.
  await go(t, "screen_site", { place: "Area 1", asset_type: "other" });
  assert.equal(shown[1].tobler_run.site.outside_profile, undefined);
  assert.equal(shown[1].tobler_run.site.asset_label, "site of unknown type");
});

await test("a rerun on an unchanged site is linked to the run before and says what changed (25 Nov)", async () => {
  const h = host();
  const p = { id: "p1", name: "Area 1", feature: square, origin: site.origin, status: "accepted", edits: [] };
  h.places = () => [p];
  h.findPlace = (n) => (String(n).toLowerCase() === "area 1" ? p : null);
  const shown = [];
  let model = standardScript();
  h.screening = createScreening({ host: h, table, skill, callClaude: (...a) => model(...a), onRun: (rec) => shown.push(rec) });
  const t = createPlaceTools(h);
  await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field" });
  model = standardScript();
  const head = await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field" });
  const r2 = shown[1].tobler_run;
  assert.equal(r2.replaces.run, "R1");
  assert.equal(r2.replaces.why, "run again on the same site");
  assert.deepEqual(r2.replaces.diff.lines, ["Nothing changed: same request, same checks, same result."]);
  assert.deepEqual(head.replaces.changed, r2.replaces.diff.lines);
  assert.equal(shown[0].tobler_run.replaced_by, "R2");
  // A different skill on the same place isn't compared with the screen.
  assert.equal(shown.length, 2);
});

await test("a screen asked as something else is a different question: it follows the run before, never replaces it (tidy C17)", async () => {
  const h = host();
  const p = { id: "p1", name: "Area 1", feature: square, origin: site.origin, status: "accepted", edits: [] };
  h.places = () => [p];
  h.findPlace = (n) => (String(n).toLowerCase() === "area 1" ? p : null);
  const shown = [];
  let model = standardScript();
  h.screening = createScreening({ host: h, table, skill, callClaude: (...a) => model(...a), onRun: (rec) => shown.push(rec) });
  const t = createPlaceTools(h);
  await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field" });
  model = standardScript();
  const head = await go(t, "screen_site", { place: "Area 1", asset_type: "solar" });
  const [r1, r2] = shown.map((x) => x.tobler_run);
  assert.notEqual(r1.site.asset_label, r2.site.asset_label);
  assert.equal(r2.replaces, undefined, "not a rerun");
  assert.equal(r1.replaced_by, undefined, "the earlier run still stands");
  assert.equal(r2.follows.run, "R1");
  assert.match(r2.follows.why, /^a different question from R1: asked as .+ then, .+ now$/);
  assert.deepEqual(head.follows, r2.follows);
  assert.match(changedLine(r2), /isn't compared with R1; both stand/);
  // The next run asked the same way is a rerun of R2, compared as before.
  model = standardScript();
  await go(t, "screen_site", { place: "Area 1", asset_type: "solar" });
  assert.equal(shown[2].tobler_run.replaces.run, "R2");
  assert.equal(r2.replaced_by, "R3");
});

await test("out-of-date runs: a re-run records its inputs and replaces the run made before the site was edited", async () => {
  const h = host();
  const p = { id: "p1", name: "Area 1", feature: square, origin: site.origin, status: "accepted", edits: [] };
  h.places = () => [p];
  h.findPlace = (n) => (String(n).toLowerCase() === "area 1" ? p : null);
  const shown = [];
  let model = standardScript(); // a fresh script for each screen
  h.screening = createScreening({ host: h, table, skill, callClaude: (...a) => model(...a), onRun: (rec) => shown.push(rec) });
  const t = createPlaceTools(h);
  await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field", stage: "appraisal", distances: [{ what: "heritage", value: 2, unit: "km" }] });
  const r1 = shown[0];
  assert.equal(r1.tobler_run.place_id, "p1");
  assert.deepEqual(r1.tobler_run.inputs, { asset_type: "oil-gas-field", assumed: false, stage: "appraisal", focus: "", distances: [{ what: "heritage", value: 2, unit: "km" }] });
  assert.equal(siteChange(r1, p), null, "unchanged site: still current");
  // The person drags the square 2 km north: the run is out of date and says what changed.
  p.feature = G.roundCoords(G.move(square, 2, 0));
  const ch = siteChange(r1, p);
  assert.match(ch.text, /moved 2 km north/);
  const input = rerunInput(r1);
  assert.deepEqual(input, { asset_type: "oil-gas-field", stage: "appraisal", distances: [{ what: "heritage", value: 2, unit: "km" }], replaces: "R1" });
  model = standardScript();
  const head = await h.screening.screen(input, p);
  assert.equal(head.run, "R2");
  assert.equal(head.replaces.run, "R1");
  assert.match(head.replaces.why, /^the site was edited after it ran \(moved 2 km north/);
  assert.equal(r1.tobler_run.replaced_by, "R2");
  assert.equal(shown[1].tobler_run.replaces.run, "R1");
  // Which checks moved: the square moved 2 km north, so the WDPA sponge belt is 2 km nearer.
  assert.ok(Array.isArray(shown[1].tobler_run.replaces.checks_changed));
  assert.ok(shown[1].tobler_run.replaces.checks_changed.some((l) => /^Marine and coastal protected areas: .* → .*Faroe-Shetland Sponge Belt/.test(l)), JSON.stringify(shown[1].tobler_run.replaces.checks_changed));
  assert.ok(head.replaces.checks_changed.some((l) => /^Marine and coastal protected areas: /.test(l)), "the headline carries which checks changed, as data");
  assert.equal(siteChange(shown[1], p), null, "the new run is current");
  assert.match((await t.exec("get_run", { run: "R1" })).replaced_by, /^R2/);
  // The analyst screening an edited place itself (no replaces given) links the runs too.
  p.feature = G.roundCoords(G.move(p.feature, 1, 90));
  model = standardScript();
  await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field" });
  assert.equal(shown[2].tobler_run.replaces.run, "R2");
  assert.equal(shown[1].tobler_run.replaced_by, "R3");
  // Lines for the project summary.
  const lines = runLines(shown.map((record) => ({ record, change: siteChange(record, p), replacedBy: record.tobler_run.replaced_by })));
  assert.match(lines[0], /R1: Area 1.*\(replaced by R2\)/);
  assert.match(lines[2], /R3: .*replaces R2 \(current\)/);
});

await test("out-of-date runs: undoing the edit clears it, a deleted site says so, and the share link carries it", async () => {
  const p = { id: "p1", feature: square };
  const rec = { type: "FeatureCollection", features: [], tobler_run: { id: "R1", place_geometry_at_run: JSON.stringify(square.geometry) } };
  assert.equal(siteChange(rec, p), null);
  const moved = { id: "p1", feature: G.roundCoords(G.move(square, 0.5, 90)) };
  assert.ok(siteChange(rec, moved));
  // Back where it was (to the 7-decimal rounding edits use): current again.
  assert.equal(siteChange(rec, { id: "p1", feature: G.roundCoords(square) }), null);
  const gone = siteChange(rec, null);
  assert.equal(gone.deleted, true);
  assert.match(outOfDateText(gone), /deleted after this analysis/);
  assert.match(outOfDateText({ text: "area 3 → 3.4 km²" }), /^Out of date: the site was edited after this analysis \(area 3 → 3.4 km²\)/);
  assert.match(outOfDateText({ text: "x" }, { replacedBy: "R2", what: "Constraints screening" }), /^Replaced by Constraints screening · R2, /);
  // A run made before inputs were recorded still re-runs from its site fields.
  assert.deepEqual(rerunInput({ tobler_run: { id: "R4", extent: "inside", site: { asset_type: "solar", asset_assumed: false, capacity_mw: 20, tip_height_m: null } } }),
    { asset_type: "solar", capacity_mw: 20, extent: "inside", replaces: "R4" });
  const { slimRun } = await import("../js/share.js");
  const full = { type: "FeatureCollection", features: [{ type: "Feature", geometry: square.geometry, properties: { role: "site" } }],
    tobler_run: { id: "R1", site: {}, flags: [], checked: [], data_gaps: [], out_of_date: { change: "moved 1 km east" }, replaces: { run: "R0", why: "x" } } };
  const slim = slimRun(full).tobler_run;
  assert.equal(slim.out_of_date.change, "moved 1 km east");
  assert.equal(slim.replaces.run, "R0");
});

// FEMA's NFHL fills every community it maps (zone X included), so nothing at all in reach means no digital flood map
// there: "not checked", never "none" (EIA practice, 13 Dec). The fake atlas answers every catalogue layer with nothing.
await test("US flood zones: an NFHL answer with nothing in reach is not checked, with the reason", async () => {
  const hou = { name: "Houston lot", feature: G.squareAround([-95.39, 29.71], 4, 0), origin: { method: "drawn" } };
  const d = chooseAsset(table, { asset_type: "solar", offshore: false, area_km2: 0.16, countries: ["United States of America"] });
  const rec = await runScreening({ host: host(), site: hou, asset: d, skill, callClaude: scriptedModel([final("Nothing to flag.")]), inputs: { asset_type: "solar", asset_label: "solar farm" } });
  const fz = (rec.tobler_run.checks || rec.tobler_run.checked).find((c) => c.id === "water.flood-zones");
  assert.equal(fz.state, "not_checked");
  assert.match(fz.why, /No digital FEMA flood map here/);
  assert.equal(fz.must, true);
});

await test("a sealed run has no tools to call, and a missing JSON block is reported, not hidden", async () => {
  // A model that tries a tool anyway gets nothing run: no tools are offered and none is carried out.
  const model = scriptedModel([toolTurn(use("x", "make_place", { anchor: "Area 1", shape: "circle", radius_km: 5, words: "x", match: "none", reason: "x" })), final("I looked but couldn't finish.")]);
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const h = host();
  let added = 0;
  h.addPlace = () => { added++; };
  const rec = await runScreening({ host: h, site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  assert.equal(added, 0);
  assert.ok(model.calls.every((c) => !c.tools), "no call offers tools, the repairs included");
  assert.equal(rec.tobler_run.flags.length, 0);
  assert.match(rec.tobler_run.parse_error, /no readable JSON/);
  assert.match(headline(rec).problem, /no readable JSON/);
});

// One evidence feature, E1, 3 km away, and one check of each state, for the unit tests of tracing.
const EV1 = [{ type: "Feature", properties: { role: "evidence", fid: "E1", name: "Loch Fleet SAC", distance_km: 3, dataset: "Special Areas of Conservation", publisher: "NatureScot", licence: "OGL", checked_at: "t" } }];
const CHK = [
  { id: "land.alc", label: "Agricultural land class", answer: "classes", state: "found", classes: [{ label: "Grade 2", on_site: true, coverage: 0.6 }], source: { dataset: "ALC", publisher: "Natural England", licence: "OGL", checked_at: "t" } },
  { id: "bio.sac", label: "Special Areas of Conservation", answer: "count_by_band", state: "none", reach_km: 5 },
  { id: "water.flood-zones", label: "Flood zones", answer: "classes", state: "not_checked", why: "didn't answer" },
];
const D20 = { near: 1, close: 5, wider: 20 };

await test("traceFlags reads a flag's topic (the skill since 24 Nov), and keeps PS codes and old themes readable", () => {
  const f = traceFlags([{ risk: "a", topic: "water", confidence: "high", evidence: ["E1"] }, { risk: "b", theme: "PS8", confidence: "high", evidence: ["E1"] },
    { risk: "c", theme: "land", confidence: "high", evidence: ["E1"] }, { risk: "d", topic: "made-up", confidence: "high", evidence: ["E1"] }], EV1, D20);
  assert.deepEqual(f.map((x) => `${x.risk} ${x.theme}`).sort(), ["a water", "b heritage", "c land-use", "d context"]);
});

await test("evidence by id: code fills in names, distances and sources; a flag with nothing traced isn't raised (25 Nov)", () => {
  const { flags, not_raised } = traceResult([
    { risk: "SAC nearby", theme: "PS6", confidence: "medium", evidence: ["E1", "E99", { name: "Nowhere", distance_km: 0.2 }] },
    { risk: "Prime farmland", topic: "land-use", confidence: "high", evidence: ["[land.alc]"] },
    { risk: "Floods", topic: "water", confidence: "high", evidence: ["water.flood-zones", "bio.sac"] },
    { risk: "Wind farms nearby", topic: "landscape-visual", confidence: "medium", evidence: [{ name: "wind farm records (24 within 20 km)", distance_km: null }] },
  ], EV1, D20, { checks: CHK });
  assert.equal(flags.length, 2);
  const sac = flags.find((x) => x.risk === "SAC nearby");
  assert.equal(sac.theme, "biodiversity");
  assert.deepEqual(sac.evidence.map((e) => [e.name, e.distance_km, e.band, e.publisher]), [["Loch Fleet SAC", 3, "2–5 km", "NatureScot"]]);
  assert.equal(sac.nearest_km, 3, "from traced evidence only: the retyped 0.2 km is gone");
  assert.equal(sac.untraced, 2);
  assert.deepEqual(sac.untraced_refs, ["E99 (not in this analysis)", "Nowhere (not cited by id)"]);
  const alc = flags.find((x) => x.risk === "Prime farmland");
  assert.equal(alc.evidence[0].check, "land.alc");
  assert.match(alc.evidence[0].name, /^Agricultural land class: on the site: Grade 2 \(60%\)/);
  assert.equal(alc.evidence[0].distance_km, 0);
  assert.equal(alc.evidence[0].band, "on site");
  assert.equal(alc.evidence[0].publisher, "Natural England");
  assert.deepEqual(not_raised.map((n) => n.risk), ["Floods", "Wind farms nearby"]);
  assert.deepEqual(not_raised[0].refs, ["water.flood-zones (the check came back not checked)", "bio.sac (the check came back none found)"], "a check that found nothing can't support a flag");
  assert.equal(notRaisedGap(not_raised[1]), "Not raised as a flag, because its evidence didn't trace to anything this analysis found: Wind farms nearby");
});

await test("findings get IDs in the order shown; without relevance (a study, an old run) severity sorts before confidence; a screen drops the decision word", async () => {
  const f = traceFlags([
    { risk: "a", theme: "PS4", confidence: "high", severity: "low", evidence: ["E1"] },
    { risk: "b", theme: "PS6", confidence: "low", severity: "high", next_step: " walkover survey ", evidence: ["E1"] },
    { risk: "c", theme: "PS8", confidence: "medium", evidence: ["E1"] },
  ], EV1, D20);
  assert.deepEqual(f.map((x) => [x.id, x.risk]), [["F-01", "b"], ["F-02", "a"], ["F-03", "c"]]);
  assert.equal(f[0].next_step, "walkover survey");
  assert.equal(f[2].severity, null, "an unrated flag isn't given a severity");
  const { readDecision } = await import("../js/industry.js");
  assert.deepEqual(readDecision("Progress with targeted investigation", " wreck nearby "), { value: "progress with targeted investigation", why: "wreck nearby" });
  assert.equal(readDecision("go for it", "x"), null, "a decision outside the list is dropped, not guessed");
  // No tool rounds, so the only evidence is the checks': the flag cites a SAC the checks found.
  const model = scriptedModel([(req) => final(RESULT(`,{"risk":"SAC to the north-west","theme":"PS6","confidence":"medium","evidence":["${refIn(req, "Wyville Thomson Ridge")}"]}`).replace('"flags":[', '"decision":"major issue","decision_why":"wreck on the route","flags":['))]);
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), profile: () => ({ id: "energy", decisions: ["progress", "major issue"] }) }, site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  // A screen drops the analyst's decision word (package E, Rob 27 Nov): no "major issue"; its headline is code's.
  assert.equal(rec.tobler_run.decision, null);
  assert.equal(rec.tobler_run.industry, "energy");
  // The screen config it ran on (work package R, step 2): named in the record, and kept by the share link.
  assert.equal(rec.tobler_run.screen_config.id, "default");
  assert.match(rec.tobler_run.screen_config.version, /^[\d?]+\.[\d?]+\.[\d?]+-[0-9a-f]{8}$/);
  assert.deepEqual((await import("../js/share.js")).slimRun(rec).tobler_run.screen_config, rec.tobler_run.screen_config);
  assert.equal(rec.tobler_run.flags[0].id, "F-01");
  assert.equal(headline(rec).decision, undefined);
  assert.ok(!/major issue/i.test(JSON.stringify(headline(rec))));
});

await test("a result cut off at the length cap is asked for again, as JSON only, from a compact summary first", async () => {
  const cut = { stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "long", signature: "sig" }, { type: "text", text: "Long summary…\n\n```json\n{\"flags\":[{\"risk\":\"x" }], usage: { input_tokens: 10, output_tokens: 8000 } };
  const model = scriptedModel([cut, (req) => final(RESULT("", (n) => refIn(req, n)))]);
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT.slice(1, 2), host: host(), site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  assert.equal(model.calls.length, 2);
  const last = model.calls[1].messages;
  assert.equal(last.length, 1, "one message: the summary, not the whole history");
  assert.match(last[0].content, /What the tools found/);
  assert.match(last[0].content, /cut off before its JSON block/);
  assert.match(last[0].content, /only the JSON block/);
  assert.equal(model.calls[1].tools, undefined, "no tools for the summary repair");
  assert.ok(!JSON.stringify(last).includes('"thinking"'));
  // The wrecks (brought in) and the pipelines (their check) trace; the repair sees the evidence ids too.
  assert.equal(rec.tobler_run.flags.length, 2);
  assert.match(last[0].content, /E\d+ Troldfos/i, "the repair's summary lines carry evidence ids");
  // The summary comes from the repaired result, not the cut-off draft, so it can't disagree with the flags (Kelso, 20 Nov).
  assert.doesNotMatch(rec.tobler_run.summary, /Long summary/);
  for (const f of rec.tobler_run.flags) assert.ok(rec.tobler_run.summary.includes(f.risk), `summary names "${f.risk}"`);
  assert.match(rec.tobler_run.summary, /put together from its result/);
  assert.equal(rec.tobler_run.debug.cut_off_summary, "Long summary…");
  assert.match(rec.tobler_run.note, /cut off/);
  assert.equal(rec.tobler_run.parse_error, undefined);
  assert.deepEqual(rec.tobler_run.debug.repairs.map((r) => [r.how, r.json]), [["summary", true]]);
  assert.equal(rec.tobler_run.debug.final_stop, "max_tokens");
  assert.ok(model.calls.every((c) => c.maxTokens === 16000), "every call in a screening asks for the larger reply limit");
});

await test("if the summary repair fails too, the full history is tried, and both attempts are in the debug", async () => {
  const cut = { stop_reason: "max_tokens", content: [{ type: "text", text: "Long summary…" }], usage: { input_tokens: 10, output_tokens: 8000 } };
  const model = scriptedModel([
    cut,
    { stop_reason: "max_tokens", content: [{ type: "text", text: "{ half" }], usage: { input_tokens: 5, output_tokens: 8000 } },
    (req) => final(RESULT("", (n) => refIn(req, n))),
  ]);
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ host: host(), site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const last = model.calls[2].messages;
  assert.equal(last.at(-2).role, "assistant");
  assert.deepEqual(rec.tobler_run.debug.repairs.map((r) => [r.how, r.json]), [["summary", false], ["history", true]]);
  assert.equal(rec.tobler_run.flags.length, 1, "only the pipelines (their check) can be cited; the wreck and the seabirds become gaps");
  assert.equal(rec.tobler_run.not_raised.length, 2);
});

await test("baseline before the analyst: boundaries and the must-check layers, as evidence, in the first message", async () => {
  atlasCalls.length = 0;
  const model = standardScript();
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const r = rec.tobler_run;
  const ev = rec.features.filter((f) => f.properties.role === "evidence");
  const line = ev.find((f) => /Faeroe/.test(f.properties.name));
  assert.ok(line, "maritime boundary kept as evidence");
  assert.ok(Math.abs(line.properties.distance_km - 12) < 0.5, `boundary 12 km from the edge (${line.properties.distance_km})`);
  assert.equal(line.properties.theme, "context");
  assert.equal(line.properties.details.sides, "Faeroe / United Kingdom");
  assert.match(line.properties.details.caveat, /no legal standing/);
  assert.ok(!ev.some((f) => /Alaska/.test(f.properties.name)), "far-away lines dropped");
  assert.ok(ev.some((f) => f.properties.name === "Faroe-Shetland Sponge Belt" && f.properties.theme === "biodiversity"));
  // Offshore west of Shetland: European, so WDPA, CDDA, Natura 2000 apply; sea layers apply; tropical corals and US habitat don't.
  assert.ok(r.baseline.layers.includes("IUCN Important Marine Mammal Areas"));
  assert.ok(r.baseline.layers.some((t) => /World Database on Protected Areas/.test(t)));
  assert.ok(!r.baseline.layers.some((t) => /Coral Reefs|NMFS/.test(t)));
  const imma = r.checked.find((c) => c.dataset === "IUCN Important Marine Mammal Areas");
  assert.equal(imma.result, "none in dataset");
  assert.equal(r.checked.find((c) => /Maritime Boundaries/.test(c.dataset)).result, "features");
  const first = model.calls[0].messages[0].content;
  assert.match(first, /The checks, by topic: your evidence/);
  assert.match(first, /Faeroe \(Denmark\) - United Kingdom \[Faeroe \/ United Kingdom, Treaty\] 1[12]\.\d+ km/);
  assert.match(first, /Important Marine Mammal Areas: none found within 50 km \[IUCN Important Marine Mammal Areas/);
  assert.match(first, /MARPOL special areas: the site is inside North West European waters \(a wide area it lies within\)/);
  // UK waters: the UK's own layers (NatureScot and JNCC offshore) beside the EU one; the same SAC in two counts once;
  // JNCC's NCMPA isn't a SAC; the same MPA in JNCC and WDPA (no code) counts once.
  assert.match(first, /Special Areas of Conservation \(must\): 1 within 50 km \(1 at 20–30 km\); nearest E\d+ Wyville Thomson Ridge \d+(\.\d+)? km \[Special Areas of Conservation \(SAC\), Scotland \(NatureScot\); UK offshore Marine Protected Areas \(JNCC\); Natura 2000: Habitats/);
  assert.match(first, /Special Protection Areas \(birds\) \(must\): none found within 50 km/);
  assert.match(first, /Marine and coastal protected areas \(must\): 1 within 50 km \(1 at 10–20 km\); nearest E\d+ Faroe-Shetland Sponge Belt/);
  assert.match(first, /- \[bio\.sac\] Special Areas of Conservation/, "each check's line carries its id, for flags to cite");
  assert.match(r.disclaimer, /not evidence of absence/);
  // The boundary is cited by its evidence id, from the checks' line; the run fills in the line's own name.
  const fb = ev.find((f) => /Faeroe \(Denmark\)/.test(f.properties.name)).properties;
  assert.match(first, new RegExp(`${fb.fid} Faeroe \\(Denmark\\)`), "the boundary's id is in the checks' line");
  const t = traceFlags([{ risk: "Maritime boundary close", theme: "context", confidence: "medium", evidence: [fb.fid] }], ev, d);
  assert.equal(t[0].traced, 1);
  assert.equal(t[0].evidence[0].name, fb.name);
});

await test("offshore baseline also reads water depth and AIS vessel traffic, in the record, the first message and the evidence", async () => {
  atlasCalls.length = 0;
  const model = standardScript();
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const asked = [];
  const fetchFn = async (url) => {
    asked.push(url);
    if (/getSamples/.test(url)) return { ok: true, json: async () => ({ samples: [-140, -150, -160].map((v) => ({ value: String(v), resolution: 0.004 })) }) };
    if (/emodnet-humanactivities/.test(url)) { const v = /allavg/.test(url) ? 0.8 : 0.1; const o = { features: [{ properties: { GRAY_INDEX: v } }] }; return { ok: true, text: async () => JSON.stringify(o) }; }
    return { ok: true, json: async () => [] };
  };
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), fetchFn }, site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const r = rec.tobler_run;
  assert.equal(r.sea.depth.typical_m, 150);
  assert.equal(r.sea.traffic.at_site, 0.8);
  assert.equal(r.checked.find((c) => c.evidence === "water depth").result, "features");
  assert.equal(r.checked.find((c) => c.evidence === "vessel traffic (AIS)").result, "features");
  const first = model.calls[0].messages[0].content;
  assert.match(first, /Water depth about 150 m \(140–160 m/);
  assert.match(first, /Vessel traffic \(AIS, 2023 annual average\): 0\.8 hours per km² a month on the site \(moderate\)/);
  const vt = rec.features.find((f) => f.properties.type === "vessel traffic density (AIS)");
  assert.ok(vt, "busiest traffic point kept as evidence");
  assert.equal(vt.properties.theme, "material-assets", "the vessel traffic check's topic");
  assert.match(vt.properties.licence, /CC-BY 4\.0/);
  // A flag on depth or traffic traces to the values the run read (there's no feature for depth).
  // The value checks' sources carry their query ids (the entity, step 4), as their checked rows and traffic's evidence do.
  for (const [id, q] of [["topo.water-depth", "q:sea:depth"], ["material.vessel-traffic", "q:sea:traffic"]]) {
    const c = r.checks.find((x) => x.id === id);
    assert.ok(c, id); assert.equal(c.source?.query, q, id);
  }
  for (const f of rec.features.filter((x) => x.properties.role === "evidence" && /Vessel/i.test(x.properties.dataset || ""))) assert.deepEqual(f.properties.queries, ["q:sea:traffic"]);
  // The boundaries tool asks each source on its own (step 4's gate: one query for all made them one source in the report).
  const bRows = r.checked.filter((c) => c.check === "context.boundaries");
  assert.ok(bRows.length >= 2, "countries and maritime boundaries");
  const { BOUNDARY_SOURCES } = await import("../js/boundaries.js");
  for (const c of bRows) assert.equal(c.query, `q:boundaries:${BOUNDARY_SOURCES.find((x) => x.title === c.dataset).id}`);
  const { sourcesOf } = await import("../js/report.js");
  const named = sourcesOf(rec).map((x) => x.dataset);
  for (const c of bRows.filter((x) => x.result !== "not checked")) assert.ok(named.includes(c.dataset), c.dataset);
  // A flag on depth or traffic cites the value checks by id (there's no feature for depth).
  const t = traceFlags([{ risk: "Deepwater", theme: "context", confidence: "medium", evidence: ["[topo.water-depth]", "material.vessel-traffic", "E999"] }], rec.features.filter((f) => f.properties.role === "evidence"), d, { checks: r.checks, sea: r.sea });
  assert.equal(t[0].traced, 2);
  assert.equal(t[0].evidence[0].from_values, "water depth");
  assert.equal(t[0].evidence[0].distance_km, 0);
  assert.equal(t[0].evidence[1].from_values, "vessel traffic");
  assert.equal(t[0].evidence[1].distance_km, r.sea.traffic.busiest.distance_km);
  assert.equal(t[0].untraced, 1);
  const readKm = checksCat.checks.find((c) => c.id === "material.vessel-traffic").read_km.global;
  assert.ok(r.sea.traffic.busiest.distance_km <= readKm + 0.2, `ring within the traffic check's read_km of the edge (${r.sea.traffic.busiest.distance_km} km)`);
});

await test("offshore depth and traffic services down: not checked, and the analyst is told", async () => {
  const model = standardScript();
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const fetchFn = async (url) => { if (/getSamples|emodnet/.test(url)) throw new Error("network down"); return { ok: true, json: async () => [] }; };
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), fetchFn }, site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const r = rec.tobler_run;
  assert.equal(r.sea, undefined);
  assert.equal(r.checked.find((c) => c.evidence === "water depth").result, "not checked");
  assert.equal(r.checked.find((c) => c.evidence === "vessel traffic (AIS)").result, "not checked");
  assert.match(model.calls[0].messages[0].content, /Water depth: not checked: network down \[DEM Global Mosaic/);
});

await test("on land, elevation is recorded every time but reported only when it matters (low-lying, high altitude)", async () => {
  // A 2 km square near Baarle (onshore, sea out of reach), as a solar farm.
  const land = { name: "Baarle 4 km²", feature: G.squareAround([4.93, 51.49], 4, 0), origin: { method: "drawn" } };
  const d = chooseAsset(table, { asset_type: "solar", offshore: false });
  const run = async (vals) => {
    const model = standardScript();
    const fetchFn = async (url) => (/getSamples/.test(url) ? { ok: true, json: async () => ({ samples: vals.map((v) => ({ value: String(v), resolution: 0.004 })) }) } : { ok: true, json: async () => [] });
    const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), fetchFn }, site: land, asset: d, skill, callClaude: model, inputs: { asset_type: "solar", asset_label: "solar farm" } });
    return { r: rec.tobler_run, first: model.calls[0].messages[0].content };
  };
  const plain = await run([20, 25, 30]);
  assert.equal(plain.r.elevation.typical_m, 25);
  assert.equal(plain.r.elevation.significance, undefined);
  assert.equal(plain.r.sea, undefined);
  // A check measures every time: the value is reported, and the analyst judges whether it matters.
  assert.match(plain.first, /Topography and bathymetry:\n- \[topo\.elevation\] Elevation: about 25 m, 20–30 m across the site\n/);
  assert.doesNotMatch(plain.first, /Elevation about 25 m above sea level/, "the long line only when it matters");
  assert.equal(plain.r.checks.find((c) => c.id === "topo.elevation").state, "found");
  assert.equal(plain.r.checked.find((c) => c.evidence === "elevation").result, "features");
  const low = await run([1, 3, 4, 6]);
  assert.equal(low.r.elevation.significance.kind, "low-lying");
  assert.match(low.first, /Elevation about 4 m above sea level, 1–6 m across the site \(low-lying: flooding, storm surge and sea-level rise\)/);
  const t = traceFlags([{ risk: "Low-lying site", theme: "context", confidence: "medium", evidence: ["topo.elevation"] }], [], d, { checks: low.r.checks });
  assert.equal(t[0].traced, 1);
  assert.equal(t[0].evidence[0].from_values, "elevation");
  assert.match(t[0].evidence[0].name, /^Elevation.*: .*4 m/);
  const high = await run([3700, 3800, 3900]);
  assert.equal(high.r.elevation.significance.kind, "very high altitude");
  assert.match(high.first, /very high altitude: much less oxygen/);
  const down = await (async () => { const model = standardScript(); const fetchFn = async (url) => { if (/getSamples/.test(url)) throw new Error("timed out"); return { ok: true, json: async () => [] }; }; await runScreening({ broughtIn: BROUGHT, host: { ...host(), fetchFn }, site: land, asset: d, skill, callClaude: model, inputs: { asset_type: "solar", asset_label: "solar farm" } }); return model.calls[0].messages[0].content; })();
  assert.match(down, /Elevation: not checked: timed out \[DEM Global Mosaic/, "a failed elevation read is said, not hidden");
});

await test("onshore far from the sea: no maritime call, a neighbouring country is measured from the reference", async () => {
  atlasCalls.length = 0;
  const { nearestBoundaries } = await import("../js/boundaries.js");
  // A 2 km square on the Netherlands side, about 5 km from the Belgian border near Baarle (51.44 N, 4.93 E).
  const sq = G.squareAround([4.93, 51.49], 4, 0);
  const out = await nearestBoundaries({ ref, site: sq, withinKm: 20, atlas, sea: false });
  assert.ok(!atlasCalls.length, "no atlas call without sea in reach");
  const be = out.evidence.find((e) => e.name === "Belgium");
  assert.ok(be && be.distance_km < 15, `Belgium within reach (${be?.distance_km})`);
  assert.match(be.type, /neighbouring country/);
  assert.ok(!out.evidence.some((e) => e.name === "Netherlands"), "own country isn't evidence");
  assert.match(out.checked.find((c) => /Maritime/.test(c.dataset)).why, /no sea within 20 km/);
});


await test("a mistyped dataset id isn't reported as a source not checked; offshore far from land says so; baseline is logged", async () => {
  const model = scriptedModel([toolTurn(use("x", "get_data", { dataset: "C1", place: "Area 1" })), final(RESULT())]);
  const events = [];
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" }, onEvent: (e) => events.push(e) });
  assert.ok(!rec.tobler_run.checked.some((c) => c.dataset === "C1" || c.dataset === undefined), JSON.stringify(rec.tobler_run.checked.map((c) => c.dataset)));
  assert.match(model.calls[0].messages[0].content, /No land within any check's reach \(the coast is about \d+ km away\)/);
  assert.ok(events.some((e) => e.type === "tool" && e.name === "nearest_boundaries" && e.baseline));
  assert.ok(events.filter((e) => e.type === "tool" && e.name === "get_data" && e.baseline).length >= 8, "the UK and EU layers, each fetched once");
});


await test("non-commercial data (WDPA) is left out by default and shown as not checked, with the reason", async () => {
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(false), site, asset: d, skill, callClaude: standardScript(), inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const w = rec.tobler_run.checked.find((c) => /World Database on Protected Areas/.test(c.dataset));
  assert.equal(w.result, "not checked");
  assert.match(w.why, /non-commercial/);
  assert.ok(!rec.features.some((f) => f.properties.name === "Faroe-Shetland Sponge Belt" && /World Database/.test(f.properties.dataset)), "no WDPA evidence without the switch");
});


await test("licence rule applies to every catalogue search: Esri MLA and non-commercial layers are left out by default", async () => {
  const { classifyLicence, licenceBlock } = await import("../js/licence.js");
  const { pickLayers } = await import("../js/atlasfeatures.js");
  assert.equal(classifyLicence("No commercial use: Neither (a) the WDPCA Materials nor (b) any work derived").class, "non-commercial");
  assert.equal(licenceBlock("non-commercial", {}) != null, true);
  assert.equal(licenceBlock("non-commercial", { nonCommercial: true }), null);
  const finds = [{ results: [
    { id: "a", title: "WDPA - Marine and Coastal Protected Areas", publisher: "UNEP-WCMC", licence: "No commercial use: Neither …" },
    { id: "b", title: "Living Atlas copy", publisher: "Esri", licence: "Esri Master License Agreement" },
    { id: "c", title: "NatureScot SSSI", publisher: "NatureScot", licence: "Open Government Licence v3" }] }];
  const off = pickLayers(finds, {});
  assert.deepEqual(off.layers.map((d) => d.id), ["c"]);
  assert.equal(off.left_out.length, 2);
  const on = pickLayers(finds, { allow: { esri: true, nonCommercial: true } });
  assert.equal(on.layers.length, 3);
});


await test("named field search: a national outline and a tracker's points both come back, outline first; other kinds stop at the first match", async () => {
  const { atlasFindNamed } = await import("../js/atlasfeatures.js");
  const layers = Array.from({ length: 15 }, (_, i) => ({ id: `L${i}`, title: i === 0 ? "Gas fields" : i === 12 ? "Global Oil and Gas Extraction Tracker (fields)" : `Other field layer ${i}`,
    publisher: i === 0 ? "Federal Ministry of Power (Nigeria)" : i === 12 ? "Global Energy Monitor" : "Someone", publisher_type: i === 0 ? "central-gov" : "ngo", capabilities: ["query"], licence: "not stated" }));
  const asked = [];
  const call = async (tool, a) => {
    if (tool === "find_datasets") return { matches: layers.length, results: layers };
    asked.push(a.id);
    if (a.id === "L0") return { returned: 1, features: [{ type: "Feature", geometry: M.circle([4.47, 4.37], 5).geometry, properties: { name: "Bonga Main" } }] };
    if (a.id === "L12") return { returned: 1, features: [{ type: "Feature", geometry: { type: "Point", coordinates: [4.61, 4.59] }, properties: { name: "Bonga North Oil and Gas Field (Nigeria)" } }] };
    return { returned: 0, features: [] };
  };
  const r = await atlasFindNamed(["Bonga"], "oil or gas field", [0, 2, 17, 16], { call, host: { readers: { default: "atlas" } } });
  assert.deepEqual(r.candidates.map((c) => c.name), ["Bonga Main", "Bonga North Oil and Gas Field (Nigeria)"]);
  asked.length = 0;
  const p = await atlasFindNamed(["Bonga"], "protected area", [0, 2, 17, 16], { call, host: { readers: { default: "atlas" } } });
  assert.equal(asked.length, 10, "one batch only for kinds without trackers");
  assert.equal(p.candidates.length, 1);
});

await test("inside the area only (asked for): fetches only inside, measures nothing outside, records the scope", async () => {
  atlasCalls.length = 0;
  const model = standardScript();
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: d, skill, callClaude: model, runId: "R2",
    inputs: { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field", extent: "inside" }, now: () => "2026-11-18T20:00:00Z" });
  // Every data fetch is the site's own box (about 10 km across), not the 50 km band. (The boundary lookup pads its
  // box by 5 km on purpose, then keeps only lines within 0 km.)
  for (const [, a] of atlasCalls.filter(([t, x]) => t === "fetch_features" && x.bbox && x.id !== "9760b5061ea298eb")) {
    const [w, , e] = a.bbox;
    assert.ok(M.distanceKm([w, FIELD[1]], [e, FIELD[1]]) < 12, `inside-only bbox: ${a.bbox}`);
  }
  const r = rec.tobler_run;
  assert.equal(r.extent, "inside");
  assert.equal(r.fetched_to_km, 0);
  assert.equal(r.assessed_within_km, 0);
  assert.match(r.site.footprint, /inside the area only/);
  const ev = rec.features.filter((f) => f.properties.role === "evidence");
  assert.ok(ev.length >= 1 && ev.every((f) => f.properties.distance_km === 0), ev.map((f) => `${f.properties.name} ${f.properties.distance_km}`).join("; "));
  assert.ok(ev.some((f) => /flowline/.test(f.properties.name)));
  const first = model.calls[0].messages[0].content;
  assert.match(first, /inside the area only/);
  assert.doesNotMatch(first, /wider 50 km/);
  assert.equal(headline(rec).scope, "inside the area only");
});

await test("inside only is ignored for a point (screened with its surroundings, and said)", async () => {
  const h = host();
  const list = [{ name: "Point 1", feature: turf.point(FIELD), origin: { method: "drawn" }, status: "accepted", edits: [] }];
  h.places = () => list; h.findPlace = () => list[0];
  let rec;
  h.screening = createScreening({ host: h, table, skill, callClaude: standardScript(), onRun: (x) => { rec = x; } });
  await go(createPlaceTools(h), "screen_site", { place: "Point 1", asset_type: "platform", extent: "inside" });
  assert.equal(rec.tobler_run.extent, "around");
  assert.match(rec.tobler_run.note_scope, /only applies to areas/);
});

await test("re-assess inside the area (the card's switch): only inside evidence, worded as inside", async () => {
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: d, skill, callClaude: standardScript(), runId: "R3",
    inputs: { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field" } });
  const model = scriptedModel([(req) => final(`Inside the field, the flowline.\n\n\`\`\`json\n{"flags":[{"risk":"Flowline on site","theme":"PS4","confidence":"high","evidence":["${refIn(req, "Rosebank 9 inch Production flowline 1")}"]}],"data_gaps":[]}\n\`\`\``)]);
  await reassess({ record: rec, km: 0, skill, callClaude: model });
  const sent = model.calls[0].messages[0].content;
  assert.match(sent, /inside the area/);
  assert.doesNotMatch(sent, /West of Shetland Pipeline|TROLDFOS/i);
  assert.equal(rec.tobler_run.assessed_within_km, 0);
  assert.equal(rec.tobler_run.fetched_to_km, 50, "can switch back out");
  assert.equal(rec.tobler_run.flags[0].traced, 1);
});

await test("a search area (no outline found): nothing is 'on site'; findings inside say where and are classed in the search area, words changed", async () => {
  const { SEARCH_BAND } = await import("../js/siterole.js");
  const model = standardScript();
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const searchSite = { ...site, origin: { ...site.origin, match: "type_near_clues", shape: "square", offset: true, anchor: { name: "Shetland" } } };
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site: searchSite, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field" } });
  const r = rec.tobler_run;
  assert.equal(r.site.role, "search_area");
  assert.match(r.site.footprint, /search area of .* \(built from clues round Shetland\), standing in for an outline that wasn't found/);
  assert.match(r.method, /search area/);
  assert.match(model.calls[0].messages[0].content, /This is a search area, not the site's outline/);
  const flow = rec.features.find((f) => /flowline/.test(f.properties.name)).properties;
  assert.equal(flow.band, SEARCH_BAND);
  assert.equal(flow.in_search_area, true);
  const pipes = r.flags.find((f) => /pipelines/.test(f.risk));
  assert.equal(pipes.relation, SEARCH_BAND);
  // In place of the old confidence cap (package E): its own class, and a source note that says what it means.
  assert.equal(pipes.relevance.class, "in_search_area");
  const { sourceNote, relevanceLine } = await import("../js/relevance.js");
  assert.match(sourceNote(pipes), /search area that stands in for the site's outline/);
  assert.match(relevanceLine(pipes.relevance), /: in the search area/);
  // Since step 2 (29 Nov) code writes the place words: the analyst's "on and near site" is overruled, kept as written.
  assert.match(pipes.risk, /at least one in the search area/, "code's place words");
  assert.deepEqual(pipes.overruled, [{ part: "what", said: "on and near" }]);
  assert.match(pipes.analyst_words, /on and near site/);
  assert.doesNotMatch(pipes.risk, /on site/);
  assert.equal(pipes.evidence[0].band, SEARCH_BAND);
  const wreck = r.flags.find((f) => /Wreck/i.test(f.risk + f.analyst_words));
  assert.equal(wreck.relevance.class, "in_range");
  assert.equal(wreck.relation, "outside the search area");
  assert.match(headline(rec).site_is, /search area/);
  // The share link keeps it.
  const { slimRun } = await import("../js/share.js");
  const slim = slimRun(rec);
  assert.equal(slim.tobler_run.site.role, "search_area");
  assert.equal(slim.tobler_run.flags.find((f) => /pipelines/.test(f.risk)).relation, SEARCH_BAND);
});

await test("step 2 (29 Nov): the analyst writes what and concern; code writes where, in the record, the report, the map key and the link", async () => {
  const NEW = (ref) => `Rosebank screened.\n\n\`\`\`json\n${JSON.stringify({ flags: [
    { what: "Wreck", concern: "survey and an avoidance zone", topic: "heritage", why: "safety", evidence: [ref("TROLDFOS (POSSIBLY)")] },
    { what: "Existing pipelines", concern: "simultaneous operations", topic: "material-assets", why: "SIMOPS", evidence: [ref("Rosebank 9 inch Production flowline 1"), ref("West of Shetland Pipeline")] },
    { what: "Pipelines next to the site", concern: "crossings", topic: "material-assets", why: "x", evidence: [ref("West of Shetland Pipeline")] }],
    checked: [], data_gaps: [] })}\n\`\`\``;
  const model = scriptedModel([(req) => final(NEW((n) => refIn(req, n)))]);
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: chooseAsset(table, { asset_type: "oil-gas-field", offshore: true }), skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const r = rec.tobler_run;
  assert.equal(model.calls[0].prompt.flag_limit, 12); // the wording that uses it is checked in tobler-skills (B3)
  assert.equal(r.flag_limit, 12);
  const pipes = r.flags.find((f) => f.what === "Existing pipelines");
  assert.match(pipes.risk, /^Existing pipelines, at least one on the site: simultaneous operations$/);
  const wreck = r.flags.find((f) => f.what === "Wreck");
  assert.match(wreck.risk, /^Wreck, [\d.,]+ (m|km) from the edge: survey and an avoidance zone$/);
  assert.equal(wreck.overruled, undefined);
  const bad = r.flags.find((f) => f.overruled);
  assert.deepEqual(bad.overruled, [{ part: "what", said: "next to" }]);
  assert.doesNotMatch(bad.risk, /next to/);
  // Every copy to the person (lesson 8): the report's rows, the map key, the share link, and get_run for the chat.
  const { findingRows } = await import("../js/report.js");
  assert.deepEqual(findingRows(r).map((x) => x.risk), r.flags.map((f) => f.risk));
  const { sheetInputs } = await import("../js/mapsheet.js");
  const key = sheetInputs(rec, { kind: "around", printed: "2026-11-29" });
  assert.ok(JSON.stringify(key).includes(pipes.risk), "the map key prints the code-written line");
  const { slimRun } = await import("../js/share.js");
  const slim = slimRun(rec).tobler_run.flags.find((f) => f.id === pipes.id);
  assert.deepEqual([slim.what, slim.concern], ["Existing pipelines", "simultaneous operations"]);
  const { riskLine } = await import("../js/relevance.js");
  assert.equal(riskLine({ ...slim }), pipes.risk, "a share link rebuilds the same line");
});

await test("a published outline stays a site: 'on site'", async () => {
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: chooseAsset(table, { asset_type: "oil-gas-field", offshore: true }), skill, callClaude: standardScript(), inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  assert.equal(rec.tobler_run.site.role, "footprint");
  assert.equal(rec.tobler_run.flags.find((f) => /pipelines/.test(f.risk)).relevance.class, "on_site");
});

await test("how a feature sits against the site (package B): crossing the edge, touching it, and a zone over part of it", async () => {
  // The 10 km square, edges 5 km from the centre. A pipeline from the centre to 8 km east crosses the east edge; a
  // marine site whose west edge is the site's east edge only touches it; MARPOL's area covers the western 4 km.
  const at = (x, y) => G.fromLocal([x, y], FIELD);
  const rect = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)]] });
  const edgeAtlas = async (tool, args) => {
    if (tool === "fetch_features" && (args.id === "pipe" || args.id === "c026fa004eab396c")) return { returned: 1, features: [
      { type: "Feature", geometry: { type: "LineString", coordinates: [at(0, 0), at(8, 0)] }, properties: { PIPE_NAME: "Edge export line", Lease_Description: "Edge export line" } }] };
    if (tool === "fetch_features" && args.id === "1d6371b702df0abc") return { returned: 1, features: [
      { type: "Feature", geometry: rect(5, -2, 7, 2), properties: { SITE_NAME: "Neighbour Bank", SITE_CODE: "UK0000001", SITE_STATU: "SAC" } }] };
    if (tool === "fetch_features" && args.id === "7d382e1686a08bff") return { returned: 0, features: [] };
    if (tool === "fetch_features" && args.id === "751ddc65885f897d") return { returned: 1, features: [
      { type: "Feature", geometry: rect(-20, -10, -1, 10), properties: { name: "Western special area" } }] };
    return atlas(tool, args);
  };
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), atlas: edgeAtlas }, site, asset: chooseAsset(table, { asset_type: "oil-gas-field", offshore: true }), skill, callClaude: standardScript(), inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const by = Object.fromEntries(rec.tobler_run.checks.map((c) => [c.id, c]));
  const pipes = by["material.subsea-pipelines"];
  assert.equal(pipes.nearest.relation, "crosses");
  near(pipes.nearest.length_inside_km, 5, 0.02);
  assert.match(K.checkLine(pipes), /nearest Edge export line \(crosses the site's edge, 5 km of it on site\)/);
  assert.equal(pipes.bands.find((b) => b.label === "on site").count, 1);
  const sac = by["bio.sac"];
  assert.equal(sac.nearest.name, "Neighbour Bank");
  assert.equal(sac.nearest.relation, "adjacent");
  assert.ok(!sac.bands.some((b) => b.label === "on site" && b.count), "touching from outside isn't on site");
  assert.equal(sac.bands[0].count, 1);
  // A shared boundary is within the two sources' positional accuracy (Rob, 12 Dec 2026): at the edge, not clear,
  // and not "next to" (it may be on the site).
  assert.equal(sac.adjacent, undefined);
  assert.deepEqual([sac.on_edge.count, sac.on_edge.within_m], [1, 5.4]);
  assert.match(K.checkLine(sac), /1 along the site boundary \(Neighbour Bank\), within about 6 m, so not clear whether on the site.*nearest Neighbour Bank \(along the site boundary, within about 6 m\)/);
  assert.match(rec.tobler_run.method, /within about 6 m of the site's edge, either side, is reported as along the site boundary/);
  assert.equal(rec.tobler_run.relation_accuracy.typical_within_m, 5.4);
  const marpol = by["material.marpol-special-areas"];
  assert.equal(marpol.inside, true);
  near(marpol.site_share, 0.4, 0.005);
  assert.match(K.checkLine(marpol), /inside Western special area, about 40% of it/);
  // On the map: the touching site is in the first band and says how it sits; the pipeline carries its length inside.
  const ev = rec.features.filter((f) => f.properties.role === "evidence").map((f) => f.properties);
  const bank = ev.find((e) => e.name === "Neighbour Bank");
  assert.equal(bank.relation, "adjacent");
  assert.notEqual(bank.band, "on site");
  const line = ev.find((e) => e.name === "Edge export line");
  assert.equal(line.relation, "crosses");
  near(line.length_inside_km, 5, 0.02);
  // The card's list for the check carries it too.
  assert.equal(pipes.features?.[0]?.relation ?? pipes.nearest.relation, "crosses");
});

await test("display units: conversions, text in km shown in miles or nautical miles, metric untouched", async () => {
  const U = await import("../js/units.js");
  U.setUnits("metric");
  assert.equal(U.dist(12.4), "12.4 km");
  assert.equal(U.localise("10 km² block, 3.5 km from the coast"), "10 km² block, 3.5 km from the coast");
  U.setUnits("imperial");
  assert.equal(U.dist(16.09344), "10 mi");
  assert.equal(U.area(1), "247 acres");
  assert.equal(U.area(25.9), "10 sq mi");
  assert.equal(U.localise("near 2 km · wider 50 km"), "near 1.24 mi · wider 31.1 mi");
  assert.ok(Math.abs(U.fromDist(U.toDist(7)) - 7) < 1e-9);
  U.setUnits("nautical");
  assert.equal(U.dist(18.52), "10 nm");
  assert.match(U.unitsNote(), /nautical miles/);
  U.setUnits("bogus");
  assert.equal(U.getUnits(), "metric");
  assert.equal(U.unitsNote(), "");
});

await test("the run record (tobler-run/3 since the entity, step 4) carries every check with its source, and the decision rule reads them", async () => {
  const d = chooseAsset(table, { asset_type: "oil-gas-field", offshore: true });
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site, asset: d, skill, callClaude: standardScript(), inputs: { asset_type: "oil-gas-field", asset_label: "x" } });
  const r = rec.tobler_run;
  assert.equal(r.schema, "tobler-run/3");
  assert.equal(r.checks_scale, "global");
  const by = Object.fromEntries(r.checks.map((c) => [c.id, c]));
  assert.equal(by["bio.sac"].state, "found");
  assert.equal(by["bio.sac"].count, 1, "NatureScot and JNCC give the same SAC: counted once");
  assert.deepEqual(by["bio.sac"].sources.map((x) => x.region), ["Scotland", "UK offshore, beyond 12 nm", "EU (not UK since 2021)"]);
  assert.ok(by["bio.sac"].sources.every((x) => x.state === "answered" && x.checked_at && x.licence));
  assert.equal(by["bio.marine-protected"].state, "found");
  assert.equal(by["bio.marine-protected"].count, 1, "JNCC's NCMPA and WDPA's copy: counted once");
  assert.ok(by["bio.marine-protected"].sources.some((x) => x.atlas_id === "154dfce48e32f9ee" && /WDPA/.test(x.licence)));
  assert.ok(!by["bio.ramsar"] || by["bio.ramsar"].state === "none");
  assert.ok(!by["bio.ancient-woodland"], "a land check doesn't run offshore");
  // JNCC's layer was fetched once for the SAC, SPA and marine checks.
  assert.equal(r.calls.filter((c) => c.tool === "get_data" && c.input.dataset === r.calls.find((x) => x.input?.fields?.includes("SITE_STATU"))?.input.dataset).length, 1);
  assert.equal(by["bio.national-sites"].state, "none");
  assert.equal(by["material.marpol-special-areas"].inside, true);
  assert.equal(by["context.boundaries"].reach_km, 50, "100 km wanted, the tools fetch 50");
  assert.ok(!by["bio.coral-reefs"] && !by["bio.us-critical-habitat"], "checks that don't apply aren't listed");
  assert.ok(r.no_check_topics.includes("heritage") && r.no_check_topics.includes("indigenous"));
  // WDPA switched off: in UK waters the UK's own layers answer, so the marine check still stands (supplementary).
  const off = (await runScreening({ broughtIn: BROUGHT, host: host(false), site, asset: d, skill, callClaude: standardScript(), inputs: { asset_type: "oil-gas-field", asset_label: "x" } })).tobler_run;
  const m = off.checks.find((c) => c.id === "bio.marine-protected");
  assert.equal(m.state, "found");
  assert.equal(m.partly, undefined, "a supplementary source left out isn't a partly-checked note");
  assert.equal(m.sources.find((x) => x.atlas_id === "154dfce48e32f9ee").state, "not_checked");
  // Every biodiversity must-check failing: insufficient evidence, said on the card.
  const down = async (tool, args) => { if (tool === "fetch_features" && BASELINE_IDS.has(args.id) && args.id !== "751ddc65885f897d") throw new Error("atlas: fetch failed"); return atlas(tool, args); };
  const model = scriptedModel([final('Nothing much.\n```json\n{"decision":"progress","decision_why":"clear","flags":[],"checked":[],"data_gaps":[]}\n```')]);
  const bad = (await runScreening({ broughtIn: BROUGHT, host: { ...host(), atlas: down }, site, asset: d, skill, callClaude: model, inputs: { asset_type: "oil-gas-field", asset_label: "x" } })).tobler_run;
  assert.equal(bad.decision.value, "insufficient evidence");
  assert.match(bad.decision.why, /none of the must-checks for biodiversity could be checked/i);
  assert.equal(bad.decision.set_by, "code");
  assert.equal(bad.checks.find((c) => c.id === "bio.national-sites").reason, "failed");
});

await test("the contamination desk study: only its checks, at its own distances, one judgement with no tools; grouped as sources, pathways, receptors", async () => {
  const C = [-1.08, 53.9];
  const yard = { name: "Old works", feature: G.squareAround(C, 0.04, 0), origin: { method: "drawn" } };
  const F = (geometry, properties) => ({ type: "Feature", geometry, properties });
  const asked = [];
  const ukAtlas = async (tool, args) => {
    if (tool !== "fetch_features") return atlas(tool, args);
    asked.push(args.id);
    if (args.id === "3a4c49302d01deb3") return { returned: 1, features: [F(M.circle(M.destination(C, 0.3, 0), 0.05).geometry, { site_name: "Station Road tip", hld_ref: "EAHLD1" })] };
    if (args.id === "6c3e0babf56f294e") return { returned: 1, features: [F(turf.bboxPolygon([-1.1, 53.89, -1.06, 53.91]).geometry, { number: "2" })] };
    return { returned: 0, features: [] };
  };
  const profile = JSON.parse(read("../catalogue/industries/energy.json"));
  const entry = profile.skills_offered.find((x) => x.id === "contamination-desk-study");
  const desk = privateSkill("contamination-desk-study");
  const model = scriptedModel([(req) => final(`A possible linkage from the old tip.

\`\`\`json
{"decision":"possible linkages: investigate","decision_why":"A historic landfill 300 m north, and the site is in a source protection zone.",
 "flags":[{"risk":"Historic landfill 300 m north could affect groundwater in the source protection zone","topic":"ground-soil",
   "linkage":{"source":"Station Road tip (historic landfill)","pathway":"groundwater (source protection zone)","receptor":"public water supply","rating":"possible"},
   "severity":"medium","confidence":"medium","evidence":["${refIn(req, "Station Road tip")}"],
   "why":"landfill leachate","next_step":"historical maps and a commercial environmental search"}],
 "checked":[],"data_gaps":[]}
\`\`\``)]);
  const d = { id: null, label: "contamination desk study", row: false, scale: entry.scale, footprint_km: 0.1, extends: [], scale_why: "the study's own scale" };
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), atlas: ukAtlas, profile: () => profile, fetchFn: async () => ({ ok: true, json: async () => ({ samples: [] }) }) },
    site: yard, asset: d, skill: desk, study: entry, callClaude: model, inputs: { asset_type: "other", asset_label: "contamination desk study" } });
  const r = rec.tobler_run;
  assert.equal(r.kind, "contamination-desk-study");
  assert.equal(r.checks_scale, "local");
  const ids = new Set(entry.groups.flatMap((g) => g.checks));
  assert.ok(r.checks.length && r.checks.every((c) => ids.has(c.id)), `only the study's checks ran: ${r.checks.map((c) => c.id).join(", ")}`);
  assert.ok(!r.checks.some((c) => c.id === "heritage.listed-buildings"));
  // One call, no tools.
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].tools, undefined);
  assert.deepEqual(model.calls[0].prompt, { kind: "study", skill: { name: "contamination-desk-study", version: desk.version } });
  assert.match(model.calls[0].messages[0].content, /Contamination desk study for Old works/);
  assert.match(model.calls[0].messages[0].content, /Station Road tip/);
  // The linkage is a finding, traced to the checks' features; the decision is the study's own.
  assert.equal(r.flags.length, 1);
  assert.equal(r.flags[0].linkage.rating, "possible");
  assert.equal(r.flags[0].theme, "ground-soil");
  assert.equal(r.flags[0].traced, 1);
  assert.equal(r.decision.value, "possible linkages: investigate");
  // The card and report group the checks as sources, pathways and receptors.
  const view = K.checksView(r);
  assert.deepEqual(view.groups.map((g) => g.label), ["Potential sources", "Pathways", "Receptors"]);
  assert.ok(view.groups[0].items.some((i) => i.id === "ground.landfill" && i.state === "found"));
  assert.ok(r.study.full_study_adds.some((x) => /historical maps/.test(x)));
  // Every source record failing: insufficient evidence, whatever was written.
  const down = async (tool, args) => { if (tool === "fetch_features") throw new Error("atlas: fetch failed"); return atlas(tool, args); };
  const clean = scriptedModel([final('Nothing.\n```json\n{"decision":"no linkages identified in open records","decision_why":"none","flags":[],"checked":[],"data_gaps":[]}\n```')]);
  const bad = (await runScreening({ broughtIn: BROUGHT, host: { ...host(), atlas: down, profile: () => profile, fetchFn: async () => ({ ok: true, json: async () => ({ samples: [] }) }) },
    site: yard, asset: d, skill: desk, study: entry, callClaude: clean, inputs: { asset_type: "other", asset_label: "contamination desk study" } })).tobler_run;
  assert.equal(bad.decision.value, "insufficient evidence");
  assert.match(bad.decision.changed, /none of the source records could be checked/);
});

await test("the desk study reads the historic maps (9 Dec): a label 100 m off is found, its distance held to 150 m, its source and map tile traced", async () => {
  const C = [-1.08, 53.9];
  const yard = { name: "Old works", feature: G.squareAround(C, 0.04, 0), origin: { method: "drawn" } };
  const asked = [];
  const label = M.destination(C, 0.04 + 0.1, 180); // about 100 m south of the site's edge
  const historicMaps = async ({ bbox }) => { asked.push(bbox); return { truncated: false, coverage: { sources_read: [{ source: "os_six_inch_2nd_labels", extent: "great_britain", complete: true }] }, credit: ["GB1900 (CC0)"],
    observations: [{ id: "gb1900-1", label: "Gas Works", category: "gas_works", concern: "high", status: "unknown", lon: label[0], lat: label[1], position_of: "label", accuracy_m: 150, source: "os_six_inch_2nd_labels", date_from: 1888, date_to: 1914,
      tile_layer: "https://mapseries-tilesets.s3.amazonaws.com/os/6inchsecond/{z}/{x}/{y}.png", tile_z: 16, tile_x: 32571, tile_y: 20970, identified_by: "label", reader: "volunteers", review: "unreviewed" }] }; };
  const profile = JSON.parse(read("../catalogue/industries/energy.json"));
  const entry = profile.skills_offered.find((x) => x.id === "contamination-desk-study");
  const desk = privateSkill("contamination-desk-study");
  const model = scriptedModel([final('Past use nearby.\n```json\n{"decision":"possible linkages: investigate","decision_why":"old gas works","flags":[],"checked":[],"data_gaps":[]}\n```')]);
  const d = { id: null, label: "contamination desk study", row: false, scale: entry.scale, footprint_km: 0.1, extends: [], scale_why: "the study's own scale" };
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), historicMaps, profile: () => profile, fetchFn: async () => ({ ok: true, json: async () => ({ samples: [] }) }) },
    site: yard, asset: d, skill: desk, study: entry, callClaude: model, inputs: { asset_type: "other", asset_label: "contamination desk study" } });
  const r = rec.tobler_run;
  const c = r.checks.find((x) => x.id === "ground.gb-land-use");
  assert.ok(c, "the check ran in England");
  assert.equal(c.state, "found");
  assert.equal(c.reach_km, 0.5);
  assert.equal(asked.length, 1, "one call for a small site");
  assert.match(model.calls[0].messages[0].content, /Gas Works/);
  const src = c.sources.find((x) => x.service === "historic-maps");
  assert.ok(src, JSON.stringify(c.sources));
  assert.equal(src.query_completeness, "complete");
  assert.match(src.licence, /CC0/);
  const line = K.checksView(r).groups.flatMap((g) => g.items).find((i) => i.id === "ground.gb-land-use");
  assert.match(line.line, /within 150 m/, "a label's distance is held to the layer's precision");
  assert.doesNotMatch(line.line, /next to the site/, "nor said to be next to the site");
  // A flag on it says the same (10 Dec, Ravenscraig through MCP: the check said "within 150 m", the flag "100 m"): the
  // layer's precision is on the evidence row, as OpenStreetMap's is, so the flag's place words hold it too.
  const evid = (rec.features || []).map((f) => f.properties);
  const ev = evid.find((p) => p.name === "Gas Works");
  assert.ok(ev, "the label is evidence");
  assert.equal(ev.precision_m, 150, "the evidence row carries the layer's precision");
  const rel = classifyEvidence(ev, checkMaps(r.checks, evid));
  assert.match(placeWords({ relevance: rel, evidence: [ev] }), /within 150 m of the edge/);
  globalThis.__historicRec = rec;
});

await test("the analyst off (Rob, 9 Dec): a screen is the checks alone, with no model call; a study still asks", async () => {
  const C = [-1.08, 53.9];
  const yard = { name: "York solar", feature: G.squareAround(C, 1, 0), origin: { method: "drawn" } };
  const d = chooseAsset(table, { asset_type: "solar", offshore: false, area_km2: 1 });
  let calls = 0;
  const never = async () => { calls++; throw new Error("the model was called"); };
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), analyst: () => "off" }, site: yard, asset: d, skill, callClaude: never, inputs: { asset_type: "solar", asset_label: "solar farm" } });
  const r = rec.tobler_run;
  assert.equal(calls, 0, "no model call");
  assert.equal(r.analyst, "off");
  assert.equal(r.flags.length, 0);
  assert.ok(r.checks.length > 10, "the checks are all there");
  assert.match(r.summary, /^Checks only: AI review is switched off in Settings/);
  assert.match(headlineFor(r), /Checks only: AI review is off, so no flags were raised/);
  assert.doesNotMatch(headlineFor(r), /No flags raised/);
  // With the analyst on (the default), the same host calls the model.
  const on = await runScreening({ broughtIn: BROUGHT, host: { ...host(), analyst: () => "on" }, site: yard, asset: d, skill, callClaude: standardScript(), inputs: { asset_type: "solar", asset_label: "solar farm" } });
  assert.equal(on.tobler_run.analyst, undefined);
});

await test("a usage limit as the analyst is asked (9 Dec): the screen ends as checks only and says why; other failures still fail", async () => {
  const C = [-1.08, 53.9];
  const yard = { name: "York solar", feature: G.squareAround(C, 1, 0), origin: { method: "drawn" } };
  const d = chooseAsset(table, { asset_type: "solar", offshore: false, area_km2: 1 });
  const capped = async () => { throw Object.assign(new Error("Tobler's AI has reached its spending limit until 2027-01-01 00:00 UTC, so it can't take more requests for now."), { code: "spend_cap" }); };
  const rec = await runScreening({ broughtIn: BROUGHT, host: host(), site: yard, asset: d, skill, callClaude: capped, inputs: { asset_type: "solar", asset_label: "solar farm" } });
  const r = rec.tobler_run;
  assert.equal(r.analyst, "off");
  assert.match(r.analyst_why, /spending limit until 2027-01-01/);
  assert.ok(r.checks.length > 10, "the checks measured before the cap are all kept");
  assert.equal(r.flags.length, 0);
  assert.match(r.summary, /^Checks only: AI review couldn't finish on this analysis\. Tobler's AI has reached its spending limit/);
  assert.match(headlineFor(r), /Checks only: a usage limit stopped AI review/);
  // A model call past the time limit (cold-eyes review, 10 Dec) ends the same way, and says so, not "usage limit".
  const { modelTimeout } = await import("../js/modellimit.js");
  const slow = await runScreening({ broughtIn: BROUGHT, host: host(), site: yard, asset: d, skill, callClaude: async () => { throw modelTimeout(180000); }, inputs: { asset_type: "solar", asset_label: "solar farm" } });
  assert.equal(slow.tobler_run.analyst, "off");
  assert.ok(slow.tobler_run.checks.length > 10);
  assert.match(slow.tobler_run.summary, /didn't answer within 3 minutes/);
  assert.match(headlineFor(slow.tobler_run), /Checks only: AI review didn't answer in time/);
  const dropped = async () => { throw new Error("the connection to the analyst dropped (twice)"); };
  await assert.rejects(runScreening({ broughtIn: BROUGHT, host: host(), site: yard, asset: d, skill, callClaude: dropped, inputs: { asset_type: "solar", asset_label: "solar farm" } }), /dropped/);
});

await test("the UK pack on land: flood zones and farmland by share of the site, the IRZ read for solar, heritage counted", async () => {
  // A 1 km square solar farm south of York. England's layers answer; the rest of the UK isn't in reach.
  const C = [-1.08, 53.9];
  const yard = { name: "York solar", feature: G.squareAround(C, 1, 0), origin: { method: "drawn" } };
  const half = (side) => { const [w, so, e, n] = turf.bbox(yard.feature); const mid = (w + e) / 2; return turf.bboxPolygon(side === "west" ? [w - 0.01, so - 0.01, mid, n + 0.01] : [mid, so - 0.01, e + 0.01, n + 0.01]).geometry; };
  const irzTable = JSON.parse(read("../catalogue/sssi_irz_codes.json"));
  const asked = [];
  const ukAtlas = async (tool, args) => {
    if (tool !== "fetch_features") return atlas(tool, args);
    asked.push(args);
    const F = (geometry, properties) => ({ type: "Feature", geometry, properties });
    if (args.id === "5ffe9c81924b8082") return { returned: 1, features: [F(half("west"), { flood_zone: "FZ3" })] };
    if (args.id === "5e7c583217c03078") return { returned: 2, features: [F(half("west"), { ALC_GRADE: "Grade 3a", JOB_NUMBER: "1" }), F(half("east"), { ALC_GRADE: "Grade 3b", JOB_NUMBER: "2" })] };
    if (args.id === "05ca97cc51458e33") return { returned: 1, features: [F(turf.bboxPolygon([-1.2, 53.8, -1.0, 54.0]).geometry, { IRZURL: "https://irz.geodata.org.uk/IRZ/step2.html?irzcode=0010000000000" })] };
    if (args.id === "983f6d4fe0ad19b7") return { returned: 2, features: [F({ type: "Point", coordinates: M.destination(C, 0.6, 90) }, { Name: "Church of St Mary", ListEntry: "1001", Grade: "I" }),
      F({ type: "Point", coordinates: M.destination(C, 1.8, 0) }, { Name: "Barn", ListEntry: "1002", Grade: "II" })] };
    return { returned: 0, features: [] };
  };
  const profile = JSON.parse(read("../catalogue/industries/energy.json"));
  const d = chooseAsset(table, { asset_type: "solar", offshore: false, area_km2: 1 });
  const model = standardScript();
  const rec = await runScreening({ broughtIn: BROUGHT, host: { ...host(), atlas: ukAtlas, irz: irzTable, profile: () => profile, fetchFn: async () => ({ ok: true, json: async () => ({ samples: [] }) }) },
    site: yard, asset: d, skill, callClaude: model, inputs: { asset_type: "solar", asset_label: "solar farm" } });
  const r = rec.tobler_run;
  const by = Object.fromEntries(r.checks.map((c) => [c.id, c]));
  assert.equal(r.checks_scale, "regional");
  assert.equal(K.checkLine(by["water.flood-zones"]), "on the site: Flood Zone 3 (50%)");
  assert.equal(K.checkLine(by["land.farmland-grade"]), "on the site: Grade 3a (50%), Grade 3b (50%)");
  assert.equal(by["bio.sssi-irz"].inside, true);
  assert.deepEqual(by["bio.sssi-irz"].irz.map((z) => [z.key, z.consult]), [["ac", false], ["ws", true]]);
  assert.equal(K.checkLine(by["bio.sssi-irz"]), "inside a risk zone; consult Natural England for: wind and solar");
  assert.equal(K.checkLine(by["heritage.listed-buildings"]), "2 within 2 km (1 at 0–100 m, 1 at 1–2 km); nearest Church of St Mary, 100 m", "one ladder: 0–100 m first");
  assert.equal(by["heritage.listed-buildings"].count, 2);
  // Scotland's, Wales's and Northern Ireland's layers aren't in a 2 km reach of York; their pending lines don't appear.
  assert.ok(!by["water.flood-zones"].sources.some((x) => x.region !== "England"), JSON.stringify(by["water.flood-zones"].sources.map((x) => x.region)));
  assert.ok(!r.checks.some((c) => /^not checked: .*Northern Ireland/.test(K.checkLine(c))));
  // The analyst gets the check lines and Natural England's own wording for solar.
  const first = model.calls[0].messages[0].content;
  assert.match(first, /Water:\n- \[water\.flood-zones\] Flood zones \(rivers and sea\) \(must\): on the site: Flood Zone 3 \(50%\)/);
  assert.match(first, /Natural England's wording, Wind and Solar: /);
  // Class layers and listed buildings were fetched only to their own reach, not the 20 km wider band.
  const widthKm = (b) => M.distanceKm([b[0], C[1]], [b[2], C[1]]);
  for (const id of ["5ffe9c81924b8082", "5e7c583217c03078", "983f6d4fe0ad19b7"]) {
    const a = asked.find((x) => x.id === id);
    assert.ok(a && widthKm(a.bbox) < 6, `${id} fetched to its own reach (${a && widthKm(a.bbox).toFixed(1)} km across)`);
  }
  assert.ok(widthKm(asked.find((x) => x.id === "0c53cecc65701f0c").bbox) < 15, "SSSIs to their own 5 km reach too (24 Nov)");
  // Each check lists the features it counted, nearest first, with map ids, details and publishers.
  const lb = by["heritage.listed-buildings"].features;
  assert.deepEqual(lb.map((f) => [f.name, f.detail, f.publisher, !!f.fid]), [["Church of St Mary", "Grade I", "Historic England", true], ["Barn", "Grade II", "Historic England", true]]);
  assert.ok(lb[0].distance_km < lb[1].distance_km);
  assert.deepEqual(by["water.flood-zones"].features.map((f) => [f.detail, f.coverage]), [["Flood Zone 3", 0.5]]);
  // Every topic has a check on an English site since the coverage drive (24 Nov). England's permitted sites answer
  // from the atlas's hosted EA copies since 9 Dec (both registers read), so none found here is a real none.
  assert.equal(r.no_check_topics, undefined);
  assert.equal(by["air.permitted-sites"].state, "none");
  assert.ok(["e96296234c630eca", "81ad43b046380b3d"].every((id) => asked.some((x) => x.id === id)), "both EA permit registers asked");
  // The contamination checks carry one caveat, shown once on the card and in the report.
  assert.ok(by["ground.landfill"] && by["community.radon"]);
  const view = K.checksView(r);
  // Residential land carries its own (8 Dec: it isn't a check for homes), shown whenever it runs, none included.
  // Water abstractions answer in England since 9 Dec (the EA's licences), so their caveat shows too.
  assert.deepEqual(view.caveats.slice(0, 3), ["This isn't a check for homes: farmhouses, cottages and homes in mixed-use areas (flats over shops) often aren't mapped as residential land. Nearest dwellings are not checked.", "Buildings are footprints of any use: OpenStreetMap mostly doesn't record which are homes.", "An early screen of open records, not a contaminated land report. If anything here matters, the next step is a full environmental search."]);
  assert.match(view.caveats[3], /In England each point is one Environment Agency licence/);
  assert.equal(view.caveats.length, 4);
  // OpenStreetMap answered with nothing here: none found, from OpenStreetMap, never a must.
  const pl = by["material.power-lines"];
  assert.equal(pl.state, "none");
  assert.match(pl.sources?.[0]?.dataset || pl.source?.dataset || "", /^OpenStreetMap: power lines/);
  assert.equal(pl.must, false);
  assert.ok(by["community.homes"] && by["hazards.coal-mining"] && by["water.source-protection"], "the new UK and OpenStreetMap checks run on a site in England");
});

await test("buildings near the site: one line counted by band; the evidence is what's on the site and the nearest off it (22 Dec, H19)", async () => {
  const C = [-3.08, 53.345];
  const field = { id: "bb1", name: "Barnston field, with buildings", feature: G.squareAround(C, 0.32, 0), origin: { method: "drawn" }, status: "accepted", edits: [] };
  const [w, s0, e] = turf.bbox(field.feature);
  // One shed in the middle of the field; 40 houses in a row 60 m to 450 m east of its edge; one far beyond reach.
  const box = (id, lon, lat, tags = { building: "yes" }) => ({ type: "way", id, tags, geometry: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]].map(([x, y]) => ({ lon: lon + x * 0.00012, lat: lat + y * 0.00008 })) });
  const lonAt = (m) => e + m / (111320 * Math.cos((C[1] * Math.PI) / 180));
  const houses = Array.from({ length: 40 }, (_, i) => box(100 + i, lonAt(60 + i * 10), C[1], { building: "house" }));
  const elements = [box(1, C[0], C[1]), ...houses, box(999, lonAt(3000), C[1])];
  const quiet = async (tool, args) => (tool === "fetch_features" ? { returned: 0, features: [] } : atlas(tool, args));
  const fetchFn = async (url) => ({ ok: true, json: async () => (/overpass|interpreter|kumi/i.test(String(url)) ? { elements } : { samples: [] }) });
  const svc = createScreening({ host: { ...host(), atlas: quiet, fetchFn, osmSnapshot: null }, table, skill, callClaude: async () => final("Nothing found.\n\n```json\n{\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```"), onRun: () => {} });
  await svc.screen({ asset_type: "other", planned: "offices" }, field);
  const rec = [...svc.runs.values()].at(-1);
  const c = rec.tobler_run.checks.find((x) => x.id === "community.buildings");
  assert.equal(c.state, "found");
  assert.equal(c.reach_km, 0.25, "local scale: 250 m");
  const p = c.presence[0];
  assert.deepEqual([p.counted, p.on_site_count], [true, 1]);
  assert.equal(p.off_site_count, p.bands.reduce((t, b) => t + b.count, 0));
  assert.ok(p.off_site_count >= 15 && p.off_site_count <= 25, `the houses within 250 m, not all 40 (${p.off_site_count})`);
  assert.equal(c.count, 0, "a network line has no count of its own");
  assert.equal(c.features.length, 1, "one row on the card");
  const rows = rec.features.filter((f) => f.properties.role === "evidence" && f.properties.type === "building");
  assert.equal(rows.length, 2, "evidence: the shed on the site and the nearest house, not every footprint");
  assert.deepEqual(rows.map((f) => f.properties.distance_km > 0).sort(), [false, true]);
  assert.match(K.checkLine(c), /^1 on the site \(.*\); \d+ at 0–100 m and \d+ at 100–250 m\. Buildings in OpenStreetMap are footprints of any use, so this isn't a count of homes\.$/);
  assert.ok(K.checksView(rec.tobler_run).caveats.includes("Buildings are footprints of any use: OpenStreetMap mostly doesn't record which are homes."));
});

await test("package A end to end: a Barnston office site on the general defaults, no 10 km rings; \"look out to 5 km\" from the conversation", async () => {
  // A 10 ha field by Barnston on the Wirral. Every layer answers empty; OpenStreetMap answers empty.
  const C = [-3.08, 53.345];
  const field = { id: "b1", name: "Barnston field", feature: G.squareAround(C, 0.32, 0), origin: { method: "drawn" }, status: "accepted", edits: [] };
  const quiet = async (tool, args) => (tool === "fetch_features" ? { returned: 0, features: [] } : atlas(tool, args));
  const fetchFn = async (url) => ({ ok: true, json: async () => (/overpass|interpreter|kumi/i.test(String(url)) ? { elements: [] } : { samples: [] }) });
  const h = { ...host(), atlas: quiet, fetchFn, osmSnapshot: null };
  const svc = createScreening({ host: h, table, skill, callClaude: async () => final("Nothing found.\n\n```json\n{\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```"), onRun: () => {} });
  await svc.screen({ asset_type: "other", planned: "offices" }, field);
  const r = [...svc.runs.values()].at(-1).tobler_run;
  assert.equal(r.reach.scale, "local");
  assert.equal(r.reach.asset.row, false);
  assert.match(r.reach.asset.note, /No distances are set for offices yet/);
  assert.equal(r.fetched_to_km, 5, "the furthest check (aerodromes, 5 km)");
  const rings = runRings(r);
  assert.deepEqual(rings, [0.1, 0.25, 0.5, 1, 2, 5]);
  assert.ok(!rings.some((k) => k > 5), "no 10 km ring");
  assert.equal(r.checks.find((c) => c.id === "bio.sac").reach_km, 2);
  assert.ok(r.checks.every((c) => c.reach_km == null || c.reach_km <= 5));
  assert.equal(r.distances, undefined);
  // "Look out to 5 km": every count check looks out 5 km, and the record keeps what was said and what it was.
  await svc.screen({ asset_type: "other", planned: "offices", distances: [{ what: "all", value: 5, unit: "km" }] }, field);
  const r2 = [...svc.runs.values()].at(-1).tobler_run;
  for (const c of r2.checks.filter((x) => x.answer === "count_by_band")) assert.equal(c.reach_km, 5, c.id);
  assert.equal(r2.checks.find((c) => c.id === "community.homes").reach_from, "person");
  assert.equal(r2.checks.find((c) => c.id === "community.homes").reach_default_km, 0.5);
  assert.equal(r2.reach.changes[0].said, "5 km");
  assert.equal(r2.reach.changes[0].line, "every count check to 5 km (was 250 m to 5 km, by check)");
  assert.equal(r2.checks.find((c) => c.id === "water.flood-zones")?.reach_km ?? 0.25, 0.25, "a class check keeps its reach");
  assert.deepEqual(r2.inputs.distances, [{ what: "all", value: 5, unit: "km" }]);
  assert.match(r2.replaces.diff.lines.join(" "), /distances the defaults \(250 m to 5 km, by check\) then, every count check to 5 km \(was 250 m to 5 km, by check\) now/);
  // Housing on the same field takes package D's reaches (28 Nov): European sites to 10 km, each with its source.
  await svc.screen({ asset_type: "other", planned: "housing" }, field);
  const r3 = [...svc.runs.values()].at(-1).tobler_run;
  const sac = r3.checks.find((c) => c.id === "bio.sac");
  assert.equal(sac.reach_km, 10);
  assert.equal(sac.reach_from, "asset");
  assert.equal(r3.fetched_to_km, 10);
  assert.deepEqual(runRings(r3), [0.1, 0.25, 0.5, 1, 2, 5, 10]);
  assert.equal(r3.checks.find((c) => c.id === "heritage.listed-buildings").reach_km, 0.25);
  assert.match(r3.reach.asset.note, /some reaches are extended for a housing development/);
});

await test("the developable area with a multi-part shape from Tobler's copy of OpenStreetMap runs (30 Nov, Rob's Brimstage log)", async () => {
  // A lone multipolygon (two barns in one relation) carries parts: 2, a count. Until 30 Nov that count overwrote the
  // list of a feature's other pieces, and the budget crashed spreading it ("Spread syntax requires ...iterable").
  const C = [-1.3, 53.7]; // not the next test's site: Overpass answers are cached by query
  const inv = laeaInverse(C);
  const kmBox = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(inv)] });
  const field = { id: 8, name: "Low Farm", feature: { type: "Feature", properties: {}, geometry: kmBox(-0.5, -0.5, 0.5, 0.5) }, origin: { method: "drawn" } };
  const barns = { type: "MultiPolygon", coordinates: [kmBox(-0.2, -0.2, -0.1, -0.1).coordinates, kmBox(0.1, 0.1, 0.2, 0.2).coordinates] };
  const overpass = { elements: [{ type: "relation", id: 9, tags: { building: "barn", name: "Low Farm barns" }, geojson: barns }] };
  const fetchFn = async (url) => (/overpass|kumi|interpreter/i.test(String(url)) ? { ok: true, json: async () => overpass } : { ok: true, json: async () => ({ samples: [] }) });
  const ukAtlas = async (tool, args) => (tool === "fetch_features" ? { returned: 0, features: [] } : atlas(tool, args));
  const profile = JSON.parse(read("../catalogue/industries/energy.json"));
  const entry = profile.skills_offered.find((x) => x.id === "developable-area");
  const sk = parseSkill(read("../skills/developable-area/SKILL.md"));
  const svc = createScreening({ host: { ...host(), atlas: ukAtlas, profile: () => profile, fetchFn }, table, skill, skillFor: (n) => (n === "developable-area" ? sk : null),
    callClaude: async () => { throw new Error("no model call expected"); }, onRun: () => {} });
  await svc.study(entry, field, { asset_type: "solar" });
  const r = [...svc.runs.values()].at(-1).tobler_run;
  const b = r.budget.rows.find((x) => x.id === "buildings");
  assert.equal(b.state, "found");
  assert.ok(b.ha > 0, `both barns taken off: ${b.ha} ha`);
  const ev = [...svc.runs.values()].at(-1).features.find((f) => f.properties.role === "evidence" && /barns/.test(f.properties.name));
  if (ev) assert.ok(ev.properties.parts === undefined || typeof ev.properties.parts === "number", "evidence carries a count, never shapes");
});

await test("the developable area: the skill's rules for the asset type, the checks within each buffer, one area budget, no model call", async () => {
  // A 1 km square solar site south of York, built on the ground (laea), so the true gross is 100 ha.
  const C = [-1.08, 53.9];
  const inv = laeaInverse(C);
  const kmBox = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(inv)] });
  const field = { id: 7, name: "Home Farm", feature: { type: "Feature", properties: {}, geometry: kmBox(-0.5, -0.5, 0.5, 0.5) }, origin: { method: "drawn" } };
  const F = (geometry, properties) => ({ type: "Feature", geometry, properties });
  const ukAtlas = async (tool, args) => {
    if (tool !== "fetch_features") return atlas(tool, args);
    // An SSSI over the western 20%; Flood Zone 3 along the south (200 m) and Flood Zone 2 over the next 200 m; grade 2 farmland everywhere.
    if (args.id === "0c53cecc65701f0c") return { returned: 1, features: [F(kmBox(-2, -2, -0.3, 2), { NAME: "Ings Meadow SSSI" })] };
    if (args.id === "5ffe9c81924b8082") return { returned: 2, features: [F(kmBox(-2, -2, 2, -0.3), { flood_zone: "FZ3" }), F(kmBox(-2, -0.3, 2, -0.1), { flood_zone: "FZ2" })] };
    if (args.id === "5e7c583217c03078") return { returned: 1, features: [F(kmBox(-2, -2, 2, 2), { ALC_GRADE: "Grade 2", JOB_NUMBER: "1" })] };
    return { returned: 0, features: [] };
  };
  // OpenStreetMap: a 132 kV line north–south through x = 0.3 km, in two pieces; one building; residential land 20 m off the east edge.
  let osmAsked = "";
  const node = (x, y) => { const [lon, lat] = inv([x, y]); return { lon, lat }; };
  const overpass = { elements: [
    { type: "way", id: 1, tags: { power: "line", voltage: "132000" }, geometry: [node(0.3, -1), node(0.3, 0)] },
    { type: "way", id: 2, tags: { power: "line", voltage: "132000" }, geometry: [node(0.3, 0), node(0.3, 1)] },
    { type: "way", id: 3, tags: { building: "barn" }, geometry: [node(0, 0.2), node(0.1, 0.2), node(0.1, 0.3), node(0, 0.3), node(0, 0.2)] },
    { type: "way", id: 4, tags: { landuse: "residential" }, geometry: [node(0.52, -0.2), node(0.8, -0.2), node(0.8, 0.2), node(0.52, 0.2), node(0.52, -0.2)] },
    { type: "relation", id: 5, tags: { natural: "water" }, center: node(-0.1, 0.4) },
  ] };
  const fetchFn = async (url, opts = {}) => {
    if (/overpass|kumi|interpreter/i.test(String(url))) { osmAsked = decodeURIComponent(String(opts.body || "")); return { ok: true, json: async () => overpass }; }
    return { ok: true, json: async () => ({ samples: [] }) };
  };
  const profile = JSON.parse(read("../catalogue/industries/energy.json"));
  const entry = profile.skills_offered.find((x) => x.id === "developable-area");
  assert.equal(entry.status, "ready");
  const sk = parseSkill(read("../skills/developable-area/SKILL.md"));
  const calls = [];
  const svc = createScreening({ host: { ...host(), atlas: ukAtlas, profile: () => profile, fetchFn }, table, skill, skillFor: (n) => (n === "developable-area" ? sk : null),
    callClaude: async (a) => { calls.push(a); throw new Error("no model call expected"); }, onRun: () => {} });
  const head = await svc.study(entry, field, { asset_type: "solar" });
  assert.equal(calls.length, 0, "no model call");
  const rec = [...svc.runs.values()].at(-1);
  const r = rec.tobler_run, b = r.budget;
  assert.equal(r.kind, "developable-area");
  assert.equal(r.decision, null);
  near(b.gross_ha, 100, 0.1);
  const row = (id) => [...b.rows, ...b.soft].find((x) => x.id === id);
  near(row("nature-sites").ha, 20, 0.1);
  assert.equal(row("nature-sites").state, "found");
  // The power line, both pieces, 30 m each side: 1 km × 60 m = 6 ha, none of it under the SSSI.
  near(row("power-lines").ha, 6, 0.15);
  assert.ok(row("buildings").ha > 0.9 && row("buildings").ha < 1.1, `building ${row("buildings").ha}`);
  // Residential land 20 m off the east edge, 50 m buffer for solar: a 30 m strip about 490 m long (the buffer's rounded ends).
  assert.ok(row("homes").ha > 1.3 && row("homes").ha < 1.55, `homes ${row("homes").ha}`);
  // Flood Zone 3 over the south 200 m, outside the SSSI and line already taken.
  assert.ok(row("flood-zone-3").ha > 12 && row("flood-zone-3").ha < 16, `fz3 ${row("flood-zone-3").ha}`);
  const taken = b.rows.reduce((t, x) => t + x.ha, 0);
  near(taken + b.net_ha, b.gross_ha, 0.1);
  // Soft: Flood Zone 2 first, then grade 2 farmland on the rest; slope not checked; the lake as a relation is counted apart.
  assert.ok(row("flood-zone-2").ha > 10, `fz2 ${row("flood-zone-2").ha}`);
  near(row("flood-zone-2").ha + row("bmv-farmland").ha, b.net_ha, 0.15);
  assert.equal(row("slope").state, "not_checked");
  assert.equal(row("water-bodies").centre_only, 1);
  assert.equal(row("water-bodies").ha, 0);
  // Not for this asset type: no listed-buildings deduction for... (solar has one), and wind's homes buffer isn't used.
  assert.equal(row("homes").buffer_m, 50);
  // Where each buffer comes from (package D): York is in England, on the nation outlines, so watercourses carry the
  // permit rule; homes from solar and the power line's easement are first cuts.
  assert.equal(row("watercourses").distance.basis, "reg");
  assert.deepEqual(row("homes").distance, { basis: "first cut" });
  assert.deepEqual(row("power-lines").distance, { basis: "first cut" });
  assert.equal(row("nature-sites").distance, undefined);
  assert.ok(!b.notes, "no distance notes in plain England");
  // Each check looked only as far as its buffer: homes 50 m, not a screen's 500 m.
  assert.equal(r.checks.find((c) => c.id === "community.homes").reach_km, 0.05);
  assert.ok(!r.checks.some((c) => c.id === "community.schools"), "only the budget's checks");
  assert.match(osmAsked, /way\["building"\]/);
  // Shapes for the map and the headline for the analyst: names and numbers, never coordinates.
  const net = rec.features.find((f) => f.properties.role === "budget" && f.properties.part === "net");
  near(M.areaKm2(net) * 100, b.net_ha, 0.5);
  assert.ok(rec.features.some((f) => f.properties.part === "taken" && f.properties.deduction === "nature-sites"));
  assert.equal(head.net_ha, b.net_ha);
  assert.ok(!/\[\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*\]/.test(JSON.stringify(head)), "no coordinates in the headline");
  assert.match(r.summary, /^Net developable area for a solar farm: /);
  // The person's own rules: 100 m from homes, leave out the barn, Flood Zone 3 usable on raised panels.
  const head2 = await svc.study(entry, field, { asset_type: "solar", buffers: [{ id: "homes", buffer_m: 100 }], leave_out: ["buildings"], as_soft: ["flood-zone-3"] });
  const b2 = [...svc.runs.values()].at(-1).tobler_run.budget;
  const row2 = (id) => [...b2.rows, ...b2.soft].find((x) => x.id === id);
  assert.ok(!row2("buildings"));
  assert.equal(row2("flood-zone-3").kind, "soft");
  assert.ok(row2("homes").ha > row("homes").ha);
  assert.ok(b2.changes.some((c) => /Residential land: 100 m, as you asked \(default 50 m\)/.test(c)));
  assert.ok(head2.your_changes.length === 3);
  // The one input for distances (package A): "keep 80 m from homes" is the homes buffer, and no search changes;
  // "look out to 5 km" means nothing to an area budget, and says so.
  await svc.study(entry, field, { asset_type: "solar", distances: [{ what: "homes", value: 80, unit: "m" }, { what: "all", value: 5, unit: "km" }] });
  const r3 = [...svc.runs.values()].at(-1).tobler_run;
  const b3 = r3.budget;
  assert.equal([...b3.rows, ...b3.soft].find((x) => x.id === "homes").buffer_m, 80);
  assert.equal(r3.checks.find((c) => c.id === "community.homes").reach_km, 0.08, "the homes check looks only as far as its buffer");
  assert.equal(r3.checks.find((c) => c.id === "bio.national-sites")?.reach_km ?? 0, r.checks.find((c) => c.id === "bio.national-sites")?.reach_km ?? 0, "no other reach moved");
  assert.match(r3.reach.changes.map((c) => c.line).join(" "), /Residential land: 80 m, as you asked \(default 50 m\)/);
  assert.match(r3.reach.not_used[0].why, /each deduction's buffer/);
  assert.deepEqual(r3.inputs.distances, [{ what: "homes", value: 80, unit: "m" }, { what: "all", value: 5, unit: "km" }]);
  // A point or a search area is refused politely.
  const pt = await svc.study(entry, { name: "Pin", feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: C } }, origin: { method: "drawn" } }, {});
  assert.match(pt.not_available, /needs an outline/);
  const sa = await svc.study(entry, { name: "Somewhere", feature: field.feature, origin: { method: "words", match: "name_only", anchor: { name: "x" } } }, {});
  assert.match(sa.not_available, /search area/);
});

await test("the developable area: the analyst's rule ids and asset types match the skill's", async () => {
  const rules = budgetRules(parseSkill(read("../skills/developable-area/SKILL.md")));
  assert.deepEqual(rules.deductions.map((d) => d.id).sort(), [...BUDGET_RULE_IDS].sort());
  assert.deepEqual(Object.keys(rules.asset_types).sort(), [...BUDGET_ASSETS].sort());
  for (const d of rules.deductions) for (const c of d.checks) assert.ok(checksCat.checks.some((x) => x.id === c), `${d.id}: no check ${c}`);
  // A general site skips the asset-specific buffers; an unknown asset type is general, and says so.
  const g = resolveDeductions(rules, { asset_type: "spaceport" });
  assert.equal(g.asset_type, "general"); assert.equal(g.asset_assumed, true);
  assert.ok(!g.deductions.some((d) => d.id === "homes"));
  assert.deepEqual(resolveDeductions(rules, { asset_type: "solar", leave_out: ["hedges"] }).unknown, ["hedges"]);
  // A check used only by the budget is left out of a screen's plan.
  const plan = K.planChecks(checksCat, { bbox: [-1.09, 53.89, -1.07, 53.91], countries: ["United Kingdom"], offshore: false }, "local");
  assert.ok(!plan.some((p) => p.check.id === "material.buildings"));
  assert.ok(K.planChecks(checksCat, { bbox: [-1.09, 53.89, -1.07, 53.91], countries: ["United Kingdom"], offshore: false }, "local", { skill: "developable-area" }).some((p) => p.check.id === "material.buildings"));
  assert.ok(classMatches("Flood Zone 3 (rivers)", ["Flood Zone 3"]) && !classMatches("Grade 3a", ["Grade 3"]) && classMatches("Grade 3 (provisional map)", ["Grade 3"]));
});

await test("the sealed screen (26 Nov): one judgement with no tools, then the atlas is searched for the gaps, and layers come in only on a yes", async () => {
  const h = host();
  const p = { id: "p1", name: "Area 1", feature: square, origin: site.origin, status: "accepted", edits: [] };
  h.places = () => [p];
  h.findPlace = (n) => (String(n).toLowerCase() === "area 1" ? p : null);
  let changed = 0;
  h.onRunChanged = () => { changed++; };
  const sealedResult = `Rosebank screened as an offshore oil field.

\`\`\`json
{"decision":"progress with targeted investigation","decision_why":"A SAC in the wider band.",
 "flags":[{"risk":"Special Area of Conservation in the wider band","topic":"biodiversity","severity":"medium","confidence":"medium","why":"Appropriate assessment may be needed","next_step":"Ask the regulator","evidence":["[bio.sac]"]}],
 "checked":[],"data_gaps":["Shipwrecks weren't checked"],
 "look_for":[{"what":"Shipwrecks","words":["wreck"],"topic":"heritage"},{"what":"Nothing useful","words":["zz"],"topic":"bogus"}]}
\`\`\``;
  const model = scriptedModel([final(sealedResult)]);
  const shown = [];
  atlasCalls.length = 0;
  h.screening = createScreening({ host: h, table, skill, callClaude: model, onRun: (rec) => shown.push(rec) });
  const t = createPlaceTools(h);
  // The plan first (1 Dec): held, with what the run would do worked out by the run's own first two stages.
  const plan = await t.exec("screen_site", { place: "Area 1", asset_type: "oil-gas-field", assumed: true });
  assert.equal(plan.held, "plan");
  assert.equal(shown.length, 0, "nothing ran, and nothing was fetched for the plan");
  const out = await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field", assumed: true });
  assert.equal(out.run, "R1");
  // The plan shown is the plan the run followed: the same checks, the same distances, the same gaps.
  const ran = shown[0].tobler_run;
  assert.equal(plan.will.checks, ran.checks.length);
  assert.equal(plan.will.range, ran.reach.range);
  assert.equal(plan.will.furthest_km, ran.reach.furthest_km);
  assert.ok(plan.will.no_data <= ran.checks.filter((c) => c.state === "not_checked").length, "every check with no data here is among the run's not checked");
  assert.equal(plan.will.asset_label, "offshore oil or gas field");
  // One model call, no tools offered, and the brief asks for look_for.
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].tools, undefined);
  assert.equal(model.calls[0].prompt.kind, "screen"); // "no tools" and look_for in its text: tobler-skills (B3)
  assert.doesNotMatch(model.calls[0].messages[0].content, /in tool calls/);
  const r = shown[0].tobler_run;
  assert.equal(r.flags.length, 1);
  assert.equal(r.flags[0].traced > 0, true);
  // look_for is read and cleaned: words of 3+ letters only, unknown topics become context.
  assert.deepEqual(r.look_for, [{ what: "Shipwrecks", words: ["wreck"], topic: "heritage" }]);
  // The analyst fetched nothing: every atlas call before the offer was the run's own checks.
  const finds = atlasCalls.filter(([tool]) => tool === "find_datasets");
  assert.ok(finds.length >= 1, "the offer searched the atlas");
  assert.ok(finds.every(([, a]) => a.bbox && a.limit === 25));
  // The offer: the wreck layer, searched over the site itself, not fetched.
  const item = r.offer.items.find((x) => x.label === "Shipwrecks");
  assert.ok(item, JSON.stringify(r.offer));
  assert.equal(item.dataset.atlas_id, "wreck");
  assert.equal(item.state, "offered");
  // Looked at once before it was offered (2 within 50 km), but nothing kept or added until the yes.
  assert.equal(atlasCalls.filter(([tool, a]) => tool === "fetch_features" && a.id === "wreck").length, 1);
  assert.deepEqual([item.preview.count, item.preview.within_km, item.preview.nearest[0].name], [2, 50, "Troldfos (Possibly)"]);
  assert.ok(!shown[0].features.some((f) => f.properties.role === "added"), "nothing added before a yes");
  // The reply after the run, written in code, offers it and says nothing comes in unasked.
  const reply = finishTurn(h.screening)("screen_site", {}, out);
  assert.match(reply, /\*\*Worldwide wreck locations \(UK Hydrographic Office\)\*\* \(EMODnet Human Activities; CC BY 4\.0\), for shipwrecks/);
  assert.match(reply, /Nothing is added unless you say so/);
  // Follow-ups can see it.
  const g = await t.exec("get_run", { run: "R1" });
  assert.equal(g.offered_after_run.find((x) => x.for === "Shipwrecks").dataset, "Worldwide wreck locations (UK Hydrographic Office)");
  // A yes: fetched out to the run's wider band, kept with its source, on the record; the reply is code's.
  const got = await t.exec("bring_in_layers", { run: "R1", layers: [item.id] });
  // Wide fetches only: a near fetch (site plus 2 km, fault 63) can follow when a wreck is near the site.
  const wideBox = ([w, s, e]) => M.distanceKm([w, s], [e, s]) > 20;
  const fetched = atlasCalls.filter(([tool, a]) => tool === "fetch_features" && a.id === "wreck" && wideBox(a.bbox));
  assert.equal(fetched.length, 2, "the look before the offer, then the fetch on the yes");
  assert.equal(got.added[0].within_km, 50);
  assert.equal(got.added[0].count, 2);
  assert.equal(got.added[0].publisher, "EMODnet Human Activities");
  assert.equal(got.added[0].nearest[0].name, "Troldfos (Possibly)");
  assert.equal(r.added.length, 1);
  assert.equal(item.state, "brought_in");
  // The features travel with the run, marked as added and kept apart from its evidence, with their provenance.
  const extra = shown[0].features.filter((f) => f.properties.role === "added");
  assert.equal(extra.length, 2);
  for (const f of extra) for (const k of ["fid", "dataset", "publisher", "licence", "checked_at", "band"]) assert.ok(f.properties[k], `${k} on ${f.properties.name}`);
  assert.equal(extra[0].properties.offer, item.id);
  assert.ok(!shown[0].features.some((f) => f.properties.role === "evidence" && /Troldfos/i.test(f.properties.name)), "not added to the run's evidence");
  assert.equal(changed, 1);
  const said = finishTurn(h.screening)("bring_in_layers", {}, got);
  assert.match(said, /Brought in for R1:\n- \*\*Worldwide wreck locations/);
  assert.match(said, /2 features within 50 km; nearest Troldfos \(Possibly\), 2 km away/);
  assert.match(said, /decision and flags were made without it\. Explore it on the map; to have it judged, ask me to re-run the screen, which will include it\./);
  // Asking again: nothing left on offer for it.
  const again = await t.exec("bring_in_layers", { run: "R1", layers: [item.id] });
  assert.match(again.not_available, /already been brought in or declined/);
  // A re-run takes what came in as evidence the analyst can cite, listed apart, and doesn't offer it again (Rob, 26 Nov).
  const before = atlasCalls.length;
  await go(t, "screen_site", { place: "Area 1", asset_type: "oil-gas-field", assumed: true });
  const brief = model.calls.at(-1).messages[0].content;
  assert.match(brief, /Brought in by the person after an earlier run[^\n]*\n- Worldwide wreck locations \(UK Hydrographic Office\) \(EMODnet Human Activities\), for shipwrecks: 2 within 50 km; nearest E\d+ Troldfos \(Possibly\) 2 km/);
  const r2 = shown[1].tobler_run;
  assert.equal(r2.brought_in[0].count, 2);
  assert.equal(r2.brought_in[0].atlas_id, "wreck");
  assert.ok(shown[1].features.some((f) => f.properties.role === "evidence" && /Troldfos/i.test(f.properties.name)), "now part of the run's evidence");
  assert.ok(!r2.offer.items.some((x) => x.dataset.atlas_id === "wreck"), "not offered again");
  assert.match(r2.replaces.diff.lines.join(" "), /This analysis also reviewed what you added: Worldwide wreck locations/);
  assert.ok(atlasCalls.slice(before).some(([tool, a]) => tool === "fetch_features" && a.id === "wreck" && a.limit === 500));
});

// Work package R, step 4: a run in stages, each usable on its own from a run prepared by the stages before it.
const stageArgs = (model, extra = {}) => ({ broughtIn: BROUGHT, host: host(), site, asset: chooseAsset(table, { asset_type: "oil-gas-field", offshore: true }), skill, callClaude: model, model: "claude-haiku-5-5", runId: "R1",
  inputs: { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field", asset_assumed: true }, now: () => "2026-11-18T05:00:00Z", ...extra });
// The data tools stamp checked_at from their own clock, so timings and those stamps are set aside.
const noTimes = (rec) => JSON.parse(JSON.stringify(rec, (k, v) => (k === "ms" || k === "checked_at" ? 0 : v)));

await test("stages: opening a run and gathering its checks fetches no layer and asks no model", async () => {
  atlasCalls.length = 0;
  const model = standardScript();
  const run = openRun(stageArgs(model));
  assert.equal(run.reach, undefined);
  assert.equal(run.evidence.length, 0);
  await gatherChecks(run);
  assert.equal(atlasCalls.filter(([t]) => t === "fetch_features").length, 0);
  assert.equal(model.calls.length, 0);
  assert.ok(run.plans.length > 5);
  assert.equal(run.reach, run.reachRec.furthest_km);
  // Only a check with no source here has its answer already (not checked, with the reason); nothing is fetched yet.
  assert.equal(run.results.size, run.plans.filter((p) => K.unsourced(p)).length);
  for (const [, r] of run.results) assert.equal(r.state, "not_checked");
});

await test("stages: only judge asks the model, and the stages in order give the record runScreening gives", async () => {
  const whole = await runScreening(stageArgs(standardScript()));
  const model = standardScript();
  const run = openRun(stageArgs(model));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  assert.equal(model.calls.length, 0);
  assert.ok(run.checkResults.length > 5);
  assert.match(run.baselineLines.join("\n"), /\(must\)/);
  await judge(run);
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].tools, undefined);
  const record = await settleRecord(run);
  assert.deepEqual(noTimes(record), noTimes(whole));
});

// Configuration step 1b (6 Dec): a host whose screen config carries the files applies the site's country practice.
const configHost = async () => {
  const { catalogue, files } = await loadCatalogue(async (p) => JSON.parse(read(`../${p}`)));
  return { ...host(), checks: catalogue, config: buildScreenConfig({ checks: catalogue, assets: table, rules: {}, files }) };
};
await test("stages: a UK site takes UK practice; every reach as before, each with its steps, and the files it used", async () => {
  const sq = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.98], [-3.6, 55.98], [-3.6, 55.97]]] } };
  const args = (h) => stageArgs(standardScript(), { host: h, site: { name: "Linlithgow", feature: sq, origin: { method: "drawn" } }, asset: chooseAsset(table, { asset_type: "solar", offshore: false, countries: ["United Kingdom"] }) });
  const before = openRun(args(host()));
  await gatherChecks(before);
  const run = openRun(args(await configHost()));
  await gatherChecks(run);
  assert.deepEqual(run.plans.map((p) => [p.check.id, p.reach_km, p.sources.length]), before.plans.map((p) => [p.check.id, p.reach_km, p.sources.length]));
  for (const p of run.plans.filter((x) => x.reach_km != null)) {
    assert.equal(p.reach_from, "practice", p.check.id);
    assert.deepEqual(p.reach_steps.slice(0, 2).map((x) => x.from), ["check", "practice"]);
    assert.deepEqual(p.reach_steps[1].countries, ["United Kingdom"]);
  }
  assert.deepEqual(run.configUsed.map((c) => [c.country, c.for.join("+")]).filter(([c]) => c === "uk"), [["uk", "practice+layers"]]);
  assert.equal(before.configUsed.length, 0, "a host built the older way names no files");
});
await test("stages: the record carries config and reach_steps (a site at sea takes no country's practice yet)", async () => {
  const rec = await runScreening(stageArgs(standardScript(), { host: await configHost() }));
  const r = rec.tobler_run;
  assert.ok(r.config.length > 0 && r.config.every((c) => c.for.join() === "layers"), JSON.stringify(r.config));
  assert.ok(r.checks.filter((c) => c.reach_km != null).every((c) => c.reach_steps?.[0]?.from === "check"));
  assert.ok(!r.checks.some((c) => c.reach_from === "practice"));
});

await test("stages: judge is one seam; another judgement on the same traced checks changes the flags and nothing measured", async () => {
  const run = openRun(stageArgs(standardScript()));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  const checksBefore = JSON.stringify(run.checkResults), evidenceBefore = run.evidence.length;
  const quiet = scriptedModel([final('Nothing to raise.\n```json\n{"flags":[],"data_gaps":[],"checked":[]}\n```')]);
  await judge(Object.assign(run, { callClaude: quiet }));
  assert.equal(quiet.calls.length, 1);
  const record = await settleRecord(run);
  assert.equal(record.tobler_run.flags.length, 0);
  assert.equal(JSON.stringify(record.tobler_run.checks), checksBefore);
  assert.equal(record.features.filter((f) => f.properties.role === "evidence").length, evidenceBefore);
});

await test("one layer read by two checks: each fetch keeps only what its checks want, named by their own field (tidy, 6 Dec)", async () => {
  // SEPA's authorisations: industrial sites named by description; septic tank registrations named by address in the
  // description and by what they are in the activity. Before the fix the water ones came back with the industrial
  // check's fetch, by address, and went into the evidence although no check counted them.
  const pt = (km, props) => ({ type: "Feature", properties: props, geometry: { type: "Point", coordinates: east(km) } });
  const SEPA = [
    pt(-1, { authorisation_description: "Distillery, Example Road", regulatory_area: "Industrial Activities", authorisation_activity: "Distilling", authorisation_no: "PPC/1" }),
    pt(-2, { authorisation_description: "Rose Cottage, Ardross, IV17 0YE", regulatory_area: "Water", authorisation_activity: "Sewage (Private) Primary", authorisation_no: "CAR/R/1" }),
    pt(-3, { authorisation_description: "Mill Farm, Ardross, IV17 0YF", regulatory_area: "Water", authorisation_activity: "Abstraction Hydropower", authorisation_no: "CAR/L/2" }),
  ];
  const calls = [];
  const sepaAtlas = async (tool, args) => {
    if (tool === "fetch_features") calls.push(args.id);
    if (tool === "fetch_features" && args.id === "sepa") return { returned: SEPA.length, features: SEPA };
    return atlas(tool, args);
  };
  const rec = { title: "Granted authorisations (test)", publisher: "SEPA", licence: "Open Government Licence v3.0", as_of: "2026-12-06" };
  const mk = (id, src) => ({ id, topic: "water", label: id, answer: "count_by_band", reach_km: { local: 10, regional: 10, global: 10 }, applies: { setting: "any" }, must: false, sources: [{ region: "World", where: [-180, -90, 180, 90], atlas_id: "sepa", record: rec, code_field: "authorisation_no", ...src }] });
  const cat = { ...checksCat, checks: [
    mk("t.industrial", { name_field: "authorisation_description", filter: { field: "regulatory_area", values: ["Industrial Activities"] } }),
    mk("t.sewage", { name_field: "authorisation_activity", filter: { field: "regulatory_area", values: ["Water"] }, name_filter: { include: "sewage" } }),
    mk("t.other-water", { name_field: "authorisation_activity", filter: { field: "regulatory_area", values: ["Water"] }, name_filter: { exclude: "sewage" } }),
  ] };
  const run = openRun(stageArgs(standardScript(), { broughtIn: [], host: { ...host(), atlas: sepaAtlas, checks: cat } }));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  const names = run.evidence.filter((f) => f.properties.dataset === rec.title).map((f) => f.properties.name).sort();
  assert.deepEqual(names, ["Abstraction Hydropower", "Distillery, Example Road", "Sewage (Private) Primary"]);
  assert.ok(!JSON.stringify(run.evidence).includes("Rose Cottage"), "no home address anywhere in the evidence");
  const count = (id) => run.checkResults.find((r) => r.id === id)?.count;
  assert.deepEqual([count("t.industrial"), count("t.sewage"), count("t.other-water")], [1, 1, 1]);
  // Two fetches of the layer (one per name field), not three: the two water checks share theirs.
  assert.equal(new Set(run.layers.map((l) => l.key)).size, 2);
  assert.deepEqual(K.passes({ filter: { field: "regulatory_area", values: ["Water"] } }, { extra: { regulatory_area: "Water" } }), true);
});

await test("SEPA's water records with no activity are named by the layer's words, never guessed; same-named records each count (tidy 1a)", async () => {
  const pt = (km, props) => ({ type: "Feature", properties: { regulatory_area: "Water", category: "Registration", authorisation_holder: "Mr A Person", ...props }, geometry: { type: "Point", coordinates: east(km) } });
  const SEPA = [
    pt(-1, { authorisation_description: "Rose Cottage, Ardross, IV17 0YE", authorisation_activity: "Sewage (Private) Primary", authorisation_no: "CAR/R/1" }),
    pt(-1.1, { authorisation_description: "Ivy Cottage, Ardross, IV17 0YE", authorisation_activity: "Sewage (Private) Primary", authorisation_no: "CAR/R/2" }),
    pt(-2, { authorisation_description: "Mill Farm, Ardross, IV17 0YF", authorisation_activity: null, authorisation_no: "CAR/R/3" }),
  ];
  const sepaAtlas = async (tool, args) => (tool === "fetch_features" && args.id === "sepa" ? { returned: SEPA.length, features: SEPA } : atlas(tool, args));
  const rec = { title: "Granted authorisations (test)", publisher: "SEPA", licence: "Open Government Licence v3.0", as_of: "2026-12-07" };
  const mk = (id, nf) => ({ id, topic: "water", label: id, answer: "count_by_band", reach_km: { local: 10, regional: 10, global: 10 }, applies: { setting: "any" }, must: false,
    sources: [{ region: "World", where: [-180, -90, 180, 90], atlas_id: "sepa", record: rec, code_field: "authorisation_no", name_field: "authorisation_activity",
      name_missing: "Water authorisation (activity not stated)", filter: { field: "regulatory_area", values: ["Water"] }, name_filter: nf }] });
  const cat = { ...checksCat, checks: [mk("t.sewage", { include: "sewage" }), mk("t.other-water", { exclude: "sewage" })] };
  const run = openRun(stageArgs(standardScript(), { broughtIn: [], host: { ...host(), atlas: sepaAtlas, checks: cat } }));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  const names = run.evidence.filter((f) => f.properties.dataset === rec.title).map((f) => f.properties.name).sort();
  assert.deepEqual(names, ["Sewage (Private) Primary", "Sewage (Private) Primary", "Water authorisation (activity not stated)"]);
  const text = JSON.stringify(run.evidence);
  for (const w of ["Cottage", "Mill Farm", "Mr A Person"]) assert.ok(!text.includes(w), `${w} isn't in the evidence`);
  const count = (id) => run.checkResults.find((r) => r.id === id)?.count;
  assert.deepEqual([count("t.sewage"), count("t.other-water")], [2, 1], "two septic tanks 100 m apart with one name are two records");
});

await test("the entity, step 2, end to end: every counted feature has an evidence id, and two same-named points a metre apart keep their own (Fable)", async () => {
  // Two septic tanks with one activity name, a metre apart, so the same distance to 3 dp: two evidence rows since tidy
  // 1a (position in the key), but the card's list joined by title, name and distance gave both the second row's id.
  const at = (km, dLat, no) => ({ type: "Feature", properties: { regulatory_area: "Water", authorisation_activity: "Sewage (Private) Primary", authorisation_no: no },
    geometry: { type: "Point", coordinates: [east(km)[0], east(km)[1] + dLat] } });
  const SEPA = [at(-1, 0, "CAR/R/1"), at(-1, 0.00001, "CAR/R/2")];
  const sepaAtlas = async (tool, args) => (tool === "fetch_features" && args.id === "sepa" ? { returned: SEPA.length, features: SEPA } : atlas(tool, args));
  const rec = { title: "Granted authorisations (test)", publisher: "SEPA", licence: "Open Government Licence v3.0", as_of: "2026-12-07" };
  const cat = { ...checksCat, checks: [{ id: "t.sewage", topic: "water", label: "t.sewage", answer: "count_by_band", reach_km: { local: 10, regional: 10, global: 10 }, applies: { setting: "any" }, must: false,
    sources: [{ region: "World", where: [-180, -90, 180, 90], atlas_id: "sepa", record: rec, code_field: "authorisation_no", name_field: "authorisation_activity" }] }] };
  const run = openRun(stageArgs(standardScript(), { broughtIn: [], host: { ...host(), atlas: sepaAtlas, checks: cat } }));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  for (const [, a] of run.layerAnswers) for (const f of a.features || []) assert.ok(run.idFid.get(f.cid), `${f.name} (${f.cid}) has no evidence id`);
  const r = run.checkResults.find((x) => x.id === "t.sewage");
  assert.equal(r.count, 2);
  const fids = r.features.map((f) => f.fid);
  assert.equal(new Set(fids).size, 2, `two tanks, two map ids: ${fids.join(", ")}`);  assert.ok(!JSON.stringify(run.checkResults).includes('"cid"'), "the candidate id is a join, not part of the record");
});

// The evidence ids a check counted, from its members' candidate and OSM ids (featsOf's reading, gone in step 6).
const countedFids = (run, id) => [...new Set(run.results.get(id).members.flatMap((m) => [m, ...(m.part_refs || [])]).map((x) => run.idFid.get(x.cid) || run.idFid.get(`osm:${x.osm_key}`)).filter(Boolean))];
await test("the entity, step 2: a check's features join the evidence by candidate id, never by dataset title (fault 11's shape)", () => {
  // Two layers with one title ("Listed Buildings": England's and Wales's), each with its own check. Before, each
  // check's nearest names were every evidence row with that title, the other nation's too.
  const ev = (fid, name, d, dataset) => ({ type: "Feature", geometry: null, properties: { role: "evidence", fid, name, distance_km: d, dataset } });
  const evidence = [ev("E1", "Old Mill", 0.4, "Listed Buildings"), ev("E2", "Kirk", 0.9, "Listed Buildings"), ev("E3", "Tower", 1.2, "Listed Buildings")];
  const idFid = new Map([["C1", "E1"], ["C2", "E2"], ["C3", "E3"], ["C4", "E1"]]);
  const plan = (id, title) => ({ check: { id, topic: "heritage", label: id, answer: "count_by_band", must: false }, reach_km: 2, sources: [{ atlas_id: id, title, region: id, role: "primary" }] });
  const pe = plan("heritage.england", "Listed Buildings"), pw = plan("heritage.wales", "Listed Buildings");
  const ans = (features) => ({ features, meta: { dataset: "Listed Buildings", completeness: "complete" } });
  const layerAnswers = new Map([
    ["heritage.england|", ans([{ cid: "C1", part: "atlas:heritage.england|ID=1", name: "Old Mill", distance_km: 0.4 }, { cid: "C4", part: "atlas:heritage.england|ID=1", name: "Old Mill", distance_km: 0.4 }, { cid: "C2", name: "Kirk", distance_km: 0.9 }])],
    ["heritage.wales|", ans([{ cid: "C3", name: "Tower", distance_km: 1.2 }])],
  ]);
  const run = { host: {}, fp: { feature: { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] } } }, inputs: {}, config: {}, layerPlans: [pe, pw], layerAnswers,
    mergeShapes: false, edges: undefined, results: new Map(), evidence, checked: [], searchArea: false, idFid };
  answerLayerChecks(run);
  assert.deepEqual(countedFids(run, "heritage.england"), ["E1", "E2"], "England's own, once each (C1 and C4 are one evidence row)");
  assert.deepEqual(countedFids(run, "heritage.wales"), ["E3"]);
  // Parity: every feature a check counted resolves to an evidence id (fault 64's join).
  for (const [, a] of layerAnswers) for (const f of a.features) assert.ok(idFid.has(f.cid), f.cid);
});


await test("the entity, step 3, end to end: two parcels of one site with their own publisher ids are two map pins and still one count", async () => {
  // Before, the evidence key was title, name and distance: two parcels both on the site were one pin.
  const parcel = (bearing, id) => ({ ...G.squareAround(M.destination(FIELD, 1, bearing), 0.04, 0), properties: { OBJECTID: id, NAME: "Moss of Test" } });
  const PARCELS = [parcel(90, 1), parcel(270, 2)];
  const sssiAtlas = async (tool, args) => (tool === "fetch_features" && args.id === "sssi" ? { returned: PARCELS.length, features: PARCELS } : atlas(tool, args));
  const rec = { title: "SSSIs (test)", publisher: "NatureScot", licence: "Open Government Licence v3.0", as_of: "2026-12-08" };
  const cat = { ...checksCat, checks: [{ id: "t.sssi", topic: "biodiversity", label: "t.sssi", answer: "count_by_band", reach_km: { local: 10, regional: 10, global: 10 }, applies: { setting: "any" }, must: false,
    sources: [{ region: "World", where: [-180, -90, 180, 90], atlas_id: "sssi", record: rec, name_field: "NAME" }] }] };
  const run = openRun(stageArgs(standardScript(), { broughtIn: [], host: { ...host(), atlas: sssiAtlas, checks: cat } }));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  const rows = run.evidence.filter((f) => f.properties.dataset === rec.title);
  assert.equal(rows.length, 2, "two parcels, two evidence rows");
  const r = run.checkResults.find((x) => x.id === "t.sssi");
  // Step 5: one name, no code, about 2 km apart and not touching: no identity, no merge (rule 4). Before, "the same
  // name within 0.5 km of distance from the site" made them one.
  assert.equal(r.count, 2, "two parcels apart with no code are two (identity rule 4)");
  for (const [, a] of run.layerAnswers) for (const f of a.features || []) assert.ok(run.idFid.get(f.cid), `${f.name} (${f.cid}) has no evidence id`);
});

await test("the entity, step 3: evidence is keyed by the feature itself (publisher id, OSM id), else by title, name and distance", () => {
  const src = { id: "atlas", atlas_id: "L1", title: "Layer", publisher: "P", licence: "OGL" };
  assert.equal(evidenceKey({ source: src, fid: { field: "OBJECTID", value: 7 } }), "atlas:L1|OBJECTID=7");
  assert.equal(evidenceKey({ source: src, fid: { field: "OBJECTID", value: 0 } }), "atlas:L1|OBJECTID=0", "an id of 0 is an id");
  assert.equal(evidenceKey({ source: src }), null, "no publisher id: the old key");
  assert.equal(evidenceKey({ source: { id: "trusted", title: "T" }, fid: { field: "fid", value: 1 } }), null, "a trusted service keeps the old key");
  assert.equal(evidenceKey({ osm: "way/12" }), "osm:way/12");
  const run = openRun(stageArgs(standardScript(), { broughtIn: [] }));
  const pt = (km) => ({ type: "Point", coordinates: east(km) });
  const sq = G.squareAround(FIELD, 0.04, 0).geometry;
  // One atlas feature fetched twice (the analyst's call at another reach, so another distance): one row, both ids.
  run.capture([{ id: "C1", name: "Moss", geometry: sq, distance_km: 0, source: src, fid: { field: "OBJECTID", value: 7 } }]);
  run.capture([{ id: "C2", name: "Moss SSSI", geometry: sq, distance_km: 0.004, source: src, fid: { field: "OBJECTID", value: 7 } }]);
  // Two unnamed OSM ponds at one distance: two rows.
  run.capture([{ name: "Reservoir", geometry: pt(1), distance_km: 1, osm: "way/1", source: { title: "OSM" } }, { name: "Reservoir", geometry: { type: "Polygon", coordinates: [[east(1), east(1.01), east(1.02), east(1)]] }, distance_km: 1, osm: "way/2", source: { title: "OSM" } }]);
  // A feature with no id of its own, twice: one row (the old key).
  run.capture([{ name: "Wreck", geometry: pt(2), distance_km: 2, source: { title: "Wrecks" } }, { name: "Wreck", geometry: pt(2), distance_km: 2, source: { title: "Wrecks" } }]);
  const by = (ds) => run.evidence.filter((f) => f.properties.dataset === ds);
  assert.equal(by("Layer").length, 1);
  assert.equal(by("Layer")[0].properties.name, "Moss", "the first name captured");
  assert.equal(run.idFid.get("C1"), run.idFid.get("C2"));
  assert.equal(by("OSM").length, 2, "two ponds, two pins");
  assert.notEqual(run.idFid.get("osm:way/1"), run.idFid.get("osm:way/2"));
  assert.equal(by("Wrecks").length, 1);
});

await test("the entity, step 3: OpenStreetMap features join the evidence by OSM id, never by title", () => {
  const ev = (fid, name, d, dataset) => ({ type: "Feature", geometry: null, properties: { role: "evidence", fid, name, distance_km: d, dataset } });
  const evidence = [ev("E1", "Reservoir", 1, "OpenStreetMap: water"), ev("E2", "Reservoir", 1, "OpenStreetMap: water"), ev("E3", "Loch", 2, "OpenStreetMap: water")];
  const idFid = new Map([["osm:water|way/1", "E1"], ["osm:water|way/2", "E2"], ["osm:water|way/3", "E3"]]);
  const plan = { check: { id: "t.water", topic: "water", label: "t.water", answer: "count_by_band", must: false }, reach_km: 1.5, sources: [{ osm: "water", region: "World", role: "primary" }] };
  const layerAnswers = new Map([["osm:water", { features: [{ osm: "way/1", osm_key: "water|way/1", name: "Reservoir", unnamed: true, distance_km: 1 }, { osm: "way/2", osm_key: "water|way/2", name: "Reservoir", unnamed: true, distance_km: 1 }], meta: { dataset: "OpenStreetMap: water", completeness: "complete" } }]]);
  const run = { host: {}, fp: { feature: { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] } } }, inputs: {}, config: {}, layerPlans: [plan], layerAnswers,
    mergeShapes: false, edges: undefined, results: new Map(), evidence, checked: [], searchArea: false, idFid };
  answerLayerChecks(run);
  assert.deepEqual(countedFids(run, "t.water"), ["E1", "E2"], "its own two ponds, not the loch beyond its reach that shares the title");
});


await test("the entity, step 3: a publisher id on two features in different places is set aside, and a feature fetched twice reads the same whichever answer came first (Fable)", () => {
  const src = { id: "atlas", atlas_id: "L2", title: "Layer two", publisher: "P", licence: "OGL" };
  const sqAt = (km) => G.squareAround(east(km), 0.01, 0).geometry;
  // A stale id column: FID 0 on two parcels 3 km apart. Two rows, and the layer's ids aren't trusted after that.
  const a = openRun(stageArgs(standardScript(), { broughtIn: [] }));
  a.capture([{ id: "C1", name: "Parcel", geometry: sqAt(1), distance_km: 1, source: src, fid: { field: "FID", value: 0 } }, { id: "C2", name: "Parcel", geometry: sqAt(4), distance_km: 4, source: src, fid: { field: "FID", value: 0 } }]);
  assert.equal(a.evidence.length, 2, "one id, two places: two rows, not a lost pin");
  assert.notEqual(a.idFid.get("C1"), a.idFid.get("C2"));
  // One feature under two names (two name fields), the answers in either order: the same row.
  const sq = sqAt(1);
  const one = { source: { ...src, atlas_id: "L3" }, fid: { field: "OBJECTID", value: 9 }, geometry: sq };
  const rows = [[{ ...one, id: "C1", name: "Zed", distance_km: 1.2 }, { ...one, id: "C2", name: "Alpha", distance_km: 1.2 }], [{ ...one, id: "C1", name: "Alpha", distance_km: 1.2 }, { ...one, id: "C2", name: "Zed", distance_km: 1.2 }]]
    .map((order) => { const r = openRun(stageArgs(standardScript(), { broughtIn: [] })); for (const c of order) r.capture([c]); return r.evidence.map((f) => [f.properties.fid, f.properties.name, f.properties.distance_km]); });
  assert.deepEqual(rows[0], rows[1]);
  assert.deepEqual(rows[0], [["E1", "Alpha", 1.2]]);
  // The nearer copy wins while the checks are fetched; after them (the analyst's calls) the row stands.
  const b = openRun(stageArgs(standardScript(), { broughtIn: [] }));
  b.capture([{ ...one, id: "C1", name: "Moss", distance_km: 1.25 }]);
  b.capture([{ ...one, id: "C2", name: "Moss", distance_km: 1.2 }]);
  assert.equal(b.evidence[0].properties.distance_km, 1.2);
  b.checksSettled = true;
  b.capture([{ ...one, id: "C3", name: "Moss", distance_km: 1.1 }]);
  assert.equal(b.evidence[0].properties.distance_km, 1.2);
  assert.equal(b.idFid.get("C3"), "E1");
});


await test("the entity, step 3: re-assess sends rows the model would read as one line once, at the nearest, with how many (the record keeps every row)", () => {
  const e = (ref, d, name = "Class 3", band = "on site") => ({ ref, name, type: "", theme: "ground", distance_km: d, band, dataset: "Radon (test)", publisher: "UKHSA", licence: "OGL", checked: "2026-12-08" });
  const out = sameLines([e("E1", 0), e("E2", 0), e("E3", 0), e("E4", 0, "Class 4"), e("E5", 1.2, "Class 3", "1–2 km")]);
  assert.deepEqual(out.map((x) => [x.ref, x.name, x.rows || 1]), [["E1", "Class 3", 3], ["E4", "Class 4", 1], ["E5", "Class 3", 1]]);
});


await test("the entity, step 3, after Fable's review: the analyst's OSM finds keep their own rows; a set-aside layer still meets its rows; a real name beats a stand-in; a coarser copy is the same feature", () => {
  const pt = (km) => ({ type: "Point", coordinates: east(km) });
  // 1. find_features_near's OSM candidates carry { type, id }: two farms 20 m apart are two rows, keyed by type and id.
  const a = openRun(stageArgs(standardScript(), { broughtIn: [] }));
  a.capture([{ id: "C1", name: "Farm A", type: "farm", geometry: pt(1), distance_km: 1, osm: { type: "way", id: 1 }, source: { title: "OpenStreetMap (Overpass)" } },
    { id: "C2", name: "Farm B", type: "farm", geometry: pt(1.02), distance_km: 1.02, osm: { type: "way", id: 2 }, source: { title: "OpenStreetMap (Overpass)" } }]);
  assert.equal(a.evidence.length, 2);
  assert.ok(![...a.idFid.keys()].some((k) => /object/.test(k)), [...a.idFid.keys()].join(", "));
  assert.ok(a.idFid.has("osm:farm|way/2"));
  // 2. FID 5 held; the guard fires on FID 0; FID 5 again at the same distance is still one row.
  const src = { id: "atlas", atlas_id: "L9", title: "Layer nine", publisher: "P", licence: "OGL" };
  const sqAt = (km) => G.squareAround(east(km), 0.01, 0).geometry;
  const b = openRun(stageArgs(standardScript(), { broughtIn: [] }));
  b.capture([{ id: "C1", name: "Five", geometry: sqAt(2), distance_km: 2, source: src, fid: { field: "FID", value: 5 } },
    { id: "C2", name: "Zero", geometry: sqAt(1), distance_km: 1, source: src, fid: { field: "FID", value: 0 } }, { id: "C3", name: "Zero", geometry: sqAt(6), distance_km: 6, source: src, fid: { field: "FID", value: 0 } }]);
  assert.ok(b.idsSetAside.has("L9"));
  b.capture([{ id: "C4", name: "Five", geometry: sqAt(2), distance_km: 2, source: src, fid: { field: "FID", value: 5 } }]);
  assert.equal(b.evidence.length, 3, "Five, Zero, Zero: no second Five");
  assert.equal(b.idFid.get("C4"), b.idFid.get("C1"));
  // 3. A copy with no name (the type stands in) never replaces a named one, in either order.
  const one = { source: { ...src, atlas_id: "L10" }, fid: { field: "OBJECTID", value: 3 }, geometry: sqAt(1), type: "SSSI", distance_km: 1 };
  for (const order of [[{ ...one, id: "C1", name: "Moss of Test" }, { ...one, id: "C2", name: "" }], [{ ...one, id: "C1", name: "" }, { ...one, id: "C2", name: "Moss of Test" }]]) {
    const r = openRun(stageArgs(standardScript(), { broughtIn: [] }));
    for (const c of order) r.capture([c]);
    assert.deepEqual(r.evidence.map((f) => f.properties.name), ["Moss of Test"]);
  }
  // 4. The same feature shifted by a coarse wide fetch's simplification (about 150 m) is one row, and the layer is trusted.
  const c = openRun(stageArgs(standardScript(), { broughtIn: [] }));
  const shifted = { type: "Polygon", coordinates: sqAt(1).coordinates.map((ring) => ring.map(([x, y]) => [x, y + 0.00135])) };
  c.capture([{ id: "C1", name: "Moss", geometry: sqAt(1), distance_km: 1, source: src, fid: { field: "OBJECTID", value: 8 } }]);
  c.capture([{ id: "C2", name: "Moss", geometry: shifted, distance_km: 1.05, source: src, fid: { field: "OBJECTID", value: 8 } }]);
  assert.equal(c.evidence.length, 1);
  assert.ok(!c.idsSetAside.has("L9"));
});

await test("the entity, step 3: re-assess lines keep the nearest ref whatever order the rows come in", () => {
  const e = (ref, d) => ({ ref, name: "Class 3", type: "", theme: "ground", distance_km: d, band: "on site", dataset: "Radon (test)", publisher: "UKHSA", licence: "OGL", checked: "2026-12-08" });
  assert.deepEqual(sameLines([e("E2", 0.3), e("E1", 0), e("E3", 0.1)]).map((x) => [x.ref, x.rows]), [["E1", 3]]);
});

await test("the entity, step 4: every answer has a query id; evidence rows say every answer that held them; a check's features carry an entity id", async () => {
  // Two parcels of one site, read by two checks by different name fields: two answers (one per name field), one row
  // per parcel holding both queries, and each check's one feature standing for both parcels.
  const parcel = (bearing, id) => ({ ...G.squareAround(M.destination(FIELD, 1, bearing), 0.04, 0), properties: { OBJECTID: id, NAME: "Moss of Test", CODE: "SSSI 9" } });
  const PARCELS = [parcel(90, 2), parcel(270, 1)];
  const sssiAtlas = async (tool, args) => (tool === "fetch_features" && args.id === "sssi" ? { returned: PARCELS.length, features: PARCELS } : atlas(tool, args));
  const rec = { title: "SSSIs (test)", publisher: "NatureScot", licence: "Open Government Licence v3.0", as_of: "2026-12-08" };
  const chk = (id, nf) => ({ id, topic: "biodiversity", label: id, answer: "count_by_band", reach_km: { local: 10, regional: 10, global: 10 }, applies: { setting: "any" }, must: false,
    // The code joins the two parcels (identity rule 1, step 5); before step 5 the shared name did.
    sources: [{ region: "World", where: [-180, -90, 180, 90], atlas_id: "sssi", record: rec, name_field: nf, code_field: "CODE" }] });
  const cat = { ...checksCat, checks: [chk("t.a", "NAME"), chk("t.b", "CODE")] };
  const model = standardScript();
  const run = openRun(stageArgs(model, { broughtIn: [], host: { ...host(), atlas: sssiAtlas, checks: cat } }));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  assert.deepEqual([...run.layerAnswers.values()].map((a) => a.query).sort(), ["q:sssi|CODE", "q:sssi|NAME"]);
  const rows = run.evidence.filter((f) => f.properties.dataset === rec.title);
  assert.equal(rows.length, 2, "two parcels, two rows (step 3)");
  for (const f of rows) assert.deepEqual([...f.properties.queries].sort(), ["q:sssi|CODE", "q:sssi|NAME"], "each row says both answers held it");
  for (const id of ["t.a", "t.b"]) {
    const r = run.checkResults.find((x) => x.id === id);
    assert.equal(r.sources[0].query, id === "t.a" ? "q:sssi|NAME" : "q:sssi|CODE");
    assert.equal(r.count, 1, "the count doesn't move");
    assert.equal(r.features.length, 1);
    assert.match(r.features[0].entity, /^e:atlas:sssi\|OBJECTID=1$/, "the lowest part key, whichever parcel is nearer, and no check in it");
  }
  // Ids are written, never read by the model: nothing it sees holds q: or e:.
  const seen = JSON.stringify([run.baselineLines, run.checked.map(run.summarise)]);
  assert.ok(!/\bq:|\be:atlas|\be:osm/.test(seen), "no query or entity id in what the analyst reads");
  await judge(run);
  assert.ok(!/\bq:(sssi|an|osm|in|sea|boundaries)|\be:(atlas|osm)/.test(JSON.stringify(model.calls)), "no query or entity id in any model call");
  const record = await settleRecord(run);
  assert.ok(record.tobler_run.checked.filter((c) => c.dataset === rec.title).every((c) => /^q:sssi\|/.test(c.query)), "checked rows keep their query");
});

await test("the entity, step 5: one site in three parcels: one count, three pins, one analyst line, every part a fid, a flag citing parts cites it once", async () => {
  const parcel = (bearing, id) => ({ ...G.squareAround(M.destination(FIELD, 1, bearing), 0.04, 0), properties: { OBJECTID: id, NAME: "Moss of Test", CODE: "S9" } });
  const PARCELS = [parcel(90, 1), parcel(180, 2), parcel(270, 3)];
  const sssiAtlas = async (tool, args) => (tool === "fetch_features" && args.id === "sssi" ? { returned: PARCELS.length, features: PARCELS } : atlas(tool, args));
  const rec = { title: "SSSIs (test)", publisher: "NatureScot", licence: "Open Government Licence v3.0", as_of: "2026-12-08" };
  const chk = (id) => ({ id, topic: "biodiversity", label: id, answer: "count_by_band", reach_km: { local: 10, regional: 10, global: 10 }, applies: { setting: "any" }, must: false,
    sources: [{ region: "World", where: [-180, -90, 180, 90], atlas_id: "sssi", record: rec, name_field: "NAME", code_field: "CODE" }] });
  const cat = { ...checksCat, checks: [chk("t.s"), chk("t.t")] };
  const run = openRun(stageArgs(standardScript(), { broughtIn: [], host: { ...host(), atlas: sssiAtlas, checks: cat } }));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  const rows = run.evidence.filter((f) => f.properties.dataset === rec.title);
  assert.equal(rows.length, 3, "three pins");
  const r = run.checkResults.find((x) => x.id === "t.s");
  assert.equal(r.count, 1);
  const f = r.features[0];
  assert.equal(f.part_fids.length, 2);
  assert.deepEqual([f.fid, ...f.part_fids].sort(), rows.map((x) => x.properties.fid).sort(), "every part resolves to an evidence row (fault 64)");
  assert.equal(f.more_parts, 2);
  // One feature read by two checks is in both checks' entities; the rows say so.
  assert.equal(run.checkResults.find((x) => x.id === "t.t").features[0].entity, f.entity);
  for (const x of rows) assert.deepEqual(x.properties.entities, [f.entity]);
  const line = run.baselineLines.find((l) => l.startsWith("- [t.s]"));
  assert.equal((line.match(/Moss of Test/g) || []).length, 1, line);
  assert.match(line, /one site in 3 parts; this is the nearest/);
  const { flags } = traceResult([{ risk: "SSSI", theme: "biodiversity", evidence: rows.map((x) => x.properties.fid) }], run.evidence, { bands: (await import("../js/reach.js")).LADDER }, { checks: run.checkResults });
  assert.deepEqual(flags[0].evidence.map((e) => e.fid), [f.fid]);
  // The run card's and a link's line count: one line for the three rows.
  const { lineKey } = await import("../js/lines.js");
  assert.equal(new Set(rows.map((x) => lineKey(x.properties))).size, 1);
});

await test("the entity, step 4: fromSources keeps the parts a feature absorbs, whichever copy it keeps", async () => {
  const { entityOf } = await import("../js/run/ids.js");
  const plan = { check: { id: "t.k", topic: "biodiversity", label: "t.k", answer: "count_by_band", must: false }, reach_km: 5, sources: [] };
  // One id scheme on both layers: a code joins two layers only then (identity rule 2, step 5).
  const a = (id, features, scheme = "s") => ({ source: { atlas_id: id, region: id, code_field: "CODE", ...(scheme ? { id_scheme: scheme } : {}) }, features, meta: { dataset: id, completeness: "complete" }, query: `q:${id}|` });
  // parts: 2 is js/relation.js's count of pieces, which a feature already carries; the keys mustn't overwrite it (the
  // first gate of step 4 crashed on it).
  const f = (part, d) => ({ part, name: "Moss", distance_km: d, extra: { CODE: "S1" }, relation: "outside", parts: 2 });
  // The nearer copy second: kept[i] is replaced (before step 4 the absorbed copy was thrown away).
  const near2 = K.fromSources(plan, [a("A", [f("atlas:A|ID=1", 2)]), a("B", [f("atlas:B|ID=9", 1)])]);
  assert.deepEqual(near2.members[0].part_keys.sort(), ["atlas:A|ID=1", "atlas:B|ID=9"]);
  assert.equal(K.fromSources(plan, [a("A", [f("atlas:A|ID=1", 2)], null), a("B", [f("atlas:B|ID=9", 1)], null)]).count, 2, "no scheme: one code in two layers is two things (step 5)");
  assert.equal(near2.members[0].parts, 2, "the relation's count of pieces is untouched");
  assert.deepEqual(near2.sources.map((x) => x.query), ["q:A|", "q:B|"]);
  // The nearer copy first: kept[i] stays, and still keeps the other's part.
  const near1 = K.fromSources(plan, [a("A", [f("atlas:A|ID=1", 1)]), a("B", [f("atlas:B|ID=9", 2)])]);
  assert.deepEqual(near1.members[0].part_keys.sort(), ["atlas:A|ID=1", "atlas:B|ID=9"]);
  assert.equal(near1.members[0].parts, 2);
  // A class check's members carry the count too, and get no entity.
  assert.equal(entityOf(2), null);
});

await test("the entity, step 4: an entity id is its lowest part, without a layer whose ids were set aside; none from nothing", async () => {
  const { entityOf } = await import("../js/run/ids.js");
  assert.equal(entityOf(["osm:water|way/2", "atlas:B|ID=9", "atlas:A|ID=1"]), "e:atlas:A|ID=1");
  assert.equal(entityOf(["atlas:A|ID=1", "atlas:B|ID=9"], new Set(["A"])), "e:atlas:B|ID=9");
  assert.equal(entityOf(["atlas:A|ID=1"], new Set(["A"])), null);
  assert.equal(entityOf([]), null);
  assert.equal(entityOf(undefined), null);
});

await test("the entity, step 4: two layers with one title (England's and Wales's) keep their own nearest in what the analyst reads", async () => {
  const pt = (km, name, id) => ({ type: "Feature", properties: { OBJECTID: id, NAME: name }, geometry: { type: "Point", coordinates: east(km) } });
  const ENG = [pt(-4.5, "Old Mill", 1)], WAL = [pt(-3, "Tower", 1)];
  const twoAtlas = async (tool, args) => (tool === "fetch_features" && args.id === "eng" ? { returned: 1, features: ENG } : tool === "fetch_features" && args.id === "wal" ? { returned: 1, features: WAL } : atlas(tool, args));
  const rec = (publisher) => ({ title: "Listed Buildings", publisher, licence: "Open Government Licence v3.0", as_of: "2026-12-08" });
  const chk = (id, atlas_id, publisher) => ({ id, topic: "heritage", label: id, answer: "count_by_band", reach_km: { local: 10, regional: 10, global: 10 }, applies: { setting: "any" }, must: false,
    sources: [{ region: "World", where: [-180, -90, 180, 90], atlas_id, record: rec(publisher), name_field: "NAME" }] });
  const cat = { ...checksCat, checks: [chk("t.eng", "eng", "Historic England"), chk("t.wal", "wal", "Cadw")] };
  const run = openRun(stageArgs(standardScript(), { broughtIn: [], host: { ...host(), atlas: twoAtlas, checks: cat } }));
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  assert.deepEqual(run.checkResults.find((c) => c.id === "t.eng").features.map((f) => f.name), ["Old Mill"]);
  assert.deepEqual(run.checkResults.find((c) => c.id === "t.wal").features.map((f) => f.name), ["Tower"]);
  const line = (id) => run.baselineLines.find((l) => l.startsWith(`- [${id}]`));
  assert.match(line("t.eng"), /Old Mill/); assert.doesNotMatch(line("t.eng"), /Tower/);
  assert.match(line("t.wal"), /Tower/); assert.doesNotMatch(line("t.wal"), /Old Mill/);
  // The repair prompt's lines: one per answer, each with its own nearest (summarise read every row with the title).
  const lines = run.checked.filter((c) => c.dataset === "Listed Buildings").map(run.summarise);
  assert.equal(lines.length, 2);
  for (const l of lines) assert.equal((l.match(/Old Mill|Tower/g) || []).length, 1, l);
});

await test("the entity, step 6: an OpenStreetMap stream in three ways is one entity, three evidence rows, one analyst line; a flag on any way is the whole stream", async () => {
  const C = [-2.91, 53.31]; // its own site: Overpass answers are cached by query
  const field = { id: "s6", name: "Stream field", feature: G.squareAround(C, 0.3, 0), origin: { method: "drawn" }, status: "accepted", edits: [] };
  const [x0, y0] = C;
  const w = (id, a, b) => ({ type: "way", id, tags: { waterway: "stream" }, geometry: [a, b].map(([lon, lat]) => ({ lon, lat })) });
  // One stream across the site in three ways sharing end nodes.
  const els = [w(902, [x0 - 0.001, y0 - 0.004], [x0 - 0.001, y0]), w(901, [x0 - 0.001, y0 - 0.02], [x0 - 0.001, y0 - 0.004]), w(903, [x0 - 0.001, y0], [x0 - 0.001, y0 + 0.02])];
  // And three patches of homes (a network layer): one row, whose other patches stay shapes, not evidence.
  const sq = (id, dx) => ({ type: "way", id, tags: { landuse: "residential" }, geometry: [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]].map(([a, b]) => ({ lon: x0 + 0.004 + dx + a, lat: y0 + b })) });
  els.push(sq(951, 0), sq(952, 0.002), sq(953, 0.004));
  const quiet = async (tool, args) => (tool === "fetch_features" ? { returned: 0, features: [] } : atlas(tool, args));
  const fetchFn = async (url) => ({ ok: true, json: async () => (/overpass|interpreter|kumi/i.test(String(url)) ? { elements: els } : { samples: [] }) });
  const h = { ...host(), atlas: quiet, fetchFn, osmSnapshot: null };
  const svc = createScreening({ host: h, table, skill, callClaude: async () => (final("Nothing.\n\n```json\n{\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```")), onRun: () => {} });
  await svc.screen({ asset_type: "other", planned: "offices" }, field);
  const rec = [...svc.runs.values()].at(-1);
  const r = rec.tobler_run;
  const wc = r.checks.find((c) => c.id === "water.watercourses");
  assert.equal(wc.count, 1, "one stream");
  assert.equal(wc.features.length, 1);
  const ent = wc.features[0];
  assert.equal(ent.part_fids?.length, 2, "its two other ways, by map id");
  assert.ok(!ent.more_parts, "a line's ways aren't 'parts' to the analyst");
  const rows = rec.features.filter((f) => f.properties.role === "evidence" && f.properties.type === "watercourse");
  assert.equal(rows.length, 3, "every way is on the map");
  assert.ok(rows.every((f) => f.properties.entities?.includes(ent.entity)), "each way carries the entity");
  assert.equal(ent.entity, "e:osm:watercourse|way/901", "the entity id is its lowest way, whichever heads it");
  // A flag citing a way that isn't the head cites the stream once and highlights all three ways.
  const ev = rec.features.filter((f) => f.properties.role === "evidence");
  const t = traceResult([{ risk: "A stream", topic: "water", evidence: [ent.part_fids[0]] }], ev, { reach_km: 2 }, { checks: r.checks });
  assert.equal(t.flags[0].evidence.length, 1);
  assert.equal(t.flags[0].evidence[0].fid, ent.fid);
  assert.equal(t.flags[0].fids.length, 3);
  assert.equal(ev.filter((f) => f.properties.type === "homes").length, 1, "homes' patches aren't parts (network layers keep the old merging)");
});
console.log(`${passed} ntrrun tests passed`);
