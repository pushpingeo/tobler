// Headless browser check of the map's start (Rob, 8 Dec): the workspace opens on the country the browser's time
// zone points to (the UK for anywhere outside Tobler's markets), clear of the chat panel, and a double click (a double tap on a trackpad) zooms in while the map is at rest but not while a
// shape is being drawn, where a double click belongs to the drawing tool. Desktop, a small laptop window and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-startview.mjs [chrome path].
import { chromium, webkit } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const browser = process.env.ENGINE === "webkit" ? await webkit.launch() : await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
// Places that must be in view at the start, and whether the point sits in the map's clear area (not under the panel).
const MARKS = { Lerwick: [-1.14, 60.15], Belfast: [-5.93, 54.6], Penzance: [-5.54, 50.12], Lowestoft: [1.75, 52.48] };

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["laptop", { width: 1024, height: 680 }], ["phone", { width: 390, height: 844 }]]) {
  const context = await browser.newContext({ viewport, timezoneId: "Europe/London" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata|nominatim)/, (r) => r.abort());
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);

  const seen = await page.evaluate((marks) => {
    const m = window.__ws.map, r = m.getCanvas().getBoundingClientRect();
    return { zoom: m.getZoom(), w: r.width, h: r.height,
      at: Object.fromEntries(Object.entries(marks).map(([k, ll]) => { const p = m.project(ll); return [k, [p.x, p.y]]; })) };
  }, MARKS);
  const inView = Object.entries(seen.at).filter(([, [x, y]]) => x >= 0 && x <= seen.w && y >= 0 && y <= seen.h).map(([k]) => k);
  check(inView.length === 4, `${label}: opens on the UK, ${inView.join(", ")} in view (zoom ${seen.zoom.toFixed(2)})`);
  check(seen.zoom > 3, `${label}: zoomed to the UK, not the world (zoom ${seen.zoom.toFixed(2)})`);
  // A phone opens a level closer (Rob, 19 Dec): zoom-4 tiles, about 0.9 MB, not zoom 3's 2.3 MB.
  if (label === "phone") check(seen.zoom >= 4, `${label}: one level closer than the fit, so zoom-4 tiles (zoom ${seen.zoom.toFixed(2)})`);
  if (label !== "phone") {
    // Belfast and Penzance are the west edge; on desktop the chat panel covers the left 520-odd pixels.
    check(seen.at.Belfast[0] > 520 && seen.at.Penzance[0] > 520, `${label}: the west of the UK is clear of the chat panel (Belfast x ${Math.round(seen.at.Belfast[0])})`);
  }

  // Double click at rest zooms in.
  const box = await page.locator("#map canvas").boundingBox();
  const spot = label === "phone" ? [box.x + box.width / 2, box.y + 200] : [box.x + box.width * 0.7, box.y + box.height / 2];
  const zoomAt = () => page.evaluate(() => window.__ws.map.getZoom());
  let z0 = await zoomAt();
  await page.mouse.dblclick(...spot);
  await page.waitForTimeout(900);
  let z1 = await zoomAt();
  check(z1 > z0 + 0.5, `${label}: double click at rest zooms in (${z0.toFixed(2)} → ${z1.toFixed(2)})`);

  // While drawing a line, a double click belongs to the tool: no zoom.
  await page.evaluate(() => window.__ws.draw.setMode("linestring"));
  // setMode in the page also runs Tobler's own; the drawing tool alone is what a draw button press starts.
  const dz = await page.evaluate(() => window.__ws.map.doubleClickZoom.isEnabled());
  check(!dz, `${label}: double-click zoom off while drawing`);
  // Back to select through the page's own Cancel (Escape), which goes through Tobler's setMode.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const back = await page.evaluate(() => ({ mode: window.__ws.draw.getMode(), dz: window.__ws.map.doubleClickZoom.isEnabled() }));
  check(back.mode === "select" && back.dz, `${label}: back at rest, double-click zoom on again`);
  z0 = await zoomAt();
  await page.mouse.dblclick(spot[0] - 40, spot[1]);
  await page.waitForTimeout(900);
  z1 = await zoomAt();
  check(z1 > z0 + 0.5, `${label}: double click zooms again after drawing (${z0.toFixed(2)} → ${z1.toFixed(2)})`);

  if (label === "desktop") await page.screenshot({ path: "/tmp/startview-desktop.png" });
  if (label === "phone") { await page.reload(); await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 }); await page.waitForTimeout(800); await page.screenshot({ path: "/tmp/startview-phone.png" }); }
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 2).join(" | ")}` : ""}`);
  await context.close();
}

// Other zones: each market opens on itself, clear of the panel; Tokyo isn't a market, so the UK.
const ZONES = [["Europe/Amsterdam", "NL", [4.9, 52.37], [6.57, 53.22]], ["Australia/Sydney", "AU", [115.86, -31.95], [151.21, -33.87]],
  ["America/Chicago", "US", [-122.42, 37.77], [-71.06, 42.36]], ["Asia/Tokyo", "GB", [-5.93, 54.6], [1.75, 52.48]]];
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  for (const [tz, key, westMark, eastMark] of ZONES) {
    const context = await browser.newContext({ viewport, timezoneId: tz });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata|nominatim)/, (r) => r.abort());
    await page.goto("http://localhost:8000/");
    await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
    await page.waitForTimeout(800);
    const seen = await page.evaluate((m2) => { const m = window.__ws.map, r = m.getCanvas().getBoundingClientRect(); return { v: window.__ws.startView(), w: r.width, h: r.height, pts: m2.map((ll) => { const p = m.project(ll); return [p.x, p.y]; }) }; }, [westMark, eastMark]);
    const clearLeft = label === "phone" ? 0 : 520;
    const ok = seen.pts.every(([x, y]) => x >= clearLeft && x <= seen.w && y >= 0 && y <= seen.h);
    check(seen.v.key === key && seen.v.from === (key === "GB" ? "default" : "time zone") && ok,
      `${label} ${tz}: opens on ${seen.v.name} (${seen.v.from}); both test towns in the clear map${ok ? "" : ` (${JSON.stringify(seen.pts.map((p) => p.map(Math.round)))})`}`);
    if (label === "phone" && key === "AU") await page.screenshot({ path: "/tmp/startview-phone-au.png" });
    if (label === "desktop" && key === "NL") await page.screenshot({ path: "/tmp/startview-desktop-nl.png" });
    check(!errors.length, `${label} ${tz}: no page errors${errors.length ? `: ${errors[0]}` : ""}`);
    await context.close();
  }
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
