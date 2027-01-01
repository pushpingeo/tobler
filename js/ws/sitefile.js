// Site files: a shapefile, GeoJSON or KML/KMZ read in the browser, shown on the map, and the site picked from it.
import * as turf from "../vendor/turf.js";
import * as SV from "../servicesite.js";
import { epsgViaWorker } from "../atlasclient.js";
import * as U from "../units.js";
import { readFiles, placesFromFile } from "../fileimport.js";
import { siteLayers, firstPick, countWords } from "../filepick.js";
import { createEpsgTools } from "../epsgtools.js";
import { W, $ } from "./state.js";
import { fitTo, showSiteFileShapes } from "./map.js";
import { openTray } from "./places.js";
import { host } from "./host.js";
import { el, note, activity, send, showCard } from "./chat.js";
import { expandSheet, setSheet } from "./sheet.js";
import * as M from "../measure.js";
import { offerReading } from "./docreader.js";
import { closeFigure, offerFigure, takeFigure } from "./figureentry.js";
import { roomFor } from "./projects.js";
// Datum transformations for files come from the live EPSG registry, chosen in code by where the data is, as for typed
// coordinates (js/epsgtools.js). Only a real judgement goes to the analyst and the coordinate-reference skill.
// Registry lookups are counted and timed per drop and shown on the card (Rob, 23 Nov: is a local copy worth it?).
// ---- site files (Rob, 23 Nov) ------------------------------------------------------------------------------
// A shapefile, GeoJSON or KML dropped anywhere on the page (or picked from the drawing tray) is read in the browser,
// shown on the map, and the person picks the site from it. The picked features are copied into places; the file is
// then forgotten. One polygon is the site straight away. Points and lines need a width.
let fileLookups = 0;
export let fileGeodesy;
const kindWord = (k, n) => `${k}${n === 1 ? "" : "s"}`;
const fileSize = (f) => (f.size.area_ha != null ? U.area(f.size.area_ha / 100) : f.size.length_km != null ? U.dist(f.size.length_km) : f.size.points > 1 ? `${f.size.points} points` : "a point");

let drops = 0; // the newest drop is the one that counts: a slower, earlier file is let go when it has been read
export async function openSiteFile(files) {
  if (takeFigure(files)) return; // a picture: the figure panel's (a trial, on the preview)
  openTray(false);
  closeFigure();
  closeSiteFile("replaced");
  const mine = ++drops;
  activity("Reading your file…", true);
  let file;
  const t0 = performance.now(), n0 = fileLookups;
  try { file = await readFiles(files, { geodesy: fileGeodesy, grids: host.grids || null }); file.lookup = { calls: fileLookups - n0, ms: Math.round(performance.now() - t0) }; }
  catch (e) { if (mine !== drops) return; activity(""); note(`That file couldn't be read: ${e.message}`); expandSheet(); return; }
  if (mine !== drops) return;
  activity("");
  const problems = [...file.skipped, ...file.notes];
  if (!file.features.length && file.documents?.length && !file.skipped.some((t) => !/no georeferenced map/.test(t))) {
    // A document with no map in it (a scoping report): the reading is the offer.
    const read = () => { for (const d of file.documents) offerReading(d, { noMap: true }); };
    // A page or two is a plan: one offer at a time (U27), so its words are offered only if the panel is closed with no site made.
    if (!offerFigure(files.length === 1 ? files[0] : null, file.documents[0].pages, read)) read();
    return;
  }
  if (!file.features.length) {
    const m = el("div", null, "msg analyst");
    m.append(el("p", `Nothing in ${file.name} could be used as a site.`));
    if (problems.length) { const ul = el("ul"); problems.forEach((t) => ul.append(el("li", t))); m.append(ul); }
    $("conversation").append(m); expandSheet(); m.scrollIntoView({ block: "end", behavior: "smooth" });
    for (const d of file.documents || []) offerReading(d); // a document: its text can still be read, with a yes
    offerFigure(files.length === 1 ? files[0] : null, file.documents?.[0]?.pages);
    return;
  }
  showFileCard(file, problems);
  for (const d of file.documents || []) offerReading(d);
  // A phone: the picker and the map first; the sheet (with the reading offer) comes back up once a site is picked.
  if (W.siteFile && innerWidth <= 720 && !file.layers.some((l) => l.crs.pending)) setSheet(false);
}

