// The read-only screen view (configuration step 3, 7 Dec 2026; design: claude/configuration-design.md, G step 3).
// What Tobler checks in a country, worked out from catalogue/config/ itself, so the view can't drift from what a run
// reads: each check that applies there, the layer that answers it (publisher, licence, evidence read), the gaps and
// why, and the coverage figure per region. One function for every country: the UK's file has no checks_here or
// coverage, and the NL and AU drafts' own (made by scripts/draft-country-config.mjs) are a second opinion that
// test/configview.test.mjs holds this to.
//
// Counting rules, the same as the drafts':
//   - A check applies in a country by where it applies (applies.countries, and its box against the country's box: a
//     box only narrows; at run time the country is decided on real outlines).
//   - Sea and offshore checks are shown apart and not counted: the figure is for a site on land (a site at sea has no
//     country yet, plan Next 1).
//   - A check has a layer in a region when one of the country's own layers covers the region (no `in`, or `in` naming
//     it) or a world or European layer answers in the country. "Partly" means the country file has a gap line for it
//     too: part of what the check asks isn't answered.
//   - It's a count of what has a layer, not an evaluation (configuration rule 6).

import { classifyLicence, licenceBlock } from "./licence.js";

// The countries with a view. box: the country's box, only to narrow which checks apply (the drafts' boxes, from
// scripts/draft-config/map.json, tested equal). regions: the outlines a line's `in` names; nl and au read theirs from
// the file (regions.names); the UK's nations are listed (its councils are in `in` too, for a few local layers).
export const VIEW_COUNTRIES = {
  uk: { country: "United Kingdom", box: [-8.7, 49.8, 1.8, 60.9], regions_word: "nation", regions_plural: "nations",
        regions: ["England", "Scotland", "Wales", "Northern Ireland"] },
  nl: { country: "Netherlands", box: [3, 50.7, 7.3, 53.7], regions_word: "province", regions_plural: "provinces" },
  au: { country: "Australia", box: [112, -44.5, 154.5, -9], regions_word: "state", regions_plural: "states and territories" },
  // The US (H2, 14 Dec): us.json is edited by hand, so its coverage is this view's, written into the file and held
  // equal by test/configview.test.mjs. Its box is the US checks' own (Alaska and Hawaii in; only narrows).
  us: { country: "United States of America", box: [-180, 13, -60, 72], regions_word: "state", regions_plural: "states" },
};

const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const SEA = ["sea", "offshore"];

// Does a check apply on land somewhere in the country (as the drafting script's appliesIn)?
export function appliesIn(c, cc) {
  const a = c.applies || {};
  if (a.setting === "offshore") return false;
  if (a.countries?.length && !a.countries.includes(cc.country)) return false;
  if (a.where && !overlaps(a.where, cc.box)) return false;
  if (a.where_any && !a.where_any.some((b) => overlaps(b, cc.box))) return false;
  return true;
}
// Does a world or European line answer in the country? sea: whether to accept sea lines (for sea checks).
function wideLineFits(l, cc, sea = false) {
  if (l.not_countries?.includes(cc.country)) return false;
  if (l.countries?.length && !l.countries.includes(cc.country)) return false;
  if (l.where && !overlaps(l.where, cc.box)) return false;
  if (!sea && l.setting === "offshore") return false;
  return true;
}
// Where a check applies within the country, when its applies.in limits it (UK: SSSI risk zones in England; rights of
// way in England and Wales; four councils' own records). in_for says which countries the limit is for.
function appliesInRegions(c, cc) {
  const a = c.applies || {};
  if (!a.in) return null;
  if (a.in_for && !a.in_for.includes(cc.country)) return null;
  return a.in;
}

// A line's coverage within the country, in words and as region names (null: the whole country).
function lineScope(l, cc) {
  if (l.in?.length) return { regions: l.in, words: l.in.join(", ") };
  if (l.countries?.length) return { regions: null, words: l.countries.includes(cc.country) ? cc.country : l.countries.join(", ") };
  if (l.region) return { regions: null, words: l.region };
  return { regions: null, words: cc.country };
}
const covers = (l, region) => !l.in || l.in.includes(region);

