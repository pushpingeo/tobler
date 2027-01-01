// Placing a map figure: the panel (V1, 25 Dec 2026; a trial). The map first, then the outline (Rob, 25 Dec 22:03): the person gives a
// figure, says roughly where it is and its scale, and it's put on the map, see-through; then they click the site's line on the map and
// code reads it, or they draw the site over it. The panel sits where a GeoPDF's layer picker does, so every document comes in the same
// way. What code isn't sure of is shown, said and decided by the person. The figure stays in this page and its worker, and is let go when
// the panel closes. js/figuresite.js does the joining up. With the person's yes, one picture of the page is read once by the model to fill the
// form in (31 Dec 2026; js/figurecopy.js does the reading and the checks; FIGURE_COPY in js/config.js): it fills boxes and does nothing else.
import * as U from "../units.js";
import { CONFIG, figureCopying } from "../config.js";
import { getUserKey, LimitReached } from "../claude.js";
import * as C from "../figurecopy.js";
import * as M from "../measure.js";
import { searchNominatim, suggestPlaces } from "../gazetteer.js";
import { parseCoordinates } from "../coords.js";
import { pinnedOsm } from "../pins.js";
import { drawPage, drawPicture, gridToWgs84, openPdf, pageText, startFigure } from "../figureplace.js";
import { kindsFor } from "../figureground.js";
import { lonLatOf, turned } from "../figurefit.js";
import { onMercator } from "../figurepicture.js";
import { bareLength, detailLines, dpiOf, drawnOver, figureOnGround, figurePlace, offerOf, outlineDoubts, pixelAt, pixelSize, saidOf, scalesDiffer, SHEETS_MM, siteOnGround, whatToCheck, whyNoOffer } from "../figuresite.js";
import { asset, places, W } from "./state.js";
import { host } from "./host.js";
import { el, note, sessionLog } from "./chat.js";
import { fadeFigurePicture, fitTo, flyToPoint, hideFigurePicture, hideMapHint, mapView, screenBetween, showFigurePicture, showMapHint, showSiteFileShapes, takeClicks, viewCentre } from "./map.js";
import { renameTo, setMode } from "./places.js";
import { signedIn } from "./account.js";
import { fileGeodesy } from "./sitefile.js";
import { countryAt } from "../reference.js";
import { roomFor } from "./projects.js";
import { expandSheet, setSheet } from "./sheet.js";
import { LONG, pagePicker } from "./figurepages.js";

const COARSE = () => matchMedia("(pointer: coarse)").matches, PHONE = () => innerWidth <= 720;
const SVG = "http://www.w3.org/2000/svg", cap = (t) => t.replace(/^./, (x) => x.toUpperCase());
const TAP = () => (COARSE() ? "tap" : "click");
const byTouch = (t) => (COARSE() ? t.replace(/\b(c)lick(ed|ing|s)?\b/gi, (_, c, end = "") => (c === "C" ? "Tap" : "tap") + (/^(ed|ing)/.test(end) ? "p" : "") + end) : t); // the tracer's reasons and the hints say "click": what's shown says what a finger does
let dlg = null, S = null, unused = null; // S: the figure in hand; null when there's none. unused: what to do if it's closed with no site made