// The chat gets one line and "How this was read"; the picking happens in a panel over the map, one layer at a time,
// with the likely site already picked (Rob, 13 Dec). Only sites come from the file; the rest is forgotten.
export function showFileCard(file, problems) {
  const card = $("file-card").content.firstElementChild.cloneNode(true);
  const panel = $("filepick");
  const layers = siteLayers(file);
  const first = firstPick(layers);
  W.siteFile = { file, card, panel, picked: new Set(first.fids), width: null, layers, at: first.index, why: first.why };
  const n = layers.cards.length;
  const counts = {};
  for (const f of file.features) counts[f.kind] = (counts[f.kind] || 0) + 1;
  const contents = Object.entries(counts).map(([k, m]) => `${m} ${kindWord(k, m)}`).join(", ");
  const what = file.features.length === 1 ? `one ${file.features[0].kind}` : n === 1 ? contents : `${n} layers that could be the site`;
  card.querySelector(".question").textContent = `${file.name}: ${what}.${first.why ? ` ${layers.cards[first.index].name} looks like the site.` : " Pick the site on the map."}`;
  card.querySelector(".notes").textContent = [...problems, ...(layers.furniture.length ? [`${layers.furniture.length} map furniture layer${layers.furniture.length > 1 ? "s" : ""} (${layers.furniture.slice(0, 3).join(", ")}${layers.furniture.length > 3 ? "…" : ""}) not offered`] : [])]
    .map((t) => (/[.!?)]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`)).join(" ");
  $("conversation").append(card);
  // The panel: its controls are wired once per drop (cloned fresh, so no handler from an earlier file survives).
  const fresh = panel.cloneNode(true);
  panel.replaceWith(fresh);
  W.siteFile.panel = fresh;
  fresh.hidden = false;
  fresh.querySelector(".fp-file").textContent = file.name;
  const jump = fresh.querySelector(".fp-jump");
  layers.cards.forEach((c, i) => jump.append(Object.assign(document.createElement("option"), { value: i, textContent: `${i + 1}. ${c.name}` })));
  jump.addEventListener("change", () => showLayer(+jump.value));
  fresh.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => showLayer(W.siteFile.at + +b.dataset.step)));
  fresh.addEventListener("keydown", (e) => { if (e.target.closest("input, select")) return; if (e.key === "ArrowRight") showLayer(W.siteFile.at + 1); else if (e.key === "ArrowLeft") showLayer(W.siteFile.at - 1); });
  fresh.querySelector('[data-op="layer"]').addEventListener("click", toggleLayer);
  const widthIn = fresh.querySelector(".widths input");
  fresh.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", () => { W.siteFile.width = +b.dataset.w; widthIn.value = ""; paintFileCard(); }));
  widthIn.addEventListener("input", () => { const v = parseFloat(widthIn.value); W.siteFile.width = v >= 0.5 && v <= 50000 ? v : null; paintFileCard(); });
  fresh.querySelector('[data-op="parts"]').addEventListener("click", () => usePicked("parts"));
  fresh.querySelector('[data-op="separate"]').addEventListener("click", () => usePicked("separate"));
  fresh.querySelector('[data-op="cancel"]').addEventListener("click", () => closeSiteFile("cancelled"));
  // A phone has the map's top half for the picker and the shapes: the chat sheet goes down while picking.
  if (innerWidth <= 720 && !waitingFor(file)) setSheet(false);
  showLayer(first.index, { instant: true });
  showCard(card);
  const waiting = file.layers.filter((l) => l.crs.pending);
  // One outline is the site: nothing to choose, unless its coordinates need a decision first.
  if (!waiting.length && file.features.length === 1 && file.features[0].kind === "polygon") { usePicked("parts"); return; }
  // A real judgement about the coordinates: the analyst asks, following the coordinate-reference skill.
  if (waiting.length && !W.busy) {
    expandSheet();
    const lines = waiting.map((l) => `${l.name}: ${l.crs.name}. ${l.crs.pending.why}${l.crs.pending.options?.length ? ` Options: ${l.crs.pending.options.map((o) => `EPSG:${o.code} ${o.name} (${o.accuracy_m ?? "?"} m${o.can_apply ? "" : ", can't be applied here"})`).join("; ")}.` : ""}`);
    send(`I've dropped ${file.name}.`, `I've dropped ${file.name}.\n[The page read the file but its coordinates need a decision before it can be used: ${lines.join(" | ")} Load the coordinate-reference skill and follow its section 4: ask the person one short question in words (recommended option first, with its accuracy; "none" means using it with no datum shift, flagged). When they answer, call set_file_transformation. Don't use the file's features until then.]`);
  }
}

const waitingFor = (file) => file.layers.some((l) => l.crs.pending); // the analyst's datum question is in the sheet
const FEAT_LIST_MAX = 40; // a layer with more shapes than this is picked whole or on the map, not from a list
// Show one layer's card, and that layer on the map with whatever is picked.
export function showLayer(i, { instant = false } = {}) {
  const S = W.siteFile; if (!S) return;
  const { cards } = S.layers; if (!cards.length) return;
  S.at = Math.max(0, Math.min(cards.length - 1, i));
  const c = cards[S.at], P = S.panel;
  const rec = P.querySelector(".fp-rec");
  rec.hidden = !(S.why && S.at === firstPick(S.layers).index);
  rec.querySelector(".why").textContent = S.why || "";
  P.querySelector(".fp-name").textContent = c.name;
  const size = c.area_ha != null ? U.area(c.area_ha / 100) : c.length_km != null ? U.dist(c.length_km) : null;
  P.querySelector(".fp-size").textContent = `${countWords(c)}${size ? `, ${size}${c.count > 1 ? " in all" : ""}` : ""}${c.page ? ` · page ${c.page}` : ""}`;
  const cav = [c.pending ? "its coordinates need a decision first: answer in the chat" : null, c.inset ? `from an overview inset, read to about ${U.dist(c.accuracy_m / 1000)}` : null,
    c.framed ? "cut off at the map's edge: the outline stops where the map does" : null, c.kind === "point" && c.accuracy_m ? `points read from the map's symbols, to about ${U.dist(c.accuracy_m / 1000)}` : null].filter(Boolean);
  const cavEl = P.querySelector(".fp-caveat"); cavEl.hidden = !cav.length; cavEl.textContent = cav.length ? `${cav.join("; ")}.`.replace(/^./, (x) => x.toUpperCase()) : "";
  const ul = P.querySelector(".feats"); ul.replaceChildren();
  const feats = S.file.features.filter((f) => f.layer === c.name);
  if (c.count > 1 && c.count <= FEAT_LIST_MAX) for (const f of feats) {
    const box = Object.assign(document.createElement("input"), { type: "checkbox", value: f.fid });
    box.addEventListener("change", () => toggleFileFeature(f.fid, box.checked));
    const label = el("label"); label.append(box, el("span", f.label), el("span", fileSize(f), "size"));
    const li = el("li"); li.append(label); ul.append(li);
  }
  const more = P.querySelector(".more");
  more.hidden = c.count <= FEAT_LIST_MAX;
  more.textContent = `Too many to list: pick the whole layer, or tap shapes on the map.`;
  if (innerWidth <= 720 && c.count > 1) P.querySelector(".fp-take").title = "Or tap shapes on the map";
  P.querySelector(".fp-jump").value = S.at;
  P.querySelector('[data-step="-1"]').disabled = S.at === 0;
  P.querySelector('[data-step="1"]').disabled = S.at === cards.length - 1;
  fitTo(turf.featureCollection(feats.map((f) => ({ type: "Feature", geometry: f.geometry, properties: {} }))), { maxZoom: 16, instant, clear: innerWidth > 720 ? { right: 380 } : { top: Math.round(P.getBoundingClientRect().bottom + 16), bottom: 190 } });
  paintFileCard();
}

// Pick or unpick every shape in the layer on show.
function toggleLayer() {
  const S = W.siteFile; if (!S) return;
  const c = S.layers.cards[S.at];
  const all = c.fids.every((id) => S.picked.has(id));
  for (const id of c.fids) { if (all) S.picked.delete(id); else S.picked.add(id); }
  paintFileCard();
}

export function paintFileCard() {
  if (!W.siteFile) return;
  const { file, card, panel: P, picked, width, layers, at } = W.siteFile;
  const crsLine = card.querySelector(".crs");
  crsLine.textContent = `Coordinates: ${[...new Set(file.layers.map((l) => l.crs.how))].join("; ")}.${file.layers.some((l) => l.crs.pending) ? " Waiting for your answer in the chat." : ""}${file.lookup?.calls ? ` (Read in ${(file.lookup.ms / 1000).toFixed(1)} s, with ${file.lookup.calls} registry lookups.)` : ""}`;
  crsLine.classList.toggle("warn", file.layers.some((l) => l.crs.guessed || l.crs.warning || l.crs.pending || l.crs.fallback));
  const c = layers.cards[at];
  P.querySelectorAll(".feats input").forEach((b) => { b.checked = picked.has(b.value); });
  if (c) {
    const n = c.fids.filter((id) => picked.has(id)).length;
    const take = P.querySelector(".fp-take");
    take.classList.toggle("on", n === c.count);
    take.textContent = n === c.count ? (c.count === 1 ? "Picked ✓ (tap to unpick)" : `All ${c.count.toLocaleString("en-GB")} picked ✓ (tap to unpick)`) : c.count === 1 ? "Pick this" : `Pick all ${c.count.toLocaleString("en-GB")}`;
  }
  const chosen = file.features.filter((f) => picked.has(f.fid));
  // What's picked, by layer, in words: "Red Line Boundary (1 area)".
  const byLayer = new Map(); for (const f of chosen) byLayer.set(f.layer, (byLayer.get(f.layer) || 0) + 1);
  P.querySelector(".fp-picked").textContent = chosen.length ? `Picked: ${[...byLayer].map(([l, n]) => `${l} (${countWords({ count: n, kind: layers.cards.find((x) => x.name === l)?.kind || "mixed" })})`).join(", ")}.` : "Nothing picked yet: pick a layer, or tap shapes on the map.";
  const thin = [...new Set(chosen.filter((f) => f.kind !== "polygon").map((f) => `${f.kind}s`))];
  P.querySelector(".width").hidden = !thin.length;
  P.querySelector(".width .what").textContent = thin.join(" and ");
  P.querySelectorAll("[data-w]").forEach((b) => b.classList.toggle("on", +b.dataset.w === width));
  const ready = chosen.length > 0 && (!thin.length || width > 0) && !chosen.some((f) => file.layers.find((l) => l.name === f.layer)?.crs.pending);
  const parts = P.querySelector('[data-op="parts"]'), sep = P.querySelector('[data-op="separate"]');
  parts.disabled = sep.disabled = !ready;
  parts.textContent = chosen.length > 1 ? "Use as one site" : "Use as the site";
  sep.hidden = chosen.length < 2;
  sep.textContent = `${chosen.length.toLocaleString("en-GB")} separate sites`;
  // On the map: the layer on show and what's picked; the rest of the file isn't drawn (a national map holds 25,000 shapes).
  const curName = c?.name;
  const show = file.features.filter((f) => f.layer === curName || picked.has(f.fid));
  const label = (f) => (f.layer === curName && (c.count <= FEAT_LIST_MAX) ? f.label : "");
  showSiteFileShapes(show.map((f) => ({ type: "Feature", geometry: f.geometry, properties: { fid: f.fid, label: label(f), picked: picked.has(f.fid), cur: f.layer === curName } })));
}

export function toggleFileFeature(fid, on) {
  if (!W.siteFile) return;
  const has = W.siteFile.picked.has(fid);
  if (on ?? !has) W.siteFile.picked.add(fid); else W.siteFile.picked.delete(fid);
  paintFileCard();
}

const MANY_SITES = 50; // separate sites from one drop: asked about above this
export function usePicked(combine, { force = false } = {}) {
  if (!W.siteFile) return;
  const { file, picked, width, card, panel } = W.siteFile;
  const err = (t) => { const e = panel.querySelector(".fp-error"); e.hidden = !t; e.textContent = t || ""; };
  if (W.busy && !force) { err("Tobler is still working; try again in a moment."); return; }
  if (combine === "separate" && picked.size > MANY_SITES && !panel.dataset.confirmMany) {
    panel.dataset.confirmMany = "1";
    err(`That's ${picked.size} sites. Press again to make them all.`);
    return;
  }
  let built;
  try { built = placesFromFile(file, { fids: [...picked], combine, buffer_m: width }); }
  catch (e) { err(e.message); return; }
  // From a service, after a datum decision (js/servicesite.js): the place says it came from the service, not a file.
  if (file.service) for (const b of built) b.origin = SV.serviceOrigin(b.origin, file.service);
  if (!roomFor(built.length)) return; // the signed-out cap (H28): the card says why; nothing is made
  const made = built.map((b) => host.addPlace({ ...b, status: "accepted" }));
  const sizes = made.map((p) => `${p.name} (${/Polygon/.test(p.feature.geometry.type) ? U.area(M.areaKm2(p.feature)) : "a point"})`);
  const result = card.querySelector(".result");
  result.hidden = false;
  const shown = sizes.length > 6 ? `${sizes.slice(0, 5).join(", ")} and ${sizes.length - 5} more` : sizes.join(", ");
  result.textContent = `${made.length > 1 ? `${made.length} sites` : "Site"} set from ${file.name}: ${shown}.${built.some((b) => b.origin.steps.some((t) => /simplified|filled/.test(t))) ? ` ${[...new Set(built.flatMap((b) => b.origin.steps.filter((t) => /simplified|filled/.test(t))))].join("; ")}.` : ""} Ask me to screen ${made.length > 1 ? "them" : "it"} when you're ready.`;
  closeSiteFile("used");
}

export function closeSiteFile(why) {
  if (!W.siteFile) return;
  const { card, panel } = W.siteFile;
  W.siteFile = null;
  showSiteFileShapes([]);
  if (panel) panel.hidden = true;
  if (why !== "replaced") expandSheet(); // a phone: the sheet comes back up with what was made
  if (!card) return;
  card.classList.add("done");
  const result = card.querySelector(".result");
  if (why !== "used" || result.hidden) {
    result.hidden = false;
    result.textContent = why === "cancelled" ? "Cancelled. Nothing saved." : why === "replaced" ? "Replaced by the next file you dropped." : "Used: see the reply below.";
  }
}

export function initSiteFile() {
  fileGeodesy = createEpsgTools({ epsg: (q) => { fileLookups++; return epsgViaWorker(q); }, transformationChoice: () => "choose" }, () => null).fileGeodesy;
}
