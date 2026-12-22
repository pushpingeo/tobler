// The map sheets as files in the data pack (Rob, 22 Dec 2026): each sheet of a run's figures as a georeferenced PDF of
// its own, named by its map, so a GIS lists them by name. One PDF of many pages can't: GDAL, and so QGIS, calls each
// page "Page 3 of <file>" whatever the PDF says. Drawn on Download data (js/runbar.js savePack), at a desk only.
//   planSeries(…) → the figures' sheets, planned in the run's grid (the Figures page draws the same list).
//   mapPdfs(…)    → { files: [{ file, title, scale, bytes }], plain: [titles drawn without a basemap], epsg, name }.
// The sheets are pictures (js/sheetpdf.js); the shapes themselves are in the pack's GeoPackage. Until one PDF is both
// sharp and georeferenced, Save as PDF is the one to read and print.
import * as turf from "./vendor/turf.js";
import { ownGeographic } from "./presentation.js";
import { planSheet, sheetInputs, sheetSvg, frameBox, seriesSheets } from "./mapsheet.js";
import { drawBasemap, basemapRenderer } from "./basemapwarp.js";
import { BASEMAP, BASEMAP_CREDIT } from "./basemap.js";
import { fontCssFromPage, geoOf, rasterise, sheetsPdf } from "./sheetpdf.js";

/** Whether a run has figures at all (as js/tabrules.js shows the tab). */
export const hasFigures = (record) => { const r = record?.tobler_run; return !!r?.presentation_crs?.code && r.kind !== "budget"; };

// asset(path): the page's fetch of a stamped JSON file.
export async function planSeries(record, { projector, asset, printed = new Date().toISOString() }) {
  const site = record.features.find((f) => f.properties.role === "site");
  const countries = await asset("data/ref/countries.json").catch(() => null);
  const centre = site ? turf.centroid(site) : null;
  const locator = countries && centre ? countries.features.find((c) => { try { return turf.booleanPointInPolygon(centre, c); } catch { return false; } }) || null : null;
  return seriesSheets(record).map((s) => ({ ...s, plan: planSheet(sheetInputs(record, { kind: s.kind, topic: s.topic, locator, printed }), projector) }));
}

const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** A map's file name: its place in the series and its map first, since a GIS's layer list cuts long names at the end. */
export function mapFileName(i, count, label, r) {
  const n = String(i + 1).padStart(String(count).length, "0");
  return `${n}-${slug(label) || "map"}-${slug(r.id)}-${slug(r.site?.name).slice(0, 40) || "site"}.pdf`;
}

// The map engine is on the workspace, report, briefing and figures pages; the Data page fetches it the first time.
async function mapEngine(doc) {
  if (window.maplibregl) return window.maplibregl;
  await new Promise((ok, no) => {
    const s = Object.assign(doc.createElement("script"), { src: "js/vendor/maplibre-gl.js", onload: ok, onerror: () => no(new Error("the map library didn't load")) });
    doc.head.append(s);
  });
  return window.maplibregl;
}

export async function mapPdfs(record, { projector, grids, asset, status = () => {}, doc = document }) {
  const r = record.tobler_run;
  const list = await planSeries(record, { projector, asset });
  const [lib, own, fontCss, maplibregl] = await Promise.all([import("./vendor/pdf-lib.js"), ownGeographic(r.presentation_crs.code, grids),
    fontCssFromPage(doc, (u) => fetch(u).then((x) => { if (!x.ok) throw new Error(`the font didn't load (${x.status})`); return x.arrayBuffer(); })), mapEngine(doc)]);
  const files = [], plain = [];
  const renderer = basemapRenderer({ maplibregl, style: BASEMAP, doc });
  let gaveUp = null; // a basemap that failed once isn't waited for again: each wait can be 30 s, and the pack matters more
  try {
    for (const [i, s] of list.entries()) {
      status(`Drawing the maps: ${i + 1} of ${list.length} (${s.label})…`);
      const bm = gaveUp ? { error: gaveUp } : await drawBasemap({ maplibregl, style: BASEMAP, ground: s.plan.ground, frame: frameBox(s.plan.paper), inverse: projector.inverse, renderer });
      if (bm.error) { gaveUp = bm.error; plain.push(s.label); }
      const svg = sheetSvg(s.plan, { basemap: bm.error ? { missing: bm.error } : { href: bm.href, attribution: BASEMAP_CREDIT } });
      const { jpeg } = await rasterise(svg, { paper: s.plan.paper, fontCss, doc });
      const bytes = await sheetsPdf([{ jpeg, geo: geoOf(s.plan, own), title: s.plan.title }], { lib, title: s.plan.title });
      files.push({ file: mapFileName(i, list.length, s.label, r), title: s.label, scale: s.plan.scale, bytes });
      await new Promise((ok) => setTimeout(ok, 0));
    }
  } finally { renderer.close(); }
  return { files, plain, epsg: own.code, name: own.name };
}