const q = (s) => dlg.querySelector(s);
function build() {
  dlg = document.createElement("section");
  dlg.id = "figure"; dlg.className = "filepick figure"; dlg.hidden = true; dlg.setAttribute("aria-labelledby", "figure-title");
  dlg.innerHTML = `
    <header class="fp-head"><p class="fp-file"></p><button type="button" class="fp-close" data-op="close" title="Close" aria-label="Close: let this plan go">×</button></header>
    <h2 class="fp-name" id="figure-title">Put a plan on the map <span class="trial">Trial</span></h2>
    <div class="fig-start"><p>A PDF page, or a picture of a map: a PNG, a JPG or a screenshot.</p>
      <div class="pick"><button type="button" class="primary" data-op="choose">Choose a file</button><button type="button" data-op="paste">Paste a picture</button></div>
      <p class="quiet">Or drop it on the map, or paste it with <kbd class="paste-key">Ctrl+V</kbd>. ${figureCopying() ? "It's read here in your browser. It's only sent anywhere if you ask the AI to read it, and it's never saved." : "It's read here in your browser and never uploaded or saved."}</p><p class="fig-problem" role="alert" hidden></p></div>
    <p class="fig-opening" role="status" hidden>Opening the file…</p>
    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" hidden>
    <div class="fig-choose" hidden>
      <p class="fig-step">Which page is the map on?</p>
      <div class="fig-number"><label for="fig-number">Choose it, or type its page:</label><input id="fig-number" type="text" inputmode="numeric" autocomplete="off"><span class="fig-of"></span><button type="button" class="chip" data-op="page">Go</button></div>
      <p class="fig-problem" role="alert" hidden></p>
      <div class="fig-pictures" role="group" aria-label="The pages"></div>
    </div>
    <div class="fig-body" hidden>
      <div class="fig-left">
        <div class="fig-view" tabindex="0" role="group" aria-label="The plan"><div class="fig-sheet"><canvas></canvas><svg aria-hidden="true"></svg></div></div>
        <div class="fig-tools"><button type="button" class="chip" data-op="turn">Turn it</button><button type="button" class="chip" data-op="bigger" aria-pressed="false">Bigger</button><button type="button" class="chip" data-op="whole" hidden>Whole page</button><span class="fig-pages" hidden><button type="button" class="chip" data-op="prev" aria-label="Previous page">‹</button><span class="fig-page"></span><button type="button" class="chip" data-op="next" aria-label="Next page">›</button></span></div>
        <div class="fig-under"><p class="fig-hint" role="status" aria-live="polite"></p><button type="button" class="chip" data-op="all" hidden>All pages</button></div>
      </div>
      <form class="fig-form" novalidate>
        <div class="fig-where-in" hidden><label for="fig-country">Which country is it in?</label><div class="fig-in"><select id="fig-country"><option value="">Choose…</option>${Object.entries(C.COUNTRIES).map(([k, c]) => `<option value="${k}">${c.name}</option>`).join("")}</select><button type="button" class="chip" data-op="suggested" hidden></button></div></div>
        <div class="fig-copy" role="group" aria-label="Have the AI read the plan" hidden>
          <p class="fig-copy-ask">Shall I fill this in? One picture of this page goes to Anthropic's AI, through Tobler's server, to copy what's printed: scale, scale bar, place names. Tobler doesn't keep it. The names it finds are looked up in OpenStreetMap's place search.</p>
          <div class="pick"><button type="button" class="primary" data-op="read">Read it for me</button><button type="button" data-op="read-no">No, I'll fill it in</button></div>
          <p class="quiet fig-copy-turn">On its side? <button type="button" class="chip" data-op="turn">Turn it</button> the right way up first.</p>
          <p class="fig-copy-said" role="status"></p>
        </div>
        <label for="fig-place">1. A place near it</label>
        <input id="fig-place" type="text" autocomplete="off" spellcheck="false" placeholder="A village, a grid reference or coordinates">
        <div class="fig-found" role="listbox" aria-label="Places" hidden></div>
        <button type="button" class="chip" data-op="here">Use the middle of the map</button>
        <p class="quiet fig-place-said"></p>
        <fieldset><legend>2. Its scale: either will do</legend>
          <div class="fig-pair"><label for="fig-bar">Scale bar's length</label><input id="fig-bar" type="text" autocomplete="off" placeholder="500 m or 5 km"></div><p class="fig-said" data-for="bar"></p>
          <div class="fig-pair"><label for="fig-scale">Printed scale</label><span class="fig-ratio">1:<input id="fig-scale" type="text" inputmode="numeric" autocomplete="off" placeholder="10,000"></span></div><p class="fig-said" data-for="scale"></p>
          <div class="fig-pair fig-paper"><label for="fig-sheet">Paper size</label><select id="fig-sheet"></select></div><p class="fig-said" data-for="paper"></p>
          <p class="fig-bar-said" role="status"></p>
          <div class="fig-ask" role="group" hidden></div>
          <button type="button" class="chip" data-op="bar" hidden>Click the bar's ends myself</button>
        </fieldset>
        <p class="fig-problem" role="alert" hidden></p>
        <div class="pick"><button type="submit" class="primary" data-op="place" disabled>Put it on the map</button></div>
        <p class="fig-missing quiet"></p>
        <div class="fig-wait" hidden><progress max="1" value="0"></progress><p role="status"></p></div>
      </form>
    </div>
    <div class="fig-placed" hidden>
      <p class="fp-rec fig-doubt" hidden><span class="badge">Not sure</span> <span class="why"></span></p>
      <p class="quiet fig-check" hidden></p>
      <p class="fp-size fig-where"></p>
      <label class="fig-fade">How solid <input type="range" min="0" max="100" value="70" aria-label="How solid your plan is on the map"></label>
      <div class="pick fig-accept" hidden><button type="button" data-op="accept">It's in the right place</button><button type="button" data-op="again">Change the place or scale</button></div>
      <div class="fig-site" hidden>
        <p class="fig-step">Now the site</p>
        <p class="fig-line-said" role="status"></p>
        <p class="fp-caveat fig-line-doubt" hidden></p>
        <p class="fp-error fig-error" role="alert" hidden></p>
        <div class="pick"><button type="button" class="primary" data-op="figure-keep" hidden>Use as the site</button><button type="button" data-op="draw">Draw it myself</button><button type="button" data-op="again">Change the place or scale</button></div>
      </div>
      <p class="quiet">Matched to OpenStreetMap, © OpenStreetMap contributors (ODbL).</p>
    </div>
    <div class="fig-saved" hidden>
      <p class="fig-step" role="status"></p>
      <label class="fig-name">Its name<input id="fig-name" type="text" maxlength="60" autocomplete="off"></label>
      <p class="fig-saved-where"></p>
      <label class="fig-fade">Your plan <input type="range" min="0" max="100" value="45" aria-label="How solid your plan is on the map"></label>
      <div class="pick"><button type="button" class="primary" data-op="done">Done</button></div>
    </div>
    <button type="button" class="chip" data-op="copy" hidden>Copy the details</button>`;
  document.body.append(dlg);
  dlg.whereIs = (fx, fy) => lonLatOf(S.record, turned(S.record, [[fx * S.size[0] - 0.5, fy * S.size[1] - 0.5]]))[0]; // for the browser checks: where a point of the placed figure lies
  dlg.querySelectorAll('[data-op="bar"]').forEach((b) => { b.textContent = byTouch(b.textContent); });
  q(".paste-key").textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘V" : "Ctrl+V";
  q("#fig-sheet").append(...["", ...Object.keys(SHEETS_MM)].map((v) => Object.assign(document.createElement("option"), { value: v, textContent: v || "–" })));
  const file = q('input[type="file"]');
  const on = (op, fn) => dlg.querySelectorAll(`[data-op="${op}"]`).forEach((b) => b.addEventListener("click", fn));
  on("close", byHand); on("done", close); on("choose", () => file.click()); on("paste", pasteButton); on("turn", () => show({ turn: (S.turn + 1) % 4 })); on("whole", () => zoom(null)); on("prev", () => show({ page: S.page - 1 })); on("next", () => show({ page: S.page + 1 }));
  on("all", choosePage); on("bigger", () => { const big = dlg.classList.toggle("big"); q('[data-op="bigger"]').setAttribute("aria-pressed", String(big)); q('[data-op="bigger"]').textContent = big ? "Smaller" : "Bigger"; if (S?.size) zoom(null); });
  on("bar", () => { S.bar = null; S.ends = []; S.mode = "bar"; paint(); }); on("copy", copy); on("here", useMiddle); on("suggested", () => setCountry(S.suggested)); q("#fig-country").addEventListener("change", (e) => setCountry(e.target.value)); on("read", readIt); on("read-no", () => { S.noCopy = true; paint(); q("#fig-place").focus(); });
  on("accept", () => { S.accepted = true; toSite(); }); on("again", () => { offMap(); paint(); q("#fig-place").focus(); }); on("figure-keep", keep); on("draw", drawIt);
  dlg.querySelectorAll(".fig-fade input").forEach((i) => i.addEventListener("input", () => fadeFigurePicture(+i.value / 100)));
  file.addEventListener("change", async () => { const f = file.files[0]; file.value = ""; if (f) load({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); });
  dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); byHand(); } });
  q(".fig-form").addEventListener("submit", (e) => { e.preventDefault(); if (!q('[data-op="place"]').disabled) place(); });
  q("#fig-scale").addEventListener("input", () => setField("scale", +q("#fig-scale").value.replace(/^1\s*:/, "").replace(/[,\s]/g, "") || null, "typed"));
  q("#fig-sheet").addEventListener("change", () => setField("paper", q("#fig-sheet").value || null, "typed"));
  let wait = null;
  q("#fig-bar").addEventListener("input", () => { mark("bar", "typed"); clearTimeout(wait); wait = setTimeout(barTyped, 400); });
  q("#fig-bar").addEventListener("change", () => { clearTimeout(wait); barTyped(); });
  let asking = null;
  q("#fig-place").addEventListener("input", () => { setField("place", null, "typed"); S.typed = q("#fig-place").value.trim(); clearTimeout(asking); asking = setTimeout(findPlace, 280); });
  q("#fig-place").addEventListener("keydown", (e) => { if (e.key !== "Enter") return; e.preventDefault(); const b = q(".fig-found button"); if (b) b.click(); else { clearTimeout(asking); findPlace({ first: true }); } });
  q(".fig-view").addEventListener("click", clicked);
}

export const isOpen = () => !!dlg && !dlg.hidden;
export function open(file = null, otherwise = null) {
  if (!dlg) build();
  dlg.hidden = false;
  if (PHONE()) setSheet(false);
  if (!q(".fig-saved").hidden) letGo();
  if (file) { load(file); unused = otherwise; } else if (!S) { blank(); q('[data-op="choose"]').focus(); }
}
const problem = (t, box = S ? ".fig-form .fig-problem" : ".fig-start .fig-problem") => { const p = q(box); p.hidden = !t; p.textContent = byTouch(t || ""); };
function blank(why = "") { q(".fig-start").hidden = false; q(".fig-opening").hidden = q(".fig-choose").hidden = true; q(".fig-body").hidden = q(".fig-placed").hidden = q('[data-op="copy"]').hidden = true; q(".fp-file").textContent = ""; problem(why, ".fig-start .fig-problem"); }
// The figure off the map again: its picture, its outline and the click it was waiting for. The figure itself stays in hand.
function offMap() { takeClicks(null); hideMapHint(); hideFigurePicture(); showSiteFileShapes([]); W.drawnOver = null; if (S?.drawing) { S.drawing = false; setMode("select"); } if (S) S.placed = S.record = S.ground = null; }
function letGo() { offMap(); W.planShown = W.planNamed = null; if (dlg) q(".fig-saved").hidden = true; S?.worker?.stop(); S?.picker?.stop(); S?.pdf?.close(); S = null; if (dlg) { q(".fig-choose").hidden = true; dlg.classList.remove("on-map", "big"); const c = q("canvas"); c.width = c.height = 0; q(".fig-form").reset(); q(".fig-found").hidden = true; placeSaid(""); } }
// Closed by the person, with no site made: what else the file could be used for is offered now.
function byHand() { const f = unused; close(); f?.(); }
export function close() { letGo(); unused = null; if (dlg) dlg.hidden = true; expandSheet(); }
// The button, for browsers and people the keys don't suit. The clipboard is read only on this press.
async function pasteButton() {
  try {
    for (const item of await navigator.clipboard.read()) { const type = item.types.find((t) => /^image\/(png|jpeg|webp)$/.test(t)); if (type) { load({ name: null, bytes: new Uint8Array(await (await item.getType(type)).arrayBuffer()) }); return; } }
    problem("There's no picture on the clipboard. Copy a screenshot first, then press this again.");
  } catch { problem("This browser didn't let the page read the clipboard. Click the map and paste with the keys, or choose a file."); }
}

