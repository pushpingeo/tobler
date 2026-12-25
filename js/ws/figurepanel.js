// Placing a map figure: the panel (V1, 25 Dec 2026; a trial). The person drops, pastes or picks a figure, says roughly where
// it is and its scale, and clicks the site's line; code reads the line, matches the figure to OpenStreetMap and shows the
// outline on the map with how good its position is. They keep it as a site or are told why it can't be. No model is called.
// The figure stays in this page and its worker, and is let go when the panel closes. js/figuresite.js does the joining up.
import * as U from "../units.js";
import { CONFIG } from "../config.js";
import { searchNominatim, suggestPlaces } from "../gazetteer.js";
import { parseCoordinates } from "../coords.js";
import { pinnedOsm } from "../pins.js";
import { drawPage, drawPicture, openPdf, startFigure } from "../figureplace.js";
import { kindsFor } from "../figureground.js";
import { detailLines, dpiOf, figurePlace, pixelSize, saidOf, SHEETS_MM, siteOnGround } from "../figuresite.js";
import { asset, W } from "./state.js";
import { host } from "./host.js";
import { el, note, sessionLog } from "./chat.js";
import { fitTo, showSiteFileShapes, viewCentre } from "./map.js";
import { roomFor } from "./projects.js";
import { expandSheet, setSheet } from "./sheet.js";

const COARSE = () => matchMedia("(pointer: coarse)").matches, PHONE = () => innerWidth <= 720;
const SVG = "http://www.w3.org/2000/svg";
let dlg = null, res = null, S = null; // S: the figure in hand; null when there's none

