// The report page (report.html): reads a run from the link's # part (js/share.js) and draws the report. On screen it's
// a web page with live maps; printed or saved as PDF it's an A4 report, with the maps as pictures (labels drawn in).
import { setMarked, statePieces } from "./statebadge.js";
import { whereWords, precisionNote } from "./relation.js";
import * as turf from "./vendor/turf.js";
import * as U from "./units.js";
import { experimentalLine } from "./countryconfig.js";
import { topicOf, topicInfo, colourExpression } from "./findings.js";
import { decodeRun } from "./share.js";
import { wireActions, paintRunBar } from "./runbar.js";
import { canBrief } from "./briefing.js";
import { makeBriefing, sentencesOf } from "./briefingsource.js";
import { createVoice, voiceOn, voiceSupported, asksFirst, secondsLeft, leftWords } from "./voiceclient.js";
import { runDistancesLine, runRings, changesLine } from "./reach.js";
import { DISCLAIMER } from "./disclaimer.js";
import { seaLines, seaMatters } from "./seavalues.js";
import { whereText, searchHeadline, SEARCH_BAND } from "./siterole.js";
import { elevationLine } from "./elevation.js";
import { relevanceLine, isRelevanceRun, inSentence, shortLabel } from "./relevance.js";
import { findingLabels, findingRows, evidenceRows, sourcesOf, gapsOf, checksOf, decisionText, summaryBlocks, changeLog, pageOne, topicPages, reportHeadline, sourceGroups, sourcesOnce } from "./report.js";
import { distanceNote, netWords, budgetGaps } from "./developable.js";
import { presentationLine } from "./presentation.js";
import { openRun, pageCode, pageRef } from "./runsource.js";
import { projectorFor } from "./presentation.js";
import { epsgViaWorker, atlasViaWorker } from "./atlasclient.js";
import { planSheet, sheetInputs, reportMapSvg } from "./mapsheet.js";
import { drawBasemap, basemapRenderer } from "./basemapwarp.js";
import { attributionLines, lookUpAttributions, BASEMAP_LINE } from "./attribution.js";
import * as M from "./measure.js";
import { isDeskStudy } from "./deskreport.js";
import { drawDeskReport } from "./deskreportview.js";
import { isBetaHost, oldMapPictures } from "./config.js";
import { withOutlines, OPEN_SIDE } from "./collect.js";
import { releaseWords, checkedRelease, LOCAL } from "./release.js";

// The configuration files a run used (step 1b, 6 Dec): ", configuration uk 9-bf9aefb1 (evaluated: practice, layers);
// world 9-bf9aefb1 (draft: layers)". Older runs have none.
const configWords = (cs) => (Array.isArray(cs) && cs.length
  ? `, configuration ${cs.map((c) => `${c.country} ${c.version} (${c.status}: ${(c.for || []).join(", ")})`).join("; ")}` : "");

const $ = (id) => document.getElementById(id);
import { BASEMAP, BASEMAP_CREDIT } from "./basemap.js";
const ATTRIBUTION = BASEMAP_CREDIT; // js/basemap.js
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
// Inside the workspace (the Report tab, report.html?embed=1; 18 Dec): the workspace's tabs are the views and its strip
// says when the run is out of date, so the page drops its own switch and on-screen note (both still print).
const EMBED = pageRef().embedded;
if (EMBED) document.documentElement.classList.add("embed");
const pending = [];
window.__report = { ready: false, maps: [], embedded: EMBED };

// Maps in a hidden tab don't draw until it's shown, so any picture still missing is taken just before printing.
const captures = [];
const captureMissing = () => captures.forEach((c) => { if (!c.img.src && c.map.loaded()) capture(c.map, c.img, c.labels); });
$("print").addEventListener("click", async () => { await Promise.allSettled(pending); captureMissing(); await new Promise((ok) => setTimeout(ok, 150)); window.print(); });
addEventListener("beforeprint", captureMissing);
// Copy link and Download data are the run bar's (js/runbar.js), the same on the report and the briefing (4 Dec).
wireActions({ asset, page: window.__report, current: "report" });

