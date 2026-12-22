// Tests for checks as data (catalogue/checks.json, js/checks.js) and the decision rule restated in terms of checks.
// The run's own use of the checks (fetching, the analyst's lines, the record) is tested in ntrrun.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as K from "../js/checks.js";
import { LADDER } from "../js/reach.js";
import * as turf from "../js/vendor/turf.js";
import { areasNear, REGION_FILES } from "../js/ukareas.js";
import { settleDecision } from "../js/industry.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
import { OSM_KINDS } from "../js/osmchecks.js";
import { readCatalogue } from "./catalogue.mjs";
const cat = readCatalogue();
const box = (lon, lat, d = 0.05) => [lon - d, lat - d, lon + d, lat + d];
// UK nations and councils, Dutch provinces and Australian states on their real outlines (data/ref/*-areas.json), as
// the run measures them (js/ukareas.js regionsNear, the same files merged, out to 60 km).
const REGIONS = REGION_FILES.map((r) => ({ ...r, fc: JSON.parse(readFileSync(new URL(`../data/ref/${r.layer}.json`, import.meta.url), "utf8")) }));
const UK = REGIONS[0].fc;
const withAreas = (site) => {
  if ("areas" in site) return site;
  const g = K.growBox(site.bbox, 60), areas = {};
  for (const r of REGIONS) {
    const w = r.window;
    if (g[2] < w[0] || g[0] > w[2] || g[3] < w[1] || g[1] > w[3]) continue;
    Object.assign(areas, areasNear(r.fc, turf.bboxPolygon(site.bbox), 60, { onLand: !site.offshore && (site.countries || []).includes(r.country) }));
  }
  return { ...site, areas };
};
const P = (site, scale, opts) => K.planChecks(cat, withAreas(site), scale, opts);
const ids = (plans) => plans.map((p) => p.check.id);

await test("the catalogue: twelve topics plus Indigenous Peoples for global work; every check sound", () => {
  const topics = cat.topics.map((t) => t.id);
  assert.equal(topics.filter((t) => t !== "indigenous").length, 12);
  assert.equal(cat.version, "14", "10 at switch-over (7 Dec), when the configuration files became the source; 11 with SEPA's water authorisations (tidy 1a); 12 residential land (8 Dec); 13 England's surface water, Green Belt and conservation areas (9 Dec); 14 buildings near the site, and secondary roads everywhere (22 Dec)");
  assert.ok(topics.includes("topography") && topics.includes("hazards"));
  assert.equal(cat.scales, undefined, "one ladder for every check (js/reach.js), not a band set per scale");
  const seen = new Set();
  for (const c of cat.checks) {
    assert.ok(!seen.has(c.id), `${c.id} is unique`); seen.add(c.id);
    assert.ok(topics.includes(c.topic), `${c.id}: topic ${c.topic}`);
    assert.ok(["count_by_band", "value_at_site", "inside", "classes"].includes(c.answer), `${c.id}: answer`);
    assert.ok(c.sources.length, `${c.id} has sources`);
    if (c.answer === "value_at_site") assert.equal(c.reach_km, null, `${c.id}: values read the site`);
    else for (const s of ["local", "regional", "global"]) assert.ok(s in c.reach_km, `${c.id}: reach at ${s}`);
    for (const s of c.sources) {
      assert.ok(s.atlas_id || s.service || s.tool || s.osm || s.pending || s.policy, `${c.id}: each source is an atlas layer, a keyed service, a tool, an OpenStreetMap kind, a policy or pending`);
      // A policy line (9 Dec: Green Belt in Wales and Northern Ireland) answers "none" from a plan, so it names the plan.
      if (s.policy) { assert.ok(!s.atlas_id && !s.osm && !s.pending, `${c.id}: a policy line is only that`); assert.ok(s.record?.title && s.record?.publisher && s.record?.licence, `${c.id}: a policy line names its plan`); }
      // OpenStreetMap's completeness varies by place, so it never decides a topic on its own (24 Nov).
      if (s.osm) { assert.ok(OSM_KINDS[s.osm], `${c.id}: OpenStreetMap kind ${s.osm} is known`); assert.equal(c.must, false, `${c.id}: an OpenStreetMap check is never a must`); }
      // A keyed service outside the atlas (9 Dec: the historic maps) is one js/datatools.js knows how to ask, with its record.
      if (s.service) { assert.ok(["historic-maps"].includes(s.service), `${c.id}: service ${s.service} is known`); assert.ok(!s.atlas_id && !s.osm, `${c.id}: a service line is only that`); assert.ok(s.record?.title && s.record?.publisher && s.record?.licence && s.record?.as_of, `${c.id}: record kept`); }
      if (s.atlas_id) { assert.match(s.atlas_id, /^[0-9a-f]{16}$/); assert.ok(s.record?.title && s.record?.publisher && s.record?.licence && s.record?.as_of, `${c.id}: record kept`); }
    }
  }
});

await test("bands inside a reach, and their labels", () => {
  assert.deepEqual(K.bandsFor(LADDER, 10), [0.1, 0.25, 0.5, 1, 2, 5, 10]);
  assert.deepEqual(K.bandsFor(LADDER, 7), [0.1, 0.25, 0.5, 1, 2, 5, 7]);
  assert.deepEqual(K.bandsFor(LADDER, 2), [0.1, 0.25, 0.5, 1, 2]);
  assert.deepEqual(K.bandsFor(LADDER, 0), []);
  assert.equal(K.bandLabel(0, 0.05), "0–50 m");
  assert.equal(K.bandLabel(0.05, 0.25), "50–250 m");
  assert.equal(K.bandLabel(0.5, 2), "500 m–2 km");
  assert.equal(K.bandLabel(2, 5), "2–5 km");
});

