// Reading a document's text (13 Dec 2026; js/docread.js): the coordinates the model copies are kept only where they're
// printed in the document, the grid is decided in code, and the site file and the screen's words come from the
// extract. The document here is made up (test/fixtures/pdf/scoping-text.pdf); real ones live in tobler-skills.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as D from "../js/docread.js";
import { readFiles, epsgFromWords, epsgFromPrj } from "../js/fileimport.js";
import { createEpsgTools } from "../js/epsgtools.js";
import { offline } from "./epsg-offline.mjs";
import * as M from "../js/measure.js";

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };

const pages = [
  { page: 1, text: "Glen Example Wind Farm\nEIA Scoping Report" },
  { page: 2, text: "up to 3 wind turbines, 180 m tip, up to 18 MW" },
  { page: 3, text: "Table 2.1: Turbine Locations\n1 263380 900425\n2 264,518 902,628\n3 264192 901418" },
];
const data = {
  site: { name: "Glen Example" },
  proposal: { asset: "onshore wind farm", units: 3, unit_word: "turbines", tip_height_m: 180, capacity_as_written: "up to 18 MW", pages: [2] },
  coordinates: { system_as_written: "not stated", axis_words: ["Easting", "Northing"], page: 3, table: "Table 2.1: Turbine Locations",
    points: [{ label: "1", a: "263380", b: "900425" }, { label: "2", a: "264518", b: "902628", page: 9 }, { label: "3", a: "264192", b: "901418" }, { label: "4", a: "265000", b: "903000" }] },
};

await t("a number stands alone: no joining table columns, separators only between groups of three", () => {
  assert.ok(D.onPage("263380", "1 263380 900425"));
  assert.ok(D.onPage("264518", "264,518"));
  assert.ok(!D.onPage("263380", "1263380"));
  assert.ok(!D.onPage("380900", "263380 900425"));
  assert.ok(!D.onPage("26338", "263380"));
});

await t("coordinates are kept only where printed; a wrong page is found once, never guessed", () => {
  const c = D.checkCoordinates(data, pages);
  assert.deepEqual(c.points.map((p) => p.label), ["1", "2", "3"]);
  assert.equal(c.points[1].page, 3); assert.equal(c.points[1].page_cited, 9);
  assert.equal(c.dropped.length, 1); assert.match(c.dropped[0].why, /not printed/);
});

await t("the grid: named wins; six-figure eastings and northings in Britain are a stated guess; otherwise none", () => {
  const pts = D.checkCoordinates(data, pages).points;
  const g = D.crsFor(data, pts); assert.equal(g.code, 27700); assert.match(g.how, /assumed/);
  assert.equal(D.crsFor({ coordinates: { system_as_written: "Irish Transverse Mercator" } }, pts).code, 2157);
  assert.equal(D.crsFor({ coordinates: { system_as_written: "", axis_words: ["X", "Y"] } }, pts).code, null);
});

await t("the points file carries no system for a guess, so the reader says it guessed", async () => {
  const pts = D.checkCoordinates(data, pages).points;
  const pf = D.pointsFile(data, pts, "glen.pdf");
  const gj = JSON.parse(new TextDecoder().decode(pf.bytes));
  assert.equal(gj.crs, undefined);
  assert.equal(gj.features[0].properties.name, "Turbine 1");
  const file = await readFiles([pf], {});
  assert.equal(file.features.length, 3);
  const [lon, lat] = file.features[0].geometry.coordinates;
  assert.ok(lon > -4.4 && lon < -4.2 && lat > 57.9 && lat < 58.05, `${lon}, ${lat}`);
});

await t("the screen's words: what's proposed, as printed, with its pages", () => {
  assert.equal(D.proposalWords(data, "glen.pdf"), "onshore wind farm: 3 turbines, 180 m to blade tip, up to 18 MW (glen.pdf, page 2)");
  assert.equal(D.proposalWords({}, "x.pdf"), null);
});

await t("pages to send stop at the limit, whole pages only", () => {
  const big = [{ page: 1, text: "a".repeat(100) }, { page: 2, text: "b".repeat(100) }];
  const s = D.pagesToSend(big, 150);
  assert.equal(s.pages.length, 1); assert.ok(s.skipped);
});

