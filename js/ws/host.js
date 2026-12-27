// The page's environment for the core (js/core.js createCore): what the analyst's tools can see and do here.
import { showGuide } from "./guide.js";
import { gapWords } from "../gaps.js";
import { createPlaceTools } from "../placetools.js";
import { activityFor } from "../converse.js";
import { callClaude } from "../claude.js";
import { atlasViaWorker, firmsViaWorker, epsgViaWorker, historicMapsViaWorker } from "../atlasclient.js";
import { CONFIG } from "../config.js";
import { pageRelease, releaseWords } from "../release.js";
import { resolveLayer } from "../fileimport.js";
import { loadCore, loadProfile, createCore, conversationSkillNames } from "../core.js";
import { skillMethod, SKILLS_MANIFEST } from "../skillref.js";
import { W, $, asset, store, ref, places, changed } from "./state.js";
import { viewBounds, scheduleRefresh, showCandidates, showArrivals, addFindings, clearFindings, clearCandidateFindings, showFindings, zoomTo, fitTo, showMeasureLine, putAside } from "./map.js";
import { placeByName, placeNamed, currentSite, renameTo, splitParts, newPlace, removePlace, applyGeometry, logEdit, addShape } from "./places.js";
import { fileGeodesy, paintFileCard, usePicked, closeSiteFile } from "./sitefile.js";
import { makeChoiceCard, paintStatus } from "./cards.js";
import { progressEvent, stopProgress } from "./progress.js";
import { showRun } from "./runcard.js";
import { el, note, activity, paintExamples, said, traceLine, offerSkills, showOffer, askAssetType } from "./chat.js";
import { guardScreening } from "./accountsync.js";
import { capMessage, fillLayers } from "./projects.js";

// ---- the host: what the analyst's tools can see and do -------------------------------------
// What every screen reads (js/core.js): the catalogue files, the skills and the industry profile, loaded after start-up.
// The host reads them from here (anchors, trusted, grids, irz, the screen config), so they're live once loaded.
const core = { skills: {} };
const skills = core.skills;
export let host;
// Screening runs: sealed NTR runs with their own tools; the conversation gets the headline, the card the detail.
// The industry profile in use (Settings → Industry; catalogue/industries/). Only Environment and Energy is ready so far.
export const assetPicks = () => W.profile?.asset_picks || null;
export const screenSkill = () => skills[W.profile?.skill || "ntr-screening"];
export let tools;
// The conversation doesn't load the NTR method itself: screen_site runs it as a sealed run.
// Nor the methods of studies that run sealed (the desk study, the developable area): loaded into the conversation, the
// desk study's Output section had the analyst rewrite the study in chat, JSON and all (review, 25 Nov).
export const conversationSkills = () => conversationSkillNames(W.profile, Object.keys(skills)).map((n) => skills[n]);

// Loads the industry index and the chosen (ready) profile, its screening skill if not already loaded, and puts its
// wording and examples on the page. Called at start and when Settings → Industry changes.
// The skills' manifest comes from tobler-api (B3); everything else is one of the site's own files.
const read = (path, kind) => fetch(path === SKILLS_MANIFEST ? `${CONFIG.proxyUrl.replace(/\/$/, "")}/skills` : asset(path)).then((r) => {
  const what = path === SKILLS_MANIFEST ? "Tobler's list of skills" : path;
  if (!r.ok) throw new Error(`${what} answered ${r.status}`);
  // A host that answers a missing file with a web page and 200 (fault 22): never read a page as a skill or a catalogue.
  if (/text\/html/i.test(r.headers.get("content-type") || "")) throw new Error(`${what} answered with a web page, not the file`);
  return kind === "text" ? r.text() : r.json();
});
export async function loadIndustry(stored) {
  await loadProfile(read, core, stored);
  W.industries = core.industries;
  W.profile = core.profile;
  // A skill that didn't load is lost alone (js/core.js loadProfile): say which, so a missing study isn't a mystery.
  if (core.skills_failed?.length) note(`Part of Tobler's method didn't load (${core.skills_failed.map((f) => f.skill.replace(/-/g, " ")).join(", ")}); the rest works. Reload the page to try again.`);
  const chip = document.querySelector(".chip[data-screen]");
  if (chip && W.profile.wording?.screen_chip) chip.textContent = W.profile.wording.screen_chip;
  paintExamples();
  changed("profile"); // the chips offer the profile's skills
  return W.profile;
}

