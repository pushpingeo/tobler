// The workspace page's shared state and the small things every part uses: $, asset(), colours, saved settings,
// the reference data, the places and the runs. No map engine here.
import * as R from "../reference.js";
import * as U from "../units.js";
import { REGION_FILES } from "../ukareas.js";
import { activity } from "./chat.js";
// The page's shared state that changes: one object, read and written in place as W.name, never copied into a
// variable that outlives the call (a copy goes stale). Maps that are only ever filled and emptied (places, runs)
// are constants below. Each line says what it is; the file that mostly owns it is named in brackets.
export const W = {
  interim: null, // { record, km }: a screen's checks as code read them, shown on the map while the model judges (ws/progress.js showInterim); gone when the run lands (map)
  progress: null, // the screening progress card in hand (ws/progress.js startProgress); activity() reads it (state)
  started: false, // the map has its style and layers (ws/map.js start) (map)
  noMap: false, // no WebGL, so no map: the page says so where the map would be (map)
  fellBack: false, // the basemap couldn't be reached, so the plain outline map is shown (map)
  draw: undefined, // the drawing tools, once the map has started; only ws/map.js and ws/places.js call them (places)
  selectedId: null, // the place selected on the map, if any (places)
  lineAbout: null, // the id of the site the line above the ask box describes, if it's one (chat.js activityAbout)
  told: 0, // touches as the last message went, so the analyst is told of a site chosen by hand since (chat)
  touches: 0, // how many times the person has chosen a site by hand; counted only by setFocus below (state)
  focusName: null, // the place the conversation is about; written only by setFocus below (state)
  measureId: null, // the place whose size shows on the map at rest: last drawn or clicked there (map)
  adjustingId: null, // the place whose drag handles are out (Adjust) (places)
  findingLimit: Infinity, // how far out findings are shown: the run card's slider, in km (map)
  focusOwner: null, // the list whose "Show these on the map" is on (map)
  lastDescribed: null, // the last place described, for the units that follow the country in view (map)
  unitsSwitched: null, // a units switch still to be told to the person, on the place's card (map)
  industries: null, // the industry profiles on offer (Settings → Industry) (host)
  profile: null, // the industry profile in use (host)
  runLog: null, // the turn a run belongs to, for the log (host)
  runSteps: null, // and for "How I worked this out" (host)
  drawnOver: null, // while a site is drawn by hand over a placed figure (figurepanel): a function giving its origin, with done(place)
  planNamed: null, // the plan panel, told when the site made from it gets its town's name
  planShown: null, // while a placed plan is left on the map beside the site made from it (figurepanel): a function that takes it away
  siteFile: null, // a site file being read: { file, card, panel, picked: Set of fids, width, layers, at, why } (sitefile)
  lastPick: null, // the candidate the person last picked from a choice card (cards)
  shownRun: null, // the key of the run on the map (js/runkey.js: its site and number); written only by setShownRun below (state)
  busy: false, // a turn is running (chat)
  pendingReply: null, // the reply being written; new cards go in above it (chat)
  lastArea: null, // the last area the map was sent to by show_area (a feature), for the draw tray (host, places)
  openIds: null, // the working set: ids of the sites open on the page, most recently used first; null until the load has decided (workingset)
  erase: new Set(), // of those, deleted by the library's confirmed Delete: erased now, not after 7 days (20 Dec; the bin left it on 1 Jan) (places)
  undone: new Set(), // ids of sites put back after a removal, until the account has taken them back (places)
  deleted: new Set(), // ids of sites deleted on this page: the only way a save takes a site out of a project or the account (architect, 19 Dec) (places)
  projects: null, // signed in, the account's projects (GET /projects: { id, name, created_at, archived_at? }), read on load and by the drawer; null until read
  library: [], // signed in, the account's places as GET /places lists them ({ id, name, updated_at, archived_at?, tags, brief }), newest first (workingset)
};

export const $ = (id) => document.getElementById(id);

// ---- one way to say "this changed" (H30, 21 Dec; claude/state-review-2026-12-21.md) -------------------------------
// W stays the only holder of state. The few facts that several parts draw from have one setter each, here, and a
// change is announced once: changed() queues one repaint for the end of the current task (a microtask), however
// many changes that task makes. Whoever changes focus or the run on the map no longer has to know which parts show
// it. Invalidate, then repaint once: what MapLibre does with setData and triggerRepaint.
//
// The rules (test/workspace.test.mjs holds the first two):
// - W.focusName and W.shownRun are assigned only by setFocus and setShownRun below.
// - A part offers its paint with onRepaint, inside its init… function (invariant 16); nothing registers on import.
// - Nothing that runs on a pointer move calls changed(): a repaint redraws the chips, the tabs and the site header.
// - A paint reads W and draws. It never calls a setter (a repaint that changes state would never settle), and it
//   never saves or puts the working set in order: those are the repaint's own first and last steps.
// Not here, on purpose: no proxy on W, no subscription per field, no store for places or runs.
//
// The order. Two steps aren't paints. "set" comes first: the working set's order follows the page (ws/workingset.js
// reconcile), so the paints draw from a list that's already right. Then the paints: the chips (ws/chat.js), which
// analysis card is ringed (ws/runcard.js), the tabs (ws/tabs.js), the site header (ws/runcard.js), how strongly each site is drawn (ws/map.js). "save" comes last: what was just drawn is what's kept
// (ws/projects.js saveAfterRepaint, the one owner of when a repaint saves).
const PAINT_ORDER = ["set", "chips", "cards", "tabs", "tree", "sites", "save"];
const painters = new Map(); // step → what runs, registered by its part's init function
let repaintQueued = false;
let topics = new Set(); // what changed since the last repaint ("focus", "run", "places", "runs"…); every step runs whatever it holds