const q = (s) => dlg.querySelector(s);
function build() {
  dlg = document.createElement("dialog");
  dlg.id = "figure"; dlg.className = "dlg figure"; dlg.setAttribute("aria-labelledby", "figure-title");
  dlg.innerHTML = `
    <header class="dlg-head"><h2 id="figure-title">Place a map figure <span class="trial">Trial</span></h2><button type="button" class="dlg-close" data-op="close" title="Close" aria-label="Close">×</button></header>
    <div class="fig-start"><p><strong>Drop, paste or choose a figure.</strong></p><p class="quiet">A PDF page, or a PNG or JPG of a map with the site's boundary drawn as a solid line. It's read here in your browser and never uploaded or saved.</p>
      <button type="button" class="chip primary" data-op="choose">Choose a file</button><p class="fig-problem" role="alert" hidden></p></div>
    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" hidden>
    <div class="fig-body" hidden>
      <div class="fig-left">
        <div class="fig-tools"><button type="button" class="chip" data-op="turn">Turn it</button><button type="button" class="chip" data-op="whole" hidden>Whole page</button><span class="fig-pages" hidden><button type="button" class="chip" data-op="prev" aria-label="Previous page">‹</button><span class="fig-page"></span><button type="button" class="chip" data-op="next" aria-label="Next page">›</button></span></div>
        <div class="fig-view" tabindex="0" role="group" aria-label="The figure"><div class="fig-sheet"><canvas></canvas><svg aria-hidden="true"></svg></div></div>
        <p class="fig-hint" role="status" aria-live="polite"></p>
      </div>
      <form class="fig-form" novalidate>
        <label for="fig-place">1. A place near it</label>
        <input id="fig-place" type="text" autocomplete="off" spellcheck="false" placeholder="A village or farm, or coordinates">
        <div class="fig-found" role="listbox" aria-label="Places" hidden></div>
        <p class="quiet fig-place-said">Within a mile or so if you can. What you type goes to OpenStreetMap's place search (Photon, or Nominatim if that's down).</p>
        <fieldset><legend>2. Its scale: either will do</legend>
          <div class="fig-pair"><label for="fig-scale">Printed scale</label><span class="fig-ratio">1:<input id="fig-scale" type="text" inputmode="numeric" autocomplete="off" placeholder="10,000"></span></div>
          <div class="fig-pair fig-paper"><label for="fig-sheet">Paper size</label><select id="fig-sheet"></select></div>
          <div class="fig-pair"><label for="fig-bar">Scale bar's length</label><input id="fig-bar" type="text" autocomplete="off" placeholder="500 m"></div>
          <p class="fig-bar-said" role="status"></p>
          <button type="button" class="chip" data-op="bar" hidden>Click the bar's ends myself</button>
        </fieldset>
        <p class="fig-step">3. Click the site's line</p>
        <p class="fig-line-said" role="status">Click anywhere on the boundary, away from labels.</p>
        <p class="fig-problem" role="alert" hidden></p>
        <button type="submit" class="chip primary" data-op="place" disabled>Place it on the map</button>
        <p class="fig-missing quiet"></p>
        <div class="fig-wait" hidden><progress max="1" value="0"></progress><p role="status"></p></div>
        <button type="button" class="chip" data-op="copy" hidden>Copy the details</button>
      </form>
    </div>`;
  document.body.append(dlg);
  q("#fig-sheet").append(...["", ...Object.keys(SHEETS_MM)].map((v) => Object.assign(document.createElement("option"), { value: v, textContent: v || "–" })));
  const file = q('input[type="file"]');
  const on = (op, fn) => q(`[data-op="${op}"]`).addEventListener("click", fn);
  on("close", close); on("choose", () => file.click()); on("turn", () => show({ turn: (S.turn + 1) % 4 })); on("whole", () => zoom(null)); on("prev", () => show({ page: S.page - 1 })); on("next", () => show({ page: S.page + 1 }));
  on("bar", () => { S.bar = null; S.ends = []; S.mode = "bar"; paint(); }); on("copy", copy);
  file.addEventListener("change", async () => { const f = file.files[0]; file.value = ""; if (f) load({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); });
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  q(".fig-form").addEventListener("submit", (e) => { e.preventDefault(); if (!q('[data-op="place"]').disabled) place(); });
  q("#fig-scale").addEventListener("input", () => { S.scale = +q("#fig-scale").value.replace(/^1\s*:/, "").replace(/[,\s]/g, "") || null; changedScale(); });
  q("#fig-sheet").addEventListener("change", () => { S.sheet = q("#fig-sheet").value || null; changedScale(); });
  let wait = null;
  q("#fig-bar").addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(barTyped, 400); });
  q("#fig-bar").addEventListener("change", () => { clearTimeout(wait); barTyped(); });
  let asking = null;
  q("#fig-place").addEventListener("input", () => { S.start = null; clearTimeout(asking); asking = setTimeout(findPlace, 280); paint(); });
  q("#fig-place").addEventListener("keydown", (e) => { if (e.key !== "Enter") return; e.preventDefault(); const b = q(".fig-found button"); if (b) b.click(); else { clearTimeout(asking); findPlace({ first: true }); } });
  q(".fig-view").addEventListener("click", clicked);
}

export function open(file = null) {
  if (!dlg) build();
  dropResult();
  if (!dlg.open) dlg.showModal();
  if (file) load(file); else if (!S) blank();
}
const problem = (t, box = S ? ".fig-form .fig-problem" : ".fig-start .fig-problem") => { const p = q(box); p.hidden = !t; p.textContent = t || ""; };
function blank(why = "") { q(".fig-start").hidden = false; q(".fig-body").hidden = true; problem(why, ".fig-start .fig-problem"); }
function letGo() { S?.worker?.stop(); S?.pdf?.close(); S = null; if (dlg) { const c = q("canvas"); c.width = c.height = 0; q(".fig-form").reset(); q(".fig-found").hidden = true; } }
function close() { letGo(); if (dlg?.open) dlg.close(); }

