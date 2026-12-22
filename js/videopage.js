// The briefing page (video.html; plan of 2 Dec, from the lab's player in pushpingeo/tobler-video). It reads a run the
// way the report and the map series do (js/runsource.js), builds the briefing in code (js/briefing.js), checks it
// (js/briefingcheck.js) and plays it. Nothing is fetched or re-run, and no model is called.
//
// Everything on the stage is a function of time: render(t) draws the frame at t seconds. Nothing animates on its own
// clock (no CSS transitions, no camera easing), so the page that plays live is the page that will be filmed for an
// MP4. The stage is 1920 × 1080 in its own pixels and is scaled to the window.
//
// The map here is a display, not an output (Rob, 2 Dec; docs/decisions.md): Web Mercator like the workspace map,
// with no coordinates, grid, ticks or scale. If any of those is ever wanted, it goes through the run's presentation
// CRS (invariant 10) like the map sheets. A test keeps this file free of them.
import { openRun, pageCode, pageRef } from "./runsource.js";
import * as U from "./units.js";
import { canBrief, timeline } from "./briefing.js";
import { makeBriefing, sentencesOf } from "./briefingsource.js";
import { createVoice, voiceOn, voiceSupported, asksFirst, modelCached, VOICES, MODEL_MB, secondsLeft, leftWords } from "./voiceclient.js";
import { topicInfo, colourExpression } from "./findings.js";
import { withOutlines } from "./collect.js";
import { wireActions, paintRunBar } from "./runbar.js";

const $ = (s) => document.querySelector(s);
const P = new URLSearchParams(location.search);
import { BASEMAP, BASEMAP_CREDIT } from "./basemap.js";
const ATTRIBUTION = BASEMAP_CREDIT; // js/basemap.js
const SITE = "#d1352a", GAP = "#c98500";
const ASSETS = (() => { try { return JSON.parse(document.getElementById("asset-versions")?.textContent || "{}"); } catch { return {}; } })();
const get = (p) => fetch(ASSETS[p] || p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; });
const store = (k) => { try { return localStorage.getItem(`tobler.${k}`); } catch { return null; } };
const status = (t, error = false) => { const s = $("#status"); s.textContent = t; s.className = error ? "error" : ""; };
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const ramp = (t, start, len) => ease(clamp((t - start) / len));
// Reduced motion (U1, 19 Dec): with the system's "reduce motion" on, the camera cuts to each scene's view without the
// glide or the slow drift, and cards and figures fade in where they stand rather than sliding. Still a function of
// time, read once per frame, so a film made without the setting is unchanged.
const motionQuery = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
const still = () => !!motionQuery?.matches;
const lerp = (a, b, k) => a + (b - a) * k;
const W = 1920, H = 1080, PANEL = 700;
// Inside the workspace (the Briefing tab, video.html?embed=1; Rob, 18 Dec ~16:13): the workspace's tabs are the views,
// so the page drops its own brand and Map · Report · Briefing, as the report does.
const EMBED = pageRef().embedded;
if (EMBED) document.documentElement.classList.add("embed");
window.__video = { ready: false, embedded: EMBED };
// Copy link, Download data and the views, before the run is read (js/runbar.js; the same bar as the report, 4 Dec).
wireActions({ asset: (p) => get(p).then((r) => r.json()), page: window.__video, current: "briefing" });

// ---- Geometry for display only (the record is WGS 84; nothing here is measured) ----
const coordsOf = (g) => (!g ? [] : g.type === "Point" ? [g.coordinates] : g.type === "MultiPoint" || g.type === "LineString" ? g.coordinates
  : g.type === "MultiLineString" || g.type === "Polygon" ? g.coordinates.flat() : g.type === "MultiPolygon" ? g.coordinates.flat(2) : g.type === "GeometryCollection" ? g.geometries.flatMap(coordsOf) : []);
function bboxOf(geoms) {
  let b = [180, 90, -180, -90];
  for (const g of geoms) for (const [x, y] of coordsOf(g)) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
  return b[0] > b[2] ? null : b;
}
const grow = (b, k, min = 0.004) => { const dx = Math.max((b[2] - b[0]) * k, min), dy = Math.max((b[3] - b[1]) * k, min); return [b[0] - dx, Math.max(-85, b[1] - dy), b[2] + dx, Math.min(85, b[3] + dy)]; };

