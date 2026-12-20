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
  focusName: null, // the place the conversation is about (places)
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
  siteFile: null, // a site file being read: { file, card, panel, picked: Set of fids, width, layers, at, why } (sitefile)
  lastPick: null, // the candidate the person last picked from a choice card (cards)
  shownRun: null, // the key of the run on the map (js/runkey.js: its site and number; map)
  busy: false, // a turn is running (chat)
  pendingReply: null, // the reply being written; new cards go in above it (chat)
  lastArea: null, // the last area the map was sent to by show_area (a feature), for the draw tray (host, places)
  openIds: null, // the working set: ids of the sites open on the page, most recently used first; null until the load has decided (workingset)
  erase: new Set(), // of those, deleted by a confirmed Delete (card, toolbar, drawer): erased now, not after 7 days (20 Dec) (places)
  deleted: new Set(), // ids of sites deleted on this page: the only way a save takes a site out of a project or the account (architect, 19 Dec) (places)
  projects: null, // signed in, the account's projects (GET /projects: { id, name, created_at, archived_at? }), read on load and by the drawer; null until read
  library: [], // signed in, the account's places as GET /places lists them ({ id, name, updated_at, archived_at?, tags, brief }), newest first (workingset)
};

export const $ = (id) => document.getElementById(id);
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
