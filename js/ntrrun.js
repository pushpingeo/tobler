// Sealed NTR runs: a screening runs as its own short agent loop (skill, fixed inputs, read-only data tools,
// structured result), never inside the conversation. The result is a run record: GeoJSON with provenance, the one
// source for the card, the map and later exports. No DOM, so the page, the scripts and the tests share it.
import { nearestOf } from "./statement.js";
import { withCompleteness, layerReadResult, positionsOf } from "./query.js";
import * as turf from "./vendor/turf.js";
import * as R from "./reference.js";
import { createPlaceTools } from "./placetools.js";
import { fileOriginText } from "./fileimport.js";
import { serviceOriginText } from "./servicesite.js";
import * as U from "./units.js";
import { buildScreenConfig, catalogueOf, assetTableOf, irzKeysFor, configRef } from "./screenconfig.js";
import * as CC from "./countryconfig.js";
import { withinReach, LADDER, ASSET_TYPES, MAX_KM, chooseAsset, readDistances, distancesFromInputs, resolveReaches, practiceIndex, changeLines, reachRecord, reachLine, changesLine, runBand, runDistancesLine, runFurthest, isLegacy, ladderBand, kmText } from "./reach.js";
import { nearestBoundaries, BOUNDARY_SOURCES } from "./boundaries.js";
import { DISCLAIMER } from "./disclaimer.js";
// The caveat for a screen of something the profile isn't built for, when the profile doesn't give its own words.
export const OUTSIDE_PROFILE = "A general screen: the method wasn't built for this kind of development, so treat it as a first look.";
import { aroundSiteKm2 } from "./datatools.js";
import { relationPart, zonesAtSite, isOnSite, combinedAccuracy, siteAccuracy, LAYER_DEFAULT_ACCURACY_M, meetsSite } from "./relation.js";
import { siteChange } from "./outofdate.js";
import { runDiff } from "./rundiff.js";
import { waterDepth, vesselTraffic, seaLines } from "./seavalues.js";
import { elevationFrom, elevationSignificance, elevationLine, elevationShort } from "./elevation.js";
import { readDecision, settleDecision, settleScreen } from "./industry.js";
import { gapWords } from "./gaps.js";
import { runJoins } from "./joins.js";
import { lineKey, lineKeys } from "./lines.js";
import { nearestOfEach } from "./nearestofeach.js";
import { relevanceOf, checkMaps, compareFlags, headlineOf, headlineText, relevanceLine, sourceNote, isRelevanceRun, flagWords, riskLine } from "./relevance.js";
import * as K from "./checks.js";
import { TOUCH_KM, groupEntities } from "./identity.js";
import { areasNear, regionsNear } from "./ukareas.js";
import { topicOf, TOPIC_IDS } from "./findings.js";
import { osmAnswers, OSM_KINDS } from "./osmchecks.js";
import { overpassQuery } from "./gazetteer.js";
import { osmSnapshot } from "./osmsnapshot.js";
import { classifyLicence } from "./licence.js";
// How long a run waits for Tobler's copy of OpenStreetMap (7 Dec; was the 20 s default of js/osmsnapshot.js).
export const RUN_COPY_WAIT_MS = 45000;
import { offerFor } from "./bringin.js";
import { areaBudget, budgetLines } from "./areabudget.js";
import { budgetRules, resolveDeductions, reachByCheck, classMatches, budgetSummary, netWords } from "./developable.js";
import { placeRole, coverageIn, whereText, applySearchArea, reword, sameShape, SEARCH_BAND, SEARCH_NOTE } from "./siterole.js";
import { presentationCrs, presentationLine } from "./presentation.js";
import { skillReady } from "./skillref.js";
import * as M from "./measure.js";
import { boxOf, entityOf, evidenceKey, fetchFilter, keyOf, osmIdOf, partFid, queryOf, sameSpot } from "./run/ids.js";
import { checkedFrom, notRaisedGap, parseResult, readLookFor, summaryFromResult, traceResult } from "./run/trace.js";
// Moved to js/run/ (H14, 14 Dec): re-exported so importers are unchanged while the split goes on.
export { findingId, evidenceKey, osmIdOf, queryOf, entityOf, fetchFilter } from "./run/ids.js";
export { summaryFromResult, parseResult, readLookFor, traceResult, traceFlags, notRaisedGap } from "./run/trace.js";
export { evidenceOf, evidenceWithin, nearestByTheme, flagBeyond, sameLines, reassess, headline, budgetHeadline } from "./run/reassess.js";
export { createScreening } from "./run/session.js";

// The band for a piece of evidence: a wide area the site lies within is "around the site", not "on site".
export const AROUND = "around the site";
// Inside a search area (a stand-in for an outline nobody found), distance 0 is "in the search area", not "on site".
// run: the run record's tobler_run (or anything with its reach, or an old run's distances).
export const bandOf = (p, run) => (p.surrounds ? AROUND : p.in_search_area && meetsSite(p) ? SEARCH_BAND : runBand(p.distance_km, run));

// tobler-run/2 (23 Nov): adds the checks. Old share links (tobler-run/1, no checks) still open.
// tobler-run/3 (8 Dec, the entity, step 4): query ids on answers, check sources, checked rows and evidence rows (queries),
// entity ids on a check's features. Outputs join by them (js/joins.js); a /2 record joins by title, for good.
export const RUN_SCHEMA = "tobler-run/3";
// The most flags the screen's analyst may raise: 12 since 29 Nov (Rob: raise from 8 and measure with three gate runs;
// keep it only if fewer found must facts are left out). Recorded on each screen, so the judgement score reads the
// limit the run had.
export const FLAG_LIMIT = 12;
// What a screen holds fixed, recorded in its config (js/screenconfig.js): the analyst's flag limit and the one ladder.
export const SCREEN_RULES = { flag_limit: FLAG_LIMIT, ladder: LADDER };
// The screen config a run uses (work package R, step 2): the host's own (host.config(), from the page, the gate and
// try-requests) or, for a host built the older way (the unit tests), one built from its checks, asset table and
// profile. Kept per host and rebuilt only when one of those changes. Step 3's single core builder retires the second way.
const builtFor = new WeakMap();
export function configFor(host, table = null) {
  const own = typeof host?.config === "function" ? host.config() : host?.config;
  if (own) return own;
  const checks = host?.checks || { checks: [], topics: [] }, assets = (typeof table === "function" ? table() : table) || { assets: {} }, profile = host?.profile?.() || null;
  const last = host && builtFor.get(host);
  if (last && last.checks === checks && last.assets === assets && last.profile === profile) return last.config;
  const config = buildScreenConfig({ checks, assets, profile, rules: SCREEN_RULES });
  if (host) builtFor.set(host, { checks, assets, profile, config });
  return config;
}
export const SCREEN_TOOLS = ["get_place", "find_data", "get_data", "find_features_near", "get_elevation"];
// Flags and findings carry a topic id in their "theme" field (the field name is kept for old records). Flags from
// the IFC skill, or records from before 24 Nov, carry PS codes or the six old themes; topicOf reads them all.
export const CONF_ORDER = { high: 0, medium: 1, low: 2 };
// Severity (how much it would matter if real) is kept apart from confidence (how sure the evidence is). A flag the
// analyst didn't rate sorts after the rated ones of the same confidence; nothing is guessed for it.
export const SEV_ORDER = { high: 0, medium: 1, low: 2 };
export const sevRank = (f) => SEV_ORDER[f.severity] ?? 3;
const round = (v, d = 2) => (v == null || !Number.isFinite(+v) ? null : Math.round(+v * 10 ** d) / 10 ** d);
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// The site as screened: a point gets a footprint circle (radius from the asset table: the footprint's own width, which
// belongs to the place); lines and areas as they are. asset: { footprint_km, label }.
// How on the site is held to positional accuracy (js/relation.js; Rob, 12 Dec 2026), for the record and the method line.
export function relationAccuracyRecord(origin) {
  const sa = siteAccuracy(origin), u = combinedAccuracy(sa);
  return { site_m: sa.m, site_basis: sa.basis, layer_default_m: LAYER_DEFAULT_ACCURACY_M, typical_within_m: u.within_m,
    rule: "on the edge, not on the site, when a feature lies only within the two sources' combined accuracy (√(site² + layer²)) of the edge, either side" };
}
export function relationAccuracyWords(origin) {
  const r = relationAccuracyRecord(origin);
  return `A feature that lies only within about ${Math.ceil(r.typical_within_m - 1e-9)} m of the site's edge, either side, is reported as along the site boundary (not clear whether on the site), not as on it or next to it: the positional accuracy of the site (${r.site_m} m, ${r.site_basis}) and of each layer (${r.layer_default_m} m where it states none), combined as √(a² + b²) (${r.typical_within_m} m).`;
}

// How the run's layers' positions were reached (phase B, 12 Dec 2026): one count per status over the layers read
// (each query once), for the record and the method line.
export function positionsRecord(checks = []) {
  const seen = new Map();
  for (const c of checks) for (const x of c.sources || []) if (x.positions?.status) seen.set(x.query || `${x.atlas_id}|${x.dataset}`, x.positions);
  const by = {};
  for (const p of seen.values()) by[p.status] = (by[p.status] || 0) + 1;
  const ops = [...new Map([...seen.values()].filter((p) => p.operation).map((p) => [p.operation.code, p.operation])).values()];
  return { by_status: by, operations: ops, layers: seen.size };
}
export function positionsWords(rec) {
  if (!rec?.layers) return "";
  const n = (k) => rec.by_status[k] || 0;
  const parts = [];
  if (n("transformed by Tobler")) parts.push(`${n("transformed by Tobler")} read in their own coordinates and taken to WGS 84 by Tobler${rec.operations.length ? ` (${rec.operations.map((o) => `${o.name}, EPSG:${o.code}`).join("; ")})` : ""}`);
  if (n("conversion only")) parts.push(`${n("conversion only")} on WGS 84's own datum (a projection only)`);
  if (n("declared WGS 84")) parts.push(`${n("declared WGS 84")} published in WGS 84 (not checked by Tobler)`);
  if (n("publisher's server")) parts.push(`${n("publisher's server")} as the publisher's server converted them (not checked by Tobler)`);
  return parts.length ? `Layer positions: ${parts.join("; ")}.` : "";
}

export function footprintOf(feature, asset) {
  if (feature.geometry.type !== "Point") return { feature, note: null };
  const f = M.circle(feature.geometry.coordinates, asset.footprint_km, { steps: 48 });
  return { feature: { type: "Feature", properties: {}, geometry: f.geometry }, note: `a point, screened as a ${asset.footprint_km} km footprint round it (default for ${/^(a|an) /.test(asset.label) ? asset.label : `a ${asset.label}`})` };
}

// The constraints screen, sealed (plan item 1, 26 Nov): one judgement of the checks, with no tools. What the checks
// couldn't answer goes in data_gaps, and up to three kinds of evidence the analyst would look for go in look_for:
// after the run, code searches the atlas for them and offers the layers to the person (js/bringin.js). Before this,
// the analyst searched the catalogue itself and brought in layers nobody asked for (Welsh layers at Stanlow).
export function screenPrompt(skill, flagLimit = FLAG_LIMIT) {
  // The prompt by name (B3, 5 Dec 2026): its text is in the private repo pushpingeo/tobler-skills, built by tobler-api.
  return { kind: "screen", skill: { name: skill.name, version: skill.version }, flag_limit: flagLimit };
}

export const isArea = (feature) => /Polygon/.test(feature?.geometry?.type || "");

// The search distances in the analyst's words: each check's reach is on its line; this says where they came from.
function reachLines(reach) {
  return [
    `Search distances: ${reachLine(reach)}. The furthest any check looked is ${kmText(reach.furthest_km)}. Each check's line gives its own reach.`,
    reach.asset?.note || null,
    reach.extended?.length ? `Extended for ${reach.asset.label}: ${reach.extended.map((e) => `${e.label} to ${kmText(e.to_km)}`).join("; ")} (${[...new Set(reach.extended.map((e) => e.why))].join("; ")}).` : null,
    changesLine(reach) || null,
    reach.not_used?.length ? `Not used: ${reach.not_used.map((n) => n.line).join("; ")}.` : null,
  ].filter(Boolean).join(" ");
}

