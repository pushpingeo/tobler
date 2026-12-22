// Makes georeferenced PDFs for known frames in each kind of grid Tobler presents in, for scripts/geopdf-check.py to
// read back with GDAL and pyproj (V2, 22 Dec 2026). No browser: the picture is one handed in (--jpeg=), since what's
// checked is where the page says it is, not what it shows.
//   node scripts/geopdf-make.mjs --jpeg=<file.jpg> --out=<dir>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { frameBox, STANDARD_SCALES } from "../js/mapsheet.js";
import { ownGeographic } from "../js/presentation.js";
import { geoOf, sheetsPdf } from "../js/sheetpdf.js";
import * as lib from "../js/vendor/pdf-lib.js";

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const out = arg("out", "/tmp/geopdf");
const jpeg = new Uint8Array(readFileSync(arg("jpeg")));
const grids = JSON.parse(readFileSync(new URL("../catalogue/grids.json", import.meta.url), "utf8"));
const { proj4 } = await import("../js/vendor/fileread.js");

// A frame's centre in each grid (round numbers near real places), and a scale.
export const CASES = [
  { code: 27700, where: "Dava Moor, Highland", centre: [295000, 840000], scale: 25000 },
  { code: 27700, where: "Culham, Oxfordshire", centre: [452000, 195000], scale: 10000 },
  { code: 2157, where: "County Tyrone", centre: [640000, 870000], scale: 50000 },
  { code: 28992, where: "Zuid-Holland", centre: [88000, 455000], scale: 25000 },
  { code: 7855, where: "western Victoria", centre: [640000, 5800000], scale: 100000 },
  { code: 32611, where: "Blythe, California", centre: [720000, 3720000], scale: 250000 },
];
if (!CASES.every((c) => STANDARD_SCALES.includes(c.scale))) throw new Error("a case's scale isn't one the sheets use");

mkdirSync(out, { recursive: true });
const cases = [];
for (const [i, c] of CASES.entries()) {
  const frame = frameBox("A3");
  // As planSheet lays a frame on the ground (js/mapsheet.js): the scale fixes how much ground the frame holds.
  const halfW = frame.w * c.scale / 2000, halfH = frame.h * c.scale / 2000;
  const plan = { paper: "A3", frame, scale: c.scale, ground: { e0: c.centre[0] - halfW, e1: c.centre[0] + halfW, n0: c.centre[1] - halfH, n1: c.centre[1] + halfH }, pc: { code: c.code } };
  const own = await ownGeographic(c.code, grids, proj4);
  const geo = geoOf(plan, own);
  const file = `sheet-${i}-epsg${c.code}.pdf`;
  writeFileSync(join(out, file), await sheetsPdf([{ jpeg, geo, title: c.where }], { lib, title: `Tobler georeferencing check: ${c.where}`, made: new Date("2026-12-22T00:00:00Z") }));
  cases.push({ file, ...c, frame, ground: plan.ground, geo });
}
// A series: every case as a page of one file.
const all = await Promise.all(cases.map(async (c) => ({ jpeg, geo: c.geo, title: c.where })));
writeFileSync(join(out, "series.pdf"), await sheetsPdf(all, { lib, title: "Tobler georeferencing check: series", made: new Date("2026-12-22T00:00:00Z") }));
writeFileSync(join(out, "cases.json"), JSON.stringify(cases, null, 1));
console.log(`${cases.length} sheets and a ${cases.length}-page series in ${out}`);
