// Site files: a shapefile, GeoJSON or KML/KMZ read in the browser, shown on the map, and the site picked from it.
import * as turf from "../vendor/turf.js";
import * as SV from "../servicesite.js";
import { epsgViaWorker } from "../atlasclient.js";
import * as U from "../units.js";
import { readFiles, placesFromFile, LIST_MAX } from "../fileimport.js";
import { createEpsgTools } from "../epsgtools.js";
import { W, $ } from "./state.js";
import { fitTo, showSiteFileShapes } from "./map.js";
import { openTray } from "./places.js";
import { host } from "./host.js";
import { el, note, activity, send, showCard } from "./chat.js";
import { expandSheet } from "./sheet.js";
import * as M from "../measure.js";
import { offerReading } from "./docreader.js";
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

export async function openSiteFile(files) {
  openTray(false);
  closeSiteFile("replaced");
  activity("Reading your file…", true);
  let file;
  const t0 = performance.now(), n0 = fileLookups;
  try { file = await readFiles(files, { geodesy: fileGeodesy, grids: host.grids || null }); file.lookup = { calls: fileLookups - n0, ms: Math.round(performance.now() - t0) }; }
  catch (e) { activity(""); note(`That file couldn't be read: ${e.message}`); expandSheet(); return; }
  activity("");
  const problems = [...file.skipped, ...file.notes];
  if (!file.features.length && file.documents?.length && !file.skipped.some((t) => !/no georeferenced map/.test(t))) {
    // A document with no map in it (a scoping report): the reading is the offer.
    for (const d of file.documents) offerReading(d, { noMap: true });
    return;
  }
  if (!file.features.length) {
    const m = el("div", null, "msg analyst");
    m.append(el("p", `Nothing in ${file.name} could be used as a site.`));
    if (problems.length) { const ul = el("ul"); problems.forEach((t) => ul.append(el("li", t))); m.append(ul); }
    $("conversation").append(m); expandSheet(); m.scrollIntoView({ block: "end", behavior: "smooth" });
    for (const d of file.documents || []) offerReading(d); // a document: its text can still be read, with a yes
    return;
  }
  showFileCard(file, problems);
  for (const d of file.documents || []) offerReading(d);
}

