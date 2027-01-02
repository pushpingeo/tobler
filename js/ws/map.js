// The map: the engine (MapLibre), its layers, the places' shapes, the findings layer, rings, the key, units on the
// map, and what the rest of the page may ask of it (fitTo, flyToPoint, showHighlight… near the end). MapLibre and
// Terra Draw are called here and in the drawing functions of ws/places.js; nowhere else, bar the list in
// docs/decisions.md ("Step 5", under work package R).
import { runKey } from "../runkey.js";
import { paintTabs } from "./tabs.js";
import { boldFont, labelsFor } from "../basemaplabels.js";
import { sameFeatureInParts, siteOnlyFids } from "../joins.js";
import { TerraDraw, TerraDrawMapLibreGLAdapter, TerraDrawSelectMode, TerraDrawPointMode, TerraDrawLineStringMode, TerraDrawPolygonMode, TerraDrawRectangleMode, TerraDrawCircleMode } from "../vendor/draw.js";
import { drawIdStrategy } from "../placeid.js";
import * as G from "../geometry.js";
import * as turf from "../vendor/turf.js";
import * as R from "../reference.js";
import { TOPICS, TOPIC_IDS, topicOf, topicInfo, colourExpression, themeFor, bandOf, BAND_OPACITY, BIG_AREA_KM2, ringDistances } from "../findings.js";
import { chooseLabels, labelFacts, labelPoints } from "../maplabels.js";
import { isArea } from "../ntrrun.js";
import { evidenceOf } from "../run/reassess.js";
import * as U from "../units.js";
import { relationPart, whereWords, meetsSite, isOnSite } from "../relation.js";
import { runRings, runFurthest, isLegacy, sliderSteps } from "../reach.js";
import { placeRole, whereText, SEARCH_BAND } from "../siterole.js";
import { W, $, C, store, ref, places, runs, setShownRun, changed, onRepaint } from "./state.js";
import { wholeShape, drawStyles, setMode, focusPlace, currentSite, onFinish, onSelect, onDeleted } from "./places.js";
import { project, restoreProject } from "./projects.js";
import { host } from "./host.js";
import { toggleFileFeature } from "./sitefile.js";
import { paintRun, showRun } from "./runcard.js";
import { refreshCard } from "./cards.js";
import { el, note, activity, summaryNow } from "./chat.js";
import { setSheet } from "./sheet.js";
import { mapCredits } from "../attribution.js";
import { startViewFor, browserTimeZone, startZoom } from "../startview.js";
import { shapeMeasure, measureText, labelAt } from "../measures.js";
import * as M from "../measure.js";
import { siteRing, readyRings } from "../rings.js";
import { isAway, openShapes } from "./accountsync.js";
import { BASEMAPS, workspaceBasemap } from "../basemap.js";

// The workspace's basemap: VersaTiles by default since 19 Dec (Rob), OpenFreeMap by choice (`?basemap=openfreemap`, or
// Settings → Advanced) or as the fallback. Only this map follows; the report, Figures, the sheet and the briefing stay
// on OpenFreeMap (js/basemap.js).
let base = BASEMAPS.openfreemap;
// The basemap shown now, as setStyle's arguments (the service panel's map uses the same).
export const basemapStyle = () => [base.url, labelsFor(base.id)];

// ---- map ---------------------------------------------------------------------------
let map;
// On a phone the sheet covers the bottom of the map, so the attribution moves to the top.
// Follows the window (1 Dec, evening): it was read once as the page loaded, so a window that opened narrow and was
// then widened kept the phone's map (no zoom buttons, credits at the top) beside the desktop's panel (Rob).
const NARROW = matchMedia("(max-width: 720px)");
export let phone = NARROW.matches;
// MapLibre stacks bottom-corner controls upwards, so the scale bar goes in first to sit below the zoom buttons.
let scaleCtl;
// A hidden tab may not finish loading the style at all, so the wait only counts while the page is visible.
// If the basemap can't be reached, fall back to the reference countries on a plain background so the tools still work.
// Start on "style.load", not "load": a hidden tab doesn't render, so "load" may never come (lesson from demo 1).
let fallbackTimer;
function fallbackIfVisible() {
  if (document.hidden) fallbackTimer = setTimeout(fallbackIfVisible, 15000);
  else useFallbackBasemap();
}

async function useFallbackBasemap() {
  if (W.started || W.fellBack || map.isStyleLoaded()) return;
  // VersaTiles is community-run, with no promise of service: if it fails, OpenFreeMap, quietly (the person still has a
  // full basemap); if that fails too, the outline map, said once as before.
  if (base.id !== "openfreemap") {
    base = BASEMAPS.openfreemap;
    clearTimeout(fallbackTimer);
    fallbackTimer = setTimeout(fallbackIfVisible, 15000);
    // The failed style is taken off first: with a transformStyle, MapLibre waits for the previous style to finish
    // loading before it applies the next, and a style that failed never does.
    map.setStyle(null, { diff: false });
    map.setStyle(...basemapStyle());
    return;
  }
  W.fellBack = true;
  map.off("style.load", start);
  const countries = await ref.get("countries").catch(() => null);
  map.setStyle({
    version: 8, sources: countries ? { ne: { type: "geojson", data: countries, attribution: "Natural Earth" } } : {},
    layers: [{ id: "bg", type: "background", paint: { "background-color": "#dce7ea" } },
      ...(countries ? [{ id: "land", type: "fill", source: "ne", paint: { "fill-color": "#f6f7f5" } },
        { id: "borders", type: "line", source: "ne", paint: { "line-color": "#b9c6c9", "line-width": 0.6 } }] : [])],
  });
  map.once("style.load", start);
  note("The background map couldn't be loaded, so a plain outline map is shown. Drawing still works.");
  activity("");
}

export const viewBounds = () => map.getBounds().toArray().flat();

// The map's own controls, bottom right on a desktop, from the top: zoom, the scale bar, the credits. On a phone the
// sheet covers the bottom of the map, so the credits go to the top and zooming is by pinch. Placed again when the
// window crosses between the two.
let creditsCtl, zoomCtl;
// The data's credits (3 Dec): who published what's drawn and the statements their licences ask for (js/attribution.js),
// beside the basemap's own. Follows what's on the map: set from the findings each time they're drawn.
let dataCredits = "";
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function setCredits(text) {
  if (text === dataCredits) return;
  dataCredits = text;
  if (map) placeControls();
}
function placeControls() {
  // Closed stays closed (U3, 19 Dec): MapLibre opens the credits when they're added and closes them at the first drag;
  // they're added again each time the findings change, which opened them over the map after every screen.
  const was = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
  const keepClosed = !!was && !was.classList.contains("maplibregl-compact-show");
  for (const c of [creditsCtl, scaleCtl, zoomCtl]) { if (c && map.hasControl(c)) map.removeControl(c); }
  creditsCtl = new maplibregl.AttributionControl({ compact: true, ...(dataCredits ? { customAttribution: esc(dataCredits) } : {}) });
  map.addControl(creditsCtl, phone ? "top-right" : "bottom-right");
  // On a phone the credits start as the (i) alone (13 Dec, the panel review): MapLibre opens a compact control when
  // it's added, and it's added again each time the findings change, so after a screen they covered half the map.
  if (phone || keepClosed) map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  map.addControl(scaleCtl, "bottom-right");
  if (!phone) { zoomCtl = zoomCtl || new maplibregl.NavigationControl({ showCompass: false }); map.addControl(zoomCtl, "bottom-right"); }
}
// No WebGL, no map (fault 10, 8 Dec): MapLibre throws while making the map, which stopped every later part of the page
// from starting and left a blank screen. Say so plainly where the map would be, and let the rest of the page start.
const hasWebGL = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };
function noMap(why) {
  const box = document.createElement("div");
  box.className = "no-map"; box.setAttribute("role", "alert");
  box.innerHTML = `<p><b>The map can't be shown in this browser.</b></p><p>Tobler draws its map with WebGL, which ${esc(why)}. ` +
    "Tobler can't work without it. Try turning on hardware acceleration in the browser's settings, updating the " +
    "browser, or another browser or device.</p>";
  document.getElementById("map").replaceChildren(box);
  W.noMap = true;
  // The conversation needs the map (places are drawn and shown on it), so the box says why it's off rather than
  // taking a message and doing nothing.
  const say = document.getElementById("say");
  if (say) { say.disabled = true; say.placeholder = "The map can't start in this browser, so Tobler can't run here"; }
}
let startView = null; // where the map opened, and why (js/startview.js)
// Double-click (or a double tap on a trackpad) zooms in while the map is at rest. Terra Draw turns it off for
// every mode it starts, select included, because a double click finishes a line in its drawing modes; so it's
// turned back on whenever the tool returns to select (8 Dec).
export function doubleClickZoom(on) { if (map) on ? map.doubleClickZoom.enable() : map.doubleClickZoom.disable(); }
export function initMap() {
  onRepaint("sites", paintSiteStrength);
  if (!hasWebGL()) return noMap("this browser has switched off or doesn't support");
  try {
    map = new maplibregl.Map({
      // Opens on the country the browser's time zone points to (the UK when it points elsewhere), clear of the chat
      // panel (Rob, 8 Dec). A restored project fits to its places after this.
      // No style here: it's set just below with Latin-only labels (js/basemaplabels.js; Rob, 15 Dec).
      container: "map", bounds: (startView = startViewFor(browserTimeZone())).bounds, fitBoundsOptions: { padding: fitPadding() }, attributionControl: false,
      boxZoom: false, // Shift-drag rotates a selected shape instead
    });
    // A phone opens the UK and the Netherlands a level closer (js/startview.js), about the box's centre, before any
    // tile is asked for.
    if (phone && startView.phoneCloser) {
      const [[w, s], [e, n]] = startView.bounds;
      map.zoomTo(startZoom(map.getZoom(), true, startView), { duration: 0, around: [(w + e) / 2, (s + n) / 2] });
    }
    base = workspaceBasemap(location.search, store.get("basemap"));
    map.setStyle(...basemapStyle());
  } catch (e) { map = null; return noMap(`couldn't start here (${String(e?.message || e).slice(0, 80)})`); }
  scaleCtl = new maplibregl.ScaleControl({ unit: U.UNIT_SETS[U.getUnits()].scale });
  placeControls();
  NARROW.addEventListener("change", () => { phone = NARROW.matches; placeControls(); });
  fallbackTimer = setTimeout(fallbackIfVisible, 15000);
  map.on("error", (e) => {
    if (W.started || !/style|fetch|Failed|NetworkError/i.test(String(e?.error?.message || ""))) return;
    // A late error from a basemap already given up on (VersaTiles, after the switch to OpenFreeMap) isn't this one's.
    const url = e?.error?.url;
    if (url && /^https?:/.test(url) && new URL(url).origin !== new URL(base.url).origin) return;
    useFallbackBasemap();
  });
  map.once("style.load", start);
}

