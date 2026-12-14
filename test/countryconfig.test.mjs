// Configuration (6–7 Dec 2026): the files under catalogue/config/ are the source since switch-over (js/countryconfig.js
// puts them back into the catalogue's old shape in memory). These tests keep each part holding only what it owns, make
// the assembler refuse what doesn't fit rather than guess, and keep the switch-over itself honest: converting the last
// checks.json (frozen in test/fixtures/) and putting it back gives it exactly.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { assembleCatalogue, configParts, CONFIG_PARTS, CONFIG_CHECKS, configPath, FIELD_NAMES, ROLES, MAP_WAYS, experimentalLine, experimentalWords, EXPERIMENTAL_PARTS } from "../js/countryconfig.js";
import { convert, FROZEN } from "../scripts/switch-over-config.mjs";

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
let n = 0;
const t = (name, fn) => { fn(); n++; };

const files = Object.fromEntries(CONFIG_PARTS.map((p) => [p, json(configPath(p))]));
const checksFile = json(CONFIG_CHECKS);
const catalogue = assembleCatalogue(checksFile, files);

// 1. The switch-over: the frozen checks.json, converted and put back, is itself (keys in their places too).
t("switch-over round trip", () => {
  const frozen = json(FROZEN);
  const split = convert(frozen);
  const back = assembleCatalogue(split.checks, Object.fromEntries(CONFIG_PARTS.map((p) => [p, split[p]])));
  const { version: _a, ...b } = back, { version: _f, ...f } = frozen;
  assert.deepStrictEqual(b, f);
  assert.equal(split.checks.version, "10", "switch-over is catalogue version 10");
});

// How a check shows on the map (Rob, 9 Dec): a class answer on the site alone is the land itself or a zone people expect
// to see, and the check says which, so a new one can't arrive drawn (or hidden) by default. The values are known.
t("a class check on the site alone says how it shows on the map", () => {
  for (const c of checksFile.checks) {
    if (c.map != null) assert.ok(MAP_WAYS.includes(c.map), `${c.id}: map ${c.map}`);
    const onSite = c.answer === "classes" && Object.values(c.default?.reach_km || {}).every((v) => v == null || v === 0);
    if (onSite) assert.ok(c.map, `${c.id} answers classes on the site alone: say map "site" (the land itself) or "drawn"`);
  }
  assert.deepEqual(checksFile.checks.filter((c) => c.map === "site").map((c) => c.id).sort(), ["community.radon", "ground.peat", "land.farmland-grade"]);
  assert.throws(() => assembleCatalogue({ ...checksFile, checks: checksFile.checks.map((c) => c.id === "community.radon" ? { ...c, map: "hidden" } : c) }, files), /map "hidden"/);
});

