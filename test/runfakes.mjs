// The fixed inputs for the golden-record tests (H13, 14 Dec 2026; test/golden.test.mjs): a fake atlas, a scripted
// model and the sites they're about. Copied from test/ntrrun.test.mjs on 14 Dec and frozen here on purpose: a golden
// proves a change to the run left the record as it was, so its inputs mustn't move when the run tests' fakes do.
// Change this file only with the goldens (UPDATE_GOLDENS=1), and say why in the commit.
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as R from "../js/reference.js";
import * as G from "../js/geometry.js";
import * as M from "../js/measure.js";
import { readCatalogue } from "./catalogue.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const table = JSON.parse(read("../catalogue/assets.json"));
const trusted = JSON.parse(read("../catalogue/trusted.json"));
const checksCat = readCatalogue();
const BASELINE_IDS = new Set(checksCat.checks.flatMap((c) => c.sources.map((s) => s.atlas_id)).filter(Boolean));
// The screen's skill is private (B3): the page has its name and version from tobler-api's /skills (a stand-in here).
const MANIFEST = JSON.parse(read("fixtures/golden/skills-manifest.json")).skills;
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

export { read, table, trusted, checksCat, MANIFEST, privateSkill, skill, ref, FIELD, square, east, atlas, atlasCalls, host, refIn,
  RESULT, scriptedModel, use, toolTurn, final, standardScript, BROUGHT, site };
