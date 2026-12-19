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
import { W, $, runs } from "./state.js";
import { placeByName } from "./places.js";
import { TABS, tabsFor, runForTabs, runsOfPlace, viewKey } from "../tabrules.js";
import { sameRun } from "../runsource.js";
import { outOfDateText } from "../outofdate.js";
import * as U from "../units.js";
import { setSheet } from "./sheet.js";
import { showRunOnMap, chooseRun } from "./map.js";
import { el, note } from "./chat.js";
import { openHeld } from "./runcard.js";
import { copyRunLink } from "../copylink.js";

const phone = () => innerWidth <= 720;
const T = { current: "map", shown: null, dataKey: "", headKey: "", keys: {} };
let strip, list, shareBtn, view, head, dataBox;
// The tabs that show a page of the run in a frame: which page, and the frame (made in initTabs).
const FRAMES = { report: { page: "report", title: "The screen's report", cls: "tv-report" }, briefing: { page: "video", title: "The screen's briefing", cls: "tv-briefing" }, figures: { page: "series", title: "The screen's map figures", cls: "tv-figures" } };
const pageOf = (tab) => FRAMES[tab]?.page || "report";

// The run's pages, by place (js/runnav.js): embed for the Report and Briefing tabs, without it for a page of its own.
async function pageUrl(entry, { embed = false, page = "report" } = {}) {
  const s = entry.shareReady || await entry.share;
  const r = entry.record.tobler_run;
  const u = new URL(`${page}.html${embed ? "?embed=1&" : "?"}u=${U.getUnits()}#${s.code}`, location.href);
  if (r.place_id) u.searchParams.set("place", r.place_id);
  return u.href;
}

// The site in focus (the one the chat is about: a new site, or the card last chosen) and the run on the map. A re-run
// still being judged (W.interim) is passed in so its site's last screen stays in the tabs meanwhile.
const focusPlace = () => (W.focusName ? placeByName(W.focusName) : null);
function entryNow() {
  const entries = [...runs.values()];
  if (W.interim?.record && !runs.has(W.interim.record.tobler_run.id)) entries.push(W.interim);
  return runForTabs(entries, W.shownRun, focusPlace()?.id ?? null);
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
  if (entry) shareBtn.title = `Share this screen (${entry.record.tobler_run.id} · ${entry.record.tobler_run.site?.name || "site"}): copies its link`;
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
    const site = focusPlace();
    note(`${was} closed: ${entry ? "this screen has none" : site && W.shownRun ? `${site.name} hasn't been screened yet` : site ? `choose a screen of ${site.name} to see its ${was.toLowerCase()}` : "there's no screen to show any more"}.`);
    return;
  }
  T.shown = entry ? entry.record.tobler_run.id : null;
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
    pick.setAttribute("aria-label", "Which screen of this site");
    for (const e of same) {
      const x = e.record.tobler_run;
      const o = el("option", `${x.id} · ${x.study?.label || x.site?.asset_label || "screen"} · ${new Date(x.finished_at).toLocaleDateString([], { day: "numeric", month: "short" })}${x.replaced_by ? " (replaced)" : ""}`);
      o.value = x.id; o.selected = x.id === r.id;
      pick.append(o);
    }
    pick.addEventListener("change", () => showRunFor(pick.value));
    row.append(pick);
  } else row.append(el("p", `${r.id} · ${r.site?.name || "site"}`, "tv-title"));
  // The tab's actions, in one place (Rob, 19 Dec ~08:54): Save as PDF, then Open as a page (its final shape waits on a
  // UX review, Rob 08:55). The pages inside keep their own Save as PDF only when opened on their own.
  const acts = el("span", null, "tv-acts");
  if (FRAMES[T.current] || T.current === "data") {
    const tab = T.current;
    const pdf = el("button", null, `chip tv-pdf${FRAMES[tab] ? " framed" : ""}`); pdf.type = "button"; pdf.dataset.op = "tab-pdf";
    pdf.append(el("span", null, "ic ic-print"), document.createTextNode(" Save as PDF"));
    pdf.title = tab === "data" ? "Print the tables, or save them as a PDF" : `Print the ${tab === "figures" ? "figures" : "report"}, or save it as a PDF`;
    pdf.addEventListener("click", async () => {
      // Data: the browser's print with only the tables on the page (css/workspace.css body.print-data), set in the click.
      if (tab === "data") { document.body.classList.add("print-data"); addEventListener("afterprint", () => document.body.classList.remove("print-data"), { once: true }); print(); return; }
      // The page's own print (the report waits for its maps first), its button hidden inside the tab.
      try {
        const own = FRAMES[tab].el.contentDocument?.getElementById("print");
        if (!own) throw new Error("the page isn't ready yet");
        if (own.disabled) { note(`The ${tab} ${tab === "figures" ? "are" : "is"} still being drawn: Save as PDF in a moment.`); return; }
        own.click();
      } catch (e) { note(`The ${tab} couldn't be printed here: ${e.message}. Open it in a new tab to print it.`); }
    });
    acts.append(pdf);
  }
  if (FRAMES[T.current]) {
    const kind = pageOf(T.current);
    const open = el("a", "Open as a page", "tv-open");
    open.target = "_blank"; open.rel = "noopener"; open.href = "#";
    open.addEventListener("click", async (ev) => {
      ev.preventDefault();
      const w = window.open("about:blank", "_blank"); // opened inside the click, so it isn't blocked
      try { const u = await pageUrl(entry, { page: kind }); if (w) w.location.href = u; else location.assign(u); } catch (e) { w?.close(); note(`The ${T.current} couldn't be opened: ${e.message}`); }
    });
    acts.append(open);
  }
  if (acts.childNodes.length) row.append(acts);
  const parts = [row];
  // Out of date: the card's own words and its re-run (the card's button does the work, so there's one re-run).
  if (entry.change || r.replaced_by) {
    const od = el("p", null, "tv-outdated");
    od.setAttribute("role", "status");
    od.append(el("span", U.localise(outOfDateText(entry.change, { replacedBy: r.replaced_by }))));
    if (r.replaced_by && runs.has(r.replaced_by)) {
      const go = el("button", `Show ${r.replaced_by}`, "chip"); go.type = "button";
      go.addEventListener("click", () => showRunFor(r.replaced_by));
      od.append(go);
    } else if (!entry.change?.deleted) {
      const again = el("button", "Re-run on the edited site", "chip primary"); again.type = "button"; again.dataset.op = "tab-rerun";
      again.addEventListener("click", () => { entry.card.querySelector('[data-op="rerun"]')?.click(); choose("map"); });
      od.append(again);
    }
    parts.push(od);
  }
  head.replaceChildren(...parts);
}

