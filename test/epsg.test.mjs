// Coordinate reference tools (js/epsgtools.js) on Tobler's pinned copy of the EPSG registry (data/ref/epsg/, offline):
// the registry's real records, so a choice tested here is the choice a run makes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEpsgTools, pointInGeoJSON, inBox, rankOptions, decide, coverage, accuracyOf, uniqueVertices, HELMERT_MARGIN_KM, helmertMarginKm } from "../js/epsgtools.js";
import { keyOf, trimRecord, pinnedEpsg, servedFrom } from "../js/epsgsnapshot.js";
import { offline, liveAsked, editedCopy } from "./epsg-offline.mjs";

let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log(`ok  ${name}`); };
const V = JSON.parse(readFileSync(new URL("../data/ref/epsg/index.json", import.meta.url), "utf8")).version;

const box = (w, s, e, n) => ({ BoundingBoxWestBoundLongitude: w, BoundingBoxSouthBoundLatitude: s, BoundingBoxEastBoundLongitude: e, BoundingBoxNorthBoundLatitude: n });
const rect = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const locate = (ref) => { const [x, y] = String(ref).split(",").map(Number); if (!isFinite(x) || !isFinite(y)) throw new Error(`"${ref}" isn't a place`); return [x, y]; };
const tools = (setting = "choose", epsgSnapshot) => createEpsgTools({ epsg: offline(), transformationChoice: () => setting, ...(epsgSnapshot ? { epsgSnapshot } : {}) }, locate);
const codes = (r) => r.options.map((o) => o.code);

const LINLITHGOW = "-3.60,55.97", LONDON = "-0.13,51.51", KELSO = "-2.43,55.6", PARIS = "2.35,48.86";

await t("the pinned copy: keys, trimming, version, and what it served", async () => {
  assert.equal(keyOf("/Transformation/crs/", { targetCRSCode: 4326, sourceCRSCode: 4277 }), "Transformation/crs?sourceCRSCode=4277&targetCRSCode=4326");
  assert.equal(keyOf("CoordRefSystem/27700"), "CoordRefSystem/27700");
  const trimmed = trimRecord("Transformation/1", { Code: 1, Name: "x", Links: [1], Remark: "r".repeat(300), Usage: [{ Extent: { Code: 2, Name: "a", href: "h" }, Scope: { Code: 3, Name: "s" }, Links: [] }] });
  assert.deepEqual(trimmed, { Code: 1, Name: "x", Usage: [{ Extent: { Code: 2, Name: "a" }, Scope: { Name: "s" } }], Remark: "r".repeat(240) });
  const ask = pinnedEpsg(null);
  const crs = await ask({ path: "CoordRefSystem/27700" });
  assert.equal(crs.Name, "OSGB36 / British National Grid");
  assert.equal(servedFrom(crs), "pinned");
  assert.deepEqual(await ask.version(), V);
  await assert.rejects(() => ask({ path: "CoordRefSystem/2193" }), /isn't in Tobler's pinned copy.*live registry isn't connected/);
  const live = pinnedEpsg(async () => ({ Code: 2193, Name: "NZGD2000 / New Zealand Transverse Mercator 2000" }));
  const nz = await live({ path: "CoordRefSystem/2193" });
  assert.equal(servedFrom(nz), "live");
});

await t("geometry helpers: point in polygon with holes; boxes across the antimeridian; vertices once each", async () => {
  const holed = { type: "Polygon", coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] };
  assert.equal(pointInGeoJSON([2, 2], holed), true);
  assert.equal(pointInGeoJSON([5, 5], holed), false);
  assert.equal(inBox([179, 0], box(170, -10, -170, 10)), true);
  assert.equal(inBox([-175, 0], box(170, -10, -170, 10)), true);
  assert.equal(inBox([0, 0], box(170, -10, -170, 10)), false);
  assert.deepEqual(uniqueVertices([[1, 2], [1, 2], [1, 2.00000001], [NaN, 1], "x"]), [[1, 2]]);
  // Every vertex against one area: box, then the outline (with its hole); how far the outside ones lie.
  const c = coverage([[2, 2], [5, 5], [11, 5], [-1, 5]], box(0, 0, 10, 10), holed, 200);
  assert.equal(c.inside, 1);
  assert.equal(c.outside, 3);
  assert.ok(c.max_outside_km > 100 && c.max_outside_km < 120, `the hole's centre is about 111 km from its edge (${c.max_outside_km})`);
  assert.equal(c.checked_by, "area-of-use outline");
  const tight = coverage([[2, 2], [5, 5]], box(0, 0, 10, 10), holed, 10);
  assert.deepEqual([tight.beyond_margin, tight.max_outside_km], [true, null]);
  // Every outside vertex counts (geodesist's review): a long line whose last vertex alone is far out is beyond.
  const line = Array.from({ length: 500 }, (_, i) => [10.001 + i * 0.000001, 5]).concat([[10.5, 5]]);
  assert.equal(coverage(line, box(0, 0, 10, 10), rect(0, 0, 10, 10), 10).beyond_margin, true);
  // A small area's margin is a twentieth of its narrower side, never more than 10 km.
  assert.ok(Math.abs(helmertMarginKm(box(0, 0, 0.2, 0.2)) - 1.1) < 0.05);
  assert.equal(helmertMarginKm(box(-9, 49, 2, 61)), 10);
  assert.equal(coverage([[5, 5]], box(0, 0, 10, 10), null).checked_by, "bounding box only (outline not available)");
});

