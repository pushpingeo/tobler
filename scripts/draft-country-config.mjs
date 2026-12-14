// Configuration step (b), 7 Dec 2026: machine-made draft templates for the Netherlands and Australia
// (design: claude/configuration-design.md, sections C, D and G, in the claude.ai project).
//   node scripts/draft-country-config.mjs           write catalogue/config/nl.json and au.json, and the lines they need
//                                                    in checks.json (where a check applies, bound_in) and eu.json
//   node scripts/draft-country-config.mjs --check   change nothing; fail if any file would change
// Inputs, all in scripts/draft-config/:
//   map.json           the one hand-made input: which atlas record answers which check, and what is known where none
//                      does. Taken from the atlas chat's table of 5 Dec and its pack replies of 30 Nov.
//   atlas-records.json the atlas's curated records (id by the atlas's own rule, title, publisher, licence as stated),
//                      written by extract-atlas-records.py from the atlas repo's vocab/seeds.
//   evidence.json      live reads of each layer (fields and values seen), from the atlas-probe Action
//                      (read-probe-log.mjs turns a probe's log into entries).
// And the region outlines, data/ref/<part>-areas.json (scripts/build-region-areas.mjs, 7 Dec): a layer or gap for some
// provinces or states says which (in, or not_in for the rest), and the names are checked against the outlines.
// What it writes is labelled line by line: every layer says which pack, table and atlas record it came from, its
// licence as stated, and what the live read saw. No distance is set: practice stays empty, so every reach and must is
// Tobler's default (taken from UK practice where its why says so), and practice_notes says so per check. Gaps are lines
// with a kind: not looked yet, no source found, a download only, a licence not yet confirmed, or a source whose meaning
// differs from the check's. Status draft: not reviewed, not evaluated (configuration rule 6).
// Idempotent: run it twice and nothing changes. Edit map.json and rerun, rather than editing nl.json or au.json by hand,
// while they're drafts.
import { readFileSync, writeFileSync } from "node:fs";
import { classifyLicence } from "../js/licence.js";
import { KINDS, ID_SCHEME } from "../js/countryconfig.js";

const DIR = "scripts/draft-config";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const map = read(`${DIR}/map.json`);
const atlas = read(`${DIR}/atlas-records.json`);
const evidence = read(`${DIR}/evidence.json`);
const CHECKS = "catalogue/config/checks.json";
const checksFile = read(CHECKS);
const eu = read("catalogue/config/eu.json");
const world = read("catalogue/config/world.json");
const byId = new Map(checksFile.checks.map((c) => [c.id, c]));
const ON = "2026-12-07";
const DRAFT_VERSION = "0.1";

const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const listWords = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const contains = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
const fail = (m) => { throw new Error(`draft-country-config: ${m}`); };

function record(slugName) {
  const r = atlas.records[slugName];
  if (!r) fail(`map.json names ${slugName}, which isn't in atlas-records.json`);
  // A licence Rob has ruled on (map.json licence_overrides; R4, 14 Dec: a CC BY record whose service says "All rights
  // reserved" is unknown). The run reads the ruling; the atlas's text and the ruling's reason stay in drafted_from.
  const o = map.licence_overrides?.[slugName];
  return o ? { ...r, licence: o.licence, licence_ruling: { stated: o.stated, why: o.why, by: o.by } } : r;
}
// A licence as the atlas quotes it, cut to its first sentence where that keeps the licence's name.
function licenceText(r) {
  const t = String(r.licence || "").trim();
  return t || "not stated";
}
function from(r, slugName, extra = {}) {
  const lic = licenceText(r);
  return { pack: r.file, atlas_slug: slugName, table: map.table, licence_class: classifyLicence(lic).class, ...extra };
}
// The outlines a country's regions are matched on (invariant 2). A name in a line must be one of them.
const regionNames = (part) => {
  try { return JSON.parse(readFileSync(`data/ref/${part}-areas.json`, "utf8")).features.map((f) => f.properties.name); }
  catch { return []; }
};
function regionsOf(part, cc, x, what) {
  if (!x.in && !x.not_in) return null;
  const all = regionNames(part);
  for (const n of [...(x.in || []), ...(x.not_in || [])]) if (!all.includes(n)) fail(`${what}: ${n} isn't one of ${cc.country}'s outlines (data/ref/${part}-areas.json)`);
  return x.in || all.filter((n) => !x.not_in.includes(n));
}
// What the live read saw for a layer, kept to the fields its line uses.
function evidenceFor(atlasId, used) {
  const reads = evidence.layers[atlasId];
  if (!reads) return null;
  const runs = [...new Set(reads.map((e) => e.run || evidence.run))];
  return {
    probe: `atlas-probe run${runs.length > 1 ? "s" : ""} ${runs.join(", ")}, ${evidence.on}`,
    reads: reads.map((e) => ({ box: e.box, returned: e.returned, read: e.read, ...(e.answer_cut ? { answer_cut: true } : {}),
      fields_missing: used.filter((f) => e.read && !e.fields_seen.includes(f)),
      values_seen: Object.fromEntries(used.filter((f) => e.values_seen[f]).map((f) => [f, e.values_seen[f]])) })),
  };
}