// ---- the figure
async function load({ name, bytes }) {
  letGo(); blank(""); unused = null;
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  const mine = (S = { name, isPdf, page: 1, turn: 0, scale: null, sheet: null, bar_m: null, bar: null, ends: [], start: null, mode: "line", trace: null, z: null, seq: 0, copy: null, noCopy: false, country: null, countryFrom: null, suggested: null, picker: null, choosing: false, typedIn: {}, copiedIn: {} });
  q(".fp-file").textContent = name || "A pasted picture"; q(".fig-start").hidden = true; q(".fig-opening").hidden = false;
  try {
    if (isPdf) { mine.pdf = await openPdf(bytes); mine.pages = mine.pdf.doc.numPages; } else { mine.blob = new Blob([bytes]); mine.pages = 1; }
    if (S !== mine) { mine.pdf?.close(); return; }
    suggestCountry(mine);
    if (mine.pages >= LONG) { mine.picker = pagePicker(q(".fig-choose"), { doc: mine.pdf.doc, pages: mine.pages, onPick: pagePicked }); choosePage(); } else await show({});
  } catch (e) { if (S === mine) { letGo(); blank(`${name || "That picture"} couldn't be opened: ${isPdf ? e.message : "it isn't a picture this browser can read"}.`); } }
}
// A longer PDF: its pages to choose from, first and whenever "All pages" is pressed. The page that was open stays as it was until another is chosen.
function choosePage() {
  if (S.placing) return;
  S.choosing = true; dlg.classList.remove("big"); q('[data-op="bigger"]').setAttribute("aria-pressed", "false"); q('[data-op="bigger"]').textContent = "Bigger";
  q(".fig-opening").hidden = q(".fig-start").hidden = true; q(".fig-choose").hidden = false; paint();
  S.picker.show(S.ready ? S.page : null); dlg.scrollTop = 0;
  if (!COARSE()) q("#fig-number").focus({ preventScroll: true }); // not on a phone: the keyboard would cover the pictures
}
async function pagePicked(page) {
  const mine = S;
  if (!mine?.choosing) return;
  mine.choosing = false; q(".fig-choose").hidden = true;
  const again = page === mine.page && mine.ready;
  if (!again) { q(".fig-opening").hidden = !!mine.size; paint(); }
  await mine.picker.rest(); // one page drawn at a time: the small pictures stop first
  if (S !== mine || mine.choosing) return;
  if (again) { paint(); if (!mine.z) zoom(null); return; }
  try { await show({ page }); } catch (e) { if (S === mine) { hint(""); problem(`That page couldn't be opened: ${e.message}.`); } }
}
// Draws the page (another page, or turned), and gives the picture to a worker of its own.
async function show({ page = S.page, turn = S.turn }) {
  const mine = S, seq = ++mine.seq;
  if (page < 1 || page > mine.pages) return;
  const moved = page !== mine.page;
  Object.assign(mine, { page, turn, trace: null, click: null, bar: null, ends: [], record: null, ground: null, placed: null, accepted: false, trust: null, ready: false, mode: "line", reading: false, looking: false, placing: false });
  if (moved) forgetPage();
  q(".fig-start").hidden = q(".fig-opening").hidden = true; q(".fig-body").hidden = false; problem(""); hint("Opening the page…"); paint();
  const d = mine.isPdf ? await drawPage(mine.pdf.doc, page, { turn, lines: true }) : await drawPicture(mine.blob, { turn });
  if (S !== mine || mine.seq !== seq) return;
  if (d.why) { problem(`${cap(d.why)}.`); hint(""); return; }
  const { im } = d, c = q("canvas");
  mine.size = [im.w, im.h]; mine.dpi = d.dpi || null;
  c.width = im.w; c.height = im.h; c.getContext("2d").putImageData(new ImageData(im.d, im.w, im.h), 0, 0);
  mine.worker?.stop(); mine.worker = startFigure();
  try { await mine.worker.load(im, d.strokes || null); } catch (e) { if (S !== mine || mine.seq !== seq) return; throw e; } // stopped: another page, or closed
  if (S !== mine || mine.seq !== seq) return;
  mine.ready = true;
  zoom(null);
  if (PHONE() && !q('[data-op="read"]').parentElement.hidden) q(".fig-copy").scrollIntoView({ block: "end" }); // a question on a phone has to show its buttons
  if (mine.bar_m) await findBar(); else paint();
}

// ---- looking at it: the whole page, or close enough to click a line
const whole = () => { const v = q(".fig-view"); return Math.min(v.clientWidth / S.size[0], (v.clientHeight || 220) / S.size[1], 1.5); };
const closeUp = () => (COARSE() ? 2.5 : 2);
function zoom(at) {
  S.z = at ? closeUp() : null;
  const z = S.z || whole(), sheet = q(".fig-sheet"), v = q(".fig-view");
  sheet.style.width = `${S.size[0] * z}px`; sheet.style.height = `${S.size[1] * z}px`;
  if (at) { v.scrollLeft = at[0] * z - v.clientWidth / 2; v.scrollTop = at[1] * z - v.clientHeight / 2; }
  q('[data-op="whole"]').hidden = !at;
  paint();
}
// A click on the figure in the panel: only for the scale bar's ends. The site's line is clicked on the map, once the figure is there.
async function clicked(e) {
  if (!S?.ready || S.placing || S.reading || S.placed) return;
  // a click's position comes in whole screen pixels: the middle of the one clicked
  const b = q("canvas").getBoundingClientRect(), m = (v) => (Number.isInteger(v) ? v + 0.5 : v), z = b.width / S.size[0], p = [(m(e.clientX) - b.left) / z - 0.5, (m(e.clientY) - b.top) / z - 0.5];
  if (p[0] < 0 || p[1] < 0 || p[0] > S.size[0] - 1 || p[1] > S.size[1] - 1) return;
  if (S.z && S.mode !== "bar") { zoom(null); return; }
  if (!S.z && whole() < closeUp() * 0.8) { zoom(p); return; } // the first click goes close, the second one picks
  if (S.mode !== "bar") return;
  S.ends.push(p);
  if (S.ends.length === 2) { const px = Math.hypot(S.ends[0][0] - S.ends[1][0], S.ends[0][1] - S.ends[1][1]); if (px < 10) { S.ends = []; problem("Those two clicks are almost in the same place. Click one end of the bar, then the other."); } else { S.bar = { px, clicked: true }; S.mode = "line"; problem(""); barTyped({ again: true }); } }
  zoom(null);
}

