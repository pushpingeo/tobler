// Headless browser check of the map key bringing a topic into view (Rob, 19 Dec ~09:39): opening a topic in the key
// whose findings are drawn behind the chat panel (on a phone, behind the sheet) pans the map so they show; a topic
// already in view leaves the map still; a topic too wide for the visible part at this zoom is fitted to it (zoomed out,
// never in); with reduced motion the move is instant. Desktop and phone; screenshots in /tmp/keypan-*.png.
// Run: node --import ./scripts/route-local.mjs scripts/browser-keypan.mjs [chrome path]
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const runs = [["desktop", { width: 1280, height: 820 }, "no-preference"], ["phone", { width: 390, height: 844 }, "no-preference"], ["desktop-calm", { width: 1280, height: 820 }, "reduce"]];
for (const [label, viewport, reducedMotion] of runs) {
  const page = await browser.newPage({ viewport, reducedMotion });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|versatiles|nominatim|wikidata|overpass)/, (r) => r.abort());
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  const phone = label === "phone";
  await page.evaluate(() => { document.getElementById("panel").classList.remove("collapsed"); });
  await page.waitForTimeout(400);
  // Three topics placed by screen position: heritage behind the panel (sheet), water in plain view, landscape spread
  // wider than the visible part.
  await page.evaluate((phone) => {
    const ws = window.__ws, m = ws.map, c = m.getCanvas(), w = c.clientWidth, h = c.clientHeight;
    const at = (x, y) => { const p = m.unproject([x, y]); return { type: "Point", coordinates: [p.lng, p.lat] }; };
    const hidden = phone ? [at(w * 0.5, h - 120), at(w * 0.3, h - 160)] : [at(150, 420), at(220, 520)];
    const seen = phone ? [at(w * 0.5, 340)] : [at(900, 450)];
    const wide = phone ? [at(-w, 250), at(2 * w, 260)] : [at(-800, 400), at(2400, 420)];
    ws.host.addFindings(hidden.map((g, i) => ({ id: `H${i}`, name: `Hidden ${i}`, geometry: g, distance_km: 3 + i })), { theme: "heritage" });
    ws.host.addFindings(seen.map((g, i) => ({ id: `V${i}`, name: `Seen ${i}`, geometry: g, distance_km: 2 })), { theme: "water" });
    ws.host.addFindings(wide.map((g, i) => ({ id: `W${i}`, name: `Wide ${i}`, geometry: g, distance_km: 9 })), { theme: "hazards" });
    document.getElementById("key").open = true;
  }, phone);
  const view = () => page.evaluate(() => { const m = window.__ws.map, c = m.getCenter(); return { lng: c.lng, lat: c.lat, z: m.getZoom() }; });
  // Every point of a topic inside the visible part of the map (read from the elements, as the page does).
  const inView = (prefix) => page.evaluate((prefix) => {
    const ws = window.__ws, m = ws.map, c = m.getCanvas().getBoundingClientRect(), panel = document.getElementById("panel").getBoundingClientRect();
    const sheet = panel.width >= c.width * 0.8;
    const pts = (m.getSource("find-points")._data.features || []).concat(m.getSource("findings")._data.features || []).filter((f) => f.properties.id.startsWith(prefix));
    return pts.length > 0 && pts.every((f) => { const p = m.project(f.geometry.coordinates); return p.x >= (sheet ? 0 : panel.right - c.left) && p.x <= c.width && p.y >= 0 && p.y <= (sheet ? panel.top - c.top : c.height); });
  }, prefix);
  const open = async (name) => { await page.locator("#key .key-name", { hasText: name }).click(); await page.waitForTimeout(reducedMotion === "reduce" ? 50 : 900); };
  const same = (a, b) => Math.abs(a.lng - b.lng) < 1e-9 && Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.z - b.z) < 1e-9;
  check(!(await inView("H")), `${label}: set-up, heritage is drawn behind the ${phone ? "sheet" : "panel"}`);
  await page.screenshot({ path: `/tmp/keypan-${label}-before.png` });
  // A topic already in view: nothing moves.
  let v0 = await view();
  await open("Water");
  check(same(v0, await view()) && (await inView("V")), `${label}: opening a topic already in view leaves the map still`);
  await open("Water");
  // A topic behind the panel: a pan at the same zoom brings it into view.
  v0 = await view();
  await open("Heritage");
  let v1 = await view();
  check(!same(v0, v1) && Math.abs(v0.z - v1.z) < 1e-9 && (await inView("H")), `${label}: opening a topic drawn behind the ${phone ? "sheet" : "panel"} pans it into view, same zoom (${(v1.lng - v0.lng).toFixed(4)}, ${(v1.lat - v0.lat).toFixed(4)})`);
  await page.screenshot({ path: `/tmp/keypan-${label}-after.png` });
  // Open again (closing, then opening) once it's in view: nothing moves.
  await open("Heritage"); v0 = await view(); await open("Heritage");
  check(same(v0, await view()), `${label}: opening it again once in view leaves the map still`);
  await open("Heritage");
  // Too wide for the visible part at this zoom: fitted, zoomed out, never in.
  v0 = await view();
  await open("Hazards");
  v1 = await view();
  check(v1.z < v0.z && (await inView("W")), `${label}: a topic too wide to show at this zoom is fitted into view, zoomed out (${v0.z.toFixed(2)} → ${v1.z.toFixed(2)})`);
  // Switching a topic on brings it into view too (U22), and on a phone what's brought into view isn't under the open key.
  await open("Hazards");
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [60, 60], zoom: 5 }));
  const box = page.locator("#key li", { hasText: "Heritage" }).locator("input");
  v0 = await view();
  await box.uncheck(); await page.waitForTimeout(300);
  check(same(v0, await view()), `${label}: switching a topic off leaves the map still`);
  await box.check(); await page.waitForTimeout(1500);
  check(await inView("H"), `${label}: switching a topic on brings it into view`);
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [60, 60], zoom: 5 }));
  await open("Heritage"); await page.waitForTimeout(700);
  const clear = await page.evaluate(() => { const ws = window.__ws, m = ws.map, c = m.getCanvas().getBoundingClientRect(), k = document.getElementById("key").getBoundingClientRect();
    const pts = (m.getSource("find-points")._data.features || []).concat(m.getSource("findings")._data.features || []).filter((f) => f.properties.id.startsWith("H")).map((f) => m.project(f.geometry.coordinates)).map((p) => [p.x + c.left, p.y + c.top]);
    return { n: pts.length, under: pts.filter(([x, y]) => x > k.left && x < k.right && y > k.top && y < k.bottom).length, key: [Math.round(k.width), Math.round(k.bottom)] }; });
  check(clear.n > 0 && (!phone || clear.under === 0) && (await inView("H")), `${label}: ${phone ? "what the open key brings into view isn't under it" : "opened from far away, it's in view"} (${JSON.stringify(clear)})`);
  await page.screenshot({ path: `/tmp/keypan-${label}-ticked.png` });
  check(!errors.length, `${label}: no page errors${errors.length ? ` (${errors.join("; ")})` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
if (results.some((r) => r.startsWith("FAIL"))) process.exit(1);
