// The conversation: the composer, sending a turn, the analyst's replies, chips, offers and the session log.
import { runKey } from "../runkey.js";
import { analysisRef } from "../runname.js";
import { tableStart, readTable } from "../replytable.js";
import * as R from "../reference.js";
import { placeToolDefs, analystSummary } from "../placetools.js";
import { keptLine } from "./workingset.js";
import { conversationPrompt, buildMessages, runTurn, activityFor, failedTurnLine } from "../converse.js";
import { finishTurn, planLines, placeCardShown, removeQuestion } from "../runreply.js";
import { siteAfterTurn, calledATool } from "../currentsite.js";
import * as M from "../measure.js";
import { lower as lowerLabel, licenceLabel } from "../bringin.js";
import * as SV from "../servicesite.js";
import { callClaude, LimitReached, STILL_WORKS } from "../claude.js";
import { CONFIG } from "../config.js";
import { pageRelease } from "../release.js";
import * as U from "../units.js";
import { pickStarts } from "../examples.js";
import { industryNote } from "../industry.js";
import { placeRole } from "../siterole.js";
import { fromDevice } from "../devicelocation.js";
import { createLogSharer, placesUsed, geometryPrint } from "../sharelog.js";
import { logsUrl } from "./account.js";
import { feedbackRow } from "../feedback.js";
import { coordinateNote } from "../coords.js";
import { picksFor, pickMessage } from "../assetpicks.js";
import { focusAfterPick } from "../assetwords.js";
import { withSpeech, speechProblem } from "../speechtext.js";
import { W, $, store, ref, places, runs, onRepaint, changed } from "./state.js";
import { viewBounds, scheduleRefresh, showCandidates, showRunOnMap, shapeInView, fitTo, putAside } from "./map.js";
import { placeByName, placeNamed, currentSite, focusPlace, drawReady, openTray } from "./places.js";
import { fillLayers } from "./projects.js";
import { fullRun } from "./accountsync.js";
import { host, assetPicks, tools, conversationSkills } from "./host.js";
import { openServicePanel } from "./servicepanel.js";
import { stopProgress } from "./progress.js";
import { sendFeedback, runSummaryLines } from "./runcard.js";
import { paintStatus } from "./cards.js";
import { expandSheet } from "./sheet.js";
import { paintAsk } from "./find.js";
import { openTab, reportNow } from "./tabs.js";

// ---- conversation ---------------------------------------------------------------------
export function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
export function note(text) { $("conversation").append(el("p", text, "msg note")); }
// The activity line under the conversation: one drawing, the site's dot and its rings, in three states (2 Dec; it
// replaced the spinning globe, so every busy sign is one family). icon: "dot" (thinking, looking things up: the dot
// alone, breathing) or "pulse" (measuring around a site: rings growing out, features lighting up). Not busy, with
// words (a note, "Listening" ended): the dot and one still ring.
export function activity(text, isBusy = false, icon = "dot") {
  // A run's progress card is the indicator while it's up: no "Thinking…" or step line underneath as well.
  if (isBusy && W.progress?.box.isConnected) text = "", isBusy = false;
  const a = $("activity"), conv = $("conversation"), tall = conv?.clientHeight || 0;
  a.querySelector(".activity-text").textContent = text;
  a.classList.toggle("busy", isBusy);
  a.classList.toggle("empty", !text);
  a.classList.toggle("with-pulse", icon === "pulse");
  a.classList.toggle("with-search", icon === "search");
  W.lineAbout = null;
  // The line takes its room from the conversation: what was at its foot stays in view, not behind the line (U28).
  const lost = tall - (conv?.clientHeight || 0);
  if (lost > 0) conv.scrollTop += lost;
}
// The site the line describes, when it's one (cards.js refreshCard): the line goes when that site is closed or deleted
// (H34, 22 Dec: a phone read "Area 2: 1.01 km²…" under "No sites open").
export function activityAbout(id, text) { activity(text); W.lineAbout = id; }
/** The site was renamed: the line about it says its new name (U28: "Area 2: 27 ha" stayed under "Area near Carsie"). */
export function activityRenamed(id, was, now) {
  const line = $("activity").querySelector(".activity-text");
  if (W.lineAbout === id && line.textContent.startsWith(`${was}:`)) line.textContent = now + line.textContent.slice(was.length);
}
let MEASURES;
const SEARCHES = new Set(["find_place", "find_features_near"]);
const iconFor = (name) => (MEASURES.has(name) ? "pulse" : SEARCHES.has(name) ? "search" : "dot");

// What's new in the conversation, said once in a narrow status region (#said; U1, 19 Dec). The conversation itself
// was the live region, so a screen reader re-read cards while they were drawn. Once the conversation has been still
// for a moment, the newest reply's first line is said: a run card's title and headline, else its first paragraph.
function sayOf(m) {
  const text = (x) => (x?.textContent || "").replace(/\s+/g, " ").trim();
  if (m.matches(".run")) return [text(m.querySelector("h2")), text(m.querySelector(".decision:not([hidden])") || m.querySelector(".fold-line"))].filter(Boolean).join(". ");
  const shown = [...m.querySelectorAll("p, li")].filter((x) => !x.closest("[hidden], details:not([open]) > :not(summary)") && text(x));
  if (!shown.length) return text(m);
  // A lead-in ("Brought in for R1:") is said with the line after it.
  return /:$/.test(text(shown[0])) && shown[1] ? `${text(shown[0])} ${text(shown[1])}` : text(shown[0]);
}
function watchSaid() {
  const box = $("said"), conv = $("conversation");
  if (!box || !conv) return;
  let last = "", timer = null;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const m = [...conv.children].reverse().find((x) => x.matches(".msg.analyst:not(.quiet-reply), .msg.note") && !x.hidden);
      const line = m ? sayOf(m).slice(0, 240) : "";
      if (line && line !== last) { last = line; box.textContent = line; }
    }, 700);
  }).observe(conv, { childList: true, subtree: true, characterData: true });
}

// The last few exchanges as plain text; tool results are never replayed (see converse.js).
const recent = [];
export function remember(role, text) { recent.push({ role, text }); while (recent.length > 8) recent.shift(); }