function layerLine(part, cc, checkId, L, n) {
  // A policy line (14 Dec, NL national sites): no layer, a stated rule with the document it rests on, answered as
  // "none" with the rule's words, as the UK's Wales Green Belt line (js/checks.js reads policy).
  if (L.policy) {
    if (!L.policy_record?.title || !L.policy_record?.publisher || !L.policy_record?.licence) fail(`${checkId}: a policy line needs policy_record's title, publisher and licence`);
    return { id: `${part}.${checkId}.${slug(cc.country)}-policy`, region: cc.country, policy: L.policy, record: { ...L.policy_record, as_of: ON },
      countries: [cc.country], role: "primary", drafted_from: { table: map.table, ...(L.note ? { note: L.note } : {}) }, evidence: null, approved: null };
  }
  const r = record(L.record);
  const used = [L.fields?.name, L.fields?.code, L.fields?.class, ...(L.fields?.keep || []), L.filter?.field].filter(Boolean);
  const ev = evidenceFor(r.atlas_id, [...new Set(used)]);
  if (ev) for (const x of ev.reads) if (x.fields_missing.length) fail(`${checkId}: ${L.record} was read live without ${x.fields_missing.join(", ")}`);
  if (L.kind != null && !KINDS.includes(L.kind)) fail(`${checkId}: ${L.record} has kind ${L.kind} (known: ${KINDS.join(", ")})`);
  if (L.id_scheme != null && !(ID_SCHEME.test(L.id_scheme) && L.fields?.code)) fail(`${checkId}: ${L.record} has id_scheme ${L.id_scheme} (lower-case words with hyphens, on a layer with a code)`);
  const regions = regionsOf(part, cc, L, `${checkId}: ${L.record}`);
  const id = `${part}.${checkId}.${n > 1 ? slug(L.record.replace(new RegExp(`^${part}-`), "")) : slug(regions ? regions.join(" ") : cc.country)}`;
  return {
    // The region a card shows in brackets: the province or state where there's one, else the country.
    id, region: regions?.length === 1 ? regions[0] : cc.country, atlas_id: r.atlas_id,
    record: { title: r.title, publisher: r.publisher, licence: licenceText(r), as_of: ON },
    fields: L.fields,
    // What the check reports for this layer, and the numbering its codes belong to (identity review, 7 Dec): set in
    // map.json, checked against js/countryconfig.js.
    ...(L.kind ? { kind: L.kind } : {}),
    ...(L.id_scheme ? { id_scheme: L.id_scheme } : {}),
    ...(L.name_is_label ? { name_is_label: true } : {}),
    ...(L.filter ? { filter: L.filter } : {}),
    // A class field's values put into words (as the UK's peat layers): values not named are left out (js/checks.js).
    ...(L.classes ? { classes: L.classes } : {}),
    // A province's or state's layer answers only where the site's reach touches that region's outline (7 Dec).
    ...(regions ? { in: regions } : {}),
    countries: [cc.country],
    // At sea a site has no country yet, so the record's own box decides there (as the UK's offshore layers' extent).
    ...(L.sea ? { where: r.bbox } : {}),
    // Data traits, as the UK's layers carry them: dense (fetched only to the check's own reach), partial, coarse.
    ...Object.fromEntries(["dense", "partial", "coarse"].filter((k) => L[k]).map((k) => [k, true])),
    role: "primary",
    drafted_from: from(r, L.record, { ...(L.note ? { note: L.note } : {}), ...(r.terms ? { atlas_terms: r.terms } : {}), ...(r.licence_note ? { atlas_licence_note: r.licence_note } : {}), ...(r.licence_ruling ? { licence_ruling: r.licence_ruling } : {}) }),
    evidence: ev,
    approved: null,
  };
}

