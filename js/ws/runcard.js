// Run cards: a screening run with its flags first, the tree of sites and screens, out-of-date runs, the developable
// area's budget, the reach, re-run and share.
import { runKey, runKeyOf } from "../runkey.js";
import { analysisName, analysisRef } from "../runname.js";
import { markStates, setMarked } from "../statebadge.js";
import * as turf from "../vendor/turf.js";
import { runReply, runShown } from "../runreply.js";
import { offerSummary } from "../bringin.js";
import { callClaude, LimitReached } from "../claude.js";
import { topicInfo } from "../findings.js";
import { isArea } from "../ntrrun.js";
import { evidenceOf, evidenceWithin, flagBeyond, reassess } from "../run/reassess.js";
import { lineKeys } from "../lines.js";
import { distanceNote, netWords } from "../developable.js";
import { gapSummary, GAP_GROUPS } from "../gaps.js";
import { gapsOf } from "../report.js";
import { checksView } from "../checks.js";
import * as U from "../units.js";
import { experimentalLine } from "../countryconfig.js";
import { newerThanPage, pageRelease } from "../release.js";
import { isDeskStudy, sourceLine, TESTED_SHORT } from "../deskreport.js";
import { whereWords } from "../relation.js";
import { CLASSES as REL, checkMaps, relevanceLine, sourceNote, headlineFor, isRelevanceRun, riskLine } from "../relevance.js";
import { findingParts, fidsBehind } from "../findingparts.js";
import { runDistancesLine, reachShort, sliderSteps, changesLine } from "../reach.js";
import { DISCLAIMER, DISCLAIMER_SHORT } from "../disclaimer.js";
import { seaShort, seaMatters } from "../seavalues.js";
import { whereText, searchHeadline, SEARCH_BAND } from "../siterole.js";
import { elevationShort } from "../elevation.js";
import { feedbackRow } from "../feedback.js";
import { webLink } from "../weblink.js";
import { shareCode } from "../share.js";
import { copyRunLink } from "../copylink.js";
import { runPageUrl } from "../runnav.js";
import { siteChange, rerunInput, outOfDateText, runLines } from "../outofdate.js";
import { buildTree, runLine } from "../sitetree.js";
import { W, $, places, runs, onRepaint, changed } from "./state.js";
import { phone, drawFindings, featureList, pickOut, showFeatureSet, paintChecksOpen, showRunOnMap, fitRun, chooseRun, paintMask, highlight, fitTo, showHighlight, clearFindings } from "./map.js";
import { withExtras, focusPlace, currentSite } from "./places.js";
import { fillLayers, projectOf } from "./projects.js";
import { openLibrary } from "./librarydrawer.js";
import { host, screenSkill } from "./host.js";
import { stopProgress } from "./progress.js";
import { el, activity, remember, renderText, sessionLog, sharer, paintAdded, askAssetType, wireFold, setFold, note, dropOffers } from "./chat.js";
import { setSheet } from "./sheet.js";
import { fullRun, withShapes, whenFull, whenWhole, isSlim, isAway } from "./accountsync.js";
import { newSite, keptSites } from "./workingset.js";
import { paintAnalyse } from "./cards.js";
import * as M from "../measure.js";

// ---- run cards: a screening run, flags first --------------------------------------------------
// A distance alone, for older runs and studies with no relation recorded (H4, 14 Dec): 0 km is on the site or only
// touching its edge, and a number can't tell which (js/relation.js decides that where the relation is known).
const fmtKm = (km) => (km == null ? "" : km > 0 ? U.dist(km) : "on or touching the site");

// ---- sites and screens (js/sitetree.js): the places and the runs on each, like a GIS project's folders ----------
// Under the header, closed until there's a place; it keeps itself open or closed as the person left it.
function treeModel() {
  const size = (p) => {
    if (p.kind === "Point") return "";
    const g = withExtras(p, p.feature.geometry);
    if (p.kind === "Line") return U.dist(M.lengthKm({ type: "Feature", properties: {}, geometry: g }));
    return U.area(M.areaKm2(g));
  };
  const runOf = (e) => {
    const r = e.record.tobler_run;
    return { id: r.id, time: HHMM.format(new Date(r.finished_at)),
      flags: r.flags?.length ?? null, decision: r.decision?.value || "", outdated: !!e.change, replacedBy: r.replaced_by || null, what: analysisName(r), shown: W.shownRun === runKey(e.record), key: runKey(e.record) };
  };
  const all = [...runs.values()].reverse();
  // Every site on the page is open (the working set, 19 Dec), a suggestion included and marked, so it can be put away.
  const model = [...places.values()].map((p) => ({
    id: p.id, name: p.name, kind: p.kind, size: size(p), project: projectOf(p), proposed: p.status === "proposed", runs: all.filter((e) => e.record.tobler_run.place_id === p.id).map(runOf),
  }));
  // Runs whose place has gone (deleted) stay listed under the name they screened.
  const orphans = all.filter((e) => !places.has(e.record.tobler_run.place_id));
  for (const e of orphans) {
    const name = `${e.record.tobler_run.site.name} (removed)`;
    let s = model.find((m) => m.orphan && m.name === name);
    if (!s) model.push((s = { id: null, orphan: true, name, kind: "", size: "", runs: [] }));
    s.runs.push(runOf(e));
  }
  return model;
}
// One formatter for every run's time (making one per call cost about 10 ms a run on a slowed phone).
const HHMM = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
// Many runs arriving at once (an account's open holds 20) ask for one repaint, not one each: changed() in ws/state.js.
export function paintTree() {
  const slot = $("sitetree");
  if (!slot) return;
  // A paint only: the working set is put in order before this and the save comes after it, as the repaint's own
  // first and last steps (ws/state.js; test/workspace.test.mjs holds a paint to that).
  const model = treeModel();
  const kept = W.openIds ? keptSites() : [];
  // Shown once there's a site on the page or one saved to open (the header is the way back to a site closed).
  slot.hidden = !model.length && !kept.length;
  if (slot.hidden) { slot.replaceChildren(); return; }
  const had = slot.contains(document.activeElement);
  // One button (Rob, 20 Dec ~11:50): it opens All sites and projects; switching is in its "On the map" view.
  slot.replaceChildren(buildTree(model, { library: () => openLibrary(slot.querySelector(".sw-trigger")) }, { current: W.focusName }));
  if (had) slot.querySelector(".sw-trigger")?.focus();
}

// ---- the open sites, for All sites and projects' "On the map" view (js/ws/librarydrawer.js) -----------------------
/** The sites on the page, each with its newest analysis as people read it (js/sitetree.js runLine), the one in focus
 *  marked. */
export function onMapSites() {
  const all = treeModel();
  const live = all.filter((s) => !s.orphan);
  const focus = live.find((s) => s.name === W.focusName);
  // A deleted site whose analyses are still on the page stays listed (id null), so they can still be shown.
  return all.map((s) => ({ id: s.id, name: s.name, size: s.size, proposed: s.proposed, focus: s === focus, count: s.runs.length,
    newest: s.runs[0] ? { ...runLine(s.runs[0]), key: s.runs[0].key ?? s.runs[0].id, shown: !!s.runs[0].shown } : null }));
}
/** Bring a site into focus and onto the map. */
export function showSite(id) {
  const p = places.get(id);
  if (!p) return false;
  focusPlace(p);
  if (innerWidth <= 720) setSheet(false);
  fitTo(p.feature, { maxZoom: p.kind === "Point" ? 13 : 15 });
  return true;
}
/** Put an analysis on the map, by the page's run key, and bring its card into view (a held one opens in full first). */
export function showAnalysis(key) {
  const e = runs.get(key);
  if (!e) return false;
  if (!e.card) { openHeld(e); return true; }
  showRunOnMap(e.record);
  e.card.scrollIntoView({ block: "start", behavior: "smooth" });
  return true;
}
export { newSite };