function start() {
  if (W.started) return;
  W.started = true;
  clearTimeout(fallbackTimer);

  // Your places, drawn as ranging-pole bands. Terra Draw's own layers sit above these, for handles.
  map.addSource("aoi", { type: "geojson", data: turf.featureCollection([]) });
  // A place's name hangs on one point of its own (3 Dec, night). Labelled as a polygon, MapLibre places a label in
  // each map tile the shape crosses, so a big site straddling a tile edge after a zoom showed its name twice (Rob, in
  // Safari, after Run the screen).
  map.addSource("aoi-labels", { type: "geojson", data: turf.featureCollection([]) });
  // A search area (a stand-in for an outline nobody found) is drawn lighter: a thin dashed line, no ranging pole.
  const search = ["==", ["get", "role"], "search_area"];
  const solid = ["all", ["!=", ["geometry-type"], "Point"], ["!", search]];
  map.addLayer({ id: "aoi-fill", type: "fill", source: "aoi", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]], paint: { "fill-color": C.pole } });
  map.addLayer({ id: "aoi-halo", type: "line", source: "aoi", filter: solid, paint: { "line-color": C.ink, "line-width": 6.5 } });
  map.addLayer({ id: "aoi-white", type: "line", source: "aoi", filter: solid, paint: { "line-color": C.white, "line-width": 4.5 } });
  map.addLayer({ id: "aoi-red", type: "line", source: "aoi", filter: solid, paint: { "line-color": C.pole, "line-width": 4.5, "line-dasharray": [1.6, 1.6] } });
  map.addLayer({ id: "aoi-search-halo", type: "line", source: "aoi", filter: ["all", ["!=", ["geometry-type"], "Point"], search], paint: { "line-color": C.white, "line-width": 4, "line-opacity": 0.85 } });
  map.addLayer({ id: "aoi-search", type: "line", source: "aoi", filter: ["all", ["!=", ["geometry-type"], "Point"], search], paint: { "line-color": C.pole, "line-width": 2.2, "line-dasharray": [2.5, 2] } });
  // A point place at rest (the drawing tool drew points itself while it held every place).
  map.addLayer({ id: "aoi-pt", type: "circle", source: "aoi", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 8, "circle-color": C.pole, "circle-stroke-color": C.white, "circle-stroke-width": 2.5 } });
  siteStrength.for = null; paintSiteStrength(); // their strengths, which follow the current site
  // A click on a place brings its card forward (the drawing tool did this when it held every place). Not while
  // drawing, and not on the place being adjusted, whose clicks are the tool's.
  for (const id of ["aoi-fill", "aoi-red", "aoi-search", "aoi-pt"]) {
    map.on("click", id, (e) => {
      if (drawingClick()) return;
      const pid = e.features?.[0]?.properties?.pid;
      if (pid && pid !== W.adjustingId) onSelect(pid);
    });
  }
  // The shape being drawn has its own small source (1 Dec, evening). It used to share "aoi", so every pointer move
  // sent every place's outline to the map again: with a few detailed outlines in the project that was seconds of
  // work per second of drawing, and the outline trailed the line (Rob). Now a move only redraws the shape in hand.
  map.addSource("aoi-live", { type: "geojson", data: turf.featureCollection([]) });
  const liveLine = ["!=", ["geometry-type"], "Point"];
  map.addLayer({ id: "aoi-live-fill", type: "fill", source: "aoi-live", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]], paint: { "fill-color": C.pole, "fill-opacity": 0.07 } });
  map.addLayer({ id: "aoi-live-halo", type: "line", source: "aoi-live", filter: liveLine, paint: { "line-color": C.ink, "line-width": 6.5, "line-opacity": 0.85 } });
  map.addLayer({ id: "aoi-live-white", type: "line", source: "aoi-live", filter: liveLine, paint: { "line-color": C.white, "line-width": 4.5 } });
  map.addLayer({ id: "aoi-live-red", type: "line", source: "aoi-live", filter: liveLine, paint: { "line-color": C.pole, "line-width": 4.5, "line-dasharray": [1.6, 1.6] } });
  // Candidates the analyst found: small, quiet markers so you can see what it was choosing between.
  map.addSource("cands", { type: "geojson", data: turf.featureCollection([]) });
  map.addLayer({ id: "cands-line", type: "line", source: "cands", filter: ["!=", ["geometry-type"], "Point"], paint: { "line-color": C.sea, "line-width": 1.2, "line-dasharray": [2, 2] } });
  map.addLayer({ id: "cands-pt", type: "circle", source: "cands", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 4, "circle-color": C.white, "circle-stroke-color": C.sea, "circle-stroke-width": 2 } });
  // A dropped site file, before the person picks from it: every feature quiet, the picked ones in ranging-pole red.
  map.addSource("sitefile", { type: "geojson", data: turf.featureCollection([]) });
  // Candidates' and a site file's names, one point each where a place's name would go (nameAt), not MapLibre's own
  // placing on the shape: a line got a name at its vertices and an area hung its name off its edge (fault 37, C18).
  map.addSource("cands-labels", { type: "geojson", data: turf.featureCollection([]) });
  map.addSource("sitefile-labels", { type: "geojson", data: turf.featureCollection([]) });
  // The layer being looked at in the picker (cur) is drawn stronger than picked shapes from other layers.
  const picked = ["==", ["get", "picked"], true], cur = ["==", ["get", "cur"], true];
  map.addLayer({ id: "sitefile-fill", type: "fill", source: "sitefile", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]], paint: { "fill-color": ["case", picked, C.pole, C.sea], "fill-opacity": ["case", picked, 0.18, cur, 0.1, 0.03] } });
  map.addLayer({ id: "sitefile-line", type: "line", source: "sitefile", filter: ["!=", ["geometry-type"], "Point"], paint: { "line-color": ["case", picked, C.pole, C.sea], "line-width": ["case", picked, 3, cur, 1.8, 1], "line-opacity": ["case", picked, 1, cur, 1, 0.5] } });
  map.addLayer({ id: "sitefile-pt", type: "circle", source: "sitefile", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": ["case", picked, 7, 5], "circle-color": ["case", picked, C.pole, C.white], "circle-stroke-color": ["case", picked, C.white, C.sea], "circle-stroke-width": 2 } });
  for (const id of ["sitefile-fill", "sitefile-line", "sitefile-pt"]) {
    map.on("click", id, (e) => { const fid = e.features?.[0]?.properties?.fid; if (fid && !drawingClick()) toggleFileFeature(fid); });
    map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; });
  }
  // Findings: features from data searches, drawn by topic (js/findings.js). They stay for the session,
  // until the person clears them; a later search never wipes them (Rosebank, 17 Nov). Big areas sit underneath,
  // quiet; distance from the site sets the emphasis.
  const themeColour = colourExpression();
  const emphasis = ["match", ["get", "band"], "near", BAND_OPACITY.near, "close", BAND_OPACITY.close, BAND_OPACITY.wider];
  const big = [">", ["coalesce", ["get", "area_km2"], 0], BIG_AREA_KM2];
  map.addSource("rings", { type: "geojson", data: turf.featureCollection([]) });
  map.addLayer({ id: "rings-line", type: "line", source: "rings", paint: { "line-color": C.ink, "line-width": 1, "line-opacity": 0.35, "line-dasharray": [3, 3] } });
  map.addSource("findings", { type: "geojson", data: turf.featureCollection([]) });
  // The findings' names, one point each (js/maplabels.js labelPoints): a polygon labelled from the findings source
  // itself is named again in every tile it crosses.
  map.addSource("find-labels", { type: "geojson", data: turf.featureCollection([]) });
  map.addLayer({ id: "find-fill", type: "fill", source: "findings", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]],
    layout: { "fill-sort-key": ["-", 0, ["coalesce", ["get", "area_km2"], 0]] },
    // Operating context (blocks, licences, infrastructure) is background: outlines with a whisper of fill.
    paint: { "fill-color": themeColour, "fill-opacity": ["case", big, 0.03, ["==", ["get", "theme"], "context"], ["*", 0.05, emphasis], ["*", 0.14, emphasis]] } });
  map.addLayer({ id: "find-line", type: "line", source: "findings", filter: ["!=", ["geometry-type"], "Point"],
    paint: { "line-color": themeColour, "line-width": ["case", big, 1, 2], "line-opacity": emphasis } });
  const ptPaint = { "circle-radius": ["match", ["get", "band"], "near", 6, 5], "circle-color": themeColour, "circle-opacity": emphasis, "circle-stroke-color": C.white, "circle-stroke-width": 1.5 };
  map.addLayer({ id: "find-pt", type: "circle", source: "findings", filter: ["==", ["geometry-type"], "Point"], paint: ptPaint });
  // Points that gather when zoomed out (Rob, 9 Dec: busy sites were a carpet of dots). Only the crowd gathers: a point a
  // flag cites, one named on the map, one picked out or in focus stays a dot of its own on "findings" above (pinned).
  // A group is in its topic's colour when every point in it shares one, else ink; its number says how many. A tap
  // zooms in until it comes apart. Display only: counts and checks never read it.
  map.addSource("find-points", { type: "geojson", data: turf.featureCollection([]), cluster: true, clusterRadius: CLUSTER_PX,
    clusterMaxZoom: CLUSTER_MAX_ZOOM, clusterMinPoints: CLUSTER_MIN, clusterProperties: { tmin: ["min", ["get", "ti"]], tmax: ["max", ["get", "ti"]] } });
  const group = ["has", "point_count"];
  map.addLayer({ id: "find-pt-loose", type: "circle", source: "find-points", filter: ["!", group], paint: ptPaint });
  const oneTopic = ["==", ["get", "tmin"], ["get", "tmax"]];
  map.addLayer({ id: "find-cluster", type: "circle", source: "find-points", filter: group,
    paint: { "circle-color": ["case", oneTopic, ["match", ["get", "tmin"], ...TOPIC_IDS.flatMap((k, i) => [i, TOPICS[k].colour]), C.ink], C.ink],
      "circle-radius": ["step", ["get", "point_count"], 11, 10, 14, 50, 18], "circle-opacity": 0.9, "circle-stroke-color": C.white, "circle-stroke-width": 2 } });
  map.on("click", "find-cluster", (e) => { if (!drawingClick()) openCluster(e); });
  // An area budget's shapes (the developable area): what was taken off, by topic; soft constraints dashed; what's left
  // outlined strongly. Its own layer: it changes only when another run is shown.
  map.addSource("budget", { type: "geojson", data: turf.featureCollection([]) });
  map.addLayer({ id: "budget-taken", type: "fill", source: "budget", filter: ["==", ["get", "part"], "taken"], paint: { "fill-color": themeColour, "fill-opacity": 0.42 } });
  map.addLayer({ id: "budget-net", type: "fill", source: "budget", filter: ["==", ["get", "part"], "net"], paint: { "fill-color": C.sea, "fill-opacity": 0.16 } });
  map.addLayer({ id: "budget-soft", type: "line", source: "budget", filter: ["==", ["get", "part"], "soft"], paint: { "line-color": themeColour, "line-width": 1.6, "line-dasharray": [2, 2] } });
  map.addLayer({ id: "budget-net-line", type: "line", source: "budget", filter: ["==", ["get", "part"], "net"], paint: { "line-color": C.sea, "line-width": 2.4 } });
  // Inside the area only (a run card's switch): everything outside the site is dimmed.
  map.addSource("mask", { type: "geojson", data: turf.featureCollection([]) });
  map.addLayer({ id: "mask-fill", type: "fill", source: "mask", paint: { "fill-color": C.ink, "fill-opacity": 0.22 } });
  // The evidence behind one flag, picked out on the map when the flag is opened on the run card.
  map.addSource("hl", { type: "geojson", data: turf.featureCollection([]) });
  map.addLayer({ id: "hl-line", type: "line", source: "hl", filter: ["!=", ["geometry-type"], "Point"], paint: { "line-color": C.ink, "line-width": 5, "line-opacity": 0.55 } }, "find-line");
  map.addLayer({ id: "hl-pt", type: "circle", source: "hl", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 11, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": C.ink, "circle-stroke-width": 2.5 } });
  // Measures (3 Dec): the shape in hand's size as it's drawn or adjusted, and the analyst's dimension line. Gone with
  // the next click on the map; a shape at rest shows its size under its name only while it's the one last clicked.
  map.addSource("measure", { type: "geojson", data: turf.featureCollection([]) });
  map.addLayer({ id: "measure-halo", type: "line", source: "measure", filter: ["==", ["get", "kind"], "dim"], paint: { "line-color": C.white, "line-width": 5, "line-opacity": 0.9 } });
  map.addLayer({ id: "measure-line", type: "line", source: "measure", filter: ["==", ["get", "kind"], "dim"], paint: { "line-color": C.ink, "line-width": 2 } });
  map.addLayer({ id: "measure-end", type: "circle", source: "measure", filter: ["==", ["get", "kind"], "end"], paint: { "circle-radius": 4, "circle-color": C.ink, "circle-stroke-color": C.white, "circle-stroke-width": 2 } });
  // Tap a finding to see what it is: a point, an outline, or inside an area that isn't big (a big area's inside would
  // get in the way of the site). Everything under the tap goes in one popup that steps through them (Rob, 8 Dec).
  map.on("click", (e) => { if (clickTaker && !drawingNow() && !pressDrew) clickTaker([e.lngLat.lng, e.lngLat.lat]); });
  map.on("click", findingPopup);
  map.on("mousemove", (e) => {
    if (W.draw && W.draw.getMode() !== "select") { if (overFinding) { overFinding = false; map.getCanvasContainer().classList.remove("over-finding"); } return; }
    // The pointer goes on the map's container as a class, not on the canvas: Terra Draw's select mode clears the
    // canvas's own cursor on every move, which wiped a pointer set there (Rob, 18 Dec). The canvas inherits it, and
    // a drawing mode's own cursor on the canvas still wins.
    const over = findingsAt(e.point).length > 0 || clusterAt(e.point) != null;
    if (over !== overFinding) { overFinding = over; map.getCanvasContainer().classList.toggle("over-finding", over); }
  });
  if (map.getStyle().glyphs) {
    const bold = boldFont(map.getStyle());
    const text = { "text-size": 12, "text-font": [bold], "text-offset": [0, 1.3], "text-anchor": "top", "text-optional": true };
    // A point's name sits beside its dot, on whichever side is free (under it first), so more names survive where points
    // crowd (Rob, 9 Dec: the middle of a busy map had the fewest names). A line's or an area's sits on it.
    const labelPaint = { "text-color": C.ink, "text-halo-color": C.white, "text-halo-width": 1.6 };
    map.addLayer({ id: "find-label-shape", type: "symbol", source: "find-labels", filter: ["!=", ["get", "at"], "point"], layout: { "text-font": [bold], "text-field": ["get", "label"], "text-size": 11, "text-anchor": "center", "text-optional": true }, paint: labelPaint });
    map.addLayer({ id: "find-label", type: "symbol", source: "find-labels", filter: ["==", ["get", "at"], "point"], layout: { "text-font": [bold], "text-field": ["get", "label"], "text-size": 11, "text-variable-anchor": ["top", "bottom", "left", "right"], "text-radial-offset": 1.1, "text-justify": "auto", "text-optional": true }, paint: labelPaint });
    map.addLayer({ id: "find-cluster-n", type: "symbol", source: "find-points", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": [bold], "text-size": 11, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": C.white } });
    map.addLayer({ id: "rings-label", type: "symbol", source: "rings", layout: { "symbol-placement": "line", "text-field": ["get", "label"], "text-size": 10, "text-font": [bold] }, paint: { "text-color": C.ink, "text-opacity": 0.6, "text-halo-color": C.white, "text-halo-width": 1.4 } });
    map.addLayer({ id: "sitefile-label", type: "symbol", source: "sitefile-labels", layout: { ...text, "text-field": ["get", "label"], "text-size": 11.5 }, paint: { "text-color": C.ink, "text-halo-color": C.white, "text-halo-width": 1.6 } });
    map.addLayer({ id: "cands-label", type: "symbol", source: "cands-labels", layout: { ...text, "text-field": ["get", "label"], "text-size": 11 }, paint: { "text-color": C.sea, "text-halo-color": C.white, "text-halo-width": 1.4 } });
    map.addLayer({ id: "aoi-label", type: "symbol", source: "aoi-labels", layout: { ...text, "text-field": ["get", "label"], "text-optional": false,
      // An area's name stands above it, clear of what was found inside; a point's or a line's hangs under its spot.
      "text-anchor": ["case", ["==", ["get", "at"], "top"], "bottom", "top"], "text-offset": ["case", ["==", ["get", "at"], "top"], ["literal", [0, -0.5]], ["literal", [0, 1.3]]] }, paint: { "text-color": C.ink, "text-halo-color": C.white, "text-halo-width": 1.6 } });
    siteStrength.for = null; paintSiteStrength();
  }

  const st = drawStyles();
  W.draw = new TerraDraw({
    adapter: new TerraDrawMapLibreGLAdapter({ map }),
    // Tobler's ids, not only UUIDs: a place made through MCP or the account store keeps its id here (F102).
    idStrategy: drawIdStrategy,
    modes: [
      new TerraDrawSelectMode({
        flags: Object.fromEntries(["point", "linestring", "polygon", "rectangle", "circle"].map((m) => [m, {
          feature: {
            draggable: true, rotateable: m !== "point", scaleable: m !== "point",
            coordinates: m === "point" ? undefined : m === "polygon" || m === "linestring"
              ? { midpoints: true, draggable: true, deletable: true }
              : { draggable: true, resizable: "center" },
          },
        }])),
        keyEvents: { deselect: "Escape", delete: "Delete", rotate: ["Shift"], scale: null },
        styles: st.select,
      }),
      new TerraDrawPointMode({ styles: st.point }),
      new TerraDrawLineStringMode({ styles: st.linestring }),
      new TerraDrawPolygonMode({ styles: st.polygon }),
      new TerraDrawRectangleMode({ styles: st.rectangle }),
      new TerraDrawCircleMode({ styles: st.circle }),
    ],
  });
  W.draw.start();
  W.draw.on("finish", onFinish);
  W.draw.on("change", (ids, type, ctx) => {
    if (pointerDown && type === "update" && ctx?.target === "geometry" && places.has(ids[0])) liveEdit = ids[0];
    // A change to a shape that isn't a place yet is the shape being drawn: only its own layer is redrawn.
    if (type !== "delete" && !ids.some((id) => places.has(id))) scheduleLive();
    else scheduleRefresh();
    // Deleted in the tool by the person (the Delete key on the shape being adjusted). A place leaving the tool
    // because it was parked isn't a deletion.
    if (type === "delete") ids.filter((id) => id === W.adjustingId || id === W.selectedId).forEach(onDeleted);
  });
  // A drag on the map: Terra Draw draws the shape as it moves. Our copy goes through MapLibre's worker and would trail
  // a frame or two behind as a "shadow", so it's left out until the pointer lifts, then redrawn where the shape landed.
  map.getCanvasContainer().addEventListener("pointerdown", () => { pointerDown = true; pressDrew = drawingNow(); }, { capture: true });
  const lift = () => { pointerDown = false; if (liveEdit) { liveEdit = null; scheduleRefresh(); } };
  window.addEventListener("pointerup", lift);
  window.addEventListener("pointercancel", lift);
  // A click on the map (not while drawing): the place under it shows its size, anywhere else none does, and the
  // analyst's dimension line goes. This is the only "hide": nothing to switch on or off (Rob, 3 Dec).
  map.on("click", (e) => {
    if (drawingClick() || Date.now() < heldUntil) return;
    const layers = ["aoi-fill", "aoi-red", "aoi-search", "aoi-pt"].filter((l) => map.getLayer(l));
    const pid = map.queryRenderedFeatures(e.point, { layers })[0]?.properties?.pid || null;
    clearLine();
    setMeasured(pid);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
    if (W.draw && W.draw.getMode() !== "select") return;
    clearMeasures();
  });
  W.draw.on("select", onSelect);
  W.draw.on("deselect", () => onSelect(null));
  setMode("select");
  window.__ws = { map, startView: () => startView, draw: W.draw, places, ref, host, runs, currentSite: () => currentSite()?.name ?? null, shownRun: () => W.shownRun, interim: () => W.interim, building: () => !!build, project: () => project, clickPlace: (id) => onSelect(id), pickOut, showHighlight, changed,
    fns: { readView, fitAroundSite, siteFloorZoom, fitPadding, showRun, chooseRun },
    summary: () => summaryNow(), // what the analyst reads about the project this turn (js/ws/chat.js), for the checks
    // A screen by its number, for checks and the console (the first held with that number; js/runkey.js keys by site too).
    runById: (id) => [...runs.values()].find((e) => e.record.tobler_run.id === id) }; // for testing in the browser console; fns for checks, which can't import this module from a bundled page (H16)
  restoreProject();
}

