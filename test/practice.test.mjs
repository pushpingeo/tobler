// Configuration step 1b (6 Dec 2026): practice applied at run time. Reach is resolved in order (design B): Tobler's
// default, the site's country practice, the asset, the person, a skill; each step recorded with where it came from.
// UK practice equals the default it replaces, so no UK answer changes; the record gains reach_steps and config.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as D from "../js/reach.js";
import * as K from "../js/checks.js";
import { loadCatalogue, configParts, configUsed, CONFIG_PARTS, configPath } from "../js/countryconfig.js";
import { buildScreenConfig } from "../js/screenconfig.js";
import { slimRun, encodeRun, decodeRun } from "../js/share.js";
import { reachSetBy } from "../js/datapack.js";

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
let n = 0;
const t = async (name, fn) => { await fn(); n++; };

const { catalogue, files } = await loadCatalogue(async (p) => json(p));
const assets = json("catalogue/assets.json");
const cp = configParts(files);
const UK = ["United Kingdom"];

// A small catalogue and practice to test the order on, apart from the real numbers.
const cat = { checks: [
  { id: "a", topic: "x", answer: "count_by_band", reach_km: { local: 2, regional: 10 }, reach_why: "Tobler's default", must: false },
  { id: "b", topic: "y", answer: "count_by_band", reach_km: { local: 1, regional: 5 }, must: true },
  { id: "v", topic: "x", answer: "value_at_site", must: false },
] };
const practice = {
  Here: { part: "here", rows: [{ checks: ["a"], reach_km: { local: 2, regional: 6 }, must: true, why: "Here's practice", source: "Here's guidance" },
    { checks: ["v"], must: true, why: "always", source: "Here's guidance" }] },
  There: { part: "there", rows: [{ checks: ["a"], reach_km: { local: 3, regional: 8 }, must: false, why: "There's practice", source: "There's guidance" },
    { checks: ["b"], reach_km: { local: 1, regional: null }, why: "not at this scale here", source: "There's guidance" }] },
};

await t("no practice for the country: Tobler's default, one step", async () => {
  const r = D.resolveReaches(cat, { scale: "regional", practice, countries: ["Elsewhere"] }).get("a");
  assert.deepEqual([r.km, r.from, r.default_km], [10, "check", 10]);
  assert.deepEqual(r.steps, [{ from: "check", km: 10 }]);
});
await t("practice sets the reach and may shorten it", async () => {
  const r = D.resolveReaches(cat, { scale: "regional", practice, countries: ["Here"] }).get("a");
  assert.deepEqual([r.km, r.default_km, r.from, r.why, r.source], [6, 6, "practice", "Here's practice", "Here's guidance"]);
  assert.deepEqual(r.steps.map((s) => [s.from, s.km]), [["check", 10], ["practice", 6]]);
  assert.deepEqual(r.steps[1].countries, ["Here"]);
});
await t("order: practice, then the asset extends it, then the person, then a skill", async () => {
  const asset = { extends: [{ checks: ["a"], topics: [], to_km: 9, why: "wind", source: "guidance" }] };
  const search = [{ scope: "check", ids: ["a"], km: 4, said: "4 km" }];
  const r = D.resolveReaches(cat, { scale: "regional", practice, countries: ["Here"], asset, search, override: (id) => (id === "a" ? 0.5 : null) }).get("a");
  assert.deepEqual(r.steps.map((s) => [s.from, s.km]), [["check", 10], ["practice", 6], ["asset", 9], ["person", 4], ["skill", 0.5]]);
  assert.deepEqual([r.km, r.from, r.default_km], [0.5, "skill", 6]);
  const noAsset = D.resolveReaches(cat, { scale: "regional", practice, countries: ["Here"], asset: { extends: [{ checks: ["a"], topics: [], to_km: 5, why: "w", source: "s" }] } }).get("a");
  assert.equal(noAsset.km, 6, "an asset only ever extends: 5 km under practice's 6 does nothing");
  assert.equal(noAsset.steps.length, 2);
});
await t("a site across a border takes the further reach and names both countries", async () => {
  const r = D.resolveReaches(cat, { scale: "regional", practice, countries: ["Here", "There"] }).get("a");
  assert.deepEqual([r.km, r.source], [8, "There's guidance"]);
  assert.deepEqual(r.countries, ["Here", "There"]);
});
await t("practice can say a check doesn't look at this scale", async () => {
  assert.ok(!D.resolveReaches(cat, { scale: "regional", practice, countries: ["There"] }).has("b"));
  assert.ok(D.resolveReaches(cat, { scale: "local", practice, countries: ["There"] }).has("b"));
});
await t("must comes from practice where recorded (any country's must makes it one), value checks included", async () => {
  const here = D.practiceIndex(practice, ["Here"]), both = D.practiceIndex(practice, ["Here", "There"]), there = D.practiceIndex(practice, ["There"]);
  assert.equal(D.mustAt(here, cat.checks[0]), true);
  assert.equal(D.mustAt(there, cat.checks[0]), false);
  assert.equal(D.mustAt(both, cat.checks[0]), true);
  assert.equal(D.mustAt(there, cat.checks[1]), true, "a row with no must leaves the check's own");
  const plans = K.planChecks(cat, { bbox: [0, 0, 0.01, 0.01], countries: ["Here"] }, "regional", { reaches: D.resolveReaches(cat, { scale: "regional", practice, countries: ["Here"] }), practice: here });
  assert.equal(plans.find((p) => p.check.id === "v").must, true);
  assert.equal(plans.find((p) => p.check.id === "a").reach_from, "practice");
  assert.equal(plans.find((p) => p.check.id === "a").reach_note, undefined, "practice's why is the check's why_reach, not repeated");
});