// ---- the figure
async function load({ name, bytes }) {
  letGo(); dropResult(); blank("");
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  const mine = (S = { name, isPdf, page: 1, turn: 0, scale: null, sheet: null, bar_m: null, bar: null, ends: [], start: null, mode: "line", trace: null, z: null, seq: 0 });
  try {
    if (isPdf) { mine.pdf = await openPdf(bytes); mine.pages = mine.pdf.doc.numPages; } else { mine.blob = new Blob([bytes]); mine.pages = 1; }
    if (S !== mine) { mine.pdf?.close(); return; }
    await show({});
  } catch (e) { if (S === mine) { letGo(); blank(`${name || "That picture"} couldn't be opened: ${isPdf ? e.message : "it isn't a picture this browser can read"}.`); } }
}
// Draws the page (another page, or turned), and gives the picture to a worker of its own.
async function show({ page = S.page, turn = S.turn }) {
  const mine = S, seq = ++mine.seq;
  if (page < 1 || page > mine.pages) return;
  const moved = page !== mine.page;
  Object.assign(mine, { page, turn, trace: null, click: null, bar: null, ends: [], record: null, ground: null, ready: false, mode: "line", reading: false, looking: false, placing: false });
  if (moved) mine.scale = mine.bar_m = null;
  q(".fig-start").hidden = true; q(".fig-body").hidden = false; problem(""); hint("Opening the page…"); paint();
  const d = mine.isPdf ? await drawPage(mine.pdf.doc, page, { turn, lines: true }) : await drawPicture(mine.blob, { turn });
  if (S !== mine || mine.seq !== seq) return;
  if (d.why) { problem(`${d.why[0].toUpperCase()}${d.why.slice(1)}.`); hint(""); return; }
  const { im } = d, c = q("canvas");
  mine.size = [im.w, im.h]; mine.dpi = d.dpi || null;
  c.width = im.w; c.height = im.h; c.getContext("2d").putImageData(new ImageData(im.d, im.w, im.h), 0, 0);
  mine.worker?.stop(); mine.worker = startFigure();
  try { await mine.worker.load(im, d.strokes || null); } catch (e) { if (S !== mine || mine.seq !== seq) return; throw e; } // stopped: another page, or closed
  if (S !== mine || mine.seq !== seq) return;
  mine.ready = true;
  if (moved) { q("#fig-scale").value = q("#fig-bar").value = ""; }
  zoom(null);
  if (mine.bar_m) await findBar(); else paint();
}

// ---- looking at it: the whole page, or close enough to click a line
const whole = () => { const v = q(".fig-view"); return Math.min(v.clientWidth / S.size[0], (v.clientHeight || 400) / S.size[1], 1.5); };
const closeUp = () => (COARSE() ? 2.5 : 2);
function zoom(at) {
  S.z = at ? closeUp() : null;
  const z = S.z || whole(), sheet = q(".fig-sheet"), v = q(".fig-view");
  sheet.style.width = `${S.size[0] * z}px`; sheet.style.height = `${S.size[1] * z}px`;
  if (at) { v.scrollLeft = at[0] * z - v.clientWidth / 2; v.scrollTop = at[1] * z - v.clientHeight / 2; }
  q('[data-op="whole"]').hidden = !at;
  paint();
}
async function clicked(e) {
  if (!S?.ready || S.placing || S.reading) return;
  // a click's position comes in whole screen pixels: the middle of the one clicked
  const b = q("canvas").getBoundingClientRect(), mid = (v) => (Number.isInteger(v) ? v + 0.5 : v), z = b.width / S.size[0], p = [(mid(e.clientX) - b.left) / z - 0.5, (mid(e.clientY) - b.top) / z - 0.5];
  if (p[0] < 0 || p[1] < 0 || p[0] > S.size[0] - 1 || p[1] > S.size[1] - 1) return;
  if (!S.z && whole() < closeUp() * 0.8) { zoom(p); return; } // the first click goes close, the second one picks
  if (S.mode === "bar") {
    S.ends.push(p);
    if (S.ends.length === 2) { const px = Math.hypot(S.ends[0][0] - S.ends[1][0], S.ends[0][1] - S.ends[1][1]); if (px < 10) { S.ends = []; problem("Those two clicks are almost in the same place. Click one end of the bar, then the other."); } else { S.bar = { px, clicked: true }; S.mode = "line"; problem(""); } }
    zoom(null); return;
  }
  const mine = S, seq = mine.seq;
  Object.assign(mine, { click: p, trace: null, record: null, ground: null, reading: true }); problem(""); paint();
  let t;
  try { t = await mine.worker.trace(p, Math.min(4, (COARSE() ? 8 : 4) / z)); // the second: how far a hand may be out, in the figure's pixels
  } catch (err) { t = { outcome: "refused", why: `the line couldn't be read (${err.message})` }; }
  if (S !== mine || mine.seq !== seq) return;
  mine.reading = false; mine.trace = t;
  if (t.outcome === "site") zoom(null); else paint();
}

