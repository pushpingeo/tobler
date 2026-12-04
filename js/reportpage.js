// The report page (report.html): reads a run from the link's # part (js/share.js) and draws the report. On screen it's
// a web page with live maps; printed or saved as PDF it's an A4 report, with the maps as pictures (labels drawn in).
import { isolation } from "./isolate.js"; // first: may reload the page once so the voice can use several threads (3 Dec)
import { whereWords } from "./relation.js";
import * as turf from "./vendor/turf.js";
import * as U from "./units.js";
import { topicOf, topicInfo, colourExpression } from "./findings.js";
import { decodeRun, seriesLink } from "./share.js";
import { paintViews } from "./runnav.js";
import { canBrief } from "./briefing.js";
import { makeBriefing, sentencesOf } from "./briefingsource.js";
import { createVoice, voiceOn, voiceSupported, asksFirst, secondsLeft, leftWords } from "./voiceclient.js";
import { runDistancesLine, runRings, changesLine } from "./reach.js";
import { DISCLAIMER } from "./disclaimer.js";
import { seaLines, seaMatters } from "./seavalues.js";
import { whereText, searchHeadline, SEARCH_BAND } from "./siterole.js";
import { elevationLine } from "./elevation.js";
import { relevanceLine, isRelevanceRun, inSentence, shortLabel } from "./relevance.js";
import { findingLabels, findingRows, evidenceRows, sourcesOf, gapsOf, checksOf, decisionText, summaryBlocks, changeLog, pageOne, topicPages, reportHeadline, sourceGroups } from "./report.js";
import { distanceNote, netWords } from "./developable.js";
import { presentationLine } from "./presentation.js";
import { openRun } from "./runsource.js";
import { projectorFor } from "./presentation.js";
import { epsgViaWorker, atlasViaWorker } from "./atlasclient.js";
import { planSheet, sheetInputs, reportMapSvg } from "./mapsheet.js";
import { drawBasemap } from "./basemapwarp.js";
import { attributionLines, lookUpAttributions, BASEMAP_LINE } from "./attribution.js";

const $ = (id) => document.getElementById(id);
const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
const ATTRIBUTION = "© OpenFreeMap, OpenMapTiles, OpenStreetMap contributors (ODbL).";
const ASSETS = (() => { try { return JSON.parse($("asset-versions")?.textContent || "{}"); } catch { return {}; } })();
const asset = (p) => fetch(ASSETS[p] || p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });
// Report maps (plan step 2d): the map face alone, in millimetres, sized for A4's text width (182 mm at 14 mm margins).
const FRAME_P1 = { x: 0, y: 0, w: 180, h: 95 }; // the mock-up had 105; 10 mm less leaves room for busy runs on page 1
const FRAME_TOPIC = { x: 0, y: 0, w: 180, h: 110 };
const P1_LABEL_MM = 3.3; // page 1's finding numbers, about 9.5 pt (Rob, 4 Dec: readable on the summary page); sheets keep 8 pt
const store = (k) => { try { return localStorage.getItem(`tobler.${k}`); } catch { return null; } };
// Units: the ones the link was made in (?u=, package C), else this browser's choice, else metric. The report says which.
const UNITS = U.setUnits(new URLSearchParams(location.search).get("u") || store("units") || "metric");
const SITE = /^#[0-9a-f]{6}$/i.test(store("shapeColour") || "") ? store("shapeColour") : "#d1352a";
document.documentElement.style.setProperty("--site", SITE);
const INK = "#15303c";
const NET = "#2b6a80";

function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : "");
const km = (v) => (v == null ? "" : v === 0 ? "on site" : U.dist(v));
const when = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? "" : d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };

const main = $("report");
const pending = [];
window.__report = { ready: false, maps: [], isolation };

// Maps in a hidden tab don't draw until it's shown, so any picture still missing is taken just before printing.
const captures = [];
const captureMissing = () => captures.forEach((c) => { if (!c.img.src && c.map.loaded()) capture(c.map, c.img, c.labels); });
$("print").addEventListener("click", async () => { await Promise.allSettled(pending); captureMissing(); await new Promise((ok) => setTimeout(ok, 150)); window.print(); });
addEventListener("beforeprint", captureMissing);
$("copy").addEventListener("click", async () => {
  let ok = false;
  // The shared link is the run itself; ?p (this browser's project) means nothing to anyone else, so it's left off.
  const u = new URL(location.href); u.searchParams.delete("p");
  const link = u.href;
  try { await navigator.clipboard.writeText(link); ok = true; } catch { /* refused: try the older way */ }
  if (!ok) {
    const box = Object.assign(document.createElement("textarea"), { value: link, readOnly: true });
    box.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.append(box); box.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    box.remove();
  }
  const label = $("copy").querySelector(".label");
  label.textContent = ok ? "Link copied" : "Copy from the address bar";
  $("copy").classList.remove("icon-only"); // the result shows in words, even on a phone
  setTimeout(() => { label.textContent = "Copy link"; $("copy").classList.add("icon-only"); }, 2500);
});

// Download data (step 2e): the data pack, built here in the browser (js/datapack.js) and saved as one zip. Opened from
// Tobler (?p) it's the whole run from this browser's project; from a shared link alone, only what the findings cite,
// and the pack says so. The publishers' service addresses come from the atlas (get_dataset); the QGIS project's
// coordinate system is the run's presentation CRS, through its own projector.
$("data").addEventListener("click", async () => {
  try {
    const { full } = await openRun(location.hash, new URLSearchParams(location.search).get("p"));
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
    const { record, full } = await openRun(location.hash, new URLSearchParams(location.search).get("p"));
    const r = record.tobler_run;
    const [{ initSqlJs, zipSync, strToU8 }, D, grids] = await Promise.all([import("./vendor/datapack.js"), import("./datapack.js"), asset("catalogue/grids.json")]);
    status("Looking up the publishers' services…");
    const services = await D.lookUpServices(D.sourcesOfRun(record), atlasViaWorker);
    let projector = null, why = "";
    if (r.presentation_crs?.code) {
      const late = new Promise((_, no) => setTimeout(() => no(new Error("the coordinate registry didn't answer in time")), 15000));
      try { projector = await Promise.race([projectorFor(r.presentation_crs, { grids, epsg: epsgViaWorker }), late]); } catch (e) { why = e.message || String(e); }
    } else why = "this run was made before runs recorded a coordinate system";
    status("Writing the GeoPackage…");
    const SQL = await initSqlJs({ locateFile: () => new URL("./vendor/sql-wasm.wasm", import.meta.url).href });
    const pack = D.buildPack(record, { full, SQL, projector, why_no_projector: why, grids, services, more: $("pack-more").checked });
    const zip = zipSync(Object.fromEntries(Object.entries(pack.files).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])), { level: 6 });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    a.download = `${pack.name}.zip`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    window.__report.pack = { ...pack.summary, bytes: zip.length, name: a.download };
    const kb = Math.max(1, Math.round(zip.length / 1024));
    status(`Saved ${a.download} (${kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`}): ${pack.summary.copied} feature${pack.summary.copied === 1 ? "" : "s"} copied${pack.summary.notCopied ? `, ${pack.summary.notCopied} as links only` : ""}.${full ? "" : " Partial: from a shared link."}`);
  } catch (e) {
    window.__report.packError = e.message || String(e);
    status(`The pack couldn't be made: ${e.message || e}`);
  } finally { $("pack-go").disabled = false; }
});