async function paintView(entry) {
  view.dataset.view = T.current;
  paintHead(entry);
  for (const [id, F] of Object.entries(FRAMES)) F.el.hidden = T.current !== id;
  dataBox.hidden = T.current !== "data";
  if (FRAMES[T.current]) {
    const tab = T.current, f = FRAMES[tab].el;
    const key = `${viewKey(entry)}|${U.getUnits()}`;
    if (key === T.keys[tab]) return;
    T.keys[tab] = key;
    try {
      const url = await pageUrl(entry, { embed: true, page: FRAMES[tab].page });
      const was = f.getAttribute("src") || "";
      f.src = url;
      // Only the # part changed (the same run, re-assessed or now out of date): that alone doesn't reload a page.
      if (was && was.split("#")[0] === url.split("#")[0]) f.contentWindow?.location.reload();
    }
    catch (e) { T.keys[tab] = ""; dataBox.hidden = false; dataBox.replaceChildren(el("p", `The ${tab} couldn't be made: ${e.message}`, "tv-error")); }
  } else {
    const key = `${viewKey(entry)}|${U.getUnits()}`;
    if (key === T.dataKey) return;
    T.dataKey = key;
    // Loaded the first time the tab opens: the tables and the pack's code stay out of the page's first load (phones).
    try { (await import("./datatab.js")).paintData(dataBox, entry); }
    catch (e) { T.dataKey = ""; dataBox.replaceChildren(el("p", `The data couldn't be shown: ${e.message}`, "tv-error")); }
  }
}

// Put a run on the map (the views follow the run on the map), without moving to the Map tab.
function showRunFor(id) {
  const e = runs.get(id);
  if (!e) return;
  if (!e.card) { openHeld(e).then(() => paintTabs()); return; } // held (slim-first): its full record first
  showRunOnMap(e.record);
  paintTabs();
}