// ---- where it is, and how big
const placeSaid = (t) => { q(".fig-place-said").textContent = t || "Within a mile or so if you can. What you type goes to OpenStreetMap's place search (Photon, or Nominatim if that's down)."; };
async function findPlace({ first = false } = {}) {
  const text = q("#fig-place").value.trim(), box = q(".fig-found"), mine = S, n = (mine.asked = (mine.asked || 0) + 1);
  const c = parseCoordinates(text);
  if (c) { box.hidden = true; mine.start = [c.lon, c.lat]; placeSaid(""); paint(); return; }
  if (text.length < 2) { box.hidden = true; return; }
  let got = [], down = false;
  const v = viewCentre(), limit = PHONE() ? 3 : 5;
  try { got = await suggestPlaces(text, { near: v?.lonlat, zoom: v?.zoom, fetchFn: host.fetchFn, limit }); }
  catch { // Photon is one public server. OpenStreetMap's own search (Nominatim) forbids search-as-you-type, so it's asked only on Enter
    down = true;
    if (first) try { got = (await searchNominatim(text, { fetchFn: host.fetchFn, limit, headers: host.headers })).map((c) => ({ name: c.name, where: c.place || c.extra?.place || "", kind: "", lonlat: c.lonlat })); down = false; } catch { /* both down: said below */ }
  }
  if (S !== mine || n !== mine.asked) return;
  const pick = (s) => { mine.start = s.lonlat; q("#fig-place").value = [s.name, s.where].filter(Boolean).join(", "); box.hidden = true; paint(); };
  if (first && got.length === 1) { pick(got[0]); return; }
  box.replaceChildren(...got.map((s) => { const b = el("button"); b.type = "button"; b.setAttribute("role", "option"); b.append(el("b", s.name), el("span", [s.kind, s.where].filter(Boolean).join(" · "))); b.addEventListener("click", () => pick(s)); return b; }));
  box.hidden = !got.length;
  placeSaid(down ? !first ? "The place search isn't answering. Press Enter to try another one, or type coordinates (55.97, -3.60) or a grid reference." : "The place search didn't answer. Try again in a moment, or type coordinates (55.97, -3.60) or a grid reference." : !got.length && text.length > 3 ? "Nothing found by that name. Try a nearby village, or coordinates." : "");
}
function changedScale() { S.record = S.ground = null; if (S.bar_m && !S.bar && !S.ends.length && !S.looking) S.mode = byScale() ? "line" : "bar"; paint(); }
function barTyped() {
  if (!S) return;
  const t = q("#fig-bar").value.trim(), n = /^[\d.,\s]+$/.test(t) ? { km: +t.replace(/[,\s]/g, "") / 1000 } : U.lengthsIn(t)[0], m = n?.km > 0 ? n.km * 1000 : null;
  if (m === S.bar_m) return;
  S.bar_m = m; S.record = S.ground = null;
  if (!m) { S.mode = "line"; S.bar = null; S.ends = []; }
  if (m && S.ready && !S.bar?.clicked) findBar(); else { S.looking = false; paint(); }
}
const byScale = () => pixelSize({ scale: S.scale, dpi: S.size && dpiOf(S) });
async function findBar() {
  const mine = S, seq = mine.seq, m = mine.bar_m;
  mine.looking = true; paint();
  const b = await mine.worker.bar(m).catch(() => null);
  if (S !== mine || mine.seq !== seq || mine.bar_m !== m) return;
  mine.looking = false;
  if (b) { mine.bar = { px: b.box[2] - b.box[0], box: b.box }; mine.mode = "line"; } else { mine.bar = null; mine.ends = []; mine.mode = byScale() ? "line" : "bar"; } // the printed scale will do: don't take the next click for a bar's end
  paint();
}