// ---- filling the form, by hand or from a copy
// The one way a value gets into the form. The code that finds the bar, asks for its unit and compares the scales runs whichever it was, and what the
// person has typed is never written over. value: a scale's number; a paper size; a bar's { m, text }; a place's { lonlat, text }; null for none.
const BOX = { scale: "#fig-scale", paper: "#fig-sheet", bar: "#fig-bar", place: "#fig-place" };
const SET = {
  scale: (v) => { S.scale = v; changedScale(); },
  paper: (v) => { S.sheet = v; changedScale(); },
  bar: (v) => { S.bare = v?.bare || null; setBar(v?.m || null, { again: v?.again }); },
  place: (v) => { S.start = v?.lonlat || null; S.typed = null; countryFollows(); paint(); },
};
const mark = (name, source) => { S.typedIn[name] = source === "typed" && !!q(BOX[name]).value; S.copiedIn[name] = source === "copied"; };
function setField(name, value, source) {
  if (source === "copied") { if (S.typedIn[name]) return false; q(BOX[name]).value = value.text ?? (name === "scale" ? value.toLocaleString("en-GB") : value); }
  mark(name, source);
  SET[name](value);
  return true;
}
// Another page: its scale and bar are its own, as is anything a copy of the last page filled in. A place the person gave stays.
function forgetPage() {
  for (const k of ["scale", "bar", ...["paper", "place"].filter((k) => S.copiedIn[k])]) { q(BOX[k]).value = ""; S.typedIn[k] = S.copiedIn[k] = false; }
  S.scale = S.bar_m = null; if (!q(BOX.paper).value) S.sheet = null; if (!q(BOX.place).value) S.start = null;
  S.copy = null; q(".fig-found").hidden = true; placeSaid("");
}
// Reads the page once, on the person's press. The copy belongs to this figure and this page: here() is asked after every wait, so a reply that comes
// after they've closed the panel, gone to another page or pressed "Put it on the map" is let go. Turning the page doesn't change what's printed on it.
async function readIt() {
  const mine = S, t0 = performance.now();
  if (!mine?.ready || mine.placing || mine.copy?.read || /reading|names/.test(mine.copy?.state)) return;
  const c = (mine.copy = { state: "reading", page: mine.page, at: new Date().toISOString() }), here = () => S === mine && mine.copy === c;
  paint();
  try {
    c.picture = await C.pictureOf(q("canvas"), CONFIG.modelSees);
    if (!here()) return; // nothing has been sent
    const [got, text] = await Promise.all([C.askForCopy(c.picture, { proxyUrl: CONFIG.proxyUrl, ownKey: getUserKey() }), mine.isPdf ? pageText(mine.pdf.doc, c.page) : ""]);
    delete c.picture.data;
    logCopy("read", c, { got, seconds: (performance.now() - t0) / 1000, dropped: !here() });
    if (!here()) return;
    Object.assign(c, { read: C.readCopy(got.copy), text, skill: got.skill, model: got.model });
  } catch (e) {
    logCopy("not read", c, { why: e instanceof LimitReached ? e.code : e.code || e.status || "failed", seconds: (performance.now() - t0) / 1000 });
    if (!here()) return;
    c.state = "failed"; c.picture = null; c.why = e instanceof LimitReached ? e.message : ""; paint(); return;
  }
  const { read } = c;
  if (read.empty) { c.state = "empty"; paint(); return; }
  c.state = "names";
  if (read.scale) setField("scale", read.scale.n, "copied");
  if (read.paper && !mine.isPdf) { // a PDF's page has a size of its own, and that's used
    if (SHEETS_MM[read.paper.size]) setField("paper", read.paper.size, "copied"); else read.unused.push({ field: "paper size", said: read.paper.said, why: "it isn't in the list below" });
  }
  if (read.bar) setField("bar", { m: read.bar.m, text: read.bar.text }, "copied");
  paint();
  for (let i = 0; i < 400 && here() && (mine.looking || !mine.ready); i++) await new Promise((ok) => setTimeout(ok, 50)); // the bar's length on the page says how wide the figure is
  if (here() && !mine.typedIn.place) await fillPlace(mine, c, here);
  if (here()) { c.state = "done"; paint(); }
}
// The country is asked for when the figure is added, with a guess from where the map is looking. A guess is only offered: nothing is read by it until they take it.
async function suggestCountry(mine) {
  const v = viewCentre(); if (!figureCopying() || !v || v.zoom < 5) return;
  for (const k of Object.keys(C.COUNTRIES)) if (await inside(v.lonlat, k).catch(() => false)) { if (S === mine) { mine.suggested = k; paint(); } return; }
}
// In that country, by its real outline, or within 3 km of it: the outlines are good to about a kilometre, and a coastal map's middle can be in the sea.
async function inside(lonlat, k) {
  const [layer, names] = C.COUNTRIES[k].in || []; if (!layer) return false;
  for (const p of [lonlat, ...[0, 90, 180, 270].map((d) => M.destination(lonlat, 3, d))]) if (names.includes(countryAt(await host.ref.near(layer, [...p, ...p]), p)?.name)) return true;
  return false;
}
// Once there's a place, it says which country: asking for it would be asking twice (U27). What the person chose stands.
async function countryFollows() {
  const mine = S, at = mine.start;
  if (mine.country && mine.countryFrom !== "place") return;
  const k = at && figureCopying() ? await countryOf(at).catch(() => null) : null;
  if (S !== mine || mine.start !== at || (mine.country && mine.countryFrom !== "place")) return;
  mine.country = k; mine.countryFrom = k && "place"; q("#fig-country").value = k || ""; paint();
}
// By the outlines themselves; only where they say sea is a coast's 3 km allowed, or a place just over a border would be given the wrong side of it.
async function countryOf(lonlat) {
  const at = async (layer) => countryAt(await host.ref.near(layer, [...lonlat, ...lonlat]), lonlat)?.name, uk = await at("uk-areas"), all = Object.keys(C.COUNTRIES);
  if (uk) return all.find((k) => C.COUNTRIES[k].in?.[1].includes(uk)) || "other";
  const name = await at("countries");
  if (name && name !== "United Kingdom") return all.find((k) => C.COUNTRIES[k].in?.[1].includes(name)) || "other";
  for (const k of all) if (await inside(lonlat, k)) return k;
  return name ? "other" : null;
}
async function setCountry(k) {
  const mine = S, c = mine.copy; mine.countryFrom = null; mine.country = k || null; q("#fig-country").value = k || ""; paint();
  if (c?.finds && !mine.typedIn.place && !mine.placing) { await settlePlace(mine, c, () => S === mine && mine.copy === c && mine.country === (k || null)); if (S === mine) paint(); }
}
// Where it is, from what's printed: a position, or the spot where its names lie together. Looked up with no pull towards the map in view.
async function fillPlace(mine, c, here) {
  let photon = true;
  const found = await C.lookUp(c.read.names, async (name) => {
    if (!here() || mine.typedIn.place) return []; // moved on: no more is asked
    if (photon) try { return await suggestPlaces(name, { fetchFn: host.fetchFn, limit: C.HITS }); } catch { photon = false; }
    return (await searchNominatim(name, { fetchFn: host.fetchFn, limit: C.HITS, headers: host.headers })).map(plainHit);
  });
  if (!here() || mine.typedIn.place) return;
  c.finds = found.finds; c.down = found.down;
  const k = mine.country; await settlePlace(mine, c, () => here() && mine.country === k);
}
async function settlePlace(mine, c, here) {
  const at = mine.country ? await Promise.all(c.read.at.map((a) => (a.bare ? C.readIn(mine.country, a, { toWgs84: async (p, code) => (await gridToWgs84([p], code, { grids: host.grids, geodesy: fileGeodesy })).lonlat[0], inside }) : a))) : c.read.at;
  if (!here() || mine.typedIn.place || mine.placing) return;
  if (mine.copiedIn.place) { q(BOX.place).value = ""; mark("place", ""); SET.place(null); } // it was filled by the last answer
  const g = given(), px = Math.max(pixelSize(g) || 0, pixelSize({ scale: g.scale, dpi: g.dpi }) || 0), r = C.placeFrom({ at, finds: c.finds }, C.widthOf(px, Math.max(...mine.size)));
  mine.asked = (mine.asked || 0) + 1; // a search that was on its way for the box doesn't write over this
  if (r.fill) { c.place = r.fill; setField("place", { lonlat: r.fill.lonlat, text: r.fill.value }, "copied"); q(".fig-found").hidden = true; }
  else {
    c.place = { needs: r.needs, line: c.down && !r.needs ? "The place search didn't answer, so the names couldn't be looked up. Type a place near it." : r.why || (c.read.names.length ? "None of the names on it were found. Type a place near it." : "No place is printed on it that could be read. Type one near it."), checked: null };
    showFound(r.list, (h) => { mine.typedIn.place = false; c.place = { line: "You picked it from what's printed on the plan.", checked: "you picked it" }; setField("place", { lonlat: h.lonlat, text: [h.name, h.printed ? "" : h.where].filter(Boolean).join(", ") }, "copied"); });
  }
}
const plainHit = (c) => ({ name: c.name, where: c.place || c.extra?.place || "", kind: "", lonlat: c.lonlat });
// Do the bar and the printed scale, as they stand on this page, say the same? null: there's only one of them to go on.
const agrees = (g = given()) => (S.size && pixelSize({ scale: g.scale, dpi: g.dpi }) && pixelSize({ bar_m: g.bar_m, barPx: g.barPx }) ? !scalesDiffer(g) : null);
const pageMm = () => (S.isPdf && S.dpi ? (Math.max(...S.size) / S.dpi) * 25.4 : null);
// What's said under each box a copy filled, and what was checked: { scale, paper, bar, place }, each { line, checked } or null.
function saidOfCopy() {
  const c = S.copy, r = c?.read, on = S.copiedIn;
  if (!r) return {};
  const a = agrees(), mm = pageMm(), own = mm && C.paperAt(mm), wait = S.looking ? { line: "Copied. Checking it…", checked: null } : null;
  return {
    scale: on.scale ? wait || C.saidOfScale(r.scale, { agrees: a, text: S.isPdf ? C.scaleInText(r.scale.n, c.text, { page_mm: mm, paper: r.paper?.size }) : null }) : null,
    paper: on.paper ? wait || C.saidOfScale(r.paper, { agrees: a }) : S.isPdf && S.scale && r.paper && r.paper.size !== own && !S.sheet ? { line: `The plan says it's ${r.paper.said}, but this PDF's page is ${own || "another size"}. The page's own size is used: compare the scale with the plan.`, checked: null } : null,
    bar: on.bar ? wait || C.saidOfBar(r.bar, { agrees: a, text: S.isPdf ? C.barInText(r.bar.labels, c.text) : null }) : null,
    place: c.place && (on.place || !S.start) && !S.typedIn.place ? c.place : null,
  };
}
function paintCopy() {
  const c = S.copy, offered = figureCopying() && !S.placing && !S.placed, asking = offered && S.ready && !S.noCopy && (!c || c.state === "failed");
  q(".fig-copy").hidden = !offered || !(asking || c);
  q(".fig-where-in").hidden = !offered || !S.ready || S.noCopy; q(".fig-where-in").classList.toggle("asked", c?.place?.needs === "country" && !S.start);
  const sug = q('[data-op="suggested"]'); sug.hidden = !S.suggested || !!S.country; sug.textContent = S.suggested ? `${C.COUNTRIES[S.suggested].name}?` : "";
  q(".fig-copy-ask").hidden = !asking || !!c; q('[data-op="read"]').parentElement.hidden = q(".fig-copy-turn").hidden = !asking;
  q('[data-op="read"]').textContent = c ? "Try again" : "Read it for me";
  const not = c?.read?.unused || [];
  q(".fig-copy-said").textContent = !c ? "" : c.state === "reading" ? "Reading it… Usually a few seconds." : c.state === "failed" ? `It couldn't be read. Fill it in below.${c.why ? ` ${c.why}` : ""}` : c.state === "empty" ? "Nothing I could read. Fill it in below."
    : `${c.state === "names" ? "Filled in below. Looking up where it is…" : "Filled in below from what's printed on it. Change anything that's wrong."}${not.length ? ` Not used: ${not.slice(0, 3).map((u) => `${u.field === "bar" ? "a scale bar" : `the ${u.field}`} “${u.said}” (${u.why})`).join("; ")}.` : ""}`;
  const said = saidOfCopy();
  for (const p of dlg.querySelectorAll(".fig-said")) { const v = said[p.dataset.for]; p.textContent = v?.line || ""; p.classList.toggle("checked", !!v?.checked); }
  if (said.place) q(".fig-place-said").textContent = said.place.line;
}
// What was copied and what became of it, for the site's own record and "Copy the details".
function copiedRecord() {
  const c = S.copy;
  if (!c?.read || !c.picture) return null;
  const said = saidOfCopy(), on = S.copiedIn;
  return C.recordOf(c, { scale: S.scale, paper: S.sheet || (S.isPdf ? "the PDF page's own" : null), bar: S.bar_m && `${S.bar_m} m`, place: S.from?.picked || q("#fig-place").value.trim() || null }, { ...on, paper: on.paper || (S.isPdf && !S.sheet) }, Object.fromEntries(Object.entries(said).map(([k, v]) => [k, v?.checked])), S.countryFrom ? null : S.country);
}
// The log keeps that a page was read, its size, what it cost and which boxes it filled; never the picture or a copied value (invariant 7).
function logCopy(outcome, c, { got = null, why = null, seconds, dropped = false }) {
  const r = got && C.readCopy(got.copy), filled = r ? ["scale", "paper", "bar"].filter((k) => r[k]).concat(r.at.length ? ["position"] : [], r.names.length ? ["names"] : []) : [];
  sessionLog.push({ at: new Date().toISOString(), user: "[asked the AI to read a map figure]", events: [{ figure_read: { outcome, ...(why ? { why } : {}), ...(dropped ? { dropped: true } : {}), size: c.picture ? [c.picture.w, c.picture.h] : null, bytes: c.picture?.bytes ?? null, usage: got?.usage || null, skill: got?.skill || null, seconds: Math.round(seconds * 10) / 10, copied: filled } }], reply: `[${outcome}]` });
}