let refreshQueued = false;
let pointerDown = false, liveEdit = null; // the place being dragged on the map, if any
// A click that began while drawing belongs to the drawing. The click that finishes a shape puts the tool back to
// "select" before MapLibre hears the same click, so asking the mode alone let it through to whatever lay under the new
// shape: a site drawn inside Edinburgh lost the focus to Edinburgh (F125, 23 Dec). Every click handler on the map asks
// drawingClick, never the mode.
let pressDrew = false;
const drawingNow = () => !!W.draw && W.draw.getMode() !== "select";
const drawingClick = () => drawingNow() || pressDrew || !!clickTaker;
// A click on the map given to one asker (the figure panel, for the site's line) instead of to what lies under it. null gives clicks back.
let clickTaker = null;
export function takeClicks(fn) { clickTaker = fn; map?.getCanvasContainer().classList.toggle("taking-clicks", !!fn); }
let liveQueued = false, heldFor = null; // heldFor: the place whose drag the places' layer is already drawn without
// The shape being drawn (not a place yet), on its own layer. Cheap: one small shape, whatever the project holds.
function paintLive(snapshot) {
  const feats = snapshot.filter((f) => !places.has(f.id) && !isGuide(f)).map((f) => ({ type: "Feature", geometry: f.geometry, properties: {} }));
  // Its size as it grows, and the size of a place being adjusted as it changes: one shape each, so cheap per frame.
  const circle = W.draw?.getMode() === "circle";
  const adjusting = W.adjustingId && snapshot.find((f) => f.id === W.adjustingId), whole = adjusting && wholeShape(places.get(adjusting.id), adjusting.geometry);
  // The tool draws only the outline, so what's cut out is drawn here while it's dragged, going with it or staying put.
  const cut = adjusting?.id === liveEdit && whole?.type?.endsWith("Polygon") ? G.toTool(whole).holes.map((r) => ({ type: "Feature", geometry: { type: "LineString", coordinates: r }, properties: {} })) : [];
  map.getSource("aoi-live")?.setData(turf.featureCollection([...feats, ...cut]));
  paintTags("live", [...feats.map((f) => sizeTag(f.geometry, { circle })), whole && sizeTag(whole)].filter(Boolean));
}

// ---- measures (3 Dec) ----------------------------------------------------------------
// live: the shape being drawn or adjusted; tool: the analyst's dimension line. A place at rest shows its size under
// its name (scheduleRefresh) while it's W.measureId: the one just drawn, or last clicked on the map.
// The words are page elements pinned to the map (MapLibre markers), not a symbol layer (3 Dec, evening): a layer's
// labels are laid out in MapLibre's worker and trail the pointer by a frame or two, which on a line, with the label at
// the pointer, read as lag (Rob). A marker moves in the same frame, and needs none of the basemap's fonts.
const tags = { live: [], tool: [] };
function sizeTag(geometry, opt) {
  const m = shapeMeasure(geometry, opt), at = m && labelAt(geometry);
  return at ? { at, text: measureText(m) } : null;
}
// Reuses the markers already on the map; only what changed is touched.
function paintTags(kind, list) {
  if (!map) return;
  const have = tags[kind];
  while (have.length > list.length) have.pop().remove();
  list.forEach((t, i) => {
    let mk = have[i];
    if (!mk) {
      const el = document.createElement("div");
      el.className = `measure-tag ${kind}`;
      mk = have[i] = new maplibregl.Marker({ element: el, anchor: kind === "tool" ? "bottom" : "center", offset: kind === "tool" ? [0, -6] : [0, 0] }).setLngLat(t.at).addTo(map);
    }
    if (mk.getElement().textContent !== t.text) mk.getElement().textContent = t.text;
    const p = mk.getLngLat();
    if (p.lng !== t.at[0] || p.lat !== t.at[1]) mk.setLngLat(t.at);
  });
}
const lineFeats = { list: [] };
function paintMeasures() { map?.getSource("measure")?.setData(turf.featureCollection(lineFeats.list)); }
function clearLine() { lineFeats.list = []; paintTags("tool", []); paintMeasures(); }
// Which place shows its size at rest (null: none).
// hold: set as a shape is finished; the same click reaches the map a moment later and mustn't clear it.
let heldUntil = 0;
export function setMeasured(id, { hold = false } = {}) {
  if (hold) heldUntil = Date.now() + 400;
  const was = W.measureId;
  W.measureId = id && places.has(id) ? id : null;
  if (W.measureId !== was) scheduleRefresh();
}
export function clearMeasures() { clearLine(); setMeasured(null); }
// The analyst's measure (js/placetools.js measure): a line between the two nearest points, labelled with its length.
// Replaces any earlier one; gone with the next click on the map. ends: [[lon, lat], [lon, lat]].
export function showMeasureLine(ends, label) {
  if (!map) return false;
  if (!ends) { clearLine(); return true; }
  const line = { type: "LineString", coordinates: ends };
  lineFeats.list = [
    { type: "Feature", geometry: line, properties: { kind: "dim" } },
    ...ends.map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { kind: "end" } })),
  ];
  paintMeasures();
  paintTags("tool", [{ at: labelAt(line), text: label }]);
  return true;
}
function scheduleLive() {
  if (liveQueued || refreshQueued || !W.draw) return;
  liveQueued = true;
  requestAnimationFrame(() => { liveQueued = false; if (W.draw) paintLive(W.draw.getSnapshot()); });
}
// The places on the map, and the tree of sites: redrawn when a place is made, changed, renamed or removed, never on
// a pointer move. While one place is dragged it's left out (Terra Draw draws it), and the others are sent once, not
// on every frame of the drag.
export function scheduleRefresh() {
  if (refreshQueued || !W.draw) return;
  refreshQueued = true;
  // A tab in the background draws no frames, so what follows would wait until it's looked at again. What changed is still
  // saved now: the analyst can rename or reshape a site while the person is in another tab (F160).
  if (document.hidden) changed("places");
  requestAnimationFrame(() => {
    refreshQueued = false;
    // The tool holds only the shape being drawn or adjusted, so its snapshot is small.
    const snapshot = W.draw.getSnapshot();
    paintLive(snapshot);
    if (liveEdit && heldFor === liveEdit) return;
    heldFor = liveEdit;
    const inTool = new Map(snapshot.filter((f) => places.has(f.id)).map((f) => [f.id, f]));
    // Every place from its own geometry; the one being adjusted from the tool, where its edits happen.
    const feats = [...places.values()].filter((p) => p.id !== liveEdit).map((p) => {
      const g = inTool.has(p.id) ? wholeShape(p, inTool.get(p.id).geometry) : p.feature.geometry;
      const role = placeRole(p.origin || {}, p.feature?.geometry || g).role;
      // The place last drawn or clicked shows its size under its name (not while adjusted: the live label has it).
      const size = p.id === W.measureId && p.id !== W.adjustingId ? measureText(shapeMeasure(p.feature.geometry)) : "";
      return { type: "Feature", geometry: g, properties: { pid: p.id, label: `${p.name}${role === "search_area" ? " · search area" : ""}${p.status === "proposed" ? " (proposed)" : ""}${size ? `\n${size}` : ""}`, status: p.status || "", role } };
    });
    map.getSource("aoi")?.setData(turf.featureCollection(feats));
    map.getSource("aoi-labels")?.setData(turf.featureCollection(feats.map(siteNameAt).filter(Boolean)));
    // A place was made, changed, renamed or removed: the site header follows, and the save (ws/state.js). Once per
    // refresh, and a drag gets here only as it starts and when the pointer lifts (the return above), never per move.
    changed("places");
  });
}
// Which site is current shows on the map (Rob, 1 Jan, U28): the others keep their outlines and names, quieter. A step of the
// repaint ("sites"); it only touches the map when the current site changed.
const siteStrength = { for: null };
export function paintSiteStrength() {
  if (!map?.getLayer?.("aoi-pt")) return;
  const pid = currentSite()?.id ?? "";
  if (siteStrength.for === pid) return;
  siteStrength.for = pid;
  const other = pid ? ["!=", ["get", "pid"], pid] : false, proposed = ["==", ["get", "status"], "proposed"], search = ["==", ["get", "role"], "search_area"];
  const by = (quiet, ...rest) => (pid ? ["case", other, quiet, ...rest] : rest.length > 1 ? ["case", ...rest] : rest[0]);
  map.setPaintProperty("aoi-fill", "fill-opacity", by(0.03, search, 0.03, proposed, 0.04, 0.07));
  map.setPaintProperty("aoi-halo", "line-opacity", by(0.25, proposed, 0.45, 0.85));
  map.setPaintProperty("aoi-white", "line-opacity", by(0.7, 1));
  map.setPaintProperty("aoi-red", "line-opacity", by(0.45, proposed, 0.6, 1));
  map.setPaintProperty("aoi-search-halo", "line-opacity", by(0.5, 0.85));
  map.setPaintProperty("aoi-search", "line-opacity", by(0.45, proposed, 0.7, 1));
  map.setPaintProperty("aoi-pt", "circle-opacity", by(0.5, 1));
  map.setPaintProperty("aoi-pt", "circle-stroke-opacity", by(0.7, 1));
  if (!map.getLayer("aoi-label")) return;
  map.setPaintProperty("aoi-label", "text-color", by("#536a75", C.ink));
  map.setLayoutProperty("aoi-label", "symbol-sort-key", by(1, 0)); // where names crowd, the current site's stays
}
// Where a place's name goes: its own point, a line's middle, over an area's top; for other layers, an area's inside (labelAt). Kept per geometry object, so
// a refresh doesn't search a big outline again unless it changed.
const nameSpots = new WeakMap();
function nameAt(f) {
  const g = f.geometry;
  if (!g) return null;
  let at = g.type === "Point" ? g.coordinates : nameSpots.get(g);
  if (!at) { at = labelAt(g) || turf.centroid(f).geometry.coordinates; nameSpots.set(g, at); }
  return { type: "Feature", geometry: { type: "Point", coordinates: at }, properties: f.properties };
}
const topSpots = new WeakMap();
function siteNameAt(f) {
  const g = f.geometry;
  if (!/Polygon/.test(g?.type || "")) return nameAt(f);
  let at = topSpots.get(g);
  if (!at) {
    let w = Infinity, e = -Infinity, n = -Infinity;
    for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) for (const [x, y] of poly[0] || []) { if (x < w) w = x; if (x > e) e = x; if (y > n) n = y; }
    if (!Number.isFinite(n)) return null;
    at = [(w + e) / 2, n]; topSpots.set(g, at);
  }
  return { type: "Feature", geometry: { type: "Point", coordinates: at }, properties: { ...f.properties, at: "top" } };
}
const isGuide = (f) => ["selectionPoint", "midPoint", "closingPoint", "snappingPoint", "coordinatePoint"].some((k) => f.properties?.[k]);

