// Headless browser check that what's cut out of a site stays cut out (F68, Rob, 2 Jan 2027): a file with cut-outs dropped on the map, the area on its card,
// the map itself, every edit by hand, a reload, and filling them in by choice. The drawing tool never holds more than the outside line.
// FILE=<a GeoJSON> runs it on a real site. Services are refused: this proves the page, not an answer.
// Run: node --import ./scripts/route-local.mjs scripts/browser-cutouts.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { areaKm2 } from "../js/measure.js";

const CHROME = process.argv[2] || "/usr/bin/google-chrome", SHOTS = process.env.SHOTS || "/tmp";
const sq = (x, y, r, back) => { const s = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]].map(([a, b]) => [-4.88 + a * 1.6, 50.37 + b]); return back ? s.reverse() : s; };
const MADE = { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "Cut-out site" }, geometry: { type: "MultiPolygon", coordinates: [
  [sq(0, 0, 0.01), sq(0.004, 0.003, 0.003, true), sq(-0.006, -0.005, 0.0015, true)], [sq(0.018, 0, 0.003), sq(0.018, 0, 0.001, true)]] } }] };
const text = process.env.FILE ? readFileSync(process.env.FILE, "utf8") : JSON.stringify(MADE), given = JSON.parse(text).features[0].geometry;
const ringsIn = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).reduce((n, p) => n + p.length - 1, 0);
const cuts = ringsIn(given), km2 = areaKm2(given);
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
const near = (a, b, share) => Math.abs(a - b) <= share * b;