// ---- put away (the working set, 19 Dec) ---------------------------------------------------------------------------
/** A site's screens leave the page: their cards (and an early one), the session's copies, their offer
 *  cards, and the map if one of them is on it. Nothing is deleted: the caller has saved first. */
export function takeOffRuns(placeId, only = null) {
  const keys = [];
  for (const [k, e] of [...runs]) {
    if (e.record.tobler_run.place_id !== placeId || (only && !only.has(k))) continue;
    keys.push(k);
    e.card?.remove();
    runs.delete(k);
    if (only) host.screening.forgetRun(placeId, e.record.tobler_run.id); // one screen (archived from the library)
  }
  if (!only && W.interim && W.interim.record.tobler_run.place_id === placeId) { keys.push(runKey(W.interim.record)); W.interim = null; }
  for (const c of $("conversation").querySelectorAll(".run.interim")) if (keys.includes(c.dataset.key)) c.remove();
  if (!only) host.screening.forgetPlace(placeId);
  dropOffers(keys);
  if (W.shownRun && keys.includes(W.shownRun)) clearFindings();
  return keys.length;
}

// ---- held screens (slim-first, 18 Dec) ----------------------------------------------------------------------------
// An account's earlier screens arrive slim and are held here without a card: listed in the screen list on the tabs, never on
// the map. Picking one fetches its full record (js/ws/accountsync.js fullRun), then it's shown as any screen is.
export function holdRun(record) {
  const r = record.tobler_run;
  const siteF = record.features.find((f) => f.properties.role === "site");
  runs.set(runKey(record), { record, card: null, held: true, km: r.assessed_within_km, area: isArea(siteF) });
  changed("runs");
}
// A held screen made full by something else (a re-run of its place): the session gets it; its card waits to be picked.
export function upgradeHeld(entry, full) {
  if (!entry || entry.record === full) return;
  host.screening.restore(full);
  entry.record = full;
  if (fillLayers([full])) changed("places"); // its brought-in layers join its place (step 2), and are saved
}
/** On load (js/workspace.js): a held screen made full elsewhere comes to this file (invariant 16: nothing runs on import). */
export function initRunCards() {
  whenFull(upgradeHeld);
  whenWhole((record) => { const e = runs.get(runKey(record)); if (e?.record === record) prepShare(e); });
  onRepaint("cards", paintShownCard); // the ringed card follows the run on the map (ws/state.js)
  onRepaint("tree", paintTree); // the site header follows focus and the run on the map (ws/state.js)
}
// The analysis on the map has its card ringed in the conversation, as the site in focus has (Rob, 22 Dec: choosing
// one in a tab's picker changed the map and the tab, and nothing in the conversation said which card it was).
function paintShownCard() {
  const mark = (card, on) => {
    card.classList.toggle("shown", on);
    if (on) card.setAttribute("aria-current", "true"); else card.removeAttribute("aria-current");
  };
  // Only while its site is the one in focus, as the tabs do: a new site drawn beside an analysis still on the map left two
  // cards ringed, for two different sites, and it wasn't clear which one the buttons below were about (Rob, 27 Dec).
  const here = currentSite()?.id, ours = (e) => here == null || e.record.tobler_run.place_id == null || e.record.tobler_run.place_id === here;
  for (const [k, e] of runs) if (e.card) mark(e.card, k === W.shownRun && ours(e));
  for (const c of $("conversation").querySelectorAll(".run.interim")) mark(c, c.dataset.key === W.shownRun);
  paintAnalyse(); // and a site's own card offers its first analysis until it has one (U26)
}
/** An analysis chosen away from the conversation (a tab's picker): its card is opened and brought into sight. */
export function revealRunCard(key) {
  const card = runs.get(key)?.card;
  if (!card?.isConnected) return;
  setFold(card, false);
  card.scrollIntoView({ block: "start", behavior: "smooth" });
}
export async function openHeld(entry) {
  if (entry.opening) return entry.opening;
  activity(`Opening ${analysisRef(entry.record.tobler_run)} of ${entry.record.tobler_run.site.name} from your account…`, true, "pulse");
  entry.opening = (async () => {
    try {
      const full = isSlim(entry.record) ? await fullRun(entry.record) : entry.record;
      upgradeHeld(entry, full);
      runs.delete(runKey(full)); // showRun puts it back, with its card, as the newest
      showRun(full);
      activity("");
    } catch (e) {
      activity("");
      note(`That analysis didn't open from your account: ${e.message}. Try again in a moment.`);
    } finally { entry.opening = null; }
  })();
  return entry.opening;
}

// Feedback rows (js/feedback.js): each piece goes into the session log and the shared log, beside the turns.
export function sendFeedback(entry) {
  sessionLog.push(entry);
  return sharer.share(entry) !== null;
}

