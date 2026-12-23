// Headless browser check that the conversation stays on the site the person last touched (F125, 23 Dec: a site drawn
// inside Edinburgh lost the focus to Edinburgh, because the click that finished it also reached the shape beneath).
// After every step the header, the active card, the working set and the analyst's summary must name one site, the same
// one (scripts/site-in-focus.mjs). Every drawing tool, inside a bigger place, desktop and phone (taps).
// The model and outside services are refused: this proves the page, not an answer.
// Run: node --import ./scripts/route-local.mjs scripts/browser-flow.mjs [chrome path]
import { chromium } from "playwright-core";
import { siteInFocus } from "./site-in-focus.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };

// A town-sized place, as the analyst suggests one from words.
const town = (() => { const c = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * 2 * Math.PI; c.push([+(-3.2 + 0.16 * Math.cos(a)).toFixed(5), +(55.93 + 0.09 * Math.sin(a)).toFixed(5)]); } c.push(c[0]); return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [c] } }; })();
const TOOLS = { polygon: [[0, 0], [50, 4], [54, 44], [4, 48], [0, 0]], rectangle: [[0, 0], [50, 44]], circle: [[0, 0], [30, 24]], linestring: [[0, 0], [50, 30], [50, 30]], point: [[0, 0]] };

for (const [label, viewport, touch] of [["desktop", { width: 1280, height: 820 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  for (const [tool, points] of Object.entries(TOOLS)) {
    const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/openfreemap|wikidata|overpass|nominatim|versatiles/, (r) => r.abort());
    await page.route(/tobler-api(?![^/]*\/skills$)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
    await page.goto("http://localhost:8000/");
    await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
    await page.waitForTimeout(800);
    await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Edinburgh", origin: { method: "words", words: "Edinburgh", anchor: { name: "Edinburgh" }, confidence: "high", steps: [], at: new Date().toISOString() } }), town);
    await page.waitForTimeout(1500);
    let f = await siteInFocus(page);
    check(f.site === "Edinburgh", `${label}, ${tool}: a suggested place takes the focus everywhere (${JSON.stringify(f.says)})`);

    await page.evaluate(() => document.getElementById("drawbtn").click());
    await page.evaluate((t) => document.querySelector(`.tools [data-mode="${t}"]`).click(), tool);
    await page.waitForTimeout(500);
    // Somewhere on the open map that's inside the town: found, not assumed, as the view fits itself to the town.
    const at = await page.evaluate(() => {
      const map = window.__ws.map, r = map.getCanvas().getBoundingClientRect();
      const free = (x, y) => document.elementFromPoint(x, y) === map.getCanvas() && map.queryRenderedFeatures([x - r.left, y - r.top], { layers: ["aoi-fill"] }).length;
      for (let y = r.top + 20; y < r.bottom - 60; y += 10) for (let x = r.left + 20; x < r.right - 70; x += 10) if (free(x, y) && free(x + 56, y) && free(x + 56, y + 50) && free(x, y + 50)) return { x, y };
      return null;
    });
    if (!at) { check(false, `${label}, ${tool}: nowhere free on the map inside the town to draw`); await ctx.close(); continue; }
    for (const [dx, dy] of points) {
      if (touch) await page.touchscreen.tap(at.x + dx, at.y + dy);
      else { await page.mouse.move(at.x + dx, at.y + dy, { steps: 3 }); await page.mouse.click(at.x + dx, at.y + dy); }
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(900);
    f = await siteInFocus(page);
    const drawn = f.sites.find((n) => n !== "Edinburgh");
    check(f.sites.length === 2, `${label}, ${tool}: the shape became a site (${f.sites.join(", ")})`);
    check(!!drawn && f.site === drawn, `${label}, ${tool}: the site just drawn keeps the focus, though it's inside Edinburgh (${JSON.stringify(f.says)})`);
    await page.screenshot({ path: `${SHOTS}/flow-${label}-${tool}.png` });

    // The next click, with the drawing over, still picks a site from the map.
    const edge = await page.evaluate(({ x, y }) => {
      const map = window.__ws.map, r = map.getCanvas().getBoundingClientRect();
      const only = (a, b) => { if (document.elementFromPoint(a, b) !== map.getCanvas()) return false; const n = map.queryRenderedFeatures([[a - r.left - 6, b - r.top - 6], [a - r.left + 6, b - r.top + 6]], { layers: ["aoi-fill", "aoi-red", "aoi-search", "aoi-pt"] }); const inside = (dx, dy) => map.queryRenderedFeatures([a - r.left + dx, b - r.top + dy], { layers: ["aoi-fill"] }).length; return inside(-12, 0) && inside(12, 0) && inside(0, -12) && inside(0, 12) && new Set(n.map((q) => q.properties.pid)).size === 1 && n[0].properties.label.startsWith("Edinburgh"); };
      for (let b = r.top + 20; b < r.bottom - 20; b += 10) for (let a = r.left + 20; a < r.right - 20; a += 10) if (Math.hypot(a - x, b - y) > 90 && only(a, b)) return { x: a, y: b };
      return null;
    }, at);
    if (edge) {
      if (touch) await page.touchscreen.tap(edge.x, edge.y); else await page.mouse.click(edge.x, edge.y);
      await page.waitForTimeout(700);
      f = await siteInFocus(page);
      check(f.site === "Edinburgh", `${label}, ${tool}: a click on Edinburgh afterwards goes back to it (${JSON.stringify(f.says)})`);
    } else check(false, `${label}, ${tool}: nowhere on Edinburgh alone to click`);
    check(errors.length === 0, `${label}, ${tool}: no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
    await ctx.close();
  }
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