// ---- where it is, and how big
const placeSaid = (t) => { q(".fig-place-said").textContent = t || "Within a mile or so if you can. Names go to OpenStreetMap's place search (Photon, or Nominatim if that's down)."; };
async function findPlace({ first = false } = {}) {
  const text = q("#fig-place").value.trim(), box = q(".fig-found"), mine = S, n = (mine.asked = (mine.asked || 0) + 1);
  const c = parseCoordinates(text);
  const give = (lonlat) => { const words = mine.typed; setField("place", { lonlat }, "typed"); mine.typed = words; }; // what they typed is kept beside what it was read as
  if (c) { box.hidden = true; placeSaid(""); give([c.lon, c.lat]); return; }
  if (text.length < 2) { box.hidden = true; return; }
  let got = [], down = false;
  const v = viewCentre(), limit = PHONE() ? 3 : 5;
  try { got = await suggestPlaces(text, { near: v?.lonlat, zoom: v?.zoom, fetchFn: host.fetchFn, limit }); }
  catch { // Photon is one public server. OpenStreetMap's own search (Nominatim) forbids search-as-you-type, so it's asked only on Enter
    down = true;
    if (first) try { got = (await searchNominatim(text, { fetchFn: host.fetchFn, limit, headers: host.headers })).map(plainHit); down = false; } catch { /* both down: said below */ }
  }
  if (S !== mine || n !== mine.asked) return;
  const pick = (s) => { q("#fig-place").value = [s.name, s.where].filter(Boolean).join(", "); box.hidden = true; give(s.lonlat); };
  if (first && got.length === 1) { pick(got[0]); return; }
  showFound(got, pick);
  placeSaid(down ? !first ? "The place search isn't answering. Press Enter to try another one, or type coordinates (55.97, -3.60) or a grid reference." : "The place search didn't answer. Try again in a moment, or type coordinates (55.97, -3.60) or a grid reference." : !got.length && text.length > 3 ? "Nothing found by that name. Try a nearby village, or coordinates." : "");
}
function showFound(list, pick) {
  const box = q(".fig-found");
  box.replaceChildren(...list.map((s) => { const b = el("button"); b.type = "button"; b.setAttribute("role", "option"); b.append(el("b", s.name), el("span", [s.kind, s.where].filter(Boolean).join(" · "))); b.addEventListener("click", () => { box.hidden = true; pick(s); }); return b; }));
  box.hidden = !list.length;
}
function useMiddle() {
  const v = viewCentre();
  if (!v || v.zoom < 9) { placeSaid("Move the map to roughly where the plan is first, close enough to see its roads, then press it again."); return; }
  S.asked = (S.asked || 0) + 1; q("#fig-place").value = "The middle of the map"; q(".fig-found").hidden = true; placeSaid(""); setField("place", { lonlat: v.lonlat }, "typed");
}
function changedScale() { S.trust = null; if (S.bar_m && !S.bar && !S.ends.length && !S.looking) S.mode = byScale() ? "line" : "bar"; barTyped({ again: true }); paint(); }
const byScale = () => pixelSize({ scale: S.scale, dpi: S.size && dpiOf(S) });
// The bar's length as typed. A bare number takes its unit from the printed scale once the bar is measured, or is asked about.
function barTyped({ again = false } = {}) {
  if (!S) return;
  const t = q("#fig-bar").value.trim(), n = /^[\d.,\s]+$/.test(t) ? +t.replace(/[,\s]/g, "") : null, bare = n > 0 ? bareLength(n, { scale: S.scale, dpi: S.size && dpiOf(S), barPx: S.bar?.px }) : null;
  if (again && !bare) return;
  const km = bare ? null : U.lengthsIn(t)[0]?.km, m = bare ? (S.unit && S.unit.n === n ? n * S.unit.k : bare.m) : km > 0 ? km * 1000 : null;
  setField("bar", { m, bare: bare && !(S.unit?.n === n) ? { ...bare, n } : null, again }, "typed");
}
function setBar(m, { again = false } = {}) {
  if (m === S.bar_m) { paint(); return; }
  if (!again) S.trust = null;
  S.bar_m = m;
  if (!m) { S.mode = "line"; S.bar = null; S.ends = []; }
  if (m && S.ready && !S.bar) findBar(); else { S.looking = false; paint(); }
}
async function findBar() {
  const mine = S, seq = mine.seq, m = mine.bar_m;
  mine.looking = true; paint();
  const b = await mine.worker.bar(m).catch(() => null);
  if (S !== mine || mine.seq !== seq || mine.bar_m !== m) return;
  mine.looking = false;
  if (b) { mine.bar = { px: b.box[2] - b.box[0], box: b.box }; mine.mode = "line"; } else { mine.bar = null; mine.ends = []; mine.mode = byScale() ? "line" : "bar"; } // the printed scale will do: don't take the next click for a bar's end
  if (b) barTyped({ again: true });
  paint();
}

