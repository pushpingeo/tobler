// The map series page (series.html, plan step 2c): every sheet of a run on one page, each an A3 landscape sheet from the
// map engine (js/mapsheet.js) in the run's presentation CRS: on the site, around the site, then one per topic with a
// finding. The sheets show at once without basemaps; the basemaps are then drawn one after another (one MapLibre at a
// time, removed before the next: js/basemapwarp.js), so a phone holds one map's memory, not nine. Prints to one PDF,
// a sheet per page.
import * as turf from "./vendor/turf.js";
import { openRun, pageCode, pageRef } from "./runsource.js";
import { wireActions, paintRunBar } from "./runbar.js";
import { projectorFor, gridUnits } from "./presentation.js";
import { epsgViaWorker } from "./atlasclient.js";
import { planSheet, sheetInputs, sheetSvg, frameBox, seriesSheets } from "./mapsheet.js";
import { drawBasemap, basemapRenderer } from "./basemapwarp.js";

const $ = (id) => document.getElementById(id);
import { BASEMAP, BASEMAP_CREDIT } from "./basemap.js";
const ATTRIBUTION = BASEMAP_CREDIT; // js/basemap.js
const ASSETS = (() => { try { return JSON.parse($("asset-versions")?.textContent || "{}"); } catch { return {}; } })();
const asset = (p) => fetch(ASSETS[p] || p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });
// Inside the workspace's Figures tab the progress line is said under the tab's head (js/ws/tabs.js), not here.
const EMBEDDED = pageRef().embedded;
if (EMBEDDED) $("status").style.display = "none";
const status = (t, error = false) => {
  const s = $("status"); s.textContent = t; s.className = error ? "error" : "";
  if (EMBEDDED) try { window.parent.__toblerTabs?.status?.("figures", t, error); } catch { /* another origin: nothing */ }
};
window.__series = { ready: false, sheets: [] };

$("print").addEventListener("click", () => window.print());
// The georeferenced PDF (V2, 22 Dec): every sheet as a picture on its page, the map frame tied to the ground in the
// run's grid (js/sheetpdf.js). Filled in below once the sheets are drawn; made on the click, one sheet at a time.
let geoPdf = null;
$("geopdf").addEventListener("click", async () => {
  const b = $("geopdf");
  if (!geoPdf || b.disabled) return;
  b.disabled = true;
  try { await geoPdf(); } catch (e) { status(`The georeferenced PDF couldn't be made: ${e.message || e}`, true); window.__series.geopdf = { error: e.message || String(e) }; }
  finally { b.disabled = false; }
});
// The run bar, as on the report and the briefing (Rob, 4 Dec): the same buttons in the same places.
wireActions({ asset, page: window.__series, current: "series" });