await t("the reply's list and summary; a reply without one is an error, not an empty answer", () => {
  const r = D.parseReply('It proposes three turbines.\n```json\n{"proposal":{"units":3}}\n```');
  assert.equal(r.summary, "It proposes three turbines."); assert.equal(r.data.proposal.units, 3);
  assert.throws(() => D.parseReply("Sorry."));
});

await t("the made-up fixture's text comes through the PDF reader with its pages", async () => {
  const b = fs.readFileSync(new URL("./fixtures/pdf/scoping-text.pdf", import.meta.url));
  const f = await readFiles([{ name: "scoping-text.pdf", bytes: new Uint8Array(b) }], {});
  assert.equal(f.features.length, 0);
  assert.equal(f.documents[0].pages, 3);
  assert.match(f.documents[0].text[2].text, /263380/);
});

// ---- F91 (14 Dec): a document naming "WGS84 UTM Zone 30N" was read as plain WGS 84, and metres went in as degrees ----
// Independent reference: pyproj 3.8.0, PROJ 9.8.1, projection only (EPSG:32630 → 4326, 28355 → 4283, 26911 → 4269):
// Transformer.from_crs(src, dst, always_xy=True).transform(x, y).
const REF = {
  32630: [[455000, 6450000, -3.7653480702, 58.1889295772], [456200, 6451300, -3.7451851706, 58.2007256135]],
  28355: [[450000, 6400000, 146.4675303477, -32.5362279772]],
  26911: [[700000, 3700000, -114.8489673138, 33.4207384912]],
};
const geodesy = createEpsgTools({ epsg: offline(), transformationChoice: () => "choose" }, () => null).fileGeodesy;
const utmDoc = (system, pts, axis = ["Easting", "Northing"]) => ({ proposal: { unit_word: "turbines" },
  coordinates: { system_as_written: system, axis_words: axis, table: "Table 3.1", points: pts.map(([a, b], i) => ({ label: String(i + 1), a: String(a), b: String(b) })) } });
const asPoints = (pts) => pts.map(([a, b], i) => ({ label: String(i + 1), a: String(a), b: String(b), page: 3 }));
const metres = (p, q) => M.distanceKm(p, q) * 1000;

await t("F91: \"WGS84 UTM Zone 30N\" is EPSG:32630, and the site lands where PROJ puts it, not at 455000° east", async () => {
  const pts = asPoints(REF[32630]);
  const d = utmDoc("WGS84 UTM Zone 30N", REF[32630]);
  const c = D.crsFor(d, pts);
  assert.equal(c.code, 32630); assert.match(c.how, /named in the document/);
  const gj = JSON.parse(new TextDecoder().decode(D.pointsFile(d, pts, "offshore.pdf").bytes));
  assert.equal(gj.crs.properties.name, "urn:ogc:def:crs:EPSG::32630");
  const f = await readFiles([D.pointsFile(d, pts, "offshore.pdf")], { geodesy });
  assert.equal(f.layers.length, 1); assert.equal(f.layers[0].crs.epsg, 32630);
  assert.match(f.layers[0].crs.how, /no datum transformation was needed/);
  f.features.forEach((x, i) => assert.ok(metres(x.geometry.coordinates, REF[32630][i].slice(2)) < 0.01, `${x.geometry.coordinates}`));
});

await t("F91: northing first still reads as UTM, swapped back by code", async () => {
  const pts = asPoints(REF[32630].map(([e, n]) => [n, e]));
  const d = utmDoc("UTM WGS 84 zone 30 North", REF[32630].map(([e, n]) => [n, e]), ["Northing", "Easting"]);
  assert.equal(D.crsFor(d, pts).code, 32630);
  const f = await readFiles([D.pointsFile(d, pts, "x.pdf")], { geodesy });
  assert.ok(metres(f.features[0].geometry.coordinates, REF[32630][0].slice(2)) < 0.01);
});