// 2. Each part holds only what it owns.
t("a check names no service, and holds Tobler's default", () => {
  for (const c of checksFile.checks) {
    for (const k of ["sources", "reach_km", "must", "reach_why"]) assert.ok(!(k in c), `${c.id} holds ${k}`);
    for (const k of ["atlas_id", "osm", "record", "name_field", "fields"]) assert.ok(!JSON.stringify(c).includes(`"${k}"`), `${c.id} holds ${k}`);
    assert.ok(c.default && "reach_km" in c.default && typeof c.default.must === "boolean", `${c.id} has no default`);
  }
});
t("a layer holds no reach or must; its fields and role are known; a gap is pending", () => {
  for (const p of CONFIG_PARTS) {
    for (const list of Object.values(files[p].bindings)) for (const b of list) {
      for (const k of ["reach_km", "must", "reach_why", "default", "order", ...Object.values(FIELD_NAMES)]) assert.ok(!(k in b), `${b.id} holds ${k}`);
      assert.ok(ROLES.includes(b.role), `${b.id} role ${b.role}`);
      for (const f of Object.keys(b.fields || {})) assert.ok(f in FIELD_NAMES, `${b.id} field ${f}`);
      assert.ok(b.id.startsWith(`${p}.`), `${b.id} is in ${p}`);
    }
    for (const list of Object.values(files[p].gaps)) for (const g of list) { assert.ok(g.pending, `${g.id} in gaps isn't pending`); assert.ok(!("role" in g), `${g.id}: a gap has no role`); }
  }
});
t("every file has a version label and a status", () => {
  for (const p of CONFIG_PARTS) {
    assert.equal(files[p].part, p);
    assert.ok(typeof files[p].version === "string" && files[p].version, `${p} version`);
    assert.ok(["draft", "reviewed", "evaluated"].includes(files[p].status), `${p} status`);
  }
});
t("a region's layers are in one file", () => assert.ok(configParts(files)));
t("practice only for a country, naming real checks, once each", () => {
  const ids = new Set(checksFile.checks.map((c) => c.id));
  for (const p of CONFIG_PARTS) {
    if (!files[p].country) { assert.deepEqual(files[p].practice, [], `${p} has practice but no country`); continue; }
    const seen = new Set();
    for (const row of files[p].practice) for (const id of row.checks) {
      assert.ok(ids.has(id), `${p} practice names ${id}, which isn't a check`);
      assert.ok(!seen.has(id), `${id} in two ${p} practice rows`); seen.add(id);
      assert.ok(row.why !== undefined && row.source !== undefined, `${id}: practice says why and where from`);
    }
  }
});

// 3. UK practice equals Tobler's default today, so applying it changed no UK answer (step 1b). Changing a UK practice
// row on purpose changes answers: gate it, and change this test with it.
t("UK practice equals Tobler's default", () => {
  const seen = new Map();
  for (const row of files.uk.practice) for (const id of row.checks) seen.set(id, row);
  for (const c of catalogue.checks) {
    const cs = c.applies?.countries;
    const inUk = !cs?.length || cs.includes("United Kingdom");
    assert.equal(seen.has(c.id), inUk, `${c.id} ${inUk ? "has no" : "shouldn't have"} UK practice`);
    if (!inUk) continue;
    const row = seen.get(c.id);
    assert.deepEqual(row.reach_km, c.reach_km, c.id);
    assert.equal(row.must, c.must, c.id);
    assert.equal(row.why, c.reach_why ?? null, c.id);
  }
});