try {
  const code = await pageCode();
  if (!code) throw new Error("This page draws an analysis's map series from a link. Open an analysis card in Tobler and choose Map series.");
  const { record, full } = await openRun(code, pageRef());
  window.__series.full = full;
  paintRunBar({ current: "series", record });
  const pc = record.tobler_run.presentation_crs;
  if (!pc?.code) throw new Error("This analysis has no presentation coordinate system (it was made before 28 Nov). Run it again to get one.");
  gridUnits(pc); // a run must record its grid's units before any label is drawn (invariant 11); throws with the reason
  status("Working out the sheets…");
  const grids = await asset("catalogue/grids.json");
  const projector = await projectorFor(pc, { grids, epsg: epsgViaWorker });
  const site = record.features.find((f) => f.properties.role === "site");
  const countries = await asset("data/ref/countries.json").catch(() => null);
  const centre = site ? turf.centroid(site) : null;
  const locator = countries && centre ? countries.features.find((c) => { try { return turf.booleanPointInPolygon(centre, c); } catch { return false; } }) || null : null;
  const printed = new Date().toISOString();
  const list = seriesSheets(record).map((s) => ({ ...s, plan: planSheet(sheetInputs(record, { kind: s.kind, topic: s.topic, locator, printed }), projector) }));

  // Every sheet at once, plain, with a contents line to jump by; then the basemaps, one at a time.
  const nav = $("contents");
  list.forEach((s, i) => {
    const sec = Object.assign(document.createElement("section"), { className: "page", id: `sheet-${i + 1}` });
    s.svg = sheetSvg(s.plan, { basemap: null });
    sec.innerHTML = s.svg;
    sec.querySelector("svg")?.setAttribute("aria-label", s.plan.title);
    $("sheets").append(sec);
    s.el = sec;
    nav.append(Object.assign(document.createElement("a"), { href: `#sheet-${i + 1}`, textContent: s.label }));
    window.__series.sheets.push({ kind: s.kind, topic: s.topic, title: s.plan.title, scale: s.plan.scale, ground: s.plan.ground, basemap: "waiting" });
  });
  // A jump within the page mustn't lose the run in the address: the contents scroll instead.
  nav.addEventListener("click", (e) => { const a = e.target.closest("a"); if (!a) return; e.preventDefault(); document.getElementById(a.getAttribute("href").slice(1))?.scrollIntoView({ behavior: "smooth" }); });
  nav.hidden = false;
  $("print").disabled = false;

  const failed = [];
  // One map engine for every sheet (9 Dec), closed when they're done.
  const renderer = basemapRenderer({ maplibregl: window.maplibregl, style: BASEMAP });
  try { for (let i = 0; i < list.length; i++) {
    const s = list[i];
    status(`Drawing the basemaps in the analysis's grid: ${i + 1} of ${list.length} (${s.label})… The sheets can be printed now, without them.`);
    const bm = await drawBasemap({ maplibregl: window.maplibregl, style: BASEMAP, ground: s.plan.ground, frame: frameBox(s.plan.paper), inverse: projector.inverse, renderer });
    if (bm.error) failed.push(`${s.label} (${bm.error})`);
    s.svg = sheetSvg(s.plan, { basemap: bm.error ? { missing: bm.error } : { href: bm.href, attribution: ATTRIBUTION } });
    s.el.innerHTML = s.svg;
    window.__series.sheets[i].basemap = bm.error ? `failed: ${bm.error}` : "drawn";
    // Let the page breathe before the next.
    await new Promise((r) => setTimeout(r, 0));
  } } finally { renderer.close(); }
  const ready = failed.length ? `${list.length} sheets. The basemap couldn't be drawn for: ${failed.join("; ")}. Those sheets are shown without it.`
    : `${list.length} sheets, ready. Save as PDF prints them on A3 landscape, one to a page; if the print box asks for a paper size, choose A3, landscape.`;
  geoPdf = async () => {
    const run = record.tobler_run;
    status("Making the georeferenced PDF…");
    const [lib, P, { ownGeographic }] = await Promise.all([import("./vendor/pdf-lib.js"), import("./sheetpdf.js"), import("./presentation.js")]);
    const own = await ownGeographic(pc.code, grids);
    const fontCss = await P.fontCssFromPage(document, (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`the font didn't load (${r.status})`); return r.arrayBuffer(); }));
    const pages = [];
    for (let i = 0; i < list.length; i++) {
      status(`Making the georeferenced PDF: sheet ${i + 1} of ${list.length}…`);
      const { jpeg } = await P.rasterise(list[i].svg, { paper: list[i].plan.paper, fontCss });
      pages.push({ jpeg, geo: P.geoOf(list[i].plan, own), title: list[i].plan.title });
      await new Promise((r) => setTimeout(r, 0));
    }
    const bytes = await P.sheetsPdf(pages, { lib, title: `${run.site?.name || "Site"}: map series (${run.id})` });
    const name = `tobler-${run.id}-${String(run.site?.name || "site").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site"}-maps-georeferenced.pdf`;
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    window.__series.geopdf = { name, bytes: bytes.length, pages: pages.length, epsg: own.code, geo: pages.map((p) => p.geo), last: bytes };
    status(`Saved ${name}: ${pages.length} pages, each georeferenced in EPSG:${own.code} (${own.name}). Drag it into QGIS and choose a page. The pictures are positioned; the shapes themselves are in Download data.`);
  };
  $("geopdf").disabled = false;
  status(failed.length ? `${list.length} sheets. The basemap couldn't be drawn for: ${failed.join("; ")}. Those sheets are shown without it.`
    : `${list.length} sheets, ready. Save as PDF prints them on A3 landscape, one to a page; if the print box asks for a paper size, choose A3, landscape.`, failed.length > 0);
} catch (e) {
  status(e.message || String(e), true);
  window.__series.error = e.message || String(e);
  try { paintRunBar({ current: "series", record: null }); } catch { /* the bar is optional here */ }
} finally {
  window.__series.ready = true;
}
