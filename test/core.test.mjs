// The core (js/core.js; work package R, step 3): one way to load the files and skills and build the screening, for the
// page, the gate and try-requests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadCore, loadProfile, createCore, skillNamesFor, conversationSkillNames, CORE_FILES } from "../js/core.js";
import { SKILLS_MANIFEST, isSkillMarker } from "../js/skillref.js";
import { catalogueOf } from "../js/screenconfig.js";

// The skills the model reads are named by tobler-api's /skills (B3); here, its stand-in.
const read = async (path, kind) => (path === SKILLS_MANIFEST ? JSON.parse(readFileSync("test/fixtures/skills-manifest.json", "utf8"))
  : kind === "text" ? readFileSync(path, "utf8") : JSON.parse(readFileSync(path, "utf8")));
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const data = await loadCore(read, {});

await test("loads every core file and the profile's skills: the conversation's, its screen and its studies", () => {
  for (const k of Object.keys(CORE_FILES)) assert.ok(data[k], k);
  assert.equal(data.profile.id, "energy");
  assert.deepEqual(Object.keys(data.skills).sort(), ["contamination-desk-study", "coordinate-reference", "developable-area", "ntr-screening", "place-finding"]);
  assert.deepEqual(skillNamesFor(data.profile).sort(), Object.keys(data.skills).sort());
});

await test("the check catalogue is put together from catalogue/config/, byte for byte today's checks.json (configuration step 1)", () => {
  assert.equal(JSON.stringify(data.checks), JSON.stringify(json("catalogue/checks.json")));
  assert.deepEqual(Object.keys(data.config).sort(), ["checks", "eu", "uk", "us", "world"]);
});

await test("the conversation loads only its own skills; the screen and studies stay sealed", () => {
  assert.deepEqual(conversationSkillNames(data.profile, Object.keys(data.skills)).sort(), ["coordinate-reference", "place-finding"]);
});

await test("private skills come from the manifest with no text; public ones (code reads them) from their files (B3)", async () => {
  for (const n of ["contamination-desk-study", "coordinate-reference", "ntr-screening", "place-finding"]) {
    assert.equal(data.skills[n].private, true, n);
    assert.equal(data.skills[n].body, undefined, n);
    assert.ok(data.skills[n].version && data.skills[n].description, n);
  }
  assert.ok(data.skills["developable-area"].body.includes("## Rules"));
  // The manifest not loading loses the private skills alone, each named; the public one still arrives.
  const down = async (path, kind) => { if (path === SKILLS_MANIFEST) throw new Error("tobler-api answered 503"); return read(path, kind); };
  const d = {};
  await loadProfile(down, d, null);
  assert.deepEqual(d.skills_failed.map((f) => f.skill).sort(), ["contamination-desk-study", "coordinate-reference", "ntr-screening", "place-finding"]);
  assert.match(d.skills_failed[0].why, /503/);
  assert.ok(d.skills["developable-area"]);
});

await test("a skill that fails to load is lost alone: the profile and the other skills still arrive (1 Dec)", async () => {
  const flaky = async (path, kind) => { if (/developable-area/.test(path)) throw new Error("Failed to fetch"); return read(path, kind); };
  const d = {};
  const profile = await loadProfile(flaky, d, null);
  assert.equal(profile.id, "energy");
  assert.equal(d.profile, profile);
  assert.deepEqual(d.skills_failed.map((f) => f.skill), ["developable-area"]);
  assert.match(d.skills_failed[0].why, /Failed to fetch/);
  assert.deepEqual(Object.keys(d.skills).sort(), ["contamination-desk-study", "coordinate-reference", "ntr-screening", "place-finding"]);
  // Asked for again next time, and then it's in.
  await loadProfile(read, d, null);
  assert.deepEqual(d.skills_failed, []);
  assert.ok(d.skills["developable-area"].body.length > 100);
  // The gate and try-requests load everything in one go and must have every skill.
  await assert.rejects(loadCore(flaky, {}), /Skills that didn't load: developable-area/);
});

await test("before the asset table is in there is no config, and a study refuses to run on no checks (1 Dec)", async () => {
  const partial = { ...data, assets: undefined };
  const host = createCore({ data: partial, host: { ref: null }, callClaude: async () => { throw new Error("no model call expected"); } });
  assert.equal(host.config(), null);
  const entry = data.profile.skills_offered.find((x) => x.skill === "contamination-desk-study");
  const place = { name: "Field", feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [-3.6, 55.97] } }, origin: { method: "drawn" } };
  await assert.rejects(host.screening.study(entry, place), /checks for the .* haven't loaded yet/);
  const budget = data.profile.skills_offered.find((x) => x.kind === "budget");
  await assert.rejects(host.screening.study(budget, place), /haven't loaded yet/);
  assert.equal(host.screening.runs.size, 0);
  // With the table in, the same host has its checks.
  partial.assets = data.assets;
  assert.ok(catalogueOf(host.config()).checks.length > 10);
});

await test("createCore: the host gets the files, the config and the screening, on top of the caller's environment", () => {
  const env = { ref: null, headers: { a: 1 }, fetchFn: () => null };
  const host = createCore({ data, host: env, callClaude: async () => ({}) });
  assert.equal(host, env, "adds to the caller's host");
  assert.equal(host.headers.a, 1);
  assert.deepEqual(host.anchors, json("catalogue/anchors.json").sources);
  assert.deepEqual(host.trusted, json("catalogue/trusted.json"));
  assert.equal(host.profile().id, "energy");
  assert.deepEqual(catalogueOf(host.config()), json("catalogue/checks.json"));
  assert.equal(host.config().id, "default");
  assert.equal(typeof host.screening.screen, "function");
  assert.equal(host.screening.assetTable().assets.solar.label, json("catalogue/assets.json").assets.solar.label);
  assert.ok(isSkillMarker(host.skillText("place-finding")), "a private skill loads as a marker");
  assert.ok(host.skillText("developable-area").length > 100, "a public one as its text");
});

await test("before the files are in, the host answers with empty defaults and no config; after, it's live", async () => {
  const later = { skills: {} };
  const host = createCore({ data: later, host: {}, callClaude: async () => ({}) });
  assert.deepEqual(host.anchors, []);
  assert.equal(host.config(), null);
  await loadCore(read, { data: later, withProfile: false });
  assert.equal(host.config(), null, "no profile yet");
  await loadProfile(read, later, null);
  assert.equal(host.config().id, "default");
});

console.log(`${n} core tests passed`);