function paintAttribution(box, sources, attributions = null) {
  const lines = attributionLines(sources, { attributions });
  box.replaceChildren(...(lines.length ? lines.map((l) => el("p", l.text)) : [el("p", "No layers were read for this run.")]));
  window.__report.attribution = lines.map((l) => l.text);
}
// The publishers' statements by dataset, from the atlas; the run's sources with their atlas ids come from the pack's list.
async function attributionFor(record) {
  const D = await import("./datapack.js");
  const m = await lookUpAttributions(D.sourcesOfRun(record), atlasViaWorker);
  window.__report.attributionLookedUp = m.size;
  return m;
}

try {
  if (!location.hash) throw new Error("This page shows a screening report from a link. Open a run card in Tobler and choose Report.");
  // The whole run when opened from Tobler (?p), else the link's run (js/runsource.js), as the sheets and the download.
  const { record, full } = await openRun(location.hash, new URLSearchParams(location.search).get("p"));
  window.__report.full = full;
  render(record);
  // The map series (step 2c) opens from here, not the run card (Rob, 29 Nov): for screens that recorded a presentation
  // CRS, not an area budget. ?p travels with it, so the series draws the whole run from this browser's project.
  const tr = record.tobler_run;
  if (tr.presentation_crs?.code && tr.kind !== "budget") {
    $("series").hidden = false;
    $("series").addEventListener("click", () => { location.href = seriesLink(location.href); });
  }
  // The briefing (2 Dec): a two-to-three-minute walk through this screen, built in code from the record
  // (js/briefing.js). For constraints screens ordered by where their findings are; not an area budget.
  // Map · Report · Briefing (Rob, 4 Dec), replacing Watch briefing: the briefing's tab only where the run has one.
  paintViews($("views"), { current: "report", briefing: canBrief(record), note: $("views-note") });
  if (canBrief(record)) voiceAhead(record);
} catch (e) {
  try { paintViews($("views"), { current: "report", briefing: false, note: $("views-note") }); } catch { /* the bar is optional here */ }
  main.replaceChildren(el("p", e.message || String(e), "error"), Object.assign(el("a", "Go to Tobler"), { href: "./" }));
  window.__report.ready = true;
  window.__report.error = e.message;
}

// The briefing's voice, made ahead while the report is read (Rob, 2 Dec night): on a desktop only (a phone asks on
// the briefing page first), in a background thread, sentence by sentence into this browser's store, so Watch
// briefing plays at once. The button says how far it has got and, once a few clips have been timed, about how long is
// left (3 Dec). If the tab is in the background, its title says the same, and "✓ Briefing ready" when it's done.
// Every clip is kept as it's made, so closing the tab loses nothing. Nothing here changes the report.
async function voiceAhead(record) {
  const key = store("voice") || "lily";
  if (key === "off" || !voiceOn() || !voiceSupported() || asksFirst()) return;
  await new Promise((ok) => setTimeout(ok, 1500));
  const note = document.createElement("small");
  note.className = "voice-note";
  const KEPT = " Each sentence is kept as it's made: close this tab and it carries on from there next time.";
  const watch = document.querySelector('#views [data-view="briefing"]');
  if (!watch) return;
  const say = (t, title) => { note.textContent = t; watch.title = title; if (!note.isConnected) watch.append(note); };
  const tab = tabTitle();
  try {
    const get = (p) => fetch(ASSETS[p] || p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; });
    const { briefing, check } = await makeBriefing(record, { get, units: UNITS });
    if (!check.ok) return;
    const voice = createVoice({ get, onState: (st) => { if (st.state === "loading" && st.total) { const pc = Math.round((100 * st.loaded) / st.total); say(`voice download ${pc}%`, `Downloading the briefing's voice (93 MB, once; kept in this browser).${KEPT}`); tab.show(`Voice download ${pc}%`); } } });
    const all = sentencesOf(briefing);
    let done = 0, made = 0;
    for (const x of all) {
      const c = await voice.say(x, key);
      done++; if (!c.cached) made++;
      // The estimate waits for three timed clips; one clip's speed includes the model warming up.
      const left = done < all.length && made >= 3 ? leftWords(secondsLeft(all.slice(done), voice.status())) : "";
      const pc = Math.round((100 * done) / all.length);
      if (done < all.length) {
        say(`voice ${pc}%${left ? `, ${left.replace(" left", "")}` : ""}`, `Voicing the briefing in the background${left ? ` (${left})` : ""}.${KEPT}`);
        tab.show(`Voicing ${pc}%`);
      } else { say("voice ready", "The briefing's voice is ready"); tab.ready(); }
    }
    window.__report.voice = { sentences: all.length, status: voice.status() };
  } catch (e) {
    window.__report.voiceError = e.message || String(e);
    tab.reset();
    note.remove(); watch.title = "A two-to-three-minute walk through this screen (captions; the voice couldn't be made here)";
  }
}

// The tab's title while the voice is made: progress only while the tab is in the background, "✓ Briefing ready" when
// it finishes there, and the report's own title back once the person returns.
function tabTitle() {
  let base = null, finished = false;
  const own = () => (base ??= document.title);
  const back = () => { if (base != null && !document.hidden) document.title = base; };
  addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(back, finished ? 4000 : 0); });
  return {
    show(t) { const b = own(); if (document.hidden) document.title = `${t} · ${b}`; },
    ready() { finished = true; const b = own(); if (document.hidden) document.title = `✓ Briefing ready · ${b}`; },
    reset() { if (base != null) document.title = base; },
  };
}

