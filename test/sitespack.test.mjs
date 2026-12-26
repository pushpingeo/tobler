// A project's sites as a download (js/sitespack.js, 26 Dec): every site and kind of shape in its layer, the whole outline,
// notes and links, sizes measured as everywhere else, provenance, and nothing claimed that isn't known.
// With --write=<folder> it also writes the pack out, to open in a GIS (scripts/qgis-pack-check.py).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { buildSitesPack, siteRow, SITE_FIELDS } from "../js/sitespack.js";
import * as M from "../js/measure.js";

const SQL = await createRequire(import.meta.url)("sql.js")();
const grids = JSON.parse(readFileSync(new URL("../catalogue/grids.json", import.meta.url), "utf8"));
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log("ok", name); };
const now = "2026-12-26T09:00:00.000Z", LINK = "https://www.energyconsents.scot/ApplicationDetails.aspx?cr=ECU00004736&T=1";
const ring = (x, y, d = 0.01) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]];
const poly = (x, y, d) => ({ type: "Polygon", coordinates: [ring(x, y, d)] });
const site = (id, name, geometry, x = {}) => ({ id, name, feature: { type: "Feature", properties: {}, geometry }, status: "accepted", origin: { method: "drawn", at: now }, edits: [], ...x });
const SITES = [
  site("s1", "Glentarken", poly(-4.05, 56.39, 0.03), { extraParts: [poly(-4.0, 56.39)], note: { text: "ECU00004736, doc 0201\nRed line, \"rev B\" <2>", link: LINK }, edits: [{ change: "renamed from Area 1 to Glentarken (by you)" }],
    origin: { method: "file", at: now, file: "site plan.pdf", features: [{ label: "Boundary" }], crs: { how: "placed by matching the figure to OpenStreetMap's roads and water, good to about 9 m (WGS 84)", accuracy_m: 9 }, document: { file: "site plan.pdf", page: 3, accuracy_m: 9, derived: "traced from the figure, not an official boundary" },
      figure: { matched_to: { name: "OpenStreetMap", licence: "ODbL 1.0" }, accepted_by_the_person: { outline: ["12% of the line isn't in this outline"] } } } }),
  site("s2", "Drawn by hand", poly(-3.6, 55.97)),
  site("s3", "Somewhere near Kelso", poly(-2.43, 55.6), { status: "proposed", origin: { method: "words", at: now, role: "search_area", role_why: "built from clues round Kelso", steps: ["a 1 km square"], anchor: { name: "Kelso", source: { publisher: "A council", title: "Wards", licence: "", url: "https://example.org" } } } }),
  site("s4", "Cable", { type: "LineString", coordinates: [[-3.6, 55.9], [-3.5, 55.92]] }),
  site("s5", "Mast", { type: "Point", coordinates: [-3.55, 55.95] }),
];
const pack = buildSitesPack(SITES, { SQL, project: "ECU sites", archived: 2, grids, now });
const file = (end) => pack.files[Object.keys(pack.files).find((k) => k.endsWith(end))];
const db = new SQL.Database(file(".gpkg"));
const rows = (q) => { const r = db.exec(q)[0]; return r ? r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]))) : []; };

await test("one folder: the GeoPackage, the QGIS project, the CSV and the README", () => {
  assert.equal(pack.name, "tobler-ecu-sites");
  assert.deepEqual(Object.keys(pack.files).map((k) => k.split("/")[1]).sort(), ["README.txt", "ecu-sites.csv", "ecu-sites.gpkg", "ecu-sites.qgs"]);
});
await test("each kind of shape has its layer, with every site in one; the whole outline is kept and measured", () => {
  assert.deepEqual(rows("SELECT table_name, srs_id FROM gpkg_contents WHERE data_type='features'").map((r) => `${r.table_name}:${r.srs_id}`), ["sites:4326", "site_lines:4326", "site_points:4326"]);
  const [a] = rows("SELECT * FROM sites WHERE name='Glentarken'");
  const whole = M.areaKm2(poly(-4.05, 56.39, 0.03)) + M.areaKm2(poly(-4.0, 56.39));
  assert.ok(Math.abs(a.area_ha - whole * 100) < 0.001, `${a.area_ha} ha against ${whole * 100}`);
  assert.deepEqual([a.note, a.link, a.project, a.status, a.accuracy_m], [SITES[0].note.text, LINK, "ECU sites", "accepted", 9]);
  assert.ok(a.perimeter_m > 0 && a.length_m === null);
  assert.ok(rows("SELECT * FROM site_lines")[0].length_m > 6000); assert.equal(rows("SELECT * FROM site_points")[0].centre_lat, 55.95);
});
await test("what isn't known isn't claimed: no accuracy for a hand-drawn site, a licence not stated says so, cautions are said", () => {
  const by = Object.fromEntries(SITES.map((s) => [s.id, siteRow(s).props]));
  assert.equal(by.s2.accuracy_m, null); assert.equal(by.s2.caution, ""); assert.equal(by.s2.how_made, "Drawn on the map");
  assert.equal(by.s3.source_licence, "not stated"); assert.equal(by.s3.status, "suggested"); assert.match(by.s3.caution, /not accepted yet; A search area/);
  assert.equal(by.s1.how_made, "Traced from a map figure"); assert.match(by.s1.made_from, /site plan\.pdf, page 3/); assert.match(by.s1.caution, /not an official boundary.*12% of the line/);
});
await test("a service's address isn't given out beyond its name when it's a secured one kept without it", () => {
  const p = siteRow(site("s6", "Block", poly(1, 52), { origin: { method: "service", service: { layer: "Blocks", secured: true } } })).props;
  assert.equal(p.made_from, "Blocks"); assert.equal(p.source_licence, "not stated"); assert.equal(p.how_made, "From a map service");
});
await test("the CSV has every column and site; the README lists every column, the cautions, the archived ones and the credit", () => {
  const c = file(".csv"); assert.ok(c.startsWith("\ufeffname,note,link,")); for (const s of SITES) assert.ok(c.includes(s.name));
  const r = file("README.txt");
  for (const [k] of SITE_FIELDS) assert.ok(r.includes(`- ${k}: `), k);
  assert.match(r, /5 sites, as they were/); assert.match(r, /2 archived sites left out/); assert.match(r, /- Glentarken: /); assert.match(r, /© OpenStreetMap contributors/);
});
await test("the QGIS project opens in WGS 84, labelled, and measures on the ellipsoid", () => {
  const q = file(".qgs");
  assert.match(q, /<projectCrs>[\s\S]*?<authid>EPSG:4326<\/authid>/); assert.match(q, /<Ellipsoid type="QString">EPSG:7030/);
  assert.equal((q.match(/labelsEnabled="1"/g) || []).length, 3); assert.ok(!/undefined|NaN/.test(q));
});
await test("a project with one point still opens somewhere sensible", () => {
  const q = Object.entries(buildSitesPack([SITES[4]], { SQL, grids, now }).files).find(([k]) => k.endsWith(".qgs"))[1];
  const [x0, x1] = [/<xmin>([^<]+)/, /<xmax>([^<]+)/].map((r) => +r.exec(q)[1]); assert.ok(x1 - x0 > 0.003);
});
const to = process.argv.find((a) => a.startsWith("--write="))?.slice(8);
if (to) for (const [k, v] of Object.entries(pack.files)) { const p = join(to, k); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, v); }
console.log(`${n} passed`);