// The statements the licences ask for, grouped by publisher (U4, 19 Dec): a publisher's name once, then its words; the
// lines that name no one publisher (OpenStreetMap, the OGL) after. A template's "[insert year]" or "(year)" is given
// the year the data was queried. Page text only: the statements' own words are otherwise as the publisher gives them.
function paintAttribution(box, sources, attributions = null, year = "") {
  const lines = attributionLines(sources, { attributions }).map((l) => ({ ...l, text: withYear(l.text, year) }));
  if (!lines.length) { box.replaceChildren(el("p", "No layers were read for this analysis.")); window.__report.attribution = []; return; }
  const byWho = new Map(), loose = [];
  for (const l of lines) {
    // The licence's own lines (the OGL with its sources, OpenStreetMap) name their publishers already: said as they are.
    if (l.from === "licence" || l.publishers.length !== 1) { loose.push(l); continue; }
    const who = l.publishers[0];
    // A credit ("Layer: Publisher (licence).") under its publisher's name says the layer and licence only.
    const text = l.from === "credit" ? l.text.replace(`: ${who} (`, " (") : l.text;
    if (!byWho.has(who)) byWho.set(who, []);
    byWho.get(who).push(text);
  }
  const dl = el("dl", null, "lines attrib-lines");
  for (const [who, texts] of [...byWho].sort((a, b) => a[0].localeCompare(b[0]))) dl.append(el("dt", who), el("dd", texts.join(" ")));
  box.replaceChildren(...(byWho.size ? [dl] : []), ...loose.map((l) => el("p", l.text)));
  window.__report.attribution = lines.map((l) => l.text);
}
// Sources, licences and attribution as one list (sourcesOnce, js/report.js), for the contamination report's new shape.
function paintSourcesOnce(box, record, attributions = null) {
  const year = queriedYear(record), lines = attributionLines(sourcesOf(record), { attributions }).map((l) => ({ ...l, text: withYear(l.text, year) }));
  const { entries, closing } = sourcesOnce(record, lines), dl = el("dl", null, "lines attrib-lines");
  for (const e of entries) {
    const dd = el("dd");
    for (const i of e.items) dd.append(el("div", `${i.layers}. ${i.licence.replace(/\.$/, "")}.`));
    for (const t of e.statements) dd.append(el("div", t));
    dl.append(el("dt", e.publisher), dd);
  }
  box.replaceChildren(...(entries.length ? [dl] : [el("p", "No layers were read for this analysis.")]), ...closing.map((t) => el("p", t)));
  window.__report.attribution = lines.map((l) => l.text);
}
function sourcesOnceSection(record) {
  const sec = el("section", null, "sources once"), box = el("div", null, "attribution");
  sec.append(el("h2", "Sources and licences"), box, el("p", BASEMAP_LINE, "made"));
  paintSourcesOnce(box, record);
  attributionFor(record).then((m) => { if (m.size) paintSourcesOnce(box, record, m); }).catch(() => {});
  return sec;
}
// "[insert year]", "[year]", "(year)", "<year>": the query year, or taken out when there's none.
function withYear(text, year) {
  const t = String(text).replace(/\[\s*(?:insert\s+)?year\s*\]|\(\s*(?:insert\s+)?year\s*\)|<\s*year\s*>/gi, year || "");
  return year ? t : t.replace(/\s{2,}/g, " ").replace(/\s+([.,;])/g, "$1");
}
// The day or days the data was queried, from the layers' own dates (else the run's): "18 Dec 2026", "18 to 19 Dec 2026".
function queriedDays(record) {
  const ds = [...new Set(sourcesOf(record).map((x) => String(x.checked_at || "").slice(0, 10)).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)))].sort();
  if (!ds.length && record.tobler_run?.finished_at) ds.push(String(record.tobler_run.finished_at).slice(0, 10));
  return ds;
}
function queriedLine(record) {
  const ds = queriedDays(record);
  const day = (d, opts) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
  if (!ds.length) return "";
  if (ds.length === 1) return day(ds[0], { day: "numeric", month: "short", year: "numeric" });
  const [a, b] = [ds[0], ds.at(-1)];
  return a.slice(0, 7) === b.slice(0, 7) ? `${day(a, { day: "numeric" })} to ${day(b, { day: "numeric", month: "short", year: "numeric" })}` : `${day(a, { day: "numeric", month: "short", year: "numeric" })} to ${day(b, { day: "numeric", month: "short", year: "numeric" })}`;
}
function queriedYear(record) { return (queriedDays(record).at(-1) || "").slice(0, 4); }
// The publishers' statements by dataset, from the atlas; the run's sources with their atlas ids come from the pack's list.
const lookedUp = new WeakMap(); // asked once a record, however many lists use it
function attributionFor(record) { if (!lookedUp.has(record)) lookedUp.set(record, lookUpFor(record)); return lookedUp.get(record); }
async function lookUpFor(record) {
  const D = await import("./datapack.js");
  const m = await lookUpAttributions(D.sourcesOfRun(record), atlasViaWorker, { layers: record.tobler_run?.layers || null });
  window.__report.attributionLookedUp = m.size;
  return m;
}