// Plain text with **bold**, "- " lists and pipe tables, safely.
export function renderText(text) {
  const box = document.createElement("div");
  for (const block of text.split(/\n{2,}/)) renderBlock(box, block.split("\n"));
  return box;
}
function renderBlock(box, lines) {
  const t = tableStart(lines);
  if (t >= 0) {
    if (t > 0) renderBlock(box, lines.slice(0, t));
    const { head, align, body, rest } = readTable(lines.slice(t));
    const table = el("table");
    const cell = (tag, text, i) => { const c = inline(el(tag), text); if (align[i] !== "left") c.className = align[i] === "right" ? "num" : "mid"; return c; };
    const tr = el("tr");
    head.forEach((h, i) => tr.append(cell("th", h, i)));
    table.append(el("thead"));
    table.tHead.append(tr);
    const tb = el("tbody");
    body.forEach((r) => { const row = el("tr"); r.forEach((c, i) => row.append(cell("td", c, i))); tb.append(row); });
    table.append(tb);
    const wrap = el("div", null, "table-wrap");
    wrap.append(table);
    box.append(wrap);
    if (rest.length) renderBlock(box, rest);
    return;
  }
  // A lead-in line and then a list ("2 flags, most serious first:" then "- F-01 …"): the line, then the list.
  if (lines.length > 1 && !/^\s*[-*] /.test(lines[0]) && lines.slice(1).every((l) => /^\s*[-*] /.test(l))) {
    box.append(inline(el("p"), lines[0]));
    const ul = el("ul");
    lines.slice(1).forEach((l) => ul.append(inline(el("li"), l.replace(/^\s*[-*] /, ""))));
    box.append(ul);
  } else if (lines.every((l) => /^\s*[-*] /.test(l))) {
    const ul = el("ul");
    lines.forEach((l) => ul.append(inline(el("li"), l.replace(/^\s*[-*] /, ""))));
    box.append(ul);
  } else box.append(inline(el("p"), lines.join("\n")));
}
function inline(node, text) {
  text.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) node.append(el("strong", part.slice(2, -2)));
    else node.append(document.createTextNode(part));
  });
  return node;
}

let say;
function grow() { say.style.height = "auto"; say.style.height = Math.min(say.scrollHeight, 140) + "px"; }
// Once a skill is loaded, later turns carry it in the system prompt instead of spending a round on load_skill.
const loadedSkills = new Set();
// The welcome card's examples change on every load (js/examples.js): the described place is never the one shown last
// time. They come from the industry profile once it has loaded (the page's own text stands until then).
export function paintExamples() {
  if (!W.profile?.examples) return;
  const picked = pickStarts(W.profile.examples, Math.random, store.get("lastExample"));
  for (const [kind, text] of Object.entries(picked)) { const eg = document.querySelector(`[data-example="${kind}"]`); if (eg && text) eg.textContent = text; }
  if (picked.place) store.set("lastExample", picked.place);
}