// ---- the words and the marks
const hint = (t) => { q(".fig-hint").textContent = t; };
function paint() {
  if (!S || !dlg) return;
  const dpi = S.size && dpiOf(S), size = S.size && pixelSize({ scale: S.scale, dpi, bar_m: S.bar_m, barPx: S.bar?.px }), t = S.trace;
  q(".fig-pages").hidden = S.pages < 2; q(".fig-page").textContent = `Page ${S.page} of ${S.pages}`;
  // While it's being placed nothing it's placed from can change; closing still stops it.
  for (const b of dlg.querySelectorAll('.fig-form input, .fig-form select, [data-op="turn"]')) b.disabled = !!S.placing;
  q('[data-op="prev"]').disabled = S.page <= 1 || !!S.placing; q('[data-op="next"]').disabled = S.page >= S.pages || !!S.placing;
  q(".fig-paper").hidden = !S.scale; q("#fig-sheet").options[0].textContent = S.isPdf ? "As this page" : "Not known";
  q(".fig-bar-said").textContent = S.looking ? "Looking for the bar…" : !S.bar_m ? (S.scale && !S.isPdf && !S.sheet ? "A picture's printed scale needs its paper size too (if it shows the whole sheet), or use the scale bar." : "") : S.bar ? `${S.bar.clicked ? "Measured from your two clicks" : "Found the bar: it's marked on the figure"}.` : S.mode === "line" ? "Couldn't find the bar, so the printed scale is used." : S.ends.length ? "Now click its other end." : "Couldn't find the bar. Click one end of it on the figure, then the other.";
  q('[data-op="bar"]').hidden = !S.bar_m || S.mode === "bar" || S.looking || S.placing;
  const said = t && saidOf(t);
  q(".fig-line-said").textContent = S.reading ? "Reading the line…" : !t ? "Click anywhere on the boundary, away from labels." : t.outcome === "site" ? `Got it: the shaded area.${said.length ? ` ${said.join("; ").replace(/^./, (x) => x.toUpperCase())}.` : ""} Not right? Click the line somewhere else.` : `${t.outcome === "open" ? `No site from that click: ${t.why}` : `Couldn't read that: ${t.why}`}. Try another part of the line${t.why?.includes("runs off") ? ", or a figure that shows the whole site" : ""}.`;
  q(".fig-line-said").classList.toggle("warn", !!t && t.outcome !== "site");
  const need = [!S.start && "a place near it", !size && "its scale", t?.outcome !== "site" && "the site's line"].filter(Boolean);
  q('[data-op="place"]').disabled = !!need.length || !S.ready || S.placing || S.reading || S.looking;
  q('[data-op="place"]').hidden = !!S.placing; q(".fig-wait").hidden = !S.placing;
  q(".fig-missing").textContent = S.ready && need.length && !S.placing ? `Still needed: ${need.join(", ")}.` : "";
  q('[data-op="copy"]').hidden = !t || S.placing;
  if (S.ready) hint(S.placing ? "" : S.mode === "bar" ? (S.z ? `Click the ${S.ends.length ? "other " : ""}end of the scale bar.` : `Click near ${S.ends.length ? "the other" : "one"} end of the scale bar to go close.`) : S.z ? "Now click the line itself. Drag or scroll to move." : t?.outcome === "site" ? "" : "Click near the site's line to go close.");
  marks();
}
function marks() {
  const svg = q(".fig-sheet svg");
  svg.replaceChildren();
  if (!S.size) return;
  svg.setAttribute("viewBox", `-0.5 -0.5 ${S.size[0]} ${S.size[1]}`);
  const add = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); svg.append(n); }, path = (ls, shut) => ls.map((l) => `M${l.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}${shut ? "Z" : ""}`).join("");
  if (S.trace?.polygon) add("path", { d: path(S.trace.polygon.flat(), true), class: "m-site" });
  else if (S.trace?.line?.length) add("path", { d: path(S.trace.line, false), class: "m-line" });
  if (S.bar?.box) { const [a, b, c, d] = S.bar.box; add("rect", { x: a - 6, y: b - 6, width: c - a + 12, height: d - b + 12, class: "m-bar" }); }
  const r = 7 / (S.z || whole());
  if (S.ends.length === 2 && S.bar) add("path", { d: path([S.ends], false), class: "m-bar" });
  for (const p of [...S.ends, ...(S.click ? [S.click] : [])]) add("circle", { cx: p[0], cy: p[1], r, class: "m-click" });
}