for (const [label, viewport, touch] of [["desktop", { width: 1280, height: 860 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/openfreemap|wikidata|overpass|nominatim|versatiles/, (r) => r.abort());
  await page.route(/tobler-api/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  const open = async () => { await page.goto("http://localhost:8000/?app=1"); await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 }); await page.waitForTimeout(1000); };
  await open();
  await page.evaluate((t) => { const dt = new DataTransfer(); dt.items.add(new File([t], "site.geojson")); const m = document.querySelector("#map"); m.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true })); m.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); }, text);
  await page.waitForFunction(() => window.__ws.host.places().length === 1, null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const site = () => page.evaluate(() => { const p = window.__ws.host.places()[0]; return { g: p.feature.geometry, steps: p.origin.steps, edits: p.edits.map((e) => e.change), said: p.card.querySelector(".summary").textContent, note: [...document.querySelectorAll(".filecard")].at(-1)?.textContent || "", fill: !p.card.querySelector('[data-op="fill"]').hidden }; });
  // Is this spot filled as the site on the map?
  const drawn = (at) => page.evaluate((at) => { const m = window.__ws.map; return m.queryRenderedFeatures(m.project(at), { layers: ["aoi-fill"] }).length > 0; }, at);
  const middle = (ring) => { const r = ring.slice(0, -1); return [0, 1].map((k) => r.reduce((s, p) => s + p[k], 0) / r.length); };
  const largest = (g) => (g.type === "Polygon" ? [g.coordinates] : [...g.coordinates]).sort((a, b) => areaKm2({ type: "Polygon", coordinates: b }) - areaKm2({ type: "Polygon", coordinates: a }))[0];
  const bigHole = (g) => largest(g).slice(1).sort((a, b) => areaKm2({ type: "Polygon", coordinates: [b] }) - areaKm2({ type: "Polygon", coordinates: [a] }))[0];
  let s = await site();
  check(ringsIn(s.g) === cuts && near(areaKm2(s.g), km2, 0.003), `${label}: all ${cuts} cut-outs kept, ${(areaKm2(s.g) * 100).toFixed(1)} ha of ${(km2 * 100).toFixed(1)}`);
  check(new RegExp(`${cuts} areas inside it cut out`).test(s.note) && s.fill, `${label}: said as the site is made; filling them in is offered (${s.steps.join("; ")})`);
  check(!(await drawn(middle(bigHole(s.g)))), `${label}: the map shows the biggest as a gap`);
  await page.screenshot({ path: `${SHOTS}/cutouts-${label}-made.png` });

  await page.evaluate(() => window.__ws.host.places()[0].card.querySelector('[data-op="adjust"]').click());
  await page.waitForTimeout(2200);
  check(await page.evaluate(() => window.__ws.draw.getSnapshot().filter((f) => f.geometry.type === "Polygon").every((f) => f.geometry.coordinates.length === 1)), `${label}: the tool holds only the outside line, and takes it`);
  await page.screenshot({ path: `${SHOTS}/cutouts-${label}-edit.png` });
  // Dragged by a spot inside the outline that's open map, not a handle.
  const grab = await page.evaluate((ring) => {
    const m = window.__ws.map, c = document.querySelector("#map canvas"), box = c.getBoundingClientRect(), px = ring.map((p) => m.project(p)), inside = (x, y) => { let on = false; for (let i = 0, j = px.length - 1; i < px.length; j = i++) if (px[i].y > y !== px[j].y > y && x < ((px[j].x - px[i].x) * (y - px[i].y)) / (px[j].y - px[i].y) + px[i].x) on = !on; return on; };
    let best = null;
    for (let y = 20; y < box.height; y += 7) for (let x = 20; x < box.width; x += 7) if (inside(x, y) && document.elementFromPoint(x + box.x, y + box.y) === c) { const d = Math.min(...px.map((p) => Math.hypot(p.x - x, p.y - y))); if (!best || d > best.d) best = { x: x + box.x, y: y + box.y, d }; }
    return best;
  }, largest(s.g)[0]);
  const was = s;
  if (!touch) {
    await page.mouse.move(grab.x, grab.y); await page.mouse.down(); await page.mouse.move(grab.x + 30, grab.y + 12, { steps: 6 });
    await page.screenshot({ path: `${SHOTS}/cutouts-${label}-dragging.png` });
    await page.mouse.up(); await page.waitForTimeout(700);
    s = await site();
    const off = (a, b) => { const p = middle(a), q = middle(b); return [q[0] - p[0], q[1] - p[1]]; }, o = off(largest(was.g)[0], largest(s.g)[0]), h = off(bigHole(was.g), bigHole(s.g));
    check(Math.abs(o[0]) > 1e-5 && Math.abs(o[0] - h[0]) < 1e-6 && Math.abs(o[1] - h[1]) < 1e-6 && ringsIn(s.g) === cuts, `${label}: dragged on the map, what's cut out goes with it (${s.edits.at(-1)})`);
  }
  const before = s;
  await page.evaluate(() => window.__ws.host.places()[0].card.querySelector('[data-op="rotate"][data-deg="15"]').click());
  await page.waitForTimeout(600); s = await site();
  check(ringsIn(s.g) === cuts && near(areaKm2(s.g), areaKm2(before.g), 1e-4), `${label}: turned 15°, still ${cuts} and the same size`);
  await page.evaluate(() => window.__ws.host.places()[0].card.querySelector('[data-op="adjust-done"]').click());
  await page.waitForTimeout(1500);
  await open(); await page.click(".resume [data-op='resume']"); await page.waitForFunction(() => window.__ws.host.places().length === 1, null, { timeout: 20000 });
  const back = await site();
  check(JSON.stringify(back.g) === JSON.stringify(s.g), `${label}: the same after a reload`);
  await page.evaluate(() => { const c = window.__ws.host.places()[0].card; c.querySelector('[data-op="adjust"]').click(); });
  await page.waitForTimeout(1800);
  const b = page.locator('.shape:not(.gone) [data-op="fill"]'); await b.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/cutouts-${label}-fill.png` }); await b.click();
  await page.waitForTimeout(900); s = await site();
  check(ringsIn(s.g) === 0 && !s.fill && /cut-outs? filled in \(adds/.test(s.edits.at(-1)), `${label}: filled in by choice, and said: ${s.edits.at(-1)}; ${s.said}`);
  check(!errors.length, `${label}: no page errors ${errors.join(" | ")}`);
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