// The whole session, tool inputs and outputs included, for checking what the analyst did. Kept in the page only;
// "Download the log" in any "How I worked this out" saves it as JSON, and window.toblerLog holds it for tests.
export const sessionLog = [];
// What the analyst reads about the project this turn: only the open sites (the working set, 19 Dec), then one line naming
// up to ten kept but not open (js/workingset.js). Also window.__ws.summary, for the browser checks.
export function summaryNow(waiting = tools.pendingLines()) {
  return analystSummary(ref, { places: host.places(), focus: W.focusName, byHand: W.touches !== W.told, view: viewBounds(), runs: runSummaryLines(), file: host.loadedFile(), kept: keptLine(), waiting, notes: [U.unitsNote(), industryNote(W.profile, W.industries)] });
}
// Each finished turn also goes, trimmed, to Tobler's Worker while "Share my sessions" is on (on unless turned off
// in settings; the welcome card says so). Read weekly to see what people ask and where the analyst goes wrong.
export let sharer;
// Once a site made from someone's own location has been on the page, this page load's logs say nothing of where (U29): the
// conversation goes on holding its name and what's near it after the site is gone.
let personal = false;
const isPersonal = () => (personal ||= [...places.values()].some((p) => fromDevice(p.origin)));
/** "Use my location" was pressed, and how it went: never where. */
export function logLocation(outcome, accuracy_m = null) {
  if (accuracy_m != null) personal = true;
  const entry = { at: new Date().toISOString(), user: "[use my location]", events: [{ location: { outcome, ...(accuracy_m != null ? { accuracy_m } : {}) } }], reply: `[${outcome}]` };
  sessionLog.push(entry);
  sharer.share(entry);
}
// Which outline of each place this session's log already holds (id → fingerprint), so each goes once until it changes.
const sentOutlines = new Map();
function downloadLog() {
  const blob = new Blob([JSON.stringify({ page: location.href, saved: new Date().toISOString(), turns: sessionLog }, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tobler-log-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// `forModel` is what the analyst reads when it needs more than the person sees (a picked candidate's id).
// Everything the person has typed or said in this project: distance checks must quote it (js/placetools.js).
export const said = [];
// direct: { name, input } runs that one tool and lets code write the reply, with no model call: the card's answer to a
// held run (plan item 1, 25 Nov), which runs exactly what was asked.
export async function send(text, forModel = text, direct = null) {
  if (!text || W.busy || !drawReady()) return;
  W.planShown?.(); // a plan left on the map to compare with its site: the person has moved on
  // Sending ends dictation, and words that arrive late don't go into the emptied box.
  stopMic({ drop: true });
  // A service address opens the service panel and isn't sent to the analyst (it may be a private address).
  const svc = !direct && forModel === text ? SV.findServiceUrl(text) : null;
  if (svc) {
    const shown = svc.token ? text.replace(/([?&])token=[^&\s]*/i, "$1token=…") : text;
    $("conversation").append(el("div", shown, "msg user"));
    say.value = ""; grow();
    sessionLog.push({ at: new Date().toISOString(), user: SV.redactService(text), events: [{ service_panel: { kind: svc.kind, layer: svc.layerId != null } }], reply: "[opened the service panel]" });
    openServicePanel(svc);
    return;
  }
  // Coordinates in what the person typed are read in code, and the analyst is told so it uses them as a place
  // rather than searching for them as a name (Rob, 20 Nov).
  if (forModel === text) { const note = coordinateNote(text); if (note) forModel = `${text}\n\n${note}`; }
  W.busy = true;
  tools.newTurn();
  said.push(text);
  $("ask").classList.add("busy");
  const asked = el("div", text, "msg user");
  $("conversation").append(asked);
  say.value = ""; grow();
  const reply = el("div", null, "msg analyst");
  const trace = el("details", null, "trace"); trace.append(el("summary", "How I worked this out"), el("ol"));
  $("conversation").append(reply);
  W.pendingReply = reply;
  reply.scrollIntoView({ block: "end", behavior: "smooth" });
  activity("Thinking…", true);
  showCandidates([]);
  const steps = trace.querySelector("ol");
  const save = el("button", "Download the log", "log-link");
  save.type = "button";
  save.addEventListener("click", downloadLog);
  trace.append(save);
  const turnLog = { at: new Date().toISOString(), user: text, ...(forModel !== text ? { sent: forModel } : {}), events: [] };
  sessionLog.push(turnLog);
  // Each place's outline as the turn starts, so the places it made or changed can be told apart afterwards.
  const before = new Map([...places.values()].map((p) => [p.id, geometryPrint(p.feature?.geometry)]));
  const touches = W.touches; // whether the person chooses a site by hand while this turn runs (followTurn)
  try {
    const waiting = tools.pendingLines();
    // Only the open sites (the working set, 19 Dec), then one line naming up to ten kept but not open (js/workingset.js).
    const summary = await summaryNow(waiting);
    W.told = touches;
    const skillList = conversationSkills();
    W.runLog = turnLog; W.runSteps = steps;
    const res = direct ? await runDirect(direct, turnLog, steps) : await runTurn({
      prompt: conversationPrompt({ skills: skillList, loaded: skillList.filter((s) => loadedSkills.has(s.name)), industry: W.profile?.id || null }),
      messages: buildMessages({ recent, summary, userText: forModel }),
      tools: placeToolDefs(skillList),
      maxRounds: CONFIG.workspaceRounds || 10,
      exec: (name, input) => tools.exec(name, input),
      finish: finishTurn(host.screening, { cards: true }),
      callClaude,
      onEvent: (ev) => {
        if (ev.type === "round") turnLog.events.push({ model_round: ev.round, ms: ev.ms, tokens_in: ev.input_tokens, tokens_out: ev.output_tokens, tool_calls: ev.tools });
        if (ev.type === "tool_start") activity(`${activityFor(ev.name, ev.input)}…`, true, iconFor(ev.name));
        if (ev.type === "tool" && ev.name === "find_place") activity("Choosing from what was found…", true);
        if (ev.type === "tool" && ev.name === "load_skill" && !ev.error) loadedSkills.add(ev.input?.name);
        if (ev.type === "tool") toolEvent(ev, turnLog, steps);
        if (ev.type === "warning") { steps.append(el("li", ev.message, "err")); turnLog.events.push({ warning: ev.message }); }
      },
    });
    turnLog.reply = res.text;
    // A place card that asks is the question (R10): the reply under it asks nothing more.
    if (!direct && res.stopReason !== "finished_in_code" && res.shown == null) {
      const card = placeCardShown(res.text, turnLog.events, (name) => { const p = placeNamed(name); return !!p?.card && p.status === "proposed"; });
      if (card != null && card !== res.text) { res.shown = card; turnLog.shown_by = "code"; }
    }
    followTurn(turnLog, touches);
    // The map is on the place the reply asks about before the reply shows (13 Dec; js/placetools.js settleView).
    if (!direct) { const v = await tools.settleView().catch(() => null); if (v?.map_moved) turnLog.events.push({ settle_view: v.showing }); }
    // Turn usage counts every model call the turn made: the conversation's rounds and, when it ran a screen, the
    // screen's (logged as screen_model_round). A run started from a button makes no conversation call, so it read 0.
    turnLog.usage = turnUsage(res.usage, turnLog.events);
    if (turnLog.usage.screen) turnLog.usage_parts = { conversation: res.usage, screen: turnLog.usage.screen };
    delete turnLog.usage.screen;
    // When a card is the answer (a plan, a run), the reply shows only what the card doesn't say (2 Dec): often
    // nothing but "How I worked this out". The log and the analyst's memory keep the full text.
    const shown = res.shown ?? (res.text || "Done.");
    if (res.shown != null) turnLog.shown = shown;
    reply.replaceChildren(...(shown ? [renderText(shown)] : []));
    if (steps.children.length) reply.append(trace);
    if (shown) reply.append(feedbackRow({ on: "reply", turnAt: turnLog.at, excerpt: res.text, send: sendFeedback }));
    if (!shown) { reply.classList.add("quiet-reply"); if (!steps.children.length) reply.remove(); }
    remember("user", forModel);
    remember("assistant", res.text);
    activity("");
  } catch (err) {
    // Leave no half exchange behind: nothing is remembered from a failed turn.
    // A cap: its own words (what it is, when it resets, what to do), then what still works. Anything else: try again.
    reply.replaceChildren(el("p", err instanceof LimitReached
      ? `${err.message} ${STILL_WORKS.page}`
      : failedTurnLine(err.message, { events: turnLog.events, direct, trace: steps.children.length > 0 })));
    // What did run before it stopped stays readable.
    if (steps.children.length) reply.append(trace);
    reply.classList.add("error");
    turnLog.error = String(err.message || err);
    activity("");
  } finally {
    turnLog.ms = Date.now() - Date.parse(turnLog.at);
    sharer.share(turnLog);
    if (store.get("shareSessions") !== "no") try { sharer.sharePlaces(placesUsed(places.values(), { before, events: turnLog.events, focus: W.focusName, sent: sentOutlines })); } catch { /* logging never breaks a turn */ }
    stopProgress(null);
    W.busy = false;
    W.pendingReply = null;
    W.runLog = null; W.runSteps = null;
    $("ask").classList.remove("busy");
    showTurnTop(asked);
  }
}

// The page goes to the site the turn was about (F130, 24 Dec; the rule: js/currentsite.js), once, as the turn ends, the
// way a click on its card would. Not when the person chose a site by hand meanwhile: the last touch wins. Not after a
// failed turn. Its newest analysis comes with it, as when a site is opened, unless the turn drew something of its own
// that this would wipe.
const DRAWS = new Set(["find_features_near", "get_data", "measure", "show_on_map", "bring_in_layers"]);
const MAKES = ["make_place", "use_file_features"];
const siteRuns = (id) => [...runs.values()].filter((e) => e.record.tobler_run.place_id === id);
function followTurn(turnLog, touches) {
  if (W.touches !== touches) return;
  const siteOfRun = (run, site) => host.screening?.resolve(run, { site: site || null, write: true })?.record?.tobler_run.place_id ?? null;
  // With no tool called, the reply says which site it's about, if it's plainly one (siteAfterReply, 25 Dec): the sites
  // are the ones the summary listed, each by every name it answers to, its size measured only if the reply gives one.
  const sites = () => [...places.values()].map((x) => ({ id: x.id, names: [x.name, x.alias, x.given, ...(x.former || [])],
    ...(/Polygon/.test(x.feature.geometry.type) ? { km2: () => M.areaKm2(x.feature) } : /LineString/.test(x.feature.geometry.type) ? { km: () => M.lengthKm(x.feature) } : {}) }));
  const p = places.get(siteAfterTurn(turnLog.events, { find: placeNamed, siteOfRun, reply: turnLog.reply, sites }));
  const was = currentSite();
  // A site this turn made: another site's findings leave the map now the turn is over (U26; by hand, as it's made).
  if (was && MAKES.some((t) => turnLog.events.some((e) => e.tool === t && !e.error)) && (!p || p === was) && !siteRuns(was.id).length) putAside(was);
  if (!p || p === was) return;
  focusPlace(p, { scroll: false, by: "code" });
  // by: what moved it, so the weekly read of the logs can count moves made from a reply's words apart.
  turnLog.events.push({ current_site: p.name, was: was?.name ?? null, by: calledATool(turnLog.events) ? "tools" : "reply" });
  // The map goes to it when it's out of sight (rule 4; three of four testers, 24 Dec: the header said one site and the map
  // showed another). Left alone when the turn sent the map itself.
  const away = !shapeInView(p.feature) && !turnLog.events.some((e) => e.tool === "show_area" && e.output?.map_moved);
  if (away) fitTo(p.feature, { maxZoom: 14 });
  if (turnLog.events.some((e) => DRAWS.has(e.tool) && !e.error)) return;
  const newest = [...runs.values()].filter((e) => !e.held && e.record.tobler_run.place_id === p.id).at(-1);
  if (!newest || W.shownRun === runKey(newest.record)) return;
  showRunOnMap(newest.record, { by: "code", fit: away });
}

// A turn's tokens: the conversation's usage plus the screen's rounds, if any (returned as .screen for the parts).
export function turnUsage(conv = {}, events = []) {
  const screen = events.filter((e) => e.screen_model_round != null).reduce((a, e) => ({ input_tokens: a.input_tokens + (e.tokens_in || 0), output_tokens: a.output_tokens + (e.tokens_out || 0) }), { input_tokens: 0, output_tokens: 0 });
  const has = screen.input_tokens + screen.output_tokens > 0;
  return { input_tokens: (conv.input_tokens || 0) + screen.input_tokens, output_tokens: (conv.output_tokens || 0) + screen.output_tokens, ...(has ? { screen } : {}) };
}

function toolEvent(ev, turnLog, steps) {
  turnLog.events.push({ tool: ev.name, input: ev.input, ms: ev.ms, ...(ev.error ? { error: ev.error } : { output: ev.output }) });
  steps.append(el("li", traceLine(ev), ev.error ? "err" : ""));
  // A held run changes what the place card's buttons say (all of a lake, or this area).
  if (ev.output?.held) { const p = placeNamed(ev.output.place); if (p?.card) paintStatus(p); }
  // The plan before a run: its card, with the go button and, when what's planned wasn't said, the picks.
  if (ev.output?.held === "plan") showPlanCard(ev.output);
  if (ev.output?.held === "remove") showRemoveCard(ev.output);
  if (ev.output?.removed) document.querySelectorAll(".remove-card:not(.done)").forEach((c) => { if (!places.has(c.dataset.place)) c.remove(); });
  // The run went ahead some other way (the person typed their yes, or changed what's planned in words): the plan
  // card for that place is answered, so it folds.
  if ((ev.name === "screen_site" || ev.name === "run_study") && ev.output?.run) {
    const p = placeNamed(ev.input?.place);
    if (p) document.querySelectorAll(".plan-card:not(.done)").forEach((c) => { if (c.dataset.place === String(p.id)) foldPlan(c, "run"); });
  }
  activity("Thinking…", true);
}
// One tool, run from the page, with the reply written in code: the same shape runTurn returns.
async function runDirect({ name, input }, turnLog, steps) {
  activity(`${activityFor(name, input)}…`, true, iconFor(name));
  const t0 = Date.now();
  const out = await tools.exec(name, input);
  toolEvent({ name, input, output: out, ms: Date.now() - t0 }, turnLog, steps);
  const f = finishTurn(host.screening, { cards: true })(name, input, out);
  // A type-ahead pick (13 Dec): the place card asks whether it's right; the reply says where it came from.
  const picked = name === "make_place" && out?.place ? `Here's ${out.place}, from OpenStreetMap.` : null;
  const text = (typeof f === "string" ? f : f?.text) || picked || (out?.removed ? `Removed ${out.removed}.` : "Done.");
  return { text, ...(f?.shown != null ? { shown: f.shown } : {}), usage: { input_tokens: 0, output_tokens: 0 }, stopReason: "finished_in_code" };
}

// Bring a card that has just arrived or grown into view (Rob, 9 Dec): all of it when it fits, and its top when it
// doesn't, so a new part of the conversation is read from its start and never left half under the composer.
export function showCard(card, { again = true } = {}) {
  const conv = $("conversation");
  if (!card?.isConnected || !conv) return;
  // Once more when things have settled: a card above it can fold, or another smooth scroll cut this one short, and then
  // it's off the bottom with nothing to say so (U28: a study's progress card). Not if the person scrolls
  // meanwhile, and not once something newer is at the foot: an older card never takes the view from it (but
  // a running analysis keeps its own progress in view: what it finds arrives round it).
  if (again) {
    let theirs = false;
    const foot = conv.lastElementChild;
    const mark = () => { theirs = true; };
    for (const ev of ["wheel", "touchmove", "keydown"]) conv.addEventListener(ev, mark, { once: true, passive: true });
    setTimeout(() => { for (const ev of ["wheel", "touchmove", "keydown"]) conv.removeEventListener(ev, mark); if (!theirs && (conv.lastElementChild === foot || card === W.progress?.box)) showCard(card, { again: false }); }, 700);
  }
  requestAnimationFrame(() => {
    const c = conv.getBoundingClientRect(), r = card.getBoundingClientRect();
    const toTop = r.top - c.top - 8, toBottom = r.bottom - c.bottom + 8;
    // Below the view: scroll down just enough to show its end, but never past its top. Above the view: up to its top.
    const by = toBottom > 0 ? Math.min(toBottom, toTop) : toTop < 0 ? toTop : 0;
    if (by) conv.scrollBy({ top: by, behavior: "smooth" });
  });
}
// At the end of a turn, the first thing it produced (a shape card, a run card, the reply) goes to the top of the
// conversation, so results can be read from the start without scrolling back up. Short turns that fit stay put.
function showTurnTop(asked) {
  const conv = $("conversation");
  const first = asked?.nextElementSibling;
  if (!first) return;
  // A card that waits for an answer (a plan, a yes or no) is what the turn came to: it's shown whole, its buttons above all,
  // not pushed out of view by what was made on the way to it (U28: "Run the study" under a site's card).
  for (let n = asked.nextElementSibling; n; n = n.nextElementSibling) if (n.matches(".plan-card:not(.done), .remove-card")) { showCard(n); return; }
  const top = first.getBoundingClientRect().top - conv.getBoundingClientRect().top + conv.scrollTop - 8;
  const fits = conv.scrollHeight - top <= conv.clientHeight;
  conv.scrollTo({ top: fits ? conv.scrollHeight : top, behavior: "smooth" });
}

const HELD_WHY = { plan: "the plan is shown first, so you can see what will be checked before it runs", confirm: "you hadn't seen the place yet, so I asked first", which_part: "the place isn't a site, so I asked which part", skills: "no analysis was chosen, so the options were offered" };
export function traceLine(ev) {
  const i = ev.input || {};
  if (ev.error) return `${activityFor(ev.name, i)}: ${ev.error}`;
  const o = ev.output || {};
  switch (ev.name) {
    case "load_skill": return `Loaded the ${i.name} skill`;
    case "find_place": return `Searched for “${i.query}”: ${o.candidates?.length || 0} found${o.candidates?.length ? ` (${o.candidates.slice(0, 3).map((c) => `${c.name}, ${c.source.split(" – ")[0]}`).join("; ")})` : ""}`;
    case "show_guide": return "Opened the guide";
    case "show_area": return o.move_failed ? `Asked the map to go to ${o.area}; it didn't get there` : o.map_moved === false ? `Left the map where it is (${o.area}: places are already on it)` : `Moved the map to ${o.showing}, about ${o.about_km_across} km across; nothing was placed`;
    case "find_features_near": return `Looked for ${i.feature_type} within ${i.radius_km} km of ${o.anchor}: ${o.found} found${o.not_listed ? ` (nearest ${o.listed} listed)` : ""}`;
    case "make_place": return `Built ${o.place}${o.replaced ? ` (replacing the earlier proposal)` : ""}: ${o.how}`;
    case "edit_place": return `Changed ${o.place}: ${o.changed}`;
    case "get_place": return `Read ${i.place}`;
    case "find_data": return `Searched the catalogue for “${i.text}”: ${o.datasets?.length || 0} datasets${o.not_checked ? " (catalogue not checked)" : ""}`;
    case "get_data": return o.not_checked ? `Fetched ${o.dataset || i.dataset}: not checked (${String(o.not_checked).slice(0, 80)})` : `Fetched ${o.dataset} (${o.publisher}): ${o.within_distance} within ${o.within_km} km`;
    case "screen_site": return o.run ? `Screened ${o.site} (${o.run}): ${o.flags} flags; ${o.distances}` : o.held ? `Not screened yet: ${HELD_WHY[o.held] || "held"}` : `Screening: ${o.not_available || "no result"}`;
    case "run_study": return o.run ? `Ran ${i.study?.replace(/-/g, " ")} on ${o.site} (${o.run})` : o.held ? `Not run yet: ${HELD_WHY[o.held] || "held"}` : `Not run: ${o.not_available || "no result"}`;
    case "offer_skills": return o.not_available || `Offered the skills for ${o.place}`;
    case "get_run": return `Read the screen ${o.run || ""}`;
    case "bring_in_layers": return o.not_available || (o.declined ? `Left out the layers offered for ${o.run}` : `Brought in for ${o.run}: ${(o.added || []).map((a) => `${a.dataset} (${a.not_checked ? "not checked" : `${a.count} ${a.scope}`})`).join("; ")}`);
    case "remove_place": return o.held ? `Asked before removing ${o.place}` : `Removed ${o.removed}`;
    case "work_on_site": return `Went to ${o.place}`;
    case "ask_asset_type": return `Asked what's planned at ${o.place}`;
    case "get_elevation": return o.not_checked ? `Elevation: not checked (${String(o.not_checked).slice(0, 80)})` : o.water_depth_m?.typical != null ? `Water depth about ${o.water_depth_m.typical} m (${o.dataset})` : `Elevation about ${o.elevation_m?.typical} m (${o.dataset})`;
    case "sea_values": return [...(o.lines || []), ...(o.not_found || [])].join(" ") || "Read water depth and vessel traffic: nothing returned";
    default: return ev.name;
  }
}

// The skill chips (the profile's skills_offered), shown only while there's a place. "Screen for environmental
// constraints" (the profile's wording) fills the input with the current site, ready to send
// or add to. A skill that isn't built yet is a quieter "soon" chip: a tap says what it will do, with no model call
// (Rob, 24 Nov: show the potential, never pretend to run). A chip that doesn't suit the place's role is hidden.
// Finding is typing; drawing is the Draw button.
// The developable area's words for a place's screened asset type, when it has one of its own.
const BUDGET_WORDS = { solar: "a solar farm", "wind-onshore": "onshore wind" };
const assetLabelOf = (t) => BUDGET_WORDS[t] || null;
// A chip's request in the box, for the site in focus: said again for the next one if focus moves while it's still as
// the chip wrote it (low fault 21, 22 Dec). Words the person has changed are theirs.
let filled = null; // { words: (place) → text, text }
function fillFor(words) {
  const p = currentSite();
  if (!p) return;
  filled = { words, text: words(p) };
  say.value = filled.text; grow(); say.focus();
  say.setSelectionRange(say.value.length, say.value.length);
}
export function paintChips() {
  // The line describes one site: it goes when that site is closed (H34) or another becomes current (U28).
  if (W.lineAbout && W.lineAbout !== currentSite()?.id) activity("");
  const row = document.querySelector(".chips");
  row.hidden = !places.size;
  const p = currentSite();
  if (filled && say.value !== filled.text) filled = null;
  else if (filled && p && filled.words(p) !== filled.text) { filled.text = filled.words(p); say.value = filled.text; grow(); }
  const role = p ? placeRole(p.origin || {}, p.feature.geometry).role : null;
  row.querySelectorAll(".chip[data-skill], .chip[data-report]").forEach((b) => b.remove());
  // Once a site has a result, reading it is the next thing, and running the same again the last (Rob, 1 Jan, U28).
  const done = p ? siteRuns(p.id).filter((e) => !e.record.tobler_run.replaced_by).at(-1)?.record.tobler_run : null;
  const last = done ? done.study?.id || "screen" : null, screen = row.querySelector(".chip[data-screen]");
  const report = !!done && reportNow();
  paintAsk(!!done);
  if (report) {
    const b = el("button", "Open the report", "chip primary");
    b.type = "button"; b.dataset.report = ""; b.addEventListener("click", () => openTab("report"));
    row.prepend(b);
  }
  screen.textContent = last === "screen" ? "Screen again" : W.profile?.wording?.screen_chip || "Screen for environmental constraints";
  if (last !== "screen") row.insertBefore(screen, row.querySelector("[data-report]")?.nextSibling || row.firstChild);
  for (const s of W.profile?.skills_offered || []) {
    if (s.id === "screen") continue; // the screen's chip is in the page, with its asset-type questions
    const soon = s.status !== "ready";
    const b = el("button", s.id !== last ? s.label : s.kind === "budget" ? `${s.label} again` : "Run the study again", soon ? "chip soon" : "chip");
    if (soon) { b.append(el("span", "soon", "soon-tag")); b.title = "Coming soon"; }
    b.type = "button";
    b.dataset.skill = s.id;
    b.hidden = !!(s.roles && role && !s.roles.includes(role));
    // A ready study fills the input for the place in focus, like the screen chip: ready to send or add to.
    b.addEventListener("click", () => {
      if (soon) { skillSoon(s); return; }
      const q = currentSite();
      if (!q || W.busy) return;
      // The developable area depends on what's planned: say it when the place already knows (from a screen).
      fillFor((x) => `Run the ${s.label.toLowerCase()} for ${x.name}${s.kind === "budget" && assetLabelOf(x.assetType) ? ` for ${assetLabelOf(x.assetType)}` : ""}`);
    });
    row.append(b);
  }
  const again = last === "screen" ? screen : row.querySelector(`.chip[data-skill="${last}"]`);
  if (again) row.append(again);
}
function skillSoon(s) {
  const card = el("div", null, "msg analyst soon-note");
  const p = el("p");
  p.append(el("b", s.label), document.createTextNode(` isn't built yet. ${s.about}`));
  card.append(p);
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
  else $("conversation").append(card);
  card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  expandSheet();
}

/** The analyses on offer for a site, from the profile's list (skills_offered), so a new kind of analysis shows wherever this
 *  is read: the "What would you like…" card and a new site's own card (U26). → [{ id, label, ready, start() }] */
export function analysesFor(p) {
  const { role } = placeRole(p.origin || {}, p.feature.geometry);
  return (W.profile?.skills_offered || []).filter((s) => !s.roles || s.roles.includes(role)).map((s) => ({
    id: s.id, ready: s.status === "ready",
    label: s.id === "screen" ? W.profile.wording?.screen_chip || "Screen for environmental constraints" : s.label,
    start: () => {
      if (W.busy) return;
      if (s.status !== "ready") skillSoon(s);
      else send(s.id === "screen" ? `Screen ${p.name} for environmental constraints.` : `Run the ${s.label.toLowerCase()} for ${p.name}.`);
    },
  }));
}
// "What would you like for <place>?": the profile's skills as buttons, when the person hasn't said which analysis
// (Rob, 24 Nov). A ready skill sends its request as the person's next message; a "soon" one says what it will do.
export function offerSkills(name) {
  const p = placeByName(name);
  if (!p) throw new Error(`No place called "${name}".`);
  const card = el("div", null, "msg analyst skill-pick");
  card.append(el("p", `What would you like for ${p.name}?`));
  const row = el("div", null, "picks");
  const offered = analysesFor(p);
  for (const s of offered) {
    const b = el("button", s.label, s.ready ? "chip" : "chip soon");
    b.type = "button";
    if (!s.ready) b.append(el("span", "soon", "soon-tag"));
    b.addEventListener("click", () => {
      if (W.busy) return;
      if (s.ready) { card.classList.add("done"); card.querySelectorAll("button").forEach((x) => { x.disabled = true; }); }
      s.start();
    });
    row.append(b);
  }
  card.append(row);
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
  else $("conversation").append(card);
  card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  expandSheet();
  return { place: p.name, offered: offered.map((s) => `${s.id === "screen" ? "screen" : s.label}${s.ready ? "" : " (not built yet)"}`) };
}

// Layers offered after a run (plan item 1, 26 Nov; js/bringin.js): one button per layer, all of them, or no. A tap runs
// bring_in_layers with no model call, and code writes the reply, as the held-run buttons do.
const offerCards = new Map(); // run key (js/runkey.js) → the offer's card
/** A site put away (the working set): its screens' offer cards leave the page. keys: run keys. */
export function dropOffers(keys) { for (const k of keys) { offerCards.get(k)?.remove(); offerCards.delete(k); } }
export function showOffer(record) {
  const r = record.tobler_run;
  const open = r.offer.items.filter((x) => x.state === "offered");
  const card = el("div", null, "msg analyst layer-offer");
  card.dataset.run = r.id;
  card.dataset.key = runKey(record);
  card.append(el("p", `Add data from Tobler's catalogue to ${analysisRef(r)}?`));
  const row = el("div", null, "picks");
  const go = (layers, words) => {
    if (W.busy) return;
    card.classList.add("done");
    card.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    // Code knows the site, so it says so: never left to the resolver (architect, 19 Dec).
    const site = (r.place_id != null ? places.get(r.place_id)?.name : null) || r.site?.name || null;
    send(words, words, { name: "bring_in_layers", input: { run: r.id, ...(site ? { site } : {}), layers } });
  };
  const button = (label, layers, words, cls = "chip") => { const b = el("button", label, cls); b.type = "button"; b.addEventListener("click", () => go(layers, words)); return b; };
  for (const x of open) {
    const b = button(x.dataset.title, [x.id], `Add ${x.dataset.title}`);
    b.title = `${x.dataset.publisher || "Publisher not stated"} · ${x.dataset.licence_short} · for ${lowerLabel(x.label)}`;
    row.append(b);
  }
  if (open.length > 1) row.append(button("Add all", ["all"], "Add all of them", "chip primary"));
  row.append(button("No thanks", [], "No thanks, leave them out", "chip general"));
  card.append(row);
  offerCards.set(runKey(record), card);
  // Under the reply, which says "use the buttons below".
  if (W.pendingReply?.isConnected) W.pendingReply.after(card);
  else $("conversation").append(card);
  expandSheet();
}
// A run changed after it was shown (layers brought in, or the offer answered in words): the card's list, the offer's
// buttons, and the saved project.
function runChanged(record) {
  const r = record.tobler_run;
  const entry = runs.get(runKey(record));
  if (entry) paintAdded(entry);
  // What came in belongs to the site too (step 2): kept on the place, so later screens and the Data tab see it.
  fillLayers([record]);
  // What came in shows with the run (it replaces the plain search results the fetch put on the map).
  if (r.added?.length && entry) showRunOnMap(record, { fit: false, keepFocus: true });
  const card = offerCards.get(runKey(record));
  if (card && !r.offer?.items?.some((x) => x.state === "offered")) { card.classList.add("done"); card.querySelectorAll("button").forEach((b) => { b.disabled = true; }); }
  else if (card) card.querySelectorAll("button").forEach((b) => { const x = r.offer.items.find((y) => b.textContent === y.dataset.title); if (x && x.state !== "offered") b.disabled = true; });
  changed("runs"); // the run's record changed: drawn where it shows, then saved (ws/state.js)
}
export function paintAdded(entry) {
  const r = entry.record.tobler_run;
  const box = entry.card?.querySelector(".added");
  if (!box) return;
  const added = r.added || [];
  box.hidden = !added.length;
  if (!added.length) return;
  box.querySelector("summary").textContent = `Added after the analysis (${added.length})`;
  const ul = box.querySelector("ul");
  ul.replaceChildren(...added.map((a) => el("li", `${a.dataset} (${a.publisher || "publisher not stated"}; ${a.licence_class === "unknown" ? licenceLabel(a.licence, "unknown") : a.licence}; checked ${String(a.checked_at).slice(0, 10)}): ${a.not_checked ? `not checked (${a.not_checked})` : a.count ? `${a.count} within ${U.dist(a.within_km)}${a.nearest?.[0] ? `, nearest ${a.nearest[0].name} ${U.dist(a.nearest[0].distance_km)}` : ""}` : `none within ${U.dist(a.within_km)}`}. For ${lowerLabel(a.for)}.`)));
  box.querySelector(".added-note").textContent = "Added after the analysis, at your request. The decision and flags above were made without these; a re-run includes them.";
}

// The plan before a run (plan step 2, 1 Dec): one card that says the site, what's planned, and what will be checked and
// how far, with one button to go. Words from js/runreply.js planLines; the facts are the tool's (js/placetools.js
// holdPlan), so nothing here is worked out. Once answered it folds to one line, so the conversation stays short.
function foldPlan(card, how) {
  if (!card?.classList?.contains("plan-card") || card.dataset.folded) return;
  card.dataset.folded = "yes";
  card.classList.add("done");
  card.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  const d = card.querySelector("details");
  if (d) { d.open = false; d.querySelector("summary .state").textContent = how === "run" ? "as planned" : how; }
  // Folded, it says what was chosen, not "Ready to…" (13 Dec, the panel review).
  const t = card.querySelector(".ptitle");
  if (t && how !== "not the right place") t.textContent = t.textContent.replace(/^Ready to screen /, "Screening ").replace(/^Ready to run the (.+?) on /, "Running the $1 on ");
}
export function showPlanCard(o) {
  const p = placeNamed(o.place);
  if (!p) return;
  // One plan per place at a time: an earlier one for this place that wasn't answered gives way to this one.
  document.querySelectorAll(".plan-card:not(.done)").forEach((c) => { if (c.dataset.place === String(p.id)) c.remove(); });
  const asked = tools.pendingFor(p)?.input; // what's planned, when it's said and isn't one of the method's own kinds
  const words = planLines(o, { outside: asked?.asset_type === "other" && asked.planned && !o.planned?.ask ? String(asked.planned).replace(/^(a|an|the)\s+/i, "") : null });
  const card = el("div", null, "msg analyst plan-card");
  card.dataset.place = String(p.id);
  const d = document.createElement("details");
  d.open = true;
  const sum = el("summary");
  sum.append(el("span", words.title, "ptitle"), el("span", "", "state"));
  const dl = el("dl");
  for (const [k, v] of words.lines) dl.append(el("dt", k), el("dd", v));
  d.append(sum, dl);
  card.append(d);
  const acts = el("div", null, "plan-acts");
  const btn = (label, cls, fn) => { const b = el("button", label, cls); b.type = "button"; b.addEventListener("click", () => { if (!W.busy) fn(); }); acts.append(b); return b; };
  const accept = () => { if (p.status === "proposed") { p.status = "accepted"; paintStatus(p); scheduleRefresh(); } };
  btn(words.go, "chip primary go", () => {
    const held = tools.pendingFor(p);
    if (!held) return;
    accept();
    tools.approvePending(p);
    foldPlan(card, "run");
    const input = { ...held.input, place: p.name };
    // What's planned wasn't said and no pick was made: a general screen, as the button says.
    if (held.tool === "screen_site" && o.planned?.ask && o.planned.ask !== "guess") { input.asset_type = "other"; input.assumed = false; delete input.planned; delete input.asset_from; }
    const text = held.tool === "run_study" ? `Yes, run the ${String(o.study_label || "study").toLowerCase()} on ${p.name}.` : input.asset_type === "other" && !input.planned && o.planned?.ask ? pickMessage(p.name, null).text : `Yes, screen ${p.name}.`;
    send(text, text, { name: held.tool, input });
  });
  if (o.tool === "screen_site" && !words.asks) btn("Change what's planned", "chip", () => askAssetType(p.name, `What's planned at ${p.name} instead? A pick runs the screening.`, { into: card }));
  if (o.tool === "screen_site") btn("Change how far", "chip", () => { say.value = `Screen ${p.name}, looking out to `; grow(); say.focus(); say.setSelectionRange(say.value.length, say.value.length); });
  if (o.proposed) btn("Not the right place", "chip", () => { foldPlan(card, "not the right place"); p.status = "revising"; paintStatus(p); send(`${p.name} isn't quite right.`); });
  card.append(acts);
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
  else $("conversation").append(card);
  // Not said: the picks sit on the same card, the guess or the named things first. A pick runs the screen.
  // The question and its picks come before the buttons, and the general screen is the quiet way out, not the
  // main button (the cold UX review, 1 Dec; Rob: yes). With a guess, the guess stays the main button.
  if (words.asks) {
    if (o.planned?.ask !== "guess") acts.querySelector(".go").className = "chip general go";
    const done = askAssetType(p.name, o.question || `What's planned at ${p.name}? A pick runs the screening.`, { first: o.first || [], into: card, general: false });
    // The question comes once the place is described (land or sea), so what goes under it waits for that too.
    done.then(() => { card.append(acts); if (words.limit) card.querySelector(".pick-q").after(el("p", words.limit, "plan-limit")); showCard(card); }, () => {});
  } else if (words.limit) d.after(el("p", words.limit, "plan-limit"));
  // On a phone the plan needs the tall sheet, as a run card does: it's read before anything is pressed.
  expandSheet({ tall: true });
  showCard(card);
}

// Before a site the person drew, loaded or accepted is removed in words: its name, and a yes or a no (F132, 24 Dec).
// Answered in words instead, the next message settles it (js/placetools.js remove_place) and the card goes.
function showRemoveCard(o) {
  const p = placeNamed(o.place);
  if (!p) return;
  document.querySelectorAll(".remove-card").forEach((c) => { if (c.dataset.place === String(p.id)) c.remove(); });
  const card = el("div", null, "msg analyst remove-card");
  card.dataset.place = String(p.id);
  card.append(renderText(removeQuestion(o)));
  const row = el("div", null, "plan-acts");
  const btn = (label, cls, op, fn) => { const b = el("button", label, cls); b.type = "button"; b.dataset.op = op; b.addEventListener("click", () => { if (!W.busy && places.has(p.id)) fn(); }); row.append(b); };
  btn(`Delete ${p.name}`, "chip danger", "remove-yes", () => {
    tools.approveRemoval(p);
    card.remove();
    const t = `Yes, delete ${p.name}.`;
    send(t, t, { name: "remove_place", input: { place: p.name, reason: "you asked" } });
  });
  btn("Keep it", "chip", "remove-no", () => { tools.dropRemoval(p); card.remove(); remember("user", `(I kept ${p.name}.)`); });
  card.append(row);
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply); else $("conversation").append(card);
  showCard(card);
  expandSheet();
}

// A card folds to its header and one line, and opens again (Rob, 1 Dec: the conversation gets busy). The whole
// header is the control, with the chevron at its right as the sign (2 Dec: the small arrow alone wasn't found).
// Older cards fold on their own when a run lands (js/ws/runcard.js showRun); the person can open any of them.
export function setFold(card, folded) {
  const b = card?.querySelector?.('header [data-op="fold"]');
  if (!b) return;
  card.classList.toggle("folded", folded);
  b.setAttribute("aria-expanded", String(!folded));
  const label = folded ? "Open this card" : "Collapse this card";
  b.setAttribute("aria-label", label); b.title = label;
}
export function wireFold(card) {
  const head = card.querySelector("header");
  const b = head?.querySelector('[data-op="fold"]');
  if (!b) return;
  head.addEventListener("click", (e) => {
    // The header's other controls (zoom, the name that renames on a tap) keep their own click.
    if (e.target.closest("button, input, a, .name") && !e.target.closest('[data-op="fold"]')) return;
    e.stopPropagation();
    setFold(card, !card.classList.contains("folded"));
  });
}

// "What's planned at <place>?": a few buttons, More… for the rest, and a general screen. A tap screens at once.
// into: a card already in the conversation (the plan card) that takes the question and the picks, in place of a new one.
// general: false leaves out the "Just a general screen" pick, where the card's own button already says it.
export async function askAssetType(name, question, { first = [], into = null, general: withGeneral = true } = {}) {
  const p = placeByName(name);
  if (!p) throw new Error(`No place called "${name}".`);
  let offshore = false;
  try { offshore = !!(await R.describe(ref, p.feature)).offshore; } catch { /* reference not loaded: on land */ }
  const base = picksFor(assetPicks(), offshore);
  // The analyst's guess, or the things the person named, go first (and out of the rest, so none shows twice).
  const lead = first.filter((k) => k?.label);
  const same = (a, b) => a.type === b.type && (a.planned || null) === (b.planned || null);
  const shown = [...lead, ...base.shown.filter((k) => !lead.some((x) => same(x, k)))].slice(0, Math.max(base.shown.length, lead.length));
  const more = [...base.shown, ...base.more].filter((k) => !shown.some((x) => same(x, k)));
  const card = into || el("div", null, "msg analyst asset-pick");
  card.querySelector(".picks")?.remove(); card.querySelector(".pick-q")?.remove();
  card.classList.add("asset-pick"); // the plan card with the picks on it is the asset pick too
  card.append(el("p", question || `What's planned at ${p.name}? It sets how far the screening looks.`, "pick-q"));
  const row = el("div", null, "picks");
  const go = (pick) => {
    if (W.busy) return;
    card.classList.add("done");
    card.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    const m = pickMessage(p.name, pick);
    // A pick answers for the place too, when it was still a proposal.
    if (p.status === "proposed") { p.status = "accepted"; paintStatus(p); scheduleRefresh(); }
    // A screen held for this place runs from the page with what was asked and this pick, with no model call.
    const held = tools.pendingFor(p);
    if (held?.tool === "screen_site") {
      tools.approvePending(p); // a pick on the plan's card is the yes to the plan
      foldPlan(card, pick ? `screened as ${pick.label.toLowerCase()}` : "a general screen");
      const input = { ...held.input, place: p.name, asset_type: pick?.type || "other", assumed: false };
      delete input.planned; delete input.asset_from;
      if (pick?.planned) input.planned = pick.planned;
      // A focus that only repeated the old "what's planned" goes with it (F18; js/assetwords.js).
      const focus = focusAfterPick(held.input.focus, held.input);
      if (focus) input.focus = focus; else delete input.focus;
      send(m.text, m.text, { name: "screen_site", input });
    } else send(m.text, m.forModel);
  };
  const button = (pick, cls = "chip") => { const b = el("button", pick ? pick.label : "Just a general screen", cls); b.type = "button"; b.addEventListener("click", () => go(pick)); return b; };
  shown.forEach((k, j) => row.append(button(k, j < lead.length && lead.length === 1 ? "chip primary" : "chip")));
  if (more.length) {
    const m = el("button", "More…", "chip more"); m.type = "button";
    m.addEventListener("click", () => { m.remove(); more.forEach((k) => row.insertBefore(button(k), general)); });
    row.append(m);
  }
  const general = withGeneral ? button(null, "chip general") : null;
  if (general) row.append(general);
  card.append(row);
  if (!into) {
    if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
    else $("conversation").append(card);
  }
  card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  expandSheet();
  return { place: p.name, setting: offshore ? "offshore" : "onshore", options: [...shown, ...more].map((k) => k.type) };
}

// Speech: the browser's own recognition where it exists (Chrome, Edge, Safari). Typing always works. The words are
// put together in js/speechtext.js. It is the browser's speech service, not a model of Tobler's: how well it hears
// is the browser's doing.
const speechApi = () => window.SpeechRecognition || window.webkitSpeechRecognition; // read when used (invariant 16)
let micRec = null, stopMic = () => {};

export function initChat() {
  onRepaint("chips", paintChips); // the chips, and the line above the box, follow the sites open (ws/state.js)
  MEASURES = new Set(["find_features_near"]);
  say = $("say");
  say.addEventListener("input", grow);
  say.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("ask").requestSubmit(); } });
  $("ask").addEventListener("submit", (e) => { e.preventDefault(); send(say.value.trim()); });
  // Ways to start, on the welcome card: a quoted example is sent as it reads; the other rows open the tool they name.
  document.querySelectorAll(".start").forEach((b) => b.addEventListener("click", () => {
    const how = b.dataset.start;
    if (how === "example") send(b.querySelector("[data-example]").textContent.trim());
    else if (how === "draw") { openTray(true); $("tools").scrollIntoView({ block: "nearest" }); }
    else if (how === "file") $("site-file").click();
  }));
  window.toblerLog = sessionLog;
  // Where accounts are open, tobler-web's own /logs (it adds the account's id from the session); elsewhere tobler-api's.
  sharer = createLogSharer({ url: () => logsUrl(CONFIG.proxyUrl && `${CONFIG.proxyUrl}/logs`), enabled: () => store.get("shareSessions") !== "no", release: pageRelease(), personal: isPersonal });
  window.toblerSharer = sharer; // for tests
  // When what's planned there isn't known yet, the chip asks with quick picks first (no model call); once a place
  // has been screened, it fills the input as before.
  document.querySelector(".chip[data-screen]").addEventListener("click", async () => {
    const p = currentSite();
    if (!p || W.busy) return;
    // Not screened yet: what the person already said is planned counts (30 Nov, Almondvale: "a housing development of
    // 110 flats" in the first message, then the chip asked again, without housing). The screen reads the words itself.
    // The plan card comes up first (1 Dec), with the picks on it when nothing was said; no model call for that.
    if (!p.assetType) { const t = `Screen ${p.name} for environmental constraints`; send(t, t, { name: "screen_site", input: { place: p.name } }); return; }
    fillFor((x) => `Screen ${x.name} for environmental constraints`);
  });
  host.onRunChanged = runChanged;
  host.wholeRun = fullRun;
  watchSaid();
  const Speech = speechApi();
  if (Speech) {
    const mic = $("mic"); mic.hidden = false;
    grow(); // the microphone narrows the box, so its placeholder may need another line
    // Continuous on a desktop, so a pause for thought doesn't end it; it stops on a second tap, on send, or after a
    // few seconds of silence. On a phone the browser ends it at a pause itself (continuous repeats words there).
    const touch = matchMedia("(pointer: coarse)").matches;
    const QUIET_MS = 7000;
    let quiet = null;
    const paint = (on) => { mic.classList.toggle("on", on); mic.setAttribute("aria-pressed", String(on)); mic.title = on ? "Stop listening" : "Speak"; };
    // The button and the line show off the moment the person stops it; the recogniser's own "end" can come seconds
    // later (Rob, 1 Dec: it didn't come on and off reliably), and its last words still land in the box.
    stopMic = ({ drop = false } = {}) => {
      const r = micRec;
      if (!r) return;
      micRec = null;
      clearTimeout(quiet);
      paint(false);
      if (!W.busy) activity("");
      if (drop) { r.onresult = null; r.onerror = null; }
      try { drop ? r.abort() : r.stop(); } catch { /* already stopped */ }
    };
    mic.addEventListener("click", () => {
      if (micRec) { stopMic(); say.focus(); return; }
      const r = new Speech();
      r.lang = navigator.language || "en-GB"; r.interimResults = true; r.continuous = !touch; r.maxAlternatives = 1;
      const base = say.value;
      const rest = () => { clearTimeout(quiet); if (r.continuous) quiet = setTimeout(() => { if (micRec === r) stopMic(); }, QUIET_MS); };
      r.onstart = () => { if (micRec === r) { paint(true); activity("Listening… tap the microphone to stop.", true); rest(); } };
      r.onresult = (e) => {
        say.value = withSpeech(base, Array.from(e.results).map((x) => ({ text: x[0].transcript, final: x.isFinal })));
        grow();
        if (micRec === r) rest();
      };
      r.onerror = (e) => { const was = micRec === r; if (was) stopMic({ drop: true }); const why = speechProblem(e.error); if (why && was) activity(why); };
      r.onend = () => { if (micRec === r) { micRec = null; clearTimeout(quiet); paint(false); if (!W.busy) activity(""); say.focus(); } };
      micRec = r;
      paint(true); // at once: the browser may take a moment to ask for the microphone
      try { r.start(); } catch { micRec = null; paint(false); activity("The microphone couldn't start. You can type instead."); }
    });
  }
}
