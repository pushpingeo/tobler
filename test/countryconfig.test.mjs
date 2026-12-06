// Configuration step 1 (6 Dec 2026): catalogue/checks.json split into check, practice and bindings
// (catalogue/config/, js/countryconfig.js, scripts/build-config.mjs). Nothing may change: the split files must be up to
// date and put back together byte for byte, so the screen config's version, and every answer, stay the same.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assembleCatalogue, loadCatalogue, CONFIG_PARTS, CONFIG_CHECKS, configPath } from "../js/countryconfig.js";
import { splitCatalogue, expectedFiles } from "../scripts/build-config.mjs";
import { buildScreenConfig } from "../js/screenconfig.js";

const text = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const json = (p) => JSON.parse(text(p));
const sourceText = text("catalogue/checks.json");
const source = JSON.parse(sourceText);
let n = 0;
const t = (name, fn) => { fn(); n++; };

// 1. The committed files are what the generator makes from today's checks.json.
t("files up to date", () => {
  for (const [rel, want] of Object.entries(expectedFiles())) assert.equal(text(rel), want, `${rel} is out of date: run node scripts/build-config.mjs`);
});

// 2. They put back together exactly: same bytes, so the same screen config version.
const { catalogue } = await loadCatalogue(async (p) => json(p));
t("byte-identical round trip", () => assert.equal(JSON.stringify(catalogue), JSON.stringify(source)));
t("screen config version unchanged", () => {
  const assets = json("catalogue/assets.json");
  const a = buildScreenConfig({ checks: source, assets, rules: {} }), b = buildScreenConfig({ checks: catalogue, assets, rules: {} });
  assert.equal(b.version, a.version);
});

// 3. Each part holds only what it owns.
const files = Object.fromEntries(CONFIG_PARTS.map((p) => [p, json(configPath(p))]));
const checksFile = json(CONFIG_CHECKS);
t("every source lands once", () => {
  const lines = CONFIG_PARTS.flatMap((p) => ["bindings", "gaps"].flatMap((k) => Object.values(files[p][k]).flat()));
  assert.equal(lines.length, source.checks.reduce((s, c) => s + (c.sources?.length || 0), 0));
  assert.equal(new Set(lines.map((l) => l.id)).size, lines.length, "binding ids are unique");
});
t("a check names no service", () => {
  for (const c of checksFile.checks) {
    assert.ok(!("sources" in c), c.id);
    for (const k of ["atlas_id", "osm", "record", "name_field"]) assert.ok(!JSON.stringify(c).includes(`"${k}"`), `${c.id} holds ${k}`);
  }
});
t("a binding holds no reach or must", () => {
  for (const p of CONFIG_PARTS) for (const list of Object.values(files[p].bindings)) for (const b of list) {
    for (const k of ["reach_km", "must", "reach_why"]) assert.ok(!(k in b), `${b.id} holds ${k}`);
    assert.ok(!b.pending, `${b.id} is pending: it belongs in gaps`);
  }
  for (const p of CONFIG_PARTS) for (const list of Object.values(files[p].gaps)) for (const g of list) assert.ok(g.pending, `${g.id} in gaps isn't pending`);
});
t("practice only where a site can be", () => {
  for (const p of CONFIG_PARTS) if (p !== "uk") assert.deepEqual(files[p].practice, [], `${p} has practice`);
});

// 4. UK practice covers every check that can apply in the UK, once, and equals the default it will replace in step 2
// (so applying it then changes no UK answer).
t("UK practice equals today's default", () => {
  const seen = new Map();
  for (const row of files.uk.practice) for (const id of row.checks) { assert.ok(!seen.has(id), `${id} in two practice rows`); seen.set(id, row); }
  for (const c of source.checks) {
    const cs = c.applies?.countries;
    const inUk = !cs?.length || cs.includes("United Kingdom");
    assert.equal(seen.has(c.id), inUk, `${c.id} ${inUk ? "has no" : "shouldn't have"} UK practice`);
    if (!inUk) continue;
    const row = seen.get(c.id);
    assert.deepEqual(row.reach_km, c.reach_km, c.id);
    assert.equal(row.must, c.must, c.id);
    assert.equal(row.why, c.reach_why ?? null, c.id);
    assert.equal(row.basis, null, `${c.id}: basis isn't classified in step 1, so it mustn't be guessed`);
  }
});

// 5. The assembler refuses what doesn't fit, rather than guessing.
t("assembler refuses a wrong bound_in", () => {
  const bad = structuredClone(checksFile);
  bad.checks[0].bound_in = [];
  assert.throws(() => assembleCatalogue(bad, files), /says its layers are in none/);
});
t("assembler refuses a missing line", () => {
  const bad = structuredClone(files);
  const id = Object.keys(bad.uk.bindings)[0];
  bad.uk.bindings[id] = bad.uk.bindings[id].slice(1);
  assert.throws(() => assembleCatalogue(checksFile, bad), /out of order/);
});
t("assembler refuses layers for no check", () => {
  const bad = structuredClone(files);
  bad.us.bindings["no.such"] = [{ id: "us.no.such.x", order: 0, region: "United States" }];
  assert.throws(() => assembleCatalogue(checksFile, bad), /isn't a check/);
});
t("an unknown region stops the build", () => {
  const bad = structuredClone(source);
  bad.checks[0].sources[0].region = "Atlantis";
  assert.throws(() => splitCatalogue(bad), /"Atlantis" isn't in scripts\/build-config\.mjs REGION_PART/);
});
t("a new field on a source survives", () => {
  const more = structuredClone(source);
  more.checks[0].sources[0].tidy_new_field = { x: 1 };
  const split = splitCatalogue(more);
  const back = assembleCatalogue(split.checks, Object.fromEntries(CONFIG_PARTS.map((p) => [p, split[p]])));
  assert.equal(JSON.stringify(back), JSON.stringify(more));
});

console.log(`countryconfig: ${n} passed`);