await t("an outline across the antimeridian: Attu (173°E) is inside Alaska's, the open sea at 174°W isn't", async () => {
  const { loadSnapshot } = await import("../js/epsgsnapshot.js");
  const s = await loadSnapshot();
  const code = [...s.outlineCodes].find((c) => /Alaska/.test(s.records[`Extent/${c}`]?.Name || "") && s.records[`Extent/${c}`].BoundingBoxWestBoundLongitude > s.records[`Extent/${c}`].BoundingBoxEastBoundLongitude);
  assert.ok(code, "an Alaska extent that crosses the antimeridian is pinned");
  const e = s.records[`Extent/${code}`], g = await s.outline(code);
  assert.equal(coverage([[173.2, 52.9]], e, g, 0).inside, 1, `Attu in ${e.Name}`);
  assert.equal(coverage([[-174.0, 40.0]], e, g, 0).inside, 0);
});

await t("a grid operation whose outline isn't held never counts as covering on its box alone", async () => {
  const r = await tools().transformation_options({ source: "4269", at: "-77,39" });
  assert.ok(!r.options.some((o) => o.grid_file), r.options.map((o) => o.code).join(","));
  assert.equal(r.chosen, 1188);
});

await t("50,000 vertices across a sector boundary are tested within a few seconds (the main thread on a desktop)", async () => {
  const pts = Array.from({ length: 50000 }, (_, i) => [1 + (i % 500) * 0.006, 56 + Math.floor(i / 500) * 0.04]); // UK into Norway
  const t0 = Date.now();
  const r = await tools().transformation_options({ source: "4230", vertices: pts });
  const ms = Date.now() - t0;
  assert.ok(r.listed > 0);
  assert.ok(ms < 8000, `${ms} ms`);
  console.log(`    (${ms} ms for 50,000 vertices)`);
});

await t("999 is an unknown accuracy, never 999 m", () => {
  assert.equal(accuracyOf(999), null);
  assert.equal(accuracyOf(2), 2);
  assert.equal(accuracyOf(null), null);
});

await t("Linlithgow (British National Grid): OSTN15 (EPSG:7710) chosen, from the grid Tobler holds; OSTN02 (5339) not counted", async () => {
  const r = await tools().transformation_options({ source: "27700", target: "4326", at: LINLITHGOW });
  assert.equal(r.source.given, 27700);
  assert.equal(r.source.base, 4277);
  // 5339 (OSTN02, superseded by 7710) is a grid whose outline Tobler doesn't hold: never covering on a box alone.
  assert.deepEqual(codes(r), [7710, 1314, 1198, 1195]);
  assert.equal(r.recommended, 7710);
  assert.equal(r.chosen, 7710);
  assert.equal(r.rule, "ranked");
  assert.equal(r.ask, false);
  assert.equal(r.options[0].can_apply, true);
  assert.match(r.options[0].grid_file, /OSTN15/);
  assert.ok(r.not_covering.some((x) => /OSGB36 to WGS 84 \(7\)/.test(x)));
  assert.ok(r.not_covering.some((x) => /England/.test(x)), "England's transformation is outside Scotland's outline");
  assert.equal(r.listed, 9);
  assert.ok(r.outlines_checked > 0);
  assert.match(r.source_note, new RegExp(`pinned copy ${V.name.replace(".", "\\.")}`));
  assert.match(r.wgs84_note, /2 m/);
});

