// Golden records (H13, 14 Dec 2026; the architect's review, 13 Dec night): the whole run record, deep-equal, for a
// screen, a study, a budget, a screen with the analyst off and a screen inside the area only, on a fixed fake atlas,
// a scripted model and a fixed clock (test/runfakes.mjs). They exist so a change that shouldn't change a record (the
// ntrrun.js split, H14) can be shown not to. A failure names the first path that differs.
//
// A change that is meant to change records: run `UPDATE_GOLDENS=1 node test/golden.test.mjs`, read the diff of
// test/fixtures/golden/ (git diff), and say in the commit what changed and why. Never update them to make a
// refactor pass.
//
// Numbers are compared to 1e-9 (relative), so a different Node build's last floating-point bit can't fail a golden;
// everything else (keys, strings, order of arrays) must be identical.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

// The fixed clock, before anything else is loaded: new Date() and Date.now() are one moment, so a tool's own time
// ("ms") is 0 and every stamp is this.
const FIXED = Date.parse("2026-12-14T06:00:00Z");
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...a) { super(...(a.length ? a : [FIXED])); }
  static now() { return FIXED; }
}
globalThis.Date = FixedDate;
const NOW = () => new Date().toISOString();

const F = await import("./runfakes.mjs");
const { runScreening } = await import("../js/ntrrun.js");
const { createScreening } = await import("../js/run/session.js");
const { chooseAsset } = await import("../js/reach.js");
const { parseSkill } = await import("../js/converse.js");
const { laeaInverse } = await import("../js/areabudget.js");
const G = await import("../js/geometry.js");
const M = await import("../js/measure.js");
const turf = await import("../js/vendor/turf.js");

const DIR = new URL("./fixtures/golden/", import.meta.url);
const UPDATE = process.env.UPDATE_GOLDENS === "1";
const plain = (x) => JSON.parse(JSON.stringify(x));
const short = (v) => { const s = JSON.stringify(v); return s === undefined ? "undefined" : s.length > 200 ? `${s.slice(0, 200)}…` : s; };

// The first difference, as a path; null if none.
export function firstDiff(a, b, path = "$") {
  if (typeof a === "number" && typeof b === "number") {
    if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return null;
    return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b), 1e-3) ? null : { path, got: a, want: b };
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b ? null : { path, got: a, want: b };
  if (Array.isArray(a) !== Array.isArray(b)) return { path, got: a, want: b };
  if (Array.isArray(a)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) { const d = firstDiff(a[i], b[i], `${path}[${i}]`); if (d) return d; }
    return a.length === b.length ? null : { path: `${path}.length`, got: a.length, want: b.length };
  }
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  for (const k of keys) {
    if (!(k in a)) return { path: `${path}.${k}`, got: "(missing)", want: b[k] };
    if (!(k in b)) return { path: `${path}.${k}`, got: a[k], want: "(missing)" };
    const d = firstDiff(a[k], b[k], `${path}.${k}`); if (d) return d;
  }
  return null;
}

let n = 0;
async function golden(name, make) {
  const rec = plain(await make());
  const file = new URL(`${name}.json`, DIR);
  if (UPDATE) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, `${JSON.stringify(rec, null, 1)}\n`);
    console.log(`wrote golden ${name}`);
  } else {
    let want;
    try { want = JSON.parse(readFileSync(file, "utf8")); } catch { assert.fail(`no golden for ${name}: run UPDATE_GOLDENS=1 node test/golden.test.mjs`); }
    const d = firstDiff(rec, want);
    if (d) assert.fail(`golden ${name} differs at ${d.path}\n  now:    ${short(d.got)}\n  golden: ${short(d.want)}\n(If the change is meant to change records: UPDATE_GOLDENS=1 node test/golden.test.mjs, then read the git diff.)`);
  }
  n++;
  console.log(`ok golden ${name}`);
}

// The comparison itself, proved on broken input before it's trusted.
{
  assert.equal(firstDiff({ a: [1, { b: "x" }] }, { a: [1, { b: "x" }] }), null);
  assert.equal(firstDiff({ a: 0.1 + 0.2 }, { a: 0.3 }), null, "last-bit float noise passes");
  assert.equal(firstDiff({ a: [1, { b: "x" }] }, { a: [1, { b: "y" }] }).path, "$.a[1].b");
  assert.equal(firstDiff({ a: 1.0001 }, { a: 1 }).path, "$.a");
  assert.equal(firstDiff({ a: 1 }, { a: 1, b: 2 }).path, "$.b");
  assert.equal(firstDiff([1, 2], [1, 2, 3]).path, "$.length");
  assert.equal(firstDiff({ a: null }, { a: 0 }).path, "$.a");
  assert.equal(firstDiff({ a: "1" }, { a: 1 }).path, "$.a");
}