// The core (js/core.js) adds anchors, trusted, grids, irz, the profile, the screen config and the screening to the host.
export function initHost() {
  // The version, in settings' About (H6): the runs this page makes say the same in their reports.
  const rl = $("release-line");
  if (rl) rl.textContent = `This is ${releaseWords(pageRelease())}.`;
  host = {
    ref,
    // Which version this page is (H6; tobler-web's build stamps it): every run it makes carries it.
    release: pageRelease(),
    fetchFn: (...a) => fetch(...a),
    atlas: atlasViaWorker,
    firms: firmsViaWorker,
    historicMaps: historicMapsViaWorker,
    epsg: epsgViaWorker,
    // Settings (the gear): pick datum transformations for the person ("choose", default) or offer them ("ask").
    // Datum transformations are chosen for the person (Rob, 20 Nov late night: simple and largely hidden). The tools still
    // ask when the best option is worse than 25 m. The old "Ask me" setting is gone.
    transformationChoice: () => "choose",
    // Settings (the gear): whether the person holds an Esri licence, so Esri-licensed layers can be used.
    esriLicence: () => store.get("esriLicence") === "yes",
    // Non-commercial data (e.g. WDPA): off by default; on only for people whose use allows it (Rob, 18 Nov).
    nonCommercial: () => store.get("nonCommercial") === "yes",
    // Share-alike data (CC BY-SA): on by default; off for people who can't share what they make on the same terms (Rob, 13 Dec).
    shareAlike: () => store.get("shareAlike") !== "no",
    // Count the same shape from two layers once in the checks: on by default (Rob, 24 Nov).
    mergeShapes: () => store.get("mergeShapes") !== "no",
    // The analyst (Rob, 9 Dec): off makes a screen the checks alone, with no model call (a demonstration of what the
    // analyst adds, and a quick screen that costs nothing).
    analyst: () => (store.get("analyst") === "off" ? "off" : "on"),
    view: () => viewBounds(),
    headers: {},
    places: () => [...places.values()],
    findPlace: placeByName,
    // The site in focus, for a screen named without its site (js/runkey.js resolveRun; reads only, never a write).
    focusedPlaceId: () => currentSite()?.id ?? null,
    skillText: (name) => skillMethod(skills[name]),
    onCandidates: showCandidates,
    // A place search's sources as they answer (13 Dec): candidates drop onto the map and the activity line counts them.
    onSearchProgress({ query, answered, candidates }) {
      showArrivals(candidates);
      const n = new Set(candidates.map((c) => c.lonlat.map((v) => (+v).toFixed(4)).join(","))).size;
      activity(`Searching for “${query}”: ${n ? `${n} found so far` : "nothing yet"} (${answered.join(", ")} answered)…`, true, "search");
    },
    addFindings,
    showFindings,
    // A place search's candidates, asked for by id (C16): marked as candidates and brought into view.
    showCandidatesById: (list) => { showCandidates(list); return fitTo({ type: "FeatureCollection", features: list.map((c) => ({ type: "Feature", properties: {}, geometry: c.geometry })) }, { maxZoom: 14 }); },
    // show_area: the view only. A town or area whole; never closer than a neighbourhood.
    // Resolves to what the map actually did, read back after the move (F96, 14 Dec): { reached, view, why }.
    showArea: (target) => { W.lastArea = target; return fitTo(target, { maxZoom: 14 }); },
    showGuide: (topic) => showGuide(topic),
    showMeasureLine: (ends, label) => showMeasureLine(ends, label),
    clearFindings,
    offerChoices: (o) => makeChoiceCard(o),
    pickedCandidate: () => W.lastPick,
    // A file the person dropped, waiting for them to pick the site from it; forgotten once used.
    loadedFile: () => W.siteFile?.file || null,
    fileUsed: () => closeSiteFile("used"),
    async resolveFileLayer(layer, operation) {
      if (!W.siteFile) throw new Error("No file is waiting.");
      const r = await resolveLayer(W.siteFile.file, layer, operation, { geodesy: fileGeodesy });
      paintFileCard();
      const { file } = W.siteFile;
      // One outline and nothing left to decide: it becomes the site at once. Otherwise the person picks from the card.
      const made = file.features.length === 1 && file.features[0].kind === "polygon" && !file.layers.some((l) => l.crs.pending);
      if (made) usePicked("parts", { force: true });
      return { ...r, site_made: made, ...(made ? {} : { features_waiting: file.features.length }) };
    },
    // The signed-out cap (H28): words for the analyst when there's no room, else null. The card shows either way.
    roomForSites: (n) => capMessage(n),
    addPlace({ feature, origin, scale, name, given, status = "proposed" }) {
      const full = capMessage(1);
      if (full) throw new Error(full);
      const id = crypto.randomUUID();
      const mode = feature.geometry.type === "Point" ? "point" : /LineString/.test(feature.geometry.type) ? "linestring" : "polygon";
      const { main, extra } = splitParts(feature.geometry);
      const bad = addShape(id, main, mode);
      if (bad) throw new Error(`The shape couldn't be drawn: ${bad.reason}`);
      const p = newPlace(id, feature, { status, origin, scale, extraParts: extra, name, given, by: "code" });
      if (extra.length) logEdit(p, `Published in ${extra.length + 1} parts; the map's edit handles move the largest part only.`);
      // A place made from a search: the other candidates leave the map.
      if (origin?.method === "words") clearCandidateFindings();
      // Another site's findings leave the map (U26). One made in a turn waits for its end (js/ws/chat.js followTurn), so
      // nothing the analyst is showing goes from under it.
      if (!W.busy) putAside(p);
      zoomTo(p, { by: "code" });
      return p;
    },
    updatePlace(name, feature, words) {
      const p = placeByName(name);
      if (!p) return;
      applyGeometry(p, feature, words);
      // A changed proposal is asked about again, next to the reply that asks.
      if (p.status !== "drawn") {
        p.status = "proposed"; paintStatus(p); scheduleRefresh();
        if (W.pendingReply?.isConnected) $("conversation").insertBefore(p.card, W.pendingReply);
      }
    },
    removePlace(name, by) {
      const p = placeByName(name);
      if (p) removePlace(p.id, by || { by: "analyst" });
    },
    personSaid: () => said.join("\n"),
    // Each message the person typed or picked, oldest first: what's planned is read from them in code (js/assetwords.js).
    personMessages: () => [...said],
    lastPersonText: () => said.at(-1) || "",
    renamePlace(name, to) {
      const p = placeByName(name);
      if (p) renameTo(p, to);
    },
    askAssetType: (name, question, opts) => askAssetType(name, question, opts),
    offerSkills: (name) => offerSkills(name),
  };
  createCore({
    data: core, host, callClaude, model: CONFIG.model,
    onRun: (record) => {
      const r = record.tobler_run;
      // The log keeps what the card shows, so a downloaded log explains the card on its own.
      W.runLog?.events.push({ screen_result: { run: r.id, place: r.place_id ?? null, ...(r.reach ? { reach: { scale: r.reach.scale, range: r.reach.range, furthest_km: r.reach.furthest_km, changes: r.reach.changes, not_used: r.reach.not_used } } : { distances: r.distances }), baseline: r.baseline, sea: r.sea, flags: r.flags.map((f) => ({ risk: f.risk, ...(f.overruled ? { overruled: f.overruled } : {}), theme: f.theme, confidence: f.confidence, nearest_km: f.nearest_km, evidence: f.evidence.map((e) => `${e.name}${e.check ? "" : ` ${e.distance_km} km`}${e.traced ? "" : " (not traced)"}`) })),
        checked: r.checked.map((c) => `${c.dataset}: ${c.result}${c.count ? ` ${c.count}` : ""}${c.why ? ` (${c.why})` : ""}`), gaps: r.data_gaps.map(gapWords), ...(r.parse_error ? { problem: r.parse_error } : {}),
        ...(r.debug ? { debug: r.debug } : {}), ...(r.note ? { note: r.note } : {}), usage: r.usage } });
      stopProgress(record);
      const site = placeNamed(r.site?.name || "");
      // A screen's asset type is the place's; a study's isn't (the developable area has its own few types).
      if (site && r.site.asset_type && !r.study) site.assetType = r.site.asset_type;
      showRun(record);
      fillLayers([record]); // what it carried in belongs to the site (step 2)
      if (r.offer?.items?.some((x) => x.state === "offered")) showOffer(record);
    },
    onEvent: (ev) => {
      progressEvent(ev);
      // While the progress card is up it is the only indicator; without one (an older path), the activity line says it.
      if (W.progress?.box.isConnected) { if (ev.type === "tool_start" || ev.type === "offer_start") activity(""); }
      else if (ev.type === "tool_start") activity(`Screening: ${activityFor(ev.name, ev.input)}…`, true, "pulse");
      else if (ev.type === "offer_start") activity(`${activityFor("offer_start")}…`, true);
      // How long the checks took before the model was asked (9 Dec): the split the digest can read.
      if (ev.type === "checks_done") W.runLog?.events.push({ screen_checks_done_ms: W.progress ? Date.now() - W.progress.t0 : null });
      if (ev.type === "offer") W.runLog?.events.push({ offer: { run: ev.run, offered: ev.offered } });
      if (ev.type === "round") W.runLog?.events.push({ screen_model_round: ev.round, ms: ev.ms, tokens_in: ev.input_tokens, tokens_out: ev.output_tokens, tool_calls: ev.tools });
      if (ev.type === "tool") {
        W.runLog?.events.push({ screen_tool: ev.name, ...(ev.baseline ? { baseline: true } : {}), input: ev.input, ms: ev.ms, ...(ev.error ? { error: ev.error } : { output: ev.output }) });
        W.runSteps?.append(el("li", `Screen${ev.baseline ? " (baseline)" : ""}: ${ev.name === "nearest_boundaries" ? `Checked boundaries within ${ev.input.within_km} km: ${ev.output?.found?.length ? ev.output.found.join("; ") : "none in reach"}` : traceLine(ev)}`, ev.error ? "err" : ""));
      }
    },
  });
  // Slim-first (18 Dec): a screen waits until its place's earlier screens are full records (they're compared and carried).
  guardScreening(host.screening);
  tools = createPlaceTools(host);
  Promise.all([
    loadCore(read, { data: core, withProfile: false }),
    loadIndustry(store.get("industry")),
  ]).catch((e) => note(`Something Tobler needs didn't load (${e.message}). Reload the page.`));
}