await t("London: England's 1196 covers, Scotland's 1198 doesn't; Kelso, in Scotland near the border, the other way round", async () => {
  const l = await tools().transformation_options({ source: "EPSG:4277", at: LONDON });
  assert.equal(l.chosen, 7710);
  assert.ok(codes(l).includes(1196) && !codes(l).includes(1198));
  const k = await tools().transformation_options({ source: "4277", at: KELSO });
  const opt = (c) => k.options.find((o) => o.code === c);
  assert.equal(opt(1198).contains, true);
  assert.equal(opt(1198).checked_by, "area-of-use outline");
  // England's is a Helmert a few km over the border: within its margin, but offered only when nothing covers every
  // point; here 1198 does, so it's listed as not covering, with how near.
  assert.equal(opt(1196), undefined);
  assert.ok(k.not_covering.some((x) => /England\b.*within [\d.]+ km/.test(x)), k.not_covering.join("; "));
});

await t("every candidate is read, not the first 40 (NAD83 to WGS 84 lists 52)", async () => {
  const r = await tools().transformation_options({ source: "4269", at: "-77,39" });
  assert.equal(r.listed, 52);
  assert.equal(r.only_first, undefined);
  assert.equal(r.unread, undefined);
  assert.equal(r.chosen, 1188);
});

await t("R5: current before superseded, even when the superseded one states a better accuracy (Amersfoort)", async () => {
  const r = await tools().transformation_options({ source: "28992", at: "5,52" });
  assert.equal(r.chosen, 4833);
  const old = r.options.find((o) => o.code === 15934);
  assert.equal(old.superseded_by.code, 4833);
  assert.ok(codes(r).indexOf(15934) > codes(r).indexOf(4833));
});