const KIND = {
  not_looked_yet: (cc, g) => `Tobler hasn't looked for ${/^[aeiou]/i.test(cc.adjective) ? "an" : "a"} ${cc.adjective} source yet${g.also ? ` (${g.also})` : ""}`,
  no_source_found: (cc, g) => g.text,
  download_only: (cc, g) => g.text,
  meaning_differs: (cc, g) => g.text,
  licence_unconfirmed: (cc, g) => g.text,
  // A register that exists but isn't open (EIA practice, 13 Dec: NSW AHIMS, the Tasmanian Aboriginal Heritage Register):
  // not checked, and the line says who to ask. A search there is still needed.
  restricted: (cc, g) => g.text,
};
function gapLine(part, cc, checkId, g) {
  if (!KIND[g.kind]) fail(`${checkId}: gap kind ${g.kind}`);
  const records = (g.records || []).map((s) => { const r = record(s); return { atlas_slug: s, atlas_id: r.atlas_id, title: r.title, licence_class: classifyLicence(licenceText(r)).class }; });
  const regions = regionsOf(part, cc, g, `${checkId}: a ${g.kind} gap`);
  return {
    id: `${part}.${checkId}.${g.kind.replace(/_/g, "-")}${g.in ? `-${slug(g.in.join(" "))}` : g.not_in ? "-elsewhere" : ""}`,
    region: regions?.length === 1 ? regions[0] : cc.country,
    pending: KIND[g.kind](cc, g),
    ...(g.not_published ? { not_published: true } : {}),
    ...(g.kind === "restricted" ? { restricted: true } : {}),
    ...(g.ask ? { ask: g.ask } : {}),
    ...(regions ? { in: regions } : {}),
    countries: [cc.country],
    gap: g.kind,
    ...(records.length ? { records } : {}),
    drafted_from: { table: map.table },
  };
}

// Does a check apply on land somewhere in this country, by where it applies (a box only narrows; the country test is
// on real outlines at run time)? US- and UK-only checks don't, unless the draft widens them.
function appliesIn(c, cc) {
  const a = c.applies || {};
  if (a.setting === "offshore") return false;
  if (a.countries?.length && !a.countries.includes(cc.country)) return false;
  if (a.where && !overlaps(a.where, cc.box)) return false;
  if (a.where_any && !a.where_any.some((b) => overlaps(b, cc.box))) return false;
  return true;
}
// Does a line in world.json or eu.json answer for this country (on land)?
function wideLineFits(l, cc) {
  if (l.not_countries?.includes(cc.country)) return false;
  if (l.countries?.length && !l.countries.includes(cc.country)) return false;
  if (l.where && !overlaps(l.where, cc.box)) return false;
  if (l.setting === "offshore") return false;
  return true;
}

// Widen a check to a country the draft gives it lines in: the country joins applies.countries, and its box joins
// where it applies (a single where becomes where_any, the old box first, which is the same test for every site the
// old box let in).
function widen(c, cc) {
  const a = c.applies;
  const changes = [];
  if (a.countries?.length && !a.countries.includes(cc.country)) { a.countries.push(cc.country); changes.push("countries"); }
  if (a.where && !contains(a.where, cc.box)) {
    const { where, ...rest } = a;
    c.applies = { ...rest, where_any: [where, cc.box] };
    changes.push("where_any");
  } else if (a.where_any && !a.where_any.some((b) => contains(b, cc.box))) { a.where_any.push(cc.box); changes.push("where_any"); }
  // A check for some UK councils only (in) keeps that limit for UK sites; elsewhere its own lines decide.
  if (a.in && !c.applies.in_for) { c.applies.in_for = ["United Kingdom"]; changes.push("in_for"); }
  return changes;
}

