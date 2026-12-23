// Share links and the report (js/share.js, js/report.js): what travels in a link, that it comes back the same, and
// what the report shows from it.
import assert from "node:assert/strict";
import { slimRun, encodeRun, decodeRun, shareCode, simplifyGeometry, SHARE_PREFIX, sheetLink } from "../js/share.js";
import { cutToBox, cutEdges, withOutlines, OPEN_SIDE } from "../js/collect.js";
import { findingLabels, findingRows, evidenceRows, sourcesOf, summaryBlocks, decisionText, changeLog, checksOf, gapsOf, pageOne, topicPages, sourceGroups, sourcesOnce } from "../js/report.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };

const square = (x, y, d) => ({ type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
const wiggly = (n) => ({ type: "LineString", coordinates: Array.from({ length: n }, (_, i) => [-1 + i * 1e-4, 55 + Math.sin(i) * 1e-6]) });
const ev = (fid, name, geometry, extra = {}) => ({ type: "Feature", geometry, properties: { role: "evidence", fid, name, theme: "heritage", distance_km: 1.2, band: "near", dataset: "Wrecks", publisher: "UKHO", licence: "OGL", checked_at: "2026-11-20T10:00:00Z", run: "R1", details: { big: "x".repeat(500) }, ...extra } });
const record = () => ({
  type: "FeatureCollection",
  tobler_run: {
    schema: "tobler-run/1", id: "R1", kind: "ntr-screen", skill: { name: "ntr-screening", version: "3.8-draft" }, model: "claude-haiku-5-5", industry: "energy",
    started_at: "2026-11-20T10:00:00Z", finished_at: "2026-11-20T10:01:00Z",
    decision: { value: "progress with targeted investigation", why: "A wreck needs a survey." },
    site: { name: "Area 1", summary: "1 km² offshore", asset_label: "Offshore wind", asset_assumed: false, stage: "greenfield", setting: "offshore", footprint: "screened on the area itself", how_found: "drawn" },
    extent: "around", distances: { near: 2, close: 10, wider: 50, reasons: ["default"] }, fetched_to_km: 50, assessed_within_km: 50, method: "Geodesic.",
    flags: [
      { id: "F-01", risk: "Wreck nearby", theme: "heritage", severity: "medium", confidence: "medium", why: "heritage", next_step: "Marine archaeology review", nearest_km: 1.2, fids: ["E1"],
        evidence: [{ name: "TROLDFOS", distance_km: 1.2, band: "near", dataset: "Wrecks", publisher: "UKHO", licence: "OGL", checked: "2026-11-20T10:00:00Z", traced: true, fid: "E1" }] },
      { id: "F-02", risk: "Cable on the route", theme: "community", severity: "low", confidence: "high", why: "", next_step: "", nearest_km: 0, fids: ["E1", "E2"],
        evidence: [{ name: "Cable", distance_km: 0, dataset: "Cables", publisher: "KIS-ORCA", traced: true, fid: "E2" }, { name: "Made up", distance_km: 3, traced: false }] },
    ],
    checked: [{ dataset: "Wrecks", publisher: "UKHO", licence: "OGL", result: "features", count: 3 }, { dataset: "Cables", publisher: "KIS-ORCA", result: "features", count: 1 },
      { dataset: "Seabed habitats", publisher: "EMODnet", result: "not checked", why: "timed out" }, { dataset: "Coral", publisher: "UNEP-WCMC", result: "none in dataset" }],
    data_gaps: ["Seabed habitats not checked", "Stage assumed"], summary: "**Decision:** progress.\n\n- Wreck at 1.2 km\n- Cable on site\n\nMore text.",
    disclaimer: "Indicative.", calls: [{ big: "y".repeat(5000) }], usage: { input_tokens: 9 }, debug: { raw: "z" },
    assessments: [{ at: "2026-11-20T10:05:00Z", within_km: 10, flags: [{}, {}, {}], decision: { value: "major issue" } }],
  },
  features: [
    { type: "Feature", geometry: square(-1, 55, 0.01), properties: { role: "site", name: "Area 1", run: "R1" } },
    ev("E1", "TROLDFOS", { type: "Point", coordinates: [-0.98123456, 55.02123456] }),
    ev("E2", "Cable", wiggly(400), { theme: "community" }),
    ev("E3", "Unflagged wreck", { type: "Point", coordinates: [-0.9, 55.1] }),
  ],
});

await test("a share link holds the site and the evidence behind the flags, not everything fetched or the run's workings", () => {
  const s = slimRun(record(), { now: () => "2026-11-20T11:00:00Z" });
  assert.deepEqual(s.features.map((f) => f.properties.fid || f.properties.role), ["site", "E1", "E2"]);
  assert.equal(s.tobler_run.calls, undefined); assert.equal(s.tobler_run.usage, undefined); assert.equal(s.tobler_run.debug, undefined);
  assert.equal(s.features[1].properties.details, undefined, "bulky details left out");
  assert.deepEqual(s.features[1].geometry.coordinates, [-0.98123, 55.02123], "coordinates to about a metre");
  assert.ok(s.features[2].geometry.coordinates.length < 50, "a wiggly line is simplified for display");
  assert.equal(s.tobler_run.evidence_total, 3);
  assert.match(s.tobler_run.shared.evidence, /2 features behind the flags or on the site, of 3 found/);
  assert.equal(s.tobler_run.assessments[0].flags, 3);
  assert.equal(s.tobler_run.decision.value, "progress with targeted investigation");
});

await test("a share link carries what's on the site, flagged or not, only as far out as its check looked (V3)", () => {
  const r = record();
  r.tobler_run.checks = [{ id: "water.flood-zones", topic: "water", label: "Flood zones", state: "found", reach_km: 0.5, features: [{ name: "Coast", distance_km: 0, fid: "E8" }] }];
  // One flood zone from the site to 5 degrees off; one thing far away; neither cited by a flag.
  r.features.push(ev("E8", "Coast", { type: "Polygon", coordinates: [[[-1.0, 55.0], [4, 55.0], [4, 55.005], [-1.0, 55.005], [-1.0, 55.0]]] }, { distance_km: 0, dataset: "Flood zones" }),
    ev("E9", "Far", square(2, 56, 0.01), { distance_km: 40, dataset: "Flood zones" }));
  const s = slimRun(r, { now: () => "x" });
  const flood = s.features.find((f) => f.properties.fid === "E8");
  assert.ok(flood, "on the site, so it travels"); assert.ok(!s.features.some((f) => f.properties.fid === "E9"), "off the site and not cited, so it doesn't");
  const east = Math.max(...flood.geometry.coordinates[0].map((c) => c[0]));
  assert.ok(east < -0.9, `cut about 1 km past the site, not carried to 4 degrees east (${east})`);
  assert.equal(s.tobler_run.checks[0].features[0].fid, "E8", "its check still points at it");
  assert.match(s.tobler_run.shared.evidence, new RegExp(`of ${s.tobler_run.evidence_total} found`), "one count of what was found");
});

await test("a shape cut to a box: rings, holes, lines in pieces, and nothing left", () => {
  const box = [0, 0, 10, 10];
  const half = cutToBox({ type: "Polygon", coordinates: [[[-5, 2], [5, 2], [5, 4], [-5, 4], [-5, 2]]] }, box).coordinates[0];
  assert.deepEqual([...new Set(half.map((p) => p.join()))].sort(), ["0,2", "0,4", "5,2", "5,4"]);
  assert.deepEqual(half[0], half.at(-1), "still a closed ring");
  assert.deepEqual(cutToBox({ type: "LineString", coordinates: [[-5, 5], [5, 5], [5, 15], [8, 15], [8, 5]] }, box), { type: "MultiLineString", coordinates: [[[0, 5], [5, 5], [5, 10]], [[8, 10], [8, 5]]] });
  assert.equal(cutToBox(square(20, 20, 1), box), null);
  assert.deepEqual(cutToBox({ type: "Point", coordinates: [50, 50] }, box), { type: "Point", coordinates: [50, 50] });
});

await test("a cut area's cut edge is told from its boundary, after rounding and simplifying (V3, 22 Dec)", () => {
  const r = record();
  r.tobler_run.checks = [{ id: "land.farmland-grade", topic: "land-use", label: "Farmland grade", state: "found", reach_km: 0.5, features: [{ name: "Grade 3", distance_km: 0, fid: "E8" }] }];
  // A wiggly area from the site to far off on every side but the south, whose boundary meets the cut at a shallow slant
  // (so that plain simplifying would swallow the corner where the cut edge starts), with a hole across the cut.
  const south = Array.from({ length: 400 }, (_, i) => [-2 + i * 0.005, 54.995 + 0.0001 * (i % 2) + i * 0.000005]);
  r.features.push(ev("E8", "Grade 3", { type: "Polygon", coordinates: [[...south, [0, 56], [-2, 56], south[0]], [[-1.03, 55.0], [-0.5, 55.0], [-0.5, 55.004], [-1.03, 55.004], [-1.03, 55.0]]] }, { distance_km: 0, dataset: "Farmland" }));
  r.features.push(ev("E7", "Small", square(-1, 55, 0.001), { distance_km: 0, dataset: "Farmland" }));
  for (const tol of [0.0002, 0.005]) {
    const s = slimRun(r, { now: () => "x", tol }), f = s.features.find((x) => x.properties.fid === "E8"), box = f.properties.cut_box;
    assert.equal(box?.length, 4, "a cut area carries its box");
    assert.equal(s.features.find((x) => x.properties.fid === "E7").properties.cut_box, undefined, "an area that travels whole doesn't");
    const { real, cut } = cutEdges(f.geometry, box);
    assert.ok(cut.coordinates.length >= 1);
    // No long straight piece along a side is left in what's drawn: every drawn segment leaves the side it starts on.
    for (const l of real.coordinates) for (let i = 1; i < l.length; i++) assert.ok(![0, 1].some((k) => [box[k], box[k + 2]].includes(l[i][k]) && Math.abs(l[i][k] - l[i - 1][k]) < 1e-9), `a cut edge drawn at ${l[i]}`);
    // Together they are the whole outline.
    const len = (ls) => ls.reduce((n, l) => n + l.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
    assert.ok(Math.abs(len(real.coordinates) + len(cut.coordinates) - len(f.geometry.coordinates)) < 1e-9);
    const drawn = withOutlines(s.features).filter((x) => x.properties.outline);
    assert.equal(drawn.length, 1); assert.deepEqual(drawn[0].geometry, real); assert.equal(drawn[0].properties.cut_box, undefined);
    // Cut again (a link's record made into a link): the mark stays.
    assert.deepEqual(slimRun(s, { now: () => "x", tol }).features.find((x) => x.properties.fid === "E8").properties.cut_box, box);
  }
  // Nothing but cut: an area that takes in the whole box has no boundary to draw.
  const all = cutToBox(square(-50, -50, 100), [0, 0, 10, 10]);
  assert.equal(cutEdges(all, [0, 0, 10, 10]).real, null);
  // The ring's start in the middle of the boundary: one line, not two.
  assert.equal(cutEdges({ type: "Polygon", coordinates: [[[5, 5], [0, 8], [0, 2], [5, 5]]] }, [0, 0, 10, 10]).real.coordinates.length, 1);
  assert.match(OPEN_SIDE, /carries on past it/);
});

await test("a link round-trips exactly, and says when it's long", async () => {
  const s = slimRun(record(), { now: () => "x" });
  const code = await encodeRun(s);
  assert.ok(code.startsWith(SHARE_PREFIX) && /^[A-Za-z0-9._-]+$/.test(code), "URL-safe");
  assert.deepEqual(await decodeRun(`#${code}`), s);
  const sc = await shareCode(record());
  assert.ok(sc.chars < 3000 && !sc.long && !sc.tooLong, `small run, short link (${sc.chars})`);
  await assert.rejects(decodeRun("#hello"), /isn't a Tobler report link/);
  // Cut short (as a paste that stopped at about 4,096 characters): said plainly, not the browser's words. Added to
  // (junk after the end) is caught by browsers but not by Node's DecompressionStream; scripts/browser-sheet.mjs checks the cut.
  await assert.rejects(decodeRun(`#${code.slice(0, Math.floor(code.length * 0.6))}`), /looks cut short or changed/);
  // The report's Map sheet button: same run code and units, sheet.html, around the site.
  assert.equal(sheetLink("https://asktobler.com/report.html?u=metric#v1.abc"), "https://asktobler.com/sheet.html?u=metric&kind=around#v1.abc");
  assert.equal(sheetLink("https://pushpingeo.github.io/tobler/report?u=imperial#v1.abc"), "https://pushpingeo.github.io/tobler/sheet.html?u=imperial&kind=around#v1.abc");
});

await test("simplifying keeps polygons closed and valid", () => {
  const g = simplifyGeometry(square(0, 0, 1), 5);
  assert.equal(g.coordinates[0].length, 4);
  assert.deepEqual(g.coordinates[0][0], g.coordinates[0].at(-1));
});

await test("the report: numbered labels on the features, one row per finding, failures first, sources once", () => {
  const rec = record();
  const labels = findingLabels(rec);
  assert.deepEqual(labels.features.map((f) => f.properties.label), ["F-01, F-02", "F-02"], "a feature behind two flags carries both IDs");
  // One label per entity (the entity, step 6): the two features as parts of one thing carry their numbers once.
  const one = record();
  for (const f of one.features.filter((x) => x.properties.role === "evidence")) f.properties.entities = ["e:x"];
  const l1 = findingLabels(one);
  assert.equal(l1.features.length, 1);
  assert.equal(l1.features[0].properties.label, "F-01, F-02");
  const rows = findingRows(rec.tobler_run);
  assert.equal(rows[0].id, "F-01"); assert.equal(rows[0].severity, "medium"); assert.equal(rows[0].next_step, "Marine archaeology review");
  assert.equal(rows[0].theme, "Heritage");
  assert.equal(rows[1].evidence[1].traced, false);
  const evr = evidenceRows(rec.tobler_run);
  assert.equal(evr[0].source, "Seabed habitats"); assert.ok(evr[0].failed);
  assert.equal(evr.at(-1).result, "none in dataset");
  assert.deepEqual(sourcesOf(rec).map((x) => x.dataset), ["Cables", "Coral", "Wrecks"]);
  assert.deepEqual(decisionText(rec.tobler_run), { head: "Progress with targeted investigation.", why: "A wreck needs a survey." });
  assert.deepEqual(decisionText({ decision: { value: "insufficient evidence", why: "Nothing found.", changed: "from progress: no biodiversity source could be checked" } }),
    { head: "Insufficient evidence.", why: "Nothing found. Set by Tobler's rules, from progress: no biodiversity source could be checked." }, "a decision changed by the rules says so in the report");
  assert.deepEqual(summaryBlocks(rec.tobler_run.summary), [{ text: "Decision: progress." }, { list: true, items: ["Wreck at 1.2 km", "Cable on site"] }, { text: "More text." }]);
  // The lead-in to the analyst's JSON isn't part of the write-up (4 Dec).
  for (const tail of ["**JSON block**", "## JSON", "JSON block:", "Here is the JSON block:", "```json", "Structured result"]) assert.deepEqual(summaryBlocks(`Text one.\n\n${tail}`), [{ text: "Text one." }], tail);
  assert.deepEqual(summaryBlocks("The JSON block shows the flags in detail."), [{ text: "The JSON block shows the flags in detail." }]);
  assert.deepEqual(changeLog(rec.tobler_run), [{ at: "2026-11-20 10:05", within_km: 10, flags: 3, decision: "major issue" }]);
});

await test("checks travel in a share link and the report shows them by topic; old links have none", async () => {
  const rec = record();
  assert.equal(checksOf(rec.tobler_run), null, "a tobler-run/1 link: no checks section");
  Object.assign(rec.tobler_run, {
    schema: "tobler-run/2", checks_scale: "global", no_check_topics: ["heritage", "water"],
    topic_labels: { biodiversity: "Biodiversity", heritage: "Heritage", water: "Water", topography: "Topography and bathymetry" },
    checks: [
      { id: "topo.water-depth", topic: "topography", label: "Water depth", must: false, answer: "value_at_site", scale: "global", state: "found", text: "about 30 m", source: { tool: "depth", dataset: "DEM", publisher: "NOAA" } },
      { id: "bio.sac", topic: "biodiversity", label: "Special Areas of Conservation", must: true, answer: "count_by_band", scale: "global", reach_km: 50, state: "found", count: 2,
        bands: [{ from_km: 0, to_km: 10, label: "0–10 km", count: 1 }, { from_km: 10, to_km: 20, label: "10–20 km", count: 1 }], nearest: { name: "Dogger Bank SAC", distance_km: 4 },
        source: { atlas_id: "2764f9d94e700980", dataset: "Natura 2000", publisher: "EEA", licence: "attribution", checked_at: "2026-11-23T10:00:00Z" }, why_reach: "long text that stays in the full run" },
      { id: "bio.spa", topic: "biodiversity", label: "Special Protection Areas (birds)", must: true, answer: "count_by_band", scale: "global", reach_km: 50, state: "not_checked", reason: "pending", why: "JNCC SPAs, asked of the atlas" },
    ],
  });
  const back = (await decodeRun(`#${await encodeRun(slimRun(rec))}`)).tobler_run;
  assert.equal(back.checks.length, 3);
  assert.equal(back.checks[1].source.atlas_id, "2764f9d94e700980");
  assert.equal(back.checks[1].why_reach, undefined, "only what the report needs travels");
  const v = checksOf(back);
  assert.equal(v.summary, "Checks: 3 (2 found, 1 not checked)");
  assert.deepEqual(v.groups.map((g) => g.label), ["Biodiversity", "Topography and bathymetry"], "the catalogue's topic order");
  assert.equal(v.groups[0].items[0].line, "2 within 50 km (1 at 0–10 km, 1 at 10–20 km); nearest Dogger Bank SAC, 4 km");
  assert.equal(v.groups[0].items[0].source, "Natura 2000 (EEA)");
  // Several sources travel too, and the report names them all.
  rec.tobler_run.checks[1].sources = [{ region: "Scotland", atlas_id: "7d382e1686a08bff", dataset: "SAC, Scotland", publisher: "NatureScot", licence: "OGL", state: "answered", why_extra: "x" },
    { region: "UK offshore", atlas_id: "1d6371b702df0abc", dataset: "UK offshore MPAs", publisher: "JNCC", state: "answered" }];
  const back2 = (await decodeRun(`#${await encodeRun(slimRun(rec))}`)).tobler_run;
  assert.equal(back2.checks[1].sources[0].why_extra, undefined);
  assert.equal(checksOf(back2).groups[0].items[0].source, "SAC, Scotland (NatureScot); UK offshore MPAs (JNCC)");
  assert.equal(v.groups[0].items[1].line, "not checked: JNCC SPAs, asked of the atlas");
  assert.match(v.noCheck.line, /^2 themes have no standard check yet: heritage, water$/);
  assert.match(gapsOf(back).couldnt[0], /^No standard check yet for heritage, water/);
});

await test("the presentation CRS travels in a share link whole (lesson 8), and the line the report prints from it", async () => {
  const { presentationLine } = await import("../js/presentation.js");
  const rec = record();
  rec.tobler_run.presentation_crs = { chosen_by: "js/presentation.js", kind: "national grid", code: 27700, epsg: "EPSG:27700", name: "OSGB36 / British National Grid", region: "Great Britain",
    base: { code: 4277, name: "OSGB36" }, operation: { kind: "transformation", code: 1314, epsg: "EPSG:1314", name: "OSGB36 to WGS 84 (6)", accuracy_m: 2, direction: "reverse", epsg_version: "12.0" }, accuracy_m: 2, registry_checked: true };
  const back = (await decodeRun(`#${await encodeRun(slimRun(rec))}`)).tobler_run;
  assert.deepEqual(back.presentation_crs, rec.tobler_run.presentation_crs);
  assert.equal(presentationLine(back.presentation_crs), "OSGB36 / British National Grid (EPSG:27700), reached from WGS 84 by OSGB36 to WGS 84 (6) (EPSG:1314, run in reverse, about 2 m).");
  // An older run has none, and nothing breaks.
  assert.equal((await decodeRun(`#${await encodeRun(slimRun(record()))}`)).tobler_run.presentation_crs, undefined);
});

// Step 2d: page 1 is written in code from the checks: on the site, around the site by band (nearest first), not checked.
await test("page 1 from the checks", () => {
  const b = (from_km, to_km, count) => ({ from_km, to_km, label: "", count });
  const run = { reach: { ladder: [0.1, 0.25, 0.5, 1, 2] }, checks: [
    { id: "a", topic: "heritage", label: "Listed buildings", state: "found", answer: "count_by_band", count: 3, bands: [b(0, 0.1, 0), b(0.1, 0.25, 2), b(0.25, 0.5, 1)], nearest: { name: "Barn", distance_km: 0.13 } },
    { id: "b", topic: "material-assets", label: "Power lines", state: "found", answer: "count_by_band", count: 1, bands: [{ label: "on site", count: 1 }], nearest: { name: "Line A", distance_km: 0 } },
    { id: "c", topic: "water", label: "Flood zones", state: "found", answer: "classes", classes: [{ label: "Zone 3", on_site: false, nearest_km: 0.04 }, { label: "Zone 2", on_site: true, coverage: 0.25 }] },
    { id: "d", topic: "biodiversity", label: "SACs", state: "not_checked", why: "service down", must: true },
    { id: "e", topic: "heritage", label: "Battlefields", state: "none", answer: "count_by_band", count: 0, bands: [] },
    { id: "f", topic: "hazards", label: "Coal", state: "found", answer: "inside", inside: true, nearest: { name: "High risk area" }, site_share: 0.4 },
    { id: "g", topic: "topography", label: "Elevation", state: "found", answer: "value_at_site", text: "about 63 m" }] };
  const p = pageOne(run, { km: (v) => `${v} km` });
  assert.deepEqual(p.onSite.map((x) => `${x.label}: ${x.line}`), ["Power lines: 1 on or crossing the site, among them Line A", "Flood zones: Zone 2 (25%)", "Coal: inside High risk area (about 40% of the site)", "Elevation: about 63 m"]);
  assert.deepEqual(p.around.map((x) => `${x.band}: ${x.items.map((i) => `${i.label} ${i.line}`).join("; ")}`), ["0–100 m: Flood zones Zone 3, 0.04 km", "100–250 m: Listed buildings 2, nearest Barn at 0.13 km", "250–500 m: Listed buildings 1"]);
  assert.deepEqual(p.notChecked, [{ topic: "biodiversity", label: "SACs", why: "service down", must: true }]);
  assert.equal(p.nothing, 1);
});
// Topic pages: one per topic with findings in the card's order; a finding's class only on its closest evidence row.
await test("topic pages in the card's order", () => {
  const run = { topic_labels: {}, checks: [{ id: "x", topic: "water", label: "Flood zones", state: "none", answer: "count_by_band", count: 0, bands: [] }, { id: "y", topic: "heritage", label: "Listed", state: "none", answer: "count_by_band", count: 0, bands: [] }],
    flags: [{ id: "F-01", theme: "heritage", risk: "A", relevance: { class: "on_site" }, evidence: [{ name: "Far", distance_km: 0.4 }, { name: "Near", distance_km: 0 }] }, { id: "F-02", theme: "biodiversity", risk: "B", evidence: [] }] };
  const t = topicPages(run);
  assert.deepEqual(t.pages.map((x) => x.topic), ["heritage", "biodiversity"]);
  assert.deepEqual(t.pages[0].rows.map((r) => `${r.name}:${r.badge ? "class" : "-"}`), ["Near:class", "Far:-"]);
  assert.deepEqual(t.rest.map((x) => x.topic), ["water"]);
});

// The sources appendix: one entry per publisher and licence (Rob, 29 Nov: OpenStreetMap's licence repeated 13 times).
await test("sources grouped by publisher and licence", () => {
  const osm = (k, d) => ({ dataset: `OpenStreetMap: ${k} (completeness varies; Tobler's copy, data as of 2026-11-27)`, publisher: "OpenStreetMap contributors", licence: "ODbL 1.0 (© OpenStreetMap contributors)", checked_at: d, result: "ok" });
  const ns = (k) => ({ dataset: `${k}, Scotland (NatureScot)`, publisher: "NatureScot", licence: "Open Government Licence v3.0", checked_at: "2026-11-29T08:00:00Z", result: "ok" });
  const rec = { tobler_run: { flags: [], checked: [osm("railways", "2026-11-29T08:00:00Z"), osm("schools", "2026-11-29T08:01:00Z"), osm("B roads", "2026-11-28T08:00:00Z"), ns("Ramsar sites"), ns("Wild Land Areas 2014"),
    { dataset: "Special Protection Areas (SPA), Scotland (NatureScot); UK offshore Marine Protected Areas (JNCC)", publisher: "NatureScot; Joint Nature Conservation Committee (JNCC)", licence: "Open Government Licence v3.0", checked_at: "2026-11-29", result: "ok" }] } };
  const g = sourceGroups(rec);
  const o = g.find((x) => x.prefix === "OpenStreetMap");
  assert.deepEqual(o.layers, ["B roads", "railways", "schools"]);
  assert.equal(o.note, "completeness varies; Tobler's copy, data as of 2026-11-27");
  assert.equal(o.queried, "2026-11-28 to 2026-11-29");
  const n = g.find((x) => x.publisher === "NatureScot");
  assert.deepEqual(n.layers, ["Ramsar sites, Scotland", "Special Protection Areas (SPA), Scotland", "Wild Land Areas 2014, Scotland"]);
  assert.equal(g.length, 3);
});

await test("a share link carries an entity a flag cites as one shape, under its head's id; flags point only at rows it holds (the entity, step 6)", async () => {
  const rec = record();
  rec.tobler_run.schema = "tobler-run/3";
  const line = (fid, x) => ({ type: "Feature", geometry: { type: "LineString", coordinates: [[x, 55], [x, 55.01]] }, properties: { role: "evidence", fid, name: "Stream", distance_km: fid === "E5" ? 0 : 0.2, theme: "water", dataset: "OSM", entities: ["e:osm:w|way/1"] } });
  rec.features.push(line("E5", -0.99), line("E6", -0.98), line("E7", -0.97));
  rec.tobler_run.checks = [{ id: "water.watercourses", label: "Streams", features: [{ fid: "E5", entity: "e:osm:w|way/1", part_fids: ["E6", "E7"], name: "Stream", distance_km: 0 }] }];
  rec.tobler_run.flags.push({ id: "F-03", risk: "A stream", theme: "water", fids: ["E5", "E6", "E7"], evidence: [{ fid: "E6", name: "Stream", traced: true }] });
  const back = await decodeRun(`#${await encodeRun(slimRun(rec))}`);
  const streams = back.features.filter((f) => f.properties.name === "Stream");
  assert.equal(streams.length, 1, "one shape");
  assert.equal(streams[0].properties.fid, "E5");
  assert.equal(streams[0].geometry.type, "MultiLineString");
  assert.equal(streams[0].geometry.coordinates.length, 3);
  const f3 = back.tobler_run.flags.find((f) => f.id === "F-03");
  assert.deepEqual(f3.fids, ["E5"]);
  assert.equal(f3.evidence[0].fid, "E5");
  const held = new Set(back.features.map((f) => f.properties.fid).filter(Boolean));
  for (const fl of back.tobler_run.flags) for (const fid of fl.fids) assert.ok(held.has(fid), `${fl.id} cites ${fid}, held`);
});
await test("a share link keeps a cross-layer entity as one row per layer, each with its own source; relevance.ref is held (step 6, Fable)", async () => {
  const rec = record();
  rec.tobler_run.schema = "tobler-run/3";
  const sac = (fid, ds, lic, q, x) => ({ type: "Feature", geometry: square(x, 55, 0.01), properties: { role: "evidence", fid, name: "Wyville Ridge SAC", distance_km: 1, theme: "biodiversity", dataset: ds, licence: lic, queries: [q], entities: ["e:sac"] } });
  rec.features.push(sac("E8", "SAC (NatureScot)", "OGL", "q:ns|", -0.9), sac("E9", "SAC (JNCC)", "CC BY-NC", "q:jncc|", -0.88), sac("E10", "SAC (JNCC)", "CC BY-NC", "q:jncc|", -0.86));
  rec.tobler_run.checks = [{ id: "bio.sac", label: "SACs", sources: [{ atlas_id: "ns", dataset: "SAC (NatureScot)", query: "q:ns|" }, { atlas_id: "jncc", dataset: "SAC (JNCC)", query: "q:jncc|" }],
    features: [{ fid: "E8", entity: "e:sac", part_fids: ["E9", "E10"], name: "Wyville Ridge SAC", distance_km: 1 }] }];
  rec.tobler_run.flags.push({ id: "F-03", risk: "A SAC", theme: "biodiversity", fids: ["E8", "E9", "E10"], relevance: { class: "in_range", ref: "E10" }, evidence: [{ fid: "E8", traced: true }] });
  const back = await decodeRun(`#${await encodeRun(slimRun(rec))}`);
  const rows = back.features.filter((f) => f.properties.name === "Wyville Ridge SAC");
  assert.deepEqual(rows.map((f) => f.properties.dataset).sort(), ["SAC (JNCC)", "SAC (NatureScot)"], "one row per layer");
  assert.equal(rows.find((f) => f.properties.dataset === "SAC (JNCC)").geometry.type, "MultiPolygon", "JNCC's two parts collected");
  const f3 = back.tobler_run.flags.find((f) => f.id === "F-03");
  const held = new Set(back.features.map((f) => f.properties.fid));
  assert.ok(held.has(f3.relevance.ref), `relevance.ref ${f3.relevance.ref} is held`);
  for (const fid of f3.fids) assert.ok(held.has(fid));
});
await test("23 Dec: sources, licences and attribution as one list: each publisher once, its own statement word for word, nothing dropped", async () => {
  const { attributionLines, OGL_LINE, OSM_LINE } = await import("../js/attribution.js");
  const ev = (dataset, publisher, licence) => ({ type: "Feature", geometry: null, properties: { role: "evidence", dataset, publisher, licence } });
  const checked = [["Flood zones", "Environment Agency", "Open Government Licence v3.0", "a"], ["Landfill", "Environment Agency", "Open Government Licence v3.0", "b"], ["SSSI", "Natural England", "Open Government Licence v3.0", "c"], ["Old maps", "The lab", "CC BY 4.0", "d"], ["Mystery", "Someone", "", "e"], ["Homes", "OpenStreetMap contributors", "ODbL 1.0", "f"]]
    .map(([dataset, publisher, licence, atlas_id]) => ({ dataset, publisher, licence, atlas_id, status: "found", checked_at: "2026-12-23T08:00:00Z" }));
  const rec = { features: checked.map((c) => ev(c.dataset, c.publisher, c.licence)), tobler_run: { checked, flags: [] } };
  const lines = attributionLines(checked, { attributions: new Map([["c", "© Natural England copyright. Contains OS data."]]) });
  const { entries, closing } = sourcesOnce(rec, lines), all = JSON.stringify({ entries, closing });
  assert.equal(new Set(entries.map((e) => e.publisher)).size, entries.length);
  for (const c of checked) { assert.equal(all.split(c.dataset).length, 2, c.dataset); assert.ok(entries.some((e) => e.publisher === c.publisher), c.publisher); }
  assert.deepEqual(entries.find((e) => e.publisher === "Natural England").statements, ["© Natural England copyright. Contains OS data."]);
  assert.equal(entries.find((e) => e.publisher === "Someone").items[0].licence, "Licence not stated");
  assert.deepEqual(closing.sort(), [OGL_LINE, OSM_LINE].sort());
  const odd = sourcesOnce(rec, [{ text: "Said by two.", publishers: ["Environment Agency", "Natural England"], from: "publisher" }, { text: "Not listed.", publishers: ["Nobody"], from: "publisher" }]);
  assert.deepEqual(odd.closing, ["Said by two.", "Not listed."]);
});
console.log(`${passed} report tests passed`);