await t("ED50 offshore by sector (Rob, 12 Dec): UK, NL, DK → 1311; Norway → 1613 south of 62°N, 1612 north; Germany → 1998", async () => {
  const at = (lonlat) => tools().transformation_options({ source: "23031", at: lonlat });
  const cases = [["-1,57.5", 1311, "ed50-uk-offshore"], ["4,53.5", 1311, "ed50-nl-offshore"], ["5.5,56.5", 1311, "ed50-dk-offshore"],
    ["3,58.5", 1613, "ed50-no-south-62"], ["2,63", 1612, "ed50-no-north-62"], ["6,54.5", 1998, "ed50-de-offshore"]];
  for (const [lonlat, op, id] of cases) {
    const r = await at(lonlat);
    assert.equal(r.chosen, op, `${lonlat}: ${r.why}`);
    assert.equal(r.rule, "practice", lonlat);
    assert.equal(r.practice.id, id, lonlat);
    assert.match(r.why, /Tobler's practice/);
  }
  // North of 62°N the superseded 1590 and 1450 state 0.5 m; they're grid methods Tobler doesn't hold, and superseded;
  // the current 1612 wins (and is the practice).
  const no = await at("2,63");
  assert.ok(!codes(no).includes(1590) && !codes(no).includes(1450));
  // Onshore (Germany, 10°E 50°N) no practice row applies: ranked.
  const on = await at("10,50");
  assert.equal(on.rule, "ranked");
  assert.equal(on.practice, undefined);
});

await t("practice that can't be honoured is recorded, and the ranking decides", async () => {
  // Denmark's offshore extent takes in the Baltic, where 1311 doesn't reach: the row is recorded, not applied.
  const baltic = await tools().transformation_options({ source: "4230", at: "12.6,55.0" });
  assert.equal(baltic.rule, "ranked");
  assert.equal(baltic.practice?.id, "ed50-dk-offshore");
  assert.equal(baltic.practice.applied, false);
  assert.match(baltic.practice.why_not, /own area of use doesn't hold every point/);
  // A copy in which 1311 isn't listed for ED50: the UK row matches but its operation isn't there.
  const no1311 = editedCopy((r) => {
    const k = "Transformation/crs?sourceCRSCode=4230&targetCRSCode=4326";
    r[k] = { ...r[k], Results: r[k].Results.filter((x) => x.Code !== 1311) };
  });
  const r = await tools("choose", no1311).transformation_options({ source: "4230", at: "-1,57.5" });
  assert.equal(r.rule, "ranked");
  assert.equal(r.practice.applied, false);
  assert.match(r.practice.why_not, /isn't among the registry's transformations/);
  assert.notEqual(r.chosen, 1311);
});

await t("R1 by method: every vertex tested; a Helmert applies a little beyond its area and records it, a grid never does", async () => {
  // With OSTN15 (7710, the whole UKCS) offshore BNG data takes the grid: chosen, every vertex inside.
  const sea = await tools().transformation_options({ source: "4277", vertices: [[-2.2, 57.15], [-1.0, 57.15]] });
  assert.equal(sea.chosen, 7710);
  assert.equal(sea.options.find((o) => o.code === 1314), undefined, "48 km out is beyond a Helmert's margin");
  // Without the grid (a copy listing only OSGB36's Helmerts): 1314's area is Great Britain onshore, ending at the coast
  // off Aberdeen. One vertex about 6 km offshore is near; one about 48 km offshore leaves nothing, so the person is asked.
  const helmertsOnly = editedCopy((r) => {
    for (const k of ["Transformation/crs?sourceCRSCode=4277&targetCRSCode=4326", "Transformation/crs?sourceCRSCode=4326&targetCRSCode=4277"]) r[k] = { ...r[k], Results: r[k].Results.filter((x) => ![5339, 7710].includes(x.Code)) };
  });
  const near = await tools("choose", helmertsOnly).transformation_options({ source: "4277", vertices: [[-2.2, 57.15], [-1.8, 57.15]] });
  assert.equal(near.vertices, 2);
  const o1314 = near.options.find((o) => o.code === 1314);
  assert.equal(o1314.contains, "near");
  assert.equal(o1314.vertices_outside, 1);
  assert.ok(o1314.max_outside_km > 0 && o1314.max_outside_km <= HELMERT_MARGIN_KM);
  assert.equal(o1314.margin_km, 10);
  assert.equal(near.chosen, 1314);
  assert.match(near.why, /1 of the data's points lie up to .* km outside its area of use/);
  const far = await tools("choose", helmertsOnly).transformation_options({ source: "4277", vertices: [[-2.2, 57.15], [-1.0, 57.15]] });
  assert.equal(far.chosen, null);
  assert.equal(far.ask, true);
  // A grid is strict: one vertex beyond its area (west of 9°W, off the Hebrides) and it doesn't cover.
  const west = await tools().transformation_options({ source: "4277", vertices: [[-7.0, 57.5], [-9.3, 57.5]] });
  assert.ok(!codes(west).includes(7710));
  // Nor beyond its grid: OSTN15's file stops at 2°E, EPSG's area at 2.01°E.
  const east = await tools().transformation_options({ source: "4277", vertices: [[1.9, 53], [2.005, 53]] });
  assert.ok(!codes(east).includes(7710));
});

await t("'Ask me' offers the options and chooses nothing", async () => {
  const r = await tools("ask").transformation_options({ source: "4277", at: LINLITHGOW });
  assert.equal(r.chosen, null);
  assert.equal(r.ask, true);
  assert.equal(r.setting, "ask");
  assert.equal(r.recommended, 7710);
});

await t("only grid transformations Tobler doesn't hold cover: a decision for the person", async () => {
  // A copy in which OSGB36 lists only 7710, naming a grid file Tobler doesn't hold.
  const gridOnly = editedCopy((r) => {
    for (const k of ["Transformation/crs?sourceCRSCode=4277&targetCRSCode=4326", "Transformation/crs?sourceCRSCode=4326&targetCRSCode=4277"]) r[k] = { ...r[k], Results: r[k].Results.filter((x) => x.Code === 7710) };
    r["Transformation/7710"] = { ...r["Transformation/7710"], ParameterValues: r["Transformation/7710"].ParameterValues.map((p) => ({ ...p, ParamValueFileRef: "not_held.gsb" })) };
  });
  const r = await tools("choose", gridOnly).transformation_options({ source: "4277", at: LINLITHGOW });
  assert.equal(r.chosen, null);
  assert.equal(r.ask, true);
  assert.match(r.why, /grid file/);
});

await t("Nowhere covered: says so rather than borrowing one from elsewhere", async () => {
  const r = await tools().transformation_options({ source: "4277", at: PARIS });
  assert.equal(r.options.length, 0);
  assert.equal(r.chosen, null);
  assert.match(r.why, /No transformation .* covers this place/);
});

await t("Same base CRS: a conversion only, no transformation", async () => {
  const r = await tools().transformation_options({ source: "27700", target: "4277", at: LINLITHGOW });
  assert.equal(r.same_base, true);
});

await t("Inputs: codes required; place must resolve; a code outside the copy, offline, is an error that says so", async () => {
  assert.match((await tools().transformation_options({ source: "OSGB36", at: LINLITHGOW })).error, /crs_lookup/);
  assert.match((await tools().transformation_options({ source: "4277", at: "nowhere" })).error, /isn't a place/);
  const nz = await tools().crs_lookup({ code: "2193" });
  assert.match(nz.error, /pinned copy/);
});

await t("crs_lookup: projected CRS gives its base and datum; WGS 84 is an ensemble; a deprecated CRS says so", async () => {
  const T = tools();
  const bng = await T.crs_lookup({ code: "EPSG:27700" });
  assert.equal(bng.kind, "projected");
  assert.equal(bng.base.code, 4277);
  assert.match(bng.datum.name, /1936/);
  assert.equal(bng.area_of_use.code, 4390);
  assert.deepEqual(bng.area_of_use.bbox, [-9.01, 49.75, 2.01, 61.01]);
  const w = await T.crs_lookup({ code: "4326" });
  assert.equal(w.datum.ensemble, true);
  const old = await T.crs_lookup({ code: "25838" });
  assert.equal(old.deprecated, true);
  assert.match(old.deprecation_reason, /area of use/);
});

await t("rank and decide on their own", async () => {
  const r = rankOptions([
    { code: 1, contains: false, accuracy_m: 1 },
    { code: 2, contains: true, accuracy_m: null },
    { code: 3, contains: true, accuracy_m: 5, _area: 100 },
    { code: 4, contains: true, accuracy_m: 5, _area: 10 },
    { code: 5, contains: true, accuracy_m: 0.5, superseded_by: { code: 4 } },
    { code: 6, contains: "near", accuracy_m: 0.1 },
  ]);
  assert.deepEqual(r.map((o) => o.code), [4, 3, 2, 5, 6, 1]);
  const d = decide(r.map((o) => ({ ...o, name: `T${o.code}`, can_apply: true })), "choose");
  assert.equal(d.chosen, 4);
  const poor = decide([{ code: 9, name: "T9", contains: true, accuracy_m: 30, can_apply: true }], "choose");
  assert.equal(poor.chosen, null);
  assert.match(poor.why, /30 m/);
});

await t("offline, only what the copy leaves out reached for the live registry, and was refused", async () => {
  // NZ, and the outlines of operations Tobler can't apply (grid files it doesn't hold): those are tested by box and
  // say so ("bounding box only"). Everything an applied operation needs is in the copy.
  const s = await (await import("../js/epsgsnapshot.js")).loadSnapshot();
  const applied = new Set(Object.entries(s.records).filter(([k, v]) => /^Transformation\/\d+$/.test(k) && !(v.ParameterValues || []).some((p) => p.ParamValueFileRef)).flatMap(([, v]) => v.Usage.map((u) => u.Extent.Code)));
  for (const p of liveAsked) {
    const m = p.match(/^Extent\/(\d+)\/polygon$/);
    assert.ok(p === "CoordRefSystem/2193" || (m && !applied.has(+m[1])), p);
  }
});

console.log(`\n${pass} passed`);