export function firstMessage({ siteName, describe, inputs, reach: rr, footprintNote, origin, baseline = null, inside = false, searchArea = null }) {
  const reach = inside ? 0 : rr.furthest_km;
  const lines = [
    `Screen ${siteName}.`,
    `Site: ${R.summaryLine(describe)}${footprintNote ? `; ${footprintNote}` : ""}.`,
    origin ? `How the site was found: ${origin}.` : null,
    searchArea ? `This is a search area, not the site's outline: ${searchArea}. Nobody knows where on it the ${inputs.asset_label} would go. So nothing is "on site": a feature with distance 0 is "in the search area", and the run says how much of the area it covers (in_search_area). Say "in the search area" and give that share; a small share on the edge is something a layout could avoid. Severity is how much it would matter if it is on the site; the run caps the confidence of findings inside a search area. Put one line in data_gaps saying the site's outline wasn't found.` : null,
    `Setting: ${describe.offshore ? "offshore" : "onshore"}${describe.coast_km != null && describe.coast_km < 10 ? " (coastal: screen both ways)" : ""}.`,
    `Asset type: ${inputs.asset_label}${inputs.asset_assumed ? " (assumed: say so)" : ""}. Stage: ${inputs.stage || "greenfield (assumed: say so)"}.`,
    inputs.outside_profile ? `This is outside what the method was built for, so do a general screen with the same themes and say once in the summary that it's a first look. The card already carries this caveat: ${inputs.outside_profile}` : null,
    inputs.capacity_mw ? `Capacity: ${inputs.capacity_mw} MW.` : null,
    inputs.tip_height_m ? `Turbine tip height: ${inputs.tip_height_m} m.` : null,
    inside
      ? "Scope: inside the area only, as the person asked. The run fetched only what lies inside the area or touches its edge (distance 0, band \"on site\"); the surroundings were not screened. Assess only what is inside, and put one line in data_gaps saying the surroundings weren't screened."
      : reachLines(rr),
    inputs.focus ? `The person asked especially about: ${inputs.focus}.` : null,
    describe.offshore && describe.coast_km != null && describe.coast_km > reach
      ? `No land ${inside ? "inside the area" : "within any check's reach"} (the coast is about ${Math.round(describe.coast_km)} km away): settlements, schools, clinics, roads and other onshore receptors are out of reach. Don't list them as gaps; coastal communities matter only as spill reach beyond the checks' reach.` : null,
    baseline ? `The checks, by topic: your evidence. Each check is found, none found, or not checked with the reason; "must" marks a check its topic can't be called clear without. Not-checked lines are already on the card as gaps, so don't repeat them in data_gaps unless you have something to add:\n${baseline}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

// host: the same host the page gives createPlaceTools (atlas, firms, ref, trusted, fetchFn…). The run gets its own
// tools, with a host whose only place is the site footprint and whose findings go into the run, not the map.
export const SCREEN_MAX_TOKENS = 16000;

// A study's prompt, by name: one sealed judgement from the checks, no tools (text in pushpingeo/tobler-skills).
export function studyPrompt(skill) {
  return { kind: "study", skill: { name: skill.name, version: skill.version } };
}

export function studyMessage({ siteName, describe, origin, reach, baseline, searchArea = null, study }) {
  return [
    `${study.label} for ${siteName}.`,
    `Site: ${R.summaryLine(describe)}.`,
    origin ? `How the site was found: ${origin}.` : null,
    searchArea ? `This is a search area, not the site's outline: ${searchArea}. Nothing is "on site": a record at distance 0 is "in the search area". Put one line in data_gaps saying the outline wasn't found.` : null,
    reachLines(reach),
    `The checks, by topic (found, none found, or not checked with the reason). The card groups them as ${study.groups.map((g) => g.label.toLowerCase()).join(", ")}:\n${baseline}`,
    study.full_study_adds?.length ? `Not in open records here (the card already lists these as what a full desk study would add, so don't repeat them in data_gaps): ${study.full_study_adds.join("; ")}.` : null,
  ].filter(Boolean).join("\n");
}

async function studyTurn({ skill, callClaude, message, onEvent, prompt = null }) {
  const t0 = Date.now();
  const messages = [{ role: "user", content: message }];
  const resp = await callClaude({ prompt: prompt || studyPrompt(skill), messages });
  onEvent({ type: "round", round: 0, ms: Date.now() - t0, input_tokens: resp.usage?.input_tokens || 0, output_tokens: resp.usage?.output_tokens || 0, tools: 0 });
  const text = (resp.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return { text, usage: { input_tokens: resp.usage?.input_tokens || 0, output_tokens: resp.usage?.output_tokens || 0 }, history: [...messages, { role: "assistant", content: resp.content || [] }], stopReason: resp.stop_reason };
}

// A study's decision, settled in code: when every source check came back not checked, nothing can be said about
// linkages, so the decision is insufficient evidence whatever was written.
export function settleStudy(decision, { study, checks = [] } = {}) {
  if (!decision) return decision;
  const sources = new Set(study.groups.find((g) => g.id === "sources")?.checks || []);
  const ran = checks.filter((c) => sources.has(c.id));
  if (decision.value !== "insufficient evidence" && ran.length && ran.every((c) => c.state === "not_checked")) {
    return { ...decision, value: "insufficient evidence", changed: `from ${decision.value}: none of the source records could be checked` };
  }
  if (decision.value !== "insufficient evidence" && !ran.length) {
    return { ...decision, value: "insufficient evidence", changed: `from ${decision.value}: no source records cover this place` };
  }
  return decision;
}
// Every model call in a screening run asks for the larger reply limit (the conversation keeps the smaller one).
export const roomy = (callClaude) => (args) => callClaude({ ...args, maxTokens: SCREEN_MAX_TOKENS });

// study (optional): a skill other than the screen that judges the checks alone (the contamination desk study, 24 Nov):
// { id, label, groups: [{ id, label, checks: [check ids] }], decisions, full_study_adds }. The run carries out only its
// checks, then asks once for the judgement, with no tools: its data is the checks, all measured in code.
// broughtIn: layers the person brought in after an earlier run on this place (js/bringin.js), each { atlas_id, dataset,
// publisher, licence, topic, for }. A re-run fetches them again, out to its own reach, as evidence the analyst can cite,
// listed apart from the standard checks (Rob, 26 Nov: explore first, then re-run to have them judged).
// asset: the asset for this run (js/reach.js chooseAsset; a study or a budget makes its own). said: the person's
// distances, read (js/reach.js readDistances): { search, protection, not_used }.
// A run in stages (work package R, step 4): open the run, gather its checks, fetch their sources, trace the answers to
// evidence, ask for the one judgement, settle the record. Each stage reads and adds to one run object, so a stage can
// be run and tested on its own from a run prepared by the stages before it. A screen, a study and a budget share the
// stages; what differs between them is inside the stage that owns it (which checks, whether a model is asked).
export async function runScreening(args) {
  const run = openRun(args);
  await gatherChecks(run);
  await fetchChecks(run);
  traceChecks(run);
  announceChecks(run);
  await judge(run);
  return settleRecord(run);
}

// What code alone knows once the checks are traced, before the model has judged (9 Dec): the record as settleRecord
// would write it with no flags, marked `interim`. The page draws it while the judgement is awaited (a HAR on 9 Dec:
// 3.5 s of fetching, 28 s of model). Made only when a host asks (the event carries a function), from a copy of the run,
// so the gate, MCP and the finished record are untouched by it. A screen only: a study and a budget have their own shapes.
const NO_JUDGEMENT = { json: { flags: [], data_gaps: [], checked: [] }, summary: "" };
export const ANALYST_OFF_SUMMARY = "Checks only: the analyst is switched off in Settings, so nothing here was judged. Every check's answer is in the list and on the map, measured in code. Flags, what matters for this project and next steps come from the analyst.";
// The caps a screen ends at as checks only (js/modellimit.js codes, and tobler-api's own): an error carrying one of these
// as .code. "busy" isn't one: a minute's wait clears it, so it fails the turn and the person tries again.
export const CAP_CODES = new Set(["visitor_daily", "total_daily", "daily", "spend_cap", "own_key_spend", "own_key_bad", "analyst_timeout"]);
export const analystCappedSummary = (why) => `Checks only: the analyst couldn't judge this screen. ${why.replace(/\.?$/, ".")} Every check's answer is in the list and on the map, measured in code; flags, what matters for this project and next steps need the analyst.`;
export async function interimRecord(run) {
  const record = await settleRecord({ ...run, parsed: NO_JUDGEMENT, usage: { input_tokens: 0, output_tokens: 0 }, repaired: false, debug: {}, budgetOut: null });
  record.tobler_run.interim = true;
  delete record.tobler_run.not_raised;
  record.tobler_run.data_gaps = [];
  return record;
}
function announceChecks(run) {
  if (run.study || run.budget) return;
  const held = { ...run };
  let made = null; // made once, however many listeners ask (the page's map, the early gap search)
  try { run.onEvent({ type: "checks_done", record: () => (made ||= interimRecord(held)) }); } catch { /* a preview never stops a run */ }
}

// A check's plan that is answered by a tool (boundaries, depth, elevation, traffic) and has no answer yet.
const planFor = (plans, results, tool) => plans.find((p) => p.source?.tool === tool && !results.has(p.check.id));
// Stage 0, open the run: the site as screened (footprint, role), the run's evidence store, and its own sealed tools,
// whose only place is the site and whose findings go into the run, not the map. No network.
export function openRun({ host, site, inputs, asset, said = { search: [], protection: [], not_used: [] }, skill, study = null, callClaude: call, model = "", runId = "R1", onEvent = () => {}, now = () => new Date().toISOString(), broughtIn = [] }) {
  // The furthest any check looks (run.reach) is set when the checks are gathered; capture and exec read it then.
  const run = {};
  const callClaude = roomy(call);
  const started = now();
  const fp = footprintOf(site.feature, asset);
  // Inside only (areas, when the person asks): fetch only what's inside or touching; otherwise each check to its reach.
  const inside = inputs.extent === "inside" && isArea(site.feature);
  const screenPlace = { name: site.name, feature: fp.feature, origin: site.origin, status: "accepted", edits: [] };
  const evidence = [];
  const seen = new Map();
  const siteKm2 = isArea(fp.feature) ? M.areaKm2(fp.feature) : 0;
  // What the site is: a point is screened on a default footprint, which stands in for an outline nobody has, so it's a
  // search area too; an area is whatever make_place recorded (js/siterole.js).
  const role = site.feature.geometry.type === "Point"
    ? { role: "search_area", why: `a default ${asset.footprint_km} km footprint round a point` }
    : placeRole(site.origin, site.feature.geometry);
  const searchArea = role.role === "search_area" && isArea(fp.feature);
  const searchNote = searchArea ? SEARCH_NOTE(siteKm2, role.why) : null;
  // Candidate id (C1, C2…, from get_data's keep) → the evidence id it became (E1…): the join between a check's own
  // features and the map, the analyst and flags, by id, never by dataset title (the entity, step 2; invariant 13).
  // Also an OSM row's kind and id (osm:<kind>|way/1) → its evidence id (step 3).
  const idFid = new Map();
  const untrusted = new Set(); // atlas layers whose publisher ids aren't unique in this run (on the run as idsSetAside; the
  // query will carry it into the record, step 4)
  const rowBox = new Map(); // evidence key → the row's extent, to tell a repeated id from a reused one
  const rowAt = new Map(); // evidence id → its index in evidence
  const rowNamed = new Map(); // evidence id → whether its copy had a real name (not the type standing in)
  // Which of two copies of one feature the row shows: nearest, a real name over a stand-in, then name, then theme.
  const before = (a, an, b, bn) => a.distance_km !== b.distance_km ? a.distance_km < b.distance_km
    : an !== bn ? an : a.name !== b.name ? a.name < b.name : String(a.theme) < String(b.theme);
  // Every answer that held a row (the entity, step 4): one feature can come back from several queries (two checks
  // reading one layer by different name fields; the analyst asking again), and step 3 keeps it as one row.
  const addQuery = (props, q) => { if (q && !(props.queries ||= []).includes(q)) props.queries.push(q); };
  const capture = (list, meta = {}) => {
    const q = meta.query || null;
    for (const c of list) {
      const around = c.around_site ? c.area_km2 : aroundSiteKm2(siteKm2, c.geometry, c.distance_km);
      const dataset = c.source?.title || meta.dataset || "";
      // A point's position is part of it: SEPA's water records are named by activity, so two septic tanks on one site
      // are both "Sewage (Private) Primary" at 0 km and must stay two points (tidy 1a, 7 Dec). The same record twice
      // (two fetches) has the same position and is still one. Shapes keep the old key (a designation in parts is one).
      const at = c.geometry?.type === "Point" ? `|${c.geometry.coordinates.map((v) => round(v, 6)).join(",")}` : "";
      // The entity, step 3: a feature is keyed by itself where it says who it is. An atlas feature by its layer and the
      // publisher's own id (featureKey: the same feature fetched twice is one row, two parcels called the same are two);
      // an OpenStreetMap row by its OSM id. Anything else by title, name and distance, as before.
      // A layer whose publisher ids aren't unique (one id on two features in different places: a stale OBJECTID column,
      // a view) has them set aside for the run, and its features take the old key (Fable, step 3 review).
      let own = evidenceKey(c);
      const osmId = osmIdOf(c);
      const layer = c.source?.atlas_id || null;
      if (own && layer && untrusted.has(layer)) own = null;
      if (own && layer && seen.has(own) && !sameSpot(rowBox.get(own), boxOf(c.geometry))) { untrusted.add(layer); own = null; }
      // The old key is registered for every row too, so a layer whose ids are set aside part-way through still meets the
      // rows it already has (Fable: it made a second row for a feature it held).
      // By the layer where it's known (its atlas id), not its title: two layers with one title never share a row (Fable).
      // A row with no layer id keyed by its question (the entity, step 5), never the title; the title only with neither.
      const old = `${c.source?.atlas_id ? `atlas:${c.source.atlas_id}` : q ? q : norm(dataset)}|${norm(c.name)}|${round(c.distance_km, 3)}${at}`;
      const key = own || old;
      // The analyst cites evidence by this id (E1, E2…), from its tool output and the checks: code fills in the rest.
      if (seen.has(key)) {
        const had = seen.get(key);
        if (c.id) idFid.set(c.id, had);
        if (osmId) idFid.set(`osm:${osmId}`, had);
        if (!seen.has(old)) seen.set(old, had);
        // One feature fetched twice while the checks are fetched (two name fields, parallel calls): which copy the row
        // shows is decided by the copy, not by which answer came back first, so a site's map is the same each run.
        // Nearest first; then a real name over none; then by name, then theme. After the checks (the analyst's own
        // calls), the first row stands.
        const i = rowAt.get(had);
        const p0 = evidence[i]?.properties;
        const next = row(c, meta, had, around, dataset);
        if (own && !run.checksSettled && p0 && before(next.properties, !!c.name, p0, rowNamed.get(had))) {
          for (const x of p0.queries || []) addQuery(next.properties, x);
          evidence[i] = next; rowBox.set(key, boxOf(c.geometry)); rowNamed.set(had, !!c.name);
        } else if (p0) addQuery(p0, q);
        continue;
      }
      const fid = `E${evidence.length + 1}`;
      seen.set(key, fid);
      if (!seen.has(old)) seen.set(old, fid);
      rowBox.set(key, boxOf(c.geometry));
      if (c.id) idFid.set(c.id, fid);
      if (osmId) idFid.set(`osm:${osmId}`, fid);
      rowAt.set(fid, evidence.length);
      rowNamed.set(fid, !!c.name);
      evidence.push(row(c, meta, fid, around, dataset));
    }
  };
  // One evidence row from a feature as captured (its fid given).
  const row = (c, meta, fid, around, dataset) => {
    // Inside a search area: how much of it the feature covers, and where (equal-area, js/siterole.js).
    let where = null;
    if (searchArea && !around && c.geometry && meetsSite(c)) {
      try { where = coverageIn(fp.feature, c.geometry); } catch { where = null; }
      if (!where) where = { coverage: null, side: null };
    }
    return { type: "Feature", geometry: c.geometry, properties: {
      role: "evidence", fid, run: runId, name: c.name || c.type || "Unnamed feature", type: c.type || "", theme: meta.theme || "context",
      // Its name isn't its own (a stock word, a class, the layer's title: js/identity.js rule 3), so the map doesn't
      // print it (js/maplabels.js, 9 Dec). For display only: the analyst never reads it.
      ...(c.unnamed || !c.name ? { unnamed: true } : {}),
      // A feature that only touches the edge from outside is next to the site, in the first band, not "on site".
      distance_km: round(c.distance_km, 3), band: around ? AROUND : where ? SEARCH_BAND : ladderBand(c.relation === "adjacent" ? Math.max(c.distance_km, 1e-9) : c.distance_km, run.reach || MAX_KM),
      ...(around ? {} : relationPart(c)), area_km2: c.area_km2 ?? (around ? Math.round(around) : null),
      ...(where ? { in_search_area: true, ...(where.coverage != null ? { coverage: Math.round(where.coverage * 1000) / 1000 } : {}), ...(where.side ? { side: where.side } : {}) } : {}),
      ...(around ? { surrounds: true } : {}),
      dataset, publisher: meta.publisher || c.source?.publisher || "", licence: c.source?.licence || "",
      ...(meta.query ? { queries: [meta.query] } : {}),
      checked_at: now(), ...(c.extra && Object.keys(c.extra).length ? { details: c.extra } : {}),
    } };
  };
  const sealedHost = {
    ...host,
    places: () => [screenPlace],
    // One place in a sealed run: any place name means the site.
    findPlace: () => screenPlace,
    addPlace() { throw new Error("A screening run can't add places."); },
    updatePlace() { throw new Error("A screening run can't change places."); },
    renamePlace() { throw new Error("A screening run can't rename places."); },
    offerChoices: undefined, onCandidates: undefined, showFindings: undefined, clearFindings: undefined,
    addFindings: capture,
  };
  const tools = createPlaceTools(sealedHost);
  const checked = [];
  const calls = [];
  const lastOut = new Map(); // dataset id → the tool's own output, for the checks (the analyst sees a slimmer copy)
  const exec = async (name, input, meta = {}) => {
    if (!SCREEN_TOOLS.includes(name)) throw new Error(`${name} isn't available in a screening run.`);
    const i = { ...input };
    // The checks step keeps a layer to its own reach (meta.ownReach); anything else goes out to the run's furthest reach.
    if (name === "get_data") { i.place = site.name; i.within_km = inside ? 0 : meta.ownReach ? Math.min(MAX_KM, Math.max(0, +i.within_km || 0)) : Math.min(MAX_KM, Math.max(+i.within_km || 0, run.reach)); }
    // Every question has an id (the entity, step 4): the checks' and brought-in layers' come with the call; the analyst's
    // own are q:an:<dataset id> and q:an:near:<feature type>.
    if (name === "get_data" && !i.query) i.query = `q:an:${String(i.dataset || "").trim().toUpperCase()}`;
    if (name === "find_features_near" && !i.query) i.query = `q:an:near:${String(i.feature_type || "").trim()}`;
    if (name === "find_features_near") { i.anchor = /^C\d+$/i.test(String(i.anchor || "")) ? i.anchor : site.name; i.radius_km = inside ? 0 : Math.min(MAX_KM, Math.max(+i.radius_km || 0, run.reach)); }
    const t0 = Date.now();
    try {
      const out = await tools.exec(name, i);
      const { collect: _c, query: _q, ...logged } = i; // a callback isn't part of the record; the query id goes on checked
      calls.push({ tool: name, input: logged, ms: Date.now() - t0 });
      const c = checkedFrom(name, i, out); if (c) checked.push(meta.check ? { ...c, check: meta.check } : c);
      if (name === "get_data") lastOut.set(i.dataset, out);
      return out;
    } catch (e) {
      const { collect: _c, query: _q, ...logged } = i;
      calls.push({ tool: name, input: logged, ms: Date.now() - t0, error: String(e.message || e).slice(0, 200) });
      // A mistyped id (a candidate's C1 passed as a dataset) is the analyst's slip, not a source that wasn't checked.
      const realSource = name === "find_features_near" || (name === "get_data" && tools.datasets?.has?.(String(i.dataset || "").toUpperCase()));
      if (realSource) checked.push({ evidence: i.theme || "", dataset: i.dataset || i.feature_type, result: "not checked", why: String(e.message || e).slice(0, 200), ...(i.query ? { query: i.query } : {}) });
      throw e;
    }
  };
  return Object.assign(run, { host, site, inputs, asset, said, skill, study, callClaude, model, runId, onEvent, now, broughtIn,
    started, fp, inside, screenPlace, siteKm2, role, searchArea, searchNote, evidence, capture, idFid, idsSetAside: untrusted, tools, exec, checked, calls, lastOut });
}

// Stage 1, gather the checks: where the site is, the screen config, every check that applies here with its reach
// (a study keeps only its own; a budget's buffers set the reach), and "not checked" for those with no source.
// preview: only the plan is wanted (what would be checked and how far), so nothing that reaches the network starts.
export async function gatherChecks(run, { preview = false } = {}) {
  const { host, fp, asset, said, study, inside, checked } = run;
  const describe = await R.describe(host.ref, fp.feature);
  const offshore = !!describe.offshore;
  // The one coordinate system every output of this run shows (invariant 10), chosen while the checks run. Never throws.
  const presentationP = preview ? null : presentationCrs({ feature: fp.feature, origin: run.site?.origin || null, ref: host.ref, grids: host.grids || null, epsg: host.epsg || null });
  // Checks, in code, before the analyst starts (catalogue/config/checks.json; js/checks.js): every check that applies to
  // this site, at this scale, comes back found, none found or not checked with the reason, so the essentials never
  // depend on a lucky catalogue search and a topic with no data shows as a gap, never as silence.
  const config = configFor(host);
  const catalogue = catalogueOf(config);
  const flagLimit = config.rules?.flag_limit ?? FLAG_LIMIT;
  // An area budget (the developable area, 25 Nov) is always at site scale, and each of its checks looks out only as
  // far as its largest buffer: a feature further out can't touch the site.
  const budget = study?.budget || null;
  const scale = asset.scale || "local";
  const edges = LADDER; // every check reports on the one ladder (js/reach.js)
  const sb = turf.bbox(fp.feature);
  const studyChecks = study ? new Set(study.groups.flatMap((g) => g.checks)) : null;
  const budgetReach = budget ? reachByCheck(budget.deductions) : null;
  // Each check's reach (package A, 26 Nov): its own default, extended by the asset, overridden by the person; the
  // developable area's buffers win in a budget. The only search distance.
  // The site's country practice comes second, after Tobler's default (step 1b, 6 Dec): keyed by where the site is.
  const countries = describe.countries || [];
  const reachOpts = { scale, asset, inside, override: budgetReach ? (id) => budgetReach.get(id) : null, practice: config.practice || null, countries };
  const reaches = resolveReaches(catalogue, { ...reachOpts, search: said.search || [] });
  const defaults = resolveReaches(catalogue, reachOpts);
  const inScope = (id) => !studyChecks || studyChecks.has(id);
  const reachMax = Math.max(0, ...[...reaches].filter(([id]) => inScope(id)).map(([, r]) => r.km));
  const sea = offshore || (describe.coast_km != null && describe.coast_km <= reachMax);
  // UK nations and councils, Dutch provinces and Australian states, on their real outlines (invariant 2), out to the
  // furthest reach any check could use.
  const areas = await regionsNear((n) => host.ref.get(n), fp.feature, reachMax, { countries: describe.countries || [], offshore: !!describe.offshore });
  const plans = K.planChecks(catalogue, { bbox: sb, countries: describe.countries || [], offshore, sea, coast_km: describe.coast_km ?? null, areas }, scale,
    { inside, skill: study?.id || "screen", reaches, practice: practiceIndex(config.practice, countries) })
    .filter((p) => inScope(p.check.id));
  const reachRec = reachRecord({ asset, scale, plans, reaches, changes: changeLines(said.search || [], plans, defaults), protection: said.protection || [], notUsed: said.not_used || [], inside, budget: !!budget });
  // The furthest any check in this run looks: what's fetched for brought-in layers, the rings and the slider.
  const reach = inside ? 0 : reachRec.furthest_km;
  const runLike = { reach: reachRec };
  const results = new Map();
  for (const p of plans) {
    const u = K.unsourced(p);
    if (!u) continue;
    results.set(p.check.id, u);
    // In the run's list of sources too, so "what still needs checking" picks it up.
    const region = p.sources.length === 1 ? p.sources[0].region : null;
    checked.push({ evidence: p.check.topic, dataset: `${p.check.label}${region ? ` (${region})` : ""}`, result: "not checked", why: u.why, check: p.check.id });
  }
  // The configuration files this run used (design C): its country's practice and the file of every layer it planned.
  const configUsed = CC.configUsed(config.practice ? { practice: config.practice, ...config.config_files } : null,
    { countries, regions: plans.flatMap((p) => p.sources.filter((x) => !x.pending).map((x) => x.region)) });
  return Object.assign(run, { describe, offshore, presentationP, config, catalogue, flagLimit, budget, scale, edges, plans, reachRec, reach, runLike, results, sea, configUsed });
}

// Stage 2, fetch: each check's sources, once each. Boundaries first; then the atlas layers, OpenStreetMap and the
// raster values together; then each layer check's answer; then the layers the person brought in.
export async function fetchChecks(run) {
  await fetchBoundaries(run);
  await fetchLayers(run);
  answerLayerChecks(run);
  await fetchBroughtIn(run);
  await settleValues(run);
  return run;
}

// Borders and maritime boundaries (js/boundaries.js), for the check that asks for them.
export async function fetchBoundaries(run) {
  const { host, fp, plans, results, evidence, checked, capture, sea, edges, now, onEvent } = run;
  const toolPlan = (tool) => planFor(plans, results, tool);
  const fetchKm = (p) => Math.min(MAX_KM, Math.max(0, p.reach_km || 0));
  const asFeats = (list) => list.map((x) => ({ name: x.name, distance_km: x.distance_km, around_site: !!(x.surrounds || x.around_site) }));
  let boundaryFids = [];
  const bp = toolPlan("boundaries");
  if (bp) {
    try {
      const tb = Date.now();
      const nb = await nearestBoundaries({ ref: host.ref, site: fp.feature, withinKm: fetchKm(bp), atlas: host.atlas || null, host, sea, now });
      onEvent({ type: "tool", name: "nearest_boundaries", input: { within_km: fetchKm(bp), sea }, ms: Date.now() - tb, baseline: true,
        output: { found: nb.evidence.map((e) => `${e.name} (${e.type}) ${e.distance_km} km`), checked: nb.checked.map((c) => `${c.dataset}: ${c.result}${c.why ? ` (${c.why})` : ""}`) } });
      const e0 = evidence.length;
      // One question per source the boundaries tool asks (countries, maritime boundaries): q:boundaries:<title>. Not one
      // query for all, which made every boundary dataset one source in the report and the pack (step 4's gate).
      // By the source's own code from js/boundaries.js, not its title (Fable).
      const bq = (title) => `q:boundaries:${BOUNDARY_SOURCES.find((x) => x.title === title)?.id || title || "boundaries"}`;
      for (const title of [...new Set(nb.evidence.map((e) => e.source?.title || ""))]) capture(nb.evidence.filter((e) => (e.source?.title || "") === title), { theme: topicOf(bp.check.topic), query: bq(title) });
      boundaryFids = evidence.slice(e0).map((f) => f.properties.fid);
      for (const c of nb.checked) checked.push({ ...c, check: bp.check.id, query: bq(c.dataset) });
      // One source row per dataset the tool read, each with its query (Fable, step 4 review): the report, the pack and
      // the joins meet one row per layer, not the tool's "Countries; Maritime" line.
      const bSources = [...new Map(nb.checked.map((c) => [c.dataset, c])).values()].map((c) => ({ region: null, tool: "boundaries", dataset: c.dataset, publisher: c.publisher || null, licence: c.licence || null,
        ...(c.checked_at ? { checked_at: c.checked_at } : {}), query: bq(c.dataset), state: c.result === "not checked" ? "not_checked" : "answered" }));
      const failed = nb.checked.filter((c) => c.result === "not checked");
      if (nb.checked.length && failed.length === nb.checked.length) results.set(bp.check.id, { ...K.notChecked(bp, failed.map((c) => `${c.dataset}: ${c.why}`).join("; ")), sources: bSources });
      else {
        const r = K.fromFeatures(bp, asFeats(nb.evidence), edges, { dataset: nb.checked.map((c) => c.dataset).join("; "), publisher: [...new Set(nb.checked.map((c) => c.publisher).filter(Boolean))].join("; "),
          licence: [...new Set(nb.checked.map((c) => c.licence).filter(Boolean))].join("; "), checked_at: now(), fetched_km: fetchKm(bp) });
        if (failed.length) r.partly = failed.map((c) => `${c.dataset}: not checked (${c.why})`).join("; ");
        r.sources = bSources;
        results.set(bp.check.id, r);
        // Boundary rows as entities by the identity rules (a proper name with the shapes touching: one boundary in two
        // datasets is one), each part by its map id; the card, the map and the analyst read the check's members like any
        // count check's (the entity, step 6; featsOf and onceEach are gone). The count stays the tool's rows.
        const bRows = evidence.filter((f) => boundaryFids.includes(f.properties.fid) && (f.properties.surrounds || withinReach(f.properties.distance_km, r.reach_km ?? 0)));
        const box = (g) => { try { return turf.bbox({ type: "Feature", properties: {}, geometry: g }); } catch { return null; } };
        r.members = groupEntities(bRows.map((f) => ({ layer: f.properties.dataset, name: f.properties.name, geometry: f.geometry, bbox: f.geometry ? box(f.geometry) : null })))
          .map((g) => g.members.map((i) => bRows[i].properties).sort((a, b) => a.distance_km - b.distance_km))
          .sort((a, b) => a[0].distance_km - b[0].distance_km)
          .map(([p, ...rest]) => ({ fid: p.fid, name: p.name, distance_km: p.distance_km, ...(p.surrounds ? { around_site: true } : {}), ...(p.details?.sides ? { detail: p.details.sides } : {}),
            ...(rest.length ? { part_refs: rest.map((x) => ({ fid: x.fid })) } : {}) }));
      }
    } catch (e) {
      checked.push({ evidence: "transboundary", dataset: "boundaries", result: "not checked", why: String(e.message || e).slice(0, 160), check: bp.check.id });
      results.set(bp.check.id, K.notChecked(bp, String(e.message || e)));
    }
  }
  return run;
}

// Atlas layers and OpenStreetMap, awaited here; the raster values start here and are awaited in settleValues, after
// the brought-in layers, as before the split.
export async function fetchLayers(run) {
  const { host, site, fp, study, plans, results, scale, offshore, describe, inside, checked, capture, lastOut, tools, exec, now, onEvent } = run;
  const toolPlan = (tool) => planFor(plans, results, tool);
  // Atlas layers, each fetched once however many checks use it (JNCC's offshore set serves the SAC, SPA and marine
  // checks), out to the furthest reach any of them needs.
  // A policy line (Green Belt in Wales and Northern Ireland, 9 Dec) answers from the configuration, with no fetch.
  const layerPlans = plans.filter((p) => !results.has(p.check.id) && p.sources.some((x) => x.atlas_id || x.service || x.osm || x.policy));
  const layerFetch = new Map(); // keyOf(source) → { key, source, sources, km, fields, name_field }
  // OpenStreetMap (js/osmchecks.js): every kind any check asks for, in one query, each out to its own reach.
  const osmWants = new Map();
  for (const p of layerPlans) for (const x of p.sources.filter((y) => y.osm)) osmWants.set(x.osm, Math.max(osmWants.get(x.osm) || 0, Math.min(MAX_KM, Math.max(0, p.reach_km || 0))));
  for (const p of layerPlans) for (const x of p.sources.filter((y) => y.atlas_id || y.service)) {
    const key = keyOf(x);
    const l = layerFetch.get(key) || { key, source: x, sources: [], km: 0, below_km: Infinity, fields: new Set(), name_field: x.name_field || null, name_missing: x.name_missing || null, coverage: false,
      no_data: x.no_data || null, name_suffix: x.name_suffix || null };
    l.sources.push(x);
    // Every check layer fetches only to its own reach, up to 500 features (24 Nov): fetched further, a busy layer filled
    // its limit with features far away and undercounted the ones in reach (15+ scheduled monuments round Linlithgow).
    // Layers the person brought in go to the run's furthest reach.
    l.km = Math.max(l.km, Math.min(MAX_KM, Math.max(0, p.reach_km || 0)));
    l.below_km = Math.min(l.below_km, Math.min(MAX_KM, Math.max(0, p.reach_km || 0)));
    if (p.check.answer === "classes") l.coverage = true;
    for (const f of [x.code_field, x.filter?.field, x.class_field, ...(x.keep_fields || [])].filter(Boolean)) l.fields.add(f);
    layerFetch.set(key, l);
  }
  const layers = [...layerFetch.values()];
  // Values read off rasters (catalogue/trusted.json "values"): elevation over the footprint on every site on land,
  // water depth offshore, and AIS vessel traffic when the sea is within the traffic check's read_km. In parallel.
  const vals = host.trusted?.values || {};
  const elevSources = vals.elevation || [];
  const depthPlan = toolPlan("depth"), elevPlan = toolPlan("elevation"), trafficPlan = toolPlan("traffic");
  const wantDepth = !!depthPlan && offshore && elevSources.length > 0;
  const wantElev = !!elevPlan && !offshore && elevSources.length > 0;
  const trafficKm = trafficPlan?.check.read_km?.[scale] ?? 5;
  const wantTraffic = !!trafficPlan && !inside && !!vals.traffic && (offshore || (describe.coast_km != null && describe.coast_km <= trafficKm));
  const fetchFn = host.fetchFn || globalThis.fetch;
  const seaVals = {};
  let elevation = null, elevSig = null;
  // query: the value's question id (q:sea:<name>), on the check's source as on its checked row and evidence.
  const valueResult = (plan, got, ok, query) => {
    if (!plan || !got) return;
    const meta = { ...got.checked, query };
    if (got.checked.result === "not checked") { results.set(plan.check.id, K.notChecked(plan, got.checked.why, meta)); return; }
    const text = ok();
    if (text) results.set(plan.check.id, K.fromValue(plan, { text, meta }));
    else results.set(plan.check.id, { ...K.notChecked(plan, got.checked.why || "no reading on the site", meta), reason: "failed" });
  };
  const seaJob = (wantDepth || wantElev || wantTraffic) ? (async () => {
    const t0 = Date.now();
    const [d, e, t] = await Promise.all([
      wantDepth ? waterDepth({ site: fp.feature, sources: elevSources, fetchFn, now }) : null,
      wantElev ? elevationFrom(elevSources, { feature: fp.feature, fetchFn, now, setting: "land" }) : null,
      wantTraffic ? vesselTraffic({ site: fp.feature, closeKm: trafficKm, source: vals.traffic, fetchFn, now }) : null,
    ]);
    if (d) { checked.push({ ...d.checked, check: depthPlan.check.id, query: "q:sea:depth" }); if (d.depth) seaVals.depth = d.depth; if (d.elevation) elevation = d.elevation; }
    if (e) { checked.push({ ...e.checked, check: elevPlan.check.id, query: "q:sea:elevation" }); if (e.elevation) { elevation = e.elevation; elevSig = elevationSignificance(elevation); } }
    if (t) { checked.push({ ...t.checked, check: trafficPlan.check.id, query: "q:sea:traffic" }); if (t.traffic) seaVals.traffic = t.traffic; capture(t.evidence, { theme: topicOf(trafficPlan.check.topic), query: "q:sea:traffic" }); }
    // The card's short line for each value (the source goes beside it, from the check's record).
    valueResult(depthPlan, d, () => (seaVals.depth ? seaLines({ depth: seaVals.depth })[0].split(". ")[0].replace(/^Water depth /, "") : null), "q:sea:depth");
    valueResult(elevPlan, e, () => (elevation ? elevationShort(elevation, elevSig).replace(/ \(NOAA\)\.$/, "").replace(/^Elevation /, "") : null), "q:sea:elevation");
    const tv = seaVals.traffic;
    valueResult(trafficPlan, t, () => (tv ? seaLines({ traffic: tv })[0].replace(` ${tv.dataset} (${tv.publisher}).`, "").replace(/\.$/, "").replace(/^Vessel traffic \(AIS, (\d{4} annual average)\): /, "$1: ") : null), "q:sea:traffic");
    const lines = [...(elevSig ? [elevationLine(elevation, elevSig)] : []), ...seaLines(seaVals)];
    const notChecked = [d, t, e && e.checked.result === "not checked" ? e : null].filter((x) => x && x.checked.result !== "features")
      .map((x) => `${x.checked.dataset}: ${x.checked.result}${x.checked.why ? ` (${x.checked.why})` : ""}`);
    onEvent({ type: "tool", name: "sea_values", input: { depth: wantDepth, elevation: wantElev, traffic: wantTraffic }, ms: Date.now() - t0, baseline: true, output: { lines, not_found: notChecked } });
    return { lines, notChecked };
  })() : null;
  onEvent({ type: "baseline", layers: layers.length + (seaJob ? 1 : 0) });
  // Settings: count the same shape from two layers once (on unless the person switched it off).
  const mergeShapes = host.mergeShapes ? !!host.mergeShapes() : true;
  const layerAnswers = new Map(); // atlas_id (or osm:<kind>) → { features, meta } or { not_checked }
  const osmJob = osmWants.size ? (async () => {
    const t0 = Date.now();
    const kinds = [...osmWants.keys()];
    onEvent({ type: "tool_start", name: "openstreetmap", input: { kinds } });
    // Tobler's own copy of OpenStreetMap first (js/osmsnapshot.js), Overpass when the site is outside it or it can't
    // be read. host.osmSnapshot: a test's own source, or null to go straight to Overpass.
    // The copy gets RUN_COPY_WAIT_MS in a run (7 Dec digest: 39 reads on asktobler.com timed out at the old 20 s, on
    // dense Central Belt sites at wind-farm reach, where a read on a fast server takes 6 s; the page's own device
    // decodes the features, so a slow laptop or phone needs longer). The place search keeps the 20 s default.
    const snapshot = host.osmSnapshot !== undefined ? host.osmSnapshot : osmSnapshot({ fetchFn: host.fetchFn || globalThis.fetch, timeoutMs: RUN_COPY_WAIT_MS });
    // A study run is sealed and nobody waits on each step, so Overpass gets the patient wait (55 s, a retry); a
    // constraints screen keeps the quick one (js/gazetteer.js OVERPASS_SPEEDS). After the copy has failed (it has
    // already had its 45 s), Overpass gets the quick wait only: the public servers are a fallback, not a dependable
    // second source (30 Nov to 5 Dec they were down whenever the copy failed), and a study shouldn't wait 100 s.
    const patient = !!study;
    const got = await osmAnswers({ wants: osmWants, site: fp.feature, accuracy: combinedAccuracy(siteAccuracy(site.origin)), snapshot, timeoutS: patient ? 50 : 25,
      onOverpass: () => onEvent({ type: "tool_start", name: "openstreetmap", input: { kinds, overpass: true, patient } }),
      query: (q, { copyFailed = false } = {}) => overpassQuery(q, host.fetchFn || globalThis.fetch, host.headers || {}, { patient: patient && !copyFailed }), now });
    for (const [kind, a] of got) {
      const query = queryOf(`osm:${kind}`);
      // OpenStreetMap is mapped in WGS 84 (phase B, design change 11): its positions are WGS 84 by declaration.
      const osmGeo = a.not_checked ? {} : { meta: { ...(a.meta || {}), geodesy: { status: "declared WGS 84", accuracy_m: null, why: "OpenStreetMap is mapped in WGS 84; positions as its contributors placed them." } } };
      layerAnswers.set(`osm:${kind}`, { ...withCompleteness({ ...a, ...osmGeo }), query });
      const plan = layerPlans.find((p) => p.sources.some((x) => x.osm === kind));
      if (a.not_checked) { checked.push({ evidence: kind, dataset: `OpenStreetMap: ${kind}`, publisher: "OpenStreetMap contributors", result: "not checked", why: a.not_checked, check: plan.check.id, query }); continue; }
      checked.push({ evidence: kind, dataset: a.meta.dataset, publisher: a.meta.publisher, licence: a.meta.licence, result: a.features.length ? "features" : a.meta.capped ? "not checked" : "none found", ...(!a.features.length && a.meta.capped ? { why: "Only a sample came back from OpenStreetMap here, and none of it is within reach, so this isn't a clear none." } : {}), count: a.features.length, within_km: a.meta.fetched_km, checked_at: a.meta.checked_at, via: a.meta.via, ...(a.meta.data_as_of ? { data_as_of: a.meta.data_as_of } : {}), check: plan.check.id, query });
      // An OSM row is held by its kind and id: one element can be two kinds (a port and a ferry terminal), and the
      // rows' titles still join a few outputs until step 4 (Fable, step 3 review).
      // A line's other ways (pieces) are parts of its entity (the entity, step 6): each held by its kind and id, and each
      // its own evidence row, so the map draws the whole line and a flag highlights all of it. Homes' and buildings'
      // pieces (network layers) stay shapes for the area budget.
      const isLine = !!OSM_KINDS[kind]?.line;
      const keyed = (x) => { if (x.osm) { x.osm_key = `${kind}|${x.osm}`; x.part = `osm:${x.osm_key}`; } };
      for (const f of a.features || []) {
        keyed(f);
        if (isLine) for (const p of f.pieces || []) keyed(p);
        if (!f.bbox && f.geometry) { try { f.bbox = turf.bbox({ type: "Feature", properties: {}, geometry: f.geometry }); } catch { /* no box: measured as before */ } }
      }
      const src = (x) => ({ title: a.meta.dataset, publisher: a.meta.publisher, licence: a.meta.licence, url: `https://www.openstreetmap.org/${x.osm}` });
      // The layer's precision (every OpenStreetMap binding, 50 m; 8 Dec): every reader words a near distance the same way.
      const prec = plan?.sources.find((x) => x.osm === kind)?.precision_m ? { precision_m: plan.sources.find((x) => x.osm === kind).precision_m } : {};
      capture(a.features.flatMap((f) => [
        { name: f.name, ...(f.unnamed ? { unnamed: true } : {}), type: kind, geometry: f.geometry, distance_km: f.distance_km, extra: f.extra, ...relationPart(f), ...prec, osm: f.osm_key, source: src(f) },
        // A piece's own relation (measured in js/osmchecks.js), not the whole line's.
        ...(isLine ? (f.pieces || []).filter((p) => p.osm_key).map((p) => ({ name: p.name || f.name, ...((p.name ? p.unnamed : f.unnamed) ? { unnamed: true } : {}), type: kind, geometry: p.geometry, distance_km: p.distance_km, extra: f.extra, ...relationPart(p), ...prec, osm: p.osm_key, source: src(p) })) : []),
      ]), { theme: topicOf(plan.check.topic), query });
    }
    onEvent({ type: "tool", name: "openstreetmap", input: { kinds }, ms: Date.now() - t0, baseline: true,
      output: Object.fromEntries([...got].map(([k, a]) => [k, a.not_checked ? `not checked (${a.not_checked})` : `${a.features.length} within ${a.meta.fetched_km} km, ${a.meta.via === "copy" ? `Tobler's copy${a.meta.data_as_of ? ` (data as of ${String(a.meta.data_as_of).slice(0, 10)})` : ""}` : "Overpass"}`])) });
  })() : null;
  await Promise.allSettled([...(osmJob ? [osmJob] : []), ...layers.map(async (l) => {
    const x = l.source, rec = x.record || {};
    // A keyed service (not in the atlas) is asked through its own host function (js/datatools.js get_data); its record
    // is the binding's, as an atlas layer's is, until the atlas lists it (atlas request, 9 Dec).
    const id = x.service
      ? tools.useDataset({ id: `service:${x.service}`, title: rec.title || x.service, publisher: rec.publisher || "", licence: rec.licence || "", licence_class: classifyLicence(rec.licence).class,
        service: { key: x.service, title: rec.title || x.service, access: { type: x.service } }, concepts: [] }, "B")
      : tools.useDataset({ id: x.atlas_id, title: rec.title || x.atlas_id, publisher: rec.publisher || "", licence: rec.licence || "", capabilities: ["query"], concepts: [] }, "B");
    const check = layerPlans.find((p) => p.sources.includes(x));
    const filter = fetchFilter(l.sources);
    let got = [];
    const input = { dataset: id, place: site.name, theme: topicOf(check.check.topic), within_km: l.km, limit: 500, ...(l.fields.size ? { fields: [...l.fields] } : {}), ...(l.name_field ? { name_field: l.name_field } : {}), ...(l.name_missing ? { name_missing: l.name_missing } : {}),
      ...(filter ? { filter } : {}), ...(l.no_data ? { no_data: l.no_data } : {}), ...(l.name_suffix ? { name_suffix: l.name_suffix } : {}), ...(x.precision_m ? { precision_m: x.precision_m } : {}) };
    // Asked again close in when a capped answer leaves these checks with nothing (the query, Rob 8 Dec).
    const closeIn = { below_km: l.below_km, on_site: l.coverage };
    const query = queryOf(l.key); // the close-in re-ask is part of this answer
    const t0 = Date.now();
    onEvent({ type: "tool_start", name: "get_data", input });
    try {
      const output = await exec("get_data", { ...input, close_in: closeIn, query, collect: (features) => { got = features; } }, { check: check.check.id, ownReach: true });
      onEvent({ type: "tool", name: "get_data", input, output, ms: Date.now() - t0, baseline: true });
      // This fetch's own output and features: two fetches of one layer share its dataset id and title.
      const raw = output;
      if (!raw || raw.not_checked) { layerAnswers.set(l.key, { not_checked: raw?.not_checked || "no reply", meta: raw || {}, query }); return; }
      // A layer that tiles everywhere it maps (FEMA's NFHL: every mapped community is covered wall to wall, minimal
      // hazard included; EIA practice, 13 Dec) holds nothing at all in reach only where it has no map: not checked,
      // never none. fills_coverage on the binding is the reason said.
      const fills = l.sources.find((x) => x.fills_coverage);
      if (fills && !got.length && !raw.capped && !raw.wide_failed) { layerAnswers.set(l.key, { not_checked: fills.fills_coverage, meta: raw, query }); return; }
      // Each feature with its own extent (duplicates across layers) and, for class layers, the share of the site it
      // covers (equal-area, js/siterole.js), so a polygon that only touches the edge isn't counted as on the site.
      const cov = (c) => { if (!l.coverage || c.distance_km > 0 || !isArea(fp.feature)) return null; try { return coverageIn(fp.feature, c.geometry)?.coverage ?? 0; } catch { return null; } };
      const box = (c) => { try { return turf.bbox({ type: "Feature", properties: {}, geometry: c.geometry }); } catch { return null; } };
      // Identity (the entity, step 5): a name that's a description, a label or the layer's title is shown, never matched
      // (name_is_label, Rob 8 Dec); and how near two parts must come to touch grows with how much this fetch simplified
      // them (fault 63: each shape is simplified on its own, so a shared boundary opens up).
      const label = l.sources.some((x) => x.name_is_label);
      const od = raw.outline_detail || {};
      const touchKm = (c) => { const m = od.near_simplified_m != null && c.distance_km <= (od.near_km ?? 0) ? od.near_simplified_m : od.simplified_m; return m > 0 ? round(TOUCH_KM + m / 1000, 3) : null; };
      layerAnswers.set(l.key, withCompleteness({ query, features: got.map((c) => ({ cid: c.id, ...(evidenceKey(c) ? { part: evidenceKey(c) } : {}), name: c.name, ...(c.unnamed || label ? { unnamed: true } : {}), ...(touchKm(c) ? { touch_km: touchKm(c) } : {}), distance_km: c.distance_km, around_site: !!c.around_site, extra: c.extra || {}, bbox: box(c), geometry: c.geometry, coverage: cov(c), ...relationPart(c) })),
        meta: { dataset: raw.dataset, publisher: raw.publisher, licence: raw.licence, checked_at: raw.checked_at, capped: raw.capped || false, ...(raw.partly_checked ? { partial: raw.partly_checked } : {}), returned: raw.returned_by_service, ...(raw.capped && raw.fetch_limit && !raw.wide_failed ? { limit: raw.fetch_limit } : {}), ...((raw.capped || raw.wide_failed) && raw.complete_within_km != null ? { complete_within_km: raw.complete_within_km } : {}), ...(raw.wide_failed ? { wide_failed: raw.wide_failed } : {}), fetched_km: raw.within_km,
          ...(raw.no_data_areas?.length ? { no_data: raw.no_data_areas } : {}), ...(raw.geodesy ? { geodesy: raw.geodesy } : {}) } }));
    } catch (e) {
      onEvent({ type: "tool", name: "get_data", input, error: String(e.message || e), ms: Date.now() - t0, baseline: true });
      layerAnswers.set(l.key, { not_checked: String(e.message || e), query });
    }
  })]);
  return Object.assign(run, { layerPlans, layers, layerAnswers, mergeShapes, seaJob, seaVals, valuePlans: { depthPlan, elevPlan, trafficPlan, wantDepth, wantElev, wantTraffic }, valuesRead: () => ({ elevation, elevSig }) });
}

// Each layer check's answer from its sources' answers (js/checks.js), with the IRZ reading and the zone answer.
export function answerLayerChecks(run) {
  const { host, fp, inputs, config, layerPlans, layerAnswers, mergeShapes, edges, results, checked, searchArea } = run;
  for (const p of layerPlans) {
    // A policy line is a whole answer with nothing in it: the policy says there's nothing to find (js/checks.js).
    const policyAnswer = (x) => ({ source: x, features: [], meta: { dataset: x.record?.title || null, publisher: x.record?.publisher || null, licence: x.record?.licence || null, completeness: "complete" } });
    const answers = p.sources.map((x) => (x.pending ? { source: x } : x.policy ? policyAnswer(x) : { source: x, ...(layerAnswers.get(keyOf(x)) || { not_checked: "not fetched" }) }));
    const r = K.fromSources(p, answers, edges, { ...(mergeShapes ? { sameShape } : {}), setAside: run.idsSetAside, site: fp?.feature });
    // The SSSI Impact Risk Zones: the zones the site is in, read for this kind of development (the profile's
    // categories for the asset type; "all consultations" always).
    if (p.check.decode === "irz" && r.state !== "not_checked") {
      const codes = answers.flatMap((a) => (a.features || []).filter(meetsSite).map((f) => K.irzCodeOf(f.extra?.[a.source.code_field]))).filter(Boolean);
      const keys = irzKeysFor(config, inputs.asset_type);
      r.irz = K.decodeIrz(codes, host.irz, keys);
      r.irz_codes = [...new Set(codes)].slice(0, 12);
    }
    // The zone answer (js/relation.js): for a check that asks "is the site inside?", how much of the site the zones
    // cover together, each piece once; and when it isn't inside, a zone next to it is said.
    if (p.check.answer === "inside" && isArea(fp.feature) && !searchArea && r.state !== "not_checked") {
      const feats = answers.flatMap((a) => (a.features || []).filter((f) => f.geometry && K.passes(a.source, f)));
      if (r.state === "found") {
        try {
          const z = zonesAtSite(fp.feature, feats.filter(isOnSite).map((f) => ({ name: f.name, geometry: f.geometry })));
          if (z.zones.length) { r.site_share = z.site_share; if (z.zones.length > 1) r.zones = z.zones.length; }
        } catch { /* the line keeps its name without a share */ }
      } else {
        const next = feats.filter((f) => f.relation === "adjacent").sort((a, b) => a.distance_km - b.distance_km)[0];
        if (next) r.next_to = { name: next.name, distance_km: round(next.distance_km, 3) };
      }
    }
    results.set(p.check.id, r);
    // A pending source beside answered ones is still a gap to list.
    for (const a of answers.filter((y) => y.source.pending)) checked.push({ evidence: p.check.topic, dataset: `${p.check.label} (${a.source.region})`, result: "not checked", why: K.pendingWhy(a.source), check: p.check.id });
  }
  return run;
}

// Layers the person brought in after an earlier run: fetched again, each to the run's reach. Never in a budget.
export async function fetchBroughtIn(run) {
  const { site, budget, broughtIn, reach, tools, exec, lastOut, now, onEvent } = run;
  // Layers the person brought in after an earlier run: fetched again here, each to the run's reach.
  const brought = [];
  await Promise.all((budget ? [] : broughtIn).map(async (b) => {
    const id = tools.useDataset({ id: b.atlas_id, title: b.dataset, publisher: b.publisher || "", licence: b.licence_full || b.licence || "", capabilities: ["query"], concepts: [] }, "B");
    const input = { dataset: id, place: site.name, theme: topicOf(b.topic || "context"), within_km: reach, limit: 500 };
    const t0 = Date.now();
    onEvent({ type: "tool_start", name: "get_data", input });
    try {
      await exec("get_data", { ...input, query: `q:in:${b.atlas_id}` }, { ownReach: true });
      const raw = lastOut.get(id) || {};
      onEvent({ type: "tool", name: "get_data", input, output: raw, ms: Date.now() - t0, baseline: true });
      brought.push({ ...b, dataset: raw.dataset || b.dataset, checked_at: raw.checked_at || now(), within_km: reach, ...(raw.not_checked ? { not_checked: String(raw.not_checked).split(/(?<=\.)\s/)[0].slice(0, 160) } : { count: raw.within_distance ?? 0 }) });
    } catch (e) {
      onEvent({ type: "tool", name: "get_data", input, error: String(e.message || e), ms: Date.now() - t0, baseline: true });
      brought.push({ ...b, checked_at: now(), within_km: reach, not_checked: String(e.message || e).slice(0, 160) });
    }
  }));
  return Object.assign(run, { brought });
}

// The raster values (elevation, water depth, vessel traffic) started in fetchLayers: their lines, and "not checked"
// for a value check left without an answer.
export async function settleValues(run) {
  const { seaJob, results } = run;
  const { depthPlan, elevPlan, trafficPlan, wantDepth, wantElev, wantTraffic } = run.valuePlans;
  const seaRes = seaJob ? await seaJob.catch((e) => ({ lines: [], notChecked: [`elevation, water depth and vessel traffic: not checked (${String(e.message || e).slice(0, 120)})`] })) : null;
  if (seaRes && seaJob) for (const p of [depthPlan, elevPlan, trafficPlan]) if (p && !results.has(p.check.id) && ((p === depthPlan && wantDepth) || (p === elevPlan && wantElev) || (p === trafficPlan && wantTraffic))) results.set(p.check.id, K.notChecked(p, seaRes.notChecked[0] || "no reading"));
  return Object.assign(run, { seaRes, ...run.valuesRead() });
}

// A piece of evidence as the analyst reads it: its name, then how far; with its evidence id first, the id a flag cites (E7).
const plainName = (f) => `${f.name}${f.details?.sides ? ` [${f.details.sides}${f.details.line_type ? `, ${f.details.line_type}` : ""}]` : ""} ${f.surrounds ? "(around the site: a wide area it lies within)" : `${f.distance_km} km`}`;
const nameOf = (f) => `${f.fid ? `${f.fid} ` : ""}${plainName(f)}`;

// Stage 3, trace: the checks' answers in plan order, each tied to its evidence on the map by id, and the lines the
// analyst will read. No network and no model.
export function traceChecks(run) {
  const { site, study, plans, results, evidence, calls, catalogue, scale, searchArea, seaRes, brought, reach, inside } = run;
  // In plan order (the catalogue's order), only checks that ran or were found wanting: a value check that didn't
  // apply here (no sea within reach, inside only) is left out, as checks that don't apply are.
  const checkResults = plans.map((p) => results.get(p.check.id)).filter(Boolean);
  // A search area is never "on site": the checks say "in the search area" (js/siterole.js).
  if (searchArea) for (const r of checkResults) {
    r.search_area = true;
    if (r.text) r.text = reword(r.text);
    for (const b of r.bands || []) if (b.label === "on site") b.label = SEARCH_BAND;
  }
  // A layer whose publisher ids weren't unique this run says so on its query (step 3's idsSetAside).
  for (const r of checkResults) for (const x of r.sources || []) if (x.atlas_id && run.idsSetAside?.has(x.atlas_id)) x.ids_set_aside = true;
  // Each check's features as map ids, nearest first, so the card can list them and drive the map (24 Nov).
  // A member is met by its own map id (boundaries), its candidate id or its OSM id; one with none is listed without a map
  // id (the entity, step 6: the name-and-distance fallback is gone with featsOf).
  const rowByFid = new Map(evidence.map((f) => [f.properties.fid, f.properties]));
  for (const r of checkResults) {
    if (r.members) {
      r.features = r.members.map((m, i) => {
        // By its own map id (boundaries), candidate id or OSM id (the entity, steps 2, 3 and 6): two same-named points at
        // one distance are two rows.
        const byId = m.fid || partFid(run.idFid, m);
        const p = byId ? { fid: byId } : null;
        // A counted row with no publisher or OSM id still stands alone on the card: it gets a row id (never folded by name).
        const entity = entityOf(m.part_keys, run.idsSetAside) || `row:${r.id}#${i}`;
        // The entity's other parts, by their map ids (the entity, step 5): a flag citing a part cites the entity once,
        // and the analyst reads it once ("one site in N parts").
        const partFids = [...new Set((m.part_refs || []).map((x) => partFid(run.idFid, x)).filter((f) => f && f !== p?.fid))];
        if (entity) for (const fid of [p?.fid, ...partFids].filter(Boolean)) { const row = rowByFid.get(fid); if (row && !(row.entities ||= []).includes(entity)) row.entities.push(entity); }
        return { ...(p ? { fid: p.fid } : {}), ...(entity ? { entity } : {}), ...(partFids.length ? { part_fids: partFids } : {}),
          // "In N parts" only where the parts are one thing by the rules: a network layer's old grouping is a ring of
          // parcels, not a site (Fable); a line's pieces are pieces.
          ...(m.other_parts?.some((x) => x.same_layer) && !(m.same_by || []).some((w) => /^network/.test(w)) ? { more_parts: m.other_parts.filter((x) => x.same_layer).length, ...((m.same_by || []).includes("strand") ? { parts_are: "pieces" } : {}) } : {}), name: m.name, distance_km: m.around_site ? null : m.distance_km, ...(m.around_site ? { around: true } : relationPart(m)),
          ...(m.coverage ? { coverage: Math.round(m.coverage * 1000) / 1000 } : {}), ...(m.detail ? { detail: m.detail } : {}), ...(m.publisher ? { publisher: m.publisher } : {}), ...(m.network ? { network: true } : {}) };
      });
      delete r.members;
    }
  }
  // A study's report is by its own groups, not topics, so "topics with no check" is a screen's line only.
  const noCheck = study ? [] : K.uncheckedTopics(catalogue, checkResults, scale);
  // The analyst's lines, by topic: each check's answer, with the nearest few by name, and the values' full lines.
  const baselineLines = [`Scale of this screen: ${scale}. Each check looks out to its own reach and reports on one ladder of bands (within the site, 0–100 m, 100–250 m, 250–500 m, 500 m–1 km, 1–2, 2–5, 5–10, 10–20, 20–30, 30–50 km); bands are for reporting, not risk.`];
  for (const g of K.byTopic(catalogue, checkResults)) {
    baselineLines.push(`${g.label}:`);
    for (const r of g.results) {
      // The entities the check counted, once each, nearest first (the entity, steps 5 and 6; fault 64: the Garvary judgement
      // read an SPA's second part as a second SPA). A member with no map id is named without one.
      const sidesOf = (f) => { const d = f.fid && rowByFid.get(f.fid)?.details; return d?.sides ? { details: { sides: d.sides, ...(d.line_type ? { line_type: d.line_type } : {}) } } : {}; };
      // A network's member is already in the check's line (present, nearest): not listed again (Fable, finished step).
      const counted = (r.features || []).filter((f) => !f.network).map((f) => ({ fid: f.fid, name: f.name, distance_km: f.distance_km ?? 0, ...(f.around ? { surrounds: true } : {}), ...sidesOf(f), more_parts: f.more_parts, parts_are: f.parts_are }));
      const parts = (f) => (f.more_parts ? ` (${f.parts_are === "pieces" ? "one line" : "one site"} in ${f.more_parts + 1}${r.capped ? " or more" : ""} ${f.parts_are === "pieces" ? "pieces" : "parts"}; this is the nearest)` : "");
      const near = r.state === "found" && r.answer === "count_by_band" ? counted.map((f) => `${nameOf(f)}${parts(f)}`).slice(0, 3) : [];
      // Every source the check used (a UK check may read four nations' layers and JNCC's), titles only.
      const srcs = (r.sources?.length ? r.sources : r.source ? [r.source] : []).filter((x) => x.dataset);
      const src = r.answer === "value_at_site" && r.state === "found" ? "" : srcs.length ? ` [${srcs.map((x) => `${x.dataset}${x.state === "not_checked" ? ": not checked" : ""}`).join("; ")}]` : "";
      baselineLines.push(`- [${r.id}] ${r.label}${r.must ? " (must)" : ""}: ${K.checkLine(r, { nearest: !near.length, caveat: true })}${near.length ? `; nearest ${near.join("; ")}` : ""}${r.partly ? ` (partly: ${r.partly})` : ""}${src}`);
      if (r.irz) for (const z of r.irz.filter((y) => y.consult)) baselineLines.push(`  - Natural England's wording, ${z.category}: ${z.texts.join(" | ")}`);
    }
  }
  if (seaRes) for (const l of seaRes.lines) baselineLines.push(`- ${l}`);
  if (brought.length) {
    baselineLines.push("Brought in by the person after an earlier run (not standard checks; judge them like any evidence, citing their ids):");
    for (const b of brought) {
      const near = b.not_checked ? [] : evidence.filter((f) => (f.properties.queries || []).includes(`q:in:${b.atlas_id}`)).sort((x, y) => x.properties.distance_km - y.properties.distance_km).slice(0, 3).map((f) => nameOf(f.properties));
      baselineLines.push(`- ${b.dataset} (${b.publisher || "publisher not stated"}), for ${String(b.for || "").toLowerCase()}: ${b.not_checked ? `not checked (${b.not_checked})` : b.count ? `${b.count} within ${reach} km; nearest ${near.join("; ")}` : `none within ${reach} km`}`);
    }
  }
  const ncLine = K.noCheckLine(catalogue, noCheck);
  if (ncLine) baselineLines.push(`${ncLine}. The card already lists them as not checked; where one matters for this site, say so in data_gaps.`);
  const baselineCalls = calls.length;
  // One line per source the tools reached, for the repair prompt when a write-up is cut off.
  const summarise = (c) => {
    // The rows this answer held, by its query id (step 4): two layers with one title no longer share their nearest.
    const near = (c.query ? evidence.filter((f) => (f.properties.queries || []).includes(c.query)) : []).sort((x, y) => x.properties.distance_km - y.properties.distance_km).slice(0, 3)
      .map((f) => nameOf({ ...f.properties }));
    return `- ${c.dataset} (${c.publisher || "?"}): ${c.result === "features" ? `${c.count} ${inside ? "inside or touching the area" : `within ${reach} km`}; nearest ${near.join("; ")}` : c.result}${c.why ? ` (${c.why})` : ""}`;
  };
  const origin = site.origin?.method === "words"
    ? `from the words "${site.origin.words}", anchored on ${site.origin.anchor?.name || site.origin.anchor?.place || "a found feature"}${site.origin.anchor?.type ? `, a ${String(site.origin.anchor.type).slice(0, 60)}` : ""}${site.origin.anchor?.source?.publisher ? ` (${site.origin.anchor.source.publisher})` : ""}, ${site.origin.confidence} confidence`
    : site.origin?.method === "file" ? fileOriginText(site.origin)
    : site.origin?.method === "service" ? serviceOriginText(site.origin)
    : "drawn on the map by the person";
  return Object.assign(run, { checkResults, noCheck, baselineLines, baselineCalls, summarise, origin });
}

// Stage 4, judge: the one model call, behind one seam. A budget asks no model; a study and a screen ask once, with
// no tools, and again for the JSON alone if the write-up was cut off (two tries: from a summary, then the history).
export async function judge(run) {
  // From here, a feature that arrives again (the analyst's own calls) leaves its evidence row as the checks made it.
  run.checksSettled = true;
  const { site, inputs, skill, study, budget, callClaude, onEvent, plans, results, layerAnswers, catalogue, fp, describe, reachRec, baselineLines, inside, searchNote, flagLimit, checked, summarise, origin } = run;
  // An area budget asks no model: the rules are the skill's, the geometry is the area_budget tool's.
  const budgetOut = budget ? budgetFrom({ budget, plans, results, layerAnswers, keyOf, catalogue, site: fp.feature }) : null;
  const screenMessage = () => firstMessage({ siteName: site.name, describe, inputs, reach: reachRec, footprintNote: fp.note, origin, baseline: baselineLines.join("\n") || null, inside, searchArea: searchNote });
  // The analyst switched off in Settings (Rob, 9 Dec): a screen is the checks alone, with no model call. A study and a
  // budget are unchanged (a study is the analyst's write-up; a budget asks no model anyway).
  run.analystOff = !study && !budget && typeof run.host?.analyst === "function" && run.host.analyst() === "off";
  const none = { text: "", usage: { input_tokens: 0, output_tokens: 0 }, history: [], stopReason: null };
  let res;
  if (budget || run.analystOff) res = none;
  else if (study) res = await studyTurn({ skill, study, callClaude, message: studyMessage({ siteName: site.name, describe, origin, reach: reachRec, baseline: baselineLines.join("\n"), searchArea: searchNote, study }), onEvent });
  else {
    // A cap reached as the analyst is asked (the visitor's or the day's allowance, or the spending limit; robustness
    // pass, 9 Dec): the checks are measured already, so the screen ends as checks only and says why, rather than
    // losing them. Any other failure is thrown as before. A study has no checks-only form: it's thrown too.
    try { res = await studyTurn({ skill, callClaude, message: screenMessage(), onEvent, prompt: screenPrompt(skill, flagLimit) }); }
    catch (e) {
      if (!CAP_CODES.has(e?.code)) throw e;
      run.analystOff = true;
      run.analystWhy = String(e.message || "").trim();
      run.analystCode = e.code;
      onEvent({ type: "analyst_capped", code: e.code, message: run.analystWhy });
      res = none;
    }
  }
  let parsed = budgetOut ? { json: { flags: [], data_gaps: [], checked: [] }, summary: budgetSummary(budgetOut.budget) }
    : run.analystOff ? { json: { flags: [], data_gaps: [], checked: [] }, summary: run.analystWhy ? analystCappedSummary(run.analystWhy) : ANALYST_OFF_SUMMARY } : parseResult(res.text);
  const usage = { ...res.usage };
  let repaired = false;
  const lastMsg = res.history.at(-1);
  const debug = { final_stop: res.stopReason ?? res.stop_reason ?? null, final_chars: String(res.text || "").length, final_blocks: Array.isArray(lastMsg?.content) ? lastMsg.content.map((b) => b.type).join(",") : typeof lastMsg?.content };
  if (!parsed.json) {
    // Cut off (the reply hit the length cap) or no JSON block: ask once for the JSON alone, from the same history.
    // Thinking blocks are signed to the request they came from, so they're dropped (as in the conversation loop);
    // the cut-off message keeps only its text. Haiku thinks by default, and on a big screen the thinking can use
    // most of the 8,000-token cap before the write-up ends (Rosebank, 18 Nov).
    const last = res.history.length - 1;
    const history = res.history.map((m, i) => {
      if (m.role !== "assistant" || !Array.isArray(m.content)) return m;
      const keep = m.content.filter((b) => (i === last ? b.type === "text" : b.type !== "thinking" && b.type !== "redacted_thinking"));
      return { ...m, content: keep.length ? keep : [{ type: "text", text: "…" }] };
    });
    if (history.at(-1)?.role === "user") history.pop();
    const ASK = study
      ? "Reply now with only the JSON block, compact: the decision and its reason in one line; at most 6 flags, each with severity and a short next_step, and at most 3 evidence ids each (E-numbers or check ids, as the lines above give them); data_gaps at most 10 short lines; checked as []. Keep any thinking brief."
      : "Reply now with only the JSON block, compact: at most 6 flags, each with a short next_step and at most 3 evidence ids (E-numbers or check ids, as the lines above give them); data_gaps at most 10 short lines; checked as []. Keep any thinking brief.";
    // First from a compact summary of what the tools found, not the whole history (Rob's housing screen, 20 Nov: the
    // full history was ~34k tokens and the write-up hit the cap); then, if that fails, from the full history as before.
    const found = checked.filter((c) => c.result === "features" || c.result === "not checked").map(summarise).join("\n");
    const tail = String(res.text || "").slice(-3000);
    const attempts = [
      { how: "summary", messages: [{ role: "user", content: `${firstMessage({ siteName: site.name, describe, inputs, reach: reachRec, footprintNote: fp.note, origin, baseline: null, inside, searchArea: searchNote })}\n\nWhat the tools found (everything is on the map and in the run):\n${found || "- nothing returned"}\n\n${tail ? `Your write-up was cut off before its JSON block. Its last part:\n${tail}\n\n` : ""}${ASK}` }] },
      { how: "history", messages: [...history, { role: "user", content: `Your result was cut off or had no JSON block. ${ASK}` }] },
    ];
    debug.repairs = [];
    for (const a of attempts) {
      try {
        const resp = await callClaude({ prompt: study ? studyPrompt(skill) : screenPrompt(skill, flagLimit), messages: a.messages });
        usage.input_tokens += resp.usage?.input_tokens || 0; usage.output_tokens += resp.usage?.output_tokens || 0;
        const t2 = (resp.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
        const again = parseResult(t2);
        debug.repairs.push({ how: a.how, stop: resp.stop_reason, chars: t2.length, tokens_in: resp.usage?.input_tokens, tokens_out: resp.usage?.output_tokens, json: !!again.json, ...(again.json ? {} : { head: t2.slice(0, 300) }) });
        // The summary is written from the repaired result, never kept from the cut-off write-up: that draft can
        // disagree with the flags and decision the repair returned (Rob's Kelso report, 20 Nov: "major issue" in
        // the summary, "progress with targeted investigation" in the decision, flags the result didn't have).
        if (again.json) { parsed = { json: again.json, summary: summaryFromResult(again.json) }; debug.cut_off_summary = String(res.text || "").split("```")[0].trim().slice(0, 3000); repaired = true; break; }
      } catch (e) { debug.repairs.push({ how: a.how, error: String(e.message || e).slice(0, 300) }); }
    }
    debug.raw_tail = String(res.text || "").slice(-1500);
  }
  return Object.assign(run, { budgetOut, parsed, usage, repaired, debug });
}

// Stage 5, settle the record: the flags traced to evidence, ordered and worded in code, and the run record every
// output reads.
export async function settleRecord(run) {
  const { host, site, inputs, skill, study, budget, model, runId, now, started, fp, inside, siteKm2, role, searchArea, searchNote, evidence, checked, calls,
    describe, offshore, presentationP, config, configUsed, catalogue, flagLimit, scale, reachRec, reach, runLike, layers, mergeShapes, seaVals, elevation, elevSig, brought,
    checkResults, noCheck, baselineCalls, origin, budgetOut, parsed, usage, repaired, debug } = run;
  // A screen is ordered and badged by relevance, set in code (package E, Rob 27 Nov); a study keeps its own order.
  const byRelevance = !study && !budget;
  const traced = traceResult(parsed.json?.flags, evidence, runLike, { checks: checkResults, sea: seaVals, relevance: byRelevance ? (catalogue?.topics || []).map((t) => t.id) : null });
  let flags = traced.flags;
  // A summary put together from a repaired result is rebuilt from the traced flags, so its lines carry the place words
  // code wrote (step 2, 29 Nov) and can't disagree with the card.
  if (parsed.json && debug.cut_off_summary != null && byRelevance) parsed.summary = summaryFromResult({ ...parsed.json, flags });
  if (searchArea) {
    flags = applySearchArea(flags, new Map(evidence.map((f) => [f.properties.fid, f.properties])));
    parsed.summary = reword(parsed.summary);
  }
  const siteFeature = { type: "Feature", geometry: fp.feature.geometry, properties: { role: "site", name: site.name, run: runId } };
  const presentation_crs = await presentationP;
  return {
    type: "FeatureCollection",
    tobler_run: {
      schema: RUN_SCHEMA, id: runId, kind: study ? study.id : "ntr-screen", skill: { name: skill.name, version: skill.version }, model,
      // A study travels with its own groups and labels, so the card, report and share link need no profile.
      ...(study ? { study: { id: study.id, label: study.label, groups: study.groups.map((g) => ({ id: g.id, label: g.label, checks: g.checks.filter((c) => checkResults.some((r) => r.id === c)) })), full_study_adds: study.full_study_adds || [] } } : {}),
      ...(budgetOut ? { budget: budgetOut.budget } : {}),
      industry: host.profile?.()?.id || null,
      screen_config: configRef(config), ...(configUsed?.length ? { config: configUsed } : {}),
      decision: budget ? null : study
        ? settleStudy(readDecision(parsed.json?.decision, searchArea ? reword(parsed.json?.decision_why) : parsed.json?.decision_why, study.decisions), { study, checks: checkResults })
        // A screen has no decision word (Rob, 27 Nov): only "insufficient evidence", set in code, when a topic's
        // must-checks all came back not checked. Its headline is built from the flags' classes.
        : settleScreen({ checks: checkResults, topicLabel: (t) => K.topicLabel(catalogue, t) }),
      ...(byRelevance ? { order: "relevance", headline: { ...headlineOf(flags, checkResults), ...(run.analystOff ? { analyst_off: true, ...(run.analystWhy ? { analyst_capped: run.analystCode === "analyst_timeout" ? "timeout" : true } : {}) } : {}) }, flag_limit: flagLimit } : {}),
      ...(run.analystOff ? { analyst: "off", ...(run.analystWhy ? { analyst_why: run.analystWhy } : {}) } : {}),
      started_at: started, finished_at: now(),
      site: {
        name: site.name, how_found: origin, ...(site.origin?.service?.secured ? { secured: true } : {}), confidence: site.origin?.method === "words" ? site.origin.confidence : site.origin?.method === "file" ? "from the person's file" : site.origin?.method === "service" ? "from a service the person chose" : "drawn",
        anchor_source: site.origin?.anchor?.source ? { title: site.origin.anchor.source.title, publisher: site.origin.anchor.source.publisher, licence: site.origin.anchor.source.licence } : null,
        footprint: inside ? "inside the area only (the surroundings weren't screened)" : searchArea ? searchNote : fp.note || `screened on the ${/Line/.test(site.feature.geometry.type) ? "line" : "area"} itself`,
        role: searchArea ? "search_area" : role.role, role_why: role.why, ...(siteKm2 ? { area_km2: round(siteKm2, 3) } : {}),
        setting: offshore ? "offshore" : "onshore", summary: R.summaryLine(describe),
        // The nearest town as data, only when it came from GeoNames (known fault 5): a record without it said its
        // town from Natural Earth's thin list, and the briefing never says that one.
        ...(describe.towns_source && describe.nearest_places?.[0] ? { nearest_town: { name: describe.nearest_places[0].name, country: describe.nearest_places[0].country, distance_km: describe.nearest_places[0].km, from: "centre", source: describe.towns_source } } : {}),
        asset_type: inputs.asset_type, asset_label: inputs.asset_label, asset_assumed: !!inputs.asset_assumed, ...(inputs.outside_profile ? { outside_profile: inputs.outside_profile } : {}),
        ...(inputs.asset_from ? { asset_from: inputs.asset_from } : {}),
        stage: study ? (inputs.stage || "") : inputs.stage || "greenfield (assumed)", capacity_mw: inputs.capacity_mw ?? null, tip_height_m: inputs.tip_height_m ?? null,
      },
      ...(Object.keys(seaVals).length ? { sea: seaVals } : {}),
      ...(elevation ? { elevation: { ...elevation, ...(elevSig ? { significance: elevSig } : {}) } } : {}),
      extent: inside ? "inside" : "around", reach: reachRec, fetched_to_km: reach, assessed_within_km: reach, presentation_crs, measure: M.MEASURE,
      relation_accuracy: relationAccuracyRecord(site.origin), positions: positionsRecord(checkResults),
      method: (inside
        ? `Inside the area only, at the person's request: features inside the area or touching its edge (distance 0), ${M.DISTANCE_WORDS} from WGS84 coordinates; the surroundings weren't fetched. Coordinates WGS84 (EPSG:4326).`
        : searchArea
          ? `The site's outline wasn't found, so it was screened as a search area: features inside it are reported by the share of it they cover (overlay in a Lambert azimuthal equal-area projection centred on it), not as on site; under 10% covered is low confidence, 10% or more isn't capped, and points or lines inside are medium. Distances outside it ${M.DISTANCE_WORDS} from WGS84 coordinates, measured from its edge; each check fetched once, out to its own reach. Coordinates WGS84 (EPSG:4326).`
          : `Distances ${M.DISTANCE_WORDS} from WGS84 coordinates, measured from the footprint edge (0 = on site); each check fetched once, out to its own reach (its default, or the practice of the site's country where one is recorded, extended by the asset where there's a stated reason, or as the person set it), and reported on one ladder of bands. Coordinates WGS84 (EPSG:4326).`) + (searchArea ? "" : ` ${relationAccuracyWords(site.origin)}`) + ((w) => (w ? ` ${w}` : ""))(positionsWords(positionsRecord(checkResults))),
      flags, checked, data_gaps: [...(Array.isArray(parsed.json?.data_gaps) ? parsed.json.data_gaps.map(String) : []), ...traced.not_raised.map(notRaisedGap)],
      ...(traced.not_raised.length ? { not_raised: traced.not_raised } : {}),
      ...(brought.length ? { brought_in: brought } : {}),
      model_checked: Array.isArray(parsed.json?.checked) ? parsed.json.checked : [],
      ...(!study && readLookFor(parsed.json?.look_for).length ? { look_for: readLookFor(parsed.json.look_for) } : {}),
      summary: parsed.summary, ...(parsed.json ? {} : { parse_error: "The analyst's result had no readable JSON block, so there are no structured flags. The summary is kept as written." }),
      checks: checkResults, checks_scale: scale, checks_merge_shapes: mergeShapes, checks_version: catalogue.version || null, ...(noCheck.length ? { no_check_topics: noCheck } : {}),
      // Topic names travel with the run, so a share link can show them without the catalogue.
      topic_labels: Object.fromEntries((catalogue.topics || []).filter((t) => noCheck.includes(t.id) || checkResults.some((c) => c.topic === t.id)).map((t) => [t.id, t.label])),
      baseline: { layers: layers.map((l) => l.source.record?.title || l.source.atlas_id), calls: baselineCalls }, disclaimer: DISCLAIMER,
      calls, usage, ...(parsed.json && !repaired ? {} : { debug }), ...(repaired ? { note: "The first result was cut off; the structured result was asked for again from the same evidence." } : {}), assessments: [],
    },
    features: [siteFeature, ...evidence, ...(budgetOut?.features || [])],
  };
}

// The area budget from a run's checks: each deduction's features (every piece, after each source's filter and the
// deduction's classes, within its buffer), then the area_budget tool. A deduction whose checks weren't checked is
// "not checked", never zero; one with no data here says so. OpenStreetMap relations come only as a centre point, so
// they're counted apart and left out of the area. Returns the budget for the record and its shapes for the map.
export function budgetFrom({ budget, plans, results, layerAnswers, keyOf, catalogue, site }) {
  const topicOfCheck = (id) => catalogue.checks?.find((c) => c.id === id)?.topic || null;
  const ded = budget.deductions.map((d) => {
    const base = { id: d.id, label: d.label, kind: d.kind, buffer_m: d.buffer_m, reason: d.reason, topic: topicOfCheck(d.checks[0]), ...(d.distance ? { distance: d.distance } : {}), ...(d.changed ? { changed: d.changed } : {}) };
    const ps = plans.filter((p) => d.checks.includes(p.check.id));
    if (!ps.length) return { ...base, state: "not_checked", why: "no data for this place in Tobler yet" };
    const rs = ps.map((p) => results.get(p.check.id)).filter(Boolean);
    const answered = rs.filter((r) => r.state !== "not_checked");
    if (!answered.length) return { ...base, state: "not_checked", why: rs.map((r) => r.why).find(Boolean) || "not checked" };
    const geometries = [];
    const sources = [];
    let count = 0, centreOnly = 0;
    const km = (d.buffer_m || 0) / 1000;
    for (const p of ps) {
      if (results.get(p.check.id)?.state === "not_checked") continue;
      for (const s of p.sources) {
        const a = layerAnswers.get(keyOf(s));
        if (!a || a.not_checked || !a.features) continue;
        let used = 0;
        for (const f of a.features) {
          if (!K.passes(s, f)) continue;
          if (d.classes && !classMatches(K.classOf(s, f), d.classes)) continue;
          if (!f.around_site && !(f.distance_km != null && f.distance_km <= km + 1e-6)) continue;
          for (const piece of [f, ...(Array.isArray(f.pieces) ? f.pieces : [])]) {
            if (!piece.geometry) continue;
            // Overpass gives a relation only its centre; Tobler's copy has its whole shape (30 Nov: copy relations
            // were skipped too, so a loch mapped as a multipolygon took nothing off).
            if (String(piece.osm || "").startsWith("relation/") && piece.geometry.type === "Point") { centreOnly++; continue; }
            geometries.push(piece.geometry);
          }
          count++; used++;
        }
        if (used && a.meta) sources.push({ dataset: a.meta.dataset, publisher: a.meta.publisher, licence: a.meta.licence, checked_at: a.meta.checked_at });
      }
    }
    const partly = rs.map((r) => r.partly).filter(Boolean).join("; ");
    return { ...base, state: count ? "found" : "none", geometries, count, ...(centreOnly ? { centre_only: centreOnly } : {}), ...(partly ? { partly } : {}), source: sources };
  });
  for (const n of budget.not_checked || []) ded.push({ id: n.id, label: n.label, kind: n.kind || "soft", state: "not_checked", why: n.why, reason: "" });
  const b = areaBudget(site, ded);
  // Carry the extras the tool doesn't know about onto its rows.
  const extra = new Map(ded.map((d) => [d.id, d]));
  for (const row of [...b.rows, ...b.soft]) {
    const d = extra.get(row.id);
    if (d?.centre_only) row.centre_only = d.centre_only;
    if (d?.partly) row.partly = d.partly;
    if (d?.distance) row.distance = d.distance;
  }
  const feats = [];
  const rowOf = new Map([...b.rows, ...b.soft].map((r) => [r.id, r]));
  for (const [id, g] of Object.entries(b.shapes.taken)) {
    const r = rowOf.get(id);
    if (g) feats.push({ type: "Feature", geometry: g, properties: { role: "budget", part: r.kind === "soft" ? "soft" : "taken", deduction: id, label: r.label, kind: r.kind, theme: topicOf(r.topic), ha: r.ha } });
  }
  // The net figure's bound (exact, at_most, unknown) is settled here, once, and kept on the record beside net_ha.
  // When it's unknown nothing is drawn as "net": the shape would be the whole site dressed as an answer.
  const nw = netWords(b);
  if (b.shapes.net && nw.map_label) feats.push({ type: "Feature", geometry: b.shapes.net, properties: { role: "budget", part: "net", label: nw.map_label, ha: b.net_ha, net_bound: nw.bound } });
  const { shapes, ...rest } = b;
  rest.net_bound = nw.bound;
  if (nw.open.length) rest.net_open = nw.open;
  return {
    budget: { asset_type: budget.asset_type, asset_label: budget.asset_label, asset_assumed: !!budget.asset_assumed, changes: budget.changes || [], ...(budget.notes?.length ? { notes: budget.notes } : {}), ...(budget.unknown?.length ? { unknown: budget.unknown } : {}), ...rest },
    features: feats,
  };
}

// What makes two evidence rows read as one line (js/lines.js).
export { lineKey };
