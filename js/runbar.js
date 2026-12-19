// The run bar (Rob, 4 Dec: "the buttons jump around"): the same bar on the report and the briefing, in the same order,
// so nothing moves when you switch. Map · Report · Briefing (js/runnav.js), then Map series, Copy link and Download
// data; the report adds Save as PDF at the end. Inside the workspace's tabs, Map series, Copy link and Save as PDF
// aren't shown (U8, U9: Figures is a tab, Share is on the strip, Save as PDF in the tab's head). The markup is in each page (report.html, video.html, the same lines);
// the data pack's dialog is made here, so both pages have the one copy.
import { paintViews } from "./runnav.js";
import { seriesLink } from "./share.js";
import { canBrief } from "./briefing.js";
import { openRun, pageCode, pageRef } from "./runsource.js";
import { copyRunLink, copyText } from "./copylink.js";
import { projectorFor } from "./presentation.js";
import { epsgViaWorker, atlasViaWorker } from "./atlasclient.js";

const $ = (id) => document.getElementById(id);

const DIALOG = `<form method="dialog">
    <h2 id="pack-title">Download data</h2>
    <p>A zip for your own GIS: a GeoPackage of the site, the distance bands and the features found, with the checks, findings and sources as tables and CSVs; a QGIS project; the run record; and a README.</p>
    <p id="pack-partial" class="pack-note" hidden>Opened from a shared link, so only the features the findings cite are to hand. Open the run in Tobler, where it was screened, for everything found.</p>
    <label class="pack-more"><input type="checkbox" id="pack-more"> Also copy layers whose licence isn't confirmed for commercial use. They're marked in the pack; check their terms before any commercial use.</label>
    <p class="pack-small">Otherwise only openly licensed layers are copied; the rest are listed with their service address.</p>
    <p id="pack-status" class="pack-status" role="status"></p>
    <div class="pack-buttons"><button type="submit" value="cancel" id="pack-cancel">Close</button><button type="button" class="primary" id="pack-go"><span class="ic ic-download" aria-hidden="true"></span> Download zip</button></div>
  </form>`;

