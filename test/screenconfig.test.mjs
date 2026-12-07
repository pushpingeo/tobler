// The screen config (js/screenconfig.js; work package R, step 2). The point of this step is that nothing changes for
// any answer, so the main test is a round trip: the shapes code still reads (checks.json, assets.json) come back from
// the config exactly as the files hold them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildScreenConfig, catalogueOf, assetTableOf, irzKeysFor, configRef, screenConfigSource } from "../js/screenconfig.js";
import { configFor, SCREEN_RULES, FLAG_LIMIT } from "../js/ntrrun.js";
import { readCatalogue } from "./catalogue.mjs";

const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const checks = readCatalogue(), assets = json("catalogue/assets.json"), profile = json("catalogue/industries/energy.json");
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };

const cfg = buildScreenConfig({ checks, assets, profile, rules: SCREEN_RULES });

test("round trip: the check catalogue and the asset table come back from the config exactly as the files hold them", () => {
  assert.deepEqual(catalogueOf(cfg), checks);
  assert.deepEqual(assetTableOf(cfg), assets);
  assert.equal(catalogueOf(cfg), catalogueOf(cfg), "built once per config");
});

test("today's screen: default, gated for the UK, every check and asset row, nothing switched by asset", () => {
  assert.equal(cfg.id, "default");
  assert.deepEqual(cfg.markets, ["uk"]);
  assert.equal(cfg.checks.length, checks.checks.length);
  assert.deepEqual(cfg.assets.scope, [...Object.keys(assets.assets), "other"]);
  assert.deepEqual(cfg.assets.applies, {});
  assert.equal(cfg.assets.picks, profile.asset_picks);
  assert.equal(cfg.studies, profile.skills_offered);
  assert.equal(cfg.rules.flag_limit, FLAG_LIMIT);
});

test("the version names the files' versions and a hash of the content, stable and moved by any change", () => {
  assert.match(cfg.version, new RegExp(`^${checks.version}\\.${assets.version}\\.${profile.version}-[0-9a-f]{8}$`));
  assert.equal(buildScreenConfig({ checks, assets, profile, rules: SCREEN_RULES }).version, cfg.version);
  const edited = structuredClone(checks);
  edited.checks[0].reach_km.local += 1;
  assert.notEqual(buildScreenConfig({ checks: edited, assets, profile, rules: SCREEN_RULES }).version, cfg.version);
  // The files' notes (about, fields) aren't what's screened: changing them leaves the version alone.
  assert.equal(buildScreenConfig({ checks: { ...checks, about: "reworded" }, assets, profile, rules: SCREEN_RULES }).version, cfg.version);
  assert.deepEqual(configRef(cfg), { id: "default", version: cfg.version });
});

test("IRZ categories by asset, as the profile gave them, with other as the fallback", () => {
  assert.deepEqual(irzKeysFor(cfg, "wind-onshore"), profile.irz_categories["wind-onshore"]);
  assert.deepEqual(irzKeysFor(cfg, "no-such-asset"), profile.irz_categories.other);
});

test("configFor: a host's own config wins; an older host gets one built from its fields, the same", () => {
  assert.equal(configFor({ config: () => cfg }), cfg);
  const old = { checks, profile: () => profile };
  const built = configFor(old, assets);
  assert.equal(built.version, cfg.version);
  assert.equal(configFor(old, assets), built, "kept per host");
});

test("the page's source waits for all three inputs and rebuilds only when one changes", () => {
  const inputs = { checks: { checks: [], topics: [] }, assets: null, profile: null };
  const get = screenConfigSource(() => inputs, SCREEN_RULES);
  assert.equal(get(), null);
  Object.assign(inputs, { checks, assets, profile });
  const a = get();
  assert.equal(a.version, cfg.version);
  assert.equal(get(), a);
  inputs.profile = { ...profile, irz_categories: { other: [] } };
  assert.notEqual(get(), a);
});

console.log(`${n} screen config tests passed`);