const offshore = () => chooseAsset(F.table, { asset_type: "oil-gas-field", offshore: true });
const OFFSHORE_INPUTS = { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field", asset_assumed: true };

// 1. A screen: the Rosebank-like field west of Shetland, three layers brought in (one failing), one judgement.
await golden("screen", () => runScreening({ broughtIn: F.BROUGHT, host: F.host(), site: F.site, asset: offshore(), skill: F.skill,
  callClaude: F.standardScript(), model: "claude-haiku-5-5", runId: "R1", inputs: OFFSHORE_INPUTS, now: NOW }));

// 2. The same screen, inside the area only.
await golden("inside-only", () => runScreening({ broughtIn: F.BROUGHT, host: F.host(), site: F.site, asset: offshore(), skill: F.skill,
  callClaude: F.standardScript(), model: "claude-haiku-5-5", runId: "R2", inputs: { asset_type: "oil-gas-field", asset_label: "offshore oil or gas field", extent: "inside" }, now: NOW }));

// 3. The analyst off: a solar screen near York is the checks alone, and the model is never asked.
await golden("analyst-off", async () => {
  const C = [-1.08, 53.9];
  const yard = { name: "York solar", feature: G.squareAround(C, 1, 0), origin: { method: "drawn" } };
  const never = async () => { throw new Error("the model was called"); };
  return runScreening({ broughtIn: F.BROUGHT, host: { ...F.host(), analyst: () => "off" }, site: yard, asset: chooseAsset(F.table, { asset_type: "solar", offshore: false, area_km2: 1 }),
    skill: F.skill, callClaude: never, runId: "R3", inputs: { asset_type: "solar", asset_label: "solar farm" }, now: NOW });
});

// 4. A study: the contamination desk study on an old works in York, a historic landfill 300 m north.
await golden("study", async () => {
  const C = [-1.08, 53.9];
  const yard = { name: "Old works", feature: G.squareAround(C, 0.04, 0), origin: { method: "drawn" } };
  const Ft = (geometry, properties) => ({ type: "Feature", geometry, properties });
  const ukAtlas = async (tool, args) => {
    if (tool !== "fetch_features") return F.atlas(tool, args);
    if (args.id === "3a4c49302d01deb3") return { returned: 1, features: [Ft(M.circle(M.destination(C, 0.3, 0), 0.05).geometry, { site_name: "Station Road tip", hld_ref: "EAHLD1" })] };
    if (args.id === "6c3e0babf56f294e") return { returned: 1, features: [Ft(turf.bboxPolygon([-1.1, 53.89, -1.06, 53.91]).geometry, { number: "2" })] };
    return { returned: 0, features: [] };
  };
  const profile = JSON.parse(F.read("../catalogue/industries/energy.json"));
  const entry = profile.skills_offered.find((x) => x.id === "contamination-desk-study");
  const model = F.scriptedModel([(req) => F.final(`A possible linkage from the old tip.

\`\`\`json
{"decision":"possible linkages: investigate","decision_why":"A historic landfill 300 m north, and the site is in a source protection zone.",
 "flags":[{"source_id":"S1","risk":"Historic landfill 300 m north could affect groundwater in the source protection zone","topic":"ground-soil",
   "linkage":{"source":"Station Road tip (historic landfill)","pathway":"groundwater (source protection zone)","receptor":"public water supply","rating":"possible"},
   "severity":"medium","confidence":"medium","evidence":["${F.refIn(req, "Station Road tip")}"],
   "why":"landfill leachate","next_step":"historical maps and a commercial environmental search"}],
 "checked":[],"data_gaps":[]}
\`\`\``)]);
  const d = { id: null, label: "contamination desk study", row: false, scale: entry.scale, footprint_km: 0.1, extends: [], scale_why: "the study's own scale" };
  return runScreening({ broughtIn: F.BROUGHT, host: { ...F.host(), atlas: ukAtlas, profile: () => profile, fetchFn: async () => ({ ok: true, json: async () => ({ samples: [] }) }) },
    site: yard, asset: d, skill: F.privateSkill("contamination-desk-study"), study: entry, callClaude: model, runId: "R4",
    inputs: { asset_type: "other", asset_label: "contamination desk study" }, now: NOW });
});

// 5. A budget: the developable area on a 1 km square solar field south of York (SSSI, flood zones, a 132 kV line).
await golden("budget", async () => {
  const C = [-1.08, 53.9];
  const inv = laeaInverse(C);
  const kmBox = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(inv)] });
  const field = { id: 7, name: "Home Farm", feature: { type: "Feature", properties: {}, geometry: kmBox(-0.5, -0.5, 0.5, 0.5) }, origin: { method: "drawn" } };
  const Ft = (geometry, properties) => ({ type: "Feature", geometry, properties });
  const ukAtlas = async (tool, args) => {
    if (tool !== "fetch_features") return F.atlas(tool, args);
    if (args.id === "0c53cecc65701f0c") return { returned: 1, features: [Ft(kmBox(-2, -2, -0.3, 2), { NAME: "Ings Meadow SSSI" })] };
    if (args.id === "5ffe9c81924b8082") return { returned: 2, features: [Ft(kmBox(-2, -2, 2, -0.3), { flood_zone: "FZ3" }), Ft(kmBox(-2, -0.3, 2, -0.1), { flood_zone: "FZ2" })] };
    if (args.id === "5e7c583217c03078") return { returned: 1, features: [Ft(kmBox(-2, -2, 2, 2), { ALC_GRADE: "Grade 2", JOB_NUMBER: "1" })] };
    return { returned: 0, features: [] };
  };
  const node = (x, y) => { const [lon, lat] = inv([x, y]); return { lon, lat }; };
  const overpass = { elements: [
    { type: "way", id: 1, tags: { power: "line", voltage: "132000" }, geometry: [node(0.3, -1), node(0.3, 0)] },
    { type: "way", id: 2, tags: { power: "line", voltage: "132000" }, geometry: [node(0.3, 0), node(0.3, 1)] },
    { type: "way", id: 3, tags: { building: "barn" }, geometry: [node(0, 0.2), node(0.1, 0.2), node(0.1, 0.3), node(0, 0.3), node(0, 0.2)] },
    { type: "way", id: 4, tags: { landuse: "residential" }, geometry: [node(0.52, -0.2), node(0.8, -0.2), node(0.8, 0.2), node(0.52, 0.2), node(0.52, -0.2)] },
    { type: "relation", id: 5, tags: { natural: "water" }, center: node(-0.1, 0.4) },
  ] };
  const fetchFn = async (url) => (/overpass|kumi|interpreter/i.test(String(url)) ? { ok: true, json: async () => overpass } : { ok: true, json: async () => ({ samples: [] }) });
  const profile = JSON.parse(F.read("../catalogue/industries/energy.json"));
  const entry = profile.skills_offered.find((x) => x.id === "developable-area");
  const sk = parseSkill(F.read("../skills/developable-area/SKILL.md"));
  const svc = createScreening({ host: { ...F.host(), atlas: ukAtlas, profile: () => profile, fetchFn }, table: F.table, skill: F.skill,
    skillFor: (x) => (x === "developable-area" ? sk : null), callClaude: async () => { throw new Error("no model call expected"); }, onRun: () => {}, now: NOW });
  await svc.study(entry, field, { asset_type: "solar" });
  return [...svc.runs.values()].at(-1);
});

// Run twice in one process, the second must equal the first: nothing a golden reads may depend on a cache an earlier
// run filled (the budget's Overpass answer is cached by query; each golden has its own site).
if (!UPDATE) {
  const again = plain(await runScreening({ broughtIn: F.BROUGHT, host: F.host(), site: F.site, asset: offshore(), skill: F.skill,
    callClaude: F.standardScript(), model: "claude-haiku-5-5", runId: "R1", inputs: OFFSHORE_INPUTS, now: NOW }));
  const d = firstDiff(again, JSON.parse(readFileSync(new URL("screen.json", DIR), "utf8")));
  assert.equal(d, null, `the screen run a second time differs at ${d?.path}`);
  console.log("ok golden screen, again in the same process");
}

console.log(`${n} golden records ${UPDATE ? "written" : "match"}`);