// What the country's regions are, for the file's reader (as uk.json's regions): which outlines, and what in means.
function regionsAbout(part, cc) {
  let about = null;
  try { about = JSON.parse(readFileSync(`data/ref/${part}-areas.json`, "utf8")).about; } catch {}
  if (!about) return null;
  return {
    about: `Which ${cc.regions_word}'s layers a site gets is decided on real outlines (invariant 2): data/ref/${part}-areas.json, ${about.source} (${about.editions.join("; ")}), ${about.simplified}, ${about.licence}, built by scripts/build-region-areas.mjs. in: the ${cc.regions_word === "province" ? "provinces" : "states and territories"} a line covers; it's used when the site's footprint, grown by the check's reach, touches one of them (js/ukareas.js). A site on land in ${cc.country} is always in one.`,
    names: regionNames(part),
    attribution: about.attribution,
  };
}

const out = {};
const log = [];
// The wider layers the Netherlands no longer reads: the EEA's Natura 2000 and CDDA services time out from cloud
// machines (fault 20); RVO's layer answers for the Netherlands instead (Rob, 7 Dec).
const SKIP = { Netherlands: ["eu.bio.sac.eu-not-uk-since-2021", "eu.bio.spa.eu-not-uk-since-2021", "eu.bio.national-sites.europe-outside-the-uk-cdda"] };
for (const [country, ids] of Object.entries(SKIP)) for (const id of ids) {
  const line = Object.values(eu.bindings).flat().find((l) => l.id === id) || fail(`eu.json has no ${id}`);
  line.not_countries = line.not_countries || [];
  if (!line.not_countries.includes(country)) { line.not_countries.push(country); log.push(`${id}: not ${country}`); }
}