// What a layer is, for the reader: title, publisher, licence and its class, as of, how it was read.
function layerRow(l, file, cc) {
  const r = l.record || {};
  const osm = !!l.osm;
  const licence = osm ? "ODbL 1.0 (© OpenStreetMap contributors)" : (r.licence || null);
  const lc = l.drafted_from?.licence_class || classifyLicence(licence).class;
  const reads = l.evidence?.reads || [];
  return {
    id: l.id,
    file,
    role: l.role || "primary",
    scope: lineScope(l, cc).words,
    regions: lineScope(l, cc).regions, // null: the whole country
    title: osm ? `OpenStreetMap: ${l.osm.replace(/[-_]/g, " ")} (Tobler's copy, public Overpass as a fallback)` : (r.title || l.id),
    publisher: osm ? "OpenStreetMap contributors" : (r.publisher || null),
    licence: licence || "not stated",
    licence_class: lc,
    left_out: licenceBlock(lc) || null, // non-commercial and Esri: off unless the person switches them on
    as_of: r.as_of || null,
    filter: l.filter || null,
    fields: l.fields || null,
    traits: ["dense", "coarse", "partial"].filter((t) => l[t]),
    evidence: reads.length ? {
      probe: l.evidence.probe || null,
      reads: reads.length,
      features_read: reads.reduce((s, x) => s + (x.read || 0), 0),
      fields_missing: [...new Set(reads.flatMap((x) => x.fields_missing || []))],
      fields_seen: [...new Set(reads.flatMap((x) => Object.keys(x.values_seen || {})))],
    } : null,
    note: l.drafted_from?.note || null,
    // A policy line answers from a plan, with no layer (Green Belt in Wales and Northern Ireland, 9 Dec).
    policy: l.policy || null,
  };
}

// What a gap is, for the reader: where, the kind in words, the reason, who to ask.
function gapRow(g, file, kinds, cc) {
  const kind = g.gap || (g.not_published ? "not_published" : "no_layer_yet");
  const words = {
    not_published: "not published as data",
    no_layer_yet: "no layer in Tobler's data yet",
    ...(kinds || {}),
  };
  return { id: g.id, file, scope: lineScope(g, cc).words, regions: lineScope(g, cc).regions, kind, kind_words: words[kind] || kind, reason: g.pending, ask: g.ask || null };
}

// Reach and must, and where they come from: the country's practice row if it has one, else Tobler's default (its why
// says when that is UK practice; the drafts' practice_notes say so per check).
function reachOf(c, file) {
  const row = (file.practice || []).find((p) => (p.checks || []).includes(c.id) || p.check === c.id);
  const note = (file.practice_notes || []).find((n) => n.check === c.id);
  const d = c.default || {};
  if (row) {
    return { reach_km: row.reach_km ?? d.reach_km ?? null, must: row.must ?? !!d.must, ...(row.must_in ? { must_in: row.must_in, must_in_why: row.must_in_why || null } : {}), from: `${file.country} practice`,
      why: row.why || d.why || null, source: row.source || null, basis: row.basis ?? null,
      same_as_default: JSON.stringify(row.reach_km ?? d.reach_km) === JSON.stringify(d.reach_km) && (row.must ?? !!d.must) === !!d.must };
  }
  return { reach_km: d.reach_km ?? null, must: !!d.must, from: "Tobler's default",
    taken_from: note?.taken_from || null, why: d.why || null, source: null, local_source: note ? Object.entries(note).find(([k]) => k.endsWith("_source"))?.[1] ?? null : null,
    touched_by: note?.touched_by || null, no_reach: c.answer === "value_at_site" };
}

