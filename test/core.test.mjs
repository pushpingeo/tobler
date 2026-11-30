// The core (js/core.js; work package R, step 3): one way to load the files and skills and build the screening, for the
// page, the gate and try-requests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadCore, loadProfile, createCore, skillNamesFor, conversationSkillNames, CORE_FILES, COMING_SOON } from "../js/core.js";
import { catalogueOf } from "../js/screenconfig.js";

const read = async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : JSON.parse(readFileSync(path, "utf8")));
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

await test("the conversation loads only its own skills; the screen and studies stay sealed", () => {
  assert.deepEqual(conversationSkillNames(data.profile, Object.keys(data.skills)).sort(), ["coordinate-reference", "place-finding"]);
  assert.deepEqual(COMING_SOON, ["constraints-and-access analysis"]);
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
  assert.ok(host.skillText("place-finding").length > 100);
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
