// The map engine (js/mapsheet.js) and the basemap warp (js/basemapwarp.js), plan step 2b. No DOM: the sheet's plan
// and SVG from a run, and the warp's control grid against the exact projection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../js/reference.js";
import { presentationCrs, projectorFor } from "../js/presentation.js";
import * as S from "../js/mapsheet.js";
import * as W from "../js/basemapwarp.js";
import { offline } from "./epsg-offline.mjs";
import * as turf from "../js/vendor/turf.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json");
const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
const epsg = offline();

// A site near Culham (Oxfordshire): about 20 ha. Its presentation CRS is British National Grid, by EPSG:7710 (OSTN15).
const sq = (w, s, e, n, props = {}) => ({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const pt = (lon, lat, props = {}) => ({ type: "Feature", properties: props, geometry: { type: "Point", coordinates: [lon, lat] } });
const site = sq(-1.235, 51.652, -1.229, 51.655, { role: "site" });
const pcGB = await presentationCrs({ feature: site, ref, grids, epsg });
const PGB = await projectorFor(pcGB, { grids, epsg });
// The same place in UTM 30N (a conversion: no registry needed).
const pcUTM = { code: 32630, name: "WGS 84 / UTM zone 30N", base: { code: 4326 }, operation: { kind: "conversion" } };
const PUTM = await projectorFor(pcUTM, { grids });

const record = (features, run = {}) => ({ type: "FeatureCollection", features: [site, ...features], tobler_run: {
  id: "run-test", skill: { name: "ntr-screening", version: "0.9" }, finished_at: "2026-11-28T12:00:00Z",
  site: { name: "Culham", asset_label: "battery storage", area_km2: 0.2 }, presentation_crs: pcGB,
  reach: { furthest_km: 10, ladder: [0.1, 0.25, 0.5, 1, 2, 5, 10] }, flags: [], checked: [], ...run } });
const ev = (geom, props) => ({ type: "Feature", properties: { role: "evidence", ...props }, geometry: geom });
const heritage = ev({ type: "Point", coordinates: [-1.2, 51.66] }, { name: "Listed barn", theme: "heritage", dataset: "Listed buildings", publisher: "Historic England", licence: "OGL v3.0", checked_at: "2026-11-28T11:00:00Z", distance_km: 2.3 });
const wood = ev(sq(-1.26, 51.645, -1.25, 51.65).geometry, { name: "Ancient wood", theme: "biodiversity", dataset: "Ancient woodland", publisher: "Natural England", licence: "", distance_km: 1.2 });
const far = ev({ type: "Point", coordinates: [-1.1, 51.66] }, { name: "Far monument", theme: "heritage", dataset: "Scheduled monuments", publisher: "Historic England", licence: "OGL v3.0", distance_km: 9.3 });

await test("the presentation CRS here is British National Grid by EPSG:7710 (OSTN15)", () => {
  assert.equal(pcGB.code, 27700);
  assert.equal(pcGB.operation.epsg, "EPSG:7710");
});

await test("scale: the next standard scale up from the extent; ticks at least 30 mm apart; round scale bars", () => {
  const F = S.frameBox();
  assert.equal(F.w, 420 - 18 - 8 - 95);
  assert.equal(S.scaleFor(5000, 3000, F), 25000); // 5 km across needs 1:16,722; next up 1:25,000
  assert.equal(S.scaleFor(700, 300, F), 2500);
  assert.equal(S.scaleFor(70000, 50000, F), 250000);
  assert.equal(S.scaleFor(110000, 100000, F), 500000); // beyond the skill's list: every finding stays on its map
  assert.equal(S.tickInterval(25000), 1000);
  assert.equal(S.tickInterval(2500), 100);
  assert.equal(S.tickInterval(10000), 500);
  assert.equal(S.tickInterval(250000), 10000);
  assert.equal(S.scaleBarLength(25000), 1000);
  assert.equal(S.scaleBarLength(10000), 500);
  assert.equal(S.groupMetres(622000), "622 000");
  assert.equal(S.groupMetres(1234567.4), "1 234 567");
  assert.equal(S.scaleText(25000), "1:25,000 at A3");
});

await test("an around-the-site sheet: frame in the grid, standard scale, ticks in full metres on the interval, every finding inside", () => {
  const rec = record([heritage, wood, far]);
  const plan = S.planSheet(S.sheetInputs(rec, { kind: "around", printed: "2026-11-28T13:00:00Z" }), PGB);
  assert.ok(S.STANDARD_SCALES.includes(plan.scale));
  assert.equal(plan.scale, 100000); // 9.3 km round a site: about 19 km across, 1:100,000 on a 299 mm frame
  // The frame's ground matches the scale exactly.
  assert.ok(Math.abs((plan.ground.e1 - plan.ground.e0) - plan.frame.w * plan.scale / 1000) < 1e-6);
  for (const t of plan.ticks.e) assert.equal(t.v % plan.ticks.interval, 0);
  for (let i = 1; i < plan.ticks.e.length; i++) assert.ok(plan.ticks.e[i].x - plan.ticks.e[i - 1].x >= 30 - 1e-9);
  // Eastings near Culham in BNG are about 452 000; northings about 196 000.
  assert.ok(plan.ground.e0 > 430000 && plan.ground.e1 < 475000, JSON.stringify(plan.ground));
  assert.ok(plan.ground.n0 > 175000 && plan.ground.n1 < 220000);
  assert.ok(plan.layers.every((l) => l.draws), "every finding draws on map 2");
  assert.equal(plan.title, "Culham battery storage: around the site");
});

await test("the site's position on the sheet is the projector's: the site centre maps to the frame where BNG says", () => {
  const plan = S.planSheet(S.sheetInputs(record([heritage])), PGB);
  const [e, n] = PGB.forward([-1.2, 51.66]);
  const [x, y] = plan.layers[0].mm.points[0];
  assert.ok(Math.abs(x - (plan.frame.x + (e - plan.ground.e0) * 1000 / plan.scale)) < 1e-9);
  assert.ok(Math.abs(y - (plan.frame.y + (plan.ground.n1 - n) * 1000 / plan.scale)) < 1e-9);
});

await test("legend: only what draws in the frame, site first, then bands, then layers by source; sources likewise", () => {
  const rec = record([heritage, wood, far]);
  const topic = S.planSheet(S.sheetInputs(rec, { kind: "topic", topic: "biodiversity" }), PGB);
  assert.deepEqual(topic.legend.map((e) => e.kind), ["site", "band", "topic"]);
  assert.equal(topic.legend[2].label, "Biodiversity: Ancient woodland");
  assert.deepEqual(topic.sources.map((s) => s.dataset), ["Ancient woodland"]);
  assert.equal(topic.title, "Culham battery storage: biodiversity");
  // A site sheet (map 1): the heritage point 2.3 km away isn't in it, so isn't in the legend.
  const one = S.planSheet(S.sheetInputs(rec, { kind: "site" }), PGB);
  assert.ok(one.scale <= 10000, `site map at 1:${one.scale}`);
  assert.deepEqual(one.legend.map((e) => e.kind), ["site"]);
  // A layer whose box overlaps the frame but whose shape doesn't: an L-shaped line round the frame's corner.
  const F = one.frame, g = one.ground, s = one.scale;
  const ll = (x, y) => PGB.inverse([g.e0 + (x - F.x) * s / 1000, g.n1 - (y - F.y) * s / 1000]);
  const ell = ev({ type: "LineString", coordinates: [ll(F.x - 10, F.y + F.h / 2), ll(F.x - 10, F.y - 10), ll(F.x + F.w / 2, F.y - 10)] }, { theme: "water", dataset: "Rivers", distance_km: 0.5 });
  const two = S.planSheet(S.sheetInputs(record([ell]), { kind: "site" }), PGB);
  assert.ok(!two.layers[0].draws, "an L round the corner doesn't draw, though its box covers the corner");
});

await test("licence not stated stays not stated on the sheet; the disclaimer is the skill's exact words", () => {
  const plan = S.planSheet(S.sheetInputs(record([heritage, wood])), PGB);
  const svg = S.sheetSvg(plan, { basemap: null });
  // Sources in short at the bottom; the full list is the report's appendix (Rob, 28 Nov).
  const words = svg.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.ok(words.includes("Data from Historic England, Natural England."), "publishers named");
  assert.ok(words.includes("aren't stated"), "a licence not stated is still said");
  assert.ok(words.includes("Sources and licences appendix"), "points to the appendix");
  assert.ok(svg.includes(S.SHEET_DISCLAIMER.slice(0, 40)));
  assert.ok(words.includes("Basemap not drawn"));
  assert.ok(words.includes("Open Government Licence v3.0"), "its short name earns the statement too");
  assert.match(svg, /British National Grid|OSGB36/);
  assert.match(svg, /EPSG:27700/);
  assert.match(svg, /1:\d{1,3}(,\d{3})* at A3/);
  assert.match(svg, /mE<\/text>/);
  assert.match(svg, /mN<\/text>/);
  assert.doesNotMatch(svg, /map \d of \d/i);
  assert.match(svg, /asktobler\.com/);
});

await test("the legend has one patch per thing, in plain words; sources are grouped by publisher (Rob, 28 Nov)", () => {
  const osm = (k) => `OpenStreetMap: ${k} (completeness varies; Tobler's copy, data as of 2026-11-24)`;
  const flood = "Flood Map for Planning: Flood Zones 2 and 3, rivers and sea, England (Environment Agency)";
  assert.equal(S.plainName(osm("schools")), "Schools");
  assert.equal(S.plainName(flood), "Flood Map for Planning: Flood Zones 2 and 3, rivers and sea, England");
  assert.equal(S.plainName("(odd)"), "(odd)");
  const lines = S.sourceLines([
    { dataset: osm("schools"), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0" },
    { dataset: osm("main roads"), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0" },
    { dataset: flood, publisher: "Environment Agency", licence: "Open Government Licence v3.0", checked_at: "2026-11-28T11:00:00Z" },
    { dataset: "Mine waste", publisher: "Environment Agency", licence: "unknown" }]);
  assert.deepEqual(lines, [
    "Environment Agency: Flood Map for Planning: Flood Zones 2 and 3, rivers and sea, England. Open Government Licence v3.0; queried 2026-11-28.",
    "Environment Agency: Mine waste. Licence not stated.",
    "OpenStreetMap contributors: schools; main roads (completeness varies; Tobler's copy, data as of 2026-11-24). ODbL 1.0."]);
  // One patch per topic (Rob, 28 Nov): two features of one layer and a second heritage layer are one entry, named by
  // the check's label where a check read the layer, with a mark for each kind of shape.
  const rec = record([heritage, { ...heritage, properties: { ...heritage.properties, fid: "h2" } }, ev(sq(-1.234, 51.6535, -1.232, 51.6545).geometry, { name: "Old cross", theme: "heritage", dataset: "Scheduled monuments", distance_km: 0 })]);
  rec.tobler_run.checks = [{ id: "listed", label: "Listed buildings and structures", source: { dataset: heritage.properties.dataset } }];
  const plan = S.planSheet(S.sheetInputs(rec, { kind: "topic", topic: "heritage" }), PGB);
  const t = plan.legend.filter((e) => e.kind === "topic");
  assert.equal(t.length, 1);
  assert.equal(t[0].label, "Heritage: Listed buildings and structures, Scheduled monuments");
  assert.deepEqual(t[0].marks.sort(), ["area", "point"]);
});

await test("labels: only the flagged features, by number, clear of each other and the arrow, inside the frame", () => {
  const canal = ev({ type: "LineString", coordinates: [[-1.27, 51.66], [-1.19, 51.662]] }, { fid: "c1", name: "Union Canal", theme: "heritage", dataset: "Scheduled monuments", distance_km: 0.6 });
  const rec = record([heritage, wood, canal, ev({ type: "LineString", coordinates: [[-1.27, 51.64], [-1.19, 51.65]] }, { fid: "p1", name: "Power line (132 kV)", theme: "material-assets", dataset: "Power lines", distance_km: 0.4 })]);
  rec.tobler_run.flags = [{ id: "F-01", fids: ["c1"], evidence: [] }];
  const plan = S.planSheet(S.sheetInputs(rec), PGB);
  assert.deepEqual(plan.labels.map((l) => l.text), ["F-01"]);
  const F = plan.frame;
  for (const l of plan.labels) assert.ok(l.box.x >= F.x && l.box.y >= F.y && l.box.x + l.box.w <= F.x + F.w && l.box.y + l.box.h <= F.y + F.h, `${l.text} inside the frame`);
  assert.ok(Math.abs(plan.labels[0].angle) < 10, "a line's label follows the line");
  const none = S.planSheet(S.sheetInputs(record([heritage, wood])), PGB);
  assert.equal(none.labels.length, 0, "no flags, no labels");
});

await test("labels: an entity in parts takes its flag's number once (the entity, step 6)", () => {
  // A stream in three ways far apart on the sheet: as three things, three labels; as one entity, one.
  const w = (fid, x) => ev({ type: "LineString", coordinates: [[x, 51.648], [x, 51.659]] }, { fid, name: "Stream", theme: "water", dataset: "OSM water", distance_km: 0.5 });
  const run = (ent) => { const r = record([w("s1", -1.240), w("s2", -1.232), w("s3", -1.224)].map((f) => (ent ? { ...f, properties: { ...f.properties, entities: ["e:osm:s1"] } } : f))); r.tobler_run.flags = [{ id: "F-01", fids: ["s1", "s2", "s3"], evidence: [] }]; return r; };
  assert.equal(S.planSheet(S.sheetInputs(run(false)), PGB).labels.length, 3);
  assert.equal(S.planSheet(S.sheetInputs(run(true)), PGB).labels.length, 1);
});

await test("the map carries numbers; the panel's findings key says what each is, in the card's order; F-01 on top (Rob, 28 Nov)", () => {
  const big = ev(sq(-1.26, 51.64, -1.20, 51.67).geometry, { fid: "whs", name: "Old Town World Heritage Site", theme: "heritage", dataset: "World Heritage Sites", distance_km: 0 });
  const wood2 = { ...wood, properties: { ...wood.properties, fid: "w1" } };
  const homes = ev(sq(-1.236, 51.651, -1.235, 51.652).geometry, { fid: "h1", name: "Homes (residential land)", theme: "community-health", dataset: "Nearest homes", distance_km: 0.05 });
  const permits = Array.from({ length: 6 }, (_, i) => ev({ type: "Point", coordinates: [-1.231 + i * 0.002, 51.657] }, { fid: `p${i}`, name: `Permit holder ${i}`, theme: "air-climate", dataset: "Permitted sites", distance_km: 0.2 + i * 0.01 }));
  const rec = record([...permits, wood2, homes, big]);
  rec.tobler_run.flags = [{ id: "F-01", risk: "Site lies within a World Heritage Site", fids: ["whs"], evidence: [] },
    { id: "F-02", risk: "Homes beside the site", fids: ["h1"], evidence: [] },
    { id: "F-03", risk: "Ancient woodland 1.2 km away", fids: ["w1"], evidence: [] },
    { id: "F-04", risk: "Something with nothing drawn here", fids: ["gone"], evidence: [] }];
  const plan = S.planSheet(S.sheetInputs(rec), PGB);
  assert.deepEqual(plan.labels.map((l) => l.text), ["F-01", "F-02", "F-03"]);
  assert.deepEqual(plan.findings.map((f) => f.id), ["F-01", "F-02", "F-03", "F-04"], "every flag, in order: the numbers never skip");
  assert.deepEqual(plan.findings.map((f) => f.drawn), [true, true, true, false]);
  assert.ok(S.sheetSvg(plan).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").includes("not drawn on this map"), "a flag with no shape says so in the key");
  // A flag that cites only a check's result (no shape) at the top of the card is still F-01 in the key.
  const rec2 = record([homes]);
  rec2.tobler_run.flags = [{ id: "F-01", risk: "Site is in a flood zone", theme: "water", fids: [], evidence: [{ ref: "flood_zones", check: "flood_zones" }] }, { id: "F-02", risk: "Homes beside the site", theme: "community-health", fids: ["h1"], evidence: [] }];
  const plan2 = S.planSheet(S.sheetInputs(rec2), PGB);
  assert.deepEqual(plan2.findings.map((f) => [f.id, f.drawn]), [["F-01", false], ["F-02", true]]);
  assert.deepEqual(plan2.labels.map((l) => l.text), ["F-02"]);
  // With the whole run to hand, a check-cited flag takes the shapes its check read (by the check's source dataset).
  const flood = ev(sq(-1.2345, 51.6525, -1.2335, 51.6532).geometry, { fid: "fz", name: "Flood zone", theme: "water", dataset: "Flood zones (made up)", distance_km: 0 });
  const rec4 = record([homes, flood, ...permits]);
  rec4.tobler_run.flags = rec2.tobler_run.flags;
  rec4.tobler_run.checks = [{ id: "flood_zones", label: "Flood zones", source: { dataset: "Flood zones (made up)" } }];
  const plan4 = S.planSheet(S.sheetInputs(rec4), PGB);
  assert.deepEqual(plan4.findings.map((f) => [f.id, f.drawn]), [["F-01", true], ["F-02", true]]);
  assert.ok(plan4.labels.some((l) => l.text === "F-01"), "its number is on the map");
  const svg4 = S.sheetSvg(plan4);
  assert.equal((svg4.match(/class="context"/g) || []).length, plan4.layers.filter((l) => l.draws && !l.flag).length, "what no finding cites draws as quiet context");
  assert.ok(plan4.layers.filter((l) => l.draws && !l.flag).length >= 5 && !plan4.notes.length);
  // A topic sheet reaches its furthest finding, not far-off context of the same topic.
  const farHome = ev({ type: "Point", coordinates: [-1.15, 51.652] }, { fid: "far", name: "A far home", theme: "community-health", dataset: "Nearest homes", distance_km: 5.5 });
  const rec5 = record([homes, farHome, flood]); rec5.tobler_run.flags = rec2.tobler_run.flags;
  assert.equal(S.sheetInputs(rec5, { kind: "topic", topic: "community-health" }).extent_km, 0.05);
  // The series: on the site, around the site, then a sheet per topic with a finding, in the card's order.
  assert.deepEqual(S.seriesSheets(rec5).map((x) => [x.kind, x.topic]), [["site", null], ["around", null], ["topic", "water"], ["topic", "community-health"]]);
  assert.deepEqual(S.seriesSheets(record([])).map((x) => x.kind), ["site", "around"], "no findings: the two site sheets");
  for (const x of S.seriesSheets(rec5)) assert.ok(S.sheetSvg(S.planSheet(S.sheetInputs(rec5, x), PGB)).startsWith("<svg"), `${x.label} draws`);
  // From a link, the sheet says how much of the run it draws.
  rec4.tobler_run.shared = { at: "x" }; rec4.tobler_run.evidence_total = 646;
  assert.match(S.sheetInputs(rec4).notes.join(" "), /Drawn from a shared link: 8 of the 646 features found/);
  // A topic sheet draws what its findings cite, whatever topic the citing check files it under (Edinburgh, 28 Nov:
  // F-06, ground and soil, cites SEPA permits read by an air check, and its sheet drew nothing).
  const permit = ev({ type: "Point", coordinates: [-1.232, 51.655] }, { fid: "p1", name: "A service station", theme: "air-climate", dataset: "Permitted sites", distance_km: 0.21 });
  const rec6 = record([homes, flood, permit]);
  rec6.tobler_run.flags = [...rec2.tobler_run.flags, { id: "F-03", risk: "Permitted sites near the site", theme: "ground-soil", fids: ["p1"], evidence: [] }];
  const ground = S.planSheet(S.sheetInputs(rec6, { kind: "topic", topic: "ground-soil" }), PGB);
  assert.deepEqual(ground.findings.map((f) => [f.id, f.drawn]), [["F-03", true]], "F-03 draws on its own topic's sheet");
  assert.ok(!ground.notes.length, "no 'nothing from this topic' note");
  assert.ok(!S.sheetInputs(rec6, { kind: "topic", topic: "air-climate" }).evidence.some((f) => f.properties.fid === "h1"), "another topic's own layers stay off");
  // A topic sheet lists its own topic's flags only.
  const plan3 = S.planSheet(S.sheetInputs(rec2, { kind: "topic", topic: "community-health" }), PGB);
  assert.deepEqual(plan3.findings.map((f) => f.id), ["F-02"]);
  const svg = S.sheetSvg(plan);
  assert.ok(svg.includes(">FINDINGS<") && svg.includes(">Site lies within a World Heritage Site<"), "the key says what F-01 is");
  assert.ok(!svg.includes("Permit holder"), "unflagged names aren't on the sheet");
  const at = (c) => svg.indexOf(`fill="${c}"`);
  const heritageColour = plan.layers.find((l) => l.flag === "F-01").colour, woodColour = plan.layers.find((l) => l.flag === "F-03").colour;
  assert.ok(at(heritageColour) > at(woodColour), "F-01 drawn after F-03");
});

await test("the screened date is in the small print, not the subtitle (Rob, 28 Nov)", () => {
  const i = S.sheetInputs(record([heritage]));
  assert.doesNotMatch(i.subtitle, /screened/);
  assert.match(i.small[0], /· screened \d{4}-\d{2}-\d{2} ·/);
});

await test("the panel's bottom block sits on the bottom edge whatever is above it (Rob, 28 Nov)", () => {
  for (const feats of [[heritage], [heritage, wood]]) {
    const plan = S.planSheet(S.sheetInputs(record(feats)), PGB);
    const svg = S.sheetSvg(plan, { basemap: null });
    const X = plan.frame.x + plan.frame.w + 5, ys = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)].filter((m) => Math.abs(+m[1] - X) < 0.01).map((m) => +m[2]);
    const gap = plan.frame.y + plan.frame.h - Math.max(...ys);
    assert.ok(Math.abs(gap - 4) < 0.02, `last line ${gap.toFixed(2)} mm above the border`);
    assert.match(svg, /SCALE AND COORDINATES/);
  }
});

await test("north arrow: top left when quiet; moves on when the site or a feature fills it", () => {
  const plan = S.planSheet(S.sheetInputs(record([heritage])), PGB);
  assert.equal(plan.arrow.corner, "top left");
  assert.ok(plan.arrow.quiet);
  // A big polygon over the top-left corner of the frame.
  const F = plan.frame, g = plan.ground, s = plan.scale;
  const ll = (x, y) => PGB.inverse([g.e0 + (x - F.x) * s / 1000, g.n1 - (y - F.y) * s / 1000]);
  const blob = ev({ type: "Polygon", coordinates: [[ll(F.x - 5, F.y - 5), ll(F.x + 40, F.y - 5), ll(F.x + 40, F.y + 40), ll(F.x - 5, F.y + 40), ll(F.x - 5, F.y - 5)]] }, { theme: "water", dataset: "Flood zone", distance_km: 2 });
  const busy = S.planSheet({ ...S.sheetInputs(record([heritage, blob])), extent_km: 2.3 }, PGB);
  assert.notEqual(busy.arrow.corner, "top left");
  assert.equal(busy.arrow.corner, "top right");
});

await test("a site across nothing: the plan needs a site", () => {
  assert.throws(() => S.planSheet({ site: null }, PGB), /site's outline/);
});

// ---- the warp ------------------------------------------------------------------------------------------------------

const frame = S.frameBox();
const px = W.pixelsFor(frame);
await test("print size: 200 dpi over the A3 frame is about 2,350 by 2,180 px", () => {
  assert.equal(px.widthPx, Math.round(frame.w / 25.4 * 200));
  assert.ok(px.widthPx > 2300 && px.widthPx < 2400 && px.heightPx > 2100 && px.heightPx < 2250, JSON.stringify(px));
});

for (const [name, P, scale] of [["British National Grid", PGB, 25000], ["British National Grid", PGB, 250000], ["UTM 30N", PUTM, 10000], ["UTM 30N", PUTM, 100000]]) {
  await test(`warp, ${name} at 1:${scale.toLocaleString("en-GB")}: the 64 px control grid is within 0.05 px of the exact projection`, () => {
    const [ce, cn] = P.forward([-1.232, 51.6535]);
    const hw = frame.w * scale / 2000, hh = frame.h * scale / 2000;
    const ground = { e0: ce - hw, e1: ce + hw, n0: cn - hh, n1: cn + hh };
    const plan = W.warpPlan({ ground, ...px, inverse: P.inverse });
    let worst = 0;
    for (let k = 0; k < 4000; k++) {
      const x = ((k * 7919) % px.widthPx) + 0.37, y = ((k * 104729) % px.heightPx) + 0.61;
      const a = W.gridSource(plan, x, y), b = W.exactSource(plan, ground, P.inverse, x, y);
      worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    assert.ok(worst < 0.05, `worst ${worst.toFixed(4)} px`);
    // Every node lands on the canvas MapLibre is asked to draw.
    for (let k = 0; k < plan.sx.length; k++) {
      assert.ok(plan.sx[k] >= 0 && plan.sx[k] <= plan.cssW * plan.pixelRatio && plan.sy[k] >= 0 && plan.sy[k] <= plan.cssH * plan.pixelRatio);
    }
    // A device pixel of the source is about a pixel of the output (within the grid's scale factor and Mercator's).
    const mercPerDevPx = (2 * Math.PI * 6378137 * Math.cos(51.6535 * Math.PI / 180)) / (512 * 2 ** plan.zoom * plan.pixelRatio);
    assert.ok(Math.abs(mercPerDevPx / plan.mPerPx - 1) < 0.01);
  });
}

await test("warp: the canvas the grid needs stays inside phone GPU limits at 1:250,000 (4,096 device px)", () => {
  const [ce, cn] = PGB.forward([-1.232, 51.6535]);
  const hw = frame.w * 250000 / 2000, hh = frame.h * 250000 / 2000;
  const plan = W.warpPlan({ ground: { e0: ce - hw, e1: ce + hw, n0: cn - hh, n1: cn + hh }, ...px, inverse: PGB.inverse });
  assert.ok(plan.cssW * plan.pixelRatio <= 4096 && plan.cssH * plan.pixelRatio <= 4096, `${plan.cssW} × ${plan.cssH} css`);
});

await test("warpPixels: a synthetic Mercator picture of known dots comes out where the projector puts them", () => {
  // Small: a 1:25,000 frame drawn at 40 dpi, so the test runs quickly.
  const P = PGB, small = W.pixelsFor(frame, 40);
  const [ce, cn] = P.forward([-1.232, 51.6535]);
  const hw = frame.w * 25000 / 2000, hh = frame.h * 25000 / 2000;
  const ground = { e0: ce - hw, e1: ce + hw, n0: cn - hh, n1: cn + hh };
  const plan = W.warpPlan({ ground, ...small, inverse: P.inverse });
  const sw = Math.round(plan.cssW * plan.pixelRatio), sh = Math.round(plan.cssH * plan.pixelRatio);
  // Paint dots (radius 2 px) on a Mercator canvas at known places.
  const dots = [[-1.26, 51.67], [-1.205, 51.635], [-1.232, 51.6535], [-1.25, 51.64]];
  const data = new Uint8ClampedArray(sw * sh * 4).fill(255);
  for (const d of dots) {
    const [wx, wy] = W.worldPx(d, plan.zoom);
    const cx = (wx - plan.origin[0]) * plan.pixelRatio, cy = (wy - plan.origin[1]) * plan.pixelRatio;
    for (let y = Math.floor(cy - 3); y <= cy + 3; y++) for (let x = Math.floor(cx - 3); x <= cx + 3; x++) {
      if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= 2.2) { const o = (y * sw + x) * 4; data[o] = data[o + 1] = data[o + 2] = 0; }
    }
  }
  const out = W.warpPixels({ width: sw, height: sh, data }, plan);
  for (const d of dots) {
    const [e, n] = P.forward(d);
    const ex = (e - ground.e0) / plan.mPerPx, ey = (ground.n1 - n) / plan.mPerPx;
    // The dark blob's centroid near the expected place.
    let sx = 0, sy = 0, wsum = 0;
    for (let y = Math.max(0, Math.floor(ey - 6)); y < Math.min(small.heightPx, ey + 6); y++) for (let x = Math.max(0, Math.floor(ex - 6)); x < Math.min(small.widthPx, ex + 6); x++) {
      const v = 255 - out[(y * small.widthPx + x) * 4]; sx += (x + 0.5) * v; sy += (y + 0.5) * v; wsum += v;
    }
    assert.ok(wsum > 0, `dot at ${d} not found`);
    assert.ok(Math.hypot(sx / wsum - ex, sy / wsum - ey) < 0.35, `dot at ${d}: off by ${Math.hypot(sx / wsum - ex, sy / wsum - ey).toFixed(3)} px`);
  }
});

await test("paper thinning: points under 0.05 mm go, ends stay, tiny holes and anything off the frame go", () => {
  const f = { x: 0, y: 0, w: 100, h: 100 };
  const line = [[10, 10], [10.01, 10], [10.02, 10], [20, 10], [20.01, 10]];
  const t = S.paperThin({ points: [[1, 1]], lines: [line], polys: [] }, S.PAPER_MM, f);
  assert.deepEqual(t.lines[0], [[10, 10], [20, 10], [20.01, 10]]);
  const outer = [[5, 5], [95, 5], [95, 95], [5, 95], [5, 5]];
  const speck = [[50, 50], [50.01, 50], [50.01, 50.01], [50, 50.01], [50, 50]];
  const hole = [[40, 40], [45, 40], [45, 45], [40, 45], [40, 40]];
  const offHole = [[300, 300], [305, 300], [305, 305], [300, 305], [300, 300]];
  const offPoly = [[[400, 400], [410, 400], [410, 410], [400, 400]]];
  const round = [[-50, -50], [150, -50], [150, 150], [-50, 150], [-50, -50]]; // round the frame: kept
  const p = S.paperThin({ points: [], lines: [], polys: [[outer, speck, hole, offHole], offPoly, [round]] }, S.PAPER_MM, f);
  assert.equal(p.polys.length, 2);
  assert.deepEqual(p.polys[0], [outer, hole]);
  assert.deepEqual(p.polys[1], [round]);
});

await test("a huge outline with thousands of holes (SEPA's river flooding, 4 Dec) plans in seconds, not a minute", () => {
  // About 260,000 points (Rob's run had 253,000): an outer ring of 200,000 and 2,000 holes of 30, spread over 30 km round the site.
  const c = [-1.232, 51.6535], ring = (cx, cy, r, n) => { const out = []; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; out.push([cx + r * 1.6 * Math.cos(a), cy + r * Math.sin(a)]); } out.push(out[0]); return out; };
  const holes = []; for (let i = 0; i < 2000; i++) holes.push(ring(c[0] + 0.25 * Math.cos(i) * (i % 97) / 97, c[1] + 0.25 * Math.sin(i) * (i % 89) / 89, 0.0004, 30).reverse());
  const flood = ev({ type: "Polygon", coordinates: [ring(c[0], c[1], 0.3, 200000), ...holes] }, { name: "River flooding", theme: "water", dataset: "River flooding", publisher: "SEPA", licence: "OGL v3.0", distance_km: 0 });
  const t0 = performance.now();
  const plan = S.planSheet(S.sheetInputs(record([flood, heritage]), { kind: "around", printed: "2026-12-04T15:00:00Z" }), PGB);
  const ms = performance.now() - t0;
  console.log(`  (${Math.round(ms)} ms)`); assert.ok(ms < 4000, `took ${Math.round(ms)} ms`);
  assert.ok(plan.legend.some((l) => /River flooding/.test(l.label)));
});

await test("a badge stands clear of its ring, goes above it first, and carries every number (Rob's print, 23 Dec)", () => {
  const frame = { x: 0, y: 0, w: 180, h: 100 }, pt = { flag: "1", label_text: "1, 2", mm: { points: [[90, 50]], lines: [], polys: [] } };
  const [b] = S.placeLabels([pt], frame, [], 3.6, 3.4, true);
  assert.equal(b.text, "1, 2"); assert.ok(b.box.y + b.box.h <= 50 - 2.5, "above the ring");
  const [plain] = S.placeLabels([{ ...pt, label_text: null }], frame);
  assert.equal(plain.text, "1"); assert.equal(plain.anchor, "start"); // every other map is as it was
});

await test("the sheet's licence words are the licence owners' (25 Dec): Canada's isn't the UK's, OGL by its short name is, non-commercial is flagged", () => {
  const said = (licence) => { const t = S.sourcesSummary([{ publisher: "P", licence }]); return [/public sector information/.test(t), /aren't standard/.test(t)]; };
  assert.deepEqual(said("OGL v3.0"), [true, false]);
  assert.deepEqual(said("Open Government Licence v3.0"), [true, false]);
  assert.equal(said("Open Government Licence - Canada")[0], false);
  assert.deepEqual(said("CC BY-NC 4.0"), [false, true]);
  assert.deepEqual(said("CC BY 4.0"), [false, false]);
  assert.deepEqual(said("https://creativecommons.org/licenses/by/4.0/"), [false, false]);
  assert.deepEqual(said("unknown"), [false, true]); assert.deepEqual(said(""), [false, true]);
});

console.log(`${passed} map sheet tests passed`);
