// Reading a document's text (13 Dec 2026; js/docread.js): the coordinates the model copies are kept only where they're
// printed in the document, the grid is decided in code, and the site file and the screen's words come from the
// extract. The document here is made up (test/fixtures/pdf/scoping-text.pdf); real ones live in tobler-skills.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as D from "../js/docread.js";
import { readFiles } from "../js/fileimport.js";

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

console.log(`${n} docread tests passed`);