function choose(id) {
  const from = T.current;
  // A briefing left playing behind another view would go on talking: leaving its tab pauses it.
  if (from === "briefing" && id !== "briefing") { try { FRAMES.briefing.el.contentWindow?.__video?.pause?.(); } catch { /* not loaded */ } }
  T.current = id;
  document.body.classList.toggle("tab-open", id !== "map");
  view.hidden = id === "map";
  // On a phone the chat drops to its lowest while a view is open (the box still shows), and comes back to the height
  // it had when the person goes back to the map.
  if (phone()) {
    const panel = $("panel");
    if (from === "map" && id !== "map") { T.sheet = { open: !panel.classList.contains("collapsed"), tall: panel.classList.contains("tall") }; setSheet(false); }
    else if (id === "map" && from !== "map" && T.sheet) { setSheet(T.sheet.open, { tall: T.sheet.tall }); T.sheet = null; }
  }
  paintTabs();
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
    const s = entry.shareReady || await entry.share;
    const u = new URL(await pageUrl(entry, { page: FRAMES[T.current] ? pageOf(T.current) : "report" }));
    for (const k of ["p", "place", "embed"]) u.searchParams.delete(k);
    const r = await copyRunLink(u.href, s.code, { record: entry.record });
    T.shared = r;
    const run = entry.record.tobler_run;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: `Tobler: ${run.site?.name || "site"} (${run.id})`, url: r.link }); T.shared = { ...r, sheet: "shared" }; }
      catch (e) { T.shared = { ...r, sheet: e?.name || "refused" }; } // closed, or no activation left after storing
    }
    if (r.how === "copied") say(r.why === "secured" ? "Long link copied" : "Link copied");
    else { say("Link in the chat", 4000); note(`Copy this link to share the screen: ${r.link}`); }
  } catch (e) { say("Couldn't share"); note(`The screen's link couldn't be made: ${e.message || e}`); }
}

/** Open a tab, optionally on a run (the run card's Report button). */
export async function openTab(id, runId = null) {
  if (runId && runs.has(runId)) chooseRun(runs.get(runId).record);
  choose(id);
}

export const tabNow = () => T.current;

export function initTabs() {
  strip = $("tabs"); view = $("tabview");
  head = view.querySelector(".tv-head"); dataBox = view.querySelector(".tv-data");
  for (const F of Object.values(FRAMES)) {
    F.el = view.querySelector(`.${F.cls}`);
    if (!F.el) { F.el = Object.assign(document.createElement("iframe"), { className: F.cls, title: F.title, hidden: true }); dataBox.before(F.el); }
  }
  // The strip holds the tab list (the pill) and Share beside it (mock-up B): the list is the tablist.
  list = el("div", null, "tabs-list");
  list.setAttribute("role", "tablist"); list.setAttribute("aria-label", strip.getAttribute("aria-label") || "Views of the screen");
  strip.removeAttribute("role"); strip.removeAttribute("aria-label");
  shareBtn = el("button", null, "share-pill"); shareBtn.type = "button"; shareBtn.dataset.op = "share"; shareBtn.hidden = true;
  shareBtn.append(el("span", null, "ic ic-share"), el("span", "Share", "label"));
  shareBtn.setAttribute("aria-label", "Share this screen");
  shareBtn.addEventListener("click", share);
  strip.replaceChildren(list, shareBtn);
  list.replaceChildren(...TABS.map((t) => {
    const b = el("button", null, `tab${t.page ? " page" : ""}`);
    b.type = "button"; b.dataset.tab = t.id; b.setAttribute("role", "tab"); b.hidden = t.id !== "map";
    b.setAttribute("aria-controls", "tabview");
    b.append(el("span", t.label, "long"), el("span", t.short, "short"));
    if (t.page) { b.title = `${t.label}: opens in a new tab`; b.append(el("span", null, "ext")); b.setAttribute("aria-label", `${t.label} (opens in a new tab)`); }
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
  window.__toblerRunFor = (linked) => { for (const e of runs.values()) if (e.card && sameRun(e.record, linked)) return e.record; return null; };
  window.__toblerTabs = { state: () => ({ ...T, share: !shareBtn.hidden, visible: [...strip.querySelectorAll("[data-tab]:not([hidden])")].map((b) => b.dataset.tab), stripHidden: strip.hidden }), open: openTab };
  paintTabs();
}