async function main() {
  const code = await pageCode();
  if (!code) throw new Error("This page plays a briefing of a constraints screening, from a link. Open a report in Tobler and choose Briefing.");
  const { record, full } = await openRun(code, pageRef());
  const r = record.tobler_run;
  const units = U.setUnits(P.get("u") || store("units") || "metric");
  paintRunBar({ current: "briefing", record }); // the run bar, as on the report (Rob, 4 Dec)
  document.title = `Briefing · ${r.site?.name || "Tobler"}`;
  if (!canBrief(record)) throw new Error(r.budget || r.kind === "developable-area" ? "An area budget has no briefing yet: briefings are for constraints screenings." : "This analysis has no briefing: it was made before screenings were ordered by where their findings are. Run it again to get one.");

  const made = await makeBriefing(record, { get, units });
  const { site, inCountry } = made;
  if (!site) throw new Error("This analysis's link doesn't hold the site's outline, so there is nothing to show on the map.");
  let { briefing, check: checked } = made;
  // A briefing that doesn't pass its own check isn't shown (it is the one promise this page makes).
  if (!checked.ok) throw new Error(`The briefing for this analysis didn't pass its own check, so it isn't shown. First problem: ${checked.problems[0]}. The report has everything.`);

  // ---- The voice (Kokoro, in this browser; js/voiceclient.js) ----
  // Lily unless the person picked Daniel or no voice. Clips already in this browser's store (voiced on the report page
  // or an earlier visit) are read first; if every sentence has one, the three-minute cap is checked on their real
  // seconds and the briefing rebuilt to fit.
  const voiceKey = ["lily", "daniel", "off"].includes(P.get("voice") || store("voice")) ? P.get("voice") || store("voice") : "lily";
  // The voice reports its state as it loads, which can be before the page below is set up: the bar ignores it until then.
  let barLive = false;
  const voice = voiceKey !== "off" && voiceOn() && voiceSupported() ? createVoice({ get, onState: (st) => { if (barLive) paintVoice(st); } }) : null;
  const clips = new Map(); // sentence text -> { audio, seconds, buffer }
  let said = []; // every sentence in order with where it starts (retime, below)
  let voiceFailed = !voice; // set when the voice can't be had, or on a phone until it's asked for
  // Clips already stored play even offline; otherwise a host that doesn't answer means silent from the start.
  if (voice) {
    for (const text of sentencesOf(briefing)) { const c = await voice.peek(text, voiceKey).catch(() => null); if (c) clips.set(text, c); }
    if (sentencesOf(briefing).every((x) => clips.has(x))) {
      const again = made.build({ secondsOf: (x) => clips.get(x)?.seconds ?? null, voiced: true });
      if (again.check.ok) ({ briefing, check: checked } = again);
    }
  }
  if (voice && sentencesOf(briefing).some((x) => !clips.has(x)) && !(await voice.reachable())) voiceFailed = true;
  window.__video.briefing = briefing; window.__video.check = checked; window.__video.full = full;
  const secondsOf = (x) => clips.get(x)?.seconds ?? null;
  // With the voice, the first and last scenes make room for the stings; silent, they don't (voiceFailed, below).
  const voicedNow = () => !!voice && !voiceFailed;
  const scenes = timeline(briefing, { secondsOf, voiced: voicedNow() });
  let TOTAL = scenes.at(-1).start + scenes.at(-1).dur;
  // Every sentence in order with where it starts; rebuilt when a clip arrives (its real length replaces the estimate).
  const retime = () => {
    timeline(briefing, { secondsOf, voiced: voicedNow() }).forEach((x, i) => Object.assign(scenes[i], { start: x.start, lead: x.lead, tail: x.tail, voice: x.voice, dur: x.dur, sentStart: x.sentStart, sentLen: x.sentLen, cardAt: undefined }));
    TOTAL = scenes.at(-1).start + scenes.at(-1).dur;
    said = scenes.flatMap((s) => s.sentences.map((x, k) => ({ text: x.text, at: s.start + s.lead + s.sentStart[k], len: s.sentLen[k] })));
    document.querySelectorAll("#chapters > div").forEach((d, i) => d.style.setProperty("--w", scenes[i].dur.toFixed(2)));
  };
  retime();
  const flagById = new Map(r.flags.map((f) => [f.id, f]));
  const evidence = record.features.filter((f) => f.properties?.role === "evidence" && f.geometry).map((f, i) => ({ ...f, id: i + 1 }));
  const featByFid = new Map(evidence.map((f) => [f.properties.fid, f]));
  const siteBox = bboxOf([site.geometry]);
  const siteMid = [(siteBox[0] + siteBox[2]) / 2, (siteBox[1] + siteBox[3]) / 2];
  const kx = Math.cos((siteMid[1] * Math.PI) / 180);
  const d2 = (a, b) => ((a[0] - b[0]) * kx) ** 2 + (a[1] - b[1]) ** 2;
  // Where a label points: the vertex nearest the site, so it sits on the stretch that matters (a river SAC can run
  // for 100 km).
  const anchorOf = (f) => coordsOf(f.geometry).reduce((best, c) => (d2(c, siteMid) < d2(best, siteMid) ? c : best));

  // What each scene shows on the map: its flags' shapes, and one label per flag at its closest shape.
  for (const s of scenes) {
    const flags = (s.flags || []).map((id) => flagById.get(id)).filter(Boolean);
    const fids = new Set(flags.flatMap((f) => f.fids || []).filter((id) => featByFid.has(id)));
    const labels = flags.map((f) => {
      // The feature the card's words are about (its relevance), so the label and the card name one thing at one
      // distance (Shieldhill, 4 Dec: the card said 110 m, the label 90 m); the nearest shape when there's none.
      const near = featByFid.get(f.relevance?.ref) || (f.fids || []).map((id) => featByFid.get(id)).filter(Boolean).sort((a, b) => (a.properties.distance_km ?? 1e9) - (b.properties.distance_km ?? 1e9))[0];
      const card = s.cards.findIndex((c) => c.flag === f.id);
      if (!near || card < 0) return null;
      const sentence = s.sentences.findIndex((x) => x.card === card);
      const [name, where] = s.cards[card].shown.includes(" · ") ? s.cards[card].shown.split(" · ") : [s.cards[card].label, s.cards[card].shown];
      const sub = s.cards[card].place === "away" ? U.dist(f.relevance?.distance_km ?? near.properties.distance_km, units) : (where || "").toLowerCase().replace(/^at least one /, "");
      return { fid: near.properties.fid, feature: near, name: name.length > 34 ? `${name.slice(0, 33).replace(/[\s,;]+\S*$/, "")}…` : name, sub, c: topicInfo(f.theme).colour, sentence };
    }).filter(Boolean);
    const wide = ["title", "stats", "end"].includes(s.kind);
    const anchors = labels.map((l) => ({ type: "Point", coordinates: anchorOf(l.feature) }));
    const box = s.kind === "findings" && anchors.length ? bboxOf([site.geometry, ...anchors]) : siteBox;
    s.plan = { flags, fids, labels, wide, box: s.kind === "title" ? grow(siteBox, 2.5, 0.2) : wide || s.kind === "gaps" ? grow(siteBox, 0.6, 0.02) : grow(box, 0.04) };
  }

  // ---- The map ----
  const blank = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }] };
  let style = blank, basemap = false;
  try {
    const res = await Promise.race([fetch(BASEMAP), new Promise((_, no) => setTimeout(() => no(new Error("timed out")), 8000))]);
    if (res.ok) { style = await res.json(); basemap = true; }
  } catch { /* plays without the basemap, and says so */ }
  const frame = $("#frame");
  // Full screen (Rob, 4 Dec): the frame itself goes full screen, so the film fills the screen and the map never
  // resizes (the stage stays 1920 × 1080 and is only scaled). Safari before 16.4 has only the webkit names; an iPhone
  // allows full screen for <video> alone, so there the button stays hidden.
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const fsAllowed = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(frame.requestFullscreen || frame.webkitRequestFullscreen);
  const isFull = () => fsElement() === frame;
  const fit = () => {
    const stage = $("#stage");
    if (isFull()) {
      const w = Math.min(window.innerWidth, (window.innerHeight * W) / H);
      stage.style.left = `${(window.innerWidth - w) / 2}px`; stage.style.top = `${(window.innerHeight - (w * H) / W) / 2}px`;
      stage.style.transform = `scale(${w / W})`;
      return;
    }
    stage.style.left = stage.style.top = "";
    const cs = getComputedStyle(frame.parentElement), room = frame.parentElement.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const w = Math.min(room, Math.max(280, (window.innerHeight - 190) * (W / H)));
    frame.style.width = `${w}px`; frame.style.height = `${(w * H) / W}px`;
    stage.style.transform = `scale(${w / W})`;
  };
  frame.hidden = false; fit();
  window.addEventListener("resize", fit);

  if (!window.maplibregl) throw new Error("The map library didn't load, so the briefing can't be drawn. The report has everything.");
  let map;
  try {
    map = new window.maplibregl.Map({ container: "map", style, interactive: false, attributionControl: false, fadeDuration: 0, preserveDrawingBuffer: true, center: siteMid, zoom: 9 });
  } catch (e) { throw new Error(`This browser couldn't start the map (${e.message || e}), so the briefing can't be drawn. The report has everything.`); }
  // Never wait on a hidden tab: the map loads its style whether or not it draws (lesson: start on style.load).
  await new Promise((ok) => (map.isStyleLoaded() ? ok() : map.once("style.load", ok)));
  $("#credit").textContent = basemap ? ATTRIBUTION : "";

  const fc = (features) => ({ type: "FeatureCollection", features });
  const colour = colourExpression("theme");
  const focusOp = (on) => ["case", ["boolean", ["feature-state", "focus"], false], on, 0];
  map.addSource("ev", { type: "geojson", data: fc(withOutlines(evidence)) });
  map.addLayer({ id: "ev-fill", type: "fill", source: "ev", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": colour, "fill-opacity": focusOp(0.28) } });
  map.addLayer({ id: "ev-edge", type: "line", source: "ev", filter: ["all", ["==", ["geometry-type"], "Polygon"], ["!", ["has", "cut_box"]]], paint: { "line-color": colour, "line-width": 2, "line-opacity": focusOp(0.95) } });
  map.addLayer({ id: "ev-line", type: "line", source: "ev", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": colour, "line-width": ["case", ["has", "outline"], 2, 4], "line-opacity": focusOp(1) } });
  map.addSource("site", { type: "geojson", data: fc([site]) });
  map.addLayer({ id: "site-fill", type: "fill", source: "site", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": SITE, "fill-opacity": 0.07 } });
  map.addLayer({ id: "site-halo", type: "line", source: "site", paint: { "line-color": "#fff", "line-width": 7 } });
  map.addLayer({ id: "site-line", type: "line", source: "site", paint: { "line-color": SITE, "line-width": 3.5 } });
  map.addLayer({ id: "ev-point", type: "circle", source: "ev", filter: ["==", ["geometry-type"], "Point"],
    paint: { "circle-color": colour, "circle-radius": 9, "circle-stroke-color": "#fff", "circle-stroke-width": 2.5, "circle-opacity": focusOp(1), "circle-stroke-opacity": focusOp(1) } });
  const FADE = [["ev-fill", "fill-opacity", 0.28], ["ev-edge", "line-opacity", 0.95], ["ev-line", "line-opacity", 1], ["ev-point", "circle-opacity", 1], ["ev-point", "circle-stroke-opacity", 1]];
  let focused = -1;
  function setFocus(s, k) {
    if (focused !== s.i) { for (const f of evidence) map.setFeatureState({ source: "ev", id: f.id }, { focus: s.plan.fids.has(f.properties.fid) }); focused = s.i; }
    for (const [layer, prop, fullOp] of FADE) map.setPaintProperty(layer, prop, focusOp(fullOp * k));
  }
  for (const s of scenes) {
    const pad = { top: 230, bottom: 280, left: 110, right: s.plan.wide ? 110 : PANEL + 120 };
    const cam = map.cameraForBounds([[s.plan.box[0], s.plan.box[1]], [s.plan.box[2], s.plan.box[3]]], { padding: pad, maxZoom: 15 });
    s.cam = { center: [cam.center.lng, cam.center.lat], zoom: cam.zoom };
  }

  // ---- Panel, full-screen scenes, the text under the stage ----
  const chapters = $("#chapters");
  chapters.innerHTML = scenes.map((s) => `<div style="--w:${s.dur.toFixed(2)}" data-i="${s.i}"><span>${esc(s.title)}</span><i></i></div>`).join("");
  $("#brand-sub").textContent = `${r.site.name} · ${r.site.asset_label && r.site.asset_type !== "general" ? `${r.site.asset_label} screen` : "screen"}`;
  const when = r.finished_at ? new Date(r.finished_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
  const cardColour = (c) => (c.gap ? GAP : c.topic ? topicInfo(c.topic).colour : "var(--sea)");
  const cardsFor = (s) => s.cards.map((c) => `<div class="card${c.gap ? " gap" : ""}${c.shown.length > 46 ? " small" : ""}" style="--c:${cardColour(c)}"><small>${esc(c.label)}</small><div>${esc(c.shown)}</div></div>`).join("")
    + (s.more ? `<div class="more">and ${s.more} more, in the report</div>` : "");
  function fullFor(s) {
    if (s.kind === "title") return `<div class="title-block"><div class="eyebrow">Tobler screening briefing</div><h1 class="${r.site.name.length > 22 ? "long" : ""}">${esc(r.site.name)}</h1>
      <p>${esc([U.area(r.site.area_km2, units), r.site.asset_type !== "general" ? r.site.asset_label : "", inCountry?.properties.name].filter(Boolean).join(" · "))}</p></div>`;
    if (s.kind === "stats") { const h = s.stats; return `<div class="stats-head">At a glance</div><div class="stats">
      <div class="stat"><b data-n="${h.checks}">0</b><span>checks run</span><em>each one found, none found or not checked</em></div>
      <div class="stat flags"><b data-n="${h.flags}">0</b><span>${h.flags === 1 ? "flag" : "flags"} raised</span><em>${h.direct} on the site or at its edge · ${h.further} further out</em></div>
      <div class="stat gaps"><b data-n="${h.not_checked}">0</b><span>${h.not_checked === 1 ? "check" : "checks"} couldn't be answered</span><em>listed, with the reason</em></div></div>`; }
    if (s.kind === "end") return `<div class="end"><div class="end-main"><div><img class="logo" src="img/tobler.svg" alt=""><h1>Desk screen, not a survey</h1>
      <p>“Not checked” never means “nothing there”. The full report, the maps and every source with its licence are at <b>asktobler.com</b>.</p></div>
      <figure class="qr"><img src="img/qr-asktobler.svg" alt=""><figcaption>asktobler.com</figcaption></figure></div>
      <p class="small">Run ${esc(r.id)}${when ? ` · ${when}` : ""} · Figures measured by Tobler from published data · Short descriptions written by AI<br>
      ${basemap ? `Basemap ${ATTRIBUTION} · ` : ""}Data sources and licences: in the report</p></div>`;
    return "";
  }
  let built = -1, placements = new Map();
  function build(s) {
    if (built === s.i) return;
    built = s.i;
    $("#stage").classList.toggle("wide", s.plan.wide);
    $("#panel").style.display = s.plan.wide ? "none" : "";
    $("#chip").textContent = s.kind === "gaps" ? "Not checked" : s.chip;
    $("#chip").style.setProperty("--chip", s.kind === "gaps" ? GAP : s.topics?.length === 1 ? topicInfo(s.topics[0]).colour : SITE);
    const h2 = $("#scene-title"); h2.textContent = s.title; h2.className = s.title.length > 26 ? "long" : "";
    $("#cards").innerHTML = cardsFor(s);
    $("#full").innerHTML = fullFor(s);
    $("#full").classList.toggle("on", s.plan.wide);
    $("#labels").innerHTML = "";
    $("#inset").innerHTML = s.kind === "site" ? insetSvg() : "";
    placements = new Map();
    chapters.querySelectorAll("div").forEach((d, i) => d.classList.toggle("now", i === s.i));
    // When each card comes in: with the sentence built from its fact; never before the card above it.
    $("#below-title").textContent = s.title;
    $("#below-cards").innerHTML = s.cards.map((c) => `<li style="--c:${cardColour(c)}"><b>${esc(c.label)}</b>${esc(c.shown)}</li>`).join("") + (s.more ? `<li>and ${s.more} more, in the report</li>` : "");
  }
  // When each card comes in: with the sentence built from its fact; never before the card above it. Worked out again
  // after a clip changes the scene's timing (retime clears it).
  const cardTimes = (s) => (s.cardAt ??= s.cards.map((_, j) => { const k = s.sentences.findIndex((x) => x.card === j || x.cards?.includes(j)); return (k >= 0 ? s.sentStart[k] : s.voice * (j / Math.max(1, s.cards.length))) + (s.sentences[k]?.cards ? 0.5 * j : 0); })
    .reduce((acc, t) => [...acc, Math.max(t, (acc.at(-1) ?? -1) + 0.4)], []));
  const sentenceAt = (s, lt) => { const v = lt - s.lead; if (v < 0 || v > s.voice + 0.3) return -1; let k = 0; s.sentStart.forEach((st, i) => { if (v >= st) k = i; }); return k; };

  // ---- Labels with leader lines: placed once per scene at the cheapest free spot round the point ----
  const measure = document.createElement("canvas").getContext("2d");
  const textW = (txt, weight = 650, size = 22) => { measure.font = `${weight} ${size}px "Public Sans", system-ui, sans-serif`; return measure.measureText(txt).width; };
  const KEEP_OUT = [[20, 20, 760, 125], [W - PANEL, 0, W, H], [40, 800, W - PANEL - 20, H]]; // header, panel, caption and chapters
  const AREA = [24, 130, W - PANEL - 24, 800];
  const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const cross = (a, b, c, d) => { const o = (p, q, r2) => Math.sign((q.x - p.x) * (r2.y - p.y) - (q.y - p.y) * (r2.x - p.x)); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
  const edgePoint = (p, cx, cy, w, h) => ({ x: clamp(p.x, cx - w / 2, cx + w / 2), y: clamp(p.y, cy - h / 2, cy + h / 2) });
  function place(l, p, others, siteBoxPx, mid, anchors, leaders) {
    const w = textW(l.name) + (l.sub ? textW(l.sub, 500) + 8 : 0) + 34, h = 44;
    let best = null;
    for (const ang of [-55, -125, -35, -145, 35, 145, 55, 125, -90, 90, 0, 180]) for (const rad of [60, 95, 135, 180, 240, 310]) {
      const a = (ang * Math.PI) / 180, cx = p.x + rad * Math.cos(a), cy = p.y + rad * Math.sin(a);
      const box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
      let cost = rad * 0.6;
      cost += others.reduce((c, o) => c + overlap(box, o) * 4, 0);
      cost += KEEP_OUT.some((o) => overlap(box, o) > 0) ? 1e6 : 0;
      const out = Math.max(0, AREA[0] - box[0]) + Math.max(0, box[2] - AREA[2]) + Math.max(0, AREA[1] - box[1]) + Math.max(0, box[3] - AREA[3]);
      cost += out ? 1e6 + out : 0;
      cost += overlap(box, siteBoxPx) * 0.002;
      cost += anchors.reduce((c, q) => c + overlap(box, [q.x - 14, q.y - 14, q.x + 14, q.y + 14]) * 8, 0);
      if (p.x > box[0] - 16 && p.x < box[2] + 16 && p.y > box[1] - 16 && p.y < box[3] + 16) cost += 1e5;
      const left = others.filter((o) => (o[0] + o[2]) / 2 < mid.x).length, right = others.length - left;
      cost += (cx < mid.x ? left - right : right - left) * 45;
      const e = edgePoint(p, cx, cy, w, h);
      cost += leaders.filter(([q1, q2]) => cross(p, e, q1, q2)).length * 900;
      if ((cx - mid.x) * (p.x - mid.x) + (cy - mid.y) * (p.y - mid.y) < 0) cost += 60;
      if (!best || cost < best.cost) best = { cost, dx: cx - p.x, dy: cy - p.y, w, h };
    }
    return best;
  }
  function drawLabels(s, lt) {
    const html = [], lines = [];
    const mid = map.project(siteMid);
    if (s.kind === "site") html.push(`<div class="lab site" style="left:${mid.x}px;top:${mid.y}px">${esc(r.site.name)}</div>`);
    if (!s.plan.wide && s.plan.labels.length) {
      const sw = map.project([siteBox[0], siteBox[1]]), ne = map.project([siteBox[2], siteBox[3]]);
      const siteBoxPx = [sw.x, ne.y, ne.x, sw.y], boxes = [], leaders = [];
      const anchors = s.plan.labels.map((l) => map.project(anchorOf(l.feature)));
      s.plan.labels.forEach((l, i) => {
        const at = s.lead + (l.sentence >= 0 ? s.sentStart[l.sentence] : 0.8 + i * 0.6) + 0.1;
        const a = ramp(lt, at, 0.4);
        if (!a) return;
        const p = anchors[i];
        // A point that the camera has left out of the map area gets no label (the card still names it).
        if (p.x < AREA[0] || p.x > AREA[2] || p.y < AREA[1] || p.y > AREA[3]) return;
        if (!placements.has(l.fid)) placements.set(l.fid, place(l, p, boxes, siteBoxPx, mid, anchors.filter((_, j) => j !== i), leaders));
        const q = placements.get(l.fid);
        if (!q || q.cost >= 1e5) return;
        const cx = p.x + q.dx, cy = p.y + q.dy;
        boxes.push([cx - q.w / 2 - 6, cy - q.h / 2 - 6, cx + q.w / 2 + 6, cy + q.h / 2 + 6]);
        const e = edgePoint(p, cx, cy, q.w, q.h);
        leaders.push([p, e]);
        lines.push(`<g opacity="${a}" stroke="${l.c}"><line x1="${p.x}" y1="${p.y}" x2="${e.x}" y2="${e.y}" stroke-width="2"/><circle cx="${p.x}" cy="${p.y}" r="6" fill="#fff" stroke-width="3"/></g>`);
        html.push(`<div class="lab free" style="--c:${l.c};left:${cx}px;top:${cy}px;opacity:${a}">${esc(l.name)}${l.sub ? `<em>${esc(l.sub)}</em>` : ""}</div>`);
      });
    }
    $("#labels").innerHTML = `<svg class="leaders" width="${W}" height="${H}">${lines.join("")}</svg>${html.join("")}`;
  }
  // A small locator for the site scene: the country's outline and a box round the site. Skipped for a country too
  // wide to read at this size, or when the site is in none (at sea).
  function insetSvg() {
    if (!inCountry) return "";
    const B = bboxOf([inCountry.geometry]);
    if (!B || B[2] - B[0] > 70) return "";
    const IW = 250, IH = 300, k = Math.cos((((B[1] + B[3]) / 2) * Math.PI) / 180);
    const sc = Math.min(IW / ((B[2] - B[0]) * k), IH / (B[3] - B[1]));
    const w = (B[2] - B[0]) * k * sc, h = (B[3] - B[1]) * sc;
    const xy = ([x, y]) => [((x - B[0]) * k * sc).toFixed(1), (h - (y - B[1]) * sc).toFixed(1)];
    const g = inCountry.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    const d = polys.map((poly) => poly.map((ring) => `M${ring.map((c) => xy(c).join(",")).join("L")}Z`).join("")).join("");
    const [x, y] = xy(siteMid);
    return `<svg viewBox="0 0 ${w.toFixed(0)} ${h.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"><path d="${d}" fill="#e4ebeb" stroke="#9fb2b8" stroke-width=".8"/>
      <rect x="${x - 9}" y="${y - 9}" width="18" height="18" fill="none" stroke="${SITE}" stroke-width="3"/></svg><span>${esc(inCountry.properties.name)}</span>`;
  }

  // ---- render(t): the frame at t seconds ----
  const SHADE = { title: 0.62, stats: 0.88, end: 1 };
  function render(t) {
    t = clamp(t, 0, TOTAL - 1e-3);
    const s = scenes.find((x) => t >= x.start && t < x.start + x.dur) || scenes.at(-1);
    const lt = t - s.start, prev = scenes[s.i - 1];
    build(s);
    // Camera: glide from the last scene's view over 1.8 s, then drift in slowly.
    const calm = still();
    const from = calm ? s.cam : prev?.cam || s.cam, m = calm ? 1 : ramp(lt, 0, 1.8);
    map.jumpTo({ center: [lerp(from.center[0], s.cam.center[0], m), lerp(from.center[1], s.cam.center[1], m)], zoom: lerp(from.zoom, s.cam.zoom, m) + (calm ? 0 : 0.15 * clamp(lt / s.dur)) });
    setFocus(s, ramp(lt, 0.8, 1.2));
    $("#shade").style.opacity = lerp(SHADE[prev?.kind] ?? 0, SHADE[s.kind] ?? 0, ramp(lt, 0, 0.8));
    [...$("#cards").children].forEach((el, i) => {
      const cardAt = cardTimes(s);
      const a = ramp(lt, s.lead + (cardAt[i] ?? cardAt.at(-1) + 0.5), 0.5);
      el.style.opacity = a; el.style.transform = calm ? "" : `translateX(${(1 - a) * 40}px)`;
    });
    $("#panel").style.transform = calm ? "" : `translateX(${(1 - ramp(lt, 0, 0.6)) * (prev?.plan.wide ? PANEL : 0)}px)`;
    const fullEl = $("#full");
    fullEl.style.opacity = s.plan.wide ? ramp(lt, 0.2, 0.7) : 0;
    fullEl.querySelectorAll(".stat").forEach((el, i) => {
      const at = s.lead + (s.sentStart[Math.min(i, s.sentStart.length - 1)] ?? 0), a = ramp(lt, at, 0.6), b = el.querySelector("b");
      el.style.opacity = a; el.style.transform = calm ? "" : `translateY(${(1 - a) * 30}px)`;
      b.textContent = calm ? Math.round(+b.dataset.n) : Math.round(+b.dataset.n * ramp(lt, at, 1.2));
    });
    const k = sentenceAt(s, lt), caption = k < 0 ? "" : s.sentences[k].text;
    $("#caption span").textContent = caption;
    if ($("#below-caption").textContent !== caption && caption) $("#below-caption").textContent = caption;
    chapters.querySelectorAll("div").forEach((d, i) => d.style.setProperty("--p", `${i < s.i ? 100 : i > s.i ? 0 : (100 * lt) / s.dur}%`));
    drawLabels(s, lt);
    return s;
  }
  // For filming and the browser check: the frame at t, once the map has drawn it.
  const settle = (t) => new Promise((ok) => { render(t); const done = () => requestAnimationFrame(() => ok()); if (map.loaded() && !map.isMoving()) done(); else { const to = setTimeout(done, 4000); map.once("idle", () => { clearTimeout(to); done(); }); } });

  // ---- Sound: the clips and the two stings, through Web Audio, scheduled a moment ahead of the playhead ----
  // The page's clock follows the audio clock while the voice plays. When the next sentence has no clip yet, the
  // briefing waits for it rather than running ahead silent; if the voice can't be had, it plays silent with captions.
  let ac = null, gain = null, stings = {}, sources = [], scheduled = new Set(), holding = false;
  const STING = { open: 0.2 };
  const ensureAudio = async () => {
    if (!voice || ac) { await ac?.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    gain = ac.createGain(); gain.gain.value = 1; gain.connect(ac.destination);
    for (const k of ["open", "close"]) get(`audio/sting-${k}.mp3`).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => { stings[k] = buf; }).catch(() => {});
    await ac.resume();
  };
  const bufferOf = (c) => { if (!c.buffer) { c.buffer = ac.createBuffer(1, c.audio.length, 24000); c.buffer.copyToChannel(c.audio, 0); } return c.buffer; };
  const stopAudio = () => { for (const x of sources) { try { x.stop(); } catch { /* already ended */ } } sources = []; scheduled.clear(); };
  const play = (buf, when, offset, level = 1) => { const src = ac.createBufferSource(), g = ac.createGain(); g.gain.value = level; src.buffer = buf; src.connect(g).connect(gain); src.start(ac.currentTime + Math.max(0, when), Math.max(0, offset)); sources.push(src); };
  function feed(t) {
    if (!ac || voiceFailed) return;
    const AHEAD = 0.6;
    said.forEach((x, j) => {
      const c = clips.get(x.text);
      if (!c || scheduled.has(j) || x.at - t > AHEAD || x.at + c.seconds <= t) return;
      scheduled.add(j); play(bufferOf(c), x.at - t, t - x.at);
    });
    const endAt = said.length ? said.at(-1).at + said.at(-1).len + 0.5 : TOTAL - 3;
    for (const [k, at] of [["open", STING.open], ["close", endAt]]) {
      if (stings[k] && !scheduled.has(k) && at - t <= AHEAD && at + stings[k].duration > t) { scheduled.add(k); play(stings[k], at - t, t - at, 0.55); }
    }
  }
  // The sentence the playhead is at or about to reach, if its clip isn't made yet.
  const missing = (t) => (voiceFailed || !voice ? null : said.find((x) => x.at + x.len > t && x.at <= t + 0.05 && !clips.has(x.text)) || null);

  // ---- Voicing: every sentence in order, kept in the store ----
  // By choice (the default since 4 Dec), it runs beside the player and never locks it (Rob and a design review, 4 Dec
  // afternoon): the briefing plays silent with captions until the whole narration is made, so it never stops to wait.
  // Starting early on a measured speed stalled (playing the map slows the voice), and so did holding the page while it
  // was made: the person lost Play. `prep` is the voice bar's state: idle, running, stopped, ready or failed.
  // `gen` lets Stop drop a run that is still awaiting (a download can't be cancelled from here): its results are ignored.
  let voicing = null, doneCount = 0, madeCount = 0, prep = "idle", autoStart = false, gen = 0, lastSaid = "", modelHere = false, failReason = "";
  const byChoiceHere = !!voice && asksFirst();
  const allMade = () => said.every((x) => clips.has(x.text));
  const startVoicing = () => (voicing ??= (async (my) => {
    try {
      await voice.load();
      if (my !== gen) return;
      for (const x of sentencesOf(briefing)) {
        if (!clips.has(x)) { const c = await voice.say(x, voiceKey); if (my !== gen) return; clips.set(x, { audio: c.audio, seconds: c.seconds }); if (!c.cached) madeCount++; if (!voiceFailed) retime(); }
        doneCount++; paintVoice(voice.status());
        if (holding && !missing(t)) { holding = false; if (playing) { stopAudio(); resync(); } }
      }
      if (byChoiceHere && prep === "running") narrationReady();
    } catch (e) {
      if (my !== gen) return;
      voicing = null;
      const wasVoiced = !voiceFailed;
      voiceFailed = true; if (wasVoiced) { retime(); paint(); }
      if (byChoiceHere) prep = "failed";
      paintVoice({ state: "failed", reason: e.message || String(e) });
      if (holding) { holding = false; stopAudio(); resync(); }
    }
  })(++gen));
  // Only screen-reader news worth hearing: a change of state and each quarter of the way (not every percent).
  const announce = (text) => { const el = $("#voice-say"); if (el && text !== lastSaid) { lastSaid = text; el.textContent = text; } };
  const minutesLeft = (st) => (madeCount >= 2 ? leftWords(secondsLeft(said.filter((x) => !clips.has(x.text)).map((x) => x.text), st)).replace(/^under a minute left$/, "less than a minute left") : "");
  function paintVoice(st) {
    const el = $("#voice-state"), bar = $("#voice-progress"), btn = $("#voice-on"), n = said.length || 1;
    if (!el) return;
    const got = said.filter((x) => clips.has(x.text)).length;
    const show = (text, { button = null, progress = undefined, warn = false } = {}) => {
      el.textContent = text; el.className = warn ? "warn" : "";
      if (btn) { btn.hidden = !button; if (button) btn.textContent = button; }
      if (bar) { bar.hidden = progress === undefined; if (progress === null) bar.removeAttribute("value"); else if (progress !== undefined) bar.value = progress; }
    };
    if (!voice) { show(voiceKey === "off" ? "No voice: captions only." : voiceOn() ? "This browser can't run the voice: captions only." : "Captions only."); return; }
    if (!byChoiceHere) {
      // The 3 Dec automatic path (checks only, `tobler.voice-auto`): voiced as it plays, waiting when it must.
      if (st.state === "failed") { show(`Playing silent with captions. ${st.reason}`, { warn: true }); return; }
      const speed = st.speed ? ` Voicing runs at ${st.speed < 1 ? `${(1 / st.speed).toFixed(1)}× faster than` : `${st.speed.toFixed(1)}× slower than`} real time on this device${st.threads > 1 ? ` (${st.threads} threads)` : ""}.` : "";
      if (got >= n) { show(`Voice ready: ${VOICES[voiceKey].name}.${speed}`); return; }
      if (st.state === "loading") { show(st.total && st.loaded < st.total ? `Downloading the presenter's voice: ${Math.round((100 * st.loaded) / st.total)}% of ${MODEL_MB} MB (once; saved in this browser).` : "Starting the voice…"); return; }
      const left = madeCount >= 3 ? leftWords(secondsLeft(said.filter((x) => !clips.has(x.text)).map((x) => x.text), st)) : "";
      show(`${holding ? "Waiting for the voice: " : "Voicing: "}${got} of ${n} sentences ready${left ? `, ${left}` : ""}.${speed}${left ? " Each sentence is saved as it's made, so you can leave and come back." : ""}`);
      return;
    }
    const name = VOICES[voiceKey].name;
    if (prep === "failed" || st.state === "failed") {
      show(`Couldn't make the voice: ${String(st.reason || voice.status().reason || failReason || "the voice stopped").replace(/\.$/, "")}. The briefing plays silent with captions.`, { button: "Try again", warn: true });
      announce("Couldn't make the voice"); return;
    }
    if (prep === "ready" || (prep === "idle" && got >= n)) {
      if (prep === "ready" && voiceFailed) { show("The voice is ready.", { button: "Play from the start with voice" }); announce("Voice ready"); return; }
      show(`Voice: ${name}.`);
      if (prep === "ready") announce("Playing with voice");
      return;
    }
    if (prep === "running") {
      if (st.state === "loading" && st.total && st.loaded < st.total) {
        show(`Downloading the voice: ${Math.round(st.loaded / 1e6)} of ${Math.round(st.total / 1e6)} MB (once). It plays by itself when it's ready.`, { button: "Cancel", progress: st.loaded / st.total });
        announce(`Downloading the voice${st.loaded / st.total >= 0.5 ? ", half done" : ""}`); return;
      }
      const left = minutesLeft(st);
      show(`Getting the voice ready${left ? `, ${left.replace(/ left$/, " to go")}` : "…"}${playing ? " It's slower while the briefing plays, and you can start again with the voice when it's ready." : " It plays by itself when it's ready."}`, { button: "Cancel", progress: got ? got / n : null });
      announce(`Getting the voice ready${got / n >= 0.75 ? ", nearly there" : got / n >= 0.5 ? ", half done" : ""}`);
      return;
    }
    // Idle or cancelled: not asked for (yet). One button whatever is already kept: sentences shared with other briefings
    // are often in the store already, and the visitor needn't know (Rob, 4 Dec: a first visit offered to "finish" it).
    show(modelHere ? "The voice is made in your browser, which takes a few minutes." : `The voice is a ${MODEL_MB} MB download, once, then made in your browser, which takes a few minutes (longer on a phone).`, { button: "Play with voice" });
  }

  // ---- Playing ----
  let t = Math.max(0, +(P.get("t") || 0)), playing = false, last = 0, a0 = 0, t0 = 0;
  const resync = () => { if (ac && playing) { a0 = ac.currentTime; t0 = t; } };
  const clock = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
  const paint = () => { render(t); $("#seek").value = Math.round((t / TOTAL) * 1000); $("#clock").textContent = `${clock(t)} / ${clock(TOTAL)}`; };
  const setPlaying = (on) => {
    playing = on; last = performance.now();
    if (on && prep === "running") autoStart = false; // chose to watch silent meanwhile: offer the voice, don't spring it
    if (!on) { stopAudio(); holding = false; }
    else if (voice && (!voiceFailed || clips.size)) { ensureAudio().then(() => { stopAudio(); resync(); }); if (!voiceFailed) startVoicing(); }
    $("#play").textContent = on ? "Pause" : "Play"; $("#play").setAttribute("aria-label", on ? "Pause" : "Play");
    $("#start").hidden = on || t > 0;
    if (on) requestAnimationFrame(step);
  };
  function step(now) {
    if (!playing) return;
    if (missing(t)) {
      // Wait for the clip; the picture holds on this frame.
      if (!holding) { holding = true; stopAudio(); paintVoice(voice.status()); }
      last = now; requestAnimationFrame(step); return;
    }
    if (holding) { holding = false; resync(); paintVoice(voice.status()); }
    if (ac && ac.state === "running" && !voiceFailed) t = t0 + (ac.currentTime - a0);
    else t += Math.min(0.25, (now - last) / 1000);
    last = now;
    feed(t);
    if (t >= TOTAL) { t = TOTAL - 0.01; paint(); setPlaying(false); return; }
    paint();
    requestAnimationFrame(step);
  }
  // A fresh start (from the beginning, or again after the end) uses the narration once it is ready.
  const fresh = () => { if (prep === "ready" && voiceFailed) { voiceFailed = false; retime(); paintVoice(voice.status()); } };
  const toggle = () => { if (!playing && (t >= TOTAL - 0.05 || t === 0)) { t = 0; fresh(); } setPlaying(!playing); };
  $("#start").addEventListener("click", toggle);
  $("#play").addEventListener("click", toggle);
  const jump = (to) => { t = to; stopAudio(); resync(); $("#start").hidden = true; paint(); };
  $("#again").addEventListener("click", () => { fresh(); jump(0); setPlaying(true); });
  $("#seek").addEventListener("input", (e) => jump((+e.target.value / 1000) * TOTAL));
  chapters.addEventListener("click", (e) => { const d = e.target.closest("div[data-i]"); if (!d) return; jump(scenes[+d.dataset.i].start + 0.01); });
  // Which voice: Lily, Daniel or none, kept for next time. A change reloads, so the briefing is made once per voice.
  const pickEl = $("#voice-pick");
  if (pickEl) {
    pickEl.value = voice ? voiceKey : "off";
    pickEl.addEventListener("change", () => { try { localStorage.setItem("tobler.voice", pickEl.value); } catch { /* private mode */ } const u = new URL(location.href); u.searchParams.set("voice", pickEl.value); location.replace(u.href); });
  }
  // The voice by choice (Rob, 4 Dec): Play plays silent with captions; "Play with voice" makes whatever isn't kept yet
  // beside the player (above) and then plays from the start with it, with no second press. A voice that finishes while
  // the briefing plays silent doesn't interrupt it: it offers to start again with the voice.
  const askEl = $("#voice-on");
  // Asked for and not watching silent meanwhile: it plays with the voice by itself, from the start (Rob, 4 Dec).
  function narrationReady() {
    prep = "ready";
    const go = autoStart && !playing; autoStart = false;
    if (go) { voiceFailed = false; retime(); jump(0); setPlaying(true); }
    else if (!playing && t === 0) { voiceFailed = false; retime(); paint(); }
    paintVoice(voice.status());
  }
  if (byChoiceHere && !voiceFailed && !sentencesOf(briefing).every((x) => clips.has(x))) {
    modelCached().then((hit) => { modelHere = !!hit; paintVoice(voice.status()); });
    voiceFailed = true; retime(); // until the narration is made, plays silent
    askEl.addEventListener("click", () => {
      if (prep === "running") { gen++; voicing = null; voice.stop(); prep = "stopped"; autoStart = false; paintVoice(voice.status()); return; }
      if (prep === "ready") { voiceFailed = false; retime(); jump(0); setPlaying(true); paintVoice(voice.status()); return; }
      // Open the sound now, inside the press: Safari won't start it later without one.
      autoStart = !playing; ensureAudio().catch(() => {});
      prep = "running"; paintVoice(voice.status()); startVoicing();
    });
  } else if (byChoiceHere && voiceFailed) { prep = "failed"; failReason = "the voice's files couldn't be reached"; }
  else if (voice && !voiceFailed) startVoicing();
  barLive = true;
  paintVoice(voice ? voice.status() : {});
  document.addEventListener("keydown", (e) => { if (e.key === " " && !/^(INPUT|BUTTON|A)$/.test(document.activeElement?.tagName || "")) { e.preventDefault(); toggle(); } });
  // Full screen: the button in the controls goes in, Esc or the button on the film comes out; a press on the film
  // plays and pauses, as on any video player. Leaving by Esc is the browser's own and always works.
  const fsBtn = $("#fullscreen"), fsExit = $("#fs-exit");
  if (fsAllowed) {
    fsBtn.hidden = false;
    let idle = 0;
    const wake = () => { frame.classList.remove("idle"); clearTimeout(idle); if (isFull()) idle = setTimeout(() => frame.classList.add("idle"), 2500); };
    const onChange = () => {
      const on = isFull();
      frame.classList.toggle("fs", on); fsExit.hidden = !on;
      fsBtn.textContent = on ? "Exit full screen" : "Full screen";
      fit(); wake();
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    frame.addEventListener("pointermove", wake);
    const enter = () => { const p = frame.requestFullscreen ? frame.requestFullscreen() : frame.webkitRequestFullscreen(); if (p?.catch) p.catch(() => {}); };
    const leave = () => { const p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.(); if (p?.catch) p.catch(() => {}); };
    fsBtn.addEventListener("click", () => (isFull() ? leave() : enter()));
    fsExit.addEventListener("click", leave);
    $("#stage").addEventListener("click", (e) => { if (isFull() && !e.target.closest("#chapters")) toggle(); });
  }
  // A hidden tab stops drawing, so the briefing waits there and carries on from the same place.
  let wasPlaying = false;
  document.addEventListener("visibilitychange", () => { if (document.hidden) { wasPlaying = playing; if (playing) setPlaying(false); } else if (wasPlaying) setPlaying(true); });

  $("#sheet").hidden = false; $("#controls").hidden = false; $("#below").hidden = false;
  $("#below-note").textContent = `Made by Tobler from ${r.id}'s record; no figure here comes from a model. ${U.unitsLine(units)}${full ? "" : " From a shared link: the shapes behind the flags and on the site only."}`;
  status(basemap ? "" : "The basemap didn't load, so the briefing plays on a plain background.");
  paint();
  Object.assign(window.__video, { render, settle, basemap, units, play: () => setPlaying(true), pause: () => setPlaying(false), time: () => t,
    voice: { prep: () => prep, key: voice ? voiceKey : "off", clips: () => clips.size, sentences: () => said.length, holding: () => holding, failed: () => voiceFailed, status: () => voice?.status() || null, timed: briefing.timed } });
  // Live, since a clip arriving (or the voice failing) retimes the scenes.
  Object.defineProperty(window.__video, "total", { get: () => TOTAL, configurable: true });
  Object.defineProperty(window.__video, "scenes", { get: () => scenes.map(({ id, kind, title, start, dur, lead, sentStart, plan }) => ({ id, kind, title, start, dur, lead, sentStart, labels: plan.labels.length })), configurable: true });
}

try { await main(); }
catch (e) {
  status(e.message || String(e), true); window.__video.error = e.message || String(e);
  try { paintRunBar({ current: "briefing", record: null, briefing: true }); } catch { /* the bar is optional here */ }
}
finally { window.__video.ready = true; }