// ---- the words and the marks
const hint = (t) => { q(".fig-hint").textContent = byTouch(t); };
const given = () => ({ scale: S.scale, dpi: S.size && dpiOf(S), bar_m: S.bar_m, barPx: S.bar?.px });
function askFor(choices) {
  const box = q(".fig-ask"); box.hidden = !choices.length;
  const key = choices.map(([t, , on]) => `${t}${on ? "*" : ""}`).join("|");
  if (box.dataset.key === key) return; // leaving the box above repaints: a button replaced under the pointer never hears its click
  box.dataset.key = key;
  box.replaceChildren(...choices.map(([t, fn, on]) => { const b = el("button", t, `chip${on ? " on" : ""}`); b.type = "button"; b.setAttribute("aria-pressed", String(!!on)); b.addEventListener("click", fn); return b; }));
}
function paint() {
  if (!S || !dlg) return;
  const g = given(), size = S.size && pixelSize(g), differ = S.size && scalesDiffer(g), asked = S.bare && !S.bare.sure && S.bar;
  q(".fig-body").hidden = !S.size && (!q(".fig-start").hidden || !q(".fig-opening").hidden) || S.choosing || !!S.placed; q(".fig-placed").hidden = !S.placed; dlg.classList.toggle("on-map", !!S.placed); if (S.placed) dlg.classList.remove("big");
  q(".fig-pages").hidden = S.pages < 2; q('[data-op="all"]').hidden = !S.picker; q('[data-op="all"]').disabled = !!S.placing; q(".fig-page").textContent = `Page ${S.page} of ${S.pages}`;
  // While it's being placed nothing it's placed from can change; closing still stops it.
  for (const b of dlg.querySelectorAll('.fig-form input, .fig-form select, .fig-ask button, [data-op="turn"], [data-op="here"]')) b.disabled = !!S.placing;
  q('[data-op="prev"]').disabled = S.page <= 1 || !!S.placing; q('[data-op="next"]').disabled = S.page >= S.pages || !!S.placing;
  q(".fig-paper").hidden = !S.scale; q("#fig-sheet").options[0].textContent = S.isPdf ? "As this page" : "Not known";
  const ratio = (px) => `1:${(+((px * 1000 * g.dpi) / 25.4).toPrecision(3)).toLocaleString("en-GB")}`;
  q(".fig-bar-said").textContent = S.looking ? "Looking for the bar…" : asked ? `Is that bar ${S.bare.n} metres long, or ${S.bare.n} kilometres?` : differ ? `These don't agree: the bar makes it ${ratio(differ.bar)}, and ${S.copiedIn.scale ? "the scale printed on it is" : "you gave"} 1:${S.scale.toLocaleString("en-GB")}. If the bar has a piece left of zero, give its full length. Which should be used?`
    : !S.bar_m ? (S.scale && !S.isPdf && !S.sheet ? "A picture's printed scale needs its paper size too (if it shows the whole sheet), or use the scale bar." : "") : S.bar ? `${S.bar.clicked ? "Measured from your two clicks" : "Found the bar: it's marked on the plan"}${S.bare?.sure && S.bare.unit !== "m" ? `, and read as ${S.bare.n} ${S.bare.unit}` : ""}.` : S.mode === "line" ? "Couldn't find the bar, so the printed scale is used." : S.ends.length ? "Now click its other end." : "Couldn't find the bar. Click one end of it on the plan, then the other.";
  q(".fig-bar-said").textContent = byTouch(q(".fig-bar-said").textContent);
  q(".fig-bar-said").classList.toggle("warn", !!(asked || differ) && !S.trust);
  askFor(asked ? [["m", 1], ["km", 1000]].map(([u, k]) => [`${S.bare.n} ${u}`, () => { S.unit = { n: S.bare.n, k }; barTyped({ again: true }); paint(); }]) : differ ? [["The bar", "bar"], ["The printed scale", "printed"]].map(([t, v]) => [t, () => { S.trust = v; paint(); }, S.trust === v]) : []);
  q('[data-op="bar"]').hidden = !S.bar_m || S.mode === "bar" || S.looking || S.placing;
  const need = [!S.start && "a place near it", !size && "its scale", asked && "the bar's unit", differ && !S.trust && "which scale to use"].filter(Boolean);
  q('[data-op="place"]').disabled = !!need.length || !S.ready || S.placing || S.looking;
  q('[data-op="place"]').hidden = !!S.placing; q('[data-op="place"]').parentElement.classList.toggle("ready", !q('[data-op="place"]').disabled); q(".fig-wait").hidden = !S.placing;
  q(".fig-missing").textContent = S.ready && need.length && !S.placing ? `Still needed: ${need.join(", ")}.` : "";
  q('[data-op="copy"]').hidden = !S.record || S.placing;
  if (S.ready) hint(S.placing ? "" : S.mode === "bar" ? (S.z ? `Click the ${S.ends.length ? "other " : ""}end of the scale bar.` : `Click near ${S.ends.length ? "the other" : "one"} end of the scale bar to go close.`) : S.z ? "Click again to go back out." : "Click the plan to look closer.");
  paintCopy();
  if (S.placed) paintPlaced();
  marks();
}
function paintPlaced() {
  const P = S.placed, t = S.trace, offer = offerOf(t), g = S.ground, site = P.ok || S.accepted, about = P.claimed_m ? `good to about ${U.dist(P.claimed_m / 1000)}` : "how good isn't known";
  q(".fig-doubt").hidden = P.ok; q(".fig-doubt .why").textContent = P.ok ? "" : `${cap(P.why.join("; "))}.`;
  q(".fig-check").hidden = site; q(".fig-check").textContent = site ? "" : whatToCheck(P).doubt;
  q(".fig-where").textContent = P.ok ? `On the map, ${about}.` : S.accepted ? `On the map; you said it's in the right place. If it is, it's ${about}.` : `Do its roads and rivers lie over the map's? Drag the slider to compare. If they do, it's ${about}.`;
  q(".fig-accept").hidden = site; q(".fig-site").hidden = !site;
  const said = offer ? saidOf(t, g) : [], doubts = outlineDoubts(offer, g, P.ok ? [] : P.why), size = g?.geometry ? U.area(g.area_km2) : "", cut = g?.cut_out_km2 > 0 ? ` That counts ${U.area(g.cut_out_km2)} inside it that your plan leaves out: a site here can't have a gap in it yet.` : "";
  q(".fig-line-said").textContent = S.drawing ? `Draw round the site on the map: ${TAP()} its corners, then the first one again.` : S.reading ? "Reading the line…" : !t ? `${cap(TAP())} the line round the site, away from labels. It's often red; the plan's key says which. The first ${TAP()} zooms in, then ${TAP()} the line once more. Or draw it yourself.` : !offer ? `Couldn't follow the line from there: ${whyNoOffer(t)}. ${cap(TAP())} another part of it, or draw the site yourself.`
    : doubts.length ? `Is this your site? ${size}.${cut}` : `Got it: ${size}.${said.length ? ` ${cap(said.join("; "))}.` : ""}${cut} Not right? ${cap(TAP())} the line somewhere else.`;
  q(".fig-line-said").textContent = byTouch(q(".fig-line-said").textContent);
  q(".fig-line-said").classList.toggle("warn", !!t && !offer && !S.reading && !S.drawing);
  const d = q(".fig-line-doubt"); d.hidden = !doubts.length || S.reading || S.drawing; d.textContent = doubts.length ? byTouch(`Not sure, because: ${[...doubts, ...said].join("; ")}. You can adjust it once it's a site.`) : "";
  const keepB = q('[data-op="figure-keep"]'); keepB.hidden = !offer || S.reading || S.drawing; keepB.textContent = doubts.length ? "Yes, use it as the site" : "Use as the site";
  q('[data-op="draw"]').hidden = !!S.drawing;
}
function marks() {
  const svg = q(".fig-sheet svg");
  svg.replaceChildren();
  if (!S.size) return;
  svg.setAttribute("viewBox", `-0.5 -0.5 ${S.size[0]} ${S.size[1]}`);
  const add = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); svg.append(n); }, path = (ls, shut) => ls.map((l) => `M${l.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}${shut ? "Z" : ""}`).join("");
  if (S.bar?.box) { const [a, b, c, d] = S.bar.box; add("rect", { x: a - 6, y: b - 6, width: c - a + 12, height: d - b + 12, class: "m-bar" }); }
  const r = 7 / (S.z || whole());
  if (S.ends.length === 2 && S.bar) add("path", { d: path([S.ends], false), class: "m-bar" });
  for (const p of S.ends) add("circle", { cx: p[0], cy: p[1], r, class: "m-click" });
}