// 4. The assembler refuses what doesn't fit, rather than guessing.
const refuses = (name, change, re) => t(name, () => {
  const c = structuredClone(checksFile), f = structuredClone(files);
  change(c, f);
  assert.throws(() => assembleCatalogue(c, f), re);
});
refuses("a bound_in naming a file with none", (c) => { c.checks[0].bound_in = [...c.checks[0].bound_in, "us"]; }, /says its layers are in us, found none there/);
refuses("layers in a file the check doesn't list", (c) => { c.checks[0].bound_in = c.checks[0].bound_in.filter((p) => p !== "eu"); }, /has layers in eu, which its bound_in doesn't list/);
refuses("layers for no check", (c, f) => { f.us.bindings["no.such"] = [{ id: "us.no.such.x", region: "United States", role: "primary" }]; }, /isn't a check/);
refuses("an unknown field name", (c, f) => { f.uk.bindings["bio.sac"][0].fields.label = "X"; }, /has a field "label"/);
refuses("an unknown role", (c, f) => { f.uk.bindings["bio.sac"][0].role = "fallback"; }, /has role "fallback"/);
refuses("a layer with no role", (c, f) => { delete f.uk.bindings["bio.sac"][0].role; }, /has role undefined/);
refuses("a pending line among the layers", (c, f) => { f.uk.bindings["bio.sac"][0].pending = "later"; }, /belongs in gaps/);
refuses("two lines with one id", (c, f) => { f.uk.bindings["bio.sac"][1].id = f.uk.bindings["bio.sac"][0].id; }, /two lines/);
refuses("an unknown default", (c) => { c.checks[0].default.reach = 3; }, /default has "reach"/);
t("a region in two files", () => {
  const f = structuredClone(files);
  f.world.bindings["bio.sac"] = [{ id: "world.bio.sac.x", region: "England", role: "primary" }];
  assert.throws(() => configParts(f), /"England" is in both uk and world/);
});

// 5. A new field on a layer comes through (Tidy can add one without touching code).
t("a new field on a layer survives", () => {
  const f = structuredClone(files);
  f.uk.bindings["bio.sac"][0].tidy_new_field = { x: 1 };
  assert.deepEqual(assembleCatalogue(checksFile, f).checks.find((c) => c.id === "bio.sac").sources[0].tidy_new_field, { x: 1 });
});

// 4. The machine-made drafts (step b, 7 Dec: scripts/draft-country-config.mjs): every line says where it came from, no
// figure is set without a source, gaps say which kind they are, and the files are what the script makes.
// us.json has a country since 13 Dec (US practice from the EIA packs) but is edited by hand, so it isn't one of them.
const DRAFTS = CONFIG_PARTS.filter((p) => files[p].status === "draft" && files[p].country && files[p].drafted);
// waits_on_outlines went on 7 Dec (step b2): the outlines came, and those gaps became layers limited by in.
const KINDS = ["not_looked_yet", "no_source_found", "download_only", "meaning_differs", "licence_unconfirmed", "restricted"];
t("the NL and AU drafts exist, as drafts", () => assert.deepEqual(DRAFTS, ["nl", "au"]));
t("a drafted layer names its pack, table, atlas record and licence class, and what was read live", () => {
  for (const p of DRAFTS) for (const [id, list] of Object.entries(files[p].bindings)) for (const l of list) {
    const d = l.drafted_from;
    // A policy line (14 Dec: NL national sites) has no layer: it names its table, the rule and the document it rests on.
    if (l.policy) assert.ok(d?.table && l.record?.title && l.record?.publisher && l.record?.licence, `${l.id}: a policy line's record`);
    else assert.ok(d?.pack && d.atlas_slug && d.table && d.licence_class, `${l.id}: drafted_from`);
    assert.ok("evidence" in l && "approved" in l, `${l.id}: evidence and approved are there, even when null`);
    assert.deepEqual(l.countries, [files[p].country], `${l.id}: keyed by where the data is`);
    assert.ok(l.id.startsWith(`${p}.${id}.`), l.id);
  }
});
// Since 13 Dec a draft may carry practice rows Rob chose from the EIA practice packs: each names its pack and source,
// and its check's note says so; every other note still sets nothing.
t("a draft sets no figure without a source: practice rows name their EIA pack, and every note says where its distance comes from", () => {
  for (const p of DRAFTS) {
    const f = files[p];
    const fromPractice = new Set();
    for (const r of f.practice) {
      assert.match(r.from_pack, /^claude\/practice-[a-z-]+-\d{4}-\d{2}-\d{2}\.md$/, `${p} ${r.checks}: from_pack`);
      assert.ok(r.why && r.source, `${p} ${r.checks}: why and source`);
      for (const id of r.checks) fromPractice.add(id);
    }
    for (const n of f.practice_notes) {
      if (fromPractice.has(n.check)) { assert.equal(n.reach, "practice", `${p} ${n.check}`); assert.match(n.taken_from, /^EIA practice/); continue; }
      assert.ok(["Tobler's default", "reads the site: no reach"].includes(n.reach), `${p} ${n.check}: ${n.reach}`);
      assert.ok(["UK practice", "Tobler's default", "Tobler's default, no source recorded"].includes(n.taken_from), `${p} ${n.check}`);
      assert.ok(!("reach_km" in n) && !("must" in n), `${p} ${n.check}: a note sets nothing`);
    }
  }
});
t("a draft's gap says its kind, and its words are fit for a card", () => {
  for (const p of DRAFTS) for (const list of Object.values(files[p].gaps)) for (const g of list) {
    assert.ok(KINDS.includes(g.gap), `${g.id}: ${g.gap}`);
    assert.ok(g.pending && !/\bRob\b/.test(`${g.pending} ${g.ask || ""}`), `${g.id}: ${g.pending}`);
    if (g.not_published) assert.equal(g.gap, "no_source_found", g.id);
  }
});
t("a province's or state's line names real outlines, and a held licence is never a layer", () => {
  for (const p of DRAFTS) {
    const names = new Set(json(`data/ref/${p}-areas.json`).features.map((f) => f.properties.name));
    for (const l of [...Object.values(files[p].bindings).flat(), ...Object.values(files[p].gaps).flat()]) {
      for (const n of l.in || []) assert.ok(names.has(n), `${l.id}: ${n}`);
      if (l.in) assert.deepEqual(l.countries, [files[p].country], l.id);
    }
    for (const list of Object.values(files[p].gaps)) for (const g of list) assert.notEqual(g.gap, "waits_on_outlines", g.id);
    const held = Object.values(files[p].gaps).flat().filter((g) => g.gap === "licence_unconfirmed").flatMap((g) => (g.records || []).map((r) => r.atlas_id));
    for (const l of Object.values(files[p].bindings).flat()) assert.ok(!held.includes(l.atlas_id), `${l.id} is held for its licence`);
  }
});
t("every check that runs in a draft's country is counted, and the coverage figure adds up", () => {
  for (const p of DRAFTS) {
    // Sea checks aren't counted, with lines or without (step c, 7 Dec); one with lines still runs, so keeps its note.
    const f = files[p], runs = f.checks_here.filter((r) => !["not_here", "sea", "sea_not_drafted"].includes(r.state));
    assert.equal(f.coverage.applies, runs.length);
    assert.equal(f.coverage.with_layer, runs.filter((r) => r.state !== "gap").length);
    assert.equal(new Set(f.practice_notes.map((n) => n.check)).size, runs.length + f.checks_here.filter((r) => r.state === "sea").length);
  }
});
t("widening a check to a draft's country keeps the UK's box first, so UK sites are tested as before", () => {
  const frozen = json(FROZEN).checks;
  for (const c of checksFile.checks) {
    const old = frozen.find((x) => x.id === c.id)?.applies || {};
    if (c.applies?.where_any && old.where) assert.deepEqual(c.applies.where_any[0], old.where, c.id);
    if (old.countries) assert.deepEqual(c.applies.countries.slice(0, old.countries.length), old.countries, c.id);
    if (c.applies?.in_for) assert.deepEqual(c.applies.in_for, ["United Kingdom"], c.id);
  }
});
t("the drafts are what the script makes from scripts/draft-config/ (edit map.json and rerun, not the files)", () => {
  const r = spawnSync(process.execPath, ["scripts/draft-country-config.mjs", "--check"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

t("NL, AU and the US are labelled experimental from one line; the UK, world and European files alone aren't (H1)", () => {
  assert.equal(experimentalLine([{ country: "uk", status: "evaluated" }, { country: "world", status: "draft" }, { country: "eu", status: "draft" }]), null);
  assert.equal(experimentalLine(undefined), null);
  assert.match(experimentalLine([{ country: "uk", status: "evaluated" }, { country: "nl", status: "draft" }]), /^Experimental: Tobler's checks for the Netherlands are a draft, not yet tested against real projects there/);
  assert.match(experimentalLine([{ country: "us", status: "draft" }, { country: "au", status: "draft" }]), /for Australia and the United States are drafts/);
  assert.equal(experimentalWords("au"), experimentalLine([{ country: "au", status: "draft" }]));
  assert.equal(experimentalWords("uk"), null);
  // Each experimental part is a draft in its file, and the UK isn't one; a part evaluated later drops the label.
  for (const p of EXPERIMENTAL_PARTS) assert.notEqual(JSON.parse(readFileSync(configPath(p), "utf8")).status, "evaluated", p);
  assert.equal(experimentalLine([{ country: "nl", status: "evaluated" }]), null);
});

console.log(`countryconfig: ${n} passed`);
