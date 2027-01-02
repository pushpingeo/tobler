// Places: naming and making them, drawing modes and hints, and what happens when a shape is finished, selected,
// adjusted or deleted. The drawing library (Terra Draw) is reached through W.draw here and in ws/map.js only.
import * as turf from "../vendor/turf.js";
import * as G from "../geometry.js";
import * as R from "../reference.js";
import { settlementNear } from "../gazetteer.js";
import { siteAfterRemoval } from "../currentsite.js";
import { W, $, C, store, applyColourCss, places, counts, runs, setFocus, changed } from "./state.js";
import { binWords } from "../library.js";
import { placeSnapshot } from "../projectstore.js";
import { signedIn } from "./account.js";
import { endFind } from "./find.js";
import { viewBounds, scheduleRefresh, paintPlaceColour, setMeasured, doubleClickZoom, viewCentre, fitTo, putAside, bringBack } from "./map.js";
import { host } from "./host.js";
import { makeCard, refreshCard } from "./cards.js";
import { checkRuns } from "./runcard.js";
import { activity, activityRenamed, note, remember, showCard } from "./chat.js";
import * as M from "../measure.js";
import { roomFor, saveSoon, putBack } from "./projects.js";
import { askConfirm } from "./confirm.js";

const kindOf = (geom) => (geom.type === "Point" ? "Point" : /LineString/.test(geom.type) ? "Line" : "Area");
// A place answers to its name and to the "Area 1" it was counted as, so either works in tool calls.
// Names are unique on the page (uniqueName); a counted alias or an earlier name may not be, once sites from two projects
// are open together (the working set, 19 Dec: both can be "Area 1"). Then it's an error naming both, never the first.
export const placeByName = (name) => {
  const n = String(name).trim().toLowerCase();
  const byName = [...places.values()].find((p) => p.name.toLowerCase() === n);
  if (byName) return byName;
  const other = [...places.values()].filter((p) => p.alias?.toLowerCase() === n || p.given?.toLowerCase() === n || p.former?.some((f) => f.toLowerCase() === n));
  if (other.length > 1) throw new Error(`"${name}" could be ${other.map((p) => p.name).join(" or ")}: use the site's name.`);
  return other[0];
};
/** The same, for the page's own lookups (focus, cards, the tabs): an ambiguous name is no place, never an error. */
export const placeNamed = (name) => { try { return placeByName(name); } catch { return undefined; } };
/** The current site's place, or null when none is open. The one reader of W.focusName for "which site?": no caller falls
 *  back to another site, or the parts of the page would each name their own (F130, 24 Dec). */
export const currentSite = () => (W.focusName ? placeNamed(W.focusName) || null : null);
// A site has gone from the page: the one used most recently before it is current now, or none.
function moveOn() {
  const next = places.get(siteAfterRemoval(W.openIds, places.keys()));
  if (next) focusPlace(next, { scroll: false, by: "code" }); else setFocus(null, { by: "code" });
}
// Names stay unique: a second "Jackdaw 3 km²" becomes "Jackdaw 3 km² (2)".
function uniqueName(name, self = null) {
  let out = name, k = 2;
  while ([...places.values()].some((p) => p !== self && p.name.toLowerCase() === out.toLowerCase())) out = `${name} (${k++})`;
  return out;
}