// interim (9 Dec, the early run card): the run's checks as code measured them, shown while the analyst judges. The same
// card, marked interim: its checks open and readable, its flags part saying they're being judged, and no buttons that
// would share, re-run or report a run that isn't finished. The finished run replaces it in place (same run id).
export function showRun(record, { interim = false } = {}) {
  const card = $("run-card").content.firstElementChild.cloneNode(true);
  wireFold(card);
  const r = record.tobler_run;
  const key = runKey(record);
  const early = !interim ? $("conversation").querySelector(`.run.interim[data-key="${CSS.escape(key)}"]`) : null;
  if (interim) card.classList.add("interim");
  const siteF = record.features.find((f) => f.properties.role === "site");
  const entry = { record, card, km: r.assessed_within_km, area: isArea(siteF) };
  // An early card isn't a run yet: it joins the project's runs when the finished one replaces it.
  if (!interim) runs.set(key, entry);
  card.dataset.run = r.id; // the number people read; data-key is the page's (js/runkey.js)
  card.dataset.key = key;
  paintAdded(entry);
  card.querySelector(".site").textContent = r.site.name;
  // NL, AU and the US are experimental (H1): the one line, from js/countryconfig.js, as the report and MCP say it.
  { const x = experimentalLine(r.config), p = card.querySelector(".experimental-note"); p.hidden = !x; p.textContent = x || ""; }
  // Made by a newer Tobler than this page (H6): said, as the page may not know all it holds.
  { const x = newerThanPage(r.release, pageRelease()), p = card.querySelector(".newer-note"); p.hidden = !x; p.textContent = x || ""; }
  if (r.study) card.querySelector(".kind").textContent = r.study.label;
  // Run id and time only: the method version and how long it took are in the report's Method section (Rob, 22 Nov).
  card.querySelector(".meta").textContent = `${r.id} · ${new Date(r.finished_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  card.querySelector(".meta").title = `Method ${r.skill.version}${r.screen_seconds ? `, took ${r.screen_seconds} s` : ""}`;
  // A study has no asset type or stage: its title says what it is.
  // One setup line (2 Dec): when the card says where what's planned came from, that sentence leads and the rest
  // (stage, setting, footprint) follows it; the asset's label isn't said twice.
  const fromShown = !r.study && !r.budget && !!r.site.asset_from;
  const cap = (t) => (t ? `${t[0].toUpperCase()}${t.slice(1)}` : "");
  // The setting isn't said again when the asset's own name says it ("onshore wind farm · onshore").
  const rest = [r.site.stage, r.site.setting, r.site.footprint].filter((x) => x && !new RegExp(`\\b${String(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(r.site.asset_label || ""));
  card.querySelector(".setup").hidden = fromShown;
  card.querySelector(".asset-from .rest").textContent = fromShown ? rest.map((x) => ` · ${x}`).join("") : "";
  card.querySelector(".setup").textContent = (r.budget ? [`For a ${r.budget.asset_label}${r.budget.asset_assumed ? " (no asset type given)" : ""}`, "on the site's outline"]
    : r.study ? [r.site.setting, r.site.footprint] : [
    `${cap(r.site.asset_label)}${r.site.asset_assumed ? " (assumed)" : ""}`, ...rest,
  ]).filter(Boolean).join(" · ");
  card.querySelector(".planned-row .k").textContent = r.study && !r.budget ? "Site" : "What's planned";
  card.querySelector(".planned-row").hidden = !fromShown && !card.querySelector(".setup").textContent;
  // The short form on the card, always in sight under the box's title; the full wording is in the report and the
  // downloaded run (Rob, 22 Nov).
  card.querySelector(".disclaimer").textContent = DISCLAIMER_SHORT;
  card.querySelector(".disclaimer").title = DISCLAIMER;
  if (!interim) card.querySelector(".basis").after(feedbackRow({ on: "run", run: r.id, excerpt: `${r.id} ${r.site.name}: ${r.decision?.value || ""}, ${r.flags.length} flags`, send: sendFeedback }));
  { const o = card.querySelector(".outside"); const limit = isDeskStudy(r) ? TESTED_SHORT : r.site.outside_profile || ""; o.hidden = !limit; o.textContent = limit; }
  // Where what's planned came from (package E): the person's words, quoted, with a way to change it and re-run.
  { const a = card.querySelector(".asset-from");
    if (a) {
      const f = r.site.asset_from;
      a.hidden = !!r.study || !!r.budget || !f;
      if (f) a.querySelector("span").textContent = f.general ? `A general screen, as you asked (“${f.words}”).` : f.by === "words" ? `${cap(r.site.asset_label)}, from your words: “${f.words}”.` : `${cap(r.site.asset_label)}, as you picked.`;
      a.querySelector("button").onclick = () => { const q = places.get(r.place_id); if (q && !W.busy) askAssetType(q.name, `Screen ${q.name} as something else? Picking one re-runs the screening.`); };
    } }
  // A search area says so first: the site's outline wasn't found, so nothing on this card is "on site".
  if (r.site.role === "search_area") {
    const sn = card.querySelector(".search-note"); sn.hidden = false;
    sn.textContent = U.localise(searchHeadline(r.site));
  }
  // Water depth and vessel traffic, read in code for sites at sea (js/seavalues.js).
  // On land, elevation shows only when it matters (low-lying, high altitude); at sea it's the water depth.
  const elevText = r.elevation?.significance && !r.sea?.depth ? elevationShort(r.elevation, r.elevation.significance) : "";
  const seaText = [elevText, seaMatters(r) ? seaShort(r.sea, { units: (km) => U.dist(km) }) : ""].filter(Boolean).join(" ");
  if (seaText) { const p = card.querySelector(".sea"); p.hidden = false; p.textContent = seaText; }
  if (r.parse_error) { const pr = card.querySelector(".problem"); pr.hidden = false; pr.textContent = r.parse_error; }
  // The slider steps along the ladder (on the site, 100 m, 250 m, … up to the furthest any check looked).
  const slider = card.querySelector('input[type="range"]');
  const steps = sliderSteps(r, true, U.getUnits());
  const stepOf = (km) => { let k = 0; steps.forEach((v, j) => { if (Math.abs(v - km) < Math.abs(steps[k] - km)) k = j; }); return k; };
  slider.min = "0"; slider.max = String(Math.max(0, steps.length - 1)); slider.step = "1";
  slider.value = String(stepOf(r.assessed_within_km));
  const setKm = (km) => {
    entry.km = km;
    slider.value = String(stepOf(km));
    paintReach(entry);
    // The slider always works on the map: a run that isn't the one shown is put there first (the scope buttons did).
    if (W.shownRun !== runKey(record)) showRunOnMap(record, { fit: false });
    else { W.findingLimit = km; drawFindings(); paintMask(); chooseRun(record); }
  };
  slider.addEventListener("input", () => setKm(steps[+slider.value] ?? 0));
  // Screened inside the area only: say so. Otherwise the slider's first stop is the site itself (was two scope buttons).
  if (r.extent === "inside") {
    const note = card.querySelector(".inside-note");
    note.hidden = false;
    note.textContent = "Screened inside the area only, as you asked. The surroundings weren't checked; ask me to screen around it to see them.";
  }
  const one = steps.length < 2; // nowhere to slide to
  slider.hidden = one; card.querySelector(".reach-ends").hidden = one;
  card.querySelector(".reach-ends .lo").textContent = r.site.role === "search_area" ? "In the search area" : "On site";
  card.querySelector(".reach-ends .hi").textContent = U.setDist(steps.at(-1) ?? 0);
  card.querySelector('[data-op="reassess"]').addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    const was = btn.textContent;
    btn.textContent = "Re-assessing…";
    activity(`Re-assessing ${r.site.name} ${entry.km === 0 && entry.area ? "inside the area" : `within ${U.setDist(entry.km)}`}…`, true);
    const t0 = Date.now(), u0 = { ...(r.usage || {}) };
    try {
      await withShapes(record, () => reassess({ record, km: entry.km, skill: screenSkill(), callClaude })); // its shapes may be away (a phone, js/shapesaway.js)
      // Its tokens, in a turn's shape (the session log had none for a re-assessment; found 13 Dec).
      const usage = { input_tokens: (r.usage?.input_tokens || 0) - (u0.input_tokens || 0), output_tokens: (r.usage?.output_tokens || 0) - (u0.output_tokens || 0) };
      const done = { at: new Date().toISOString(), reassess: r.id, place: r.place_id ?? null, within_km: entry.km, ms: Date.now() - t0, flags: r.flags.length, usage };
      sessionLog.push(done);
      sharer.share(done);
      paintRun(entry);
      changed("runs"); // its record changed: the tabs show its report and data
      if (W.shownRun === runKey(record)) showRunOnMap(record, { fit: false });
    } catch (err) {
      btn.textContent = was;
      const pr = card.querySelector(".problem"); pr.hidden = false;
      pr.textContent = err instanceof LimitReached ? err.message : `Re-assessing didn't work: ${err.message}. The flags are unchanged.`;
    } finally { btn.disabled = false; activity(""); }
  });
  card.querySelector('[data-op="show"]').addEventListener("click", () => { slider.value = String(stepOf(entry.km)); showRunOnMap(record); });
  // A click on the card body takes the map there too (Rob, 20 Dec, the card review): a run not on the map is shown as
  // the Show button does; the one already shown is only fitted again, so a focused finding and hidden themes stay.
  card.addEventListener("click", (e) => {
    if (e.target.closest("button, input, select, textarea, form, a, summary, details, label, .flag, [role=button]")) return;
    if (String(window.getSelection?.() || "")) return;
    if (W.shownRun === runKey(record)) fitRun(record);
    else card.querySelector('[data-op="show"]').click();
  });
  // Zoom to this run: its findings back on the map at its own distance (was "Show on map" in More; icon in the header).
  // The card's Open report and Copy share link went on 20 Dec (Rob, ~21:41): the Report tab and Share beside the tabs
  // do both for the analysis on the map (js/ws/tabs.js), and a click on the card puts it there.
  // Nothing on the early card shares, re-runs or reports a run that isn't finished.
  if (interim) for (const op of ["reassess", "rerun"]) card.querySelectorAll(`[data-op="${op}"]`).forEach((b) => { b.hidden = true; b.style.display = "none"; });
  // The finished card starts with its checks closed, so the flags lead (2 Dec), unless the person opened or closed them
  // on the early card themselves: then it keeps what they chose.
  if (interim) card.querySelector(".checks > summary")?.addEventListener("click", () => { card.querySelector(".checks").dataset.touched = "1"; });
  if (early) { const was = early.querySelector(".checks"); if (was?.dataset.touched) { card.querySelector(".checks").dataset.painted = "1"; queueMicrotask(() => { card.querySelector(".checks").open = was.open; }); } }
  paintRun(entry);
  changed("runs"); // a run joined the page (or its early card did): the tabs and the site header follow
  if (early?.isConnected) early.replaceWith(card);
  else if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
  else $("conversation").append(card);
  // The early card stops here: its findings are already on the map (ws/progress.js showInterim), and nothing folds or
  // moves until the run is finished.
  if (interim) return;
  // Its findings may already be on the map from before the judgement (ws/progress.js showInterim): then the view the
  // person has moved to in the meantime is left alone.
  if (!isAway(record)) showRunOnMap(record, { fit: !W.interim || runKey(W.interim.record) !== runKey(record), keepFocus: true });
  // Older cards step back when a run lands (the cold UX review, 1 Dec; Rob: yes): the place's earlier run cards and
  // its own card fold to their header and one line. Nothing is removed, and a tap on the header opens one again.
  for (const e of runs.values()) if (e !== entry && e.card && e.record.tobler_run.place_id === r.place_id) setFold(e.card, true);
  { const pl = places.get(r.place_id); if (pl?.card?.isConnected && pl.status !== "proposed" && pl.status !== "revising") setFold(pl.card, true); }
  // On a phone a run card opens the sheet at half height and starts at its heading, so the findings on the map and
  // the card are seen together (Rob, 14 Dec, R10, from the panel review: replaces 30 Nov's tall sheet). The handle
  // still takes it tall for reading.
  if (innerWidth <= 720) { setSheet(true); requestAnimationFrame(() => card.scrollIntoView({ block: "start" })); }
  card.querySelector('[data-op="rerun"]').addEventListener("click", () => rerun(entry));
  checkRuns();
}