// ---- placing it
async function place() {
  const mine = S, seq = mine.seq, t0 = performance.now(), wait = q(".fig-wait");
  if (W.busy) { problem("Tobler is still working on your last message; try again in a moment."); return; }
  const dpi = dpiOf(mine), m = pixelSize({ scale: mine.scale, dpi, bar_m: mine.bar_m, barPx: mine.bar?.px }), about = mine.scale || (m * 96 * 1000) / 25.4;
  mine.placing = true; problem(""); paint();
  let record = null, ground = null;
  try {
    const pins = pinnedOsm(host.pins ? host : { ...host, pins: await (await fetch(asset("catalogue/pins.json"))).json() });
    record = await mine.worker.place({ printed: { scale: mine.scale, dpi, bar_m: mine.bar && !mine.bar.clicked ? mine.bar_m : null, m_per_px: mine.bar ? mine.bar_m / mine.bar.px : null }, start: mine.start, near: false, market: CONFIG.osmSnapshotMarkets, pins, kinds: kindsFor(about) },
      ({ step, share }) => { if (S !== mine || mine.seq !== seq) return; wait.querySelector("progress").value = share; wait.querySelector("p").textContent = `${step[0].toUpperCase()}${step.slice(1)}… Usually under a minute.`; });
    ground = await siteOnGround({ record, trace: mine.trace, dpi, scale: mine.scale });
  } catch (e) { ground = { ok: false, why: [`something went wrong (${e.message})`] }; }
  if (S !== mine || mine.seq !== seq) return;
  Object.assign(mine, { placing: false, record, ground, ms: performance.now() - t0 });
  log(ground.ok ? "placed" : "refused");
  if (ground.ok) { paint(); showResult(); return; }
  problem(`It can't be placed safely, so there's no site: ${ground.why.join("; ")}. Check the place and the scale, or try a figure with more roads or streams on it.`);
  paint();
}
// The log keeps what happened, never the figure (invariant 7): the outcome, the reasons and the time.
function log(outcome) { sessionLog.push({ at: new Date().toISOString(), user: "[placed a map figure]", events: [{ figure: { outcome, why: S.ground?.why, kind: S.isPdf ? "pdf" : "picture", route: S.trace?.route, claimed_m: S.ground?.claimed_m ?? null, seconds: Math.round(S.ms / 1000) } }], reply: `[${outcome}]` }); }
async function copy(e) {
  const b = e.currentTarget, text = detailLines({ kind: S.isPdf ? `PDF page ${S.page} of ${S.pages}` : "picture", size: S.size, dpi: S.dpi, turn: S.turn, click: S.click, printed: { scale: S.scale, sheet: S.sheet, bar_m: S.bar_m, bar_px: S.bar?.px, bar: S.bar ? (S.bar.clicked ? "clicked" : "found") : null }, trace: S.trace, record: S.record, ground: S.ground, ms: S.ms, agent: navigator.userAgent }).join("\n"), was = b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { b.textContent = "Couldn't copy"; }
  setTimeout(() => { b.textContent = was; }, 1500);
}