export function showCandidates(list) {
  const feats = list.map((c) => ({ type: "Feature", geometry: c.geometry, properties: { label: c.name || c.type || "" } }));
  map.getSource("cands")?.setData(turf.featureCollection(feats));
  map.getSource("cands-labels")?.setData(turf.featureCollection(feats.map(nameAt).filter(Boolean)));
  settleArrivals();
}

// ---- finding a place (13 Dec) ------------------------------------------------------------------------------------
// While a place is searched for, nothing moves on the map as a whole (Rob, 13 Dec ~10:35: an effect at the middle
// of the screen fails in too many cases; the wait is said in the chat's activity line). Each candidate drops in as
// a ring where it is, as its source answers; the analyst's pick then becomes the site's dot and ring, which a run's
// pulse grows from. Display only: what's shown here is never read back.
const calm = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
// Candidates as they arrive, one ring each, keyed by where they are so a feature found under two spellings drops once.
const arrivals = new Map();
export function showArrivals(list) {
  if (!map) return;
  for (const c of list) {
    const at = c.lonlat || (c.geometry?.type === "Point" ? c.geometry.coordinates : c.geometry && labelAt(c.geometry));
    if (!at) continue;
    const key = at.map((v) => (+v).toFixed(4)).join(",");
    if (arrivals.has(key)) continue;
    const el = document.createElement("div");
    el.className = `cand-drop${calm() ? " still" : ""}`;
    el.title = c.name || c.type || "";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = "<i></i>";
    arrivals.set(key, new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(at).addTo(map));
  }
}
// Type-ahead suggestions (13 Dec): a faint ring each where it is; the one in focus on the chips is ringed in ink.
const suggestRings = [];
export function showSuggestions(list, active = -1) {
  if (!map) return;
  while (suggestRings.length > list.length) suggestRings.pop().remove();
  list.forEach((s, i) => {
    let mk = suggestRings[i];
    if (!mk) {
      const el = document.createElement("div");
      el.className = "suggest-ring";
      el.setAttribute("aria-hidden", "true");
      mk = suggestRings[i] = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(s.lonlat).addTo(map);
    }
    mk.setLngLat(s.lonlat);
    mk.getElement().classList.toggle("on", i === active);
  });
}
// Whether a point is in the part of the map you can see.
export function inView(lonlat) {
  if (!map) return false;
  const b = map.getBounds();
  return lonlat[0] >= b.getWest() && lonlat[0] <= b.getEast() && lonlat[1] >= b.getSouth() && lonlat[1] <= b.getNorth();
}
export function viewCentre() { if (!map) return null; const c = map.getCenter(); return { lonlat: [c.lng, c.lat], zoom: map.getZoom() }; }
// The full list is in (or a new turn has begun): the drops fade into the quiet candidate markers underneath.
function settleArrivals() {
  for (const mk of arrivals.values()) { const el = mk.getElement(); el.classList.add("settled"); setTimeout(() => mk.remove(), 450); }
  arrivals.clear();
}