// ---- out-of-date runs (js/outofdate.js) ---------------------------------------------------------------------
// A run screens the site as it was. Once the place is edited (on the map, from its card or by the analyst) or
// deleted, its cards say so; undoing the edit clears it. Re-running makes a new run beside the old one.
export function checkRuns() {
  let moved = false;
  for (const entry of runs.values()) {
    if (!entry.card) continue; // a held screen (slim-first) is checked when it's opened
    const r = entry.record.tobler_run;
    const change = siteChange(entry.record, places.get(r.place_id) || null);
    const state = `${change?.text || ""}|${r.replaced_by || ""}`;
    if (state === entry.outdatedState) continue;
    moved = true;
    entry.outdatedState = state;
    entry.change = change;
    const strip = entry.card.querySelector(".outdated");
    entry.card.classList.toggle("is-outdated", !!change || !!r.replaced_by);
    strip.hidden = !change && !r.replaced_by;
    // Travels with the report and share link, so a report made now says the site has changed since.
    // The time it was first noted stays while nothing about it changes, or every opening would save another copy.
    const text = change?.text || "edited", od = r.out_of_date;
    if (!change && !r.replaced_by) delete r.out_of_date;
    else if (od?.change !== text || od?.replaced_by !== (r.replaced_by || undefined)) r.out_of_date = { noted_at: new Date().toISOString(), change: text, ...(r.replaced_by ? { replaced_by: r.replaced_by } : {}) };
    if (!strip.hidden) {
      strip.querySelector("span").textContent = U.localise(outOfDateText(change, { replacedBy: r.replaced_by, what: analysisName(r) }));
      const btn = strip.querySelector("button");
      btn.hidden = !!r.replaced_by || !!change?.deleted;
      if (!btn.disabled) btn.textContent = "Re-run on the edited site";
    }
    prepShare(entry);
  }
  if (moved) changed("runs"); // an analysis went out of date, or came back: the tabs' strip and the site header say so
}
export function runSummaryLines() {
  const list = [...runs.values()];
  // Layers offered after a run and not yet answered (js/bringin.js), so a "yes" in words can be acted on.
  // Each named by its site as it is now (Rob, 19 Dec ~19:30): two open sites can each have an R1.
  const siteName = (e) => places.get(e.record.tobler_run.place_id)?.name || null;
  const offers = list.filter((e) => !e.record.tobler_run.replaced_by).map((e) => offerSummary(e.record.tobler_run, siteName(e))).filter(Boolean).map((l) => `- ${l}`);
  return [...runLines(list.map((e) => ({ record: e.record, change: e.change, replacedBy: e.record.tobler_run.replaced_by, siteName: siteName(e) }))), ...offers];
}
// The card's re-run: the same request on the place as it is now, without a model call to decide it. It still
// costs a screen (a minute or two), shown with the usual progress block, and the conversation hears about it.
async function rerun(entry) {
  const r = entry.record.tobler_run;
  const place = places.get(r.place_id);
  const btn = entry.card.querySelector('[data-op="rerun"]');
  if (!place || r.replaced_by || btn.disabled) return;
  if (W.busy) { activity("Tobler is still working; re-run when it's done."); return; }
  W.busy = true; btn.disabled = true; btn.textContent = "Re-running…";
  $("ask").classList.add("busy");
  const reply = el("div", null, "msg analyst");
  reply.append(el("p", `Screening ${place.name} again on its edited outline (${entry.change?.text || "changed"}), with the same settings as ${analysisRef(r)}.`));
  entry.card.after(reply);
  W.pendingReply = reply;
  const turnLog = { at: new Date().toISOString(), rerun: r.id, place: r.place_id ?? null, change: entry.change?.text || "", events: [] };
  sessionLog.push(turnLog);
  W.runLog = turnLog; W.runSteps = null;
  try {
    const input = rerunInput(entry.record);
    turnLog.input = input;
    const studyEntry = r.study ? (W.profile?.skills_offered || []).find((x) => x.id === r.study.id) : null;
    const head = studyEntry ? await host.screening.study(studyEntry, place, { ...(r.inputs || {}), replaces: r.id }) : await host.screening.screen(input, place);
    // The same reply as any run, written from the record, with what changed from the run it replaces (25 Nov).
    const rec = runs.get(runKeyOf(place.id, head.run))?.record;
    const text = rec ? runReply(rec) : `${head.run || "The re-run"} didn't return an analysis.`;
    const shown = rec ? runShown(rec) : text;
    if (shown) reply.replaceChildren(renderText(shown)); else reply.remove();
    turnLog.reply = text;
    remember("assistant", `(I re-ran ${r.id} on ${place.name}'s edited outline as ${head.run}. ${text})`);
  } catch (err) {
    btn.disabled = false; btn.textContent = "Re-run on the edited site";
    reply.replaceChildren(el("p", err instanceof LimitReached ? err.message : `The re-run didn't work: ${err.message}. ${analysisRef(r)} is unchanged.`));
    reply.classList.add("error");
    turnLog.error = String(err.message || err);
  } finally {
    turnLog.ms = Date.now() - Date.parse(turnLog.at);
    sharer.share(turnLog);
    stopProgress(null);
    activity("");
    W.busy = false; W.pendingReply = null; W.runLog = null;
    $("ask").classList.remove("busy");
    checkRuns();
  }
}

// The run's report link (js/share.js), made as soon as the card is drawn and again after a re-assessment, so the
// Report and Copy share link buttons don't have to wait inside the click.
function prepShare(entry) {
  if (isAway(entry.record)) return; // made when its shapes are back (whenWhole)
  entry.shareReady = null;
  const p = withShapes(entry.record, shareCode);
  entry.share = p;
  p.then((s) => { if (entry.share === p) entry.shareReady = s; }).catch(() => {});
}
/** Share an analysis as a link to one of its pages (the card's Share, and the strip's beside the tabs): too big for a
 *  link says so; on tobler-web the run is stored and a short link copied (B5), elsewhere or if that fails the long one.
 *  Logged for the session either way. Returns copyRunLink's answer with `long`, or { tooLong: true }. */