// ---- the answer, over the map
function dropResult() { if (res) { res.remove(); res = null; showSiteFileShapes([]); } }
function showResult() {
  const g = S.ground;
  dlg.close(); dropResult();
  res = el("section", null, "filepick figure-result"); res.setAttribute("aria-label", "The figure's outline");
  const said = saidOf(S.trace, g), size = U.area(g.area_km2), cut = g.cut_out_km2 > 0;
  res.append(el("h2", `Placed, good to about ${U.dist(g.claimed_m / 1000)}`, "fp-name"), el("p", `${size}. Look at it against the map before you keep it.`, "fp-size"));
  if (said.length) res.append(el("p", `${said.join("; ").replace(/^./, (x) => x.toUpperCase())}.`, "fp-caveat"));
  if (cut) res.append(el("p", `As a site, the cut-out ground (${U.area(g.cut_out_km2)}) is filled back in, because the map can't hold holes yet.`, "fp-caveat"));
  const err = el("p", "", "fp-error"), row = el("div", null, "pick"), but = (t, op, fn, cls) => { const b = el("button", t, cls); b.type = "button"; b.dataset.op = op; b.addEventListener("click", fn); row.append(b); };
  err.hidden = true; err.setAttribute("role", "alert");
  but("Keep as a site", "figure-keep", () => keep(err), "primary");
  but("Back to the figure", "figure-back", () => { dropResult(); if (PHONE()) expandSheet(); dlg.showModal(); zoom(null); });
  but("Copy the details", "figure-copy", copy);
  but("Discard", "figure-discard", () => { dropResult(); letGo(); expandSheet(); });
  res.append(err, row, el("p", "Matched to OpenStreetMap, © OpenStreetMap contributors (ODbL).", "quiet"));
  document.body.append(res);
  const f = { type: "Feature", geometry: g.geometry, properties: { fid: "F1", label: "", picked: true, cur: true } };
  if (PHONE()) setSheet(false);
  showSiteFileShapes([f]);
  fitTo(f, { maxZoom: 17, clear: PHONE() ? { top: Math.round(res.getBoundingClientRect().bottom + 16), bottom: 120 } : { right: 380 } });
  row.querySelector(".primary").focus();
}
function keep(err) {
  const no = (t) => { err.hidden = false; err.textContent = t; };
  if (W.busy) { no("Tobler is still working; try again in a moment."); return; }
  if (!roomFor(1)) { no("There's no room for another site until you sign in: see the message in the conversation."); return; }
  let made;
  try { made = host.addPlace({ ...figurePlace({ file: S.name, page: S.isPdf ? S.page : null, record: S.record, trace: S.trace, ground: S.ground }), status: "accepted" }); } catch (e) { no(`It couldn't be made a site: ${e.message}`); return; }
  const filled = made.origin.steps.filter((t) => /filled|simplified/.test(t));
  note(`Site set from the figure: ${made.name}, good to about ${U.dist(S.ground.claimed_m / 1000)}.${filled.length ? ` ${filled.join("; ").replace(/^./, (x) => x.toUpperCase())}.` : ""} Only the outline is saved, not the figure. Ask me to screen it when you're ready.`);
  dropResult(); letGo(); expandSheet();
}
