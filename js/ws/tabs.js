// The tabs beside the map (the shell, step 1; Rob, 18 Dec ~14:21; claude/place-model-design-2026-12-17.md, section 6):
// Map | Report | Briefing | Data | Answers, each shown once it has something (js/tabrules.js decides which, and for
// which run). The map stays loaded under the other views, so going back to it is instant.
//   - Report: the run's report page inside the workspace (report.html?embed=1). The page asks the workspace for the
//     run's full record (window.__toblerRunFor, js/runsource.js), so it shows everything found, signed in or out.
//   - Briefing: the run's briefing page inside the workspace (video.html?embed=1; Rob, 18 Dec ~16:13: a new browser tab
//     was "a very ugly user experience"). Like the report, it reads the whole record from the workspace. Its voice uses
//     threads only where the workspace is cross-origin isolated (see web/_headers); otherwise one thread, as Safari
//     always does. Leaving the tab pauses it.
//   - Data: what the run read, drawn here (js/ws/datatab.js), with the data pack's download.
//   - Figures: the run's map sheets inside the workspace (series.html?embed=1; U8, Rob 19 Dec: was the Map series
//     button on the report's bar), read from the workspace like the report.
// Share (U9, Rob 19 Dec, mock-up B): one action, a pill of its own beside the strip (a round button on a phone), for the
// screen on show: today's Copy link (a short link where the run can be stored), then the system share sheet where the
// browser has one. It shares the page of the tab that's open (the report from Map and Data).
//   - Answers: pinned answers. None can be pinned until ad-hoc questions exist, so it isn't shown (Rob, 18 Dec).
// On a phone the tabs sit across the top of the screen; a view fills the screen above the chat, which drops to its
// lowest height (the text box still showing) and can be raised over the view as over the map.
// Out of date (js/outofdate.js, as the run card says it): a strip at the top of the Report and Data views, with the
// re-run. The report's own note says the same in print.
import { runKey, siblingKey } from "../runkey.js";
import { analysisName, analysisRef } from "../runname.js";
import { W, $, runs, places, onRepaint } from "./state.js";
import { currentSite } from "./places.js";
import { TABS, tabsFor, runForTabs, runsOfPlace, viewKey } from "../tabrules.js";
import { sameRun } from "../runsource.js";
import { outOfDateText } from "../outofdate.js";
import * as U from "../units.js";
import { setSheet } from "./sheet.js";
import { showRunOnMap, chooseRun } from "./map.js";
import { el, note } from "./chat.js";
import { openHeld, revealRunCard, shareRunLink } from "./runcard.js";
import { runPageUrl } from "../runnav.js";
import { onPhone } from "./device.js";
import { isAway } from "./accountsync.js";

const phone = () => innerWidth <= 720;
const T = { current: "map", shown: null, dataKey: "", headKey: "", keys: {}, frameRun: {} };
let strip, list, shareBtn, view, head, dataBox;
// A line under the head for what a tab's action or page is doing (a download, the figures' basemaps), styled like the
// out-of-date line; role=status, so it's read out. Kept across repaints of the head; cleared when the tab changes.
// It has a small cross (Rob, 21 Dec): once read, a note like "10 sheets, ready…" needn't stay. A new message shows again.
let statusLine, statusText; // made in initTabs (invariant 16)
function say(text, error = false) { if (!statusLine) return; statusText.textContent = text || ""; statusLine.hidden = !text; statusLine.classList.toggle("error", !!error); }
// The tabs that show a page of the run in a frame: which page, and the frame (made in initTabs).
const FRAMES = { report: { page: "report", title: "The analysis report", cls: "tv-report" }, briefing: { page: "video", title: "The analysis briefing", cls: "tv-briefing" }, figures: { page: "series", title: "The analysis map figures", cls: "tv-figures" } };
const pageOf = (tab) => FRAMES[tab]?.page || (tab === "data" ? "data" : "report");