// Copy link and Download data work before the run is read (and if it can't be), as they always have on the report.
// asset(path): the page's own fetch of a stamped file. page: the page's test hook (window.__report or __video).
export function wireActions({ asset, page = {}, current }) {
  // The views first, before the run is read, so the bar has its final shape from the start.
  paintViews($("views"), { current, briefing: "pending", note: $("views-note") });
  // Inside the workspace's tabs (U8, U9; Rob, 19 Dec): Figures is a tab and Share is on the tab strip, so Map series
  // and Copy link leave the bar; the Figures tab keeps only Save as PDF (the Data tab downloads the data). The
  // brand goes, as on the report and the briefing (their CSS does it there; the series page has its own CSS).
  if (pageRef().embedded) {
    // Save as PDF and Download data are in the tab's head too (Rob, 19 Dec); the head presses this page's own, hidden,
    // print button. So the bar inside a tab is always left empty, and goes.
    for (const id of ["series", "copy", "print", "data"]) $(id)?.setAttribute("hidden", ""); // all in the tab's head now (Rob, 19 Dec ~09:05)
    document.querySelector(".bar .brand")?.setAttribute("hidden", "");
    // A bar left with nothing in it goes (the figures' inside the tab).
    const bar = document.querySelector(".bar");
    if (bar && ![...bar.querySelectorAll(".bar-actions > button, .bar-actions > a")].some((b) => !b.hidden)) { bar.hidden = true; bar.style.display = "none"; } // the pages' CSS shows .bar as flex
    document.documentElement.classList.add("embed");
  }
  if (!$("pack")) {
    const d = Object.assign(document.createElement("dialog"), { id: "pack", className: "pack screen-only", innerHTML: DIALOG });
    d.setAttribute("aria-labelledby", "pack-title");
    document.body.append(d);
  }
  $("copy").addEventListener("click", async () => {
    // The shared link is the run itself; ?p (this browser's project) means nothing to anyone else, so it's left off.
    // On tobler-web the run is stored and the short link copied (js/copylink.js, B5); a page opened from a short link
    // copies its own address.
    const u = new URL(location.href); for (const k of ["p", "place", "embed"]) u.searchParams.delete(k);
    const code = location.hash.replace(/^#/, "");
    const r = code ? await copyRunLink(u.href, code) : { how: await copyText(u.href), link: u.href, stored: false };
    // Copy from the address bar must give the same link: show the short one there, keeping ?p for this browser.
    if (r.stored && r.how === "shown") { const v = new URL(r.link); const q = new URLSearchParams(location.search); for (const k of ["p", "place"]) if (q.get(k)) v.searchParams.set(k, q.get(k)); if (!pageRef().embedded) history.replaceState(null, "", v.href); }
    page.copied = r;
    const label = $("copy").querySelector(".label");
    label.textContent = r.how === "copied" ? (r.why === "secured" ? "Long link copied" : "Link copied") : "Copy from the address bar";
    $("copy").title = r.stored ? "A short link: the run is kept on Tobler's server for 90 days" : r.why === "secured" ? "Runs with a secured service's data aren't stored: the link holds the run itself" : "The link holds the run itself";
    $("copy").classList.remove("icon-only"); // the result shows in words, even on a phone
    setTimeout(() => { label.textContent = "Copy link"; $("copy").classList.add("icon-only"); }, 2500);
  });

  // Download data (step 2e): the data pack, built here in the browser (js/datapack.js) and saved as one zip. Opened from
  // Tobler (?p) it's the whole run from this browser's project; from a shared link alone, only what the findings cite,
  // and the pack says so. The publishers' service addresses come from the atlas (get_dataset); the QGIS project's
  // coordinate system is the run's presentation CRS, through its own projector.
  $("data").addEventListener("click", async () => {
    try {
      const { full } = await openRun(await pageCode(), pageRef());
      $("pack-partial").hidden = full;
    } catch { /* the panel still opens; the build says what went wrong */ }
    $("pack-status").textContent = "";
    $("pack").showModal();
  });
  $("pack-go").addEventListener("click", async () => {
    const status = (t) => { $("pack-status").textContent = t; };
    $("pack-go").disabled = true;
    try {
      status("Reading the run…");
      const { record, full } = await openRun(await pageCode(), pageRef());
      page.pack = await savePack(record, { full, more: $("pack-more").checked, asset, status });
    } catch (e) {
      page.packError = e.message || String(e);
      status(`The pack couldn't be made: ${e.message || e}`);
    } finally { $("pack-go").disabled = false; }
  });
}

// The data pack for a run, built in the browser (js/datapack.js) and saved as one zip: the report's and the briefing's
// Download data, and the workspace's Data tab. asset(path): the page's fetch of a stamped JSON file; status(text): what
// it's doing, for the person. → the pack's summary, with its size and file name.
export async function savePack(record, { full = false, more = false, asset, status = () => {} }) {
  const r = record.tobler_run;
  const [{ initSqlJs, zipSync, strToU8 }, D, grids] = await Promise.all([import("./vendor/datapack.js"), import("./datapack.js"), asset("catalogue/grids.json")]);
  status("Looking up the publishers' services…");
  const services = await D.lookUpServices(D.sourcesOfRun(record), atlasViaWorker, { layers: r.layers || null });
  let projector = null, why = "";
  if (r.presentation_crs?.code) {
    const late = new Promise((_, no) => setTimeout(() => no(new Error("the coordinate registry didn't answer in time")), 15000));
    try { projector = await Promise.race([projectorFor(r.presentation_crs, { grids, epsg: epsgViaWorker }), late]); } catch (e) { why = e.message || String(e); }
  } else why = "this run was made before runs recorded a coordinate system";
  status("Writing the GeoPackage…");
  const SQL = await initSqlJs({ locateFile: () => new URL("./vendor/sql-wasm.wasm", import.meta.url).href });
  const pack = D.buildPack(record, { full, SQL, projector, why_no_projector: why, grids, services, more });
  const zip = zipSync(Object.fromEntries(Object.entries(pack.files).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])), { level: 6 });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  a.download = `${pack.name}.zip`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  const kb = Math.max(1, Math.round(zip.length / 1024));
  status(`Saved ${a.download} (${kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`}): ${pack.summary.copied} feature${pack.summary.copied === 1 ? "" : "s"} copied${pack.summary.notCopied ? `, ${pack.summary.notCopied} as links only` : ""}.${full ? "" : " Partial: from a shared link."}`);
  return { ...pack.summary, bytes: zip.length, name: a.download };
}

// The views and Map series, once the run is read. On the series page (4 Dec) Map series is shown as the page you're on. Map series only for screens that recorded a presentation CRS (not an
// area budget); Briefing only where the run has one. record: null when the run couldn't be read.
let painted = false;
export function paintRunBar({ current, record, briefing }) {
  // A later error on the page doesn't undo a bar already painted from the run (the series' catch, 4 Dec).
  if (!record && painted) return;
  if (record) painted = true;
  const tr = record?.tobler_run;
  paintViews($("views"), { current, briefing: briefing ?? (tr ? canBrief(record) : false), note: $("views-note") });
  const series = $("series");
  series.classList.remove("pending");
  if (pageRef().embedded) { series.hidden = true; return; } // Figures is the workspace's tab (U8)
  if (current === "series") { series.hidden = false; series.setAttribute("aria-current", "page"); series.disabled = true; return; } // the page you're on
  if (tr?.presentation_crs?.code && tr.kind !== "budget") {
    if (!series.dataset.wired) { series.dataset.wired = "1"; series.addEventListener("click", () => { if (pageRef().embedded) window.open(seriesLink(location.href), "_blank"); else location.href = seriesLink(location.href); }); }
    series.hidden = false;
  } else series.hidden = true;
}
