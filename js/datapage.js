// The Data page (data.html, 19 Dec; Rob ~09:05: "give Data a page too", so the open-in-new-tab is on all four tabs):
// what a run read, as the Data tab shows it (js/datatables.js, one renderer), on a page of its own, with Download data
// and Save as PDF. Found as the report is (js/runsource.js): the workspace around it, this browser's projects or the
// account by ?place=, else the link alone (then only what the findings cite, and the page says so).
import * as U from "./units.js";
import { openRun, pageCode, pageRef } from "./runsource.js";
import { wireActions } from "./runbar.js";
import { paintViews } from "./runnav.js";
import { canBrief } from "./briefable.js";
import { dataTables } from "./datatables.js";

const $ = (id) => document.getElementById(id);
const store = (k) => { try { return localStorage.getItem(`tobler.${k}`); } catch { return null; } };
U.setUnits(new URLSearchParams(location.search).get("u") || store("units") || "metric");
const ASSETS = (() => { try { return JSON.parse($("asset-versions")?.textContent || "{}"); } catch { return {}; } })();
const asset = (p) => fetch(ASSETS[p] || p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });
const status = (t, error = false) => { const s = $("status"); s.textContent = t; s.className = error ? "error" : ""; s.hidden = !t; };
window.__data = { ready: false };

$("print").addEventListener("click", () => window.print());
wireActions({ asset, page: window.__data, current: "data" });

try {
  const code = await pageCode();
  if (!code) throw new Error("This page shows what an analysis read, from a link. Open an analysis in Tobler and choose Data.");
  const { record, full } = await openRun(code, pageRef());
  window.__data.full = full;
  const r = record.tobler_run;
  document.title = `${r.site?.name || "Site"} · data · Tobler`;
  paintViews($("views"), { current: "data", briefing: canBrief(record), note: $("views-note") });
  status(full ? "" : "Opened from a shared link, so only what the findings cite and what's on the site is to hand. Open the analysis in Tobler, where it was made, for everything it read.");
  $("tables").replaceChildren(...dataTables(record));
  $("print").disabled = false;
  window.__data.rows = document.querySelectorAll(".dt-checks tbody tr").length;
} catch (e) {
  status(e.message || String(e), true);
  window.__data.error = e.message || String(e);
} finally {
  window.__data.ready = true;
}
