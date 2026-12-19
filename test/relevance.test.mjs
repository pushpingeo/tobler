// Relevance classes set in code (js/relevance.js, package E): the badge, order and headline of a constraints screen
// without the analyst's severity or confidence. The last tests replay three saved gate runs and check they read the
// way Rob approved on 27 Nov (claude/package-e-samples-2026-11-27.md).
import assert from "node:assert/strict";
import fs from "node:fs";
import { classifyEvidence, relevanceOf, checkMaps, compareFlags, relevanceLine, sourceNote, headlineOf, headlineText, shortLabel, CLASSES, riskLine, placeWords, flagWords } from "../js/relevance.js";
import { placePhraseIn } from "../js/placewords.js";
import { licenceName } from "../js/licence.js";
import { dist as unitDist } from "../js/units.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };
const m = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${Math.round(km * 10) / 10} km`);

const checks = [
  { id: "bio.sssi", label: "Nationally designated sites (SSSI and equivalents)", must: true, reach_km: 2, state: "found", features: [{ fid: "E1" }] },
  { id: "material.pipelines", label: "Pipelines", must: false, reach_km: 0.5, state: "found", features: [{ fid: "E2" }, { fid: "E9" }] },
  { id: "water.flood-zones", label: "Flood zones (rivers and sea)", must: true, reach_km: 1, state: "found", reached_by: ["water"], features: [{ fid: "E3" }] },
  { id: "landscape.wind", label: "Existing wind turbines", must: false, reach_km: 20, reach_from: "person", reach_default_km: 10, state: "found", features: [{ fid: "E4" }] },
  { id: "heritage.listed", label: "Listed buildings", must: true, reach_km: 0.5, state: "not_checked" },
];
const ctx = checkMaps(checks);
const ev = (o) => ({ traced: true, dataset: "A dataset", ...o });

test("on the site, crossing it or covering it is on site", () => {
  for (const relation of ["within", "crosses", "covers"]) assert.equal(classifyEvidence(ev({ fid: "E1", relation, distance_km: 0 }), ctx).class, "on_site");
});
test("within 50 m outside is at edge; 80 m is in range", () => {
  assert.equal(classifyEvidence(ev({ fid: "E2", relation: "adjacent", distance_km: 0.03 }), ctx).class, "at_edge");
  assert.equal(classifyEvidence(ev({ fid: "E2", relation: "outside", distance_km: 0.08 }), ctx).class, "in_range");
});
test("a check that found something on the site is on site, and keeps its own words", () => {
  const r = classifyEvidence(ev({ ref: "water.flood-zones", check: "water.flood-zones", name: "Flood zones (rivers and sea): on the site: Flood Zone 3 (4%)", distance_km: 0 }), ctx);
  assert.equal(r.class, "on_site"); assert.equal(r.said, "on the site: Flood Zone 3 (4%)");
});
test("a count check cited whole names its nearest feature, not the cut-off band list", () => {
  const big = [...checks, { id: "heritage.sm", label: "Scheduled monuments", must: true, reach_km: 5, count: 59, state: "found", nearest: { name: "Willoughby deserted medieval village, post-medieval moated manor, church, six fishponds", distance_km: 0, relation: "crosses", site_share: 0.0008 } }];
  const r = classifyEvidence(ev({ ref: "heritage.sm", check: "heritage.sm", name: "Scheduled monuments: 59 within 5 km (1 on site, …); nearest Willoughby deserted medieval vi", distance_km: 0 }), checkMaps(big));
  assert.equal(r.class, "on_site");
  assert.equal(relevanceLine(r, m), "Scheduled monuments: Willoughby deserted medieval village, post-medieval moated manor, church, six… (crosses the site's edge, under 1% of the site); 59 in all within 5 km.");
});
test("further than the check's reach is beyond range", () => {
  assert.equal(classifyEvidence(ev({ fid: "E9", relation: "outside", distance_km: 0.9 }), ctx).class, "beyond_range");
});
test("only a distance the person widened is extended; inside the default it's in range", () => {
  assert.equal(classifyEvidence(ev({ fid: "E4", relation: "outside", distance_km: 15 }), ctx).class, "extended");
  assert.equal(classifyEvidence(ev({ fid: "E4", relation: "outside", distance_km: 5 }), ctx).class, "in_range");
});
test("off the site, a check reached only by water is pathway-dependent; on the site it isn't", () => {
  const off = classifyEvidence(ev({ fid: "E3", relation: "outside", distance_km: 0.4 }), ctx);
  assert.equal(off.class, "pathway");
  assert.match(relevanceLine(off, m), /Pathway-dependent: by water\./);
  assert.equal(classifyEvidence(ev({ fid: "E3", relation: "within", distance_km: 0 }), ctx).class, "on_site");
});
test("a feature its check didn't list is classed by the check that read its dataset, so the nearest one leads", () => {
  // Shieldhill, 4 Dec: E58 wasn't on the water-bodies check's list, fell to in range and beat the nearer E57 (pathway).
  const wc = [{ id: "water.water-bodies", label: "Lakes, ponds and reservoirs", reach_km: 0.25, reached_by: ["water"], state: "found", features: [{ fid: "E57" }],
    sources: [{ dataset: "OSM water bodies" }] }];
  const rel = relevanceOf([ev({ fid: "E57", dataset: "OSM water bodies", relation: "outside", distance_km: 0.087 }),
    ev({ fid: "E58", dataset: "OSM water bodies", relation: "outside", distance_km: 0.106 })], checkMaps(wc));
  assert.equal(rel.ref, "E57"); assert.equal(rel.class, "pathway"); assert.equal(rel.distance_km, 0.087);
  // A dataset two checks read says nothing about which (a record without query ids, joined by title).
  assert.deepEqual(checkMaps([...wc, { ...wc[0], id: "other", features: [] }]).checksFor(ev({ fid: "E58", dataset: "OSM water bodies" })), []);
});

test("the entity, step 4: a row a check didn't list belongs to the check whose query held it, never one that shares its title", () => {
  // England's and Wales's "Listed Buildings": E8 is Wales's, read beyond its check's reach. By title it was neither's
  // (two checks read that title); by query it is Wales's, and classed beyond its range.
  const lb = (id, q, fids) => ({ id, label: id, reach_km: 0.5, state: "found", features: fids.map((fid) => ({ fid })), sources: [{ dataset: "Listed Buildings", query: q }] });
  const checksLB = [lb("heritage.england", "q:eng|", ["E1"]), lb("heritage.wales", "q:wal|", ["E2"])];
  const row = (fid, q, d) => ({ type: "Feature", geometry: null, properties: { role: "evidence", fid, dataset: "Listed Buildings", distance_km: d, queries: [q] } });
  const maps = checkMaps(checksLB, [row("E1", "q:eng|", 0.2), row("E2", "q:wal|", 0.3), row("E8", "q:wal|", 0.9)]);
  const r = classifyEvidence(ev({ fid: "E8", dataset: "Listed Buildings", relation: "outside", distance_km: 0.9 }), maps);
  assert.equal(r.check, "heritage.wales");
  assert.equal(r.class, "beyond_range");
});

test("the entity, step 4: one row listed by two checks takes the best class either gives it (fidCheck was last-wins)", () => {
  const two = [{ id: "a.far", label: "A", reach_km: 0.1, state: "found", features: [{ fid: "E1" }], sources: [{ dataset: "L", query: "q:L|" }] },
    { id: "b.path", label: "B", reach_km: 1, reached_by: ["water"], state: "found", features: [{ fid: "E1" }], sources: [{ dataset: "L", query: "q:L|" }] }];
  const maps = checkMaps(two, [{ properties: { role: "evidence", fid: "E1", queries: ["q:L|"] } }]);
  const r = classifyEvidence(ev({ fid: "E1", relation: "outside", distance_km: 0.4 }), maps);
  assert.equal(r.class, "pathway");
  assert.equal(r.check, "b.path");
});

test("search-area evidence is its own direct class and never reads as on the site", () => {
  const r = classifyEvidence(ev({ fid: "E1", in_search_area: true, coverage: 0.2, distance_km: 0 }), ctx);
  assert.equal(r.class, "in_search_area");
  assert.equal(relevanceLine(r, m), "Nationally designated sites: in the search area, covering 20% of it.");
  assert.ok(!/\bon (the )?site\b/i.test(relevanceLine(r, m)));
});
test("a flag takes the class of its closest traced evidence", () => {
  const rel = relevanceOf([ev({ fid: "E2", relation: "outside", distance_km: 0.3 }), ev({ fid: "E1", relation: "crosses", distance_km: 0, site_share: 0.05 }), { fid: "E3", traced: false }], ctx);
  assert.equal(rel.class, "on_site"); assert.equal(rel.check, "bio.sssi"); assert.equal(rel.must, true);
  assert.equal(relevanceOf([{ ref: "x", traced: false }], ctx), null);
});
test("a risk zone needing no consultation doesn't place a flag that has other evidence (cold-eyes review, 10 Dec)", () => {
  const irzChecks = [
    { id: "bio.sssi", label: "Nationally designated sites (SSSI and equivalents)", must: true, reach_km: 5, state: "found", features: [{ fid: "E1" }] },
    { id: "bio.irz", label: "SSSI Impact Risk Zones", must: false, reach_km: 0, state: "found", irz: [{ key: "ac", consult: false }, { key: "solar", consult: false }], features: [{ fid: "E2" }] },
    { id: "bio.irz2", label: "SSSI Impact Risk Zones", must: false, reach_km: 0, state: "found", irz: [{ key: "solar", consult: true }], features: [{ fid: "E3" }] },
  ];
  const c2 = checkMaps(irzChecks);
  const zone = ev({ fid: "E2", check: "bio.irz", relation: "crosses", distance_km: 0, site_share: 0.03 });
  const sssi = ev({ fid: "E1", check: "bio.sssi", relation: "outside", distance_km: 0.8 });
  const rel = relevanceOf([zone, sssi], c2);
  assert.equal(rel.class, "in_range"); assert.equal(rel.check, "bio.sssi"); assert.equal(rel.quiet, undefined);
  assert.equal(rel.must, true);
  // Alone, the zone still places the flag: the site is in it.
  assert.equal(relevanceOf([zone], c2).class, "on_site");
  // A zone that asks for consultation is evidence like any other.
  assert.equal(relevanceOf([ev({ fid: "E3", check: "bio.irz2", relation: "crosses", distance_km: 0 }), sssi], c2).class, "on_site");
});
test("order: class, then nearest, then must-checks, then topic order; severity plays no part", () => {
  const f = (id, cls, km, must, theme, severity) => ({ id, theme, nearest_km: km, severity, relevance: { class: cls, must } });
  const flags = [f("a", "in_range", 0.08, false, "material-assets", "high"), f("b", "on_site", 0, false, "land-use", "low"), f("c", "on_site", 0, true, "water", "low"),
    f("d", "in_range", 0.19, true, "heritage", "high"), f("e", "on_site", 0, false, "biodiversity", "low")];
  flags.forEach((x, i) => { x._i = i; });
  assert.deepEqual(flags.sort(compareFlags(["biodiversity", "water", "land-use", "heritage", "material-assets"])).map((x) => x.id), ["c", "e", "b", "a", "d"]);
});
test("the class line names the range it was measured against", () => {
  const r = classifyEvidence(ev({ fid: "E2", relation: "outside", distance_km: 0.078 }), ctx);
  assert.equal(relevanceLine(r, m), "Pipelines: 78 m away, within the 500 m range for pipelines.");
  assert.equal(shortLabel("Nationally designated sites (SSSI and equivalents)"), "Nationally designated sites");
  assert.match(relevanceLine({ class: "in_range", label: "Special Areas of Conservation", distance_km: 18.3, reach_km: 50 }, m), /range for Special Areas of Conservation\.$/);
});
test("the source note comes from the closest evidence, with the dataset's own caveat", () => {
  const flag = { evidence: [ev({ fid: "E2", dataset: "OpenStreetMap: pipelines (completeness varies)", publisher: "OpenStreetMap contributors" }), ev({ fid: "E5", dataset: "Another" })] };
  flag.relevance = relevanceOf(flag.evidence, ctx);
  assert.equal(sourceNote(flag), "Source: OpenStreetMap: pipelines (completeness varies); also Another.");
  // With terms (report and MCP, 10 Dec): the lead's licence and the day it was read; a missing licence says so.
  const lic = { evidence: [ev({ fid: "E2", dataset: "Listed Buildings, England", publisher: "Historic England", licence: "Open Government Licence v3.0", checked: "2026-12-10T09:41:00Z" })] };
  lic.relevance = relevanceOf(lic.evidence, ctx);
  assert.equal(sourceNote(lic, { terms: true }), "Source: Listed Buildings, England (Historic England). Licence: Open Government Licence v3.0; read 10 Dec 2026.");
  assert.match(sourceNote(flag, { terms: true }), /Licence: not stated\.$/);
  // The licence's name only: the catalogue's curation notes stay in the record (live, 10 Dec: a note with a name in it).
  const ea = { evidence: [ev({ fid: "E2", dataset: "Historic Landfill Sites, England", publisher: "Environment Agency", licence: "Environment Agency Conditional Licence (accepted for screening, Rob, 24 Nov 2026: site names and dates only)", checked: "2026-12-10T09:41:00Z" })] };
  ea.relevance = relevanceOf(ea.evidence, ctx);
  assert.equal(sourceNote(ea, { terms: true }), "Source: Historic Landfill Sites, England (Environment Agency). Licence: Environment Agency Conditional Licence (not confirmed for commercial use); read 10 Dec 2026.");
  const all = new Set(); const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { if (/^licen[cs]e$/.test(k) && typeof v === "string") all.add(v); else walk(v); } };
  for (const f of fs.readdirSync(new URL("../catalogue/config/", import.meta.url))) walk(JSON.parse(fs.readFileSync(new URL(`../catalogue/config/${f}`, import.meta.url), "utf8")));
  for (const t of all) assert.doesNotMatch(licenceName(t), /\bRob\b|accepted|read by|stated on|\d{4}-\d\d/, t);
});
test("the source note names the other sources, once each, without repeating the lead's caveat (6 Dec)", () => {
  const osm = (k) => `OpenStreetMap: ${k} (completeness varies; Tobler's copy, data as of 2026-11-27)`;
  const flag = { evidence: [
    ev({ fid: "E1", dataset: `${osm("main roads")}; ${osm("B roads")}`, publisher: "OpenStreetMap contributors" }),
    ev({ fid: "E2", dataset: osm("main roads"), publisher: "OpenStreetMap contributors" })] };
  flag.relevance = relevanceOf(flag.evidence, ctx);
  assert.equal(sourceNote(flag), `Source: ${osm("main roads")}; also OpenStreetMap: B roads.`);
  const many = { evidence: ["A", "B", "C", "D", "E"].map((d, i) => ev({ fid: `E${i + 1}`, dataset: d })) };
  many.relevance = relevanceOf(many.evidence, ctx);
  assert.match(sourceNote(many), /; also 4 other sources\.$/);
  const three = { evidence: ["A", "B", "C"].map((d, i) => ev({ fid: `E${i + 1}`, dataset: d })) };
  three.relevance = relevanceOf(three.evidence, ctx);
  assert.match(sourceNote(three), /; also [BC]; [BC]\.$/);
});
test("headline: what's on the site, how many more in range, what couldn't be answered", () => {
  const flags = [{ relevance: { class: "on_site", label: "Flood zones (rivers and sea)" } }, { relevance: { class: "at_edge", label: "Pipelines" } }, { relevance: { class: "in_range", label: "Listed buildings" } }];
  const h = headlineOf(flags, checks);
  assert.equal(headlineText(h), "On the site or at its edge: Flood zones and pipelines. 1 more flag within range. 1 of 5 checks couldn't be answered, 1 of them must-checks.");
  assert.equal(headlineText(headlineOf([], checks.slice(0, 4))), "No flags raised. All 4 checks answered.");
  assert.ok(!/major issue|severity|confidence/i.test(headlineText(h)));
});

