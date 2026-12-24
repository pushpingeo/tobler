// figure-time.html (V1 step 4, 24 Dec 2026): times the placing of a map figure on whatever device opens it, a phone above
// all. The figure is made up here, from Tobler's copy of OpenStreetMap near Linlithgow, so where it belongs is known and no
// one's drawing is used. It then goes through the same worker a real one will. Linked from nowhere; sends nothing.
import { distanceKm } from "./measure.js";
import { metresAbout, readGround } from "./figureground.js";
import { toPlane } from "./figurematch.js";
import { startFigure, settle } from "./figureplace.js";
import { lonLatOf, overFrame, turned } from "./figurefit.js";
import { pinnedOsm } from "./pins.js";
import { wholeRanges } from "./wholerange.js";

globalThis.fetch = wholeRanges(globalThis.fetch.bind(globalThis)); // two goes on one page read the same ground

const $ = (id) => document.getElementById(id), KEY = "tobler-figure-time";
const DPI = 200, W = 3307, H = 2339, FRAME = [90, 90, 2700, 2250], MID = [1395, 1170]; // an A3 sheet, its map and its title block
// where: the middle of the map. said: where the fit is told to start, as if from a place's name.
const KINDS = {
  wide: { name: "wind farm map, 1:25,000", scale: 25000, where: [-3.625, 55.965], said: [-3.611, 55.973], kinds: ["roads", "water"] },
  plan: { name: "site plan, 1:2,500", scale: 2500, where: [-3.6045, 55.9745], said: [-3.598, 55.9775], kinds: ["roads", "water", "buildings"] },
};
const TURN = 0.011; // radians: what a grid's north is off true north by
const store = { get() { try { return sessionStorage.getItem(KEY); } catch { return null; } }, set(v) { try { if (v) sessionStorage.setItem(KEY, v); else sessionStorage.removeItem(KEY); } catch { /* not kept */ } } };

async function drawFigure(kind, pins) {
  const { scale, where, kinds } = KINDS[kind], m = (scale * 0.0254) / DPI, t0 = performance.now(), { inv } = metresAbout(where);
  const g = await readGround({ start: where, half_m: (Math.hypot(FRAME[2] - FRAME[0], FRAME[3] - FRAME[1]) / 2) * m, kinds, market: "uk", pins });
  if (g.why) throw new Error(g.why);
  const read_ms = performance.now() - t0, canvas = document.createElement("canvas"), c = canvas.getContext("2d", { willReadFrequently: true });
  canvas.width = W; canvas.height = H;
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
  c.save(); c.beginPath(); c.rect(FRAME[0], FRAME[1], FRAME[2] - FRAME[0], FRAME[3] - FRAME[1]); c.clip();
  const cos = Math.cos(TURN) / m, sin = Math.sin(TURN) / m, at = (x, y) => [MID[0] + x * cos + y * sin, MID[1] + x * sin - y * cos];
  c.lineJoin = "round";
  for (const { kind: k, edge, xy } of g.lines) {
    c.beginPath();
    for (let i = 0; i < xy.length; i += 2) c[i ? "lineTo" : "moveTo"](...at(xy[i], xy[i + 1]));
    if (edge) { c.closePath(); c.fillStyle = k === "water" ? "#cfe3f1" : "#e7ddd0"; c.fill(); }
    c.strokeStyle = { roads: "#8a8a86", water: "#6aa5cd", buildings: "#9b8b78" }[k]; c.lineWidth = k === "roads" ? 5 : 3; c.stroke();
  }
  // what a real one has over the map: a site outline, turbines, labels
  c.strokeStyle = "#d3202a"; c.lineWidth = 9; c.beginPath();
  [[820, 700], [1500, 610], [1960, 980], [1830, 1620], [1180, 1700], [760, 1250]].forEach((p, i) => c[i ? "lineTo" : "moveTo"](...p)); c.closePath(); c.stroke();
  c.fillStyle = "#17212b"; c.font = "34px sans-serif";
  for (let i = 0; i < 9; i++) { const x = 980 + (i % 3) * 330, y = 850 + Math.floor(i / 3) * 290; c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill(); c.fillText(`T${i + 1}`, x + 22, y - 12); }
  c.restore();
  c.strokeStyle = "#17212b"; c.lineWidth = 4; c.strokeRect(FRAME[0], FRAME[1], FRAME[2] - FRAME[0], FRAME[3] - FRAME[1]); c.strokeRect(2730, 90, 490, 2160);
  c.fillStyle = "#17212b"; c.font = "44px sans-serif"; ["A made-up site", "Figure 1", `1:${scale.toLocaleString("en-GB")} at A3`, "Drawn for timing"].forEach((t, i) => c.fillText(t, 2770, 1700 + i * 90));
  const small = $("shown"); small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
  const { data } = c.getImageData(0, 0, W, H);
  canvas.width = canvas.height = 0; // a phone keeps a canvas's memory until it's told not to
  // where a place on the page really is, by the same sums the fit's answer is read with
  return { im: { w: W, h: H, d: data }, truth: (pts) => pts.map((p) => inv(toPlane([m, TURN, 0, 0], p, MID))), read_ms };
}