try {
  const code = await pageCode();
  if (!code) throw new Error("This page shows a constraints screening report from a link. Open an analysis card in Tobler and choose Report.");
  // The whole run when opened from Tobler (?p), else the link's run (js/runsource.js), as the sheets and the download.
  const { record, full, deleted } = await openRun(code, pageRef());
  window.__report.full = full;
  render(record);
  // Its site was deleted (20 Dec): this is only what the link itself carries.
  if (deleted) main.prepend(el("p", "You deleted the site this analysis was made for. This is the copy the link carries; it isn't saved in your account any more.", "note deleted-note"));
  // The map series (step 2c) opens from here, not the run card (Rob, 29 Nov): for screens that recorded a presentation
  // CRS, not an area budget. ?p travels with it, so the series draws the whole run from this browser's project.
  // The run bar (Rob, 4 Dec): Map · Report · Briefing, then Map series, Copy link, Download data, the same on the
  // report and the briefing so nothing moves between them; Save as PDF is the report's own, last.
  paintRunBar({ current: "report", record });
  // The voice is made ahead only on a page of its own: inside the workspace the page isn't cross-origin isolated (an
  // iframe can't be unless the workspace is), and the workspace fetches the voice ahead itself (js/ws/voiceprefetch.js).
  if (canBrief(record) && !EMBED) voiceAhead(record);
} catch (e) {
  try { paintRunBar({ current: "report", record: null }); } catch { /* the bar is optional here */ }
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
  const KEPT = " Each sentence is saved as it's made: close this tab and it carries on from there next time.";
  const watch = document.querySelector('#views [data-view="briefing"]');
  if (!watch) return;
  const say = (t, title) => { note.textContent = t; watch.title = title; if (!note.isConnected) watch.append(note); };
  const tab = tabTitle();
  try {
    const get = (p) => fetch(ASSETS[p] || p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; });
    const { briefing, check } = await makeBriefing(record, { get, units: UNITS });
    if (!check.ok) return;
    const voice = createVoice({ get, onState: (st) => { if (st.state === "loading" && st.total) { const pc = Math.round((100 * st.loaded) / st.total); say(`voice download ${pc}%`, `Downloading the briefing's voice (93 MB, once; saved in this browser).${KEPT}`); tab.show(`Voice download ${pc}%`); } } });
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
    note.remove(); watch.title = "A two-to-three-minute walk through this analysis (captions; the voice couldn't be made here)";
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
  const kindLabel = r.study?.label || "Constraints screening";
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
  else decision.append(el("span", "No overall decision was recorded for this analysis.", "none"));
  const searchArea = s.role === "search_area";
  const searchNote = searchArea ? el("p", U.localise(searchHeadline(s)), "search-note") : null;
  // NL, AU and the US are experimental (H1): the same line as the run card and MCP, from js/countryconfig.js.
  const expLine = experimentalLine(r.config);
  const expNote = expLine ? el("p", expLine, "experimental-note") : null;
  // Out of date (js/outofdate.js): the site was edited after this run, or a later run replaced it. Said first.
  const od = r.out_of_date;
  const oldNote = od ? el("p", U.localise(od.replaced_by
    ? `Replaced: the site was edited after this analysis (${od.change}) and screened again as ${od.replaced_by}. This report shows the earlier outline's findings.`
    : `Out of date: the site was edited after this analysis (${od.change}). The findings are for the earlier outline.`), "outdated-note") : null;
  const replNote = r.replaces ? el("p", `Replaces ${r.replaces.run}: ${r.replaces.why}.`, "replaces-note")
    : r.follows ? el("p", `${r.follows.why.charAt(0).toUpperCase()}${r.follows.why.slice(1)}; ${r.follows.run} still stands.`, "replaces-note") : null;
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
  if (!r.study) fact("Planned", `${s.asset_label}${s.asset_from?.by === "words" && s.asset_from.words && !s.asset_from.general ? ` (from the request: “${s.asset_from.words}”)` : s.asset_assumed ? " (assumed)" : ""}${s.stage ? `; stage ${s.stage}` : ""}${s.outside_profile ? `. ${s.outside_profile}` : ""}`);
  fact("Screened", r.extent === "inside" ? "Inside the area only (the surroundings weren't screened)." : U.localise(`${s.footprint}; ${runDistancesLine(r)}.`));
  // Where the distances came from: the scale and why, an asset with no row, the asset's extensions, the person's changes.
  fact("Why these distances", r.reach
    ? U.localise([`Screened at ${r.reach.scale} scale: ${r.reach.scale_why}.`, r.reach.asset?.note || "",
      r.reach.extended?.length ? `Extended for ${r.reach.asset.label}: ${r.reach.extended.map((e) => `${e.label} from ${e.from_km} km to ${e.to_km} km`).join("; ")} (${[...new Set(r.reach.extended.map((e) => `${e.why}; source: ${e.source}`))].join(". ")}).` : "",
      changesLine(r.reach), r.reach.not_used?.length ? `Not used: ${r.reach.not_used.map((n) => n.line).join("; ")}.` : ""].filter(Boolean).join(" "))
    : (r.distances?.reasons || []).slice(0, 3).join("; "));
  if (seaMatters(r)) fact("At sea", U.localise(seaLines(r.sea).join(" ")));
  if (r.elevation?.significance) fact("Elevation", U.localise(elevationLine(r.elevation, r.elevation.significance)));
  fact("Data queried", queriedLine(record));
  siteSec.append(facts);
  const siteFig = figure("site-map", searchArea
    ? `The search area and the distances screened. The site's outline wasn't found, so the dashed outline is where it probably is, not its boundary; dashed rings are ${r.reach ? "the reporting bands, out to the furthest any check looked" : "the near, close and wider bands"}.`
    : r.budget ? "The site." // its margins are a few metres: no rings to draw
    : `The site and the distances screened. The site is outlined; dashed rings are ${r.reach ? "the reporting bands, out to the furthest any check looked" : "the near, close and wider bands"}.`,
    [["site", searchArea ? "The search area" : "The site"], ...(r.budget ? [] : [["ring", "Distance bands"]])]);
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
    ckSec.append(el("p", `${cv.summary.replace(/^Checks: (\d+)/, (m, n) => `${n} check${n === "1" ? "" : "s"}`)}, measured by Tobler${r.budget ? "" : " before the AI review"}, at ${cv.scale || "the"} scale. Each looks out to its own distance from the site's edge. "Must" marks a check its theme can't be called clear without. "Not checked" is not the same as "none found". ${r.checks_merge_shapes === false ? "The same site in two publishers' layers is counted once only by its code or name (the shape match was switched off)." : "The same site in two publishers' layers is counted once, by its code, its name or the same shape."}`));
    const t = el("table", null, "checks");
    const hr = el("tr"); [["Check", ""], ["Result", ""], ["Source", "src"]].forEach(([h, c]) => hr.append(el("th", h, c)));
    t.append(el("thead"), el("tbody")); t.tHead.append(hr);
    for (const g of cv.groups) {
      const gr = el("tr", null, "topic"); const td = el("td", g.label); td.colSpan = 3; gr.append(td); t.tBodies[0].append(gr);
      for (const c of g.items) {
        const tr = el("tr", null, c.state === "not_checked" ? "failed" : c.state);
        const name = el("td", c.label); if (c.must) name.append(el("span", " must", "must"));
        if (c.source) name.append(el("div", c.source, "made src-inline")); // the source column folds in here on a phone
        const res = setMarked(el("td", null, "res"), c.line); if (c.partly) res.append(setMarked(el("div", null, "made"), U.localise(c.partly)));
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
    tr.append(src, setMarked(el("td", null, "res"), x.result), el("td", x.when, "when"), el("td", x.licence, "lic"));
    ct.tBodies[0].append(tr);
  }
  evSec.append(ct);
  const groups = r.budget ? { couldnt: [], nodata: [], caveat: [] } : gapsOf(r); // a budget's are beside its table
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
  meth.append(el("p", `Method: ${r.skill?.name} ${r.skill?.version}${r.industry ? ` (${r.industry} profile)` : ""}${r.screen_config ? `, screen ${r.screen_config.id} ${r.screen_config.version}` : ""}${configWords(r.config)}${r.budget ? "" : `, AI review by ${r.model || "the AI model"}`}${releaseWords(r.release) ? `${r.budget ? ", " : " in "}${releaseWords(r.release)}` : ""}. ${r.method}`));
  meth.append(el("p", r.budget ? "An area budget: each deduction's features come from the checks, within the deduction's buffer; the rules (which deductions, their buffers and why) are the developable area skill's, for the asset type, with any changes the person asked for. Hard constraints, then buffers, then what's avoided by default are taken off in that order, each counted once; soft constraints are measured on what's left and not taken off. No AI reviewed this: it's arithmetic on the data." : r.study ? (r.linkages_opened ? "Each finding is a possible contaminant linkage (a source, a pathway and a receptor). Which ones are listed, and whether each is likely or possible, is settled by Tobler's rule from how strong a source the record is and how far it is from the site; the AI review writes the pathway, the receptor and what to do, from the checks alone," : "Each finding is a possible contaminant linkage (a source, a pathway and a receptor), worked out by AI review from the checks alone,") + " in the shape of the Environment Agency's LCRM Stage 1 desk study. Severity is how much a linkage would matter if it is real; confidence is how sure the evidence is. Open records only: no walkover, no full reading of the historical maps and no commercial search." : isRelevanceRun(r) ? "Findings carry a neutral theme (biodiversity, water, heritage and so on); this is a desk screening, not an EIA or IFC review. Each finding's class is set by Tobler from how its evidence sits against the site: on the site or at its edge (within 50 m), within the distance its check looks out to, dependent on a pathway such as water, within a distance the person widened, or beyond the usual range. Findings are listed in that order, then nearest first. Nothing in the order or the headline is an AI rating." : "Findings carry a neutral theme (biodiversity, water, heritage and so on); this is a desk screening, not an EIA or IFC review. Severity is how much a finding would matter if the evidence is right; confidence is how sure the evidence is."));
  // The run's presentation CRS (invariant 10): the system this report's maps and coordinates are in.
  if (r.presentation_crs?.code) meth.append(el("p", `Coordinates shown in ${presentationLine(r.presentation_crs)}`));
  const held = precisionNote(record.features || [], km);
  if (held) meth.append(el("p", held));
  const log = changeLog(r);
  if (log.length) meth.append(el("p", `Changes: ${log.map((a) => `${a.at}, written for ${km(a.within_km) || "inside the area"}: ${a.flags} findings${a.decision ? `, ${a.decision}` : ""}`).join("; ")}. This report shows the latest.`));
  if (r.shared) meth.append(el("p", `This link holds ${r.shared.evidence}. The full analysis (every feature found, ${r.evidence_total ?? "?"} in all) is in its data download from Tobler.`));
  const src = el("section", null, "sources");
  src.append(el("h2", "Sources and licences"));
  const ul = el("ul");
  // One entry per publisher and licence, its layers after it (Rob, 29 Nov).
  for (const g of sourceGroups(record)) {
    const li = el("li");
    li.append(el("b", g.prefix || g.publisher || "Publisher not stated"));
    const who = g.prefix && g.publisher && g.publisher !== g.prefix ? `${g.publisher}. ` : "";
    li.append(document.createTextNode(`: ${g.layers.join("; ")}${g.note ? ` (${g.note})` : ""}. ${who}${g.licence || "Licence not stated"}.`));
    ul.append(li);
  }
  src.append(ul);
  // Attribution (3 Dec): the statements the licences ask for, said once each. The licence's own wording first; the
  // publishers' own statements replace it when the atlas answers (paintAttribution, after the page is drawn).
  src.append(el("h3", "Attribution"));
  const attrib = el("div", null, "attribution");
  src.append(attrib);
  paintAttribution(attrib, sourcesOf(record), null, queriedYear(record));
  attributionFor(record).then((m) => { if (m.size) paintAttribution(attrib, sourcesOf(record), m, queriedYear(record)); }).catch(() => {});
  src.append(el("p", BASEMAP_LINE, "made"));

  const foot = el("footer");
  foot.append(el("p", r.disclaimer || DISCLAIMER, "disclaimer"), el("p", `Made with ${releaseWords(r.release) || "Tobler"} (asktobler.com) from run ${r.id}, ${when(r.finished_at)}.`, "made"));

  const lead = [...head, ...(oldNote ? [oldNote] : []), ...(expNote ? [expNote] : []), decision, ...(replNote ? [replNote] : []), ...(searchNote ? [searchNote] : [])];
  const site = record.features.find((f) => f.properties.role === "site");
  const evid = record.features.filter((f) => f.properties.role === "evidence");
  // The desk study in the reports' new shape (V3, V7): on the preview, beside today's, until Rob has looked at both.
  if (isDeskStudy(r) && newShapeHere()) {
    shapeSwitch();
    if (newShape()) {
      printFoot(r, s, kindLabel);
      safariMargins();
      siteFig.fig.remove();
      const kit = { brand: brandMark(), el, U, main, state: window.__report, notes: [...(oldNote ? [oldNote] : []), ...(expNote ? [expNote] : []), ...(searchNote ? [searchNote] : [])], queried: queriedLine(record), oldMaps: oldMapPictures(),
        site: siteSec, method: meth, sources: sourcesOnceSection(record), foot, maplibregl: window.maplibregl, basemap: BASEMAP, credit: "OpenFreeMap, © OpenStreetMap contributors.",
        projector: async () => projectorFor(r.presentation_crs, { grids: await asset("catalogue/grids.json"), epsg: epsgViaWorker }) };
      pending.push((async () => {
        kit.ask = await asset("catalogue/industries/energy.json").then((p) => p.skills_offered.find((x) => x.id === r.study.id) || {}).catch(() => ({}));
        await drawDeskReport(record, kit);
      })().catch((e) => { window.__report.error = e.message; main.replaceChildren(el("p", `The report couldn't be drawn (${e.message}).`, "error")); }).finally(() => { window.__report.ready = true; }));
      return;
    }
  }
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
  const p1Map = reportFigure("map-p1", `${searchArea ? "The search area" : "The site"} and what was found around it. Dashed rings are the reporting bands. Numbers are the findings: listed after the summary, with a map per theme after that.`);
  // Page 1's lay-out follows the mock-up Rob reviewed (28 Nov): a masthead, the headline, the map, then two compact
  // columns: on the site and not checked on the left, around the site by band on the right. Lists, not tables.
  const bullets = (items, cls = "") => {
    const ul = el("ul", null, `tight ${cls}`.trim());
    for (const [k, v] of items) { const li = el("li"); li.append(el("b", k), document.createTextNode(v ? `: ${v}` : "")); ul.append(li); }
    return ul;
  };
  const onSec = el("section", null, "on-site");
  onSec.append(el("h2", searchArea ? "In the search area" : "On the site"));
  if (p1.onSite.length) onSec.append(bullets(p1.onSite.map((x) => [x.label, x.line])));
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
  for (const b of p1.around) { aroundSec.append(el("div", b.band, "bandlab")); aroundSec.append(bullets(b.items.map((x) => [x.label, x.line]))); }
  aroundSec.append(el("p", `${cap(U.localise(runDistancesLine(r)))}. ${p1.nothing} check${p1.nothing === 1 ? "" : "s"} found nothing; every check is listed by theme on the pages that follow.`, "made"));
  // The three lists flow through two balanced columns, so a busy run still fits one A4 page.
  const cols = el("div", null, "cols");
  cols.append(onSec, aroundSec, ncSec);
  // The masthead: what was screened, where and when; Tobler's name on the right.
  const rh = el("header", null, "rh");
  const rhText = el("div");
  const area = String(s.summary || "").split(",")[0].trim();
  rhText.append(el("p", kindLabel, "kicker"), el("h1", s.name || "Site"),
    el("p", [r.study ? null : cap(s.asset_label || "") + (s.asset_assumed ? " (assumed)" : ""), /\d/.test(area) ? area : null, s.setting, `screened ${when(r.finished_at)}`, `run ${r.id}`].filter(Boolean).join(" · "), "meta"));
  const brand = brandMark();
  // Tobler's name, and on paper a small QR code to asktobler.com (Rob, 29 Nov: "nice and tidy, as small as practically
  // possible"). A fixed file (img/qr-asktobler.svg, made once with the qrcode package, checked to decode), no library.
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
  if (said) said.append(el("p", "This summary, and the words describing each finding, are written by Tobler's AI review from Tobler's measurements. What was found, where and how far away is measured by Tobler from the published data, and the maps and tables show those measurements as they are. If the two ever disagree, go by the measured figures.", "made ai-note"));
  const pageOneSec = el("section", null, "page-one");
  pageOneSec.append(rh, ...(oldNote ? [oldNote] : []), ...(expNote ? [expNote.cloneNode(true)] : []), decision, ...(replNote ? [replNote] : []), ...(searchNote ? [searchNote] : []), p1Map.fig, ...(said ? [said] : []));
  const listsSec = el("section", null, "page-one p1-lists");
  // A heading for the lists now they follow the summary (Rob, 4 Dec): what's on the site, around it by distance, and
  // what wasn't checked.
  listsSec.append(el("h2", "Findings and distances", "lists-head"), cols);

  const tp = topicPages(r, U.getUnits(), record);
  const topicSecs = tp.pages.map((t, i) => {
    const sec = el("section", null, "topic new-page");
    // One heading over the per-theme pages (Rob, 8 Dec), on the first of them so it doesn't print a page of its own.
    if (i === 0) sec.append(el("h2", "Maps by theme", "group-head"));
    const h = el("h2"); const sw = el("span", null, "sw"); sw.style.background = t.colour; h.append(sw, document.createTextNode(` ${t.label}`)); sec.append(h);
    // A theme with the land itself on the site and no finding (radon, farmland grade, peat; Rob, 9 Dec 20:13) has its
    // map too, so what the site sits on is on a map; said plainly that nothing in it was flagged.
    const fig = reportFigure(`map-${t.topic}`, t.land_only
      ? `${t.label}: what this theme's checks found, including the ground the site itself sits on. Nothing in this theme was flagged. Shapes are simplified for display.`
      : `${t.label}: the features behind this theme's findings, numbered, with other features found shown fainter. Shapes are simplified for display.`);
    sec.append(fig.fig);
    // The findings with their evidence; the separate evidence table repeated them, so it's gone (Rob, 29 Nov).
    if (t.land_only) sec.append(el("p", "No finding in this theme. The map shows what its checks found, with the ground the site itself sits on; the checks' answers are below.", "made"));
    else sec.append(findingsTable(r, findingRows({ ...r, flags: r.flags.filter((f) => topicOf(f.theme || f.topic) === t.topic) }), { compact: true }));
    if (t.checks.length) { sec.append(el("h3", "This theme's checks")); sec.append(checkLines(t.checks)); }
    return { sec, fig, topic: t.topic };
  });
  const restSec = tp.rest.length ? el("section", null, "rest new-page") : null;
  if (restSec) {
    restSec.append(el("h2", "Other themes checked"));
    restSec.append(el("p", "Themes with no finding of their own. A feature found here may still be cited by a finding under another theme; none found is within each check's own distance.", "made"));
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
  // One date line (Rob, 18 Dec; U4): each layer's own date stays in the data pack and the Data tab.
  src.insertBefore(el("p", `Every layer this report and its maps draw on, by publisher, with its licence. Data queried ${queriedLine(record)}. A licence the publisher doesn't state stays "not stated". Check licences before any commercial use.`, "made"), src.children[1]);
  src.classList.add("new-page");

  printFoot(r, s, kindLabel);
  main.replaceChildren(pageOneSec, listsSec, ...topicSecs.map((x) => x.sec), ...(restSec ? [restSec] : []), siteSec, ...(gapSec.childElementCount ? [gapSec] : []), meth, src, foot);
  const done = reportMaps(record, p1Map, topicSecs, { site, evid, searchArea });
  pending.push(done);
  done.finally(() => { window.__report.ready = true; });
}

function brandMark() {
  const brand = el("div", null, "brand");
  const qr = el("img", null, "qr print-only"); qr.src = "img/qr-asktobler.svg"; qr.alt = "QR code: asktobler.com";
  brand.append(el("div", "Tobler", "logo"), qr, el("div", "asktobler.com", "qr-url print-only"));
  return brand;
}
// Tobler's own footer on every printed page, in place of the browser's (Rob, 29 Nov).
function printFoot(r, s, kindLabel) {
  document.querySelector(".print-foot")?.remove();
  const pf = el("div", null, "print-foot");
  const pfl = el("span"); pfl.append(el("b", "Tobler"), document.createTextNode(`${r.release ? (checkedRelease(r.release) === LOCAL ? " (local copy)" : ` ${checkedRelease(r.release)}`) : ""} · screen a site of your own at asktobler.com`));
  pf.append(pfl, el("span", [s.name, kindLabel.toLowerCase(), `screened ${when(r.finished_at)}`].filter(Boolean).join(" · ")));
  document.body.append(pf);
}

// Safari doesn't repeat main's padding on each printed page (box-decoration-break), so a page after the first began at the
// paper's edge (Rob's print, 23 Dec). There the page itself carries the top and bottom margins; every other browser keeps a
// page margin of 0, which is what stops Chrome printing its own header and footer. css/report.css has the other half.
function safariMargins() {
  if (!globalThis.CSS?.supports?.("font", "-apple-system-body") || document.getElementById("safari-print")) return;
  document.documentElement.classList.add("safari-print");
  const st = el("style"); st.id = "safari-print"; st.textContent = "@page { size: A4; margin: 14mm 0 16mm; }"; document.head.append(st);
}

// The new shape is offered on the preview only (and a local copy), as a link between the two; today's stays the default.
function newShapeHere(host = location.hostname) { return isBetaHost(host) || host === "localhost" || host === "127.0.0.1"; }
function newShape() { return new URLSearchParams(location.search).get("shape") === "new"; }
function shapeSwitch() {
  const u = new URL(location.href), on = newShape();
  if (on) u.searchParams.delete("shape"); else u.searchParams.set("shape", "new");
  const a = el("a", on ? "Show today's report" : "Show the new report"); a.href = u.href;
  const p = el("p", null, "shape-switch screen-only"); p.append(document.createTextNode(on ? "You're looking at the new report. " : "There's a new version of this report to compare. "), a);
  main.before(p);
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
      if (f.linkage.doubt) what.append(el("p", `The AI review's doubt: ${f.linkage.doubt}`));
    }
    if (f.next_step) { const nx = el("p", null, "next"); nx.append(el("b", "Next step: "), document.createTextNode(f.next_step)); what.append(nx); }
    const rating = el("td", null, "rating");
    if (f.relevance) {
      // The class and why, from code; the source note in place of a confidence (package E).
      rating.append(el("span", f.relevance_badge));
      if (!compact) rating.append(el("span", relevanceLine(f.relevance, U.dist), "rl"));
      if (f.source_note && !compact) what.append(el("p", f.source_note, "srcnote"));
    } else {
      // An old share link can lack either (C28): what's recorded is said, never "undefined".
      if (f.severity) rating.append(el("span", `Severity ${f.severity}`));
      if (f.confidence) rating.append(el("span", `Confidence ${f.confidence}${f.confidence_capped ? " (capped)" : ""}`));
      if (!f.severity && !f.confidence) rating.append(el("span", "Not rated"));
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
// A topic's checks, one line each: found, none found or not checked. Two or more that found nothing, cleanly (a whole
// answer, no qualifier), share one line with a count (U4, 19 Dec): "Nothing found (3 checks)", each with its distance.
function cleanNone(c) { return c.state === "none" && !c.partly && /^none found\b/.test(c.line) && !statePieces(c.line).some((p) => p.kind); }
function checkLines(items) {
  const dl = el("dl", null, "lines checklines");
  const none = items.filter(cleanNone);
  const folded = none.length >= 2 ? new Set(none) : new Set();
  for (const c of items.filter((x) => !folded.has(x))) {
    const dt = el("dt", c.label); if (c.must) dt.append(el("span", " must", "must"));
    const dd = setMarked(el("dd", null, c.state === "not_checked" ? "failed" : c.state), c.line);
    if (c.partly) dd.append(setMarked(el("div", null, "made"), U.localise(c.partly)));
    dl.append(dt, dd);
  }
  if (folded.size) {
    const dd = el("dd", null, "none folded");
    [...folded].forEach((c, i) => {
      if (i) dd.append(document.createTextNode("; "));
      dd.append(document.createTextNode(c.label));
      if (c.must) dd.append(el("span", " must", "must"));
      dd.append(document.createTextNode(` ${c.line.replace(/^none found\s*/, "")}`.replace(/\s+$/, "")));
    });
    dd.append(document.createTextNode("."));
    dl.append(el("dt", `Nothing found (${folded.size} checks)`), dd);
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
  const t0 = performance.now(), timing = window.__report.timing = { maps: [] };
  let projector = null, why = "";
  if (r.presentation_crs?.code) {
    // The registry is read through the Worker; if it doesn't answer in 15 s, the live maps stand in rather than a blank page.
    const late = new Promise((_, no) => setTimeout(() => no(new Error("the coordinate registry didn't answer in time")), 15000));
    try { projector = await Promise.race([projectorFor(r.presentation_crs, { grids: await asset("catalogue/grids.json"), epsg: epsgViaWorker }), late]); }
    catch (e) { why = e.message || String(e); }
  } else why = "this analysis was made before analyses recorded a coordinate system";
  if (!projector) {
    window.__report.engine = `fallback: ${why}`;
    const live = (f, opts) => {
      f.box.className = "map"; f.img.hidden = false;
      f.fig.querySelector("figcaption").textContent = `${f.caption}${opts.evidence.some((e) => e.properties.cut_box) ? ` ${OPEN_SIDE}` : ""} Shown in Web Mercator (${why}).`;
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
  timing.projector = Math.round(performance.now() - t0);
  const printed = new Date().toISOString();
  const list = [{ fig: p1, plan: planSheet({ ...sheetInputs(record, { kind: "around", printed }), frame: FRAME_P1, label_mm: P1_LABEL_MM }, projector) },
    ...topics.map((t) => ({ fig: t.fig, plan: planSheet({ ...sheetInputs(record, { kind: "topic", topic: t.topic, printed }), frame: FRAME_TOPIC }, projector) }))];
  for (const m of list) if (m.plan.open_sides) { m.fig.caption += ` ${OPEN_SIDE}`; m.fig.fig.querySelector("figcaption").textContent = m.fig.caption; }
  list.forEach((m, i) => { m.fig.box.innerHTML = reportMapSvg(m.plan, { id: `m${i}` }); keyFrom(m.plan, m.fig.key, i === 0 ? { run: r } : {}); });
  window.__report.engine = "engine";
  timing.plain = Math.round(performance.now() - t0);
  window.__report.plans = list.map((m) => ({ scale: m.plan.scale, labels: m.plan.labels.length, bar: m.plan.bar?.corner, arrow: m.plan.arrow.corner }));
  const failed = [];
  // One map engine for every sheet; once the style itself has failed, each later map says so without another wait.
  const renderer = basemapRenderer({ maplibregl: window.maplibregl, style: BASEMAP });
  try { for (const [i, m] of list.entries()) {
    const bm = await drawBasemap({ maplibregl: window.maplibregl, style: BASEMAP, ground: m.plan.ground, frame: m.plan.frame, inverse: projector.inverse, renderer });
    timing.maps.push({ ...(bm.ms || {}), at: Math.round(performance.now() - t0) });
    if (bm.error) failed.push(bm.error);
    m.fig.box.innerHTML = reportMapSvg(m.plan, { id: `m${i}`, basemap: bm.error ? { missing: bm.error } : { href: bm.href, attribution: ATTRIBUTION } });
    const cap = m.fig.fig.querySelector("figcaption");
    cap.textContent = `${m.fig.caption} ${bm.error ? "Basemap not drawn." : "Basemap: OpenFreeMap, © OpenStreetMap contributors."}`;
    await new Promise((ok) => setTimeout(ok, 0));
  } } finally { renderer.close(); }
  window.__report.basemaps = failed.length ? `failed: ${failed.join("; ")}` : "drawn";
}

// The area budget in the report: the table (gross, deductions, net, soft), what wasn't checked, and its map.
function budgetSection(r, sec, searchArea) {
  const b = r.budget;
  sec.append(el("h2", "Area budget"));
  sec.append(el("p", `For a ${b.asset_label}${b.asset_assumed ? " (no asset type was given, so general rules)" : ""}, on the site's outline. Each row's reason and source are beside it.`));
  const pct = (v) => U.percentWords(v, { short: true });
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
  // What wasn't checked, the one list (budgetGaps, 21 Dec): each reason once with the deductions it covers, beside the
  // table it qualifies. The report's later gaps section doesn't repeat it for a budget.
  { const g = budgetGaps(b);
    if (g.lines.length) { const ul = el("ul", null, "nc"); g.lines.forEach((l) => ul.append(el("li", U.localise(l)))); sec.append(el("h3", g.count ? "Not checked" : "Partly checked"), ul, el("p", "Not checked is not the same as none.", "made")); } }
  const clear = [...b.rows, ...b.soft].filter((x) => x.state === "none" || (x.state === "found" && !(x.ha > 0)));
  if (clear.length) sec.append(el("p", `Checked, nothing taken off: ${clear.map((x) => x.label.toLowerCase()).join(", ")}.`, "made"));
  if (b.changes?.length) sec.append(el("p", `Changes the person asked for: ${b.changes.join("; ")}.`, "made"));
  if (b.notes?.length) sec.append(el("p", `Distances: ${b.notes.join("; ")}.`, "made"));
  const centre = [...b.rows, ...b.soft].filter((x) => x.centre_only);
  if (centre.length) sec.append(el("p", `Mapped only as a centre point in OpenStreetMap, so their area isn't counted: ${centre.map((x) => `${x.label.toLowerCase()} (${x.centre_only})`).join(", ")}.`, "made"));
  const topics = [...new Set([...b.rows, ...b.soft].filter((x) => x.ha > 0 && x.topic).map((x) => topicOf(x.topic)))];
  // No net outline when the net wasn't worked out (the run doesn't draw one); "at most" says so in the key.
  const fig = figure("budget-map", `${nw.map_label ? "What's left (outlined in blue) and what" : "What"} was taken off, by theme. Soft constraints are dashed. Shapes are simplified for display.`,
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
      const ringFs = rings.filter((v) => v > 0).map((v) => { const b = M.buffer(site, v, { steps: 48 }); return b; });
      const colour = colourExpression();
      map.addSource("ev", { type: "geojson", data: turf.featureCollection(withOutlines(evidence)) });
      map.addLayer({ id: "ev-fill", type: "fill", source: "ev", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]], paint: { "fill-color": colour, "fill-opacity": ["case", ["==", ["get", "surrounds"], true], 0.03, 0.14] } });
      map.addLayer({ id: "ev-line", type: "line", source: "ev", filter: ["all", ["!=", ["geometry-type"], "Point"], ["!", ["has", "cut_box"]]], paint: { "line-color": colour, "line-width": 2 } });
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