// The three runs Rob approved: the order he saw (by the ids those runs had then).
const dir = new URL("./fixtures/gate/", import.meta.url);
const approved = { R6: ["F-01", "F-03", "F-02", "F-05", "F-08", "F-06", "F-04", "F-07"], R17: ["F-01", "F-04", "F-03", "F-02", "F-05", "F-08", "F-06", "F-07"], R19: ["F-02", "F-04", "F-05", "F-01", "F-06", "F-03", "F-07"] };
for (const [site, order] of Object.entries(approved)) {
  test(`${site} reads in the order Rob approved`, () => {
    const r = JSON.parse(fs.readFileSync(new URL(`size-keeps-${site}.json`, dir))).record.tobler_run;
    const maps = checkMaps(r.checks);
    const flags = r.flags.map((f, i) => ({ ...f, _i: i, relevance: relevanceOf(f.evidence, maps) }));
    flags.sort(compareFlags(Object.keys(r.topic_labels)));
    assert.deepEqual(flags.map((f) => f.id), order);
    assert.ok(flags.every((f) => CLASSES[f.relevance?.class]));
  });
}

// The far end (lesson 8): a screen ordered by relevance reads without any rating in the reply, the report rows, the
// headline and the share link. R19 as it would be recorded now.
const { screenReply } = await import("../js/runreply.js");
const { findingRows, decisionText } = await import("../js/report.js");
const { slimRun } = await import("../js/share.js");
const { findingId } = await import("../js/run/ids.js");
const rec19 = JSON.parse(fs.readFileSync(new URL("size-keeps-R19.json", dir))).record;
{
  const r = rec19.tobler_run; const maps = checkMaps(r.checks);
  r.flags = r.flags.map(({ severity, confidence, ...f }, i) => ({ ...f, _i: i, relevance: relevanceOf(f.evidence, maps) })).sort(compareFlags(Object.keys(r.topic_labels)))
    .map(({ _i, ...f }, i) => ({ ...f, id: findingId(i) }));
  r.order = "relevance"; r.headline = headlineOf(r.flags, r.checks); r.decision = null;
}
test("the reply is the headline and a pointer to the card above, with no rating (Rob, 27 Nov: short for a phone)", () => {
  const t = screenReply(rec19);
  assert.match(t, /^\*\*Constraints screen of Learielaw BESS, near Broxburn \(R1\)\.\*\* 7 flags: 3 on the site or at its edge \(surface water flooding, farmland grade and main roads\) and 4 further out\. Also found on the site, not raised as flags: radon potential\. 6 of 39 checks not checked\./);
  assert.match(t, /\n\nThe card above has the flags, their evidence and what wasn't checked\. Ask me about any flag\.$/);
  assert.ok(!/major issue|severity|confidence|most serious/i.test(t), t);
});
test("F numbers follow the card's order", () => {
  assert.deepEqual(rec19.tobler_run.flags.map((f) => f.id), ["F-01", "F-02", "F-03", "F-04", "F-05", "F-06", "F-07"]);
  assert.match(rec19.tobler_run.flags[3].risk, /Gas pipeline/);
});
test("the report's rows carry the class and source note; its decision line is the headline", () => {
  const rows = findingRows(rec19.tobler_run);
  assert.equal(rows[3].relevance_badge, "In range");
  assert.match(rows[3].source_note, /^Source: OpenStreetMap: pipelines/);
  assert.equal(rows[3].severity, undefined);
  const d = decisionText(rec19.tobler_run);
  assert.ok(d.headline && /^7 flags: 3 on the site or at its edge/.test(d.head));
});
test("the share link keeps the order, the headline and each flag's class", () => {
  const slim = slimRun(rec19).tobler_run;
  assert.equal(slim.order, "relevance");
  assert.equal(slim.headline.direct, 3);
  assert.equal(slim.flags[3].relevance.class, "in_range");
  assert.ok(!("severity" in slim.flags[0]) && !("confidence" in slim.flags[0]));
});

// Step 2 (Rob, 29 Nov): the analyst writes what the thing is and what it means; code writes where it is.
const flagAt = (ev1, more = []) => { const evidence = [ev1, ...more].map(ev); return { evidence, relevance: relevanceOf(evidence, ctx) }; };
test("the risk line: code writes the place words from the closest traced evidence", () => {
  const homes = flagAt({ fid: "E2", distance_km: 0.08, relation: "outside", name: "Gas main" });
  assert.equal(riskLine({ ...homes, what: "Pipelines", concern: "crossing agreements" }, m), "Pipelines, 80 m from the edge: crossing agreements");
  const on = flagAt({ fid: "E1", distance_km: 0, relation: "within", name: "Linlithgow Loch SSSI" });
  assert.equal(riskLine({ ...on, what: "SSSI" }, m), "SSSI on the site");
  const cross = flagAt({ fid: "E3", distance_km: 0, relation: "crosses", site_share: 0.04, name: "Flood Zone 3" });
  assert.equal(riskLine({ ...cross, what: "River flood zones", concern: "flood risk to access" }, m), "River flood zones crossing the site's edge, 4% of the site: flood risk to access");
  const edge = flagAt({ fid: "E2", distance_km: 0.02, relation: "adjacent", name: "Gas main" });
  assert.equal(riskLine({ ...edge, what: "Pipelines" }, m), "Pipelines, 20 m from the edge");
  const touch = flagAt({ fid: "E2", distance_km: 0, relation: "adjacent", name: "Gas main" });
  assert.equal(placeWords(touch, m), "at the site's edge");
  // Two things in two places: the words say which is nearest, never that both are there.
  const two = flagAt({ fid: "E1", distance_km: 0, relation: "within" }, [{ fid: "E9", distance_km: 0.3, relation: "outside" }]);
  assert.equal(riskLine({ ...two, what: "SSSI and Special Area of Conservation" }, m), "SSSI and Special Area of Conservation, at least one on the site");
  const far = flagAt({ fid: "E2", distance_km: 0.13, relation: "outside" }, [{ fid: "E9", distance_km: 0.4, relation: "outside" }]);
  assert.equal(placeWords(far, m), ", nearest 130 m from the edge");
  assert.equal(placeWords({ relevance: { class: "in_search_area", distance_km: 0 }, evidence: [] }, m), "in the search area");
  assert.equal(placeWords({ relevance: { class: "in_search_area", distance_km: 0 }, evidence: [ev({ fid: "E1", distance_km: 0, in_search_area: true, band: "in the search area" })] }, m), "in the search area", "one feature in a search area isn't 'at least one'");
});

test("the risk line is built at display time, so a units switch is a redraw; old flags show as they were", () => {
  const f = { ...flagAt({ fid: "E2", distance_km: 0.5, relation: "outside" }), what: "Pipelines" };
  assert.equal(riskLine(f, (km) => unitDist(km, "metric")), "Pipelines, 500 m from the edge");
  assert.equal(riskLine(f, (km) => unitDist(km, "imperial")), "Pipelines, 0.31 mi from the edge");
  assert.equal(riskLine({ risk: "Homes at the site edge", relevance: f.relevance }), "Homes at the site edge", "a flag from before 29 Nov keeps its words");
});

test("the guard: place words in the analyst's parts are overruled, kept as written, and recorded", () => {
  const f = flagAt({ fid: "E2", distance_km: 0.69, relation: "outside", name: "Gas main" });
  const ok = flagWords({ what: "Pipelines", concern: "crossing agreements and SIMOPS." }, f.relevance, f);
  assert.deepEqual([ok.what, ok.concern, ok.overruled], ["Pipelines", "crossing agreements and SIMOPS", undefined]);
  const w = flagWords({ what: "Pipeline at the site's edge", concern: "crossing agreements" }, f.relevance, f);
  assert.equal(w.what, "Pipelines (Gas main)", "the check's own name, with the feature's");
  assert.equal(w.concern, "crossing agreements");
  assert.deepEqual(w.overruled, [{ part: "what", said: "at the site's edge" }]);
  assert.equal(w.analyst_words, "Pipeline at the site's edge: crossing agreements");
  const c = flagWords({ what: "Pipelines", concern: "works next to a live main" }, f.relevance, f);
  assert.equal(c.concern, undefined, "a concern that places the thing is left off the line");
  assert.deepEqual(c.overruled, [{ part: "concern", said: "next to" }]);
  // The old shape, "risk" alone, is read as what: concern.
  const old = flagWords({ risk: "Homes adjacent to the site: noise" }, f.relevance, f);
  assert.deepEqual([old.what, old.concern], ["Pipelines (Gas main)", "noise"]);
  for (const t of ["on the site", "at the site edge", "next to", "adjacent", "nearby", "within 250 m", "about 0.5 km away", "at 1.35 km", "at 4–5 km", "80 m from the edge", "around the site", "close by"]) assert.ok(placePhraseIn(`Thing ${t}`), t);
  for (const t of ["Homes", "185 m turbines may need aviation safeguarding", "a 132 kV line", "Grade II listed farmhouse", "setting affected by turbines"]) assert.equal(placePhraseIn(t), null, t);
});

test("F98: a flag named after a check that found nothing reads as the check its evidence traced to", () => {
  // Silverdale (NSW): the analyst named the flag after the Aboriginal heritage check, which was a gap (AHIMS is restricted);
  // the only evidence was a Native Land Digital territory, read by the indicative territories check.
  const rel = { check: "indigenous.territories", label: "Indigenous territories (indicative)", nearest_name: "Dharug", class: "on_site" };
  const checks = [
    { id: "indigenous.territories", label: "Indigenous territories (indicative)", state: "found" },
    { id: "indigenous.aboriginal-heritage", label: "Aboriginal cultural heritage: registered places and sensitive areas", state: "not_checked" },
    { id: "heritage.listed-buildings", label: "Listed buildings", state: "none" },
  ];
  const w = flagWords({ what: "Aboriginal cultural heritage: registered places", concern: "an AHIMS site may be disturbed" }, rel, { evidence: [] }, checks);
  assert.equal(w.what, "Indigenous territories (Dharug)", "named after what the evidence is");
  assert.equal(w.concern, undefined, "the concern about the unsearched register is left off");
  assert.deepEqual(w.overruled.map((o) => [o.part, o.check || null, o.state || null]), [["what", "indigenous.aboriginal-heritage", "not_checked"], ["concern", null, null]]);
  assert.equal(w.analyst_words, "Aboriginal cultural heritage: registered places: an AHIMS site may be disturbed", "the analyst's words are kept");
  // Without the run's checks (an old caller), nothing changes.
  assert.equal(flagWords({ what: "Aboriginal cultural heritage: registered places" }, rel, { evidence: [] }).what, "Aboriginal cultural heritage: registered places");
  // Named after the check the evidence traced to, or after a check that found something: the analyst's name stands.
  assert.equal(flagWords({ what: "Indigenous territories", concern: "consult" }, rel, { evidence: [] }, checks).overruled, undefined);
  const found = checks.map((c) => (c.id === "indigenous.aboriginal-heritage" ? { ...c, state: "found" } : c));
  assert.equal(flagWords({ what: "Aboriginal cultural heritage" }, rel, { evidence: [] }, found).what, "Aboriginal cultural heritage");
  // A head shared with a check that found something can't be told apart: stands. A check from before states: stands.
  const shared = [...checks, { id: "x.aboriginal-heritage-vic", label: "Aboriginal cultural heritage (Victoria)", state: "found" }];
  assert.equal(flagWords({ what: "Aboriginal cultural heritage" }, rel, { evidence: [] }, shared).overruled, undefined);
  assert.equal(flagWords({ what: "Aboriginal cultural heritage" }, rel, { evidence: [] }, checks.map(({ state, ...c }) => c)).overruled, undefined);
  // A word that merely starts the same way isn't a name ("Listed buildingsX"), and a short head is too general.
  assert.equal(flagWords({ what: "Listed buildingsX matter" }, rel, { evidence: [] }, checks).overruled, undefined);
  assert.equal(flagWords({ what: "Listed buildings: a farmhouse" }, rel, { evidence: [] }, checks).overruled[0].check, "heritage.listed-buildings");
});

console.log(`relevance: ${passed} passed`);

test("an OpenStreetMap distance under 50 m reads 'within 50 m' in the flag's line, its place words and the briefing (Rob, 8 Dec)", async () => {
  const { placeParts, spokenPlace } = await import("../js/relevance.js");
  const { whereWords } = await import("../js/relation.js");
  const flag = { relevance: { class: "at_edge", distance_km: 0.013, precision_m: 50, relation: "adjacent", label: "Power lines" } };
  assert.equal(placeWords(flag), ", within 50 m of the edge");
  assert.deepEqual(placeParts(flag), { kind: "within", many: false, km: 0.05 });
  assert.equal(spokenPlace(flag, (km) => `${km * 1000} metres`), "within 50 metres of the edge");
  assert.equal(whereWords({ relation: "adjacent", distance_km: 0.013, precision_m: 50 }), "within 50 m of the site");
  assert.equal(whereWords({ relation: "adjacent", distance_km: 0.013 }), "next to the site, 13 m", "no precision: the measured figure");
  assert.equal(placeWords({ relevance: { ...flag.relevance, distance_km: 0.2 } }), ", 200 m from the edge", "beyond the precision: the figure");
});