/** A part's paint joins the repaint. Called from that part's init… function, never at a module's top level. */
export function onRepaint(part, paint) {
  if (!PAINT_ORDER.includes(part)) throw new Error(`No "${part}" in the repaint: ${PAINT_ORDER.join(", ")}.`);
  painters.set(part, paint);
}
/** Something the page draws from, or keeps, has changed: one repaint (and its save), queued for the end of this
 *  task. The topic says what, for whoever reads the code; no step is skipped for it. */
export function changed(topic) {
  topics.add(topic);
  if (repaintQueued) return;
  repaintQueued = true;
  queueMicrotask(repaint);
}
/** Run the paints once, in their fixed order. A paint that throws doesn't stop the ones after it; the first error
 *  is thrown again at the end, so it's still seen. */
export function repaint() {
  repaintQueued = false;
  const why = topics;
  topics = new Set();
  let failed = null;
  for (const part of PAINT_ORDER) {
    try { painters.get(part)?.(why); } catch (e) { failed ??= e; }
  }
  if (failed) throw failed;
}
/** The current site, by name (null for none). True when it moved. by: "person" for something they did by hand (a
 *  drawing, a click, opening a site), which nothing the running turn did may undo (js/ws/chat.js followTurn); "code"
 *  for the rest: a rename, a turn's own site, the next site after one goes. */
export function setFocus(name, { by = "person" } = {}) {
  const next = name ?? null;
  if (by === "person") W.touches++;
  if (W.focusName === next) return false;
  W.focusName = next;
  changed("focus");
  return true;
}
/** The run on the map, by its key (js/runkey.js; null for none). True when it changed. */
export function setShownRun(key) {
  const next = key ?? null;
  if (W.shownRun === next) return false;
  W.shownRun = next;
  changed("run");
  return true;
}
// Version-stamped URLs for fetched files (written into the page by scripts/stamp.mjs).
let ASSETS;
export const asset = (path) => ASSETS[path] || path;
export const C = { ink: "#15303c", pole: "#d1352a", white: "#ffffff", sea: "#2b6a80" };

// ---- settings (the gear): saved in this browser; the key for this tab only (js/claude.js) --------------------
export const store = {
  get(k, d = null) { try { return localStorage.getItem(`tobler.${k}`) ?? d; } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem(`tobler.${k}`) : localStorage.setItem(`tobler.${k}`, v); } catch { /* storage blocked */ } },
};
let savedColour;
export function applyColourCss() {
  document.documentElement.style.setProperty("--pole", C.pole);
  // A pale wash of the same colour for the selected card's ring.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(C.pole.slice(i, i + 2), 16));
  document.documentElement.style.setProperty("--pole-wash", `rgb(${[r, g, b].map((v) => Math.round(v + (255 - v) * 0.88)).join(",")})`);
}

export function initSettings() {
  ASSETS = (() => { try { return JSON.parse($("asset-versions")?.textContent || "{}"); } catch { return {}; } })();
  U.setUnits(store.get("units", "metric")); // until a place is in view; see autoUnits
  savedColour = store.get("shapeColour");
  if (/^#[0-9a-f]{6}$/i.test(savedColour || "")) C.pole = savedColour;
  applyColourCss();
}

// ---- reference data -------------------------------------------------------------
export let ref;

export function initReference() {
  ref = R.createReference(async (name) => {
    const layer = name.replace(/^packs\/([^/]+)\/.*$/, "$1"); // a pack of a layer reads as the layer (H16)
    activity(`Loading ${layer === "places" || layer === "places-names" ? "towns and cities" : (REGION_FILES.find((r) => r.layer === layer)?.label || layer)}…`, true);
    const r = await fetch(asset(`data/ref/${name}.json`));
    if (!r.ok) throw new Error(`Couldn't load the ${name} layer (${r.status}).`);
    return r.json();
  });
}
// A place: { id (Terra Draw id), name, kind, feature, status: drawn | proposed | accepted, origin, edits, scale, scaleFrom, card }
export const places = new Map();
export const counts = { Point: 0, Line: 0, Area: 0 };
export const runs = new Map(); // run id → { record, card }