// The real files.
const config = buildScreenConfig({ checks: catalogue, assets, rules: {}, files });
await t("the screen config carries practice by country, and its version names it", async () => {
  // UK practice since 6 Dec; US and Australian rows since 13 Dec (EIA practice, chosen by Rob). No Dutch row yet.
  assert.deepEqual(Object.keys(config.practice).sort(), ["Australia", "United Kingdom", "United States of America"]);
  assert.equal(config.practice["United Kingdom"].part, "uk");
  assert.equal(config.practice["United States of America"].part, "us");
  assert.equal(config.practice.Australia.part, "au");
  const without = buildScreenConfig({ checks: catalogue, assets, rules: {} });
  assert.notEqual(config.version, without.version);
  const edited = structuredClone(files);
  edited.uk.practice[0].reach_km = { ...edited.uk.practice[0].reach_km, regional: 9 };
  assert.notEqual(buildScreenConfig({ checks: catalogue, assets, rules: {}, files: edited }).version, config.version);
});
await t("UK: applying practice changes no reach and no must, at any scale, for any asset", async () => {
  const idx = D.practiceIndex(config.practice, UK);
  for (const scale of ["local", "regional", "global"]) {
    for (const asset_type of ["solar", "wind-onshore", "other"]) {
      const asset = D.chooseAsset(assets, { asset_type, offshore: false, area_km2: 1, countries: UK });
      const without = D.resolveReaches(catalogue, { scale, asset });
      const with_ = D.resolveReaches(catalogue, { scale, asset, practice: config.practice, countries: UK });
      assert.deepEqual([...with_.keys()], [...without.keys()], scale);
      for (const [id, r] of with_) {
        assert.equal(r.km, without.get(id).km, `${id} ${scale} ${asset_type}`);
        assert.equal(r.default_km, without.get(id).default_km, id);
        assert.equal(r.steps[0].from, "check");
        if (idx.has(id)) assert.equal(r.steps[1].from, "practice", `${id}: UK practice is a step`);
        else assert.equal(r.steps.length, 1, `${id}: no UK practice (a US-only check)`);
      }
    }
  }
  // Outside the nations a row's must_in names (here, a site in Scotland), the must is the check's own.
  for (const c of catalogue.checks) if (idx.has(c.id)) assert.equal(D.mustAt(idx, c, { Scotland: 0 }), !!c.must, c.id);
});
// EIA practice (13 Dec): US contamination at the ASTM distances; schools a must in California only; bush fire prone land
// a must in New South Wales and South Australia only. Outside those states the must is the check's own.
await t("US and Australian practice: ASTM reaches, and musts by state on the outlines", async () => {
  const US = ["United States of America"];
  const r = D.resolveReaches(catalogue, { scale: "local", practice: config.practice, countries: US });
  assert.equal(r.get("ground.us-superfund").km, 1.6);
  assert.equal(r.get("ground.us-cleanup").km, 0.8);
  assert.equal(r.get("community.homes").km, 0.8);
  assert.equal(r.get("community.schools").km, 1, "Tobler's 1 km search kept (Rob, 13 Dec)");
  assert.equal(r.get("ground.us-superfund").steps.at(-1).from, "practice");
  const us = D.practiceIndex(config.practice, US);
  const schools = catalogue.checks.find((c) => c.id === "community.schools");
  assert.equal(D.mustAt(us, schools, { California: 0 }), true);
  assert.equal(D.mustAt(us, schools, { Texas: 0, California: 30 }), false, "a neighbouring state doesn't make it one");
  const au = D.practiceIndex(config.practice, ["Australia"]);
  const fire = catalogue.checks.find((c) => c.id === "hazards.bushfire-prone");
  assert.equal(D.mustAt(au, fire, { "New South Wales": 0 }), true);
  assert.equal(D.mustAt(au, fire, { "South Australia": 0 }), true);
  assert.equal(D.mustAt(au, fire, { Victoria: 0 }), false);
  // A UK site never takes US or Australian practice.
  assert.equal(D.resolveReaches(catalogue, { scale: "local", practice: config.practice, countries: UK }).get("community.homes").km, 0.5);
});
// Green Belt is a must-check in England only (Rob, 9 Dec 2026 17:10): must_in on its UK practice row, matched on the
// site's own outlines. Changing it changes answers on purpose: it was gated.
await t("Green Belt: a must-check in England, not elsewhere in the UK; no outlines, a must", async () => {
  const idx = D.practiceIndex(config.practice, UK);
  const gb = catalogue.checks.find((c) => c.id === "land.green-belt");
  assert.equal(gb.must, false, "Tobler's default stays false: the must comes from UK practice");
  assert.equal(D.mustAt(idx, gb, { England: 0 }), true);
  assert.equal(D.mustAt(idx, gb, { England: 0.05, Wales: 0 }), true, "a site touching England");
  assert.equal(D.mustAt(idx, gb, { England: 2, Wales: 0 }), false, "2 km from England is not in it");
  assert.equal(D.mustAt(idx, gb, { Scotland: 0 }), false);
  assert.equal(D.mustAt(idx, gb, { "Northern Ireland": 0 }), false);
  assert.equal(D.mustAt(idx, gb, null), true, "outlines that couldn't load: more is asked, never less");
  const plans = K.planChecks(catalogue, { bbox: [-2.0, 50.8, -1.99, 50.81], countries: UK, areas: { England: 0 } }, "local", { practice: idx });
  assert.equal(plans.find((p) => p.check.id === "land.green-belt")?.must, true, "planChecks reads the site's areas");
});
await t("NL (no practice yet): Tobler's default, and the record would say so", async () => {
  const r = D.resolveReaches(catalogue, { scale: "regional", practice: config.practice, countries: ["Netherlands"] });
  for (const [, x] of r) assert.equal(x.from, "check");
});
await t("practice is keyed by where the site is, never by where a layer is", async () => {
  // A Dutch site whose reach touches a UK layer still takes no UK practice.
  const r = D.resolveReaches(catalogue, { scale: "regional", practice: config.practice, countries: ["Netherlands"] }).get("bio.sac");
  assert.equal(r.from, "check");
});
await t("config: which files a run used, and for what", async () => {
  const used = configUsed(cp, { countries: UK, regions: ["Scotland", "World"] });
  assert.deepEqual(used.map((u) => [u.country, u.for]), [["uk", ["practice", "layers"]], ["world", ["layers"]]]);
  assert.equal(used[0].name, "United Kingdom");
  assert.equal(used[0].status, "evaluated");
  assert.equal(used[1].status, "draft");
  assert.deepEqual(configUsed(cp, { countries: ["Netherlands"], regions: ["EU (not UK since 2021)"] }).map((u) => [u.country, u.for]), [["eu", ["layers"]]]);
  assert.deepEqual(configUsed(null, { countries: UK }), []);
  for (const p of CONFIG_PARTS) for (const list of Object.values(json(configPath(p)).bindings)) for (const b of list) assert.equal(cp.regions[b.region], p, b.region);
});
await t("the new fields survive the share link, and the data pack names the practice", async () => {
  const steps = [{ from: "check", km: 10 }, { from: "practice", km: 10, countries: UK, why: "long text", source: "CIEEM" }];
  const record = { type: "FeatureCollection", features: [{ type: "Feature", properties: { role: "site", name: "S" }, geometry: { type: "Point", coordinates: [-3.6, 55.97] } }],
    tobler_run: { schema: "tobler-run/2", id: "R1", flags: [], checked: [], site: { name: "S" }, screen_config: { id: "default", version: config.version },
      config: configUsed(cp, { countries: UK, regions: ["Scotland"] }),
      checks: [{ id: "bio.sac", topic: "biodiversity", label: "SAC", must: true, answer: "count_by_band", reach_km: 10, reach_from: "practice", reach_default_km: 10, reach_steps: steps, state: "none_found", count: 0 }] } };
  const back = (await decodeRun(`#${await encodeRun(slimRun(record))}`)).tobler_run;
  assert.deepEqual(back.config, record.tobler_run.config);
  assert.deepEqual(back.checks[0].reach_steps, [{ from: "check", km: 10 }, { from: "practice", km: 10, countries: UK, source: "CIEEM" }], "steps travel; their long why stays in the run");
  assert.equal(back.checks[0].reach_from, "practice");
  assert.equal(reachSetBy(back.checks[0]), "UK practice");
  assert.equal(reachSetBy({ reach_from: "person" }), "set by the person");
  assert.equal(reachSetBy({ reach_km: 2 }), "the check's default");
});

console.log(`practice: ${n} passed`);