// The run's pages, by place (js/runnav.js): embed for the Report and Briefing tabs, without it for a page of its own.
async function pageUrl(entry, { embed = false, page = "report" } = {}) {
  const s = entry.shareReady || await entry.share;
  return runPageUrl(s.code, { page, embed, units: U.getUnits(), place: entry.record.tobler_run.place_id });
}

// The site in focus (the one the chat is about: a new site, or the card last chosen) and the run on the map. A re-run
// still being judged (W.interim) is passed in so its site's last screen stays in the tabs meanwhile.
function entryNow() {
  const entries = [...runs.values()];
  if (W.interim?.record && !runs.has(runKey(W.interim.record))) entries.push(W.interim);
  return runForTabs(entries, W.shownRun, currentSite()?.id ?? null);
}

// Which tabs are drawn, which is chosen, and what the open view shows. Called whenever the run on the map, a run's
// record or its out-of-date state changes (map.js, runcard.js), and on a units switch.
export function paintTabs() {
  if (!strip) return;
  const entry = entryNow();
  const has = tabsFor(entry?.record);
  const visible = TABS.filter((t) => has[t.id]);
  strip.hidden = visible.length < 2;
  shareBtn.hidden = !entry;
  if (entry) shareBtn.title = `Share ${analysisRef(entry.record.tobler_run)} of ${entry.record.tobler_run.site?.name || "the site"}: copies a link`;
  document.body.classList.toggle("has-tabs", !strip.hidden);
  for (const b of strip.querySelectorAll("[data-tab]")) {
    b.hidden = !has[b.dataset.tab];
    const on = b.dataset.tab === T.current;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  // A view that has nothing left to show goes back to the map, and says why once.
  if (T.current !== "map" && !has[T.current]) {
    const was = TABS.find((t) => t.id === T.current)?.label;
    choose("map");
    const site = currentSite();
    note(`${was} closed: ${entry ? "this analysis has none" : site && ![...runs.values()].some((e) => e.record.tobler_run.place_id === site.id) ? `${site.name} hasn't been screened yet` : site ? `choose an analysis of ${site.name} to see its ${was.toLowerCase()}` : "there's no analysis to show any more"}.`);
    return;
  }
  T.shown = entry ? runKey(entry.record) : null;
  unloadStale(entry);
  if (T.current !== "map") paintView(entry);
}

function paintHead(entry) {
  const r = entry.record.tobler_run;
  const key = `${T.current}|${viewKey(entry)}|${runsOfPlace([...runs.values()], entry).map((e) => e.record.tobler_run.id).join(",")}|${U.getUnits()}`;
  if (key === T.headKey) return;
  T.headKey = key;
  const row = el("div", null, "tv-row");
  const same = runsOfPlace([...runs.values()], entry);
  if (same.length > 1) {
    const pick = el("select", null, "tv-pick");
    pick.setAttribute("aria-label", "Which analysis of this site");
    for (const e of same) {
      const x = e.record.tobler_run;
      const o = el("option", `${analysisRef(x)} · ${new Date(x.finished_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}${x.replaced_by ? " (replaced)" : ""}`);
      o.value = runKey(e.record); o.selected = e === entry;
      pick.append(o);
    }
    pick.addEventListener("change", () => showRunFor(pick.value));
    row.append(pick);
  } else row.append(el("p", `${analysisRef(r)} · ${r.site?.name || "site"}`, "tv-title"));
  // The view's head, the same in all four tabs (Rob, 19 Dec ~09:05): left the run and site (or the picker); right, in
  // this order, [Download data] (Report, Data) [Save as PDF] (Report, Data, Figures) [open in new tab] (all four). A tab
  // without an action has nothing in its slot, so the last never moves. The pages inside keep their own buttons only
  // when opened on their own. On a phone the two buttons are icons and the new-tab link isn't shown (css).
  const tab = T.current;
  const acts = el("span", null, "tv-acts");
  const button = (op, icon, words, title, act) => {
    const b = el("button", null, "chip tv-act"); b.type = "button"; b.dataset.op = op; b.title = title; b.setAttribute("aria-label", words);
    b.append(el("span", null, `ic ${icon}`), el("span", words, "tv-words"));
    b.addEventListener("click", act);
    return b;
  };
  if (tab === "report" || tab === "data") {
    // The data pack, built here from the whole record, as the Data tab always has (the report's own dialog, with its
    // licence option, stays on the report opened on its own).
    acts.append(button("tab-download", "ic-download", "Download data", "A zip for your own GIS: a GeoPackage, the tables as CSVs, a QGIS project and the maps as georeferenced PDFs", async (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      try { const got = await (await import("./datatab.js")).downloadData(entry.record, (t) => say(t)); dataBox.dataset.pack = got.name; }
      catch (e) { say(`The pack couldn't be made: ${e.message || e}`, true); }
      finally { b.disabled = false; }
    }));
  }
  if (tab === "report" || tab === "data" || tab === "figures") {
    acts.append(button("tab-pdf", "ic-print", "Save as PDF", tab === "data" ? "Print the tables, or save them as a PDF" : `Print the ${tab}, or save ${tab === "figures" ? "them" : "it"} as a PDF`, () => {
      // Data: the browser's print with only the tables on the page (css/workspace.css body.print-data), set in the click.
      if (tab === "data") { document.body.classList.add("print-data"); addEventListener("afterprint", () => document.body.classList.remove("print-data"), { once: true }); print(); return; }
      // The page's own print (the report waits for its maps first), its button hidden inside the tab.
      try {
        const own = FRAMES[tab].el.contentDocument?.getElementById("print");
        if (!own) throw new Error("the page isn't ready yet");
        if (own.disabled) { say(`The ${tab} ${tab === "figures" ? "are" : "is"} still being drawn: Save as PDF in a moment.`); return; }
        own.click();
      } catch (e) { say(`The ${tab} couldn't be printed here: ${e.message}. Open it in a new tab to print it.`, true); }
    }));
  }
  // Open in new tab: a real link, its address filled in once the run's code is ready (a click before then opens it).
  const open = el("a", null, "tv-open");
  open.target = "_blank"; open.rel = "noopener"; open.href = "#"; open.title = "Open in new tab";
  open.setAttribute("aria-label", `Open the ${tab === "data" ? "data" : tab} in a new tab`);
  open.append(el("span", null, "ic ic-external"), el("span", "(opens in new tab)", "sr"));
  const page = pageOf(tab);
  pageUrl(entry, { page }).then((u) => { open.href = u; open.dataset.ready = "1"; }).catch(() => {});
  open.addEventListener("click", async (ev) => {
    if (open.dataset.ready) return; // the browser opens it
    ev.preventDefault();
    const w = window.open("about:blank", "_blank"); // opened inside the click, so it isn't blocked
    try { const u = await pageUrl(entry, { page }); if (w) w.location.href = u; else location.assign(u); } catch (e) { w?.close(); note(`The ${tab} couldn't be opened: ${e.message}`); }
  });
  acts.append(open);
  row.append(acts);
  const parts = [row];
  // Out of date: the card's own words and its re-run (the card's button does the work, so there's one re-run).
  if (entry.change || r.replaced_by) {
    const od = el("p", null, "tv-outdated");
    od.setAttribute("role", "status");
    od.append(el("span", U.localise(outOfDateText(entry.change, { replacedBy: r.replaced_by, what: analysisName(r) }))));
    if (r.replaced_by && runs.has(siblingKey(entry.record, r.replaced_by))) {
      const go = el("button", `Show ${analysisRef({ what: analysisName(r), id: r.replaced_by })}`, "chip"); go.type = "button";
      go.addEventListener("click", () => showRunFor(siblingKey(entry.record, r.replaced_by)));
      od.append(go);
    } else if (!entry.change?.deleted) {
      const again = el("button", "Re-run on the edited site", "chip primary"); again.type = "button"; again.dataset.op = "tab-rerun";
      again.addEventListener("click", () => { entry.card.querySelector('[data-op="rerun"]')?.click(); choose("map"); });
      od.append(again);
    }
    parts.push(od);
  }
  head.replaceChildren(...parts, statusLine);
}

// A hidden tab's page that shows another analysis is unloaded (the health review, 19 Dec): a report, briefing or
// figures page holds its whole record and maps, and there's no reason to keep one for a run that's no longer shown.
// A page for the run on show stays loaded, so switching back to its tab is instant (not on a phone: choose, below).
function unloadStale(entry) {
  const now = entry ? runKey(entry.record) : null;
  for (const [id, F] of Object.entries(FRAMES)) {
    if (id === T.current || !T.keys[id] || T.frameRun[id] === now) continue;
    unload(id);
  }
}
// The frame is swapped for a new one, not sent to a blank page: every page a frame goes on to is a step in the browser's Back,
// and a phone's Back went through each tab ever opened before it left Tobler (27 Dec). A new frame's first page isn't one.
function unload(id) {
  const F = FRAMES[id];
  T.keys[id] = ""; T.frameRun[id] = null;
  const fresh = newFrame(F);
  F.el.replaceWith(fresh);
  F.el = fresh;
}
const newFrame = (F) => Object.assign(document.createElement("iframe"), { className: F.cls, title: F.title, hidden: true });

// The site's kept layers are drawn above the Data tab's tables (js/ws/datatab.js), so a change to them redraws a view.
const keptKey = (entry) => (places.get(entry.record.tobler_run.place_id)?.layers || []).map((l) => `${l.atlas_id}${l.removed_at ? "-" : ""}`).join(",");

async function paintView(entry) {
  view.dataset.view = T.current;
  paintHead(entry);
  for (const [id, F] of Object.entries(FRAMES)) F.el.hidden = T.current !== id;
  dataBox.hidden = T.current !== "data";
  if (FRAMES[T.current]) {
    const tab = T.current;
    const key = `${viewKey(entry)}|${U.getUnits()}|${keptKey(entry)}`;
    if (key === T.keys[tab]) return;
    T.keys[tab] = key;
    T.frameRun[tab] = runKey(entry.record);
    try {
      const url = await pageUrl(entry, { embed: true, page: FRAMES[tab].page });
      if (T.keys[tab] !== key) return; // left, or another analysis asked for, while its link was being made
      const was = FRAMES[tab].el.getAttribute("src") || "";
      // Another page in it: a new frame, for the browser's Back (unload, above).
      if (was && was.split("#")[0] !== url.split("#")[0]) { unload(tab); T.keys[tab] = key; T.frameRun[tab] = runKey(entry.record); FRAMES[tab].el.hidden = false; }
      const f = FRAMES[tab].el;
      f.src = url;
      // Only the # part changed (the same run, re-assessed or now out of date): that alone doesn't reload a page.
      if (was && was.split("#")[0] === url.split("#")[0]) f.contentWindow?.location.reload();
    }
    catch (e) { T.keys[tab] = ""; dataBox.hidden = false; dataBox.replaceChildren(el("p", `The ${tab} couldn't be made: ${e.message}`, "tv-error")); }
  } else {
    const key = `${viewKey(entry)}|${U.getUnits()}|${keptKey(entry)}`;
    if (key === T.dataKey) return;
    T.dataKey = key;
    // Loaded the first time the tab opens: the tables and the pack's code stay out of the page's first load (phones).
    try { (await import("./datatab.js")).paintData(dataBox, entry); }
    catch (e) { T.dataKey = ""; dataBox.replaceChildren(el("p", `The data couldn't be shown: ${e.message}`, "tv-error")); }
  }
}

// Put a run on the map (the views follow the run on the map), without moving to the Map tab.
function showRunFor(key) {
  const e = runs.get(key);
  if (!e) return;
  // The tabs follow by themselves (ws/state.js): showRunOnMap asks for the repaint, and a held screen is shown the
  // same way once its full record has come (openHeld, ws/runcard.js).
  if (!e.card) { openHeld(e).then(() => { if (W.shownRun === key) revealRunCard(key); }); return; } // held (slim-first): its full record first
  showRunOnMap(e.record);
  revealRunCard(key); // the conversation follows the picker too (Rob, 22 Dec)
}

function choose(id) {
  const from = T.current;
  // A briefing left playing behind another view would go on talking: leaving its tab pauses it.
  if (from === "briefing" && id !== "briefing") { try { FRAMES.briefing.el.contentWindow?.__video?.pause?.(); } catch { /* not loaded */ } }
  // On a phone a page is let go as soon as its tab is left (Rob, 26 Dec, H36): each is a second page with its own map, and
  // three of them held more than the sites did. Coming back draws it again. On a desktop it stays, and is there at once.
  if (from !== id && FRAMES[from] && T.keys[from] && onPhone()) unload(from);
  T.current = id;
  if (from !== id) say("");
  document.body.classList.toggle("tab-open", id !== "map");
  view.hidden = id === "map";
  // On a phone the chat drops to its lowest while a view is open (the box still shows), and comes back to the height
  // it had when the person goes back to the map.
  if (phone()) {
    const panel = $("panel");
    if (from === "map" && id !== "map") { T.sheet = { open: !panel.classList.contains("collapsed"), tall: panel.classList.contains("tall") }; setSheet(false); }
    else if (id === "map" && from !== "map" && T.sheet) { setSheet(T.sheet.open, { tall: T.sheet.tall }); T.sheet = null; }
  }
  paintTabs(); // by hand: which tab is open is T's, not W's, so nothing the repaint follows has changed
}

// Share (U9): the screen on show, as the page of the open tab (the report from Map and Data). Copy link's own way
// (js/copylink.js, called straight from the click so the clipboard isn't refused), then the system share sheet where
// the browser has one; closing the sheet is fine, the link is already copied. The result is said on the button.
async function share() {
  const entry = entryNow();
  if (!entry) return;
  const label = shareBtn.querySelector(".label");
  const say = (t, ms = 2500) => { label.textContent = t; shareBtn.classList.add("said"); clearTimeout(share.t); share.t = setTimeout(() => { label.textContent = "Share"; shareBtn.classList.remove("said"); }, ms); };
  try {
    // The card's Share and this one go through one helper (js/ws/runcard.js shareRunLink; the health review, 19 Dec).
    const r = await shareRunLink(entry, FRAMES[T.current] ? pageOf(T.current) : "report");
    if (r.tooLong) { say("Too big for a link", 4000); note("This analysis is too big to share as a link. Save the report as a PDF instead."); return; }
    T.shared = r;
    const run = entry.record.tobler_run;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: `Tobler: ${run.site?.name || "site"} (${analysisRef(run)})`, url: r.link }); T.shared = { ...r, sheet: "shared" }; }
      catch (e) { T.shared = { ...r, sheet: e?.name || "refused" }; } // closed, or no activation left after storing
    }
    if (r.how === "copied") say(r.why === "secured" ? "Long link copied" : "Link copied");
    else { say("Link in the chat", 4000); note(`Copy this link to share this analysis: ${r.link}`); }
  } catch (e) { say("Couldn't share"); note(`The link couldn't be made: ${e.message || e}`); }
}