export async function shareRunLink(entry, page = "report") {
  return withShapes(entry.record, () => shareLink(entry, page));
}
async function shareLink(entry, page) {
  const s = entry.shareReady || await entry.share;
  if (s.tooLong) return { tooLong: true };
  const r = entry.record.tobler_run;
  const c = await copyRunLink(runPageUrl(s.code, { page, units: U.getUnits() }), s.code, { record: entry.record });
  sessionLog.push({ at: new Date().toISOString(), share: r.id, place: r.place_id ?? null, page, stored: c.stored, ...(c.why ? { why: c.why } : {}) });
  return { ...c, long: s.long };
}
// A summary line with its "N not checked" picked out in the gap colour, so a folded section still shows it.
function ncWords(node, text) {
  const span = el("span");
  String(text).split(/(\d+ (?:checks? )?not checked)/).forEach((part) => span.append(/^\d+ (?:checks? )?not checked$/.test(part) ? el("span", part, "nc-count qual q-nc") : document.createTextNode(part)));
  node.replaceChildren(span);
}
// An opened finding (U25, Rob's pick by card, 27 Dec): what it rests on first, each feature a row that takes the map to it;
// then why, and the next step; its sources, licences and dates one tap away. What it cited with no answer behind it is said
// in view: until then the card left it out. The rows are the Checks list's own (featureList, ws/map.js), so an analysis
// whose shapes are away on a phone gets them back the same way.
function findingBody(entry, f, parts) {
  const { record } = entry, key = runKey(record), rel = f.relevance || null;
  const body = el("div", null, "body");
  const onMap = (x) => ({ ...x, run: key, id: x.fid ? `${key}:${x.fid}` : null });
  const named = `${f.id || ""} ${f.what || ""}`.trim();
  if (parts.rows.length) body.append(featureList(parts.rows.map((e) => onMap({ ...e, dataset: "", publisher: "", detail: e.kind, ...(e.in_search_area ? { where: whereText(e) } : {}) })),
    { record, label: named, all: false, step: f.id || "" }));
  for (const c of parts.counts) {
    body.append(el("p", c.line, "count-line"));
    if (!c.features.length) continue;
    const b = el("button", null, "open-list");
    b.type = "button";
    const ids = c.features.flatMap((x) => [x.fid, ...(x.part_fids || [])]).filter(Boolean);
    // One thing in many parts (footprints, flood zones) has no list worth reading: the map shows it.
    if (c.whole) { b.textContent = "Show on the map"; b.addEventListener("click", () => { if (phone) setSheet(false); showFeatureSet(record, ids); }); body.append(b); continue; }
    const words = c.features.length === 1 ? "Show it" : `List the ${c.features.length}`;
    b.textContent = words; b.setAttribute("aria-expanded", "false");
    let box = null;
    b.addEventListener("click", () => {
      if (!box) { box = featureList(c.features.map((x) => onMap({ ...x, dataset: "", publisher: "" })), { record, label: c.line.split(":")[0], step: f.id || "" }); box.hidden = true; b.after(box); }
      box.hidden = !box.hidden;
      b.setAttribute("aria-expanded", String(!box.hidden));
      b.textContent = box.hidden ? words : "Close the list";
    });
    body.append(b);
  }
  if (parts.untraced.length) {
    const ul = el("ul", null, "ev");
    for (const e of parts.untraced) { const li = el("li"); li.append(el("b", e.name || "Unnamed"), document.createTextNode(` · ${e.distance_km == null ? "distance not given" : fmtKm(e.distance_km)} `), el("span", "· not traced to fetched data", "untraced")); ul.append(li); }
    body.append(ul);
  }
  if (!f.evidence.length) body.append(el("p", "No evidence items given.", "note"));
  if (parts.looked) body.append(el("p", parts.looked, "looked"));
  for (const g of parts.gaps) { const p = el("p", null, "gap-note"); p.append(el("b", g.text), document.createTextNode(" AI review cited it for this finding. The reason is under What still needs checking.")); body.append(p); }
  for (const n of parts.none) body.append(el("p", `Also cited. ${n.text}.`, "looked"));
  // A search area's caveat stays in view: nothing here is known to be on the site.
  if (rel?.class === "in_search_area") { const src = sourceNote(f); if (src) body.append(el("p", src, "srcnote")); }
  body.append(el("p", rel ? f.why || "" : `${topicInfo(f.theme).label}.${f.severity ? ` Severity ${f.severity}, confidence ${f.confidence}.` : ""} ${f.why || ""}${f.confidence_capped ? ` (Confidence ${f.confidence_capped}.)` : ""}`, "why"));
  // A contaminant linkage (the desk study): source, pathway and receptor; which it is and its rating are code's (js/linkages.js).
  if (f.linkage) {
    const lk = el("p", null, "linkage");
    [["Source", f.linkage.source], ["Pathway", f.linkage.pathway], ["Receptor", f.linkage.receptor]].filter(([, v]) => v)
      .forEach(([k, v], i) => { if (i) lk.append(document.createTextNode(" → ")); lk.append(el("b", `${k}: `), document.createTextNode(v)); });
    body.append(lk);
  }
  if (f.next_step) { const nx = el("p", null, "next"); nx.append(el("b", "Next step: "), document.createTextNode(f.next_step)); body.append(nx); }
  if (parts.sources.length || rel) {
    const d = el("details", null, "sources"), n = parts.sources.length;
    d.append(el("summary", n > 1 ? `${n} sources: licences and dates` : n ? "Source, licence and date" : "Why it was flagged"));
    if (rel) { const w = el("p", null, "where"); w.append(el("span", relevanceLine(rel, U.dist), "rl")); d.append(w); }
    for (const s of parts.sources) d.append(el("p", s, "src"));
    body.append(d);
  }
  return body;
}
export function paintRun(entry) {
  const { record, card } = entry;
  const r = record.tobler_run;
  // An early card isn't shared or reported: the link would hold a run with no judgement.
  if (!r.interim) prepShare(entry);
  const list = card.querySelector(".flags");
  // What every finding's body reads from the record, made once and only if there's a finding.
  let shared = null;
  const behind = () => (shared ||= { far: U.setDist, searchArea: r.site.role === "search_area", maps: checkMaps(r.checks || [], evidenceOf(record)),
    lines: new Map((checksView(r, U.getUnits())?.groups || []).flatMap((g) => g.items.map((c) => [c.id, c.line]))) });
  list.replaceChildren(...r.flags.map((f) => {
    const li = el("li", null, "flag");
    // A screen's badge is its relevance class, set in code from how the evidence sits against the site (package E,
    // Rob 27 Nov). Older runs and studies keep severity, with confidence under the flag.
    const rel = f.relevance || null;
    if (rel) li.dataset.rel = rel.class;
    else li.dataset.conf = f.confidence;
    // The badge is severity, with confidence as a word under the flag (Rob, 22 Nov). Runs without a severity keep
    // the confidence badge they had.
    if (!rel && f.severity) li.dataset.sev = f.severity;
    const d = document.createElement("details");
    const s = document.createElement("summary");
    const sw = el("span", null, "swatch"); sw.style.background = topicInfo(f.theme).colour; sw.title = topicInfo(f.theme).label;
    const risk = el("span", null, "risk");
    if (f.id) risk.append(el("span", f.id, "fid"));
    risk.append(document.createTextNode(riskLine(f, U.dist)));
    // Under the flag: its topic in words (people think "heritage", not a colour) and, with a severity, the confidence.
    const sub = el("span", null, "sub");
    sub.append(el("span", f.linkage ? `${topicInfo(f.theme).short} · ${f.linkage.rating} linkage` : topicInfo(f.theme).short, "th"));
    // The relevance line said the title over again on the row ("Nationally designated sites: Linlithgow Loch SSSI (along
    // the site boundary…)" under "Nationally designated sites (Linlithgow Loch SSSI) along the site boundary…"; U5,
    // 19 Dec): it opens with the flag, first in its body, and the row keeps the title, badge, topic and next step.
    if (rel) { /* in the body, below */ }
    else if (f.severity) sub.append(document.createTextNode(" · "), el("span", `${f.confidence} confidence${f.confidence_capped ? " (capped)" : ""}`, "cw"));
    risk.append(sub);
    const badge = rel ? el("span", REL[rel.class]?.badge || rel.class, "rel") : el("span", f.severity || f.confidence, f.severity ? "sev" : "conf");
    // The row (2 Dec): the title has the full width; the badge and the distance sit on the line under it; the next
    // step shows before the flag is opened; a chevron says it opens.
    sub.prepend(badge, document.createTextNode(" "));
    // A contamination linkage says where its source is, as its report does: nearest_km is the nearest thing cited, often the
    // flood zone or coal area the site is in, so it read "on or touching the site" for docks 140 m off (F185).
    const far = isDeskStudy(r) && f.linkage ? sourceLine(r, f, U.dist) : f.relation === SEARCH_BAND ? "in search area" : f.nearest_km == null ? "" : fmtKm(f.nearest_km);
    // A screen's relevance line already says where ("on the site", "18.3 km from the edge"), so the distance is kept
    // for older runs and studies only (hidden in CSS for a flag with a relevance class).
    if (far) sub.append(el("span", " · ", "dist-sep"), el("span", far, "dist"));
    if (f.next_step) { const nl = el("span", null, "next-line"); nl.append(el("b", "Next: "), document.createTextNode(f.next_step)); risk.append(nl); }
    s.append(sw, risk, el("span", null, "chev"));
    s.title = rel ? `${REL[rel.class]?.badge}: ${REL[rel.class]?.words}` : `${f.severity ? `Severity ${f.severity}, ` : ""}confidence ${f.confidence}`;
    const parts = findingParts(f, behind());
    const body = findingBody(entry, f, parts);
    d.append(s, body);
    d.addEventListener("toggle", () => { if (!d.open) return;
      chooseRun(record, { fit: false });
      // One that rests on a check's count outlines what's behind it, as opening the check does (it outlined nothing: U25).
      if (parts.counts.length) showFeatureSet(record, fidsBehind(f, parts), { fit: !phone });
      else highlight(record, f.fids);
    });
    li.append(d);
    return li;
  }));
  // An area budget (the developable area): a table instead of flags, and no distance slider.
  card.classList.toggle("is-budget", !!r.budget);
  if (r.budget) { paintBudget(entry); list.replaceChildren(); }
  else if (r.interim) list.replaceChildren(el("li", "AI review is in progress. Flags and what matters for this project will fill in here; every check below is measured already.", "flag note judging"));
  else if (!r.flags.length && !r.parse_error) list.replaceChildren(el("li", r.study ? "No contaminant linkages identified in the open records. See what a full desk study would add below." : r.analyst === "off" ? (r.analyst_why ? `AI review couldn't be done for this screening: ${r.analyst_why} Every check's answer is below and on the map.` : "AI review is off in Settings, so no flags were raised. Every check's answer is below and on the map.") : "No flags raised. See what still needs checking below.", "flag note"));
  // What a folded card keeps under its header: the headline, the budget's summary or the decision.
  { const fl = card.querySelector(".fold-line");
    const line = r.interim ? "Checks done; AI review in progress." : r.budget ? U.localise(r.summary || "") : isRelevanceRun(r) ? headlineFor(r, { dist: U.dist }) : r.decision ? `${r.decision.value.charAt(0).toUpperCase()}${r.decision.value.slice(1)}.` : `${r.flags.length} flag${r.flags.length === 1 ? "" : "s"}.`;
    fl.textContent = line; fl.hidden = !line; }
  // The decision first (from the ESIA read, 20 Nov): what the screen suggests, in the analyst's words, and why.
  const dec = card.querySelector(".decision");
  // A screen leads with its headline, written in code from the flags' classes; "insufficient evidence" is its only
  // decision, also set in code (Rob, 27 Nov).
  // The early card's lead: what's known now, never "no flags raised" (nothing has been judged yet).
  if (r.interim) {
    dec.hidden = false;
    dec.replaceChildren(document.createTextNode("Checks done; AI review in progress."));
    dec.title = "Measured by Tobler. Flags follow when the AI review is done.";
  } else if (isRelevanceRun(r)) {
    dec.hidden = false;
    dec.replaceChildren(document.createTextNode(headlineFor(r, { dist: U.dist })),
      ...(r.decision ? [el("span", ` ${r.decision.value.charAt(0).toUpperCase()}${r.decision.value.slice(1)}: ${r.decision.why}`, "changed")] : []));
    dec.title = "Based on how far each flag's evidence is from the site. A desk screening, not a decision to build: see the disclaimer.";
  } else {
  dec.hidden = !r.decision;
  if (r.decision) {
    dec.replaceChildren(el("b", `${r.decision.value.charAt(0).toUpperCase()}${r.decision.value.slice(1)}.`), document.createTextNode(r.decision.why ? ` ${r.decision.why}` : ""),
      ...(r.decision.changed ? [el("span", ` Set by Tobler's rules, ${r.decision.changed}.`, "changed")] : []));
    dec.title = "The AI review's overall summary. A desk screening, not a decision to build: see the disclaimer.";
  }
  }
  // Distances in one line; the reasons open under it.
  const dists = card.querySelector(".dists");
  // Where the distances came from (opens under the line): the scale and why, the asset's extensions with their sources.
  const why = r.reach
    ? U.localise([`Screened at ${r.reach.scale} scale: ${r.reach.scale_why}.`,
      r.reach.extended?.length ? `Extended for ${r.reach.asset.label}: ${r.reach.extended.map((e) => `${e.label} to ${U.setDist(e.to_km)} (was ${U.setDist(e.from_km)})`).join("; ")}. Why: ${[...new Set(r.reach.extended.map((e) => e.why))].join("; ")}.` : ""].filter(Boolean).join(" "))
    : r.distances?.reasons?.length ? U.localise(`Why: ${r.distances.reasons.slice(0, 2).join("; ")}.`) : "";
  const areaOnly = r.extent === "inside" || (entry.area && r.assessed_within_km === 0);
  dists.textContent = r.extent === "inside"
    ? "Inside the area only: findings inside it or touching its edge."
    : entry.area && r.assessed_within_km === 0
      ? U.localise(`Flags written for inside the area only. Findings were fetched out to ${r.fetched_to_km} km, so you can switch back to the surroundings.`)
      : U.localise(r.reach
        ? [`${reachShort(r.reach)}.`, r.reach.asset?.note || "", changesLine(r.reach), r.reach.not_used?.length ? `Not used: ${r.reach.not_used.map((n) => n.line).join("; ")}.` : ""].filter(Boolean).join(" ")
        : `From the site's edge: ${runDistancesLine(r)}.`);
  card.querySelector(".why-dists").textContent = areaOnly ? "" : why;
  // Open where the person changed a distance or one of their changes wasn't used: that isn't left folded away.
  if (!areaOnly && (r.reach?.changes?.length || r.reach?.not_used?.length)) card.querySelector(".basis").open = true;
  // Sources read are listed in the Data tab, not on the card (U14, Rob 19 Dec: counts off the card).
  // Gaps in three groups: couldn't check (tools and the analyst), no data, caveats.
  const gaps = card.querySelector(".gaps");
  const ncChecks = (r.checks || []).filter((c) => c.state === "not_checked");
  const groups = gapsOf(r); // the one list, for the card and the report; a developable area's is by deduction
  // Folded at the foot of the card (Rob, 1 Dec): the title carries the count, in the gap colour, and the headline at
  // the top says it too. "Not checked" is never out of sight, only its list.
  ncWords(gaps.querySelector("summary"), gapSummary(groups, Array.isArray(r.checks) ? { checksNotChecked: ncChecks.length } : {}));
  gaps.querySelector("ul").replaceChildren(...GAP_GROUPS.filter(([k]) => groups[k].length).map(([k, label]) => {
    const li = el("li", null, `gap-group ${k}`);
    const ul = el("ul");
    ul.append(...groups[k].map((g) => setMarked(el("li"), g)));
    li.append(el("p", label, "gap-head"), ul);
    return li;
  }));
  // A study's fixed list of what open records can't give (the desk study: historical maps, geology, a walkover).
  if (r.study?.full_study_adds?.length) {
    const li = el("li", null, "gap-group adds");
    const ul = el("ul"); ul.append(...r.study.full_study_adds.map((g) => el("li", g)));
    li.append(el("p", `What a full ${r.study.label.toLowerCase().replace(/^contamination /, "")} would add`, "gap-head"), ul);
    gaps.querySelector("ul").append(li);
  }
  gaps.hidden = !GAP_GROUPS.some(([k]) => groups[k].length) && !r.study?.full_study_adds?.length;
  // Checks (plan item 1): one line per check, by topic, in three states; the topics nothing checks yet in one line
  // that opens into the list (Rob, 23 Nov). Open on a desktop, closed on a phone. Runs from before checks have none.
  const cv = checksView(r, U.getUnits());
  const ck = card.querySelector(".checks");
  // A developable area lists its deductions ("What was checked"), each built from these checks, so the checks' own
  // box isn't drawn on its card (Rob, 21 Dec); they stay in the Data tab and the report.
  ck.hidden = !cv || !!r.budget;
  if (cv && !r.budget) {
    ncWords(ck.querySelector(":scope > summary"), cv.summary);
    ck.querySelector(":scope > ul").replaceChildren(...cv.groups.map((g) => {
      const li = el("li", null, "check-topic");
      const ul = el("ul");
      ul.append(...g.items.map((c) => {
        const item = el("li", null, `check ${c.state === "not_checked" ? "nc" : c.state}`);
        const line = el("div", null, "check-line");
        line.append(el("span", c.label, "check-name"), ...(c.must ? [el("span", "must", "must")] : []), markStates(`: ${c.line}`));
        if (c.source && c.state !== "not_checked") line.title = c.source;
        item.append(line);
        // A check that found something opens into its features, nearest first, and drives the map (24 Nov).
        const feats = r.checks.find((x) => x.id === c.id)?.features || [];
        if (feats.length) {
          item.classList.add("has-feats");
          line.setAttribute("role", "button"); line.tabIndex = 0;
          const open = () => entry.openCheck === c.id;
          line.setAttribute("aria-expanded", String(open()));
          const toggle = () => {
            entry.openCheck = open() ? null : c.id;
            if (W.focusOwner?.closest(".run")) pickOut(null);
            paintChecksOpen(card, entry);
            // Every part of each entity (the entity, step 6: a stream's every way, a site's every parcel).
            if (open()) showFeatureSet(record, feats.flatMap((f) => [f.fid, ...(f.part_fids || [])]).filter(Boolean), { fit: !phone });
            else showHighlight([]);
          };
          line.addEventListener("click", toggle);
          line.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
          item.append(featureList(feats.map((f) => ({ ...f, run: runKey(record), id: f.fid ? `${runKey(record)}:${f.fid}` : null })), { record, label: c.label, step: c.label }));
          item.dataset.check = c.id;
        }
        return item;
      }));
      li.append(el("p", g.label, "check-head"), ul);
      return li;
    }));
    const nc = ck.querySelector(".nocheck");
    nc.hidden = !cv.noCheck;
    if (cv.noCheck) { nc.querySelector("summary").textContent = cv.noCheck.line.split(":")[0]; const list = cv.noCheck.topics.map((t, i) => (i ? t.toLowerCase() : t)).join(", ");
      nc.querySelector("p").textContent = `${list}. Not checked by Tobler yet: search for these where they matter.`; }
    ck.querySelectorAll(":scope > p.caveat").forEach((p) => p.remove());
    for (const c of cv.caveats || []) nc.after(el("p", c, "caveat"));
    // Closed on every screen (2 Dec): the summary line says how many found something and how many weren't checked.
    // The early card (9 Dec) opens them: reading the checks is what it's for.
    if (!ck.dataset.painted) { ck.open = !!r.interim; ck.dataset.painted = "1"; }
    paintChecksOpen(card, entry);
  }
  card.querySelector('input[type="range"]').value = String(entry.km);
  paintReach(entry);
  // The tabs show this run's report and data. Whoever changed the run asks for the repaint (showRun and a
  // re-assessment here, a units switch in ws/map.js applyUnits); this paints the card and nothing else.
}