export function showFileCard(file, problems) {
  const card = $("file-card").content.firstElementChild.cloneNode(true);
  W.siteFile = { file, card, picked: new Set(), width: null };
  const counts = {};
  for (const f of file.features) counts[f.kind] = (counts[f.kind] || 0) + 1;
  const contents = Object.entries(counts).map(([k, n]) => `${n} ${kindWord(k, n)}`).join(", ");
  card.querySelector(".question").textContent = file.features.length === 1 ? `${file.name}: one ${file.features[0].kind}.`
    : `${file.name}: ${contents}. Which is the site? Tick them here or tap them on the map.`;
  const ul = card.querySelector(".feats");
  for (const f of file.features.slice(0, LIST_MAX)) {
    const box = Object.assign(document.createElement("input"), { type: "checkbox", value: f.fid });
    box.addEventListener("change", () => toggleFileFeature(f.fid, box.checked));
    const label = el("label");
    label.append(box, el("span", f.label), el("span", `${f.kind === "polygon" ? "" : `${f.kind}, `}${fileSize(f)}`, "size"));
    const li = el("li"); li.append(label); ul.append(li);
  }
  if (file.features.length > LIST_MAX) {
    const more = card.querySelector(".more");
    more.hidden = false;
    more.textContent = `${file.features.length - LIST_MAX} more aren't listed. Tell me which you want in words (by name or by a field's value).`;
  }
  card.querySelector(".notes").textContent = problems.map((t) => (/[.!?)]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`)).join(" ");
  const widthIn = card.querySelector(".widths input");
  card.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", () => { W.siteFile.width = +b.dataset.w; widthIn.value = ""; paintFileCard(); }));
  widthIn.addEventListener("input", () => { const v = parseFloat(widthIn.value); W.siteFile.width = v >= 0.5 && v <= 50000 ? v : null; paintFileCard(); });
  card.querySelector('[data-op="parts"]').addEventListener("click", () => usePicked("parts"));
  card.querySelector('[data-op="separate"]').addEventListener("click", () => usePicked("separate"));
  card.querySelector('[data-op="cancel"]').addEventListener("click", () => closeSiteFile("cancelled"));
  $("conversation").append(card);
  expandSheet();
  // A GeoPDF's map holds more than the site (a haul route 35 km long): the view goes to its boundary layer when it has one.
  const docOf = (f) => file.layers.find((l) => l.name === f.layer)?.document;
  const bounds = file.features.filter((f) => f.kind === "polygon" && /\b(red\s*line|site\s*boundary|application\s*boundary|planning\s*boundary)\b/i.test(f.layer) && docOf(f));
  const finest = Math.min(...bounds.map((f) => docOf(f).accuracy_m));
  const boundary = bounds.filter((f) => docOf(f).accuracy_m === finest); // the most detailed map's, not an overview inset
  const fc = turf.featureCollection((boundary.length ? boundary : file.features).map((f) => ({ type: "Feature", geometry: f.geometry, properties: {} })));
  fitTo(fc, { maxZoom: 16, instant: true });
  if (file.features.length === 1) W.siteFile.picked.add(file.features[0].fid);
  paintFileCard();
  showCard(card);
  const waiting = file.layers.filter((l) => l.crs.pending);
  // One outline is the site: nothing to choose, unless its coordinates need a decision first.
  if (!waiting.length && file.features.length === 1 && file.features[0].kind === "polygon") { usePicked("parts"); return; }
  // A real judgement about the coordinates: the analyst asks, following the coordinate-reference skill.
  if (waiting.length && !W.busy) {
    const lines = waiting.map((l) => `${l.name}: ${l.crs.name}. ${l.crs.pending.why}${l.crs.pending.options?.length ? ` Options: ${l.crs.pending.options.map((o) => `EPSG:${o.code} ${o.name} (${o.accuracy_m ?? "?"} m${o.can_apply ? "" : ", can't be applied here"})`).join("; ")}.` : ""}`);
    send(`I've dropped ${file.name}.`, `I've dropped ${file.name}.\n[The page read the file but its coordinates need a decision before it can be used: ${lines.join(" | ")} Load the coordinate-reference skill and follow its section 4: ask the person one short question in words (recommended option first, with its accuracy; "none" means using it with no datum shift, flagged). When they answer, call set_file_transformation. Don't use the file's features until then.]`);
  }
}

export function paintFileCard() {
  if (!W.siteFile) return;
  const { file, card, picked, width } = W.siteFile;
  const crsLine = card.querySelector(".crs");
  crsLine.textContent = `Coordinates: ${[...new Set(file.layers.map((l) => l.crs.how))].join("; ")}.${file.layers.some((l) => l.crs.pending) ? " Waiting for your answer in the chat." : ""}${file.lookup?.calls ? ` (Read in ${(file.lookup.ms / 1000).toFixed(1)} s, with ${file.lookup.calls} registry lookups.)` : ""}`;
  crsLine.classList.toggle("warn", file.layers.some((l) => l.crs.guessed || l.crs.warning || l.crs.pending || l.crs.fallback));
  card.querySelectorAll(".feats input").forEach((b) => { b.checked = picked.has(b.value); });
  const chosen = file.features.filter((f) => picked.has(f.fid));
  const thin = [...new Set(chosen.filter((f) => f.kind !== "polygon").map((f) => `${f.kind}s`))];
  card.querySelector(".width").hidden = !thin.length;
  card.querySelector(".width .what").textContent = thin.join(" and ");
  card.querySelectorAll("[data-w]").forEach((b) => b.classList.toggle("on", +b.dataset.w === width));
  const ready = chosen.length > 0 && (!thin.length || width > 0) && !chosen.some((f) => file.layers.find((l) => l.name === f.layer)?.crs.pending);
  const parts = card.querySelector('[data-op="parts"]'), sep = card.querySelector('[data-op="separate"]');
  parts.disabled = sep.disabled = !ready;
  parts.textContent = chosen.length > 1 ? "Use as one site in parts" : "Use as the site";
  sep.hidden = chosen.length < 2;
  showSiteFileShapes(file.features.map((f) => ({ type: "Feature", geometry: f.geometry, properties: { fid: f.fid, label: f.label, picked: picked.has(f.fid) } })));
}

export function toggleFileFeature(fid, on) {
  if (!W.siteFile) return;
  const has = W.siteFile.picked.has(fid);
  if (on ?? !has) W.siteFile.picked.add(fid); else W.siteFile.picked.delete(fid);
  paintFileCard();
}

export function usePicked(combine, { force = false } = {}) {
  if (!W.siteFile) return;
  if (W.busy && !force) { W.siteFile.card.querySelector(".notes").textContent = "The analyst is busy; try again in a moment."; return; }
  const { file, picked, width, card } = W.siteFile;
  let built;
  try { built = placesFromFile(file, { fids: [...picked], combine, buffer_m: width }); }
  catch (e) { card.querySelector(".notes").textContent = e.message; return; }
  // From a service, after a datum decision (js/servicesite.js): the place says it came from the service, not a file.
  if (file.service) for (const b of built) b.origin = SV.serviceOrigin(b.origin, file.service);
  const made = built.map((b) => host.addPlace({ ...b, status: "accepted" }));
  const sizes = made.map((p) => `${p.name} (${/Polygon/.test(p.feature.geometry.type) ? U.area(M.areaKm2(p.feature)) : "a point"})`);
  const result = card.querySelector(".result");
  result.hidden = false;
  result.textContent = `${made.length > 1 ? `${made.length} sites` : "Site"} set from ${file.name}: ${sizes.join(", ")}.${built.some((b) => b.origin.steps.some((t) => /simplified|filled/.test(t))) ? ` ${built.flatMap((b) => b.origin.steps.filter((t) => /simplified|filled/.test(t))).join("; ")}.` : ""} Ask me to screen ${made.length > 1 ? "them" : "it"} when you're ready.`;
  closeSiteFile("used");
}

export function closeSiteFile(why) {
  if (!W.siteFile) return;
  const { card } = W.siteFile;
  W.siteFile = null;
  showSiteFileShapes([]);
  if (!card) return;
  card.classList.add("done");
  const result = card.querySelector(".result");
  if (why !== "used" || result.hidden) {
    result.hidden = false;
    result.textContent = why === "cancelled" ? "Cancelled; nothing was kept." : why === "replaced" ? "Replaced by the next file you dropped." : "Used: see the reply below.";
  }
}

export function initSiteFile() {
  fileGeodesy = createEpsgTools({ epsg: (q) => { fileLookups++; return epsgViaWorker(q); }, transformationChoice: () => "choose" }, () => null).fileGeodesy;
}