/** Whether the run the tabs are on now has a report: the chips' "Open the report" (ws/chat.js) offers what the tab shows. */
export const reportNow = () => !!tabsFor(entryNow()?.record).report;
/** Open a tab, optionally on a run (the run card's Report button). */
export async function openTab(id, runKeyWanted = null) {
  if (runKeyWanted && runs.has(runKeyWanted)) chooseRun(runs.get(runKeyWanted).record);
  choose(id);
}

export function initTabs() {
  onRepaint("tabs", paintTabs); // the tabs follow focus and the run on the map (ws/state.js)
  statusLine = Object.assign(document.createElement("div"), { className: "tv-status", hidden: true });
  statusText = Object.assign(document.createElement("p"), { className: "tv-status-text" });
  statusText.setAttribute("role", "status"); // the words alone are the live region, so the cross isn't read out with them
  const dismiss = Object.assign(document.createElement("button"), { className: "tv-status-x", type: "button", textContent: "×", title: "Dismiss" });
  dismiss.setAttribute("aria-label", "Dismiss this message"); dismiss.dataset.op = "status-dismiss";
  dismiss.addEventListener("click", () => say(""));
  statusLine.append(statusText, dismiss);
  strip = $("tabs"); view = $("tabview");
  head = view.querySelector(".tv-head"); dataBox = view.querySelector(".tv-data");
  dataBox.classList.add("dt-view"); // the tables' own rules (css/datatables.css), shared with the Data page
  for (const F of Object.values(FRAMES)) {
    F.el = view.querySelector(`.${F.cls}`);
    if (!F.el) { F.el = newFrame(F); dataBox.before(F.el); }
  }
  // The strip holds the tab list (the pill) and Share beside it (mock-up B): the list is the tablist.
  list = el("div", null, "tabs-list");
  list.setAttribute("role", "tablist"); list.setAttribute("aria-label", strip.getAttribute("aria-label") || "Views of the analysis");
  strip.removeAttribute("role"); strip.removeAttribute("aria-label");
  shareBtn = el("button", null, "share-pill"); shareBtn.type = "button"; shareBtn.dataset.op = "share"; shareBtn.hidden = true;
  shareBtn.append(el("span", null, "ic ic-share"), el("span", "Share", "label"));
  shareBtn.querySelector(".label").setAttribute("aria-live", "polite"); // "Link copied" is read out (on a phone it's shown as a tick)
  shareBtn.setAttribute("aria-label", "Share this analysis");
  shareBtn.addEventListener("click", share);
  strip.replaceChildren(list, shareBtn);
  list.replaceChildren(...TABS.map((t) => {
    const b = el("button", null, "tab");
    b.type = "button"; b.dataset.tab = t.id; b.setAttribute("role", "tab"); b.hidden = t.id !== "map";
    b.setAttribute("aria-controls", "tabview");
    b.append(el("span", t.label, "long"), el("span", t.short, "short"));
    b.addEventListener("click", () => openTab(t.id));
    return b;
  }));
  // Arrow keys move along the tabs, as a tab list should.
  strip.addEventListener("keydown", (ev) => {
    if (!["ArrowLeft", "ArrowRight"].includes(ev.key)) return;
    const shown = [...strip.querySelectorAll("[data-tab]:not([hidden])")];
    const i = shown.indexOf(document.activeElement);
    if (i < 0) return;
    shown[(i + (ev.key === "ArrowRight" ? 1 : shown.length - 1)) % shown.length].focus();
  });
  // The embedded report asks for the run's whole record by the link's run (js/runsource.js fromWorkspace).
  // A held screen (slim-first) isn't offered: its record here is slim, so the page reads the full one from the account.
  window.__toblerRunFor = (linked) => { for (const e of runs.values()) if (e.card && !isAway(e.record) && sameRun(e.record, linked)) return e.record; return null; };
  window.__toblerTabs = { state: () => ({ ...T, shownId: T.shown ? runs.get(T.shown)?.record.tobler_run.id ?? null : null, share: !shareBtn.hidden, visible: [...strip.querySelectorAll("[data-tab]:not([hidden])")].map((b) => b.dataset.tab), stripHidden: strip.hidden }), open: openTab,
    // The figures page inside its tab says how its drawing is going here, under the head (js/seriespage.js).
    status: (from, text, error = false) => { if (T.current === from) say(text, error); } };
  paintTabs(); // the first paint, on load: nothing has changed yet
}