// The area budget (the developable area, 25 Nov): gross, each deduction with its hectares and share, the net, the soft
// constraints inside it, and what wasn't checked. A row opens into its reason and source and picks its area out on
// the map. Numbers only from the run: nothing is worked out here.
function paintBudget(entry) {
  const { record, card } = entry;
  const r = record.tobler_run, b = r.budget;
  const box = card.querySelector(".budget");
  box.hidden = false;
  const pct = (v) => U.percentWords(v, { short: true });
  const shapeOf = (id) => record.features.find((f) => f.properties.role === "budget" && f.properties.deduction === id);
  const line = (cls, label, ha, share, x = {}) => {
    const li = el("li", null, `brow ${cls}`);
    const head = el(x.body ? "summary" : "div", null, "bhead");
    if (x.topic) { const sw = el("span", null, "swatch"); sw.style.background = topicInfo(x.topic).colour; sw.title = topicInfo(x.topic).label; head.append(sw); }
    head.append(el("span", label, "blabel"), el("span", ha, "bha"), el("span", share, "bpct"));
    if (!x.body) { li.append(head); return li; }
    const d = document.createElement("details");
    d.append(head, x.body);
    d.addEventListener("toggle", () => {
      if (!d.open) return;
      chooseRun(record, { fit: false });
      const g = x.shape;
      showHighlight(g ? [g] : []);
      if (g && !phone) fitTo(turf.featureCollection([g, record.features.find((f) => f.properties.role === "site")]), { maxZoom: 16 });
    });
    li.append(d);
    return li;
  };
  const bodyOf = (row) => {
    const body = el("div", null, "bbody");
    body.append(el("p", row.reason || "", "why"));
    const facts = [];
    if (row.buffer_m) facts.push(`Buffer ${row.buffer_m} m${row.changed ? "" : " (the default)"}.`);
    if (row.changed) facts.push(`Changed: ${row.changed}.`);
    if (row.count) facts.push(`${row.count} feature${row.count === 1 ? "" : "s"} within reach.`);
    if (row.centre_only) facts.push(`${row.centre_only} more mapped only as a centre point in OpenStreetMap, so their area isn't counted.`);
    if (row.no_area) facts.push(`${row.no_area} point${row.no_area === 1 ? "" : "s"} or line${row.no_area === 1 ? "" : "s"} with no buffer, so no area.`);
    if (row.unread) facts.push(`${row.unread} shape${row.unread === 1 ? "" : "s"} couldn't be read.`);
    if (row.partly) facts.push(`Partly checked: ${row.partly}.`);
    if (facts.length) body.append(el("p", facts.join(" "), "facts"));
    // Where the buffer comes from (package D): a rule or guidance, with its words, or a first cut.
    if (row.buffer_m && row.distance && !row.changed) {
      const p = el("p", `Distance: ${distanceNote(row.distance)}`, "bdist");
      if (webLink(row.distance.url)) { p.append(" "); const a = el("a", "Source"); a.href = row.distance.url; a.target = "_blank"; a.rel = "noopener"; p.append(a); }
      body.append(p);
    }
    const src = (row.source || []).map((x) => `${x.dataset}${x.publisher && !String(x.dataset).includes(x.publisher) ? ` (${x.publisher})` : ""}${x.licence ? `, ${x.licence}` : ""}`);
    if (src.length) body.append(el("p", src.join("; "), "src"));
    return body;
  };
  const ol = el("ol", null, "brows");
  ol.append(line("gross", "Gross site area", U.hectares(b.gross_ha), "100%"));
  const KIND = { hard: "can't build", buffer: "keep clear", avoid: "avoided by default" };
  for (const row of b.rows.filter((x) => x.state === "found" && x.ha > 0)) {
    ol.append(line(`minus ${row.kind}`, `− ${row.label}${row.buffer_m ? ` + ${row.buffer_m} m` : ""}`, U.hectares(row.ha), pct(row.share),
      { topic: row.topic, body: (() => { const bd = bodyOf(row); const k = KIND[row.kind] || row.kind; bd.prepend(el("p", k.charAt(0).toUpperCase() + k.slice(1), "kindtag")); return bd; })(), shape: shapeOf(row.id) }));
  }
  // The net row in the budget's own words (netWords): a plain figure, "at most" or "not worked out".
  const nw = netWords(b, { ha: U.hectares });
  ol.append(line(`net ${nw.bound}`, nw.label, nw.figure, nw.share, { body: (() => { const bd = el("div", null, "bbody"); bd.append(el("p", nw.bound === "exact" ? "What's left after the deductions above, outlined in blue on the map. Access, layout and drainage take more off later." : nw.note, "why")); return bd; })(),
    shape: record.features.find((f) => f.properties.role === "budget" && f.properties.part === "net") }));
  const soft = b.soft.filter((x) => x.state === "found" && x.ha > 0);
  if (soft.length) {
    ol.append(line("softhead", "Of which, usable at a cost", U.hectares(b.soft_ha), ""));
    for (const row of soft) ol.append(line("soft", row.label, U.hectares(row.ha), pct(row.share), { topic: row.topic, body: bodyOf(row), shape: shapeOf(row.id) }));
  }
  const notes = [];
  const nc = [...b.rows, ...b.soft].filter((x) => x.state === "not_checked");
  // What wasn't checked, and why, is in "What still needs checking" at the foot (gapsOf, 21 Dec): once, not in a
  // paragraph here as well. The summary above still names them.
  const clear = [...b.rows, ...b.soft].filter((x) => x.state === "none" || (x.state === "found" && !(x.ha > 0)));
  // Exactly what was looked for (Rob, 1 Dec: "I don't know whether it's checking buildings or not"): every deduction
  // and soft constraint the run had, found or not, with its buffer, what came of it and the data it was read from.
  // Closed, under the table; it replaces the one-line "Checked, nothing taken off".
  { const all = [...b.rows.map((x) => ({ ...x, soft: false })), ...b.soft.map((x) => ({ ...x, soft: true }))];
    const took = all.filter((x) => x.state === "found" && x.ha > 0).length;
    const d = el("details", null, "bchecked");
    d.append(el("summary", `What was checked: ${all.length} thing${all.length === 1 ? "" : "s"} looked for (${[took && `${took} found on the site`, clear.length && `${clear.length} checked, nothing to take off`, nc.length && `${nc.length} not checked`].filter(Boolean).join(", ")})`));
    const ul = el("ul");
    for (const row of all) {
      const what = row.soft ? "usable at a cost" : KIND[row.kind] || row.kind;
      const came = `${row.state === "not_checked" ? "not checked" : row.state === "found" && row.ha > 0 ? `${U.hectares(row.ha)} ${row.soft ? "of what's left" : "taken off"}` : "checked, nothing to take off"}${row.state !== "not_checked" && row.partly ? "; partly checked" : ""}`;
      const src = (row.source || []).map((y) => `${y.dataset}${y.publisher && !String(y.dataset).includes(y.publisher) ? ` (${y.publisher})` : ""}`).join("; ");
      const li = el("li", null, row.state === "not_checked" || row.partly ? "nc" : "");
      li.append(el("b", `${row.label}${row.buffer_m ? ` + ${row.buffer_m} m` : ""}`), document.createTextNode(` (${what}): ${came}.`), ...(src && row.state !== "not_checked" ? [el("span", ` ${src}`, "src")] : []));
      ul.append(li);
    }
    d.append(ul, el("p", "Nothing else is taken off. Access, layout, drainage and anything not in this list are for later work.", "bnote"));
    notes.push(d); }
  // How it was done goes in Basis and limits with what's planned (21 Dec): the person's changes, what was asked for
  // and not used, and where a protection distance came from. A change or an unused ask opens the box, as on a screen.
  const basis = (k, v) => { const p = el("p", null, "basis-row"); p.append(el("span", k, "k"), el("span", v, "v")); return p; };
  card.querySelector(".basis-extra").replaceChildren(...[
    b.changes?.length && basis("Your changes", `${b.changes.join("; ")}.`),
    b.unknown?.length && basis("Not used", `${b.unknown.join(", ")}: not something Tobler measures yet.`),
    b.notes?.length && basis("Protection distances", `${b.notes.join("; ")}.`),
  ].filter(Boolean));
  if (b.changes?.length || b.unknown?.length) card.querySelector(".basis").open = true;
  box.replaceChildren(el("p", U.localise(r.summary), "bsummary"), ol, ...notes);
}