function render(record) {
  const r = record.tobler_run;
  const s = r.site;
  const kindLabel = r.study?.label || "Constraints screen";
  document.title = `${kindLabel}: ${s.name} · Tobler`;
  const title = el("h1", kindLabel);
  title.append(el("span", s.name, "site-name"));
  const head = [el("p", "Tobler", "kicker"), title,
    el("p", [r.study ? null : cap(s.asset_label) + (s.asset_assumed ? " (assumed)" : ""), s.setting, r.study ? when(r.finished_at) : `screened ${when(r.finished_at)}`, `run ${r.id}`].filter(Boolean).join(" · "), "meta")];

  // 1. Decision and summary.
  const dec = decisionText(r);
  const decision = el("p", null, "decision");
  if (r.budget) decision.append(el("b", netWords(r.budget, { ha: U.hectares }).headline),
    document.createTextNode(" A measure with stated rules, not a judgement on whether the site is good."));
  else if (dec?.headline) { decision.append(document.createTextNode(dec.head)); if (dec.why) decision.append(el("b", ` ${dec.why}`)); }
  else if (dec) decision.append(el("b", dec.head), document.createTextNode(dec.why ? ` ${dec.why}` : ""));
  else decision.append(el("span", "No overall decision was recorded for this run.", "none"));
  const searchArea = s.role === "search_area";
  const searchNote = searchArea ? el("p", U.localise(searchHeadline(s)), "search-note") : null;
  // Out of date (js/outofdate.js): the site was edited after this run, or a later run replaced it. Said first.
  const od = r.out_of_date;
  const oldNote = od ? el("p", U.localise(od.replaced_by
    ? `Replaced: the site was edited after this screen (${od.change}) and screened again as ${od.replaced_by}. This report shows the earlier outline's findings.`
    : `Out of date: the site was edited after this screen (${od.change}). The findings are for the earlier outline.`), "outdated-note") : null;
  const replNote = r.replaces ? el("p", `Replaces ${r.replaces.run}: ${r.replaces.why}.`, "replaces-note") : null;
  const summary = el("section", null, "summary");
  summary.append(el("h2", "Summary"));
  for (const b of summaryBlocks(r.summary)) {
    if (b.list) { const ul = el("ul"); b.items.forEach((t) => ul.append(el("li", U.localise(t)))); summary.append(ul); }
    else summary.append(el("p", U.localise(b.text)));
  }

  // 2. The site and what was screened.
  const siteSec = el("section");
  siteSec.append(el("h2", "The site and what was screened"));
  const facts = el("dl", null, "facts");
  const fact = (k, v) => { if (v) facts.append(el("dt", k), el("dd", cap(v))); };
  fact("Site", U.localise(s.summary));
  fact("Units", U.unitsLine());
  fact("How it was found", s.how_found);
  if (!r.study) fact("Planned", `${s.asset_label}${s.asset_from?.by === "words" && s.asset_from.words && !s.asset_from.general ? ` (from the request: “${s.asset_from.words}”)` : s.asset_assumed ? " (assumed)" : ""}; stage ${s.stage}${s.outside_profile ? `. ${s.outside_profile}` : ""}`);
  fact("Screened", r.extent === "inside" ? "Inside the area only (the surroundings weren't screened)." : U.localise(`${s.footprint}; ${runDistancesLine(r)}.`));
  // Where the distances came from: the scale and why, an asset with no row, the asset's extensions, the person's changes.
  fact("Why these distances", r.reach
    ? U.localise([`Screened at ${r.reach.scale} scale: ${r.reach.scale_why}.`, r.reach.asset?.note || "",
      r.reach.extended?.length ? `Extended for ${r.reach.asset.label}: ${r.reach.extended.map((e) => `${e.label} from ${e.from_km} km to ${e.to_km} km`).join("; ")} (${[...new Set(r.reach.extended.map((e) => `${e.why}; source: ${e.source}`))].join(". ")}).` : "",
      changesLine(r.reach), r.reach.not_used?.length ? `Not used: ${r.reach.not_used.map((n) => n.line).join("; ")}.` : ""].filter(Boolean).join(" "))
    : (r.distances?.reasons || []).slice(0, 3).join("; "));
  if (seaMatters(r)) fact("At sea", U.localise(seaLines(r.sea).join(" ")));
  if (r.elevation?.significance) fact("Elevation", U.localise(elevationLine(r.elevation, r.elevation.significance)));
  fact("Data as of", when(r.finished_at));
  siteSec.append(facts);
  const siteFig = figure("site-map", searchArea
    ? `The search area and the distances screened. The site's outline wasn't found, so the dashed outline is where it probably is, not its boundary; dashed rings are ${r.reach ? "the reporting bands, out to the furthest any check looked" : "the near, close and wider bands"}.`
    : `The site and the distances screened. The site is outlined; dashed rings are ${r.reach ? "the reporting bands, out to the furthest any check looked" : "the near, close and wider bands"}.`,
    [["site", searchArea ? "The search area" : "The site"], ["ring", "Distance bands"]]);
  siteSec.append(siteFig.fig);

  // 3. Findings: the numbered map and one row per finding. An area budget has its table and map instead.
  const rows = findingRows(r);
  const findSec = el("section");
  const budgetFig = r.budget ? budgetSection(r, findSec, searchArea) : null;
  let findFig = null;
  if (!r.budget) {
  findSec.append(el("h2", `Findings (${rows.length})`));
  const themesUsed = [...new Set(r.flags.map((f) => topicOf(f.theme)))];
  findFig = figure("findings-map", "The evidence behind each finding, labelled with its number. Shapes are simplified for display.",
    [["site", searchArea ? "The search area" : "The site"], ...themesUsed.map((t) => [t, topicInfo(t).label])]);
  findSec.append(findFig.fig);
  if (!rows.length) findSec.append(el("p", "No findings were raised. See what was checked and the gaps below."));
  else {
    findSec.append(findingsTable(r, rows));
  }
  }

  // 3b. Checks (plan item 1): one line per check, by topic, found, none found or not checked. Runs from before checks
  // (old share links) have none, and the section is left out.
  const cv = checksOf(r, U.getUnits());
  const ckSec = cv ? el("section", null, "checks") : null;
  if (cv) {
    ckSec.append(el("h2", "Checks"));
    ckSec.append(el("p", `${cv.summary.replace(/^Checks: (\d+)/, (m, n) => `${n} check${n === "1" ? "" : "s"}`)}, run in code before the analyst started, at ${cv.scale || "the"} scale. Each looks out to its own distance from the site's edge. "Must" marks a check its topic can't be called clear without. "Not checked" is not the same as "none found". ${r.checks_merge_shapes === false ? "The same site in two publishers' layers is counted once only by its code or name (the shape match was switched off)." : "The same site in two publishers' layers is counted once, by its code, its name or the same shape."}`));
    const t = el("table", null, "checks");
    const hr = el("tr"); [["Check", ""], ["Result", ""], ["Source", "src"]].forEach(([h, c]) => hr.append(el("th", h, c)));
    t.append(el("thead"), el("tbody")); t.tHead.append(hr);
    for (const g of cv.groups) {
      const gr = el("tr", null, "topic"); const td = el("td", g.label); td.colSpan = 3; gr.append(td); t.tBodies[0].append(gr);
      for (const c of g.items) {
        const tr = el("tr", null, c.state === "not_checked" ? "failed" : c.state);
        const name = el("td", c.label); if (c.must) name.append(el("span", " must", "must"));
        if (c.source) name.append(el("div", c.source, "made src-inline")); // the source column folds in here on a phone
        const res = el("td", U.localise(c.line), "res"); if (c.partly) res.append(el("div", U.localise(c.partly), "made"));
        tr.append(name, res, el("td", c.source, "made src"));
        t.tBodies[0].append(tr);
      }
    }
    ckSec.append(t);
    if (cv.noCheck) ckSec.append(el("p", `${cv.noCheck.line}. They are listed under "Couldn't check" below.`, "made"));
    for (const c of cv.caveats || []) ckSec.append(el("p", c, "made caveat"));
  }

  // 4. Evidence and gaps.
  const evSec = el("section");
  evSec.append(el("h2", "Evidence and gaps"));
  const ev = evidenceRows(r);
  const nc = ev.filter((x) => x.failed).length;
  evSec.append(el("p", `${ev.length} sources checked${nc ? `; ${nc} couldn't be checked` : ""}. "Not checked" is not the same as "nothing found".`));
  const ct = el("table", null, "checked");
  const ch = el("tr"); [["Source", ""], ["Result", ""], ["Checked", ""], ["Licence", "lic"]].forEach(([h, c]) => ch.append(el("th", h, c)));
  ct.append(el("thead"), el("tbody")); ct.tHead.append(ch);
  for (const x of ev) {
    const tr = el("tr", null, x.failed ? "failed" : "");
    const src = el("td"); src.append(el("div", x.source)); if (x.publisher) src.append(el("div", x.publisher, "made")); if (x.failed && x.why) src.append(el("div", x.why, "made"));
    tr.append(src, el("td", x.result, "res"), el("td", x.when, "when"), el("td", x.licence, "lic"));
    ct.tBodies[0].append(tr);
  }
  evSec.append(ct);
  const groups = gapsOf(r);
  const gaps = el("div", null, "gaps");
  for (const [k, label] of [["couldnt", "Couldn't check"], ["nodata", "No data"], ["caveat", "Caveats"]]) {
    if (!groups[k].length) continue;
    const ul = el("ul"); groups[k].forEach((g) => ul.append(el("li", U.localise(g))));
    gaps.append(el("h3", label), ul);
  }
  if (r.study?.full_study_adds?.length) {
    const ul = el("ul"); r.study.full_study_adds.forEach((g) => ul.append(el("li", g)));
    gaps.append(el("h3", `What a full ${r.study.label.toLowerCase().replace(/^contamination /, "")} would add`), ul);
  }
  if (gaps.childElementCount) evSec.append(gaps);

  // 5. Method, change log, sources and licences.
  const meth = el("section", null, "method");
  meth.append(el("h2", "Method"));
  meth.append(el("p", `Method: ${r.skill?.name} ${r.skill?.version}${r.industry ? ` (${r.industry} profile)` : ""}${r.screen_config ? `, screen ${r.screen_config.id} ${r.screen_config.version}` : ""}, run by ${r.model || "the analyst"}. ${r.method}`));
  meth.append(el("p", r.budget ? "An area budget: each deduction's features come from the checks, within the deduction's buffer; the rules (which deductions, their buffers and why) are the developable area skill's, for the asset type, with any changes the person asked for. Hard constraints, then buffers, then what's avoided by default are taken off in that order, each counted once; soft constraints are measured on what's left and not taken off. No model judged this: it's arithmetic on the data." : r.study ? "Each finding is a possible contaminant linkage (a source, a pathway and a receptor), judged from the checks alone, in the shape of the Environment Agency's LCRM Stage 1 desk study. Severity is how much a linkage would matter if it is real; confidence is how sure the evidence is. Open records only: no walkover, historical maps or commercial search." : isRelevanceRun(r) ? "Findings carry a neutral topic (biodiversity, water, heritage and so on); this is a screen, not an EIA or IFC review. Each finding's class is set in code from how its evidence sits against the site: on the site or at its edge (within 50 m), within the distance its check looks out to, dependent on a pathway such as water, within a distance the person widened, or beyond the usual range. Findings are listed in that order, then nearest first. Nothing in the order or the headline is the analyst's rating." : "Findings carry a neutral topic (biodiversity, water, heritage and so on); this is a screen, not an EIA or IFC review. Severity is how much a finding would matter if the evidence is right; confidence is how sure the evidence is."));
  // The run's presentation CRS (invariant 10): the system this report's maps and coordinates are in.
  if (r.presentation_crs?.code) meth.append(el("p", `Coordinates shown in ${presentationLine(r.presentation_crs)}`));
  const log = changeLog(r);
  if (log.length) meth.append(el("p", `Changes: ${log.map((a) => `${a.at}, written for ${km(a.within_km) || "inside the area"}: ${a.flags} findings${a.decision ? `, ${a.decision}` : ""}`).join("; ")}. This report shows the latest.`));
  if (r.shared) meth.append(el("p", `This link holds ${r.shared.evidence}. The full run (every feature found, ${r.evidence_total ?? "?"} in all) is in the run download from Tobler.`));
  const src = el("section", null, "sources");
  src.append(el("h2", "Sources and licences"));
  const ul = el("ul");
  // One entry per publisher and licence, its layers after it (Rob, 29 Nov).
  for (const g of sourceGroups(record)) {
    const li = el("li");
    li.append(el("b", g.prefix || g.publisher || "Publisher not stated"));
    const who = g.prefix && g.publisher && g.publisher !== g.prefix ? `${g.publisher}. ` : "";
    li.append(document.createTextNode(`: ${g.layers.join("; ")}${g.note ? ` (${g.note})` : ""}. ${who}${g.licence || "Licence not stated"}${g.queried ? `; queried ${g.queried}` : ""}.`));
    ul.append(li);
  }
  src.append(ul);
  // Attribution (3 Dec): the statements the licences ask for, said once each. The licence's own wording first; the
  // publishers' own statements replace it when the atlas answers (paintAttribution, after the page is drawn).
  src.append(el("h3", "Attribution"));
  const attrib = el("div", null, "attribution");
  src.append(attrib);
  paintAttribution(attrib, sourcesOf(record));
  attributionFor(record).then((m) => { if (m.size) paintAttribution(attrib, sourcesOf(record), m); }).catch(() => {});
  src.append(el("p", BASEMAP_LINE, "made"));

  const foot = el("footer");
  foot.append(el("p", r.disclaimer || DISCLAIMER, "disclaimer"), el("p", `Made with Tobler (asktobler.com) from run ${r.id}, ${when(r.finished_at)}.`, "made"));

  const lead = [...head, ...(oldNote ? [oldNote] : []), decision, ...(replNote ? [replNote] : []), ...(searchNote ? [searchNote] : [])];
  const site = record.features.find((f) => f.properties.role === "site");
  const evid = record.features.filter((f) => f.properties.role === "evidence");
  // An area budget, a run from before checks, or a run without findings to page keeps the single-page layout.
  if (r.budget || !Array.isArray(r.checks)) {
    main.replaceChildren(...lead, summary, siteSec, findSec, ...(ckSec ? [ckSec] : []), evSec, meth, src, foot);
    pending.push(drawMap(siteFig, { site, rings: runRings(r, U.getUnits()), evidence: [], labels: null, searchArea }));
    if (budgetFig) pending.push(drawMap(budgetFig, { site, rings: [], evidence: [], labels: null, budget: record.features.filter((f) => f.properties.role === "budget") }));
    else pending.push(drawMap(findFig, { site, rings: [], evidence: evid, labels: findingLabels(record), searchArea }));
    Promise.allSettled(pending).then(() => { window.__report.ready = true; });
    return;
  }

  // Plan step 2d (Rob, 28 Nov): page 1 stands alone (the site map with bands, on the site, around the site by band,
  // not checked); then a page per topic with findings, each with its map; then the other topics checked; then the
  // back pages. Every line on page 1 is written in code from the checks.
  const p1 = pageOne(r, { km: (v) => U.dist(v), units: U.getUnits() });
  const p1Map = reportFigure("map-p1", `${searchArea ? "The search area" : "The site"} and what was found around it. Dashed rings are the reporting bands. Numbers are the findings: listed after the summary, with a page per topic after that.`);
  // Page 1's lay-out follows the mock-up Rob reviewed (28 Nov): a masthead, the headline, the map, then two compact
  // columns: on the site and not checked on the left, around the site by band on the right. Lists, not tables.
  const bullets = (items, cls = "") => {
    const ul = el("ul", null, `tight ${cls}`.trim());
    for (const [k, v] of items) { const li = el("li"); li.append(el("b", k), document.createTextNode(v ? `: ${v}` : "")); ul.append(li); }
    return ul;
  };
  const onSec = el("section", null, "on-site");
  onSec.append(el("h2", searchArea ? "In the search area" : "On the site"));
  if (p1.onSite.length) onSec.append(bullets(p1.onSite.map((x) => [x.label, U.localise(x.line)])));
  else onSec.append(el("p", "Nothing the checks look for is on or crosses the site."));
  const ncSec = el("section", null, "not-checked");
  const nChecks = (r.checks || []).length;
  ncSec.append(el("h2", p1.notChecked.length ? `Not checked: ${p1.notChecked.length} of ${nChecks} checks` : "Not checked"));
  // On page 1 a service's own error text is cut to the plain reason; the topic's checks keep it whole.
  const plainWhy = (w) => { const i = String(w).indexOf(": "); return i > 0 && /HTTP|fetch|atlas|arcgis|server|status|error|timed? ?out/i.test(w.slice(i)) ? w.slice(0, i) : w; };
  if (p1.notChecked.length) ncSec.append(bullets(p1.notChecked.map((x) => [`${x.label}${x.must ? " (must)" : ""}`, plainWhy(x.why)]), "warn"));
  else ncSec.append(el("p", "Every check answered."));
  if (p1.noCheck) ncSec.append(el("p", `${p1.noCheck}.`, "made"));
  ncSec.append(el("p", "Not checked is not the same as none found.", "made"));
  const aroundSec = el("section", null, "around");
  aroundSec.append(el("h2", searchArea ? "Around the search area" : "Around the site"));
  if (!p1.around.length) aroundSec.append(el("p", "Nothing found around the site, out to each check's own distance."));
  for (const b of p1.around) { aroundSec.append(el("div", b.band, "bandlab")); aroundSec.append(bullets(b.items.map((x) => [x.label, U.localise(x.line)]))); }
  aroundSec.append(el("p", `${cap(U.localise(runDistancesLine(r)))}. ${p1.nothing} check${p1.nothing === 1 ? "" : "s"} found nothing; every check is listed by topic on the pages that follow.`, "made"));
  // The three lists flow through two balanced columns, so a busy run still fits one A4 page.
  const cols = el("div", null, "cols");
  cols.append(onSec, aroundSec, ncSec);
  // The masthead: what was screened, where and when; Tobler's name on the right.
  const rh = el("header", null, "rh");
  const rhText = el("div");
  const area = String(s.summary || "").split(",")[0].trim();
  rhText.append(el("p", `Site screening · ${kindLabel.toLowerCase()}`, "kicker"), el("h1", s.name || "Site"),
    el("p", [r.study ? null : cap(s.asset_label || "") + (s.asset_assumed ? " (assumed)" : ""), /\d/.test(area) ? area : null, s.setting, `screened ${when(r.finished_at)}`, `run ${r.id}`].filter(Boolean).join(" · "), "meta"));
  // Tobler's name, and on paper a small QR code to asktobler.com (Rob, 29 Nov: "nice and tidy, as small as practically
  // possible"). A fixed file (img/qr-asktobler.svg, made once with the qrcode package, checked to decode), no library.
  const brand = el("div", null, "brand");
  const qr = el("img", null, "qr print-only"); qr.src = "img/qr-asktobler.svg"; qr.alt = "QR code: asktobler.com";
  brand.append(el("div", "Tobler", "logo"), qr, el("div", "asktobler.com", "qr-url print-only"));
  rh.append(rhText, brand);
  // The headline in plain words (Rob, 29 Nov): what's on the site, then the nearest of the rest by name. Written in
  // code; the counts of checks moved to Not checked.
  const hl = reportHeadline(r, { km: (v) => U.dist(v) });
  if (hl) {
    decision.replaceChildren(el("b", U.localise(hl.lead)));
    if (hl.near) decision.append(document.createTextNode(` ${U.localise(hl.near)}`));
    if (r.decision?.why) decision.append(document.createTextNode(` ${cap(r.decision.value)}: ${r.decision.why}`));
  }
  // Page 1 (Rob, 4 Dec): the masthead, the headline, the map, then the summary, with the note on how it was written
  // at its foot rather than up front. The lists (on the site, around it, not checked) follow the summary, so they
  // start on page 2 unless the summary is short; a long summary spilling over is accepted.
  const said = summary.querySelectorAll("p, ul").length ? summary : null;
  // Said plainly (Rob, 29 Nov): which parts are measured and which are written by the AI.
  if (said) said.append(el("p", "This summary, and the words describing each finding, are written by Tobler's AI analyst from Tobler's measurements. What was found, where and how far away is measured by Tobler from the published data, and the maps and tables show those measurements as they are. If the two ever disagree, go by the measured figures.", "made ai-note"));
  const pageOneSec = el("section", null, "page-one");
  pageOneSec.append(rh, ...(oldNote ? [oldNote] : []), decision, ...(replNote ? [replNote] : []), ...(searchNote ? [searchNote] : []), p1Map.fig, ...(said ? [said] : []));
  const listsSec = el("section", null, "page-one p1-lists");
  listsSec.append(cols);

  const tp = topicPages(r, U.getUnits());
  const topicSecs = tp.pages.map((t) => {
    const sec = el("section", null, "topic new-page");
    const h = el("h2"); const sw = el("span", null, "sw"); sw.style.background = t.colour; h.append(sw, document.createTextNode(` ${t.label}`)); sec.append(h);
    const fig = reportFigure(`map-${t.topic}`, `${t.label}: the features behind this topic's findings, numbered, with other features found shown fainter. Shapes are simplified for display.`);
    sec.append(fig.fig);
    // The findings with their evidence; the separate evidence table repeated them, so it's gone (Rob, 29 Nov).
    sec.append(findingsTable(r, findingRows({ ...r, flags: r.flags.filter((f) => topicOf(f.theme || f.topic) === t.topic) }), { compact: true }));
    if (t.checks.length) { sec.append(el("h3", "This topic's checks")); sec.append(checkLines(t.checks)); }
    return { sec, fig, topic: t.topic };
  });
  const restSec = tp.rest.length ? el("section", null, "rest new-page") : null;
  if (restSec) {
    restSec.append(el("h2", "Other topics checked"));
    restSec.append(el("p", "Topics with no finding of their own. A feature found here may still be cited by a finding under another topic; none found is within each check's own distance.", "made"));
    for (const g of tp.rest) { restSec.append(el("h3", g.label)); restSec.append(checkLines(g.checks)); }
  }
  // The back pages: the site and how it was screened, what still needs checking, method, sources (the appendix the
  // sheets point to), the disclaimer.
  siteSec.classList.add("new-page");
  siteFig.fig.remove();
  const gapSec = el("section");
  const gapGroups = gapsOf(r);
  const gapsBox = el("div", null, "gaps");
  for (const [k, label] of [["couldnt", "Also not checked"], ["nodata", "No data"], ["caveat", "Caveats"]]) {
    // Page 1's Not checked already lists the checks that couldn't answer; a gap naming one of them again (the
    // analyst's own list repeats them) is left out here (Rob, 29 Nov: duplication).
    const words = (x) => new Set(String(x).toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4));
    const ncWords = p1.notChecked.map((x) => words(x.label));
    const repeats = (g) => { const w = words(String(g).split(/:|\bnot checked\b/)[0]); return ncWords.some((n) => [...n].filter((x) => w.has(x)).length >= Math.min(2, n.size)); };
    const items = k === "couldnt" ? gapGroups[k].filter((g) => !repeats(g)) : gapGroups[k];
    if (!items.length) continue;
    const ul = el("ul"); items.forEach((g) => ul.append(el("li", U.localise(g))));
    gapsBox.append(el("h3", label), ul);
  }
  if (r.study?.full_study_adds?.length) { const ul = el("ul"); r.study.full_study_adds.forEach((g) => ul.append(el("li", g))); gapsBox.append(el("h3", `What a full ${r.study.label.toLowerCase().replace(/^contamination /, "")} would add`), ul); }
  if (gapsBox.childElementCount) gapSec.append(el("h2", "What still needs checking"), gapsBox);
  src.querySelector("h2").textContent = "Appendix: sources and licences";
  src.insertBefore(el("p", "Every layer this report and its maps draw on: publisher, licence and the date it was queried. A licence the publisher doesn't state stays \"not stated\". Check licences before any commercial use.", "made"), src.children[1]);
  src.classList.add("new-page");

  // Tobler's own footer on every printed page, in place of the browser's (Rob, 29 Nov).
  document.querySelector(".print-foot")?.remove();
  const pf = el("div", null, "print-foot");
  const pfl = el("span"); pfl.append(el("b", "Tobler"), document.createTextNode(" · screen a site of your own at asktobler.com"));
  pf.append(pfl, el("span", [s.name, kindLabel.toLowerCase(), `screened ${when(r.finished_at)}`].filter(Boolean).join(" · ")));
  document.body.append(pf);
  main.replaceChildren(pageOneSec, listsSec, ...topicSecs.map((x) => x.sec), ...(restSec ? [restSec] : []), siteSec, ...(gapSec.childElementCount ? [gapSec] : []), meth, src, foot);
  const done = reportMaps(record, p1Map, topicSecs, { site, evid, searchArea });
  pending.push(done);
  done.finally(() => { window.__report.ready = true; });
}

// One row per finding: its number, words, topic, evidence, class (or older runs' rating) and nearest distance.
// compact (the report's topic pages, Rob 29 Nov: less repetition): evidence lines without the publisher (the sources
// appendix has it), and the class without its restated line or the source note.
function findingsTable(r, rows, { compact = false } = {}) {
  const t = el("table", null, "findings");
  const hr = el("tr"); ["", "Finding", isRelevanceRun(r) ? "Where" : "Rating", "Nearest"].forEach((h) => hr.append(el("th", h)));
  t.append(el("thead"), el("tbody"));
  t.tHead.append(hr);
  for (const f of rows) {
    const tr = el("tr");
    const what = el("td", null, "what");
    what.append(el("div", f.risk, "risk"));
    const th = el("div", null, "theme"); const sw = el("span", null, "sw"); sw.style.background = f.colour; th.append(sw, document.createTextNode(f.theme)); what.append(th);
    if (f.why) what.append(el("p", f.why, "why"));
    if (f.evidence.length) {
      const ul = el("ul", null, "ev");
      for (const e of f.evidence) {
        const li = el("li", `${e.name}${e.check ? "" : ` · ${e.band === "around the site" ? "around the site" : e.band === SEARCH_BAND ? whereText(e) : whereWords(e, U.dist) || km(e.distance_km)}`}${e.dataset ? ` · ${e.dataset}` : ""}${e.publisher && !compact ? ` (${e.publisher})` : ""}${e.checked ? `, ${e.checked}` : ""}`);
        if (!e.traced) li.append(el("span", " · not traced to fetched data", "untraced"));
        ul.append(li);
      }
      what.append(ul);
    }
    if (f.linkage) {
      const lk = el("p", null, "linkage");
      [["Source", f.linkage.source], ["Pathway", f.linkage.pathway], ["Receptor", f.linkage.receptor]].filter(([, v]) => v)
        .forEach(([k, v], i) => { if (i) lk.append(document.createTextNode(" → ")); lk.append(el("b", `${k}: `), document.createTextNode(v)); });
      lk.append(document.createTextNode(` (${f.linkage.rating} linkage)`));
      what.append(lk);
    }
    if (f.next_step) { const nx = el("p", null, "next"); nx.append(el("b", "Next step: "), document.createTextNode(f.next_step)); what.append(nx); }
    const rating = el("td", null, "rating");
    if (f.relevance) {
      // The class and why, from code; the source note in place of a confidence (package E).
      rating.append(el("span", f.relevance_badge));
      if (!compact) rating.append(el("span", relevanceLine(f.relevance, U.dist), "rl"));
      if (f.source_note && !compact) what.append(el("p", f.source_note, "srcnote"));
    } else {
      rating.append(el("span", `Severity ${f.severity}`), el("span", `Confidence ${f.confidence}${f.confidence_capped ? " (capped)" : ""}`));
      if (f.confidence_capped) rating.title = `Confidence ${f.confidence_capped}`;
    }
    tr.append(el("td", f.id, "id"), what, rating, el("td", f.relation === SEARCH_BAND ? "in the search area" : km(f.nearest_km), "dist"));
    t.tBodies[0].append(tr);
  }
  return t;
}

// A report map's figure: the map (an SVG from the map engine, or a live map if the engine can't run), caption, key.
function reportFigure(id, caption) {
  const fig = el("figure", null, "report-map");
  const box = el("div", null, "rmap"); box.id = id;
  const img = el("img"); img.alt = caption; img.hidden = true;
  const key = el("ul", null, "key");
  fig.append(box, img, el("figcaption", caption), key);
  return { fig, box, img, key, caption };
}
// A topic's checks, one line each: found, none found or not checked.
function checkLines(items) {
  const dl = el("dl", null, "lines checklines");
  for (const c of items) {
    const dt = el("dt", c.label); if (c.must) dt.append(el("span", " must", "must"));
    const dd = el("dd", U.localise(c.line), c.state === "not_checked" ? "failed" : c.state);
    if (c.partly) dd.append(el("div", U.localise(c.partly), "made"));
    dl.append(dt, dd);
  }
  return dl;
}
// The legend under a report map: only what draws in its frame (the engine's legend).
// Page 1's key (Rob, 29 Nov): topic headings only, each with its finding numbers and what each is (from the
// finding's check, in code), in the card's order; the layers behind each topic are on its own page.
function keyFrom(plan, key, { run = null } = {}) {
  key.replaceChildren();
  if (run) {
    const byTopic = new Map();
    for (const f of run.flags || []) {
      const t = topicOf(f.theme || f.topic); if (!t) continue;
      if (!byTopic.has(t)) byTopic.set(t, []);
      byTopic.get(t).push(`${f.id}${f.relevance?.label ? ` ${inSentence(shortLabel(f.relevance.label))}` : ""}`);
    }
    const entries = [...plan.legend.filter((e) => e.kind !== "topic"),
      ...[...byTopic].map(([t, fs]) => ({ kind: "topic", colour: topicInfo(t).colour, label: `${topicInfo(t).label}: ${fs.join("; ")}`, topic: topicInfo(t).label })),
      ...plan.legend.filter((e) => e.kind === "topic" && ![...byTopic.keys()].some((t) => topicInfo(t).label === e.topic)).map((e) => ({ ...e, label: e.topic }))];
    for (const e of entries) {
      const li = el("li"); const sw = el("span", null, `sw ${e.kind === "site" ? "site" : e.kind === "band" ? "ring" : ""}`);
      if (e.kind === "topic") sw.style.background = e.colour;
      li.append(sw, document.createTextNode(e.label)); key.append(li);
    }
    return;
  }
  for (const e of plan.legend) {
    const li = el("li"); const sw = el("span", null, `sw ${e.kind === "site" ? "site" : e.kind === "band" ? "ring" : ""}`);
    if (e.kind === "topic") sw.style.background = e.colour;
    li.append(sw, document.createTextNode(e.label)); key.append(li);
  }
}
// Draws page 1's map and each topic's in the run's presentation CRS (invariant 10) with the map engine: plain at once,
// then the basemaps one at a time (one MapLibre in memory, as the series). Without a presentation CRS, or if its
// projector can't be made, the old live maps (Web Mercator, for display) stand in, and the page says so.
async function reportMaps(record, p1, topics, { site, evid, searchArea }) {
  const r = record.tobler_run;
  let projector = null, why = "";
  if (r.presentation_crs?.code) {
    // The registry is read through the Worker; if it doesn't answer in 15 s, the live maps stand in rather than a blank page.
    const late = new Promise((_, no) => setTimeout(() => no(new Error("the coordinate registry didn't answer in time")), 15000));
    try { projector = await Promise.race([projectorFor(r.presentation_crs, { grids: await asset("catalogue/grids.json"), epsg: epsgViaWorker }), late]); }
    catch (e) { why = e.message || String(e); }
  } else why = "this run was made before runs recorded a coordinate system";
  if (!projector) {
    window.__report.engine = `fallback: ${why}`;
    const live = (f, opts) => {
      f.box.className = "map"; f.img.hidden = false;
      f.fig.querySelector("figcaption").textContent = `${f.caption} Shown in Web Mercator (${why}).`;
      // The key: the site, the bands if drawn, and each topic drawn.
      const topics = [...new Set(opts.evidence.map((e) => topicOf(e.properties.theme)))];
      f.key.replaceChildren(...[["site", searchArea ? "The search area" : "The site"], ...(opts.rings.length ? [["ring", "Distance bands"]] : []), ...topics.map((t) => [t, topicInfo(t).label])].map(([t, label]) => {
        const li = el("li"); const sw = el("span", null, `sw ${t === "site" || t === "ring" ? t : ""}`);
        if (t !== "site" && t !== "ring") sw.style.background = topicInfo(t).colour;
        li.append(sw, document.createTextNode(label)); return li;
      }));
      return drawMap(f, opts);
    };
    const labels = findingLabels(record);
    const jobs = [live(p1, { site, rings: runRings(r, U.getUnits()), evidence: evid.filter((f) => !f.properties.surrounds), labels, searchArea })];
    for (const t of topics) {
      const ev = evid.filter((f) => topicOf(f.properties.theme) === t.topic);
      jobs.push(live(t.fig, { site, rings: [], evidence: ev, labels: { ...labels, features: labels.features.filter((l) => topicOf(l.properties.theme) === t.topic) }, searchArea }));
    }
    await Promise.allSettled(jobs);
    return;
  }
  const printed = new Date().toISOString();
  const list = [{ fig: p1, plan: planSheet({ ...sheetInputs(record, { kind: "around", printed }), frame: FRAME_P1, label_mm: P1_LABEL_MM }, projector) },
    ...topics.map((t) => ({ fig: t.fig, plan: planSheet({ ...sheetInputs(record, { kind: "topic", topic: t.topic, printed }), frame: FRAME_TOPIC }, projector) }))];
  list.forEach((m, i) => { m.fig.box.innerHTML = reportMapSvg(m.plan, { id: `m${i}` }); keyFrom(m.plan, m.fig.key, i === 0 ? { run: r } : {}); });
  window.__report.engine = "engine";
  window.__report.plans = list.map((m) => ({ scale: m.plan.scale, labels: m.plan.labels.length, bar: m.plan.bar?.corner, arrow: m.plan.arrow.corner }));
  const failed = [];
  let styleGone = null;
  for (const [i, m] of list.entries()) {
    // Once the style itself has failed, the rest would too: each map says so without another wait.
    const bm = styleGone ? { error: styleGone } : await drawBasemap({ maplibregl: window.maplibregl, style: BASEMAP, ground: m.plan.ground, frame: m.plan.frame, inverse: projector.inverse });
    if (bm.styleFailed) styleGone = bm.error;
    if (bm.error) failed.push(bm.error);
    m.fig.box.innerHTML = reportMapSvg(m.plan, { id: `m${i}`, basemap: bm.error ? { missing: bm.error } : { href: bm.href, attribution: ATTRIBUTION } });
    const cap = m.fig.fig.querySelector("figcaption");
    cap.textContent = `${m.fig.caption} ${bm.error ? "Basemap not drawn." : "Basemap: OpenFreeMap, © OpenStreetMap contributors."}`;
    await new Promise((ok) => setTimeout(ok, 0));
  }
  window.__report.basemaps = failed.length ? `failed: ${failed.join("; ")}` : "drawn";
}

// The area budget in the report: the table (gross, deductions, net, soft), what wasn't checked, and its map.
function budgetSection(r, sec, searchArea) {
  const b = r.budget;
  sec.append(el("h2", "Area budget"));
  sec.append(el("p", `For a ${b.asset_label}${b.asset_assumed ? " (no asset type was given, so general rules)" : ""}, on the site's outline. Each row's reason and source are beside it.`));
  const pct = (v) => (v >= 0.995 ? "100%" : v > 0 && v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);
  const t = el("table", null, "budget");
  const hr = el("tr"); [["", ""], ["ha", "num"], ["% of gross", "num"], ["Why", "why"]].forEach(([h, c]) => hr.append(el("th", h, c)));
  t.append(el("thead"), el("tbody")); t.tHead.append(hr);
  const row = (cls, label, ha, share, why = "", topic = null) => {
    const tr = el("tr", null, cls);
    const td = el("td");
    if (topic) { const sw = el("span", null, "sw"); sw.style.background = topicInfo(topic).colour; td.append(sw); }
    td.append(document.createTextNode(label));
    tr.append(td, el("td", ha, "num"), el("td", share, "num"), el("td", why, "why"));
    t.tBodies[0].append(tr);
  };
  const src = (x) => (x.source || []).map((y) => y.publisher || y.dataset).filter(Boolean).join("; ");
  row("gross", "Gross site area", U.hectares(b.gross_ha), "100%");
  for (const x of b.rows.filter((y) => y.state === "found" && y.ha > 0)) row(`minus ${x.kind}`, `− ${x.label}${x.buffer_m ? ` + ${x.buffer_m} m` : ""}`, U.hectares(x.ha), pct(x.share), [x.reason, x.changed ? `Changed: ${x.changed}.` : (x.buffer_m && x.distance ? `Distance: ${distanceNote(x.distance)}` : ""), src(x) ? `Source: ${src(x)}.` : ""].filter(Boolean).join(" "), x.topic);
  const nw = netWords(b, { ha: U.hectares });
  row(`net ${nw.bound}`, nw.label, nw.figure, nw.share.replace("under 1%", "<1%"), nw.note);
  const soft = b.soft.filter((y) => y.state === "found" && y.ha > 0);
  if (soft.length) {
    row("softhead", "Of which, usable at a cost", U.hectares(b.soft_ha), "");
    for (const x of soft) row("soft", x.label, U.hectares(x.ha), pct(x.share), [x.reason, src(x) ? `Source: ${src(x)}.` : ""].filter(Boolean).join(" "), x.topic);
  }
  sec.append(t);
  const nc = [...b.rows, ...b.soft].filter((x) => x.state === "not_checked");
  if (nc.length) sec.append(el("p", `Not checked: ${nc.map((x) => `${x.label.toLowerCase()} (${x.why})`).join("; ")}. Not checked is not the same as none.`, "nc"));
  const clear = [...b.rows, ...b.soft].filter((x) => x.state === "none" || (x.state === "found" && !(x.ha > 0)));
  if (clear.length) sec.append(el("p", `Checked, nothing taken off: ${clear.map((x) => x.label.toLowerCase()).join(", ")}.`, "made"));
  if (b.changes?.length) sec.append(el("p", `Changes the person asked for: ${b.changes.join("; ")}.`, "made"));
  if (b.notes?.length) sec.append(el("p", `Distances: ${b.notes.join("; ")}.`, "made"));
  const centre = [...b.rows, ...b.soft].filter((x) => x.centre_only);
  if (centre.length) sec.append(el("p", `Mapped only as a centre point in OpenStreetMap, so their area isn't counted: ${centre.map((x) => `${x.label.toLowerCase()} (${x.centre_only})`).join(", ")}.`, "made"));
  const topics = [...new Set([...b.rows, ...b.soft].filter((x) => x.ha > 0 && x.topic).map((x) => topicOf(x.topic)))];
  // No net outline when the net wasn't worked out (the run doesn't draw one); "at most" says so in the key.
  const fig = figure("budget-map", `${nw.map_label ? "What's left (outlined in blue) and what" : "What"} was taken off, by topic. Soft constraints are dashed. Shapes are simplified for display.`,
    [["site", "The site"], ...(nw.map_label ? [["net", nw.map_label]] : []), ...topics.map((x) => [x, topicInfo(x).label])]);
  sec.append(fig.fig);
  return fig;
}

function figure(id, caption, key) {
  const fig = el("figure");
  const box = el("div", null, "map"); box.id = id;
  const img = el("img"); img.alt = caption;
  const cap = el("figcaption", caption);
  const k = el("ul", null, "key");
  for (const [t, label] of key) {
    const li = el("li"); const sw = el("span", null, `sw ${t === "site" || t === "ring" || t === "net" ? t : ""}`);
    if (t !== "site" && t !== "ring" && t !== "net") sw.style.background = topicInfo(t).colour;
    li.append(sw, document.createTextNode(label)); k.append(li);
  }
  fig.append(box, img, cap, k);
  return { fig, box, img };
}

// A map that stays still enough to print: drawn once, fitted to what it shows, then copied into a picture with the
// labels painted on, for the PDF. Falls back to a plain outline map if the basemap can't be reached.
function drawMap(f, { site, rings, evidence, labels, searchArea = false, budget = null }) {
  return new Promise((resolve) => {
    const map = new maplibregl.Map({ container: f.box, style: BASEMAP, attributionControl: false, preserveDrawingBuffer: true, interactive: true, cooperativeGestures: true, fadeDuration: 0 });
    window.__report.maps.push(map);
    captures.push({ map, img: f.img, labels });
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    setTimeout(finish, 20000);
    let started = false;
    const start = () => {
      if (started) return; started = true;
      const ringFs = rings.filter((v) => v > 0).map((v) => { const b = turf.buffer(site, v, { units: "kilometers", steps: 48 }); return b; });
      const colour = colourExpression();
      map.addSource("ev", { type: "geojson", data: turf.featureCollection(evidence) });
      map.addLayer({ id: "ev-fill", type: "fill", source: "ev", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]], paint: { "fill-color": colour, "fill-opacity": ["case", ["==", ["get", "surrounds"], true], 0.03, 0.14] } });
      map.addLayer({ id: "ev-line", type: "line", source: "ev", filter: ["!=", ["geometry-type"], "Point"], paint: { "line-color": colour, "line-width": 2 } });
      map.addLayer({ id: "ev-pt", type: "circle", source: "ev", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 5, "circle-color": colour, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      if (budget) {
        map.addSource("budget", { type: "geojson", data: turf.featureCollection(budget) });
        map.addLayer({ id: "b-taken", type: "fill", source: "budget", filter: ["==", ["get", "part"], "taken"], paint: { "fill-color": colour, "fill-opacity": 0.45 } });
        map.addLayer({ id: "b-net", type: "fill", source: "budget", filter: ["==", ["get", "part"], "net"], paint: { "fill-color": NET, "fill-opacity": 0.18 } });
        map.addLayer({ id: "b-soft", type: "line", source: "budget", filter: ["==", ["get", "part"], "soft"], paint: { "line-color": colour, "line-width": 1.6, "line-dasharray": [2, 2] } });
        map.addLayer({ id: "b-net-line", type: "line", source: "budget", filter: ["==", ["get", "part"], "net"], paint: { "line-color": NET, "line-width": 2.4 } });
      }
      map.addSource("rings", { type: "geojson", data: turf.featureCollection(ringFs) });
      map.addLayer({ id: "rings", type: "line", source: "rings", paint: { "line-color": INK, "line-width": 1, "line-opacity": 0.5, "line-dasharray": [3, 3] } });
      map.addSource("site", { type: "geojson", data: site || turf.featureCollection([]) });
      map.addLayer({ id: "site-fill", type: "fill", source: "site", filter: ["!=", ["geometry-type"], "Point"], paint: { "fill-color": SITE, "fill-opacity": searchArea ? 0.05 : 0.12 } });
      map.addLayer({ id: "site-line", type: "line", source: "site", paint: { "line-color": SITE, "line-width": searchArea ? 2 : 2.5, ...(searchArea ? { "line-dasharray": [3, 2] } : {}) } });
      map.addLayer({ id: "site-pt", type: "circle", source: "site", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 6, "circle-color": SITE, "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
      // Fit: the outer ring, or the site and the labelled evidence (wide areas the site lies within don't count).
      const near = evidence.filter((e) => !e.properties.surrounds);
      const fitTo = ringFs.length ? ringFs.at(-1) : turf.featureCollection([site, ...(labels?.features || []), ...near.filter((e) => e.geometry.type === "Point")].filter(Boolean));
      const b = turf.bbox(fitTo);
      if (b.every(Number.isFinite)) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 36, maxZoom: 15, animate: false });
      for (const l of labels?.features || []) new maplibregl.Marker({ element: el("div", l.properties.label, "map-label"), anchor: "bottom", offset: [0, -6] }).setLngLat(l.geometry.coordinates).addTo(map);
      map.once("idle", () => { capture(map, f.img, labels); finish(); });
    };
    map.once("style.load", start);
    map.on("error", async (e) => {
      if (started || !/style|fetch|Failed|NetworkError/i.test(String(e?.error?.message || ""))) return;
      const countries = await fetch("data/ref/countries.json").then((x) => x.json()).catch(() => null);
      map.setStyle({ version: 8, sources: countries ? { ne: { type: "geojson", data: countries } } : {},
        layers: [{ id: "bg", type: "background", paint: { "background-color": "#dce7ea" } }, ...(countries ? [{ id: "land", type: "fill", source: "ne", paint: { "fill-color": "#f6f7f5" } }] : [])] });
      map.once("style.load", start);
    });
  });
}

// The map as a picture for print, with the finding labels painted where the markers sit.
function capture(map, img, labels) {
  try {
    const gl = map.getCanvas();
    const c = document.createElement("canvas");
    c.width = gl.width; c.height = gl.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(gl, 0, 0);
    const dpr = gl.width / gl.clientWidth || 1;
    // Finding labels sized for paper (Rob, 4 Dec: readable on page 1): about 9 pt at the A4 map's width, whatever the
    // screen's width was. `k` scales the label box with the type.
    const px = Math.max(11, gl.clientWidth * 0.0175), k = px / 11;
    ctx.font = `700 ${px * dpr}px "Public Sans", system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    // Labels that would overlap are stacked upwards, so each number stays readable.
    const drawn = [];
    const hits = (a) => drawn.some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
    for (const l of labels?.features || []) {
      const p = map.project(l.geometry.coordinates);
      const text = l.properties.label;
      const w = ctx.measureText(text).width + 12 * k * dpr, h = 18 * k * dpr;
      const x = p.x * dpr - w / 2;
      let y = p.y * dpr - 6 * dpr - h;
      for (let n = 0; n < 6 && hits({ x, y, w, h }); n++) y -= h + 3 * dpr;
      drawn.push({ x, y, w, h });
      ctx.fillStyle = "#fff"; ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * k * dpr;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 9 * k * dpr); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK; ctx.fillText(text, x + 6 * k * dpr, y + h / 2);
    }
    img.src = c.toDataURL("image/png");
  } catch { /* a tainted or lost canvas: the print falls back to no picture */ }
}