await t("F91: GDA94 / MGA 55 and NAD83 / UTM 11N are read by the file reader, through the registry, near PROJ's own-datum point", async () => {
  for (const [sys, code] of [["GDA94 MGA Zone 55", 28355], ["NAD83 UTM Zone 11N", 26911]]) {
    const pts = asPoints(REF[code]);
    const d = utmDoc(sys, REF[code]);
    assert.equal(D.crsFor(d, pts).code, code, sys);
    const f = await readFiles([D.pointsFile(d, pts, "x.pdf")], { geodesy });
    assert.equal(f.layers[0].crs.epsg, code);
    // On WGS 84 after the registry's transformation: within the datums' couple of metres of the own-datum point.
    assert.ok(metres(f.features[0].geometry.coordinates, REF[code][0].slice(2)) < 3, `${sys}: ${f.features[0].geometry.coordinates}`);
  }
});

await t("F91: the words a document uses for a UTM or MGA grid, and the ones that leave it open", () => {
  const code = (s) => epsgFromWords(s)?.code ?? null;
  for (const [s, c] of [["WGS84 UTM Zone 30N", 32630], ["WGS 84 / UTM zone 30N", 32630], ["UTM30N (WGS84)", 32630], ["UTM Zone 56 South, WGS 1984", 32756],
    ["ED50 / UTM zone 31N", 23031], ["ED50 UTM 31", 23031], ["ETRS89 UTM zone 31N", 25831], ["ETRS 1989 UTM Zone 32N", 25832], ["NAD 83 UTM zone 11N", 26911],
    ["GDA2020 MGA Zone 55", 7855], ["MGA94 zone 56", 28356], ["MGA2020 Zone 55", 7855], ["GDA2020 MGA55", 7855], ["GDA94 / MGA zone 56", 28356], ["EPSG:32631", 32631], ["epsg 25831", 25831]]) assert.equal(code(s), c, s);
  assert.match(epsgFromWords("UTM zone 30N").why, /doesn't say which datum/);
  assert.match(epsgFromWords("WGS84 UTM zone 30").why, /north or south/);
  assert.match(epsgFromWords("ED50 and WGS84, UTM 31N").why, /more than one datum/);
  assert.match(epsgFromWords("MGA zone 55").why, /GDA94 or GDA2020/);
  assert.match(epsgFromWords("ED50 UTM zone 31S").why, /no EPSG code/);
  assert.equal(epsgFromWords("British National Grid"), null);
  assert.equal(epsgFromWords("WGS84"), null);
  // The .prj reader names its UTM zones through the same table.
  assert.equal(epsgFromPrj('PROJCS["NAD_1983_UTM_Zone_11N",GEOGCS["GCS_North_American_1983"]]').code, 26911);
  assert.equal(epsgFromPrj('PROJCS["ED_1950_UTM_Zone_31N",GEOGCS["GCS_European_1950"]]').code, 23031);
});

await t("F91: a named grid is used only where the numbers fit it; a datum or hemisphere left open gives no site", () => {
  const metresPts = asPoints(REF[32630]);
  const degPts = asPoints([[-3.765, 58.189], [-3.745, 58.2]]);
  // WGS 84 named, metres given: not degrees, and not guessed.
  let c = D.crsFor(utmDoc("WGS84", REF[32630]), metresPts);
  assert.equal(c.code, null); assert.match(c.why, /aren't longitudes and latitudes/);
  // UTM named, degrees given.
  c = D.crsFor(utmDoc("WGS84 UTM Zone 30N", [[-3.765, 58.189]]), degPts);
  assert.equal(c.code, null); assert.match(c.why, /aren't eastings and northings/);
  // British National Grid named, UTM-sized northings.
  assert.equal(D.crsFor(utmDoc("British National Grid", REF[32630]), metresPts).code, null);
  // Datum open: no code, said why, and no British National Grid guess either.
  c = D.crsFor(utmDoc("UTM Zone 30N", REF[32630]), metresPts);
  assert.equal(c.code, null); assert.match(c.why, /doesn't say which datum.*UTM Zone 30N/);
  // Latitude and longitude, named and in degrees, as before.
  assert.equal(D.crsFor(utmDoc("WGS84 latitude/longitude", [[58.189, -3.765]], ["Latitude", "Longitude"]), asPoints([[58.189, -3.765]])).code, 4326);
});

console.log(`${n} docread tests passed`);