for (const [part, cc] of Object.entries(map.countries)) {
  const bindings = {}, gaps = {};
  for (const [checkId, m] of Object.entries(cc.checks)) {
    const c = byId.get(checkId) || fail(`${checkId} isn't a check`);
    const layers = m.layers || [];
    if (layers.length) bindings[checkId] = layers.map((L) => layerLine(part, cc, checkId, L, layers.length));
    if (m.gaps?.length) gaps[checkId] = m.gaps.map((g) => gapLine(part, cc, checkId, g));
    // A check widened to a new country must not let another country's land layer answer there: every line in its other
    // files says where it applies by outline (in, countries), or is a sea or wider layer (radon's UK grid had neither, 7 Dec).
    for (const f of c.bound_in.filter((x) => x !== part && !["world", "eu"].includes(x))) {
      const other = read(`catalogue/config/${f}.json`);
      for (const l of [...(other.bindings[checkId] || []), ...(other.gaps[checkId] || [])])
        if (!l.in && !l.countries?.length && !l.not_countries?.length && !["sea", "offshore"].includes(l.setting) && !(c.applies?.setting === "sea"))
          fail(`${l.id} says nothing about where it applies but its box; widening ${checkId} to ${cc.country} would let it answer there`);
    }
    const changed = widen(c, cc);
    if (changed.length) log.push(`${checkId}: widened to ${cc.country} (${changed.join(", ")})`);
    if (!c.bound_in.includes(part)) { c.bound_in.push(part); log.push(`${checkId}: bound_in + ${part}`); }
  }
  for (const id of Object.keys(cc.not_here)) if (cc.checks[id]) fail(`${id} is both mapped and not here in ${part}`);

  // Every check that applies here: answered by this file, by world.json or eu.json, a gap, or not here.
  const rows = [];
  for (const c of checksFile.checks) {
    if (cc.not_here[c.id]) { rows.push({ check: c.id, state: "not_here", why: cc.not_here[c.id] }); continue; }
    if (!appliesIn(c, cc)) continue;
    // Sea checks aren't counted, with lines or without: the figure is for a site on land, and a site at sea has no
    // country yet (plan, Next 1). One with lines in map.json is listed as "sea" (7 Dec, step c: AU's marine protected
    // areas had been counted, against this file's own coverage note; js/configview.js counts the same way).
    if (["sea", "offshore"].includes(c.applies?.setting)) { rows.push({ check: c.id, ...(cc.checks[c.id] ? { must: !!c.default?.must, state: "sea" } : { state: "sea_not_drafted" }) }); continue; }
    const own = bindings[c.id]?.length ? "layer" : null;
    const wide = [world, eu].some((f) => (f.bindings[c.id] || []).some((l) => wideLineFits(l, cc))) ? "wider layer" : null;
    // A world or European gap (no layer anywhere yet: nearest dwellings, 14 Dec) is this country's gap too.
    const gap = gaps[c.id]?.length || [world, eu].some((f) => (f.gaps?.[c.id] || []).some((l) => wideLineFits(l, cc))) ? "gap" : null;
    if (!own && !wide && !gap) fail(`${c.id} applies in ${cc.country} with nothing in map.json, world.json or eu.json: give it a gap or say it's not here`);
    rows.push({ check: c.id, must: !!c.default?.must, state: own ? "layer" : wide ? "wider layer" : "gap", ...(own && gap ? { partly: true } : {}) });
  }
  const runs = rows.filter((r) => !["not_here", "sea", "sea_not_drafted"].includes(r.state));
  const runsHere = (id) => runs.some((r) => r.check === id);
  const answered = runs.filter((r) => r.state !== "gap");
  const must = runs.filter((r) => r.must), mustAnswered = must.filter((r) => r.state !== "gap");
  // Per province or state: a check has a layer there when one of this file's layers covers it (no in, or in naming it)
  // or a world or European one does. The country's figure counts a layer anywhere in it.
  const names = regionNames(part);
  // Practice (13 Dec): rows Rob chose from the EIA practice packs, in map.json with their source; a row's reach is the
  // check's default unless the row says otherwise (no country figure is set without a source). must_in names the
  // states or provinces where the check is a must, on the region outlines.
  const practiceRows = (cc.practice || []).map((r) => {
    for (const id of r.checks) { const c = byId.get(id) || fail(`practice names ${id}, which isn't a check`); if (!runsHere(id)) fail(`practice for ${id}, which doesn't run in ${cc.country}`); }
    if (!r.source || !r.why || !r.from_pack) fail(`a practice row for ${r.checks.join(", ")} needs why, source and from_pack`);
    for (const n of r.must_in || []) if (!names.includes(n)) fail(`practice: ${n} isn't one of ${cc.country}'s outlines`);
    const c = byId.get(r.checks[0]);
    return { checks: r.checks, reach_km: r.reach_km || c.default.reach_km, must: r.must ?? !!c.default.must, ...(r.must_in ? { must_in: r.must_in, must_in_why: r.must_in_why || null } : {}),
      why: r.why, basis: r.basis || null, source: r.source, from_pack: r.from_pack };
  });
  const inPractice = new Map(practiceRows.flatMap((r) => r.checks.map((id) => [id, r])));
  const ownIn = (id, n) => (bindings[id] || []).some((l) => !l.in || l.in.includes(n));
  const by_region = Object.fromEntries(names.map((n) => {
    const has = runs.filter((r) => r.state === "wider layer" || ownIn(r.check, n));
    // A must in some regions only (practice's must_in, as js/configview.js counts it).
    return [n, { with_layer: has.length, must_with_layer: has.filter((r) => r.must || inPractice.get(r.check)?.must_in?.includes(n)).length }];
  }));
  const span = (k) => { const v = Object.values(by_region).map((x) => x[k]); return Math.min(...v) === Math.max(...v) ? `${v[0]}` : `${Math.min(...v)} to ${Math.max(...v)}`; };
  const coverage = {
    about: `checks that apply to a site on land in ${cc.country} (sea-only checks aren't counted: a site at sea has no country yet), and how many have a layer (this file's, or a world or European one) somewhere in the country; by_region counts them for a site in each ${cc.regions_word}, since a ${cc.regions_word}'s layer answers only there. A layer can still leave part of a check not checked (partly). Counted by the script from where each check applies, not from a run`,
    applies: runs.length, with_layer: answered.length, partly: runs.filter((r) => r.partly).length,
    must: must.length, must_with_layer: mustAnswered.length,
    figure: `${answered.length} of ${runs.length} checks have a layer; ${mustAnswered.length} of ${must.length} must-checks`
      + (names.length ? `; for a site in any one ${cc.regions_word}, ${span("with_layer")} of ${runs.length} and ${span("must_with_layer")} of ${must.length}` : ""),
    ...(names.length ? { by_region } : {}),
  };

  // A note per check that runs here, saying where its distance and must come from.
  // Sea checks with lines still run (for a site at sea, or on land near the coast), so they keep their note.
  const practice_notes = [...runs, ...rows.filter((r) => r.state === "sea")].sort((a, b) => rows.indexOf(a) - rows.indexOf(b)).map((r) => {
    const c = byId.get(r.check);
    const why = c.default?.why || null;
    const touched = cc.checks[r.check]?.touched_by;
    const pr = inPractice.get(r.check);
    if (pr) return { check: r.check, reach: "practice", taken_from: `EIA practice (${pr.from_pack})`, why: pr.why, [`${cc.adjective.toLowerCase()}_source`]: pr.source, ...(touched ? { touched_by: touched } : {}) };
    return {
      check: r.check,
      reach: c.answer === "value_at_site" ? "reads the site: no reach" : "Tobler's default",
      taken_from: !why ? "Tobler's default, no source recorded" : /\bUK\b|CIEEM|Scotland|Scottish|England|Wales|British|NatureScot|Historic England/.test(why) ? "UK practice" : "Tobler's default",
      ...(why ? { why } : {}),
      [`${cc.adjective.toLowerCase()}_source`]: "not looked yet",
      ...(touched ? { touched_by: touched } : {}),
    };
  });

  out[part] = {
    schema: "tobler-config/1",
    about: `${cc.country}: a machine-made draft (configuration step b). Layers keyed by where the data is, from the atlas's ${cc.country} records; ${practiceRows.length ? "practice rows only where Rob chose them from the EIA practice packs (13 Dec), otherwise Tobler's default" : "no practice of its own yet, so every distance is Tobler's default"}.`,
    part,
    country: cc.country,
    version: DRAFT_VERSION,
    status: "draft",
    how: `machine-made by scripts/draft-country-config.mjs from scripts/draft-config/ (the atlas's seed records at ${atlas.atlas_commit.slice(0, 7)}, the atlas chat's table of 5 Dec, live reads of ${ON}); not reviewed, not evaluated`,
    drafted: { on: ON, by: "scripts/draft-country-config.mjs", atlas_commit: atlas.atlas_commit, table: map.table, probe_runs: evidence.runs || [evidence.run] },
    regions: regionsAbout(part, cc),
    coverage,
    regime_note: cc.regime_note,
    practice: practiceRows,
    practice_about: practiceRows.length
      ? `${practiceRows.length} ${cc.adjective} practice row${practiceRows.length > 1 ? "s" : ""}, each from the EIA practice packs (13 Dec) and chosen by Rob; every other check runs at Tobler's default (its why says when that is UK practice). touched_by marks the rows an open call would change: regime (an optional assessment regime on practice rows).`
      : `No ${cc.adjective} figure is set. Each check runs at Tobler's default (its why says when that is UK practice). touched_by marks the rows an open call would change: regime (an optional assessment regime on practice rows).`,
    practice_notes,
    bindings,
    gaps,
    gap_kinds: {
      not_looked_yet: "Tobler hasn't looked for a source here yet",
      no_source_found: "looked: no published source found (not_published where it isn't published as data at all)",
      licence_unconfirmed: "a source exists, but its licence isn't confirmed for commercial use; held until it is",
      download_only: "published as a download only; hosting it is Rob's call",
      meaning_differs: "a source exists but measures something else; see candidates",
      restricted: "a register exists but isn't open: not checked, and the line says who to ask (EIA practice, 13 Dec)",
    },
    not_here: cc.not_here,
    candidates: cc.candidates.map((k) => ({ ...k, records: k.records.map((s) => ({ atlas_slug: s, atlas_id: record(s).atlas_id, title: record(s).title, licence_class: classifyLicence(licenceText(record(s))).class })), runs: false })),
    checks_here: rows,
  };
}

const check = process.argv.includes("--check");
const files = { [CHECKS]: checksFile, "catalogue/config/eu.json": eu, ...Object.fromEntries(Object.entries(out).map(([p, f]) => [`catalogue/config/${p}.json`, f])) };
let differ = 0;
for (const [path, obj] of Object.entries(files)) {
  const text = JSON.stringify(obj, null, 1) + "\n";
  let old = null;
  try { old = readFileSync(path, "utf8"); } catch {}
  if (old === text) continue;
  differ++;
  if (check) console.log(`would change ${path}`);
  else writeFileSync(path, text);
}
for (const l of log) console.log(l);
for (const [p, f] of Object.entries(out)) console.log(`${p}: ${f.coverage.figure}; ${Object.values(f.bindings).flat().length} layers, ${Object.values(f.gaps).flat().length} gaps, ${f.candidates.length} candidates`);
if (check && differ) process.exit(1);