// files: { checks, uk, world, eu, us, nl, au } as read. part: "uk", "nl" or "au". regionNames: the names in the
// country's outlines (nl and au: from the file's regions.names when not given).
export function countryView(files, part, { regionNames } = {}) {
  const cc = VIEW_COUNTRIES[part];
  if (!cc) throw new Error(`configview: no view for ${part}`);
  const file = files[part];
  const checksFile = files.checks;
  const regions = regionNames || cc.regions || file.regions?.names || [];
  const wide = ["world", "eu"].map((p) => [p, files[p]]);
  const topics = new Map((checksFile.topics || []).map((t) => [t.id, t.label]));

  const rows = [], notHere = [], sea = [], local = [];
  for (const c of checksFile.checks) {
    const base = { id: c.id, label: c.label, topic: c.topic, topic_label: topics.get(c.topic) || c.topic, answer: c.answer };
    if (file.not_here?.[c.id]) { notHere.push({ ...base, why: file.not_here[c.id] }); continue; }
    if (!appliesIn(c, cc)) continue;
    const isSea = SEA.includes(c.applies?.setting);
    const own = file.bindings?.[c.id] || [];
    const ownGaps = file.gaps?.[c.id] || [];
    const wideLines = wide.flatMap(([p, f]) => (f.bindings?.[c.id] || []).filter((l) => wideLineFits(l, cc, isSea)).map((l) => [p, l]));
    const wideGaps = wide.flatMap(([p, f]) => (f.gaps?.[c.id] || []).filter((l) => wideLineFits(l, cc, isSea)).map((l) => [p, l]));
    const row = {
      ...base,
      must: !!c.default?.must,
      reach: reachOf(c, file),
      // A must in some regions only (practice's must_in: Green Belt in England, 9 Dec).
      must_in: reachOf(c, file).must_in || null,
      layers: [...own.map((l) => layerRow(l, part, cc)), ...wideLines.map(([p, l]) => layerRow(l, p, cc))],
      gaps: [...ownGaps.map((g) => gapRow(g, part, file.gap_kinds, cc)), ...wideGaps.map(([p, g]) => gapRow(g, p, file.gap_kinds, cc))],
    };
    if (isSea) { sea.push({ ...row, state: own.length || wideLines.length ? "layer" : "gap" }); continue; }
    const limited = appliesInRegions(c, cc);
    if (limited && !limited.some((r) => regions.includes(r))) { local.push({ ...row, applies_in: limited }); continue; }
    const hasOwn = own.length > 0, hasWide = wideLines.length > 0, hasGap = ownGaps.length > 0 || wideGaps.length > 0; // a world gap counts here too (nearest dwellings, 14 Dec)
    if (!hasOwn && !hasWide && !hasGap) throw new Error(`configview: ${c.id} applies in ${cc.country} with no layer or gap`);
    row.state = hasOwn ? "layer" : hasWide ? "wider layer" : "gap";
    row.partly = hasOwn && hasGap;
    row.applies_in = limited ? limited.filter((r) => regions.includes(r)) : null;
    // Per region: does a layer answer there, and is part of it a gap there?
    row.by_region = Object.fromEntries(regions.map((n) => {
      if (row.applies_in && !row.applies_in.includes(n)) return [n, "doesn't apply"];
      const layer = hasWide || own.some((l) => covers(l, n));
      const gap = ownGaps.some((g) => covers(g, n));
      return [n, layer ? (gap ? "partly" : "layer") : "gap"];
    }));
    rows.push(row);
  }

  const must = rows.filter((r) => r.must);
  const has = (r) => r.state !== "gap";
  const by_region = Object.fromEntries(regions.map((n) => {
    const here = rows.filter((r) => r.by_region[n] !== "doesn't apply");
    const withLayer = here.filter((r) => r.by_region[n] !== "gap");
    return [n, { applies: here.length, with_layer: withLayer.length, partly: here.filter((r) => r.by_region[n] === "partly").length,
      must: here.filter((r) => r.must || r.must_in?.includes(n)).length, must_with_layer: withLayer.filter((r) => r.must || r.must_in?.includes(n)).length }];
  }));
  return {
    part,
    country: cc.country,
    regions_word: cc.regions_word,
    regions_plural: cc.regions_plural,
    version: file.version ?? null,
    status: file.status ?? null,
    how: file.how ?? null,
    drafted: file.drafted ?? null,
    regime_note: file.regime_note ?? null,
    practice_about: file.practice_about ?? null,
    practice_rows: (file.practice || []).length,
    regions,
    coverage: {
      applies: rows.length, with_layer: rows.filter(has).length, partly: rows.filter((r) => r.partly).length,
      must: must.length, must_with_layer: must.filter(has).length,
      by_region,
    },
    checks: rows,
    sea,
    local,
    not_here: notHere,
    candidates: file.candidates || [],
  };
}

// The lines that answer for one region (a line with no regions covers the whole country).
export const linesFor = (lines, region) => (region ? lines.filter((l) => !l.regions || l.regions.includes(region)) : lines);

// The figure as words, e.g. "29 of 39 checks have a layer somewhere in the Netherlands; 6 of 10 must-checks".
export function coverageWords(v, region = null) {
  const x = region ? v.coverage.by_region[region] : v.coverage;
  const where = region ? `for a site in ${region}` : `somewhere in ${v.part === "nl" ? "the Netherlands" : v.part === "uk" ? "the UK" : v.part === "us" ? "the US" : v.country}`;
  return `${x.with_layer} of ${x.applies} checks have a layer ${where}; ${x.must_with_layer} of ${x.must} must-checks`;
}