// ---- on the map
const clearOf = () => (PHONE() ? { top: Math.round(dlg.getBoundingClientRect().bottom + 12), bottom: 190 } : { right: 380 }); // what the panel and the sheet leave to see, once the panel is its final height
async function place() {
  const mine = S, seq = mine.seq, t0 = performance.now(), wait = q(".fig-wait");
  if (W.busy) { problem("Tobler is still working on your last message; try again in a moment."); return; }
  // What it's placed from is fixed now: placing waits on the network, and nothing that arrives meanwhile may change it. A copy still on its way is let go.
  const g = given(), { start, scale } = mine, bar_m = g.bar_m, bar = mine.trust === "printed" ? null : mine.bar, dpi = g.dpi, m = pixelSize(bar ? g : { scale: g.scale, dpi }), about = scale || (m * 96 * 1000) / 25.4;
  if (mine.copy && mine.copy.state !== "done") mine.copy = mine.copy.read ? { ...mine.copy, state: "done" } : null;
  mine.placing = true; problem(""); paint();
  let record = { evidence: {} }, placed;
  mine.from = { picked: q("#fig-place").value.trim(), typed: mine.typed };
  try {
    const pins = pinnedOsm(host.pins ? host : { ...host, pins: await (await fetch(asset("catalogue/pins.json"))).json() });
    record = await mine.worker.place({ printed: { scale, dpi, bar_m: bar && !bar.clicked ? bar_m : null, m_per_px: bar ? bar_m / bar.px : null }, start, near: false, market: CONFIG.osmSnapshotMarkets, pins, kinds: kindsFor(about) },
      ({ step, share }) => { if (S !== mine || mine.seq !== seq) return; wait.querySelector("progress").value = share; wait.querySelector("p").textContent = `${cap(step)}… Usually under a minute.`; });
    placed = await figureOnGround({ record, dpi, scale, size: mine.size });
  } catch (e) { placed = { ok: false, why: [`something went wrong (${e.message})`], corners: null }; }
  if (S !== mine || mine.seq !== seq) return;
  Object.assign(mine, { placing: false, record, dpi_used: dpi, scale_used: scale, trace: null, click: null, ground: null, accepted: false, drawing: false, ms: performance.now() - t0 });
  log(placed.ok ? "placed" : placed.corners ? "doubtful" : "refused", placed);
  if (!placed.corners) { mine.placed = null; mine.failed = placed; problem(whatToCheck(placed).refused); paint(); return; }
  const flat = onMercator(q("canvas"), record), blob = await new Promise((ok) => flat.canvas.toBlob(ok, "image/webp", 0.9)); // see-through round the edge, so not a JPEG; Safari makes a PNG of it
  flat.canvas.width = flat.canvas.height = 0;
  if (S !== mine || mine.seq !== seq) return;
  mine.placed = placed;
  q(".fig-fade input").value = placed.ok ? 70 : 50; // unsure: the map's own roads show through, to compare
  if (placed.ok) toSite(); else paint();
  mine.failed = null;
  showFigurePicture(URL.createObjectURL(blob), flat.corners, +q(".fig-fade input").value / 100);
  fitTo({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...placed.corners, placed.corners[0]]] } }, { maxZoom: 18, clear: clearOf() });
}
function toSite() { takeClicks(lineClicked); paint(); if (!PHONE()) q('[data-op="draw"]').focus({ preventScroll: true }); }
// A click on the map for the site's line. Far out, a pixel of the figure is less than one on the screen and a click can't be
// exact, so the first click goes close, as it did on the figure itself.
async function lineClicked(lonlat) {
  if (!S?.placed || S.reading || S.drawing) return;
  const mine = S, seq = mine.seq, [a, b] = mine.placed.corners, z = screenBetween(a, b) / mine.size[0], p = pixelAt(mine.record, lonlat);
  if (p[0] < 0 || p[1] < 0 || p[0] > mine.size[0] - 1 || p[1] > mine.size[1] - 1) return;
  if (z < 1) { flyToPoint(lonlat, mapView().zoom + Math.log2(closeUp() / z), { clear: PHONE() ? clearOf() : null }); q(".fig-line-said").textContent = `Zoomed in. Now ${TAP()} the line once more. Not in view? Drag the map.`; showMapHint(lonlat, `${cap(TAP())} the line once more`); return; }
  hideMapHint();
  Object.assign(mine, { click: p, trace: null, ground: null, reading: true }); showSiteFileShapes([]); said(""); paint();
  const slow = setTimeout(() => { if (S === mine && mine.reading) q(".fig-line-said").textContent = "It's a thin line, so I'm reading it enlarged. That can take half a minute…"; }, 5000);
  let t;
  try { t = await mine.worker.trace(p, Math.min(4, (COARSE() ? 8 : 4) / z)); // the second: how far a hand may be out, in the figure's pixels
  } catch (err) { t = { outcome: "refused", why: `the line couldn't be read (${err.message})` }; }
  clearTimeout(slow);
  const ground = offerOf(t) ? await siteOnGround({ record: mine.record, trace: t, dpi: mine.dpi_used, scale: mine.scale_used }).catch(() => null) : null;
  if (S !== mine || mine.seq !== seq || !mine.placed) return;
  mine.reading = false; mine.trace = t; mine.ground = ground;
  log(t.outcome === "site" ? "read" : ground?.geometry ? "read, not sure" : "not read", { why: [t.why].filter(Boolean), claimed_m: ground?.claimed_m });
  paint();
  if (ground?.geometry) { const f = { type: "Feature", geometry: ground.geometry, properties: { fid: "F1", label: "", picked: true, cur: true } }; showSiteFileShapes([f]); fitTo(f, { maxZoom: 17, clear: clearOf() }); }
}
const said = (t) => { const e = q(".fig-error"); e.hidden = !t; e.textContent = t; };
const doubtsTaken = (outline = []) => ({ placing: S.placed.ok ? [] : S.placed.why, outline });
function keep() {
  if (W.busy) { said("Tobler is still working; try again in a moment."); return; }
  if (!roomFor(1)) { said("There's no room for another site until you sign in: see the message in the conversation."); return; }
  const offer = offerOf(S.trace); let made;
  try { made = host.addPlace({ ...figurePlace({ file: S.name, page: S.isPdf ? S.page : null, record: S.record, trace: S.trace, ground: S.ground, accepted: doubtsTaken(outlineDoubts(offer, S.ground, S.placed.ok ? [] : S.placed.why)), copied: copiedRecord() }), status: "accepted" }); } catch (e) { said(`It couldn't be made a site: ${e.message}`); return; }
  const filled = made.origin.steps.filter((t) => /filled|simplified/.test(t));
  done(made, S.ground.claimed_m, filled.length ? ` ${cap(filled.join("; "))}.` : "");
}
function done(made, claimed_m, more = "") {
  note(`Site set from the plan: ${made.name}, good to about ${U.dist(claimed_m / 1000)}.${more} Only the outline is saved, not the plan. Ask me to screen it when you're ready.`);
  // The plan stays on the map, under the site, to compare (U27); everything else of it is let go now, and the picture on Done, on closing, or when
  // the person moves on by asking for something.
  takeClicks(null); hideMapHint(); showSiteFileShapes([]); W.drawnOver = unused = null;
  S.worker?.stop(); S.picker?.stop(); S.pdf?.close(); S = null;
  const c = q("canvas"); c.width = c.height = 0; q(".fig-form").reset();
  q(".fig-body").hidden = q(".fig-placed").hidden = q('[data-op="copy"]').hidden = true; q(".fig-saved").hidden = false;
  // Its name is asked for here, while the plan is in front of them: the file's own name is rarely the site's (Rob, 1 Jan, U28).
  const name = q("#fig-name"), step = q(".fig-saved .fig-step");
  name.value = made.name; step.textContent = "Saved as a site";
  const rename = () => { const p = places.get(made.id), to = name.value.trim(); if (p && to && to !== p.name) renameTo(p, to, "by you"); if (p) name.value = p.name; };
  name.onchange = rename; name.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); rename(); } };
  name.onfocus = () => name.select();
  W.planNamed = (p) => { if (p.id === made.id && document.activeElement !== name) name.value = p.name; }; // a drawn one is named after the nearest town a moment later
  q(".fig-saved-where").textContent = `It's in your sites${signedIn() ? "" : ", in this browser"}. Your plan is still on the map, under the outline, so you can compare them.`;
  q('.fig-saved input[type="range"]').value = 45; fadeFigurePicture(0.45);
  W.planShown = close;
  if (PHONE()) setTimeout(() => { if (!W.planShown) return; setSheet(false); fitTo(made.feature, { maxZoom: 17, clear: clearOf() }); }, 60); // the map first, to compare; Done brings the sheet and the site's card back
  q('[data-op="done"]').focus({ preventScroll: true });
}
// By hand, over the figure: the drawing tool as anywhere else; the site says what it was drawn over (js/ws/places.js onFinish).
function drawIt() {
  const mine = S;
  if (!roomFor(1)) { said("There's no room for another site until you sign in: see the message in the conversation."); return; }
  hideMapHint();
  Object.assign(mine, { drawing: true, trace: null, ground: null }); showSiteFileShapes([]); takeClicks(null); said("");
  const from = () => drawnOver({ file: mine.name, page: mine.isPdf ? mine.page : null, record: mine.record, ground: mine.placed, accepted: doubtsTaken(), copied: copiedRecord() });
  from.done = (p) => done(p, mine.placed.claimed_m);
  from.stopped = () => { if (S === mine && mine.drawing) { mine.drawing = false; W.drawnOver = null; toSite(); } };
  W.drawnOver = from;
  setMode("polygon"); paint();
}
// Which of the copied boxes the person had changed by the time it was placed: their names, never what was in them.
const changedOfCopy = () => { const f = copiedRecord()?.fields; return f ? { from_copy: Object.keys(f).filter((k) => !f[k].changed_by_the_person), changed: Object.keys(f).filter((k) => f[k].changed_by_the_person) } : {}; };
// The log keeps what happened, never the figure (invariant 7): the outcome, the reasons and the time.
function log(outcome, { why = [], claimed_m = null } = {}) { sessionLog.push({ at: new Date().toISOString(), user: "[placed a map figure]", events: [{ figure: { outcome, why, kind: S.isPdf ? "pdf" : "picture", route: S.trace?.route, claimed_m, seconds: Math.round(S.ms / 1000), ...changedOfCopy() } }], reply: `[${outcome}]` }); }
async function copy(e) {
  const b = e.currentTarget, ground = S.ground || (S.placed ? { ...S.placed } : S.failed || null), text = detailLines({ kind: S.isPdf ? `PDF page ${S.page} of ${S.pages}` : "picture", size: S.size, dpi: S.dpi, turn: S.turn, click: S.click, printed: { place: S.from?.typed || S.from?.picked, ...(S.from?.typed && S.from.typed !== S.from.picked ? { place_picked: S.from.picked } : {}), scale: S.scale, sheet: S.sheet, bar_m: S.bar_m, bar_px: S.bar?.px, bar: S.bar ? (S.bar.clicked ? "clicked" : "found") : null, trust: S.trust || undefined }, copied: copiedRecord(), trace: S.trace, record: S.record, ground, ms: S.ms, agent: navigator.userAgent }).join("\n"), was = b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { b.textContent = "Couldn't copy"; }
  setTimeout(() => { b.textContent = was; }, 1500);
}