// Findings stay until cleared, one entry per feature id, drawn by topic; the analyst can bring them into view with
// show_on_map. The legend (#key) lists the topics with counts and lets the person switch each off. A finding's
// "theme" property holds its topic id, normalised as it comes in (older records carry the six IFC-based themes).
const findings = new Map();
const hiddenThemes = new Set();
let ringsAround = null;
// A run's evidence is fetched out to its widest band once; the run card's slider sets how far is shown.
// Where a line's name is put: beside the site of the run shown, so a river is named where it passes, not at its middle.
function labelNear() {
  const site = shownEntry()?.record.features.find((f) => f.properties.role === "site");
  try { return site ? turf.centroid(site).geometry.coordinates : null; } catch { return null; }
}
// A screen's findings arriving for the first time are built up, not dropped on the map at once (Rob, 9 Dec): ring by
// ring outwards from the site, each distance ring appearing with what lies inside it, then the names. It shows what
// was found in the order a reader looks, near first; the checks have all been read by then, and the card beside it
// says so. Someone who has asked their system for less motion gets it all at once.
const BUILD_MS = 550;
const BUILD_STAGES = 5; // the outermost rings of the run's ladder; everything nearer comes with the first
let build = null; // { kms: the rings to step through, i: the one reached, timer, onStage }
function stopBuild() { if (build) { clearTimeout(build.timer); build = null; } }
// onStage({ km }) as each ring is reached, then onStage({ done: true }).
function buildUp(record, onStage = () => {}) {
  stopBuild();
  const kms = ringsFor(record.tobler_run).slice(-BUILD_STAGES);
  if (kms.length < 2 || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { drawFindings(); onStage({ done: true }); return; }
  build = { kms, i: 0, timer: null };
  const paint = () => { drawFindings(); paintMask(); };
  const next = () => {
    if (!build) return;
    build.i++;
    const done = build.i >= build.kms.length;
    if (done) build = null;
    paint();
    onStage(done ? { done: true } : { km: build.kms[build.i] });
    if (build) build.timer = setTimeout(next, BUILD_MS);
  };
  paint();
  onStage({ km: kms[0] });
  build.timer = setTimeout(next, BUILD_MS);
}
// Grouping points (display only). Up to CLUSTER_MAX_ZOOM (about a few streets across) points within CLUSTER_PX of each
// other gather, three or more at a time; beyond it every point is its own dot.
const CLUSTER_PX = 44, CLUSTER_MAX_ZOOM = 13, CLUSTER_MIN = 3;
let hlIds = new Set(); // findings picked out on the "hl" layer: never inside a group
// A point that may gather: not one a flag cites, a named one, a candidate, one picked out or in focus.
function isLoosePoint(f) {
  const p = f.properties;
  return f.geometry?.type === "Point" && p.flag_rank == null && !p.label_on && !p.candidate && !hlIds.has(p.id) && !focus?.has(p.id);
}
function clusterAt(point) {
  if (!map.getLayer("find-cluster")) return null;
  const box = [[point.x - TAP_PX, point.y - TAP_PX], [point.x + TAP_PX, point.y + TAP_PX]];
  return map.queryRenderedFeatures(box, { layers: ["find-cluster"] })[0] ?? null;
}
async function openCluster(e) {
  const c = e.features?.[0];
  if (!c) return;
  try {
    const zoom = await map.getSource("find-points").getClusterExpansionZoom(c.properties.cluster_id);
    moveMap().easeTo({ center: c.geometry.coordinates, zoom: Math.min(zoom, CLUSTER_MAX_ZOOM + 1) });
  } catch { moveMap().easeTo({ center: c.geometry.coordinates, zoom: map.getZoom() + 2 }); }
}
// The "hl" layer, with what it holds kept out of any group.
function setHl(feats) {
  map.getSource("hl")?.setData(turf.featureCollection(feats));
  const ids = new Set(feats.map((f) => f.properties?.id).filter((x) => x != null));
  const changed = ids.size !== hlIds.size || [...ids].some((x) => !hlIds.has(x));
  hlIds = ids;
  if (changed) regroup();
}
const inBuild = (f) => !build || (f.properties.surrounds ? false : (f.properties.distance_km ?? 0) <= build.kms[build.i] + 1e-9);
// The land itself (radon, farmland grade, peat: site_only, from the check's map setting) isn't drawn unless it's picked
// out or in focus (Rob, 9 Dec: the radon grid and farmland grades buried everything else); the card answers it.
const pinned = (f) => hlIds.has(f.properties.id) || !!focus?.has(f.properties.id);
const onMap = (f) => !f.properties.site_only || pinned(f);
const shownNow = () => [...findings.values()].filter((f) => onMap(f) && !hiddenThemes.has(f.properties.theme) && !(f.properties.run && f.properties.distance_km > W.findingLimit + 1e-9));
// The findings on their two sources: points that may gather on "find-points", everything else on "findings".
function setFindingData(feats) {
  const loose = [], held = [];
  for (const f of feats) (isLoosePoint(f) ? loose : held).push(f);
  map.getSource("findings")?.setData(turf.featureCollection(held));
  map.getSource("find-points")?.setData(turf.featureCollection(loose.map((f) => ({ ...f, properties: { ...f.properties, ti: TOPIC_IDS.indexOf(f.properties.theme) } }))));
}
// Which points may gather changed (a highlight, a focus): only the two sources again, not the names or the key.
function regroup() { if (map) { const all = shownNow(); setFindingData(build ? all.filter(inBuild) : all); } }
export function drawFindings() {
  const all = shownNow();
  const feats = build ? all.filter(inBuild) : all;
  chooseLabels(all);
  setFindingData(feats);
  // The names come last, once everything they belong to is drawn.
  map.getSource("find-labels")?.setData(turf.featureCollection(build ? [] : labelPoints(all, { near: labelNear() })));
  setCredits(mapCredits([...new Map(feats.map((f) => [f.properties.dataset || f.properties.publisher, f.properties])).values()]
    .map((p) => ({ dataset: p.dataset, publisher: p.publisher, licence: p.licence }))));
  drawKey();
}
export function addFindings(list, meta = {}) {
  const theme = topicOf(meta.theme || themeFor({}));
  for (const c of list) {
    findings.set(c.id, { type: "Feature", geometry: c.geometry, properties: {
      id: c.id, label: c.name || c.type || "", type: c.type || "", ...(c.unnamed || !c.name ? { named: false } : {}), theme, band: bandOf(c.distance_km), distance_km: c.distance_km ?? null, ...(c.around_site ? {} : relationPart(c)),
      area_km2: c.area_km2 ?? null, ...(meta.candidates ? { candidate: true } : {}), dataset: meta.dataset || "", publisher: meta.publisher || c.source?.publisher || "",
      licence: meta.licence || c.source?.licence || "",
    } });
  }
  // No distance rings for a search: rings are a run's bands, drawn from its card (Rob, 25 Nov: a search for the solar
  // farm near Castle Acre drew 1/5/20 km rings there before any site was confirmed, and they read as a screen).
  drawFindings();
}
let ringsArgs = null; // to redraw the rings when the units change
async function drawRings(place, kms = null) {
  ringsArgs = [place, kms];
  const key = JSON.stringify(place.geometry).slice(0, 200) + (kms || []).join(",") + U.getUnits();
  if (ringsAround === key) return;
  ringsAround = key;
  let offshore = false;
  if (!kms) { try { offshore = !!(await R.describe(ref, place)).offshore; } catch { /* reference not loaded */ } }
  const far = kms || ringDistances(offshore);
  await readyRings(place, far, { steps: 32 });
  if (ringsAround !== key) return; // another site's, other distances or none were asked for meanwhile
  const rings = far.map((km) => {
    const b = siteRing(place, km, { steps: 32 });
    const line = turf.polygonToLine(b);
    const f = line.type === "FeatureCollection" ? line.features[0] : line;
    f.properties = { label: U.ringText(km) };
    return f;
  });
  map.getSource("rings")?.setData(turf.featureCollection(rings));
}
// The places a search turned up are on the map only while one is being chosen (Rob, 9 Dec: with the site made, eight
// other candidates stayed on the map as "Context"). What a "what's near here" search found stays until it's cleared.
export function clearCandidateFindings() {
  let any = false;
  for (const [id, f] of findings) if (f.properties.candidate) { findings.delete(id); any = true; }
  if (any) drawFindings();
}
export function clearFindings() {
  asked++; // one still being opened isn't put on the map after this
  stopBuild();
  pickOut(null); hideSteps(); popup?.remove();
  findings.clear(); hiddenThemes.clear(); ringsAround = null; W.findingLimit = Infinity;
  // The tabs aren't painted here: the repaint setShownRun asks for does it, at the end of the task. A view left open
  // with nothing to show closes with a note (ws/tabs.js), and that note is about the page as the task left it: when
  // a site is closed it comes after "Closed <site>…" and doesn't name the site that has just gone (Rob, 22 Dec).
  setShownRun(null); paintMask();
  map.getSource("hl")?.setData(turf.featureCollection([])); hlIds = new Set();
  map.getSource("rings")?.setData(turf.featureCollection([]));
  drawFindings();
}
// A new site is made while another site's analysis is on the map: that analysis's findings, rings and place in the key leave
// (U26; Rob, by card, 27 Dec: the map and its key are about the site being worked on), and come back when its site is chosen
// again (bringBack, from focusPlace, which also calls this for a site with no analysis). Nothing is deleted, and what a search in the conversation found stays. Not while an
// analysis is running: its findings are still arriving, and it puts itself on the map when it lands.
const aside = new Map(); // a site's id → the key of its analysis that was on the map
export function putAside(p) {
  const e = shownEntry(), old = e?.record.tobler_run.place_id;
  if (!p || !e || W.interim || old == null || old === p.id) return;
  aside.set(old, W.shownRun);
  stopBuild(); pickOut(null); hideSteps(); popup?.remove();
  for (const [id, f] of findings) if (f.properties.run) findings.delete(id);
  ringsAround = null; W.findingLimit = Infinity;
  setShownRun(null); paintMask();
  setHl([]);
  for (const src of ["rings", "budget"]) map.getSource(src)?.setData(turf.featureCollection([]));
  drawFindings();
}
/** A site is chosen, however it was: the map follows it (U28, 1 Jan). Its analysis comes back, the one it had on the map or its
 *  newest; with none of its own, another site's findings leave (a tap left them there, under the new site's name). */
export function bringBack(p) {
  const now = shownEntry(), other = now?.record.tobler_run.place_id;
  if (W.interim) return;
  if (other === p.id) { aside.delete(p.id); return; }
  const mine = runs.get(aside.get(p.id)), e = mine?.card ? mine : [...runs.values()].filter((x) => x.card && !x.held && x.record.tobler_run.place_id === p.id).at(-1);
  if (!e) { putAside(p); return; }
  if (other != null) aside.set(other, W.shownRun);
  showRunOnMap(e.record, { fit: false, keepFocus: true, keepFound: true });
}
export function showFindings(ids) {
  const feats = ids?.length ? ids.map((id) => findings.get(String(id).toUpperCase())).filter(Boolean) : [...findings.values()];
  // Ids that aren't findings (a place search's candidates, C16) are handed back for the caller to show its own way.
  const missing = (ids || []).filter((id) => !findings.has(String(id).toUpperCase()));
  if (!feats.length) return { shown: 0, ...(missing.length ? { missing } : {}) };
  feats.forEach((f) => hiddenThemes.delete(f.properties.theme));
  drawFindings();
  const focus = places.get(W.selectedId) || [...places.values()].at(-1);
  const all = turf.featureCollection([...feats, ...(focus ? [focus.feature] : [])]);
  if (focus) fitAroundSite(turf.bbox(all), focus.feature, { maxZoom: 14 });
  else moveMap().fitBounds(turf.bbox(all), { padding: fitPadding(), maxZoom: 14 });
  return { shown: feats.length, on_map: findings.size, ...(missing.length ? { missing } : {}) };
}
// The map key: one row per topic on the map, with a count and a switch; doubles as the list of what's shown.
let keyOpen = null;
const bringTopicIntoView = (k) => bringIntoView(shownNow().filter((f) => f.properties.theme === k && !f.properties.site_only && !f.properties.surrounds && !(+f.properties.area_km2 > BIG_AREA_KM2)));
function drawKey() {
  const key = $("key");
  if (!key) return;
  const counts = new Map();
  for (const f of findings.values()) if (!f.properties.site_only) counts.set(f.properties.theme, (counts.get(f.properties.theme) || 0) + 1);
  key.hidden = !counts.size;
  if (!counts.size) return;
  const list = key.querySelector("ul");
  list.replaceChildren(...Object.entries(TOPICS).filter(([k]) => counts.has(k)).map(([k, t]) => {
    const li = document.createElement("li");
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox"; box.checked = !hiddenThemes.has(k);
    box.addEventListener("change", () => { 
      box.checked ? hiddenThemes.delete(k) : hiddenThemes.add(k); drawFindings();
      if (box.checked) bringTopicIntoView(k); // switched on, it's brought into view as when it's opened (U22, 22 Dec)
    });
    const sw = document.createElement("span"); sw.className = "swatch"; sw.style.background = t.colour;
    label.append(box, sw);
    // The topic's name opens its findings by distance from the site, nearest first (24 Nov).
    const name = el("button", null, "key-name");
    name.type = "button";
    name.append(document.createTextNode(`${t.label} `), Object.assign(document.createElement("span"), { className: "count", textContent: counts.get(k) }));
    name.setAttribute("aria-expanded", String(keyOpen === k));
    name.addEventListener("click", () => {
      keyOpen = keyOpen === k ? null : k; if (W.focusOwner?.closest("#key")) pickOut(null); drawKey();
      // Opening a topic whose findings are drawn behind the panel (or the sheet, or the tab strip) pans them into view;
      // ones already in view leave the map still (Rob, 19 Dec ~09:39). Wide areas the site lies within are left out.
      if (keyOpen === k) bringTopicIntoView(k);
    });
    li.append(label, name);
    if (keyOpen === k) {
      const items = [...findings.values()].filter((f) => f.properties.theme === k && !f.properties.site_only)
        .sort((a, b) => (a.properties.surrounds ? 1e9 : a.properties.distance_km ?? 1e9) - (b.properties.surrounds ? 1e9 : b.properties.distance_km ?? 1e9))
        .map((f) => ({ id: f.properties.id, name: f.properties.label, distance_km: f.properties.distance_km, around: !!f.properties.surrounds, dataset: f.properties.dataset, ...(f.properties.queries ? { queries: f.properties.queries } : {}),
          // By entity (the entity, step 6: the key folded every unnamed "Stream" from one answer into "N parts"); a line's ways
          // are pieces of it, not parts.
          ...(f.properties.entities ? { entities: f.properties.entities } : {}), ...(/LineString/.test(f.geometry?.type || "") ? { line: true } : {}), ...relationPart(f.properties) }));
      li.append(featureList(items, { record: shownEntry()?.record || null, label: t.label }));
    }
    return li;
  }));
}

// Tap a finding: its name, theme, distance and source, and which checks counted it. Where several are under the tap,
// one popup steps through them: points first, then lines and outlines, then areas from the smallest (Rob, 8 Dec: the
// wind farms near East Calder were areas, and only a tap exactly on an outline opened anything).
let popup = null;
let overFinding = false;
const TAP_PX = 5; // how near a point or a line a tap counts as on it
function findingsAt(point) {
  if (!map.getLayer("find-pt")) return [];
  const box = [[point.x - TAP_PX, point.y - TAP_PX], [point.x + TAP_PX, point.y + TAP_PX]];
  const near = map.queryRenderedFeatures(box, { layers: ["find-pt", "find-pt-loose", "find-line"] });
  const inside = map.queryRenderedFeatures(point, { layers: ["find-fill"] }).filter((f) => !(+f.properties.area_km2 > BIG_AREA_KM2));
  const seen = new Map();
  for (const f of [...near, ...inside]) {
    const id = f.properties.id;
    if (id == null || seen.has(id)) continue;
    const full = findings.get(id);
    if (full) seen.set(id, full);
  }
  return [...seen.values()].sort((a, b) => tapRank(a) - tapRank(b) || (+a.properties.area_km2 || 0) - (+b.properties.area_km2 || 0));
}
const tapRank = (f) => { const t = f.geometry?.type || ""; return /Point/.test(t) ? 0 : /Line/.test(t) ? 1 : 2; };
function findingPopup(e) {
  if (drawingClick()) return;
  if (clusterAt(e.point) != null) return; // the group's own click zooms in
  const list = findingsAt(e.point);
  if (!list.length) return;
  openPopup(list.map((f) => f.properties), e.lngLat);
}
// props: one finding's properties, or a list of them (several under one tap), shown one at a time.
function openPopup(props, lngLat) {
  const list = Array.isArray(props) ? props : [props];
  let at = 0;
  const box = document.createElement("div");
  box.className = "finding-pop";
  const show = () => {
    box.replaceChildren(...popupBody(list[at]));
    if (list.length > 1) {
      const nav = el("div", null, "pop-nav");
      const prev = el("button", "‹", "pop-step"), next = el("button", "›", "pop-step");
      prev.type = next.type = "button";
      prev.setAttribute("aria-label", "Previous feature here");
      next.setAttribute("aria-label", "Next feature here");
      prev.onclick = () => { at = (at - 1 + list.length) % list.length; show(); };
      next.onclick = () => { at = (at + 1) % list.length; show(); };
      nav.append(prev, el("span", `${at + 1} of ${list.length} here`, "pop-count"), next);
      box.append(nav);
    }
  };
  show();
  popup?.remove();
  popup = new maplibregl.Popup({ closeButton: true, maxWidth: "280px" }).setLngLat(lngLat).setDOMContent(box).addTo(map);
}
function popupBody(p) {
  // The heading carries the topic's swatch, the same square as the map key and the run card's flags (Rob, 18 Dec).
  const name = document.createElement("b");
  const sw = el("span", null, "swatch"); sw.style.background = topicInfo(p.theme).colour; sw.setAttribute("aria-hidden", "true");
  name.append(sw, document.createTextNode(p.label || "Unnamed feature"));
  const what = document.createElement("span");
  const km = p.surrounds ? "around the site (a wide area it lies within) · " : p.in_search_area ? `${whereText(p)} · ` : p.distance_km == null || p.distance_km === "null" ? "" : whereWords({ ...p, distance_km: +p.distance_km }, U.dist) ? `${whereWords({ ...p, distance_km: +p.distance_km }, U.dist)} · ` : isOnSite({ distance_km: +p.distance_km }) ? "on site · " : `${U.dist(+p.distance_km)} from the site · `;
  // The publisher only when the layer's title doesn't already name it ("... (JNCC)").
  const pub = p.publisher && !/\([^)]*\)\s*$/.test(p.dataset || "") && !String(p.dataset || "").includes(p.publisher) ? ` (${p.publisher})` : "";
  what.textContent = `${topicInfo(p.theme).label} · ${km}${p.dataset}${pub}`;
  const out = [name, what];
  // Which of the run's checks counted it: the way back from the map to the card.
  // The run and the feature, from their own properties (js/runkey.js: the key is never parsed).
  const fid = p.fid ?? null;
  const counted = fid && p.run ? (runs.get(p.run)?.record.tobler_run.checks || []).filter((c) => c.features?.some((x) => x.fid === fid)).map((c) => c.label) : [];
  if (counted.length) out.push(el("span", `Counted in: ${counted.join("; ")}`, "counted"));
  if (p.added === true || p.added === "true") out.push(el("span", "Added after the analysis; not part of its AI review", "counted"));
  return out;
}