// The slider's line: how many findings and how far, flags whose evidence is all further out,
// and the offer to re-assess when the distance differs from the one the flags were written for.
function paintReach(entry) {
  const { record, card, km } = entry;
  const r = record.tobler_run;
  // Inside the area only: either the run was screened that way, or the card is switched to it (0 km for an area).
  const inside = entry.area && km === 0;
  const here = r.site.role === "search_area" ? "in the search area" : "on site";
  const within = evidenceWithin(record, km);
  // Wide areas the site lies within (seas, regions, very large designations) aren't counted as findings; the checks name them.
  const found = within.filter((f) => !f.properties.surrounds);
  // Counted as lines, as re-assess reads them: since step 3 each radon cell or flood polygon is its own row, and 116
  // cells of one class on site are one finding (Fable). Entities replace this at step 5.
  // Rows sharing any entity are one line, as the link and re-assess count them (js/lines.js lineKeys).
  const lines = (fs) => ((keys) => new Set(fs.map((f) => keys.get(f.properties))).size)(lineKeys(fs.map((f) => f.properties)));
  const n = lines(found);
  const where = km === 0 ? (r.extent === "inside" && entry.area ? (r.site.role === "search_area" ? "inside the search area or touching its edge" : "inside the area or touching its edge") : here) : U.setDist(km);
  const line = card.querySelector(".reach-line");
  // No count of features on the card (U14, Rob 19 Dec): the line says how far the map shows, and the Data tab and the
  // map key hold the counts. Zero is still said, as none in what was read.
  const lead = n ? "Showing what was found" : "Nothing found";
  line.querySelector(".count").textContent = lead;
  line.querySelector(".pre").textContent = km === 0 ? " " : " within ";
  line.querySelector("output").textContent = where;
  line.querySelector(".post").textContent = n ? "" : " in the sources checked";
  line.querySelector(".onsite").textContent = "";
  card.querySelector('.reach input[type="range"]').setAttribute("aria-valuetext", `${lead}${km === 0 ? " " : " within "}${where}`);
  card.querySelectorAll(".flag").forEach((li, i) => {
    const f = r.flags[i];
    if (!f) return;
    const beyond = flagBeyond(f, km);
    li.classList.toggle("beyond", beyond);
    li.title = beyond ? (inside ? "All of this flag's evidence is outside the area" : `All of this flag's evidence is beyond ${U.setDist(km)}`) : "";
  });
  const stale = card.querySelector(".stale");
  const differs = Math.abs(km - r.assessed_within_km) > 1e-9;
  stale.hidden = !differs || !!r.study; // a study is judged once from its checks; the slider only shows more or less of them
  if (differs) {
    const was = r.assessed_within_km === 0 && entry.area ? "inside the area only" : `findings up to ${U.setDist(r.assessed_within_km)}`;
    // Greyed flags get their reason in words, not only a tooltip (Rob, 2 Dec: "greyed out for some reason").
    const dim = card.querySelectorAll(".flag.beyond").length;
    const greyed = dim ? ` ${dim === 1 ? "1 is" : `${dim} are`} greyed: ${dim === 1 ? "its" : "their"} evidence is all ${inside ? "outside the area" : `beyond ${U.setDist(km)}`}.` : "";
    stale.querySelector("span").textContent = `The flags were written for ${was}.${greyed}`;
    stale.querySelector("button").textContent = inside ? "Re-assess inside the area" : `Re-assess at ${U.setDist(km)}`;
  }
}