const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
async function time(kind) {
  const K = KINDS[kind], state = $("state"), bar = $("bar"), out = $("out");
  for (const id of ["wide", "plan"]) $(id).disabled = true;
  out.hidden = $("copy").hidden = true; bar.hidden = false; bar.value = 0; state.textContent = "Reading the map lines…";
  let lock = null, away = 0;
  const left = () => { if (document.hidden) away++; };
  document.addEventListener("visibilitychange", left);
  try { lock = await navigator.wakeLock?.request("screen"); } catch { /* the page says to keep the screen on */ }
  store.set(K.name);
  try {
    const pins = pinnedOsm({ pins: await (await fetch("catalogue/pins.json")).json() }), { im, truth, read_ms } = await drawFigure(kind, pins);
    $("shown").hidden = $("credit").hidden = false;
    const w = startFigure(), t0 = performance.now();
    const r = await w.place({ im, printed: { scale: K.scale, dpi: DPI }, start: K.said, near: false, market: "uk", pins, kinds: K.kinds }, (p) => { state.textContent = `${p.step[0].toUpperCase()}${p.step.slice(1)}…`; bar.value = p.share; });
    const all = performance.now() - t0;
    w.stop();
    let said = r.refused ? `not placed: ${r.refused}` : null;
    if (r.fit) { // checked over the map, on the page as it was drawn
      const pts = overFrame({ frame: FRAME }, 7), got = lonLatOf(r, turned(r, pts)), d = truth(pts).map((p, i) => distanceKm(p, got[i]) * 1000), v = await settle(r, { scale: K.scale });
      said = `${v.accept ? "accepted" : `refused (${v.why.join("; ")})`}, ${(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1)} m out on average, ${Math.max(...d).toFixed(1)} m at worst`;
    }
    const t = r.took_ms, e = r.evidence, lines = [
      `${K.name}: ${secs(all)}`, said, "",
      `reading the page ${secs(t.straighten + t.frames + t["scale bar"])}`, `map lines ${secs(t.OpenStreetMap)} (first download ${secs(read_ms)}, not counted)`,
      `which part is the map ${secs(t["choose the frame"] ?? 0)}, ${e.frames_tried?.length ?? 1} tried`, `search ${secs(t["rough search"] ?? 0)}`,
      `refining and checking ${secs((t.refine ?? 0) + (t["refit on halves"] ?? 0) + (t["each half of the map"] ?? 0))}`, `matching memory ${e.memory_mb ?? "?"} MB`, "",
      `${navigator.hardwareConcurrency || "?"} cores${navigator.deviceMemory ? `, ${navigator.deviceMemory} GB or more` : ""}, screen ${screen.width} × ${screen.height}`, navigator.userAgent,
      ...(away ? ["The page was hidden part of the way through, so this time may be too long."] : []),
    ];
    out.textContent = lines.join("\n"); out.hidden = $("copy").hidden = false; state.textContent = "Done."; bar.hidden = true;
    window.__time = { all, record: r, said };
  } catch (e) { state.textContent = `It stopped: ${e.message || e}`; bar.hidden = true; }
  store.set(null); lock?.release?.(); document.removeEventListener("visibilitychange", left);
  for (const id of ["wide", "plan"]) $(id).disabled = false;
}
for (const id of ["wide", "plan"]) $(id).onclick = () => time(id);
$("copy").onclick = async () => { try { await navigator.clipboard.writeText($("out").textContent); $("copy").textContent = "Copied"; setTimeout(() => { $("copy").textContent = "Copy the result"; }, 1500); } catch { getSelection().selectAllChildren($("out")); } };
const was = store.get(); // still set only if the page went before it finished
if (was) { $("state").textContent = `The last try (${was}) didn't finish: the page was reloaded or closed part of the way. If you didn't do that, the browser did, most likely for want of memory.`; store.set(null); }