// A list of features by distance from the site (a check's, or one row of the map key's), the nearest ten first, with
// "Show all" and a way to put them all on the map. Tapping a row flies the map to it and opens its popup. items:
// { id (a findings id, when it's on the map), name, distance_km, around, coverage, detail, publisher | dataset }.
const LIST_FIRST = 10;
// The source as a row shows it: the layer's title without the publisher in brackets (the popup has the publisher).
const layerTitle = (f) => String(f.dataset || f.publisher || "").replace(/\s*\([^()]*\)\s*$/, "").trim();
// Rows with the same name from the same layer are one feature in parts (two outlines of Castledike Wood): one row,
// at its nearest part, saying how many (Rob, 24 Nov). Nearest first, as given. Since the entity, step 4, "the same
// layer" is the same answer (a map key row's query ids), never the layer's title; a check's own list is already one row
// per entity, so a row with an entity id stands alone (two septic tanks with one activity name are two, not "2 parts").
// A row with neither (a class or boundary list, the conversation's own finds) groups by name and layer name as before.
export function groupParts(items) {
  const rows = [];
  for (const f of items) {
    // The rule is js/joins.js's (Fable: a key on the whole list of queries split a feature the analyst had asked for again).
    const g = f.name ? rows.find((r) => sameFeatureInParts(r, f, layerTitle)) : null;
    if (g) { g.parts++; if (f.id) g.ids.push(f.id); if (!g.id && f.id) g.id = f.id; continue; }
    rows.push({ ...f, parts: 1, ids: f.id ? [f.id] : [] });
  }
  return rows;
}
// all: whether it ends with "Show these on the map" (a finding's own rows are outlined already). step: on a phone, a tapped
// row can be followed by the next from a strip over the map; the words that say which list it's stepping through.
export function featureList(rawItems, { record = null, label = "", all: withAll = true, step = "" } = {}) {
  const box = el("div", null, "feat-list");
  const items = groupParts(rawItems);
  // One layer for the whole list: name it once above the rows instead of on each.
  const layers = [...new Set(items.map(layerTitle).filter(Boolean))];
  const one = layers.length === 1 ? (rawItems.find((f) => f.dataset || f.publisher)?.dataset || rawItems.find((f) => f.publisher)?.publisher) : null;
  const ol = el("ol");
  const rowOf = new Map();
  // The row the map is on is lit, here and when the strip moves on.
  const go = (i) => {
    for (const [f, b] of rowOf) if (f === items[i]) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    const strip = step && showSteps(items, i, { record, step, go });
    flyToFinding(items[i].id, record, { pop: !strip });
  };
  const row = (f) => {
    const li = el("li");
    const b = el("button", null, "feat");
    b.type = "button";
    // Short words for a narrow list (Rob, 27 Nov: the key was too wordy); the card's check lines keep the long form.
    const where = f.where ?? (f.around ? "around the site" : f.coverage ? `${U.shareWords(f.coverage)} of the site` : f.distance_km == null ? "" : whereWords(f, U.dist) || (isOnSite(f) ? "on site" : U.dist(f.distance_km)))
      .replace("next to the site (touching its edge)", "touching the site");
    const layer = layerTitle(f);
    // A feature named only by its layer (unnamed flood areas carry the layer's title) when the list already says
    // "From <layer>" above: no name on the row, or it says the layer twice.
    const sameAsLayer = one && f.name && f.name.replace(/\s*\([^()]*\)\s*$/, "").trim().toLowerCase() === layer.toLowerCase();
    const name = sameAsLayer && where ? "" : f.name || "Unnamed";
    // The layer goes on the row only when the list mixes layers, and not when it's the feature's name already.
    const meta = [f.detail, f.parts > 1 && !f.line ? `${f.parts} parts` : "", !one && layer && layer.toLowerCase() !== (f.name || "").toLowerCase() ? layer : ""].filter(Boolean).join(" · ");
    const head = el("span", null, "feat-head");
    head.append(...(where ? [el("strong", where, "feat-dist")] : []), ...(name ? [el("span", name, "feat-name")] : []));
    b.append(head, ...(meta ? [el("span", meta, "feat-meta")] : []));
    if (!f.id) { b.disabled = true; b.title = "Not on the map in this view"; }
    if (where.length > 16) b.classList.add("long-where");
    f.said = where; // for the strip, which names a row the way the list does
    b.addEventListener("click", (e) => { e.stopPropagation(); go(items.indexOf(f)); });
    rowOf.set(f, b);
    li.append(b);
    return li;
  };
  let all = false;
  const paint = () => {
    ol.replaceChildren(...(all ? items : items.slice(0, LIST_FIRST)).map(row));
    more.hidden = all || items.length <= LIST_FIRST;
  };
  const more = el("button", `Show all ${items.length}`, "feat-more");
  more.type = "button";
  more.addEventListener("click", (e) => { e.stopPropagation(); all = true; paint(); });
  const onMap = el("button", "Show these on the map", "feat-map");
  onMap.type = "button";
  onMap.addEventListener("click", (e) => {
    e.stopPropagation();
    if (focus && W.focusOwner === box) { pickOut(null); return; }
    const ids = [...new Set(items.flatMap((f) => f.ids || [f.id]).filter(Boolean))];
    if (innerWidth <= 720) setSheet(false);
    showFeatureSet(record, ids, { fit: true, ids: true });
    pickOut(ids, box);
  });
  box.setAttribute("aria-label", label ? `${label}: features by distance from the site` : "Features by distance from the site");
  box.append(...(one ? [el("p", `From ${one}`, "feat-src")] : []), ol, more, ...(withAll ? [onMap] : []));
  paint();
  return box;
}
// On a phone the sheet drops when a feature is tapped, so its list is out of reach: a strip over the map steps to the next
// one (U25; Rob, by card, 27 Dec). It sits on the lowered sheet and goes when the sheet is raised (css .steps), when another
// analysis is shown or when the map is cleared. It stands in for the popup, which covered the ground between a feature and
// the site; tapping the name opens it. → is it up?
let steps = null;
function hideSteps() { steps?.remove(); steps = null; }
function showSteps(items, at, { record, step, go }) {
  hideSteps();
  const can = items.map((f, i) => (f.id ? i : -1)).filter((i) => i >= 0), n = can.indexOf(at);
  if (!phone || can.length < 2 || n < 0) return false;
  const f = items[at];
  steps = el("div", null, "steps");
  steps.setAttribute("role", "group"); steps.setAttribute("aria-label", `Features of ${step}`);
  const arrow = (words, sign, to) => { const b = el("button", sign, "step"); b.type = "button"; b.setAttribute("aria-label", words); b.disabled = to == null; b.addEventListener("click", () => go(to)); return b; };
  const mid = el("button", null, "step-name");
  mid.type = "button"; mid.title = "Its details"; mid.setAttribute("aria-live", "polite");
  mid.append(el("b", f.name || "Unnamed"), el("span", [f.said, `${n + 1} of ${can.length}`, step].filter(Boolean).join(" · ")));
  mid.addEventListener("click", () => flyToFinding(f.id, record));
  steps.append(arrow("Previous feature", "‹", can[n - 1]), mid, arrow("Next feature", "›", can[n + 1]));
  $("panel")?.append(steps);
  return true;
}
// "Show these on the map" (Rob, 24 Nov: it seemed to do nothing, as the set was already on the map): only the set at
// full strength, every other finding faded, until "Show all findings" or the list closes. focus: finding ids.
let focus = null;
const FADED = 0.08;
const FOCUS_PAINT = [["find-fill", "fill-opacity"], ["find-line", "line-opacity"], ["find-pt", "circle-opacity"], ["find-pt", "circle-stroke-opacity"],
  ["find-pt-loose", "circle-opacity"], ["find-pt-loose", "circle-stroke-opacity"], ["find-cluster", "circle-opacity"], ["find-cluster", "circle-stroke-opacity"], ["find-cluster-n", "text-opacity"], ["find-label", "text-opacity"], ["find-label-shape", "text-opacity"]];
const focusBase = new Map();
function paintFocus() {
  for (const [layer, prop] of FOCUS_PAINT) {
    if (!map.getLayer(layer)) continue;
    const k = `${layer}|${prop}`;
    if (!focusBase.has(k)) focusBase.set(k, map.getPaintProperty(layer, prop) ?? 1);
    const base = focusBase.get(k);
    map.setPaintProperty(layer, prop, focus ? ["case", ["in", ["get", "id"], ["literal", [...focus]]], base, FADED] : base);
  }
  document.querySelectorAll(".feat-map").forEach((b) => { b.textContent = focus && b.closest(".feat-list") === W.focusOwner ? "Show all findings" : "Show these on the map"; });
}
// Which findings are picked out on the map ("Show these on the map"). Not the site in focus: that is setFocus in
// ws/state.js, which this file doesn't import (it moves focus through focusPlace in ws/places.js).
export function pickOut(ids, owner = null) {
  const was = focus;
  focus = ids?.length ? new Set(ids) : null;
  W.focusOwner = focus ? owner : null;
  paintFocus();
  // Points in focus come out of their groups (and go back when focus ends).
  if (was || focus) regroup();
}
// Outline a set of findings on the map (a check's, or a key row's) and fit to them with the site. A wide area the
// site merely lies within (a zone round it, a sea) is left out of the fit, so the map doesn't zoom out to it.
export function showFeatureSet(record, idsOrFids, { fit = true, ids = false } = {}) {
  if (whenShown(record, () => showFeatureSet(record, idsOrFids, { fit, ids }))) return;
  if (record) chooseRun(record, { fit: false });
  const keys = ids ? idsOrFids : idsOrFids.map((fid) => `${runKey(record)}:${fid}`);
  const feats = keys.map((k) => findings.get(k)).filter(Boolean);
  setHl(feats);
  if (!fit || !feats.length) return;
  const site = record?.features.find((f) => f.properties.role === "site");
  const near = feats.filter((f) => !f.properties.surrounds);
  moveMap().fitBounds(turf.bbox(turf.featureCollection([...(near.length ? near : feats), ...(site ? [site] : [])])), { padding: fitPadding(), maxZoom: 15 });
}
// One feature: fly to it, outline it and open its popup. On a phone the sheet lowers so the map shows.
function flyToFinding(id, record, { pop = true } = {}) {
  if (!id) return;
  if (whenShown(record, () => flyToFinding(id, record, { pop }))) return;
  if (record) chooseRun(record, { fit: false });
  const f = findings.get(id);
  if (!f) return;
  if (innerWidth <= 720) setSheet(false);
  hiddenThemes.delete(f.properties.theme);
  if (f.properties.distance_km > W.findingLimit) { W.findingLimit = f.properties.distance_km; drawFindings(); }
  setHl([f]);
  const at = f.geometry.type === "Point" ? f.geometry.coordinates : turf.pointOnFeature(f).geometry.coordinates;
  // The feature with the site, so it's seen where it is relative to it (a wide area around the site: just centre on it).
  const site = (record || (W.shownRun ? runs.get(W.shownRun)?.record : null))?.features.find((x) => x.properties.role === "site");
  if (f.properties.surrounds) moveMap().flyTo({ center: at, zoom: Math.max(map.getZoom(), 8) });
  else moveMap().fitBounds(turf.bbox(turf.featureCollection([f, ...(site ? [site] : [])])), { padding: fitPadding(), maxZoom: 15, duration: 600 });
  if (pop) openPopup(f.properties, at); else popup?.remove();
}
// Which check's list is open on a run card (one at a time).
export function paintChecksOpen(card, entry) {
  card.querySelectorAll(".checks li.has-feats").forEach((li) => {
    const open = li.dataset.check === entry.openCheck;
    li.classList.toggle("open", open);
    li.querySelector(".check-line")?.setAttribute("aria-expanded", String(open));
  });
}

export function initKey() {
  $("key-clear")?.addEventListener("click", () => clearFindings());
  if (phone) $("key")?.removeAttribute("open");
}