await test("checks for what isn't published as GIS data say so and name who to ask (tidy A1, 6 Dec)", () => {
  // Scotland (near Kirkintilloch): safeguarding, low flying and private water supplies apply; rights of way don't
  // (England and Wales only; Scotland's core paths are another check).
  const sc = P({ bbox: box(-4.15, 55.94), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
  const of = (plans, id) => plans.find((p) => p.check.id === id);
  for (const id of ["material.aerodrome-safeguarding", "material.military-low-flying", "water.private-water-supplies"]) assert.ok(of(sc, id), id);
  assert.ok(!of(sc, "community.rights-of-way"));
  const lf = K.unsourced(of(sc, "material.military-low-flying"));
  assert.equal(lf.state, "not_checked");
  assert.equal(lf.reason, "not_published");
  assert.match(lf.why, /^not published as GIS data .*; ask the MOD's safeguarding team \(DIO\)$/);
  assert.match(K.checkLine(lf), /^not checked: not published as GIS data/);
  // Scotland's private supplies: a layer exists (licence not stated), so pending, not "not published", and the
  // offer can't bring it in on a licence hold.
  const pw = K.unsourced(of(sc, "water.private-water-supplies"));
  assert.equal(pw.reason, "pending");
  assert.match(pw.why, /licence isn't stated.*; ask the council's environmental health team$/);
  // Safeguarding has some local copies: pending (the offer may find a council's), with who to ask.
  const sg = K.unsourced(of(sc, "material.aerodrome-safeguarding"));
  assert.equal(sg.reason, "pending");
  assert.match(sg.why, /; ask the aerodromes nearby, NATS and the MOD's safeguarding team \(DIO\)$/);
  // England (Leeds): rights of way apply, with the highway authority named; private supplies not published.
  const en = P({ bbox: box(-1.55, 53.8), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
  assert.match(K.unsourced(of(en, "community.rights-of-way")).why, /; ask the highway authority/);
  assert.equal(K.unsourced(of(en, "water.private-water-supplies")).reason, "not_published");
  // None of these is a must-check: a topic is never held short of evidence by a check that can't be run anywhere.
  for (const id of ["material.aerodrome-safeguarding", "material.military-low-flying", "water.private-water-supplies", "community.rights-of-way"]) assert.equal(cat.checks.find((c) => c.id === id).must, false, id);
  // At sea none of them applies.
  const sea = P({ bbox: box(1.9, 54.8, 0.3), countries: [], offshore: true, sea: true }, "regional");
  assert.ok(!ids(sea).some((x) => /aerodrome-safeguarding|low-flying|private-water|rights-of-way/.test(x)));
});

await test("selection by setting, region and scale; sources by country and box", () => {
  // Onshore in the Netherlands, regional. Since the NL draft (7 Dec, configuration step b: catalogue/config/nl.json) the
  // UK-only checks with a Dutch layer or gap apply too, and RVO's Natura 2000 layer answers in place of the EEA's (which
  // times out from cloud machines); US habitat and sea checks stay out. OpenStreetMap's infrastructure and receptors and
  // the global active faults apply everywhere on land; Indigenous territories only where Native Land Digital maps them.
  const nl = P({ bbox: box(4.93, 51.49), countries: ["Netherlands"], offshore: false, sea: false }, "regional");
  assert.deepEqual(ids(nl), ["bio.sac", "bio.spa", "bio.ramsar", "bio.national-sites", "bio.nature-network", "community.homes", "community.buildings", "community.dwellings", "community.schools", "community.health-care",
    "community.radon", "air.permitted-sites", "hazards.active-faults", "material.power-lines", "material.substations", "material.pipelines",
    "material.main-roads", "material.railways", "material.aerodromes", "material.aerodrome-safeguarding", "material.wind-turbines", "topo.elevation",
    "context.boundaries", "heritage.scheduled-monuments", "heritage.listed-buildings", "heritage.world-heritage", "heritage.whs-buffer",
    "heritage.conservation-areas", "landscape.national-parks", "landscape.national-landscapes", "landscape.local-designations", "water.flood-zones",
    "water.flood-defences", "water.surface-water",
    "water.water-bodies", "water.watercourses", "water.source-protection", "water.pollution-incidents", "land.farmland-grade", "ground.peat",
    "ground.landfill", "ground.mining-waste", "ground.council-records"], "the NL draft's checks (since 13 Dec, conservation areas from the RCE's townscapes and the flood defences); still no UK-local ones (SSSI risk zones, coal mining, rights of way)");
  assert.deepEqual(nl[0].sources.map((x) => x.atlas_id), ["9727d665d1fefb83"]);
  assert.equal(nl[0].reach_km, 10);
  const regions = (plans, id) => plans.find((p) => p.check.id === id).sources.map((x) => x.region);
  // Linlithgow, local: Scotland's layers only (England's are out of a 2 km reach; JNCC is for the sea; EU not in the UK).
  const sc = P({ bbox: box(-3.6, 55.97), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
  assert.deepEqual(regions(sc, "bio.sac"), ["Scotland"]);
  assert.deepEqual(regions(sc, "bio.national-sites"), ["Scotland"]);
  assert.deepEqual(regions(sc, "bio.ancient-woodland"), ["Scotland"]);
  assert.ok(ids(sc).includes("bio.ramsar"));
  // Berwick, regional (10 km): both nations, because the reach crosses the border.
  const bw = P({ bbox: box(-2.0, 55.77, 0.01), countries: ["United Kingdom"], offshore: false, sea: true, coast_km: 0.5 }, "regional");
  assert.deepEqual(regions(bw, "bio.sac"), ["England", "Scotland", "UK offshore, beyond 12 nm"]);
  // Belfast: Northern Ireland; ancient woodland there has no layer (pending), so the check says so.
  const bf = P({ bbox: box(-5.93, 54.6), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
  assert.ok(regions(bf, "bio.sac").includes("Northern Ireland"));
  const awNI = bf.find((p) => p.check.id === "bio.ancient-woodland");
  assert.equal(K.unsourced({ ...awNI, sources: awNI.sources.filter((x) => x.region === "Northern Ireland") }).reason, "pending");
  // Northern France, inside the UK's boxes: the country decides on land (EU layer, no UK-only checks).
  const fr = P({ bbox: box(1.85, 50.9), countries: ["France"], offshore: false, sea: true, coast_km: 3 }, "regional");
  assert.ok(fr.find((p) => p.check.id === "bio.sac").sources.some((x) => x.atlas_id === "2764f9d94e700980"));
  assert.ok(!ids(fr).includes("bio.ramsar") && !ids(fr).includes("bio.ancient-woodland"));
  // Dogger Bank, global: JNCC's offshore layer and the EU's (the Dutch Doggersbank), and England's in its box.
  const ns = P({ bbox: box(1.9, 54.8, 0.3), countries: [], offshore: true, sea: true }, "global");
  const sac = regions(ns, "bio.sac");
  assert.ok(sac.includes("UK offshore, beyond 12 nm") && sac.includes("EU (not UK since 2021)"), sac.join());
  assert.ok(ids(ns).includes("topo.water-depth") && !ids(ns).includes("topo.elevation") && !ids(ns).includes("bio.ancient-woodland"));
  // Kenya onshore: Natura doesn't apply at all; national sites apply but have no source here.
  const ke = P({ bbox: box(36.8, -1.3), countries: ["Kenya"], offshore: false, sea: false }, "regional");
  assert.ok(!ids(ke).includes("bio.sac"));
  const nat = ke.find((p) => p.check.id === "bio.national-sites");
  assert.equal(nat.source, null);
  assert.equal(K.unsourced(nat).reason, "no_source");
  // Tropical sea: coral reefs apply; marine mammal areas have no reach at local scale.
  const tr = P({ bbox: box(39.5, -4), countries: [], offshore: true, sea: true }, "local");
  assert.ok(!ids(tr).includes("bio.marine-mammal-areas") && !ids(tr).includes("bio.coral-reefs"), "no local reach");
  assert.ok(ids(P({ bbox: box(39.5, -4), countries: [], offshore: true, sea: true }, "regional")).includes("bio.coral-reefs"));
  // Inside only: every count looks inside.
  assert.ok(P({ bbox: box(4.93, 51.49), countries: ["Netherlands"], offshore: false, sea: false }, "regional", { inside: true }).filter((p) => p.reach_km != null).every((p) => p.reach_km === 0));
});

const plan = (id, scale = "regional", reach) => {
  const check = cat.checks.find((c) => c.id === id);
  return { check, source: check.sources.at(-1), reach_km: reach ?? check.reach_km?.[scale] ?? null, scale };
};

await test("imperial: the same features counted on the round ladder, and the line in the reader's units (package C)", () => {
  const sac = plan("bio.sac");
  const f = K.fromFeatures(sac, [
    { name: "Inside SAC", distance_km: 0 }, { name: "Next door", distance_km: 0.05 }, { name: "Half a mile", distance_km: 0.7 },
    { name: "Near SAC", distance_km: 1.5 }, { name: "Mid SAC", distance_km: 6 }], LADDER, { fetched_km: 20 });
  // 10 km reach: imperial bands to 6.21 mi, the last one cut at the reach.
  assert.deepEqual(f.bands_imperial.map((b) => [b.label, b.count]), [["on site", 1], ["0–300 ft", 1], ["300–1,000 ft", 0], ["1,000 ft–¼ mi", 0],
    ["¼–½ mi", 1], ["½–1 mi", 1], ["1–2 mi", 0], ["2–5 mi", 1], ["5–6.21 mi", 0]]);
  assert.equal(f.bands_imperial.at(-1).to_km, 10, "edges stay in km");
  assert.equal(K.checkLine(f), "5 within 10 km (1 on site, 1 at 0–100 m, 1 at 500 m–1 km, 1 at 1–2 km, 1 at 5–10 km); nearest Inside SAC (on site)", "metric unchanged");
  assert.equal(K.checkLine(f, { units: "imperial" }), "5 within 6.21 mi (1 on site, 1 at 0–300 ft, 1 at ¼–½ mi, 1 at ½–1 mi, 1 at 2–5 mi); nearest Inside SAC (on site)");
  assert.match(K.checkLine(f, { units: "imperial", both: true }), /^5 within 6\.21 mi \(10 km\)/);
  // An older run without imperial counts: its metric bands, with the words converted.
  const old = { ...f }; delete old.bands_imperial;
  assert.match(K.checkLine(old, { units: "imperial" }), /1 at 0–330 ft, 1 at 0\.31–0\.62 mi/);
  // The view the page draws follows the units it's given.
  const view = K.checksView({ checks: [{ ...f, id: "bio.sac", label: "SACs", topic: "biodiversity" }], topic_labels: { biodiversity: "Biodiversity" } }, "imperial");
  assert.match(view.groups[0].items[0].line, /6\.21 mi/);
});

await test("every state: found by band, none found, not checked for each reason", () => {
  const sac = plan("bio.sac");
  const f = K.fromFeatures(sac, [
    { name: "Inside SAC", distance_km: 0 }, { name: "Near SAC", distance_km: 1.5 }, { name: "Mid SAC", distance_km: 6 },
    { name: "Beyond", distance_km: 15 }, { name: "Wide area", distance_km: 0, around_site: true }], LADDER,
  { dataset: "Natura", publisher: "EEA", licence: "attribution", checked_at: "2026-11-23", fetched_km: 20 });
  assert.equal(f.state, "found");
  assert.equal(f.count, 4, "beyond the reach isn't counted");
  assert.deepEqual(f.bands.map((b) => [b.label, b.count]), [["on site", 1], ["0–100 m", 0], ["100–250 m", 0], ["250–500 m", 0], ["500 m–1 km", 0], ["1–2 km", 1], ["2–5 km", 0], ["5–10 km", 1]]);
  assert.equal(f.around, 1);
  assert.equal(f.nearest.name, "Inside SAC");
  assert.equal(f.source.publisher, "EEA");
  assert.equal(K.checkLine(f), "4 within 10 km (1 on site, 1 at 1–2 km, 1 at 5–10 km, 1 around the site); nearest Inside SAC (on site)");
  const n = K.fromFeatures(sac, [{ name: "Far", distance_km: 30 }], LADDER, { fetched_km: 20 });
  assert.equal(n.state, "none");
  assert.equal(K.checkLine(n), "none found within 10 km");
  // Reach longer than the tools fetch: cut, and said.
  const b = K.fromFeatures(plan("context.boundaries", "global"), [{ name: "Belgium", distance_km: 40 }], LADDER, { fetched_km: 50 });
  assert.equal(b.reach_km, 50);
  assert.match(K.checkLine(b), /within 50 km \(of 100 km: the tools fetch to 50 km\)/);
  // Not checked: licence, failure, pending, no source.
  const lic = K.notChecked(plan("bio.marine-protected"), "This dataset's licence is non-commercial (e.g. WDPA). Tobler leaves it out unless the person switches on non-commercial data in settings.");
  assert.equal(lic.state, "not_checked"); assert.equal(lic.reason, "licence");
  assert.doesNotMatch(lic.why, /Tobler leaves/, "first sentence only");
  assert.equal(K.notChecked(sac, "The publisher's service didn't answer: 503").reason, "failed");
  assert.equal(K.unsourced({ ...sac, sources: [{ region: "X", pending: "not in yet" }] }).reason, "pending");
  assert.match(K.checkLine(K.unsourced({ ...sac, source: null })), /^not checked: no source for this region$/);
  // Inside.
  const m = K.fromFeatures(plan("material.marpol-special-areas"), [{ name: "North West European waters", distance_km: 0, around_site: true }], [], {});
  assert.equal(m.inside, true);
  assert.equal(K.checkLine(m), "the site is inside North West European waters (a wide area it lies within)");
  assert.equal(K.checkLine(K.fromFeatures(plan("material.marpol-special-areas"), [], [], {})), "the site isn't inside one");
  // A search area is never "on site".
  assert.equal(K.checkLine({ ...f, search_area: true }), "4 within 10 km (1 in the search area, 1 at 1–2 km, 1 at 5–10 km, 1 around the site); nearest Inside SAC (in the search area)");
  // Values.
  const v = K.fromValue(plan("topo.elevation"), { text: "about 25 m", meta: { dataset: "DEM", publisher: "NOAA" } });
  assert.equal(K.checkLine(v), "about 25 m");
});

await test("SEPA's water authorisations: three kinds from one layer, named by activity, counted per record (tidy 1a)", () => {
  // Real activity values from SEPA's layer (7 Dec), one record each unless said; codes are made up.
  const rec = (activity, km, no, regulatory_area = "Water") => ({ name: activity ?? "Water authorisation (activity not stated)", distance_km: km,
    extra: { authorisation_no: no, regulatory_area, authorisation_level: "CAR Registration" } });
  const feats = [
    rec("Sewage (Private) Primary", 0.2, "CAR/R/1"), rec("Sewage (Private) Primary", 0.25, "CAR/R/2"), rec("Sewage (Private) Primary", 0.3, "CAR/R/3"),
    rec("Sewage (Private) Primary", 0.3, "CAR/R/3"), // the same record twice (two fetches) counts once, by its number
    rec("Point Source Registration - New Sewage Treatment System to Land - septic tank or better to full soakaway (VP > 15)", 0.6, "CAR/R/4"),
    rec("Point Source - Discharge from a Public Sewage Treatment System", 0.4, "CAR/L/5"),
    rec("Sewage (Public) Combined Sewer Overflow (CSO)", 0.7, "CAR/L/6"),
    rec("Abstraction Hydropower; Abstraction Return; Impoundment Hydropower", 0.5, "CAR/L/7"),
    rec("Agriculture (irrigation - mobile plant)", 0.8, "CAR/R/8"), rec("Industrial or Commercial: Process Water", 0.9, "CAR/R/9"),
    rec("Bridging Culvert", 0.1, "CAR/R/10"), rec(null, 0.15, "CAR/R/11"),
    rec("Engineering - Diversion / Realignment; Point Source - Discharge from a Private Sewage Treatment Works; Water Resources - Abstraction which is a micro activity", 0.95, "CAR/L/12"),
    rec("Sewage (Private) Primary", 0.05, "PPC/A/13", "Waste"), // not a Water record
  ];
  const count = (id) => {
    const pl = plan(id), src = pl.check.sources[0];
    assert.equal(src.name_field, "authorisation_activity", `${id} is named by activity`);
    assert.ok(!JSON.stringify(src).includes("holder"), `${id} never reads the holder`);
    return K.fromSources(pl, [{ source: src, features: feats, meta: { dataset: "SEPA", publisher: "SEPA", licence: "OGL", checked_at: "2026-12-07", fetched_km: 1 } }], LADDER);
  };
  const priv = count("water.private-sewage"), abs = count("water.abstractions"), other = count("water.other-authorisations");
  assert.equal(priv.count, 5, "four private records plus the mixed one; same name, different numbers, all counted; public sewage isn't private");
  assert.equal(abs.count, 4, "hydropower, irrigation, process water and the mixed one");
  assert.equal(other.count, 4, "public sewage, the overflow, the culvert and the record with no activity");
  assert.equal(priv.partial ? true : priv.state === "found", true);
  // Two nations' layers naming the same site, coded in their own numberings, count it once where the two parts meet at
  // the border (step 5: a proper name and touching; before, the same name within 0.5 km of distance did it).
  const sac = plan("bio.sac"), [ne, ns] = sac.check.sources;
  const half = (w, e) => { const geometry = { type: "Polygon", coordinates: [[[w, 55.6], [e, 55.6], [e, 55.7], [w, 55.7], [w, 55.6]]] }; return { geometry, bbox: [w, 55.6, e, 55.7] }; };
  const two = K.fromSources(sac, [{ source: ne, features: [{ name: "River Tweed", distance_km: 1, extra: { SAC_CODE: "A" }, ...half(-2.1, -2.0) }], meta: { dataset: "a", fetched_km: 20 } },
    { source: ns, features: [{ name: "River Tweed", distance_km: 1.2, extra: { PA_CODE: "B" }, ...half(-2.2, -2.1) }], meta: { dataset: "b", fetched_km: 20 } }], LADDER);
  assert.equal(two.count, 1);
  const apart = K.fromSources(sac, [{ source: ne, features: [{ name: "River Tweed", distance_km: 1, extra: { SAC_CODE: "A" }, ...half(-2.1, -2.0) }], meta: { dataset: "a", fetched_km: 20 } },
    { source: ns, features: [{ name: "River Tweed", distance_km: 1.2, extra: { PA_CODE: "B" }, ...half(-2.4, -2.3) }], meta: { dataset: "b", fetched_km: 20 } }], LADDER);
  assert.equal(apart.count, 2, "the same name on two shapes 6 km apart: two");
  // Scotland gets the three lines; England has no source for the two discharge lines, so they're not checked there,
  // never none found. Abstractions answer in England from the EA's licences since 9 Dec, never with SEPA's layer.
  const at = (lon, lat) => P({ bbox: box(lon, lat, 0.01), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
  for (const id of ["water.abstractions", "water.private-sewage", "water.other-authorisations"]) {
    const sc = at(-3.6, 55.97).find((p) => p.check.id === id);
    assert.ok(sc && sc.sources.some((s) => s.atlas_id === "b32daeca2c368112") && sc.reach_km === 1, `${id} in Scotland at 1 km`);
    const en = at(-1.08, 53.96).find((p) => p.check.id === id);
    if (id === "water.abstractions") assert.deepEqual(en.sources.map((s) => s.atlas_id), ["02f871844d7c6748"], "England reads the EA's licences only");
    else assert.ok(!en || !en.sources.some((s) => s.atlas_id), `${id} has no layer in England`);
  }
});

await test("several sources: filtered, counted once by code or name, partly checked, supplementary", () => {
  const sac = plan("bio.sac");
  const [ne, ns, , , jncc] = sac.check.sources;
  const site = (name, km, extra = {}) => ({ name, distance_km: km, extra });
  const meta = (dataset) => ({ dataset, publisher: "p", licence: "OGL", checked_at: "2026-11-24", fetched_km: 20 });
  const edge = (w, e) => { const geometry = { type: "Polygon", coordinates: [[[w, 55.8], [e, 55.8], [e, 55.9], [w, 55.9], [w, 55.8]]] }; return { geometry, bbox: [w, 55.8, e, 55.9] }; };
  const r = K.fromSources(sac, [
    // NatureScot's PA_CODE is its own number (8386 style, not England's UK00…), so the two halves of a cross-border
    // site are one by their name and their shapes meeting at the border (identity rules 2 and 4, step 5).
    { source: ne, features: [{ ...site("Berwickshire and North Northumberland Coast", 3, { SAC_CODE: "UK0017072" }), ...edge(-2.0, -1.9) }], meta: meta("NE SAC") },
    { source: ns, features: [{ ...site("Berwickshire and North Northumberland Coast", 2.5, { PA_CODE: "8222" }), ...edge(-2.1, -2.0) }, site("River Tweed", 0, { PA_CODE: "8366" })], meta: meta("NS SAC") },
    { source: jncc, features: [site("Some MCZ", 6, { SITE_CODE: "UKMCZ0001", SITE_STATU: "MCZ - Secretary of State" })], meta: meta("JNCC") },
  ], LADDER);
  assert.equal(r.state, "found");
  assert.equal(r.count, 2, "one site in two nations' layers counts once; the MCZ isn't a SAC");
  assert.equal(r.nearest.name, "River Tweed");
  assert.deepEqual(r.bands.find((b) => b.label === "2–5 km").count, 1);
  assert.equal(r.sources.length, 3);
  // One nation's layer failed: a found result says so; a none-found result becomes not checked (partly).
  const down = { source: ne, not_checked: "The publisher's service didn't answer: 503. Report it as not checked." };
  const f2 = K.fromSources(sac, [down, { source: ns, features: [site("River Tweed", 0, { PA_CODE: "UK0012691" })], meta: meta("NS SAC") }], LADDER);
  assert.equal(f2.state, "found");
  assert.equal(f2.partly, "Natural England didn't answer");
  const n2 = K.fromSources(sac, [down, { source: ns, features: [], meta: meta("NS SAC") }], LADDER);
  assert.equal(n2.state, "not_checked");
  assert.equal(n2.reason, "partly");
  assert.equal(K.checkLine(n2), "not checked: Natural England didn't answer (none in the others)");
  // Every source down: not checked, failed; every source licence-blocked: not checked, licence.
  assert.equal(K.fromSources(sac, [down, { ...down, source: ns }], LADDER).reason, "failed");
  // WDPA is supplementary: switched off beside the UK's own layers, "none found" stands; alone (French waters), not checked.
  const mp = plan("bio.marine-protected");
  const wdpa = mp.check.sources.find((x) => x.supplementary);
  const lic = { source: wdpa, not_checked: "This dataset's licence is non-commercial (e.g. WDPA)." };
  const uk = K.fromSources(mp, [{ source: mp.check.sources[0], features: [], meta: meta("NE MCZ") }, lic], LADDER);
  assert.equal(uk.state, "none");
  assert.equal(uk.partly, undefined);
  const fr = K.fromSources(mp, [lic], LADDER);
  assert.equal(fr.state, "not_checked"); assert.equal(fr.reason, "licence");
  // A source with no code: the same name within half a kilometre counts once.
  const mpJncc = mp.check.sources.find((x) => x.atlas_id === "1d6371b702df0abc");
  const both = K.fromSources(plan("bio.marine-protected", "global"), [{ source: mpJncc, features: [site("Sponge Belt", 20, { SITE_CODE: "X1", SITE_STATU: "NCMPA" })], meta: meta("JNCC") },
    { source: wdpa, features: [site("Sponge Belt", 20.2)], meta: meta("WDPA") }], LADDER);
  assert.equal(both.count, 1);
  // Unless the name is a stock one for an unnamed feature: two unnamed reservoirs 11 m apart are two (Shieldhill, 4 Dec).
  const wb = plan("water.water-bodies");
  const pond = (km) => ({ name: "Reservoir", unnamed: true, distance_km: km, extra: {} });
  const ponds = K.fromSources(wb, [{ source: wb.check.sources[0], features: [pond(0.087), pond(0.106)], meta: meta("OSM water") }], LADDER);
  assert.equal(ponds.count, 2);
  assert.equal(ponds.members.length, 2);
  // The card and report list every source.
  assert.equal(K.checksView({ checks: [r], topic_labels: { biodiversity: "Biodiversity" } }).groups[0].items[0].source, "NE SAC (p); NS SAC (p); JNCC (p)");
});

await test("the same feature from two layers: a near box first, then the same shape; and the switch", async () => {
  const { sameShape } = await import("../js/siterole.js");
  const sq = (w, so, e, n) => ({ type: "Polygon", coordinates: [[[w, so], [e, so], [e, n], [w, n], [w, so]]] });
  // Shapes: polygons covering each other 95% both ways; lines within 20 m; points within 10 m.
  assert.equal(sameShape(sq(-3.6, 54.8, -3.0, 55.0), sq(-3.6, 54.8, -3.0, 55.003)), true, "one edge a few hundred metres off on a 20 km site");
  const diamond = { type: "Polygon", coordinates: [[[-3.3, 54.8], [-3.0, 54.9], [-3.3, 55.0], [-3.6, 54.9], [-3.3, 54.8]]] };
  assert.equal((await import("../js/identity.js")).sameExtent([-3.6, 54.8, -3.0, 55.0], [-3.6, 54.8, -3.0, 55.0]), true);
  assert.equal(sameShape(sq(-3.6, 54.8, -3.0, 55.0), diamond), false, "the same box, a different shape: not the same feature");
  assert.equal(sameShape({ type: "Point", coordinates: [-1, 53] }, { type: "Point", coordinates: [-1.0001, 53] }), true, "about 7 m");
  assert.equal(sameShape({ type: "Point", coordinates: [-1, 53] }, { type: "Point", coordinates: [-1.0003, 53] }), false, "about 20 m");
  const line = (dy) => ({ type: "LineString", coordinates: [[-1, 53 + dy], [-0.9, 53.05 + dy], [-0.8, 53 + dy]] });
  assert.equal(sameShape(line(0), line(0.0001)), true, "11 m apart");
  assert.equal(sameShape(line(0), line(0.0005)), false, "55 m apart");
  assert.equal(sameShape(line(0), sq(-1, 53, -0.8, 53.05)), false, "a line isn't a polygon");
  // In a check: England's and Scotland's copy of one site (different names) count once with the switch on, twice off;
  // a different shape in the same box never merges; one layer's own parts never merge.
  const sac = plan("bio.sac");
  const [ne, ns] = sac.check.sources;
  const meta = { fetched_km: 20 };
  const f = (name, d, g) => ({ name, distance_km: d, geometry: g, bbox: [-3.6, 54.8, -3.0, 55.0], extra: {} });
  const answers = (g2) => [{ source: ne, features: [f("Solway Firth", 3, sq(-3.6, 54.8, -3.0, 55.0))], meta },
    { source: ns, features: [f("Solway Firth SAC", 3.1, g2), f("Solway Firth SAC (part)", 3.1, sq(-3.6, 54.8, -3.0, 55.0))], meta }];
  const on = { sameShape };
  assert.equal(K.fromSources(sac, answers(sq(-3.6, 54.8, -3.0, 55.0)), LADDER, on).count, 1, "the same shape twice in NatureScot's layer and once in England's: counted once");
  assert.equal(K.fromSources(sac, answers(diamond), LADDER, on).count, 2, "a diamond in the same box isn't the same site");
  assert.equal(K.fromSources(sac, answers(sq(-3.6, 54.8, -3.0, 55.0)), LADDER, {}).count, 3, "switched off: each copy counts");
});

await test("class answers: flood zones and farmland by class, with the share of the site; edge-touching isn't on site", () => {
  const fz = plan("water.flood-zones");
  const ea = fz.check.sources.find((x) => x.region === "England");
  const sepa = fz.check.sources.find((x) => x.class && /River, medium/.test(x.class));
  const r = K.fromSources(fz, [{ source: ea, features: [
    { name: "a", distance_km: 0, coverage: 0.3, extra: { flood_zone: "FZ3" } }, { name: "b", distance_km: 0, coverage: 0.2, extra: { flood_zone: "FZ2" } },
    { name: "c", distance_km: 0, coverage: 0.001, extra: { flood_zone: "FZ3" } }, { name: "d", distance_km: 0.3, extra: { flood_zone: "FZ2" } },
    { name: "e", distance_km: 0, coverage: 0.1, extra: { flood_zone: "??" } }], meta: { fetched_km: 0.5 } }], LADDER);
  assert.equal(r.state, "found");
  // Since Heswall (26 Nov), a detailed source's overlap is on the site however small its share (package B: over 1 m² is
  // a crossing); only a coarse source keeps the share cut-off.
  assert.deepEqual(r.classes.map((c) => [c.label, c.on_site, c.coverage]), [["Flood Zone 3", true, 0.301], ["Flood Zone 2", true, 0.2]], "a small overlap (0.1%) of a detailed map is on the site");
  assert.equal(K.checkLine(r), "on the site: Flood Zone 3 (30%), Flood Zone 2 (20%)");
  const near = K.fromSources(fz, [{ source: sepa, features: [{ name: "x", distance_km: 0.2, extra: {} }, { name: "y", distance_km: 0, coverage: 0.002, extra: {} }], meta: {} }], LADDER);
  assert.equal(K.checkLine(near), "on the site: River, medium likelihood (1 in 200 years) (under 1%)", "2 ha of an 8 km² site is on it, said as under 1%");
  const touch = K.fromSources(fz, [{ source: ea, features: [{ name: "t", distance_km: 0, relation: "adjacent", extra: { flood_zone: "FZ3" } }], meta: {} }], LADDER);
  assert.equal(K.checkLine(touch), "none on the site; nearby: Flood Zone 3 at the edge", "touching from outside is next to the site, not on it");
  const alc = plan("land.farmland-grade");
  const prov = alc.check.sources.find((x) => /Provisional/.test(x.record?.title || ""));
  assert.equal(prov.coarse, true);
  const coarse = K.fromSources(alc, [{ source: prov, features: [{ name: "g2", distance_km: 0, relation: "crosses", coverage: 0.002, extra: { ALC_GRADE: "Grade 2" } }, { name: "g3", distance_km: 0, relation: "crosses", coverage: 0.7, extra: { ALC_GRADE: "Grade 3" } }], meta: {} }], LADDER);
  assert.deepEqual(coarse.classes.filter((c) => c.on_site).map((c) => c.label), ["Grade 3 (provisional map)"], "a 1:250,000 map keeps the cut-off: a 0.2% sliver may just be its resolution");
  const near2 = K.fromSources(fz, [{ source: sepa, features: [{ name: "x", distance_km: 0.2, extra: {} }], meta: {} }], LADDER);
  assert.equal(K.checkLine(near2), "none on the site; nearby: River, medium likelihood (1 in 200 years) at 200 m");
  assert.equal(K.checkLine(K.fromSources(fz, [{ source: sepa, features: [], meta: {} }], LADDER)), "none within 500 m");
  // Farmland: England's detailed survey and the provisional map side by side; Hutton by prefix; Wales mapped.
  const fg = plan("land.farmland-grade");
  const src = (re) => fg.check.sources.find((x) => re.test(x.record?.title || ""));
  const g = K.fromSources(fg, [
    { source: src(/post-1988/), features: [{ name: "s", distance_km: 0, coverage: 0.6, extra: { ALC_GRADE: "Grade 3a" } }, { name: "t", distance_km: 0, coverage: 0.4, extra: { ALC_GRADE: "Grade 3b" } }], meta: {} },
    { source: src(/Provisional/), features: [{ name: "u", distance_km: 0, coverage: 1, extra: { ALC_GRADE: "Grade 3" } }, { name: "v", distance_km: 0, coverage: 0.2, extra: { ALC_GRADE: "Exclusion" } }], meta: {} }], LADDER);
  assert.equal(K.checkLine(g), "on the site: Grade 3a (60%), Grade 3 (provisional map) (all of it), Grade 3b (40%)");
  assert.equal(K.classOf(src(/Land Capability/), { extra: { LCCODE: "3.1" } }), "Class 3.1");
  // Codes the publisher's legend names, not classes (known fault 66: Garvary's line read "Class 999").
  assert.equal(K.classOf(src(/Land Capability/), { extra: { LCCODE: 999 } }), "Inland water (not classed)");
  assert.equal(K.classOf(src(/Land Capability/), { extra: { LCCODE: "888.0" } }), "Built-up land (not classed)");
  assert.equal(K.classOf(src(/Land Capability/), { extra: { LCCODE: "7" } }), "Class 7");
  const lca = K.fromSources(fg, [{ source: src(/Land Capability/), features: [{ name: "a", distance_km: 0, coverage: 0.9, extra: { LCCODE: "6.3" } }, { name: "b", distance_km: 0, coverage: 0.1, extra: { LCCODE: "999" } }], meta: {} }], LADDER);
  assert.doesNotMatch(K.checkLine(lca), /Class 9/);
  assert.match(K.checkLine(lca), /Inland water \(not classed\) \(10%\)/);
  assert.equal(K.classOf(src(/Predictive/), { extra: { predictive: "3a" } }), "Grade 3a (predictive map)");
  // Peat is non-commercial: switched off, not checked, licence.
  const pt = plan("ground.peat");
  const peat = K.fromSources(pt, [{ source: pt.check.sources[0], not_checked: "This dataset's licence is non-commercial (e.g. WDPA). Tobler leaves it out." }], LADDER);
  assert.equal(peat.reason, "licence");
  assert.equal(K.checkLine(peat), "not checked: non-commercial licence: off unless switched on in Settings");
});

await test("SSSI Impact Risk Zones: the code read for the development, in Natural England's words", () => {
  const table = JSON.parse(readFileSync(new URL("../catalogue/sssi_irz_codes.json", import.meta.url), "utf8"));
  assert.equal(K.irzCodeOf("https://irz.geodata.org.uk/IRZ/step2.html?irzcode=0300000630000&x=1"), "0300000630000");
  assert.equal(K.irzCodeOf("nothing"), null);
  const d = K.decodeIrz(["0300000630000", "0010000000000"], table, ["ws"]);
  assert.deepEqual(d.map((x) => [x.key, x.consult]), [["ac", false], ["ws", true]]);
  assert.ok(d[1].texts.length === 1 && d[1].texts[0].length > 10);
  assert.equal(K.decodeIrz(["0300000630000"], table, ["in"])[1].texts[0], table.positions[1].levels["3"]);
  const irz = plan("bio.sssi-irz", "local");
  const r = K.fromSources(irz, [{ source: irz.check.sources[0], features: [{ name: "zone", distance_km: 0, extra: {} }], meta: {} }], []);
  r.irz = d;
  assert.equal(K.checkLine(r), "inside a risk zone; consult Natural England for: wind and solar");
  r.irz = K.decodeIrz(["0300000630000"], table, ["ws"]);
  assert.equal(K.checkLine(r), "inside a risk zone; no consultation needed for this kind of development");
});

await test("the UK pack: where each check applies, and Northern Ireland's listed buildings filtered", () => {
  // Linlithgow, local: heritage, landscape, flood, farmland and peat all apply; the IRZ (England only) doesn't.
  const sc = P({ bbox: box(-3.6, 55.97), countries: ["United Kingdom"], offshore: false, sea: false, coast_km: 3 }, "local");
  for (const id of ["heritage.listed-buildings", "landscape.national-landscapes", "water.flood-zones", "land.farmland-grade", "ground.peat", "landscape.wild-land"]) assert.ok(ids(sc).includes(id), id);
  assert.ok(!ids(sc).includes("bio.sssi-irz"));
  assert.ok(sc.find((p) => p.check.id === "land.farmland-grade").sources.some((x) => /Hutton/.test(x.record?.licence || "")));
  // Leeds: the IRZ applies; Wild Land doesn't.
  const ld = P({ bbox: box(-1.55, 53.8), countries: ["United Kingdom"], offshore: false, sea: false, coast_km: 80 }, "local");
  assert.ok(ids(ld).includes("bio.sssi-irz") && !ids(ld).includes("landscape.wild-land"));
  // England-only: the IRZ, and England's missing layers as gaps, by the nation boxes (Kintyre is south of 55.8°N but Scottish).
  const at = (lon, lat) => P({ bbox: box(lon, lat, 0.01), countries: ["United Kingdom"], offshore: false, sea: false, coast_km: 5 }, "local");
  assert.ok(!ids(at(-5.6, 55.5)).includes("bio.sssi-irz"), "Kintyre");
  assert.ok(!ids(at(-3.18, 51.48)).includes("bio.sssi-irz"), "Cardiff");
  assert.ok(ids(at(-2.93, 54.89)).includes("bio.sssi-irz"), "Carlisle");
  assert.ok(ids(at(-0.13, 51.5)).includes("bio.sssi-irz"), "London");
  assert.ok(ids(at(-6.3, 49.92)).includes("bio.sssi-irz"), "Isles of Scilly");
  assert.ok(!at(-5.6, 55.5).find((p) => p.check.id === "water.surface-water").sources.some((x) => x.region === "England"), "no England gap in Kintyre");
  // A nation's layer covers the whole nation, not just its data's extent: Kintyre has no National Park, which is "none found".
  const np = P({ bbox: box(-5.6, 55.5, 0.01), countries: ["United Kingdom"], offshore: false, sea: false, coast_km: 5 }, "regional").find((p) => p.check.id === "landscape.national-parks");
  assert.ok(np.sources.length && np.sources.every((x) => x.region === "Scotland"), JSON.stringify(np.sources.map((x) => x.region)));
  assert.equal(K.unsourced(np), null);
  // Offshore: heritage and landscape only when the coast is within their reach.
  const far = P({ bbox: box(-3.95, 60.98, 0.1), countries: [], offshore: true, sea: true, coast_km: 139 }, "global");
  assert.ok(!far.some((p) => /^(heritage|landscape)\./.test(p.check.id)) && !ids(far).includes("water.flood-zones"));
  const near = P({ bbox: box(-3.2, 53.5, 0.05), countries: [], offshore: true, sea: true, coast_km: 12 }, "global");
  assert.ok(ids(near).includes("landscape.national-landscapes") && ids(near).includes("heritage.world-heritage"), "coast within 20 km");
  // Belfast: listed buildings from DfC, with only listed grades counted.
  const lb = plan("heritage.listed-buildings");
  const dfc = lb.check.sources.find((x) => x.region === "Northern Ireland");
  const r = K.fromSources(lb, [{ source: dfc, features: [{ name: "A house", distance_km: 1, extra: { CurrentGra: "B+" } }, { name: "Record only", distance_km: 1.2, extra: { CurrentGra: "Record Only" } }], meta: {} }], LADDER);
  assert.equal(r.count, 1);
  // Every layer limited to a region (UK nations, AU states since 7 Dec); a gap line is never fetched.
  assert.ok(lb.check.sources.filter((x) => x.in && !x.pending).every((x) => x.dense), "the UK's listed buildings fetched only to their own reach");
  assert.ok(lb.check.sources.find((x) => x.atlas_id === "c01b690926120ca5").dense, "the Rijksmonumenten too (about 60,000 points)");
});

await test("World Heritage Sites and their buffer zones apart; names tidied, not reworded; rows carry a grade", async () => {
  const whs = plan("heritage.world-heritage");
  const hes = whs.check.sources.find((x) => x.region === "Scotland");
  const feats = [{ name: "Antonine Wall World Heritage Site Buffer Zone", distance_km: 2.1, extra: {} }, { name: "Frontiers of the Roman Empire: Antonine Wall", distance_km: 4, extra: {} }];
  const r = K.fromSources(whs, [{ source: hes, features: feats, meta: {} }], LADDER);
  assert.equal(r.count, 1);
  assert.equal(r.nearest.name, "Frontiers of the Roman Empire: Antonine Wall");
  const bz = plan("heritage.whs-buffer", "regional");
  const inBuffer = K.fromSources(bz, [{ source: bz.check.sources.find((x) => x.region === "Scotland"), features: [{ ...feats[0], distance_km: 0 }], meta: {} }], []);
  assert.equal(K.checkLine(inBuffer), "the site is inside Antonine Wall World Heritage Site Buffer Zone");
  assert.equal(K.checkLine(K.fromSources(bz, [{ source: bz.check.sources[0], features: [], meta: {} }], [])), "the site isn't inside one");
  const { tidyName } = await import("../js/atlasfeatures.js");
  assert.equal(tidyName("BLACKNESS ROAD, BOGHALL LODGE"), "Blackness Road, Boghall Lodge");
  assert.equal(tidyName("Bonhard House,enclosure 500m SSW of"), "Bonhard House, enclosure 500m SSW of", "mixed case keeps its capitals");
  assert.equal(tidyName("CHURCH OF ST MICHAEL AND ALL ANGELS"), "Church of St Michael and All Angels");
  assert.equal(tidyName("WAR MEMORIAL, KING GEORGE V PARK"), "War Memorial, King George V Park");
  // A name and its address in one field (SEPA's authorisations, a real report, 22 Dec): once, readable, postcode kept.
  for (const [from, to] of [
    ["Ferrymill Motors, Campsie Road, Torrance --- FERRYMILL MOTORS, 93 CAMPSIE ROAD, TORRANCE, GLASGOW G64 4BP", "Ferrymill Motors, 93 Campsie Road, Torrance, Glasgow G64 4BP"],
    ["Barraston Quarry, Torrance --- BARRASTON QUARRY, TORRANCE.", "Barraston Quarry, Torrance"],
    ["Kirkintilloch Ready Mix Plant, Torrance --- KIRKINTILLOCH READY MIX PLANT, BALMORE ROAD, TORRANCE, GLASGOW G64 4AB", "Kirkintilloch Ready Mix Plant, Balmore Road, Torrance, Glasgow G64 4AB"],
    ["PPC/B/1148182 - Mobile Plant --- PPC/B/1148182 - Mobile Plant, Straiton", "PPC/B/1148182 - Mobile Plant, Straiton"],
    ["SSE Depot, Perth --- SSE DEPOT, 1 INVERALMOND ROAD, PERTH PH1 3AQ", "SSE Depot, 1 Inveralmond Road, Perth PH1 3AQ"],
    ["Site A --- 12 HIGH STREET, AYR", "Site A, 12 High Street, Ayr"],
    ["125 Balmore Road, Torrance, G64 4AF", "125 Balmore Road, Torrance, G64 4AF"], ["DEPOT, 5 MAIN ST, EH49 7AA", "Depot, 5 Main St, EH49 7AA"], ["Smith - Jones Works", "Smith - Jones Works"],
    ["River flooding (1 in 1,000 years,1 in 200)", "River flooding (1 in 1,000 years, 1 in 200)"], ["Unit 5,12 Mill Road", "Unit 5, 12 Mill Road"],
  ]) assert.equal(tidyName(from), to);
  // A row's detail: the grade with its word.
  const lb = plan("heritage.listed-buildings");
  const hesLb = lb.check.sources.find((x) => x.region === "Scotland");
  const rows = K.fromSources(lb, [{ source: hesLb, features: [{ name: "Linlithgow Palace", distance_km: 0.4, extra: { CATEGORY: "A" } }], meta: { dataset: "HES LB" } }], LADDER).members;
  assert.equal(rows[0].detail, "Category A");
  assert.equal(rows[0].publisher, "Historic Environment Scotland");
});

await test("topics with no check, the summary lines, and grouping by topic", () => {
  const rs = [K.fromFeatures(plan("bio.sac"), [], LADDER, {}), K.fromValue(plan("topo.elevation"), { text: "x" })];
  const left = K.uncheckedTopics(cat, rs, "regional");
  assert.ok(!left.includes("biodiversity") && !left.includes("topography") && !left.includes("indigenous"));
  assert.ok(K.uncheckedTopics(cat, rs, "global").includes("indigenous"), "Indigenous Peoples for global work");
  assert.match(K.noCheckLine(cat, left), /^10 themes have no standard check yet: water, ground and soil/);
  assert.equal(K.noCheckLine(cat, []), null);
  assert.deepEqual(K.byTopic(cat, [rs[1], rs[0]]).map((g) => g.label), ["Biodiversity", "Topography and bathymetry"]);
  assert.equal(K.checksSummary([...rs, K.notChecked(plan("bio.spa"), "down")]), "Checks: 3 (1 found, 1 none found, 1 not checked)");
  // A found check with a part not checked says so, so the gap list's higher "not checked" count can be traced (10 Dec).
  const partFound = rs.map((r) => (r.state === "found" ? { ...r, partly: "England isn't in Tobler's data yet" } : r));
  assert.equal(K.checksSummary(partFound), "Checks: 2 (1 found, 1 of them only partly checked, 1 none found)");
});

await test("the decision rule: insufficient evidence when every must-check for a topic was not checked", () => {
  const nc = (id) => K.notChecked(plan(id), "down");
  const none = (id) => K.fromFeatures(plan(id), [], LADDER, {});
  const all = [nc("bio.sac"), nc("bio.spa"), nc("bio.national-sites"), none("context.boundaries")];
  assert.deepEqual(K.topicsShort(all), ["biodiversity"]);
  const d = settleDecision({ value: "progress", why: "" }, { checks: all, topicLabel: (t) => K.topicLabel(cat, t) });
  assert.equal(d.value, "insufficient evidence");
  assert.match(d.changed, /none of the must-checks for biodiversity could be checked/);
  // One must-check reached is enough; a non-must failure never decides.
  const one = [nc("bio.sac"), nc("bio.spa"), none("bio.national-sites"), nc("context.boundaries")];
  assert.deepEqual(K.topicsShort(one), []);
  assert.equal(settleDecision({ value: "progress", why: "" }, { checks: one }).value, "progress");
  const up = settleDecision({ value: "insufficient evidence", why: "" }, { checks: one, flags: [] });
  assert.equal(up.value, "progress with targeted investigation");
  assert.match(up.changed, /must-checks were reached/);
  assert.equal(settleDecision({ value: "major issue", why: "" }, { checks: all }).value, "major issue", "something serious stays");
  // Pending and no-source count as not checked.
  assert.deepEqual(K.topicsShort([K.unsourced({ ...plan("bio.sac"), sources: [{ region: "X", pending: "not in yet" }] })]), ["biodiversity"]);
  // A run from before checks keeps the old rule.
  assert.equal(settleDecision({ value: "progress", why: "" }, { checked: [] }).value, "insufficient evidence");
  assert.equal(settleDecision({ value: "progress", why: "" }, { checked: [{ evidence: "biodiversity", result: "none in dataset" }] }).value, "progress");
});

await test("a re-run says which checks changed", () => {
  const a = [K.fromFeatures(plan("bio.sac"), [], LADDER, {}), K.notChecked(plan("bio.spa"), "down")];
  const b = [K.fromFeatures(plan("bio.sac"), [{ name: "X SAC", distance_km: 3 }], LADDER, {}), K.notChecked(plan("bio.spa"), "down"), K.fromValue(plan("topo.elevation"), { text: "about 5 m" })];
  assert.deepEqual(K.checksChanged(a, b), [
    "Special Areas of Conservation: none found within 10 km → 1 within 10 km (1 at 2–5 km); nearest X SAC, 3 km",
    "Elevation: new check, about 5 m",
  ]);
  assert.deepEqual(K.checksChanged(b, a).at(-1), "Elevation: not run this time (was about 5 m)");
});

await test("partial sources (council registers, EPA brownfields): silence is never a clear none; the caveat travels", () => {
  const p = plan("ground.council-records");
  const derby = p.check.sources.find((x) => x.region === "Derby");
  const meta = { dataset: "Potentially Contaminated Sites, Derby", publisher: "Derby City Council", licence: "not stated", checked_at: "2026-11-24", fetched_km: 0.5 };
  const none = K.fromSources(p, [{ source: derby, features: [], meta }], LADDER);
  assert.equal(none.state, "none");
  assert.equal(none.only_partial, true);
  assert.match(K.checkLine(none), /^none found within 500 m in the records read \(Derby City Council's potentially contaminated sites\); the records are partial, so this isn't a clear answer$/);
  const found = K.fromSources(p, [{ source: derby, features: [{ name: "Old gasworks", distance_km: 0.2, extra: {} }], meta }], LADDER);
  assert.equal(found.state, "found");
  // A complete source beside a partial one: none is a plain none, noting the partial records.
  const us = plan("ground.us-cleanup");
  const [tsd, brown] = us.check.sources;
  const m2 = (d) => ({ dataset: d, publisher: "EPA", licence: "Public domain", checked_at: "2026-11-24", fetched_km: 1 });
  const mixed = K.fromSources(us, [{ source: tsd, features: [], meta: m2("TSD") }, { source: brown, features: [], meta: m2("Brownfields") }], LADDER);
  assert.ok(!mixed.only_partial);
  assert.match(K.checkLine(mixed), /^none found within 1 km \(partial records: EPA-funded brownfields only\)$/);
  // Every contamination check carries the caveat; landfill and permitted sites are never must-checks.
  for (const id of ["ground.landfill", "ground.mining-waste", "ground.council-records", "air.permitted-sites", "water.pollution-incidents", "ground.us-superfund"]) {
    const c = cat.checks.find((x) => x.id === id);
    assert.match(c.caveat, /^An early screen of open records, not a contaminated land report/);
    assert.equal(c.must, false);
  }
});

await test("England's border strip: Stanlow, Chester and Hereford read England's layers, not only Wales's (Rob's Stanlow log, 24 Nov)", () => {
  for (const [name, lon, lat] of [["Stanlow", -2.84, 53.27], ["Chester", -2.89, 53.19], ["Hereford", -2.72, 52.06], ["Oswestry", -3.05, 52.86]]) {
    const plan = P({ bbox: box(lon, lat, 0.01), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
    for (const id of ["ground.landfill", "water.source-protection", "ground.mining-waste"]) {
      const p = plan.find((x) => x.check.id === id);
      assert.ok(p?.sources.some((s) => s.region === "England" && s.atlas_id), `${name}: ${id} asks England's layer (${p?.sources.map((s) => s.region).join(", ")})`);
    }
  }
  // Deep in Wales, England's layers aren't asked.
  const plan = P({ bbox: box(-3.8, 52.4, 0.01), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
  assert.ok(!plan.find((x) => x.check.id === "ground.landfill").sources.some((s) => s.region === "England"));
});

await test("real nation and council outlines (26 Nov): Stanlow and Barnston get England's layers alone; councils and England-only checks by outline", () => {
  const regionsOf = (plan, id) => (plan.find((x) => x.check.id === id)?.sources || []).map((s) => s.region);
  // Stanlow (8.5 km from Wales) and Barnston (7.9 km across the Dee): at site scale no Welsh layer is asked, so Wales's
  // pending sources can't turn a clean English answer into "partly checked", as the boxes did.
  for (const [name, lon, lat] of [["Stanlow", -2.84, 53.27], ["Barnston", -3.08, 53.345]]) {
    const site = withAreas({ bbox: box(lon, lat, 0.004), countries: ["United Kingdom"], offshore: false, sea: false });
    assert.equal(site.areas.England, 0, name);
    assert.ok(site.areas.Wales > 7 && site.areas.Wales < 10, `${name}: ${site.areas.Wales} km from Wales`);
    const local = P(site, "local");
    for (const id of ["ground.landfill", "water.source-protection", "ground.mining-waste", "bio.sac"]) {
      const r = regionsOf(local, id);
      assert.ok(r.includes("England") && !r.includes("Wales"), `${name} ${id}: ${r.join(", ")}`);
    }
    // At regional scale the 10 km reach really does cross into Wales, so Wales's SACs are asked too.
    assert.ok(regionsOf(P(site, "regional"), "bio.sac").includes("Wales"), name);
  }
  // England's SSSI Impact Risk Zones: England only, on the outline.
  const irz = (lon, lat) => P({ bbox: box(lon, lat, 0.004), countries: ["United Kingdom"], offshore: false, sea: false }, "local").some((x) => x.check.id === "bio.sssi-irz");
  assert.ok(irz(-2.84, 53.27) && !irz(-3.6, 55.97) && !irz(-3.8, 52.4), "Stanlow yes; Linlithgow and mid-Wales no");
  // Councils' own records: inside Derby, Derby's; 5 km outside, the check doesn't apply.
  assert.deepEqual(regionsOf(P({ bbox: box(-1.476, 52.922, 0.003), countries: ["United Kingdom"], offshore: false, sea: false }, "local"), "ground.council-records"), ["Derby"]);
  assert.ok(!P({ bbox: box(-1.476, 52.86, 0.003), countries: ["United Kingdom"], offshore: false, sea: false }, "local").some((x) => x.check.id === "ground.council-records"));
  // An island the simplified outlines dropped (under 0.5 km²) gets its nearest nation.
  const rock = areasNear({ type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "Scotland", kind: "nation" }, geometry: turf.bboxPolygon(box(-3, 56, 0.1)).geometry }] },
    turf.bboxPolygon(box(-3, 56.13, 0.002)), 2, { onLand: true });
  assert.equal(rock.Scotland, 0);
  // Outlines that couldn't load: every nation's layers are asked (more, never fewer).
  assert.deepEqual(regionsOf(P({ bbox: box(-3.6, 55.97, 0.004), countries: ["United Kingdom"], offshore: false, sea: false, areas: null }, "local"), "bio.sac"), ["England", "Scotland", "Wales", "Northern Ireland"]);
  // At sea in Liverpool Bay, Wales's and England's inshore layers answer through their data's own extent.
  const bay = P({ bbox: box(-3.6, 53.6, 0.01), countries: [], offshore: true, sea: true }, "local");
  assert.ok(["England", "Wales"].every((n) => regionsOf(bay, "bio.sac").includes(n)), regionsOf(bay, "bio.sac").join());
  // No box is left for a UK nation or council in the catalogue.
  for (const c of cat.checks) for (const s of c.sources) if (s.in) assert.ok(!s.where_any && !s.where, `${c.id}: ${s.region} is matched on outlines`);
  assert.ok(!cat.regions);
});

await test("sea checks on a land site apply only with the sea within their own reach (26 Nov: subsea pipelines at Stanlow and Linlithgow)", () => {
  const site = (coast) => ({ bbox: box(-3.6, 55.97, 0.004), countries: ["United Kingdom"], offshore: false, sea: true, coast_km: coast });
  const has = (plan, id) => plan.some((x) => x.check.id === id);
  // 5 km inland, regional: subsea pipelines and cables (2 km) can't reach; marine protected areas (10 km) and wind farms can.
  const inland = P(site(5), "regional");
  assert.ok(!has(inland, "material.subsea-pipelines") && !has(inland, "material.cables"));
  assert.ok(has(inland, "bio.marine-protected") && has(inland, "material.offshore-wind-farms"));
  // On the shore, all of them; 1 km of slack for the coastline's accuracy.
  const shore = P(site(2.8), "regional");
  assert.ok(has(shore, "material.subsea-pipelines") && has(shore, "material.cables"));
  assert.ok(!has(P(site(3.2), "regional"), "material.subsea-pipelines"));
  // At sea, always.
  assert.ok(has(P({ ...site(30), offshore: true, countries: [] }, "regional"), "material.subsea-pipelines"));
});

await test("main roads: secondary roads too, everywhere (the UK's B roads, Rob, 27 Nov; every country, 22 Dec, H19)", () => {
  const roads = (site) => P(site, "local").find((p) => p.check.id === "material.main-roads").sources.map((s) => s.osm);
  assert.deepEqual(roads({ bbox: box(-3.6, 55.97), countries: ["United Kingdom"], offshore: false, sea: false }), ["main road", "b road"]);
  assert.deepEqual(roads({ bbox: box(-5.93, 54.6), countries: ["United Kingdom"], offshore: false, sea: false }), ["main road", "b road"]);
  assert.deepEqual(roads({ bbox: box(4.93, 51.49), countries: ["Netherlands"], offshore: false, sea: false }), ["main road", "b road"]);
  assert.deepEqual(roads({ bbox: box(2.35, 48.85), countries: ["France"], offshore: false, sea: false }), ["main road", "b road"]);
  assert.ok(OSM_KINDS["b road"].match({ highway: "secondary", ref: "B9007" }) && !OSM_KINDS["b road"].match({ highway: "tertiary" }));
  // A layer that isn't in Tobler's data says so in plain words: never "none found", never "didn't answer".
  const plan = P({ bbox: box(-3.6, 55.97), countries: ["United Kingdom"], offshore: false, sea: false }, "local").find((p) => p.check.id === "material.main-roads");
  const [a, b] = plan.sources;
  const none = K.fromSources(plan, [{ source: a, features: [], meta: { dataset: "OpenStreetMap: main roads" } }, { source: b, not_checked: "Secondary roads aren't in Tobler's copy of OpenStreetMap yet", not_in_copy: true }]);
  assert.equal(none.state, "not_checked");
  assert.match(none.why, /^The secondary road layer isn't in Tobler's data yet/);
  const some = K.fromSources(plan, [{ source: a, features: [{ name: "A706", distance_km: 0.2 }], meta: {} }, { source: b, not_checked: "x", not_in_copy: true }]);
  assert.equal(some.state, "found");
  assert.equal(some.partly, "The secondary road layer isn't in Tobler's data yet");
});

await test("a layer's filter: exact values, or contains (design D, 7 Dec: RVO's beschermin, Geoscience Australia's landfill types)", async () => {
  const { filterKeeps } = await import("../js/layerfilter.js");
  assert.ok(filterKeeps({ field: "beschermin", contains: "HR" }, "VR+HR") && filterKeeps({ field: "beschermin", contains: "hr" }, "HR"));
  assert.ok(!filterKeeps({ field: "beschermin", contains: "HR" }, "VR") && !filterKeeps({ field: "beschermin", contains: "HR" }, null));
  assert.ok(filterKeeps({ field: "SITE_STATU", values: ["SAC"] }, "SAC") && !filterKeeps({ field: "SITE_STATU", values: ["SAC"] }, "SPA"));
  assert.ok(filterKeeps(null, "anything"));
  assert.ok(K.passes({ filter: { field: "t", contains: "LANDFILL" } }, { extra: { t: "LANDFILL – PUTRESCIBLE" } }));
  assert.ok(!K.passes({ filter: { field: "t", contains: "LANDFILL" } }, { extra: { t: "TRANSFER STATION" } }));
  // The fetch for a layer several checks share keeps what any of them wants (7 Dec: a union of values alone kept nothing
  // for RVO's layer, so the first live NL run said no Natura 2000 site within 10 km of the Haringvliet).
  const { fetchFilter } = await import("../js/run/ids.js");
  const rvo = cat.checks.filter((c) => ["bio.sac", "bio.spa"].includes(c.id)).flatMap((c) => c.sources.filter((x) => x.atlas_id === "9727d665d1fefb83"));
  assert.equal(rvo.length, 2);
  const both = fetchFilter(rvo);
  for (const v of ["HR", "VR", "VR+HR"]) assert.ok(filterKeeps(both, v), v);
  assert.ok(!filterKeeps(both, "") && !filterKeeps(both, "other"));
  // Exact values still union as before (JNCC's offshore layer for SAC, SPA and marine sites).
  assert.deepEqual(fetchFilter([{ filter: { field: "S", values: ["SAC"] } }, { filter: { field: "S", values: ["SPA"] } }]), { field: "S", values: ["SAC", "SPA"] });
});

await test("in_for (7 Dec): a check for some UK councils keeps that limit for UK sites; in the Netherlands its own layer decides", () => {
  const derbyFar = P({ bbox: box(-1.476, 52.86, 0.003), countries: ["United Kingdom"], offshore: false, sea: false }, "local");
  assert.ok(!derbyFar.some((x) => x.check.id === "ground.council-records"), "a UK site outside the four councils: as before");
  const nl = P({ bbox: box(4.93, 51.49), countries: ["Netherlands"], offshore: false, sea: false }, "local");
  assert.deepEqual(nl.find((x) => x.check.id === "ground.council-records").sources.map((x) => x.atlas_id), ["231d99a8a7586e28"]);
  // A Belgian site gets neither the UK's councils nor the Dutch layer: the check doesn't apply there.
  assert.ok(!P({ bbox: box(4.4, 50.85), countries: ["Belgium"], offshore: false, sea: false }, "local").some((x) => x.check.id === "ground.council-records"));
});

await test("the AU draft: Perth gets CAPAD for national sites, and WA's own heritage register beside the national lists (outlines, 7 Dec)", () => {
  const pe = P({ bbox: box(115.86, -31.95), countries: ["Australia"], offshore: false, sea: true, coast_km: 10 }, "regional");
  assert.deepEqual(pe.find((x) => x.check.id === "bio.national-sites").sources.map((x) => x.atlas_id), ["2eebaf74780b369a"]);
  const lb = pe.find((x) => x.check.id === "heritage.listed-buildings").sources;
  assert.deepEqual(lb.filter((x) => !x.pending).map((x) => x.atlas_id), ["392cae6cd0f61949", "aed8fd81aeede592", "3b3efd78f912f886"]);
  assert.ok(!lb.some((x) => x.pending), "no gap in Western Australia: the national lists and WA's register answer");
  assert.ok(!pe.some((x) => x.check.id === "bio.sac"), "no European checks in Australia");
});

await test("no layer for another country answers for a Dutch or Australian site (7 Dec: the UK's radon grid had only a box)", () => {
  // A province's or state's line is its country's own: its region names that country's outlines.
  const mine = (c) => REGIONS.find((r) => r.country === c).fc.features.map((f) => f.properties.name);
  const own = (c) => (s) => !s.region || [c, "World", "Tropics"].includes(s.region) || /^(EU|Europe)/.test(s.region) || s.tool || s.osm
    || (s.in?.length && s.in.every((n) => mine(c).includes(n)));
  const sites = [[4.33, 51.75, "Netherlands"], [5.49, 52.22, "Netherlands"], [6.57, 53.22, "Netherlands"], [115.86, -31.95, "Australia"], [146.5, -38.2, "Australia"], [151.2, -33.87, "Australia"]];
  for (const [x, y, c] of sites) for (const sc of ["local", "regional", "global"]) for (const p of P({ bbox: box(x, y), countries: [c], offshore: false, sea: true, coast_km: 3 }, sc))
    for (const s of p.sources) assert.ok(own(c)(s), `${c} ${sc} ${p.check.id} ← ${s.region} ${s.id || ""}`);
  // And the UK's radon grid still answers for a UK site.
  assert.ok(P({ bbox: box(-3.6, 55.97), countries: ["United Kingdom"], offshore: false, sea: false }, "local").find((p) => p.check.id === "community.radon").sources.some((s) => s.atlas_id === "3f1f871836efd2da"));
});

await test("nearer: one key per feature, so the on-site nearest is the one with most on the site, whatever the order or relation (step 6)", () => {
  const a = { name: "Stream", unnamed: true, distance_km: 0, relation: "crosses", length_inside_km: 0.43, part_keys: ["osm:w|way/2"] };
  const b = { name: "Stream", unnamed: true, distance_km: 0, relation: "crosses", length_inside_km: 3.1, part_keys: ["osm:w|way/9"] };
  const c = { name: "Pond", unnamed: true, distance_km: 0, relation: "within", site_share: 0.001, part_keys: ["osm:w|way/5"] };
  const d = { name: "Burn", distance_km: 0.2, relation: "outside", part_keys: ["osm:w|way/1"] };
  const e = { name: "Stream", unnamed: true, distance_km: 0, relation: "crosses", length_inside_km: 3.1, bbox: [1, 2, 3, 4] };
  const all = [a, b, c, d, e];
  const orders = new Set();
  for (let i = 0; i < 20; i++) orders.add([...all].sort(() => Math.random() - 0.5).sort(K.nearer).map((x) => all.indexOf(x)).join(","));
  assert.deepEqual([...orders], ["4,1,0,2,3"], "most on the site first (ties by key, or box), whatever the relation; then off the site");
  // Transitive on a mixed triple (a line, an area, a line).
  assert.ok(K.nearer(b, a) < 0 && K.nearer(a, c) < 0 && K.nearer(b, c) < 0);
  const plan = { check: { id: "t", label: "Streams", topic: "water", answer: "count_by_band" }, reach_km: 1, edges: LADDER };
  for (let i = 0; i < 10; i++) assert.equal(K.fromFeatures(plan, [...[a, b, d]].sort(() => Math.random() - 0.5), LADDER).nearest.length_inside_km, 3.1);
});
await test("on the edge within positional accuracy (Rob, 12 Dec 2026): not on the site, not cleared, said once", () => {
  const edge = { within_m: 2.9, basis: "site 2 m; layer 2 m" };
  // A count: the edge feature is in the first band, not "on site", and not "next to the site" either.
  const sac = plan("bio.sac");
  const f = K.fromFeatures(sac, [{ name: "Shared edge SAC", distance_km: 0, relation: "crosses", on_edge: edge }, { name: "Far SAC", distance_km: 6, relation: "outside" }], LADDER, { fetched_km: 20 });
  assert.equal(f.bands.find((b) => b.label === "on site"), undefined);
  assert.equal(f.adjacent, undefined);
  assert.deepEqual([f.on_edge.count, f.on_edge.within_m], [1, 2.9]);
  assert.match(K.checkLine(f), /1 at 0–100 m \(1 along the site boundary \(Shared edge SAC\), within about 3 m, so not clear whether on the site\)/);
  assert.match(K.checkLine(f), /nearest Shared edge SAC \(along the site boundary, within about 3 m\)/);
  // An inside check with only an edge zone: found and not clear, never "the site isn't inside one".
  const coal = plan("hazards.coal-mining");
  const z = K.fromFeatures(coal, [{ name: "Coal area", distance_km: 0, relation: "crosses", on_edge: edge }], LADDER, { fetched_km: 20 });
  assert.equal(z.state, "found");
  assert.equal(z.inside, false);
  assert.match(K.checkLine(z), /^not clear: Coal area runs along the site boundary, within about 3 m, so not clear whether the site is inside it/);
  // A class check (a must topic): a flood zone only at the edge reads "on the site: not clear", never "none on the site".
  const fz = plan("water.flood-zones"), src = fz.check.sources.find((x) => x.class || x.class_field) || fz.check.sources[0];
  const cls = src.class || (src.classes ? Object.keys(src.classes)[0] : "x");
  const feat = { name: "Zone", distance_km: 0, relation: "crosses", on_edge: edge, coverage: 0.0001, ...(src.class_field ? { extra: { [src.class_field]: cls } } : {}) };
  const c = K.fromSources(fz, [{ source: src, features: [feat], meta: { dataset: "x", fetched_km: 1 } }], LADDER);
  assert.equal(c.classes.length, 1, JSON.stringify(c).slice(0, 300));
  assert.ok(!c.classes.some((x) => x.on_site));
  assert.equal(c.on_site_unclear, true);
  assert.match(K.checkLine(c), /on the site: not clear \(\S.* along the site boundary, within about 3 m, so not clear whether on the site\)/);
});

await test("an on-site count names every feature it holds (the consultant, 12 Dec), on report page one", async () => {
  const { pageOneOf } = await import("../js/statement.js");
  const sac = plan("bio.sac");
  const f = K.fromFeatures(sac, [
    { name: "B Moss", distance_km: 0 }, { name: "A Wood", distance_km: 0 }, { name: "A Wood", distance_km: 0 },
    { name: "Unnamed", unnamed: true, distance_km: 0 }, { name: "Off", distance_km: 1.5 }], LADDER, { fetched_km: 20 });
  assert.deepEqual(f.on_names, { names: ["A Wood", "B Moss"], more: 0, unnamed: 1 });
  const p = pageOneOf({ checks: [{ ...f, id: "bio.sac", label: "SACs", topic: "biodiversity" }] });
  assert.equal(p.onSite[0].line, "4 on or crossing the site: A Wood, B Moss and one unnamed");
  // More names than the line holds: counted, not dropped.
  const many = K.fromFeatures(sac, Array.from({ length: 11 }, (_, i) => ({ name: `S${i}`, distance_km: 0 })), LADDER, { fetched_km: 20 });
  assert.equal(many.on_names.names.length, K.ON_NAMES);
  assert.match(pageOneOf({ checks: [{ ...many, id: "bio.sac", label: "SACs", topic: "biodiversity" }] }).onSite[0].line, /S6 and three more named$/);
  // A run from before 12 Dec keeps its nearest.
  const old = { ...f }; delete old.on_names;
  assert.match(pageOneOf({ checks: [{ ...old, id: "bio.sac", label: "SACs", topic: "biodiversity" }] }).onSite[0].line, /, among them A Wood$/);
});

// EIA practice (13 Dec): US flood zones from FEMA's NFHL (an empty answer is "not checked", the layer filling every
// mapped community), EPA's nonattainment areas; Australia's bush fire prone land, native title and Aboriginal heritage
// by state, with restricted registers saying who to ask.
await test("EIA practice: US and Australian checks are planned with the layers and gaps for the site's state", () => {
  const hou = P({ bbox: box(-95.39, 29.71, 0.005), countries: ["United States of America"], offshore: false, sea: false }, "local");
  const flood = hou.find((p) => p.check.id === "water.flood-zones");
  assert.deepEqual(flood.sources.map((x) => x.atlas_id), ["043582eb571bb87f", "043582eb571bb87f"]);
  assert.ok(flood.sources[0].fills_coverage && flood.sources[0].no_data?.value === "D", "no digital map, or zone D, is not checked");
  assert.equal(flood.must ?? flood.check.must, true);
  assert.equal(hou.find((p) => p.check.id === "air.us-nonattainment").sources.length, 7);
  assert.ok(!ids(hou).includes("hazards.bushfire-prone") && !ids(hou).includes("water.flood-defences"));
  // Goulburn (NSW): NSW's bush fire layer; AHIMS restricted, with who to ask.
  const gb = P({ bbox: box(149.75, -34.73, 0.005), countries: ["Australia"], offshore: false, sea: false }, "local");
  assert.deepEqual(gb.find((p) => p.check.id === "hazards.bushfire-prone").sources.map((x) => x.region), ["New South Wales"]);
  const ah = gb.find((p) => p.check.id === "indigenous.aboriginal-heritage");
  assert.equal(ah.sources.length, 1);
  assert.ok(ah.sources[0].restricted && /AHIMS/.test(ah.sources[0].pending));
  assert.match(K.unsourced(ah).why, /ask an AHIMS search/);
  assert.equal(gb.find((p) => p.check.id === "indigenous.native-title").sources.length, 3);
  // Ballarat (Victoria): the sensitivity areas answer; no restricted line.
  const vic = P({ bbox: box(143.85, -37.5, 0.005), countries: ["Australia"], offshore: false, sea: false }, "local");
  assert.deepEqual(vic.find((p) => p.check.id === "indigenous.aboriginal-heritage").sources.map((x) => !!x.restricted), [false]);
});
console.log(`${passed} checks tests passed`);