// Renaming keeps the old names as aliases, so the analyst and earlier messages still find the place.
export function renameTo(p, to, by) {
  const clean = String(to || "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!clean || clean === p.name) return false;
  const was = p.name;
  p.former = [...new Set([...(p.former || []), was])];
  p.name = uniqueName(clean, p);
  if (W.focusName === was) setFocus(p.name, { by: "code" });
  p.card.querySelector("h2 .name").textContent = p.name;
  activityRenamed(p.id, was, p.name);
  logEdit(p, `renamed from ${was} to ${p.name}${by ? ` (${by})` : ""}`);
  scheduleRefresh();
  return true;
}

// A drawn shape is named after the settlement it's in or near ("Point near Linlithgow"), once that's known; until
// then, and at sea or when nothing is named nearby, it stays "Point 1". Never overrides a name someone gave.
export async function nameFromSettlement(p) {
  try {
    const at = p.kind === "Point" ? p.feature.geometry.coordinates : turf.centroid(p.feature).geometry.coordinates;
    const town = await settlementNear(at, { headers: host.headers });
    if (town && places.has(p.id) && p.name === p.alias) { renameTo(p, `${p.kind} near ${town}`); W.planNamed?.(p); }
  } catch { /* no name to give: keep the counted one */ }
}
// ---- drawing (Terra Draw), in Tobler's own terms: other files draw through these, never through the library --------
// Whether the drawing tools have started (they start with the map's style).
export const drawReady = () => !!W.draw;
// Put a shape on the drawing layer under an id. Returns what was wrong with it ({ reason }), or undefined when it's in.
export function addShape(id, geometry, mode) {
  return W.draw.addFeatures([{ id, type: "Feature", geometry, properties: { mode } }]).find((v) => !v.valid);
}
const featureOf = (id) => { const f = W.draw.getSnapshotFeature(id); return f && { type: "Feature", properties: {}, geometry: f.geometry }; };

// A place is in the drawing tool only while it's being drawn or adjusted (1 Dec, evening). The tool redraws every
// shape it holds on every pointer move, so with all the project's places in it, drawing a new area cost more with
// each place made and with each corner of their outlines: with a few detailed outlines the line lagged seconds
// behind the pointer (Rob). At rest a place is "parked": drawn by Tobler's own layer from the place's own geometry
// (p.feature, which was always the record), and put back in the tool when Adjust is pressed.
export const inDraw = (id) => { try { return !!W.draw?.getSnapshotFeature(id); } catch { return false; } };
const modeOf = (g) => (g.type === "Point" ? "point" : /LineString/.test(g.type) ? "linestring" : "polygon");
export function park(p) {
  if (!W.draw || !p || W.adjustingId === p.id || !inDraw(p.id)) return;
  try { W.draw.removeFeatures([p.id]); } catch { /* already out */ }
  scheduleRefresh();
}
function unpark(p) {
  if (inDraw(p.id)) return true;
  const { main } = splitParts(p.feature.geometry);
  const bad = addShape(p.id, main, modeOf(main));
  if (bad) { activity(`This shape can't be adjusted on the map: ${bad.reason}`); return false; }
  return true;
}

// Multi-part outlines (a field or protected area published in pieces, e.g. Bonga Main, 18 Nov): the drawing tool
// edits single shapes only, so it holds the largest part and the place keeps the rest beside it. The place, the map,
// the card and every analysis use the whole outline.
export function splitParts(geometry) {
  const single = { MultiPolygon: "Polygon", MultiLineString: "LineString" }[geometry.type];
  if (!single) return { main: geometry, extra: [] };
  const parts = geometry.coordinates.map((c) => ({ type: single, coordinates: c }));
  const size = (g) => (single === "Polygon" ? M.areaKm2(g) * 1e6 : M.lengthKm(turf.feature(g)));
  parts.sort((a, b) => size(b) - size(a));
  return { main: parts[0], extra: parts.slice(1) };
}
export const withExtras = (p, geometry) => (p?.extraParts?.length && geometry.type === p.extraParts[0].type
  ? { type: `Multi${geometry.type}`, coordinates: [geometry.coordinates, ...p.extraParts.map((g) => g.coordinates)] } : geometry);

// Scale is worked out (the analyst asks only when it's genuinely unclear): from the request if it says, else the shape's size; a point has no size,
// so a drawn point takes its scale from the zoom level when it was dropped. The person can change it on the card.
export function newPlace(id, feature, { status = "drawn", origin = { method: "drawn", at: new Date().toISOString() }, scale = null, extraParts = [], name = null, given = null, by = "person" } = {}) {
  const kind = kindOf(feature.geometry);
  const alias = `${kind} ${++counts[kind]}`;
  const p = { id, kind, name: name ? uniqueName(name) : alias, alias, feature, status, origin, edits: [], scaleFrom: "size", extraParts, ...(given && given !== name ? { given } : {}) };
  if (scale && R.SCALES[scale]) { p.scale = scale; p.scaleFrom = "request"; }
  else if (kind === "Point" && origin.method === "drawn") { p.scale = R.scaleForKm(R.viewKm(viewBounds())); p.scaleFrom = "zoom"; }
  places.set(id, p);
  W.deleted.delete(id); // back on the page (put back, or opened again): no longer a deletion
  p.card = makeCard(p);
  // A new site: the chips show, and the last site's screen leaves the tabs (js/tabrules.js runForTabs). One repaint
  // at the end of the task (ws/state.js).
  setFocus(p.name, { by });
  changed("places");
  refreshCard(p);
  scheduleRefresh();
  // Out of the drawing tool once whatever made it has finished (a microtask: never inside the tool's own callback).
  queueMicrotask(() => { if (places.has(p.id)) park(p); });
  return p;
}

// Terra Draw's styles, in the shape colour (rebuilt when the colour changes in settings).
export function drawStyles() {
  const thin = { outlineWidth: 1, outlineColor: C.ink, fillOpacity: 0, fillColor: C.pole };
  const handle = { closingPointColor: C.white, closingPointOutlineColor: C.pole, closingPointOutlineWidth: 2, closingPointWidth: 6 };
  return {
    select: {
      selectedPolygonColor: C.pole, selectedPolygonFillOpacity: 0.12, selectedPolygonOutlineColor: C.ink, selectedPolygonOutlineWidth: 1.5,
      selectedLineStringColor: C.ink, selectedLineStringWidth: 1.5,
      selectedPointColor: C.pole, selectedPointOutlineColor: C.ink, selectedPointWidth: 9, selectedPointOutlineWidth: 2,
      selectionPointColor: C.white, selectionPointOutlineColor: C.ink, selectionPointWidth: 5, selectionPointOutlineWidth: 2,
      midPointColor: C.pole, midPointOutlineColor: C.white, midPointWidth: 4, midPointOutlineWidth: 1.5,
    },
    point: { pointColor: C.pole, pointOutlineColor: C.white, pointWidth: 8, pointOutlineWidth: 2.5 },
    linestring: { lineStringColor: C.ink, lineStringWidth: 1.5, closingPointColor: C.white, closingPointOutlineColor: C.pole, closingPointOutlineWidth: 2 },
    polygon: { ...thin, ...handle }, rectangle: thin, circle: thin,
  };
}
export function setShapeColour(colour) {
  C.pole = colour;
  store.set("shapeColour", colour);
  applyColourCss();
  if (!W.started) return;
  paintPlaceColour(colour);
  if (W.draw) for (const [mode, styles] of Object.entries(drawStyles())) { try { W.draw.updateModeOptions(mode, { styles }); } catch { /* mode not present */ } }
}

// ---- modes and hints ---------------------------------------------------------------
const HINTS = {
  select: "",
  point: "Click the map to drop a point.",
  linestring: "Click to add points. Click the last point again to finish.",
  polygon: "Click to add corners. Click the first corner to close the area.",
  rectangle: "Click one corner, then the opposite corner.",
  circle: "Click the centre, then click again to set the size.",
};
export let SELECTED_HINT;

export function setMode(mode) {
  W.draw.setMode(mode);
  doubleClickZoom(mode === "select");
  document.querySelectorAll(".tools [data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  if (mode !== "select") openTray(true);
  if (mode === "select") queueMicrotask(() => W.drawnOver?.stopped?.()); // cancelled: a finished shape has let it go by then
  showHint();
}
// The hint over the map shows only while drawing, with Cancel. Moving and reshaping are explained on the card,
// after Adjust (Rob, 18 Nov: the banner was too prominent).
function showHint() {
  const mode = W.draw?.getMode() || "select";
  const text = mode === "select" ? "" : HINTS[mode];
  const h = $("hint");
  h.querySelector(".hint-text").textContent = text;
  h.querySelector('[data-hint="cancel"]').hidden = mode === "select";
  h.hidden = !text;
}
// Adjust: a shape gets its drag handles (and the card its rotate and resize controls) only when the person asks,
// so a stray drag can't move it. Clicking a shape on the map just brings its card forward.
export function startAdjust(p) {
  if (!places.has(p.id) || !W.draw) return;
  if (W.adjustingId && W.adjustingId !== p.id) endAdjust();
  W.adjustingId = p.id;
  if (W.draw.getMode() !== "select") setMode("select");
  if (!unpark(p)) { W.adjustingId = null; return; }
  p.card.querySelector(".adjust").hidden = false;
  p.card.querySelector('[data-op="adjust"]').setAttribute("aria-expanded", "true");
  p.card.querySelector('[data-op="adjust"]').classList.add("on");
  W.draw.selectFeature(p.id);
}
export function endAdjust() {
  const p = W.adjustingId && places.get(W.adjustingId);
  W.adjustingId = null;
  if (p) {
    p.card.querySelector(".adjust").hidden = true;
    p.card.querySelector('[data-op="adjust"]').setAttribute("aria-expanded", "false");
    p.card.querySelector('[data-op="adjust"]').classList.remove("on");
  }
  if (W.selectedId && W.draw) { try { W.draw.deselectFeature(W.selectedId); } catch { /* already deselected */ } }
  // Adjusting is over: the place goes back to Tobler's own layer (after the tool has finished deselecting it).
  if (p) setTimeout(() => { if (places.has(p.id) && W.adjustingId !== p.id) park(p); }, 0);
}
// The place being talked about: its card lights up and the Screen chip names it.
// scroll: false when a screen's card was chosen (its place follows it without the chat jumping to the place's card).
export function focusPlace(p, { scroll = true, by = "person" } = {}) {
  // The chips, the tabs and the site header follow by themselves (ws/state.js: one repaint at the end of this task).
  // A place already in focus still asks for it, as this always repainted the chips.
  if (!setFocus(p.name, { by })) changed("focus");
  bringBack(p); // the map follows: its analysis, or none (U26, U28)
  places.forEach((q) => q.card.classList.toggle("active", q === p));
  if (scroll) p.card.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// The drawing tools sit in a tray above the input, opened by the Draw button beside it.
export function openTray(open) {
  // Drawing at country scale is no use (13 Dec, the panel review's rule 2): opening the tools from far out goes to
  // the last area shown, or the place in focus, so the person draws where they mean to.
  if (open) endFind(); // one way of setting the site at a time
  if (open && $("tools").hidden) {
    const v = viewCentre();
    const target = W.lastArea || currentSite()?.feature;
    if (v && v.zoom < 9 && target) fitTo(target, { maxZoom: 14 });
  }
  $("tools").hidden = !open;
  $("drawbtn").setAttribute("aria-expanded", String(open));
  $("drawbtn").classList.toggle("on", open);
}

// ---- drawing events ----------------------------------------------------------------------
export function onFinish(id, ctx) {
  const feature = featureOf(id);
  if (!feature) return;
  if (ctx?.action === "draw" && !places.has(id)) {
    // Drawn without the buttons (a shortcut): still held to the cap, and the shape leaves the map.
    if (!roomFor(1)) { park({ id }); setMode("select"); return; }
    const p = newPlace(id, feature, W.drawnOver ? { origin: W.drawnOver() } : {});
    setMode("select");
    focusPlace(p);
    putAside(p); // another site's findings leave the map (U26)
    setMeasured(p.id, { hold: true }); // its size shows under its name until the next click on the map
    nameFromSettlement(p);
    W.drawnOver?.done?.(p);
    openTray(false); // the shape is finished, so the tools go (rule 9 of the conversation rules; U28)
    return;
  }
  const p = places.get(id);
  if (!p) return;
  feature.geometry = withExtras(p, feature.geometry);
  const change = G.describeChange(p.feature, feature);
  p.feature = feature;
  if (change) logEdit(p, `${change} (on the map)`);
  setMeasured(p.id, { hold: true });
  refreshCard(p);
  checkRuns();
}

export function onSelect(id) {
  const p = id && places.get(id);
  // A click on a shape that isn't being adjusted: focus its card, leave the shape alone.
  if (p && id !== W.adjustingId) {
    if (W.adjustingId) endAdjust();
    W.selectedId = null;
    setTimeout(() => { try { W.draw.deselectFeature(id); } catch { /* gone */ } }, 0);
    focusPlace(p);
    return;
  }
  W.selectedId = p ? id : null;
  if (p) focusPlace(p);
  // Deselected (Escape, or a click on the empty map) while adjusting: adjusting ends.
  if (!W.selectedId && W.adjustingId) endAdjust();
  document.querySelector('.tools [data-action="delete"]').disabled = !W.selectedId;
}

// A site deleted in words or with the bin can be put back, from the line its card folds to, until the page is reloaded (F132,
// 24 Dec; the bin since 1 Jan, U28). It comes back as a save would keep it, with its id, so its analyses are its own again.
// The library's Delete isn't undone: it's asked by name and erases at once (Rob, 20 Dec).
function offerUndo(p, byHand) {
  const snap = placeSnapshot(p), card = p.card;
  const b = document.createElement("button");
  b.type = "button"; b.className = "chip undo"; b.dataset.op = "undo"; b.textContent = "Undo";
  b.setAttribute("aria-label", `Undo: put ${p.name} back`);
  b.addEventListener("click", () => {
    if (places.has(snap.id)) return;
    if (W.busy) { note("Tobler is still working; press Undo again in a moment."); return; }
    if (!putBack(snap)) return;
    card.remove();
    remember("user", `(I put ${snap.name} back.)`);
  });
  card.append(b);
  // The bin's stays where its card was, brought into view for the toolbar's. One asked for in words goes beside the reply that
  // says it went, not up where the site was first made: an Undo nobody sees is no Undo.
  if (byHand) { showCard(card); return; }
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply); else $("conversation").append(card);
}

export function onDeleted(id, by = null) {
  const p = places.get(id), tobler = by && !by.hand ? by : null; // the bin's has an Undo too, but the person did it
  if (!p) return;
  if (W.adjustingId === id) { W.adjustingId = null; p.card.querySelector(".adjust").hidden = true; }
  W.deleted.add(id); // a tombstone: the save takes it out of its project or the account (absent alone never does)
  p.card.classList.add("gone");
  p.card.classList.remove("active");
  p.card.querySelector(".summary").textContent = tobler ? `Removed by Tobler${tobler.reason ? `: ${tobler.reason}` : ""}.` : "Deleted.";
  p.card.title = `${p.name}: ${p.card.querySelector(".summary").textContent}`; // the folded line can cut the reason short
  if (by?.undo) offerUndo(p, !!by.hand);
  const was = currentSite() === p;
  places.delete(id);
  if (was) moveOn();
  changed("places");
  if (tobler) logEdit(p, `removed by Tobler: ${tobler.reason || "no reason given"}`);
  remember(tobler ? "assistant" : "user", tobler ? `(I removed ${p.name}: ${tobler.reason || ""})` : `(I deleted ${p.name}.)`);
  if (W.selectedId === id) onSelect(null);
  checkRuns();
  // Saved by hand as well (20 Dec): signed out, the repaint's save runs only while a site or an analysis is on the
  // page (ws/projects.js saveAfterRepaint), so deleting the last one wasn't saved and the site came back at the next
  // load.
  saveSoon();
}
/** Put away (the working set, 19 Dec): the site leaves the page, its card and its shape, without being deleted. No
 *  edit is logged and nothing is said to the analyst as a deletion; js/ws/workingset.js saves it first and says so. */
export function takeOffPlace(id) {
  const p = places.get(id);
  if (!p) return;
  if (W.adjustingId === id) endAdjust();
  if (W.selectedId === id) onSelect(null);
  park(p); // out of the drawing tool, if it was in it
  p.card?.remove();
  const was = currentSite() === p;
  places.delete(id);
  if (was) moveOn();
  if (W.measureId === id) W.measureId = null;
  changed("places");
  scheduleRefresh();
}
export function removePlace(id, by = null) { onDeleted(id, by); if (inDraw(id)) W.draw.removeFeatures([id]); scheduleRefresh(); }
/** The person's Delete (the card's bin, the map toolbar's; Rob's card, 20 Dec): asks, naming its screens, then deletes
 *  it with an Undo (signed in, erased from the account after 7 days, as when it's asked for in words; Rob, 1 Jan). Returns
 *  whether it went. */
export async function askDelete(id, { ask = (words) => { const [w, note] = words.split("\n\n"); return askConfirm({ title: "Delete site", words: w, note }); } } = {}) {
  const p = places.get(id);
  if (!p) return false;
  const screens = [...runs.values()].filter((e) => String(e.record?.tobler_run?.place_id) === String(id)).length;
  const service = p.origin?.method === "service" ? p.origin.service : null; // a secured site not said yes to is never in the account
  if (!(await ask(binWords({ name: p.name, screens, account: signedIn() && !(service?.secured && !service.kept_yes_at) })))) return false;
  if (!places.has(id)) return false; // gone while the dialog was open
  removePlace(id, { hand: true, undo: true });
  return true;
}

// Editing from the card or the analyst goes through the same deterministic functions.
export function applyGeometry(p, raw, words) {
  const feature = G.roundCoords(raw);
  const { main, extra } = splitParts(feature.geometry);
  // The drawing tool checks the new shape (it refuses one that crosses itself). A parked place goes in for the
  // check and comes straight out again.
  const held = inDraw(p.id);
  if (!held && !unpark(p)) return false;
  try { W.draw.updateFeatureGeometry(p.id, main); } catch (e) { if (!held) park(p); activity(`That edit didn't work: ${e.message}`); return false; }
  if (!held) park(p);
  p.extraParts = extra;
  p.feature = { type: "Feature", properties: {}, geometry: feature.geometry };
  logEdit(p, words);
  refreshCard(p);
  scheduleRefresh();
  checkRuns();
  return true;
}

export function logEdit(p, words) {
  const li = document.createElement("li");
  li.textContent = words;
  p.card.querySelector(".history").append(li);
  p.edits.push({ at: new Date().toISOString(), change: words });
}

export function initPlaces() {
  SELECTED_HINT = matchMedia("(pointer: coarse)").matches
    ? "Drag the shape on the map to move it. Drag a corner to reshape, or a midpoint to add one. Rotate and resize with the buttons below."
    : "Drag the shape on the map to move it. Drag a corner to reshape, or a midpoint to add one. Shift-drag to rotate, or use the buttons below.";
  $("hint").querySelector('[data-hint="cancel"]').addEventListener("click", () => W.draw && setMode("select"));
  $("drawbtn").addEventListener("click", () => {
    const open = $("tools").hidden;
    openTray(open);
    if (!open && W.draw && W.draw.getMode() !== "select") setMode("select");
  });
  // The signed-out cap (H28): no room, no drawing (the card says why) rather than a shape that can't be kept.
  document.querySelectorAll(".tools [data-mode]").forEach((b) => b.addEventListener("click", () => { if (W.draw && roomFor(1)) setMode(b.dataset.mode); }));
  document.querySelector('.tools [data-action="delete"]').addEventListener("click", () => { if (W.selectedId) askDelete(W.selectedId); });
  document.querySelector('.tools [data-action="done"]').addEventListener("click", () => { if (W.draw) setMode("select"); openTray(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented && W.draw && W.draw.getMode() !== "select") setMode("select"); });
}
