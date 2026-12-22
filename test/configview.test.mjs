// The read-only screen view (configuration step c, 7 Dec 2026): js/configview.js works out, from catalogue/config/,
// what Tobler checks in a country. The NL and AU drafts carry their own count (checks_here, coverage, made by
// scripts/draft-country-config.mjs); the view must agree with it check by check, so neither can drift unnoticed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { countryView, coverageWords, VIEW_COUNTRIES } from "../js/configview.js";
import { readConfigFiles, readJson } from "./catalogue.mjs";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok", name); };
const files = readConfigFiles();
const map = readJson("scripts/draft-config/map.json");
const ukNations = JSON.parse(readFileSync(new URL("../data/ref/uk-areas.json", import.meta.url), "utf8"))
  .features.filter((f) => f.properties.kind === "nation")
  .map((f) => f.properties.name);

test("the view's boxes for NL and AU are the drafts' own", () => {
  for (const p of ["nl", "au"]) assert.deepEqual(VIEW_COUNTRIES[p].box, map.countries[p].box, p);
});

test("the UK's nations are in the UK outlines", () => {
  for (const n of VIEW_COUNTRIES.uk.regions) assert.ok(ukNations.includes(n), n);
});

for (const p of ["nl", "au"]) {
  test(`${p}: the view agrees with the draft's checks_here, check by check`, () => {
    const v = countryView(files, p);
    const here = new Map(files[p].checks_here.map((r) => [r.check, r]));
    for (const c of v.checks) {
      const r = here.get(c.id);
      assert.ok(r, `${c.id} is in the view but not in ${p}'s checks_here`);
      assert.equal(c.state, r.state, `${c.id} state`);
      assert.equal(c.partly, !!r.partly, `${c.id} partly`);
      assert.equal(c.must, !!r.must, `${c.id} must`);
    }
    for (const c of v.sea) assert.match(here.get(c.id)?.state || "", /^sea/, `${c.id} is at sea in the view`);
    for (const c of v.not_here) assert.equal(here.get(c.id)?.state, "not_here", c.id);
    const counted = files[p].checks_here.filter((r) => !["not_here", "sea", "sea_not_drafted"].includes(r.state)).length;
    assert.equal(v.checks.length, counted, "same checks counted");
  });

  test(`${p}: the view's coverage is the draft's, country-wide and per region`, () => {
    const v = countryView(files, p);
    const f = files[p].coverage;
    for (const k of ["applies", "with_layer", "partly", "must", "must_with_layer"]) assert.equal(v.coverage[k], f[k], k);
    assert.deepEqual(Object.keys(v.coverage.by_region), Object.keys(f.by_region));
    for (const [n, x] of Object.entries(f.by_region)) {
      assert.equal(v.coverage.by_region[n].with_layer, x.with_layer, `${n} with_layer`);
      assert.equal(v.coverage.by_region[n].must_with_layer, x.must_with_layer, `${n} must_with_layer`);
    }
  });
}

// The US file is edited by hand (H2, 14 Dec): it has no checks_here, and its coverage is this view's, copied in. Held
// equal here so a new US line, or a check widened to the US, can't leave the figure behind. Every check that applies
// on land in the US has a layer or a gap line (the view throws otherwise): none is silent.
test("us: the file's coverage is the view's, country-wide and per state", () => {
  const v = countryView(files, "us");
  const f = files.us.coverage;
  for (const k of ["applies", "with_layer", "partly", "must", "must_with_layer"]) assert.equal(v.coverage[k], f[k], k);
  assert.deepEqual(Object.keys(v.coverage.by_region), Object.keys(f.by_region));
  assert.equal(v.regions.length, 51, "50 states and DC");
  for (const [n, x] of Object.entries(f.by_region)) {
    assert.equal(v.coverage.by_region[n].with_layer, x.with_layer, `${n} with_layer`);
    assert.equal(v.coverage.by_region[n].must_with_layer, x.must_with_layer, `${n} must_with_layer`);
  }
  assert.ok(f.figure.startsWith(`${f.with_layer} of ${f.applies} checks have a layer; ${f.must_with_layer} of ${f.must} must-checks`));
});