// Put a run's evidence on the map (replacing other findings), up to the card's slider.
// A screen chosen by the person (its card, its report, a finding in it): on the map if it isn't already, and its site
// in focus either way, so the tabs show it (js/tabrules.js runForTabs).
export function chooseRun(record, opts = {}) {
  if (W.shownRun !== runKey(record)) return showRunOnMap(record, opts);
  const p = record.tobler_run.place_id != null ? places.get(record.tobler_run.place_id) : null;
  if (p && W.focusName !== p.name) focusPlace(p, { scroll: false });
  else paintTabs(); // by hand: nothing in W has changed, and the reach slider calls this on every step
}
// keepFocus: put on the map without moving the site in focus (a run landing, a project restored, a layer brought in):
// only a person choosing a screen moves it.
// Something picked in an analysis whose shapes are away: it's opened and shown first, then the pick is done. → was it so?
function whenShown(record, then) {
  if (!record || !isAway(record)) return false;
  chooseRun(record, { fit: false });
  openShapes(record).then((ok) => { if (ok && W.shownRun === runKey(record)) then(); });
  return true;
}
let asked = 0; // each asking, so of two taps the later one's analysis is shown whichever arrives first
export function showRunOnMap(record, opts = {}) {
  const mine = ++asked, touches = W.touches;
  // On a phone another site's analysis has its shapes away (js/shapesaway.js): they come back first, and until then, or if they
  // can't, the map stays as it was. Not shown after all if another analysis or site was chosen meanwhile.
  if (isAway(record)) { openShapes(record).then((ok) => { if (ok && mine === asked && touches === W.touches) showRunOnMap(record, opts); }); return; }
  const { fit = true, instant = false, staged = false, keepFocus = false, keepFound = false, by = "person" } = opts;
  const r = record.tobler_run;
  const key = runKey(record);
  aside.delete(r.place_id); // on the map again, however it was asked for
  if (W.shownRun !== key) { pickOut(null); hideSteps(); }
  // keepFound: what a search in the conversation found stays beside it (bringBack: the person only chose a site).
  if (keepFound) { for (const [id, f] of findings) if (f.properties.run) findings.delete(id); } else findings.clear();
  hiddenThemes.clear();
  // What the label rule needs for each row: a name of its own, its flag, the real thing it's a piece of.
  const facts = labelFacts(record);
  const siteOnly = siteOnlyFids(record);
  // Layers brought in after the run (js/bringin.js) show with it, marked as added.
  for (const f of [...evidenceOf(record), ...record.features.filter((x) => x.properties?.role === "added")]) {
    const p = f.properties;
    // Emphasis on the map by distance (strong near the site, fainter further out): display only, never risk.
    const band = p.band === "on site" || p.band === SEARCH_BAND || meetsSite(p) ? "near" : bandOf(p.distance_km);
    findings.set(`${key}:${p.fid}`, { type: "Feature", geometry: f.geometry, properties: {
      id: `${key}:${p.fid}`, run: key, fid: p.fid, label: p.name, theme: topicOf(p.theme), named: !!facts.get(p.fid)?.named, flag_rank: facts.get(p.fid)?.flag_rank ?? null, entity: facts.get(p.fid)?.entity || null, band: p.surrounds ? "wider" : band, ...(p.surrounds ? { surrounds: true } : {}),
      ...(p.in_search_area ? { in_search_area: true, ...(p.coverage != null ? { coverage: p.coverage } : {}), ...(p.side ? { side: p.side } : {}) } : {}), distance_km: p.distance_km, area_km2: p.area_km2 ?? null, dataset: p.dataset, publisher: p.publisher, licence: p.licence || "",
      ...(p.role === "added" ? { added: true } : {}), ...(siteOnly.has(p.fid) ? { site_only: true } : {}), ...(p.surrounds || p.in_search_area ? {} : relationPart(p)),
      // Which answers held it (the entity, step 4): the key's list groups a feature's parts by these, not by title.
      ...(p.queries ? { queries: p.queries } : {}), ...(p.entities ? { entities: p.entities } : {}),
    } });
  }
  setShownRun(key);
  // A screen on the map is about its site: choosing its card (or opening its report) puts that site in focus, so the
  // tabs show it (Rob, 18 Dec ~16:13; js/tabrules.js runForTabs). Without scrolling the chat to the site's card.
  const placeOf = r.place_id != null ? places.get(r.place_id) : null;
  if (placeOf && !keepFocus && W.focusName !== placeOf.name) focusPlace(placeOf, { scroll: false, by });
  // The tabs and the site header are repainted once, after this (ws/state.js). Asked for even when the same run is
  // put back on the map (its record or its reach may have changed), as this always painted them.
  changed("run");
  const site = record.features.find((f) => f.properties.role === "site");
  map.getSource("budget")?.setData(turf.featureCollection(record.features.filter((f) => f.properties.role === "budget")));
  W.findingLimit = runs.get(key)?.km ?? r.assessed_within_km;
  if (W.interim && W.interim.record !== record) W.interim = null;
  ringsAround = null;
  map.getSource("hl")?.setData(turf.featureCollection([])); hlIds = new Set();
  if (staged) buildUp(record, typeof staged === "function" ? staged : undefined); else { stopBuild(); drawFindings(); }
  paintMask();
  if (fit) fitRun(record, { instant });
}

// Fit the map to a run's site and the middle of its reach, changing nothing else on the map (a run card clicked while
// its run is already shown, 20 Dec; and the end of showRunOnMap).
export function fitRun(record, { instant = false } = {}) {
  const r = record.tobler_run;
  const site = record.features.find((f) => f.properties.role === "site");
  if (!site) return;
  const inside = r.extent === "inside" || W.findingLimit === 0 || !!r.budget;
  // Fit to the middle of the reach (an old run's close band), not the furthest ring: a wind farm's 45 km would lose the site.
  const fitKm = isLegacy(r) ? r.distances.close : Math.min(runFurthest(r), 5);
  fitAroundSite(turf.bbox(inside ? site : siteRing(site, Math.max(fitKm, 1), { steps: 16 })), site, { maxZoom: 13, instant });
}

// Distance rings for a run: none when it's looking inside the area only.
// New runs: faint labelled rings at the ladder's steps up to the furthest any check looked (js/reach.js).
const ringsFor = (r) => runRings(r, U.getUnits());

// Inside the area only: dim the world outside the site and drop the rings; otherwise the rings come back.
// The run on the map: a finished one from the list, or the interim one while its judgement is awaited.
const shownEntry = () => (W.shownRun ? runs.get(W.shownRun) || (W.interim && runKey(W.interim.record) === W.shownRun ? W.interim : null) : null);
export function paintMask() {
  const e = shownEntry();
  const site = e?.record.features.find((f) => f.properties.role === "site");
  const on = !!(e && site && isArea(site) && e.km === 0);
  // Short of the furthest reach, everything beyond the slider's distance is dimmed too (Rob, 2 Dec): the same
  // buffer the rings are drawn from, so the dimming starts on a ring.
  const r = e?.record.tobler_run;
  const part = !!(e && site && !on && r.extent !== "inside" && !r.budget && e.km > 0 && e.km < (sliderSteps(r, true, U.getUnits()).at(-1) ?? 0) - 1e-9); // the slider's own last stop, so miles work too
  map.getSource("mask")?.setData(on ? maskOutside(site) : part ? maskOutside(siteRing(site, e.km, { steps: 32 })) : turf.featureCollection([]));
  if (!e || !site) return;
  if (on || e.record.tobler_run.extent === "inside") { ringsAround = null; ringsArgs = null; map.getSource("rings")?.setData(turf.featureCollection([])); }
  else { const kms = ringsFor(e.record.tobler_run); drawRings(site, build ? kms.filter((k) => k <= build.kms[build.i] + 1e-9) : kms); }
}
// The world with the site cut out, and what's cut out of the site put back. MapLibre tells holes from outer rings by winding, so holes go clockwise.
function maskOutside(site) {
  const signed = (ring) => ring.reduce((a, [x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return a + (x1 * y2 - x2 * y1); }, 0);
  const g = site.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates, outers = polys.map((poly) => poly[0]), inner = polys.flatMap((poly) => poly.slice(1));
  const holes = outers.map((ring) => (signed(ring) > 0 ? [...ring].reverse() : ring));
  return turf.featureCollection([{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...holes] } },
    ...inner.map((ring) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }))]);
}

export function highlight(record, fids) {
  if (whenShown(record, () => highlight(record, fids))) return;
  const want = new Set(fids || []);
  const feats = evidenceOf(record).filter((f) => want.has(f.properties.fid));
  setHl(feats.map((f) => ({ ...f, properties: { ...f.properties, id: `${runKey(record)}:${f.properties.fid}`, run: runKey(record) } })));
  if (!feats.length) return;
  const site = record.features.find((f) => f.properties.role === "site");
  moveMap().fitBounds(turf.bbox(turf.featureCollection([...feats, site])), { padding: fitPadding(), maxZoom: 14 });
}
// Display units (package C): the person's choice in Settings wins and is kept; without one, the units follow the
// country of the place in view (imperial in the United States, metric elsewhere; js/units.js unitsFor). Nothing is
// re-measured: the record stays metric and everything on screen is redrawn from it.
export function applyUnits(u) {
  U.setUnits(u);
  scaleCtl.setUnit(U.UNIT_SETS[U.getUnits()].scale);
  places.forEach((p) => refreshCard(p));
  runs.forEach((e) => paintRun(e));
  changed("units"); // the tabs and the site header show sizes too
  scheduleRefresh(); // sizes on the map are words in the units
  if (W.draw) paintLive(W.draw.getSnapshot());
  // Rings sit on the reader's ladder: a run's rings are worked out again; others keep their distances.
  if (W.shownRun && runs.get(W.shownRun)) { ringsAround = null; paintMask(); }
  else if (ringsArgs) { ringsAround = null; drawRings(...ringsArgs); }
}
export function autoUnits(p, d, { force = false } = {}) {
  if (!p || !d) { if (force) applyUnits("metric"); return; }
  const current = places.get(W.selectedId) || [...places.values()].at(-1);
  if (p !== current && !force) return;
  W.lastDescribed = { p, d };
  if (store.get("units") != null) return;
  const pick = U.unitsFor({ country: d.countries?.length === 1 ? d.countries[0] : null, offshore: d.offshore });
  if (pick.units === U.getUnits() && !force) return;
  if (pick.units !== U.getUnits()) {
    W.unitsSwitched = { p, units: pick.units, text: `Showing ${pick.units === "imperial" ? "feet and miles" : "metres and kilometres"}, ${pick.why}. Change it in Settings${pick.offer_nautical ? ", where nautical miles are too" : ""}.` };
    applyUnits(pick.units);
  }
}

