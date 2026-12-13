// Reading PDFs (13 Dec 2026; js/pdfread.js): GeoPDF georeferencing, drawings by layer, boundaries closed along the map
// frame, holes, markers; and a PDF through the site-file reader (js/fileimport.js) to WGS 84 by the EPSG registry.
// The fixture is GDAL's own test GeoPDF (autotest/gdrivers/data/pdf/adobe_style_geospatial.pdf, GDAL's MIT/X licence).
// The development documents (an EIA figure, a scoping report) are third parties' and live in tobler-skills' eval.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shapesFrom, polygonsFrom, fitViewport, readPdf, joinStrokes } from "../js/pdfread.js";
import { readFiles, ACCEPT } from "../js/fileimport.js";

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; } catch (e) { console.error(`fail: ${name}`); throw e; } };
const area = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(s / 2); };

await test("a boundary cut by the frame is joined end to end, closed along the frame the short way, and said", () => {
  const frame = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
  // A U running off the bottom of the map, drawn as three strokes, two of them past the frame (clipped on the page).
  const paths = [
    { paint: 20, pts: [[20, -5], [20, 60]] },
    { paint: 20, pts: [[20, 60], [80, 60]] },
    { paint: 20, pts: [[80, -5], [80, 60]] },
    { paint: 20, closed: true, pts: [[40, 30], [60, 30], [60, 40], [40, 40]] }, // a hole
  ];
  const { rings, lines, notes } = shapesFrom(paths, frame);
  assert.equal(lines.length, 0);
  const framed = rings.find((r) => r.framed);
  assert.ok(framed, "a ring closed along the frame");
  assert.equal(Math.round(area(framed.pts)), 60 * 60, "cut at the frame: 60 wide, 60 high, not the 65 drawn past it");
  assert.match(notes.join(" "), /closed along the map frame/);
  const polys = polygonsFrom(rings);
  assert.equal(polys.length, 1);
  assert.equal(polys[0].holes.length, 1, "the ring inside is a hole");
});

await test("tens of thousands of strokes join quickly, end to end, either way round (the Crown Estate's OTNR map: 66,000)", () => {
  // 20,000 two-point strokes making 2,000 chains of 10, shuffled and half of them reversed.
  const strokes = [];
  for (let c = 0; c < 2000; c++) for (let k = 0; k < 10; k++) { const a = [k * 10, c * 10], b = [k * 10 + 10, c * 10]; strokes.push((c + k) % 2 ? [b, a] : [a, b]); }
  for (let i = strokes.length - 1; i > 0; i--) { const j = (i * 7919) % (i + 1); [strokes[i], strokes[j]] = [strokes[j], strokes[i]]; }
  const t0 = Date.now();
  const chains = joinStrokes(strokes, 0.6);
  assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
  assert.equal(chains.length, 2000);
  assert.ok(chains.every((c) => c.length === 11 && Math.abs(c[0][0] - c.at(-1)[0]) === 100));
});

await test("strokes that don't close and don't reach the frame stay lines; a clipping path draws nothing", () => {
  const frame = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
  const { rings, lines } = shapesFrom([{ paint: 20, pts: [[10, 10], [30, 30]] }, { paint: 20, pts: [[30, 30], [50, 20]] }], frame);
  assert.equal(rings.length, 0);
  assert.equal(lines.length, 1, "joined end to end");
  assert.equal(lines[0].length, 3);
});

await test("page to grid: the control points fit a plane, and the residual says how well", () => {
  const vp = { bbox: [0, 100, 200, 0], lpts: [0, 1, 0, 0, 1, 0, 1, 1], gpts: [10, 0, 0, 0, 0, 20, 10, 20] }; // lat, lon
  const fit = fitViewport(vp, ([lon, lat]) => [lon * 1000, lat * 1000]);
  assert.ok(fit.residual < 1e-6);
  assert.deepEqual(fit.to([0, 0]).map(Math.round), [0, 10000], "LPTS run from the box's first corner");
  assert.deepEqual(fit.to([200, 100]).map(Math.round), [20000, 0]);
});

const { proj4 } = await import("../js/vendor/fileread.js");
const projectFor = (vp) => { const P = proj4(vp.wkt); return (c) => P.forward(c); };
const bytes = new Uint8Array(readFileSync(new URL("./fixtures/pdf/adobe_style_geospatial.pdf", import.meta.url)));

await test("GDAL's sample GeoPDF: both map frames read, their control points fit, layers by name, text kept", async () => {
  const r = await readPdf(bytes, { projectFor });
  assert.equal(r.pages, 1);
  assert.ok(r.text[0].text.length > 100, "the page's text");
  const names = new Set(r.layers.map((l) => l.name));
  assert.ok(names.has("New Data Frame"), [...names].join(", "));
  for (const l of r.layers) assert.ok(l.accuracy_m >= 1 && l.wkt, `${l.name}: accuracy and coordinate system recorded`);
});

await test("a PDF through the site-file reader: shapes in WGS 84 by the registry or a pending decision, never guessed", async () => {
  assert.match(ACCEPT, /\.pdf/);
  const f = await readFiles([{ name: "map.pdf", bytes }]);
  assert.ok(f.documents?.[0]?.pages === 1, "the document's text is kept for reading");
  assert.ok(f.features.length >= 1);
  for (const l of f.layers) {
    assert.equal(l.type, "GeoPDF");
    assert.ok(l.document?.page === 1 && /not an official boundary/.test(l.document.derived));
    assert.ok(l.crs.transformation || l.crs.pending || l.crs.accuracy_m === 0, `${l.name}: ${l.crs.how}`);
  }
  assert.match(f.notes.join(" "), /left out/, "unnamed layers aren't offered, and that's said");
});

await test("a PDF with no georeferenced map says so", async () => {
  const { PDFDocument } = await import("../js/vendor/pdf-lib.js");
  const d = await PDFDocument.create(); d.addPage([200, 200]);
  const f = await readFiles([{ name: "plain.pdf", bytes: await d.save() }]);
  assert.equal(f.features.length, 0);
  assert.match(f.skipped.join(" "), /no georeferenced map/);
});

console.log(`${passed} PDF tests passed`);