test("us: critical habitat on land reads partly checked, not a clear none (F94)", () => {
  const c = countryView(files, "us").checks.find((x) => x.id === "bio.us-critical-habitat");
  assert.equal(c.state, "layer");
  assert.ok(c.partly);
});

test("the UK: every check that applies has a layer or a gap line for each nation, and must-checks are counted", () => {
  const v = countryView(files, "uk");
  assert.ok(v.checks.length > 40);
  for (const c of v.checks) for (const [n, s] of Object.entries(c.by_region)) assert.ok(["layer", "partly", "gap", "doesn't apply"].includes(s), `${c.id} ${n} ${s}`);
  // A check limited to England (SSSI impact risk zones) doesn't apply in Scotland.
  const irz = v.checks.find((c) => c.id === "bio.sssi-irz");
  assert.equal(irz.by_region.Scotland, "doesn't apply");
  assert.equal(irz.by_region.England, "layer");
  // Four councils' own records apply in no whole nation: shown apart, not counted.
  assert.ok(v.local.some((c) => c.id === "ground.council-records"));
  assert.ok(v.coverage.by_region.England.must > 0);
});

test("a layer says its publisher and licence class; a gap says its kind and reason; non-commercial says it's left out", () => {
  for (const p of ["uk", "nl", "au", "us"]) {
    const v = countryView(files, p);
    for (const c of [...v.checks, ...v.sea]) {
      for (const l of c.layers) {
        assert.ok(l.title && l.licence && l.licence_class, `${p} ${l.id}`);
        if (l.licence_class === "non-commercial") assert.ok(l.left_out, `${l.id} must say it's left out by default`);
      }
      for (const g of c.gaps) assert.ok(g.kind_words && g.reason, `${p} ${g.id}`);
    }
  }
});

test("an unstated licence stays unknown, never open", () => {
  const v = countryView({ ...files, uk: { ...files.uk, bindings: { ...files.uk.bindings,
    "bio.sac": [{ ...files.uk.bindings["bio.sac"][0], record: { ...files.uk.bindings["bio.sac"][0].record, licence: "" } }, ...files.uk.bindings["bio.sac"].slice(1)] } } }, "uk");
  const l = v.checks.find((c) => c.id === "bio.sac").layers[0];
  assert.equal(l.licence_class, "unknown");
  assert.equal(l.licence, "not stated");
});

test("drafts say draft, and where their distances come from", () => {
  for (const p of ["nl", "au"]) {
    const v = countryView(files, p);
    assert.equal(v.status, "draft");
    const sac = v.checks.find((c) => c.id === "bio.sac") || v.checks[0];
    assert.equal(sac.reach.from, "Tobler's default");
    assert.ok(sac.reach.local_source, "says the local source hasn't been looked for");
  }
  assert.match(coverageWords(countryView(files, "nl")), /of \d+ checks have a layer somewhere in the Netherlands/);
});

// Working notes stay out of what a person reads (C19, 22 Dec): who decided, a doc's path in the project, a list's item id.
await test("no working notes in what the checks page and a run's distances show", () => {
  const note = /\bRob\b|claude\/|loose-ends|\(R\d+[a-z]?\)|review [A-Z]\)/;
  const said = [];
  for (const part of ["uk", "us", "nl", "au"]) {
    const v = countryView(files, part);
    said.push(v.practice_about, ...v.not_here.map((c) => c.why), ...v.candidates.map((c) => c.why));
    for (const c of [...v.checks, ...v.sea]) said.push(c.reach.source, c.reach.local_source, ...c.layers.flatMap((l) => [l.title, l.licence, l.note, l.policy]), ...c.gaps.flatMap((g) => [g.reason, g.kind_words, g.ask]));
  }
  // The asset table's reasons and sources go in the report's method line and on the card.
  const table = JSON.parse(readFileSync(new URL("../catalogue/assets.json", import.meta.url), "utf8"));
  const walk = (v, key) => { if (typeof v === "string") { if (["why", "source"].includes(key)) said.push(v); } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, Array.isArray(v) ? key : k); };
  walk(table.assets); walk(table.general);
  assert.ok(said.filter(Boolean).length > 300);
  assert.deepEqual(said.filter((s) => s && note.test(s)), []);
});

console.log(`configview: ${passed} passed`);