export function zoomTo(p, { by = "person" } = {}) {
  // A point is shown close enough to check it (13 Dec, the panel review: at 11 a palace was a dot in a county): a
  // building, site or address at 15, a town or wider area at 12. Never zoomed out.
  const wide = /\b(city|town|village|hamlet|suburb|county|district|borough|region|province|state|administrative|municipality)\b/i.test(p.origin?.anchor?.type || "");
  const zoom = Math.max(map.getZoom(), wide ? 12 : 15);
  if (p.kind === "Point") moveMap().flyTo({ center: p.feature.geometry.coordinates, zoom, offset: panelOffset() });
  else moveMap().fitBounds(turf.bbox(p.feature), { padding: fitPadding(), maxZoom: 15 });
  if (places.has(p.id)) focusPlace(p, { by });
  return viewAfterMove(p.feature, p.kind === "Point" ? { minZoom: zoom } : {});
}
/** Whether a site can be seen now: its middle is on the part of the map the panel (or a phone's sheet) doesn't cover. */
export function shapeInView(feature) {
  const [w, s, e, n] = turf.bbox(feature), { x, y } = map.project([(w + e) / 2, (s + n) / 2]);
  const pad = fitPadding(), box = map.getContainer().getBoundingClientRect();
  return x >= pad.left && x <= box.width - pad.right && y >= pad.top && y <= box.height - pad.bottom;
}
// ---- what the rest of the page may ask of the map, in Tobler's own terms ----------------------------------------
// The map engine (MapLibre) and the drawing library (Terra Draw) are reached only from this file and the drawing
// functions in ws/places.js, so the engine can be changed later without touching cards, runs or the conversation
// (work package R, step 5; what still reaches MapLibre directly is listed in docs/decisions.md). A map library only
// draws what code has already transformed: geodesy stays in js/epsgtools.js and js/transform.js (invariant 1).
// Bring a feature or a set of features into view, clear of the panel. instant: no animation. Returns a promise of what
// the map actually did (viewAfterMove); callers that only move the view can ignore it.
// Fitting to a run's findings never loses the site (Rob, 13 Dec: a small site in Kimber village was zoomed out to a
// regional view). The view goes out no further than the zoom at which the site fills about a quarter of the visible
// map: one level out from the zoom that fits the site itself (a level halves the width, so quarters the area). A point
// site counts as 200 m across. If the findings' box needs more than that, the view is centred on the site at that zoom.
const POINT_SITE_KM = 0.2;
export function siteFloorZoom(site) {
  if (!map || !site) return null;
  moveMap();
  const g = site.geometry || site;
  const shape = g.type === "Point" ? M.buffer({ type: "Feature", properties: {}, geometry: g }, POINT_SITE_KM / 2, { steps: 8 }) : site;
  const cam = map.cameraForBounds(turf.bbox(shape), { padding: fitPadding() });
  return cam ? Math.min(cam.zoom - 1, 16) : null;
}
export function fitAroundSite(bbox, site, { maxZoom, instant = false, duration } = {}) {
  moveMap();
  const floor = siteFloorZoom(site), pad = fitPadding();
  const cam = map.cameraForBounds(bbox, { padding: pad });
  const timing = instant ? { duration: 0 } : duration != null ? { duration } : {};
  if (floor == null || !cam || cam.zoom >= floor) { moveMap().fitBounds(bbox, { padding: pad, maxZoom, ...timing }); return; }
  // Centred on the site within the part of the map not under the panel: a one-off offset, not easeTo's padding,
  // which MapLibre keeps as the map's own and which would skew every later fit.
  const b = turf.bbox(site);
  // The floor wins over the fit's own maxZoom: that cap keeps a fit to far findings from zooming in too far, and here
  // the site itself sets the zoom (a 150 m site at the run's cap of 13 was a few pixels across).
  moveMap().easeTo({ center: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], zoom: floor,
    offset: [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2], ...timing });
}
export function fitTo(target, { maxZoom, instant = false, clear = null } = {}) {
  // clear: { right, top } in pixels the map should keep free (the site file picker floats over the map).
  const pad = fitPadding();
  // bottom is what a lowered sheet leaves (a phone, while picking), so it replaces the raised sheet's; the rest only add.
  if (clear) for (const k of Object.keys(clear)) pad[k] = k === "bottom" ? clear[k] : Math.max(pad[k], clear[k]);
  moveMap().fitBounds(turf.bbox(target), { padding: pad, maxZoom, ...(instant ? { duration: 0 } : {}) });
  return viewAfterMove(target, { clear });
}
// The part of the map a person can see: the canvas less the chat panel (beside it on a desktop, the sheet under it on
// a phone) and the tab strip over its top, read from the elements as they are now, in the canvas's pixels. fitPadding's
// fixed figures stay for fits (they also keep a margin round the key and controls); this is for "is it hidden?".
const MIN_UNDER_KEY_PX = 120;
export function visibleMapBox(margin = 24) {
  const c = map.getCanvas().getBoundingClientRect();
  let l = 0, t = 0, r = c.width, b = c.height;
  const box = (id) => { const e = $(id); if (!e || e.hidden) return null; const x = e.getBoundingClientRect(); return x.width && x.height ? x : null; };
  const panel = box("panel");
  if (panel) {
    // A panel nearly the map's width is the phone's sheet, covering the bottom; otherwise it covers the left.
    if (panel.width >= c.width * 0.8) {
      b = Math.min(b, panel.top - c.top);
      // There the open key covers most of the map's width from the top (U22): what shows is under it, while enough is left.
      const key = box("key"), under = key ? key.bottom - c.top : 0;
      if (key && key.width > c.width * 0.5 && b - under >= MIN_UNDER_KEY_PX) t = under;
    }
    else l = Math.max(l, panel.right - c.left);
  }
  const tabs = box("tabs");
  if (tabs) t = Math.max(t, tabs.bottom - c.top);
  l += margin; t += margin; r -= margin; b -= margin;
  return { left: l, top: t, right: Math.max(r, l + 20), bottom: Math.max(b, t + 20) };
}
// Bring features into the visible part of the map only if they're hidden (behind the panel, the sheet or the tab
// strip, or off the map): the least pan that shows them all, at the same zoom; zoomed out to fit only if they can't fit
// at this zoom, never in. Already in view: nothing moves (Rob, 19 Dec ~09:39, the map key). Screen pixels only, for
// display; nothing is measured on the ground. Returns what it did: "none", "pan" or "fit".
export function bringIntoView(features) {
  if (!map || !features?.length) return "none";
  const bb = turf.bbox(turf.featureCollection(features));
  const pts = [[bb[0], bb[1]], [bb[0], bb[3]], [bb[2], bb[1]], [bb[2], bb[3]]].map((p) => map.project(p));
  const s = { left: Math.min(...pts.map((p) => p.x)), right: Math.max(...pts.map((p) => p.x)), top: Math.min(...pts.map((p) => p.y)), bottom: Math.max(...pts.map((p) => p.y)) };
  const v = visibleMapBox();
  if (s.left >= v.left && s.right <= v.right && s.top >= v.top && s.bottom <= v.bottom) return "none";
  const timing = calm() ? { duration: 0 } : { duration: 500 };
  if (s.right - s.left <= v.right - v.left && s.bottom - s.top <= v.bottom - v.top) {
    const dx = s.left < v.left ? s.left - v.left : s.right > v.right ? s.right - v.right : 0;
    const dy = s.top < v.top ? s.top - v.top : s.bottom > v.bottom ? s.bottom - v.bottom : 0;
    moveMap().panBy([dx, dy], timing);
    return "pan";
  }
  const c = map.getCanvas();
  moveMap().fitBounds(bb, { padding: { left: v.left, top: v.top, right: c.clientWidth - v.right, bottom: c.clientHeight - v.bottom }, maxZoom: map.getZoom(), ...timing });
  return "fit";
}
// Padding is never stored on the map (F96, 14 Dec). MapLibre keeps the padding given to flyTo or easeTo as the map's
// own and then counts it again on top of the padding of every later fitBounds: once a point zoom had stored the panel's
// 560 + 200 px, a fit needed 1,520 px of width, and on a laptop screen MapLibre refused every fit ("cannot fit within
// canvas") while the chat said the map had moved. Point moves use an offset instead (as fitAroundSite does), and every
// move here clears any stored padding first, in case anything else ever sets it.
function moveMap() {
  const p = map.getPadding();
  if (p.top || p.bottom || p.left || p.right) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  return map;
}
// The pixel offset that centres a point in the part of the map not under the panel (what fitPadding keeps clear).
export function panelOffset() {
  const pad = fitPadding();
  return [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2];
}
// What the map actually did (F96): wait for the move to end, then read the view back. Resolves to { reached, view },
// where reached means the target's middle is in the part of the map not under the panel and, for an area, that it
// isn't a speck in a much wider view (the fit was refused, or capped far out). Callers report this, never what they
// asked for. A move the person interrupts by dragging reads back honestly too.
// minZoom: a point move's own zoom, which it must reach (a point is "in view" at any zoom).
export function viewAfterMove(target, { clear = null, minZoom = null, timeoutMs = 8000 } = {}) {
  if (!map || !target) return Promise.resolve({ reached: false, view: null, why: "no map" });
  const settled = new Promise((ok) => {
    // A move starts on the next frame or not at all (a refused fit never starts one).
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!map.isMoving()) return ok();
      const t = setTimeout(ok, timeoutMs);
      map.once("moveend", () => { clearTimeout(t); ok(); });
    }));
  });
  return settled.then(() => readView(target, { clear, minZoom }));
}
export function readView(target, { clear = null, minZoom = null } = {}) {
  const pad = fitPadding();
  if (clear) for (const k of Object.keys(clear)) pad[k] = Math.max(pad[k], clear[k]);
  const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight;
  // The visible part: the canvas less what the panel covers (never less than a sliver, on a tiny window).
  const l = Math.min(pad.left, w * 0.6), r = Math.max(w - pad.right, l + 20), t = Math.min(pad.top, h * 0.6), b = Math.max(h - pad.bottom, t + 20);
  const nw = map.unproject([l, t]), se = map.unproject([r, b]);
  const box = [nw.lng, se.lat, se.lng, nw.lat];
  const tb = turf.bbox(target), mid = [(tb[0] + tb[2]) / 2, (tb[1] + tb[3]) / 2];
  const inside = (x, y) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
  const across = (bb) => Math.max(M.distanceKm([bb[0], (bb[1] + bb[3]) / 2], [bb[2], (bb[1] + bb[3]) / 2]), M.distanceKm([(bb[0] + bb[2]) / 2, bb[1]], [(bb[0] + bb[2]) / 2, bb[3]]));
  const viewKm = across(box), targetKm = tb[0] === tb[2] && tb[1] === tb[3] ? 0 : across(tb);
  // An area should fill a fair part of the view: a fit is capped by maxZoom only for small things, so a big area
  // that is under a twentieth of the view's width means the map never got there.
  const fills = targetKm === 0 || targetKm >= viewKm / 20 || map.getZoom() >= 13.9;
  const deep = minZoom == null || map.getZoom() >= minZoom - 0.5;
  const reached = inside(mid[0], mid[1]) && fills && deep;
  const ctr = map.getCenter();
  return { reached, view: { centre: [+ctr.lng.toFixed(5), +ctr.lat.toFixed(5)], zoom: +map.getZoom().toFixed(2), about_km_across: viewKm >= 10 ? Math.round(viewKm) : +viewKm.toFixed(1) },
    ...(reached ? {} : { why: !inside(mid[0], mid[1]) ? "the place isn't in the visible part of the map" : !deep ? "the map didn't zoom in to it" : "the place is a small part of a much wider view" }) };
}
// Fly to a point, zooming in to at least minZoom (never out). Returns what the map did (viewAfterMove).
// clear: { top, bottom } covered, when something else than the phone sheet hides part of the map: the point goes mid-way between.
export function flyToPoint(coordinates, minZoom, { clear = null } = {}) {
  const zoom = Math.max(map.getZoom(), minZoom);
  moveMap().flyTo({ center: coordinates, zoom, offset: clear ? [0, (clear.top - clear.bottom) / 2] : panelOffset() });
  return viewAfterMove({ type: "Point", coordinates }, { minZoom: zoom });
}
// The highlight layer: the shapes to pick out (features or geometries), or none.
export function showHighlight(shapes = []) { setHl(shapes); }
// The shapes of a site file being read (ws/sitefile.js), or none. Safe before the map exists.
// A placed figure, see-through, under every shape of ours. corners: top left first, clockwise. The picture is the page's own (a blob
// address), let go with the layer. Only drawn: every position comes from its fit, never from this layer (invariant 2).
let figureUrl = null;
export function showFigurePicture(url, corners, opacity = 0.7) {
  hideFigurePicture();
  figureUrl = url;
  map.addSource("figure", { type: "image", url, coordinates: corners });
  map.addLayer({ id: "figure", type: "raster", source: "figure", paint: { "raster-opacity": opacity, "raster-fade-duration": 0 } }, map.getLayer("aoi-fill") ? "aoi-fill" : undefined);
}
export function fadeFigurePicture(opacity) { if (map?.getLayer("figure")) map.setPaintProperty("figure", "raster-opacity", opacity); }
export function hideFigurePicture() {
  if (map?.getLayer("figure")) map.removeLayer("figure");
  if (map?.getSource("figure")) map.removeSource("figure");
  if (figureUrl) URL.revokeObjectURL(figureUrl);
  figureUrl = null;
}
// A few words on the map, just above a place the person is asked to click. Clicks go through it.
let hintMark = null;
export function showMapHint(lonlat, words) {
  hideMapHint();
  const box = document.createElement("div"); box.className = "map-hint"; box.textContent = words;
  hintMark = new maplibregl.Marker({ element: box, anchor: "bottom", offset: [0, -22] }).setLngLat(lonlat).addTo(map);
}
export function hideMapHint() { hintMark?.remove(); hintMark = null; }
// How many screen pixels lie between two positions, for judging whether a click there can be exact.
export function screenBetween(a, b) { const p = map.project(a), q = map.project(b); return Math.hypot(p.x - q.x, p.y - q.y); }
export function showSiteFileShapes(features = []) {
  map?.getSource("sitefile")?.setData(turf.featureCollection(features));
  map?.getSource("sitefile-labels")?.setData(turf.featureCollection(features.map(nameAt).filter(Boolean)));
}
// The colour of every place's outline and fill.
export function paintPlaceColour(colour) {
  for (const [layer, prop] of [["aoi-fill", "fill-color"], ["aoi-red", "line-color"], ["aoi-search", "line-color"], ["aoi-pt", "circle-color"], ["aoi-live-fill", "fill-color"], ["aoi-live-red", "line-color"]]) if (map.getLayer(layer)) map.setPaintProperty(layer, prop, colour);
}
// Once, when the map has finished drawing.
export function whenMapIdle(fn) { map.once("idle", fn); }
// Where the map is looking: { center: { lng, lat }, zoom }.
export function mapView() { const c = map.getCenter(); return { center: { lng: c.lng, lat: c.lat }, zoom: map.getZoom() }; }

export function fitPadding() {
  if (innerWidth <= 720) return { top: 130, bottom: Math.min(innerHeight * 0.55, 420), left: 50, right: 50 };
  return { top: 140, bottom: 140, left: 560, right: 200 };
}
