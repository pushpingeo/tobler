// Invariant 11 (CLAUDE.md): every grid label on every output is in the units and format the run record's
// presentation_crs says, and every output declares that system and no other. Real sheets, report maps and data packs
// are drawn from runs, read back by js/gridaudit.js, then broken on purpose to prove the checker catches each fault
// (a checker that has never failed anything hasn't been tested).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as R from "../js/reference.js";
import { presentationCrs, projectorFor, gridLabel, gridUnits, axisUnitsOf } from "../js/presentation.js";
import * as S from "../js/mapsheet.js";
import { buildPack } from "../js/datapack.js";
import { auditOutputs, auditSheet, auditReport, auditPack } from "../js/gridaudit.js";
import { offline } from "./epsg-offline.mjs";
import { pinnedEpsg } from "../js/epsgsnapshot.js";

const require = createRequire(import.meta.url);
const SQL = await require("sql.js")();
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json");
const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
const epsg = offline();

const sq = (w, s, e, n, props = {}) => ({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const ev = (lon, lat, props) => ({ type: "Feature", properties: { role: "evidence", theme: "heritage", dataset: "Listed buildings", publisher: "Historic England", licence: "OGL v3.0", checked_at: "2026-11-28T11:00:00Z", distance_km: 2, ...props }, geometry: { type: "Point", coordinates: [lon, lat] } });
const runOf = (site, pc, more = []) => ({ type: "FeatureCollection", features: [site, ...more], tobler_run: {
  id: "run-grid", skill: { name: "ntr-screening", version: "0.9" }, started_at: "2026-12-03T11:59:00Z", finished_at: "2026-12-03T12:00:00Z",
  site: { name: "Test site", asset_label: "battery storage", area_km2: 0.2 }, presentation_crs: pc,
  reach: { furthest_km: 5, ladder: [0.1, 0.25, 0.5, 1, 2, 5] }, flags: [], checked: [], checks: [] } });
const sheetOf = async (record, kind = "around") => {
  const pc = record.tobler_run.presentation_crs;
  const plan = S.planSheet(S.sheetInputs(record, { kind, printed: "2026-12-03T12:00:00Z" }), await projectorFor(pc, { grids, epsg }));
  return { plan, svg: S.sheetSvg(plan) };
};
// Hand-made records for grids tested elsewhere. Labels don't depend on the datum shift, so
// these are recorded as conversions; the real choice and its transformation are tested in presentation.test.mjs.
const handPc = (code, name, base) => ({ chosen_by: "js/presentation.js", kind: "national grid", code, epsg: `EPSG:${code}`, name, base: { code: base }, axis_units: "metre", operation: { kind: "conversion" } });
const utmPc = (zone, south = false) => ({ chosen_by: "js/presentation.js", kind: "utm", code: (south ? 32700 : 32600) + zone, epsg: `EPSG:${(south ? 32700 : 32600) + zone}`, name: `WGS 84 / UTM zone ${zone}${south ? "S" : "N"}`, base: { code: 4326 }, axis_units: "metre", operation: { kind: "conversion" } });

// Culham, Oxfordshire: British National Grid by EPSG:7710 (OSTN15, the pinned registry and the grid Tobler holds).
const culham = sq(-1.235, 51.652, -1.229, 51.655, { role: "site" });
const pcGB = await presentationCrs({ feature: culham, ref, grids, epsg });
const gb = runOf(culham, pcGB, [ev(-1.2, 51.66, { fid: "a", name: "Listed barn" })]);
const gbSheet = await sheetOf(gb);
// The same site in UTM 30N, where its northings run to seven figures (the 28 Nov mock-up's "5724.5").
const utm = runOf(culham, utmPc(30), gb.features.slice(1));
const utmSheet = await sheetOf(utm);
const northings = (svg) => [...svg.matchAll(/<text class="tick-n"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
// Swap one label's text for another, as a broken formatter would write it.
const swapLabel = (svg, axis, from, to) => {
  const re = new RegExp(`(<text class="tick-${axis}"[^>]*>)${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(</text>)`);
  assert.match(svg, re, `the fixture has the label "${from}"`);
  return svg.replace(re, `$1${to}$2`);
};

await test("the run records its grid's units: from the registry for a national grid, metres for UTM", () => {
  assert.equal(pcGB.code, 27700);
  assert.equal(pcGB.axis_units, "metre");
  assert.equal(axisUnitsOf("Cartesian 2D CS. Axes: easting, northing (E,N). Orientations: east, north. UoM: m."), "metre");
  assert.equal(axisUnitsOf("Cartesian 2D CS. Axes: easting, northing (X,Y). Orientations: east, north. UoM: ftUS."), "US survey foot");
  assert.equal(axisUnitsOf("Cartesian 2D CS. Axes: easting, northing (E,N). Orientations: east, north. UoM: km."), "kilometre");
  assert.equal(axisUnitsOf(null), null);
});

await test("a grid the registry says isn't in metres, or doesn't say, falls back to UTM and says why", async () => {
  // The pinned copy with one record altered; marked as the whole registry so no copy is put in front of it.
  const copy = pinnedEpsg(null);
  const say = (Name) => Object.assign(async (q) => { const r = await copy(q); return q.path === "CoordRefSystem/27700" ? { ...r, CoordSys: Name == null ? undefined : { Code: 0, Name } } : r; }, { pinned: false });
  const feet = await presentationCrs({ feature: culham, ref, grids, epsg: say("Cartesian 2D CS. Axes: easting, northing (X,Y). Orientations: east, north. UoM: ftUS.") });
  assert.equal(feet.kind, "utm");
  assert.equal(feet.axis_units, "metre");
  assert.match(feet.fallback_from.reason, /in US survey foot, and Tobler labels grids in metres only so far/);
  const silent = await presentationCrs({ feature: culham, ref, grids, epsg: say(null) });
  assert.equal(silent.kind, "utm");
  assert.match(silent.fallback_from.reason, /didn't say what units/);
});

await test("the formatter: whole metres grouped in threes, the unit on the first label, and nothing without units", () => {
  assert.equal(gridLabel(5724000, "n", pcGB), "5 724 000");
  assert.equal(gridLabel(449000, "e", pcGB, { unit: true }), "449 000 mE");
  assert.equal(gridLabel(5724000.4, "n", pcGB, { unit: true }), "5 724 000 mN");
  assert.throws(() => gridLabel(1, "x", pcGB), /axis/);
  assert.throws(() => gridUnits({ ...pcGB, axis_units: undefined }), /doesn't record its grid's units/);
  assert.throws(() => gridUnits({ ...pcGB, axis_units: "US survey foot" }), /metres only so far/);
  assert.throws(() => gridUnits(null), /no presentation coordinate system/);
});

// ---- outputs that must pass ------------------------------------------------------------------------------------

await test("pass: GB and UTM sheets, the report's maps and the data pack all follow the run's CRS", () => {
  assert.deepEqual(auditSheet(gbSheet.svg, pcGB), []);
  assert.deepEqual(auditSheet(utmSheet.svg, utm.tobler_run.presentation_crs), []);
  assert.ok(northings(utmSheet.svg).some((t) => /^5 72\d 000/.test(t)), "UTM northings in seven figures");
  // A report map carries no ticks; the method names the run's system.
  const map = S.reportMapSvg(gbSheet.plan);
  const report = `<section>${map}</section><p>Coordinates shown in OSGB36 / British National Grid (EPSG:27700), reached from WGS 84 by …</p>`;
  assert.deepEqual(auditReport(report, pcGB), []);
  const pack = buildPack(gb, { full: true, SQL, projector: null, grids, now: "2026-12-03T12:00:00.000Z" });
  assert.deepEqual(auditPack(pack.files, pcGB), [], "a pack without the projector is WGS 84 and says why");
});

await test("pass: a data pack in the run's grid", async () => {
  const pack = buildPack(gb, { full: true, SQL, projector: await projectorFor(pcGB, { grids, epsg }), grids, now: "2026-12-03T12:00:00.000Z" });
  assert.match(pack.files[`${pack.name}/test-site.qgs`], /<units>meters<\/units>/);
  assert.deepEqual(auditOutputs({ record: gb, sheets: [gbSheet.svg], pack: pack.files }), []);
});

await test("pass: the Netherlands (RD New, five-figure eastings), Australia (MGA 55) and the southern UTM", async () => {
  const zeeland = sq(3.60, 51.45, 3.61, 51.455, { role: "site" });
  const nl = runOf(zeeland, handPc(28992, "Amersfoort / RD New", 4289));
  const nlSheet = await sheetOf(nl);
  assert.ok([...nlSheet.svg.matchAll(/<text class="tick-e"[^>]*>(\d{1,2} \d{3})(?: mE)?<\/text>/g)].length, "five-figure eastings in the west");
  assert.deepEqual(auditSheet(nlSheet.svg, nl.tobler_run.presentation_crs), []);
  const melbourne = sq(144.96, -37.82, 144.97, -37.81, { role: "site" });
  for (const pc of [handPc(7855, "GDA2020 / MGA zone 55", 7844), utmPc(55, true)]) {
    const au = runOf(melbourne, pc);
    const s = await sheetOf(au);
    assert.ok(northings(s.svg).some((t) => /^5 8\d\d 000/.test(t)), `${pc.name}: false-northing seven figures`);
    assert.deepEqual(auditSheet(s.svg, pc), [], pc.name);
  }
});

await test("pass: an ungrouped whole-metre label (not ideal, not wrong; Rob, 3 Dec)", () => {
  const [first] = northings(utmSheet.svg);
  const plain = swapLabel(utmSheet.svg, "n", first, first.replace(/ (?=\d)/g, ""));
  assert.deepEqual(auditSheet(plain, utm.tobler_run.presentation_crs), []);
});

// ---- outputs that must fail ------------------------------------------------------------------------------------

const pcU = utm.tobler_run.presentation_crs;
const second = northings(utmSheet.svg)[1]; // a label with no unit after it
const firstN = northings(utmSheet.svg)[0]; // "… mN"
const km = (t) => `${(+t.replace(/\D/g, "") / 1000).toFixed(1)}`; // 5 724 000 → "5724.0"
const fails = (svg, re, pc = pcU) => { const f = auditSheet(svg, pc); assert.ok(f.some((x) => re.test(x)), `expected ${re}, got ${JSON.stringify(f)}`); };

await test("fail F1: decimal kilometres (\"5724.5\"), and whole kilometres that only the frame's extent catches", () => {
  fails(swapLabel(utmSheet.svg, "n", second, `${km(second).slice(0, -1)}5`), /decimal part/);
  fails(swapLabel(utmSheet.svg, "n", second, String(+second.replace(/\D/g, "") / 1000)), /outside the frame's northings/);
});

await test("fail F2: a kilometre suffix", () => {
  fails(swapLabel(utmSheet.svg, "n", firstN, `${+firstN.replace(/\D/g, "") / 1000} km`), /labelled in km/);
});

await test("fail F3, F4: decimals on metres; comma grouping", () => {
  fails(swapLabel(utmSheet.svg, "n", second, `${second}.0`), /decimal part/);
  fails(swapLabel(utmSheet.svg, "n", second, second.replace(/ /g, ",")), /commas/);
});

await test("fail F6, F7: off the interval; mE on the northing edge", () => {
  fails(swapLabel(utmSheet.svg, "n", second, second.replace(/000$/, "250")), /isn't on the 1000 m interval/);
  fails(swapLabel(utmSheet.svg, "n", firstN, firstN.replace("mN", "mE")), /axes swapped/);
});

await test("fail F8: the sheet in British National Grid, the data pack's QGIS project in UTM 30N", async () => {
  const pack = buildPack(gb, { full: true, SQL, projector: await projectorFor(pcGB, { grids, epsg }), grids, now: "2026-12-03T12:00:00.000Z" });
  const files = { ...pack.files, [`${pack.name}/test-site.qgs`]: pack.files[`${pack.name}/test-site.qgs`].replaceAll("EPSG:27700", "EPSG:32630") };
  const f = auditOutputs({ record: gb, sheets: [gbSheet.svg], pack: files });
  assert.ok(f.some((x) => /QGIS project is in EPSG:32630, but the run's system is EPSG:27700/.test(x)), JSON.stringify(f));
});

await test("fail F9: a series whose third sheet is in another zone", () => {
  const f = auditOutputs({ record: utm, sheets: [utmSheet.svg, utmSheet.svg, utmSheet.svg.replace('data-epsg="32630"', 'data-epsg="32631"')] });
  assert.deepEqual(f.map((x) => x.split(":")[0]), ["sheet 3"]);
  assert.match(f[0], /ticks drawn in EPSG:32631, but the run's coordinate system is EPSG:32630/);
});

await test("fail F10, F11: a grid in US survey feet; labels and QGIS units in metres", async () => {
  const feet = { ...pcGB, axis_units: "US survey foot" };
  assert.throws(() => S.sheetSvg({ ...gbSheet.plan, pc: feet }), /metres only so far/, "the sheet refuses to draw");
  fails(gbSheet.svg, /in US survey foot, which this check can't read/, feet);
  const pack = buildPack(gb, { full: true, SQL, projector: await projectorFor(pcGB, { grids, epsg }), grids, now: "2026-12-03T12:00:00.000Z" });
  assert.ok(auditPack(pack.files, feet).some((x) => /grid units \(US survey foot\) can't be checked/.test(x)));
  assert.throws(() => buildPack({ ...gb, tobler_run: { ...gb.tobler_run, presentation_crs: feet } }, { full: true, SQL, projector: { forward: (p) => p }, grids }), /metres only so far/, "the pack refuses too");
});

await test("fail F12: ticks with no CRS in the record, or with no units recorded", () => {
  fails(gbSheet.svg, /run records no presentation coordinate system/, null);
  fails(gbSheet.svg, /doesn't record its grid's units/, { ...pcGB, axis_units: undefined });
  assert.throws(() => S.sheetSvg({ ...gbSheet.plan, pc: { ...pcGB, axis_units: undefined } }), /made before 3 Dec/);
  assert.throws(() => S.sheetSvg({ ...gbSheet.plan, pc: null }), /no presentation coordinate system/);
});

await test("fail F13: a report map with ticks; a report naming another system", () => {
  assert.ok(auditReport(`${gbSheet.svg}<p>Coordinates shown in OSGB36 / British National Grid (EPSG:27700).</p>`, pcGB).some((x) => /carries coordinate ticks/.test(x)));
  assert.ok(auditReport("<p>Coordinates shown in WGS 84 / UTM zone 30N (EPSG:32630).</p>", pcGB).some((x) => /EPSG:32630, but the run's system is EPSG:27700/.test(x)));
});

await test("fail: the panel's statement says metres but the ticks claim another unit, or names another system", () => {
  fails(utmSheet.svg.replace("in metres.", "in kilometres."), /statement says the ticks are in kilometres/);
  fails(utmSheet.svg.replaceAll("(EPSG:32630)", "(EPSG:32631)"), /doesn't name EPSG:32630/);
});

console.log(`${passed} grid label tests passed`);
