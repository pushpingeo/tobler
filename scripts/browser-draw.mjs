// Headless browser check that drawing stays light however big the project is (Rob, 1 Dec: drawing an area lagged, the
// outline trailing the line and taking seconds to catch up). While a shape is being drawn, each pointer move may only
// touch the shape in hand: the places already on the map aren't sent to the map again, and the tree of sites isn't
// rebuilt. The project here holds outlines with thousands of corners, as a place found from OpenStreetMap can.
// Run: node --import ./scripts/route-local.mjs scripts/browser-draw.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);

// A wobbly ring with n corners round a centre: a stand-in for a detailed outline.
const ring = (cx, cy, r, n) => { const c = []; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, w = r * (1 + 0.08 * Math.sin(a * 37)); c.push([+(cx + w * Math.cos(a) * 1.8).toFixed(6), +(cy + w * Math.sin(a)).toFixed(6)]); } c.push(c[0]); return c; };
const big = (i) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring(-3.75 + i * 0.05, 56.05, 0.012, +(process.env.CORNERS || 6000))] } });

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }]]) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim)/, (r) => r.abort());
  await page.route(/^https:\/\/.*tobler-api/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);
  for (let i = 0; i < 6; i++) await page.evaluate(({ f, name }) => window.__ws.host.addPlace({ feature: f, name, origin: { method: "drawn", confidence: "high", steps: [], at: new Date().toISOString() } }), { f: big(i), name: `Big outline ${i + 1}` });
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-3.6, 55.975], zoom: 12 }));
  await page.waitForTimeout(1500);

  // Count what a pointer move costs: sends of the places' source to the map, rebuilds of the tree, and long tasks.
  await page.evaluate(() => {
    const ws = window.__ws, src = ws.map.getSource("aoi"), set = src.setData.bind(src);
    window.__n = { places: 0, corners: 0, tree: 0, long: 0, longMs: 0 };
    src.setData = (d) => { window.__n.places++; window.__n.corners += JSON.stringify(d).length; return set(d); };
    new MutationObserver(() => { window.__n.tree++; }).observe(document.getElementById("sitetree"), { childList: true });
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__n.long++; window.__n.longMs += e.duration; } }).observe({ entryTypes: ["longtask"] }); } catch { /* not supported */ }
  });
  await page.click("#drawbtn");
  await page.click('.tools [data-mode="polygon"]');
  const box = await page.evaluate(() => { const r = window.__ws.map.getCanvas().getBoundingClientRect(); return { x: r.left + r.width * 0.62, y: r.top + r.height * 0.5 }; });
  const corners = [[0, 0], [220, 10], [240, 180], [20, 200]];
  const before = await page.evaluate(() => ({ ...window.__n }));
  // PROFILE=1 prints where the script time went while drawing (by function), for hunting a slowdown.
  const cdp = process.env.PROFILE ? await ctx.newCDPSession(page) : null;
  if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); }
  const t0 = Date.now();
  let moves = 0;
  let from = [-60, -40];
  for (const [dx, dy] of corners) {
    for (let k = 1; k <= 15; k++) { await page.mouse.move(box.x + from[0] + ((dx - from[0]) * k) / 15, box.y + from[1] + ((dy - from[1]) * k) / 15); moves++; }
    await page.mouse.click(box.x + dx, box.y + dy);
    from = [dx, dy];
  }
  for (let k = 1; k <= 15; k++) { await page.mouse.move(box.x + 20 - (20 * k) / 15, box.y + 200 - (200 * k) / 15); moves++; }
  await page.waitForTimeout(300);
  const mid = await page.evaluate(() => ({ ...window.__n, live: window.__ws.map.getSource("aoi-live")?._data?.features?.length ?? null }));
  const drawMs = Date.now() - t0;
  if (cdp) {
    const { profile } = await cdp.send("Profiler.stop");
    const self = new Map(); const dt = profile.timeDeltas; const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, i) => { const n = byId.get(id); const k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").slice(-2).join("/")}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
    console.log([...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `  ${Math.round(v)} ms  ${k}`).join("\n"));
  }
  await page.screenshot({ path: `${SHOTS}/draw-${label}-mid.png` });
  await page.mouse.click(box.x, box.y); // the first corner again closes the area
  await page.waitForFunction(() => window.__ws.places.size === 7, null, { timeout: 15000 }).catch(() => {});
  const tDone = Date.now();
  await page.waitForFunction(() => window.__ws.map.getSource("aoi")._data.features.length === 7, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const end = await page.evaluate(() => ({ ...window.__n, places_n: window.__ws.places.size, ours: window.__ws.map.getSource("aoi")._data.features.length, live: window.__ws.map.getSource("aoi-live")?._data?.features?.length ?? null,
    card: document.querySelectorAll(".shape").length, name: [...document.querySelectorAll(".shape h2 .name")].at(-1)?.textContent || "" }));
  const sent = mid.places - before.places, tree = mid.tree - before.tree;
  console.log(`${label}: ${moves} moves in ${drawMs} ms; places re-sent ${sent} times (${Math.round((mid.corners - before.corners) / 1e6)} MB of outlines); tree rebuilt ${tree} times; long tasks ${mid.long - before.long} (${Math.round(mid.longMs - before.longMs)} ms); the finished shape was on the map ${Date.now() - tDone - 500} ms after the last click`);
  check(sent === 0, `${label}: while drawing, the places already on the map aren't sent to it again (${sent} sends in ${moves} moves)`);
  check(tree === 0, `${label}: while drawing, the tree of sites isn't rebuilt (${tree} rebuilds)`);
  check(mid.live === 1, `${label}: the shape in hand has its own layer, redrawn as it grows (${mid.live})`);
  check(end.places_n === 7 && end.ours === 7 && end.live === 0 && end.card === 7, `${label}: finished, the new area is a place with a card and joins the others on the map (${end.places_n} places, ${end.ours} drawn, ${end.card} cards, "${end.name}")`);
  // At rest the drawing tool holds no places; a click on one still brings its card forward; Adjust puts it in the tool.
  const rest = await page.evaluate(() => ({ held: window.__ws.draw.getSnapshot().length, mode: window.__ws.draw.getMode() }));
  check(rest.held === 0 && rest.mode === "select", `${label}: at rest the drawing tool holds no shapes (${rest.held}), so a new one costs the same in any project`);
  const first = await page.evaluate(() => { const ws = window.__ws; const p = [...ws.places.values()][0]; ws.map.jumpTo({ center: [-3.75, 56.05], zoom: 12 }); return p.id; });
  await page.waitForTimeout(1200);
  const pt = await page.evaluate(() => { const ws = window.__ws; const q = ws.map.project([-3.75, 56.05]); const r = ws.map.getCanvas().getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(400);
  const clicked = await page.evaluate((id) => ({ active: window.__ws.places.get(id).card.classList.contains("active"), held: window.__ws.draw.getSnapshot().length }), first);
  check(clicked.active && clicked.held === 0, `${label}: a click on a place at rest brings its card forward and leaves the shape alone (${JSON.stringify(clicked)})`);
  await page.evaluate((id) => { const c = window.__ws.places.get(id).card; if (c.classList.contains("folded")) c.querySelector("header [data-op=fold]").click(); c.querySelector('[data-op="adjust"]').click(); }, first);
  await page.waitForTimeout(400);
  const adj = await page.evaluate((id) => ({ held: window.__ws.draw.getSnapshot().filter((f) => f.id === id).length, selected: window.__ws.draw.getSnapshot().some((f) => f.properties?.selected) }), first);
  await page.evaluate((id) => window.__ws.places.get(id).card.querySelector('[data-op="adjust-done"]').click(), first);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({ held: window.__ws.draw.getSnapshot().length, n: window.__ws.places.size, ours: window.__ws.map.getSource("aoi")._data.features.length }));
  check(adj.held === 1 && adj.selected && after.held === 0 && after.n === 7 && after.ours === 7, `${label}: Adjust puts the place in the drawing tool with its handles; Done takes it out again, still a place (${JSON.stringify(adj)} then ${JSON.stringify(after)})`);
  check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 2).join(" | ")}` : ""}`);
  await page.screenshot({ path: `${SHOTS}/draw-${label}-done.png` });
  await ctx.close();
}
// The map's own controls follow the window (Rob, 1 Dec: a window that opened narrow and was widened had no zoom
// buttons and its credits at the top). Wide: zoom, scale bar, credits, in that order from the top, bottom right.
{
  const ctx = await browser.newContext({ viewport: { width: 600, height: 800 } });
  const page = await ctx.newPage();
  // A stand-in for the browser's speech recogniser: it starts when asked, says what the check tells it to, and, like
  // the real one, takes a while to end after stop() and delivers its last words on the way out.
  await page.addInitScript(() => {
    window.__sr = [];
    window.SpeechRecognition = class {
      constructor() { window.__sr.push(this); }
      start() { setTimeout(() => this.onstart?.(), 10); }
      say(list) { const results = list.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })); this.onresult?.({ results }); }
      stop() { this.stopped = true; setTimeout(() => { if (this.late) this.say(this.late); this.onend?.(); }, 1200); }
      abort() { this.aborted = true; setTimeout(() => { if (this.late) this.say(this.late); this.onend?.(); }, 300); }
    };
  });
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim|eox)/, (r) => r.abort());
  await page.route(/^https:\/\/.*tobler-api/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  const where = () => page.evaluate(() => {
    const top = (sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().top) : null; };
    return { zoom: top(".maplibregl-ctrl-bottom-right .maplibregl-ctrl-zoom-in"), scale: top(".maplibregl-ctrl-bottom-right .maplibregl-ctrl-scale"), credits: top(".maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib"), creditsTop: top(".maplibregl-ctrl-top-right .maplibregl-ctrl-attrib"), n: document.querySelectorAll(".maplibregl-ctrl-attrib").length };
  });
  const narrow = await where();
  check(narrow.zoom === null && narrow.creditsTop !== null && narrow.n === 1, `narrow window: credits at the top, clear of the sheet; no zoom buttons (${JSON.stringify(narrow)})`);
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.waitForTimeout(600);
  const wide = await where();
  check(wide.zoom !== null && wide.scale !== null && wide.credits !== null && wide.zoom < wide.scale && wide.scale < wide.credits && wide.creditsTop === null && wide.n === 1, `widened: zoom buttons, then the scale bar, then the credits under it, bottom right (${JSON.stringify(wide)})`);
  await page.screenshot({ path: `${SHOTS}/draw-controls-wide.png` });
  await page.setViewportSize({ width: 600, height: 800 });
  await page.waitForTimeout(600);
  const back = await where();
  check(back.zoom === null && back.creditsTop !== null && back.n === 1, `narrowed again: back to the phone's places (${JSON.stringify(back)})`);
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.waitForTimeout(500);

  // Map or satellite (Rob, 1 Dec): one small switch, named for the view a tap goes to.
  const bm = () => page.evaluate(() => { const b = document.getElementById("basemap-switch"), ws = window.__ws; const r = b.getBoundingClientRect(); const k = document.getElementById("key");
    return { shown: !b.hidden && r.width > 0, label: b.textContent.trim(), pressed: b.getAttribute("aria-pressed"), layer: ws.map.getLayoutProperty("satellite", "visibility"), right: Math.round(innerWidth - r.right), top: Math.round(r.top),
      under: ws.map.getStyle().layers.findIndex((l) => l.id === "satellite") < ws.map.getStyle().layers.findIndex((l) => l.id === "aoi-fill"), credit: ws.map.getSource("satellite").attribution, kept: localStorage.getItem("tobler.basemap"), keyTop: parseInt(getComputedStyle(k).top, 10) }; });
  const m0 = await bm();
  check(m0.shown && m0.label === "Satellite" && m0.pressed === "false" && m0.layer === "none" && m0.right === 16 && m0.top === 16 && m0.under && m0.keyTop > 50, `the map starts on the grey map with a "Satellite" switch top right, the key under it (${JSON.stringify({ ...m0, credit: undefined })})`);
  await page.click("#basemap-switch");
  const m1 = await bm();
  check(m1.label === "Map" && m1.pressed === "true" && m1.layer === "visible" && m1.kept === "satellite" && /Sentinel-2 cloudless - https:\/\/s2maps\.eu.*EOX IT Services GmbH.*Copernicus Sentinel data 2016/.test(m1.credit), `a tap shows the satellite layer under Tobler's own layers, with EOX's credit, and the switch reads "Map" (${m1.label}, ${m1.layer})`);
  await page.screenshot({ path: `${SHOTS}/draw-satellite-switch.png` });
  await page.click("#basemap-switch");
  const m2 = await bm();
  check(m2.label === "Satellite" && m2.layer === "none" && m2.kept === "map", `and back (${m2.label}, ${m2.layer})`);

  // The microphone (Rob, 1 Dec: it didn't come on and off reliably, and the words were jumbled).
  const mic = () => page.evaluate(() => { const b = document.getElementById("mic"); return { on: b.classList.contains("on"), pressed: b.getAttribute("aria-pressed"), box: document.getElementById("say").value, line: document.querySelector("#activity .activity-text").textContent, recs: window.__sr.length }; });
  await page.fill("#say", "Screen this");
  await page.click("#mic");
  const s0 = await mic();
  await page.waitForTimeout(80);
  await page.evaluate(() => window.__sr.at(-1).say([["as a", false]]));
  await page.evaluate(() => window.__sr.at(-1).say([["as a solar", true], [" farm near", false]]));
  const s1 = await mic();
  check(s0.on && s0.pressed === "true" && /^Listening/.test(s1.line) && s1.box === "Screen this as a solar farm near", `the microphone shows on at once, and the words follow what was typed (${JSON.stringify(s1)})`);
  await page.evaluate(() => { window.__sr.at(-1).late = [["as a solar", true], [" farm near Perth", true]]; });
  await page.click("#mic");
  const s2 = await mic();
  await page.waitForTimeout(1500);
  const s3 = await mic();
  check(!s2.on && s2.pressed === "false" && s2.line === "" && !s3.on && s3.box === "Screen this as a solar farm near Perth" && s3.recs === 1, `a second tap shows it off at once, before the recogniser has ended, and its last words still land (${JSON.stringify(s2)} then "${s3.box}")`);
  // Android's list repeats the phrase so far in every result.
  await page.fill("#say", "");
  await page.click("#mic");
  await page.waitForTimeout(60);
  await page.evaluate(() => window.__sr.at(-1).say([["screen", true], ["screen this", true], ["screen this site", true]]));
  const s4 = await mic();
  check(s4.box === "screen this site" && s4.recs === 2, `a list that repeats itself is said once (${s4.box})`);
  // Sending ends dictation; late words don't go into the emptied box.
  await page.evaluate(() => { window.__sr.at(-1).late = [["screen this site again", true]]; });
  await page.click("#ask .send");
  await page.waitForTimeout(900);
  const s5 = await mic();
  check(!s5.on && s5.box === "" && (await page.evaluate(() => window.__sr.at(-1).aborted === true)), `sending stops the microphone, and words that arrive late stay out of the box ("${s5.box}")`);
  await ctx.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
