// Headless browser check for points that group when zoomed out (Rob, 9 Dec: busy sites were a carpet of dots).
// Forty unnamed points in one topic gather into groups at a wide zoom and come apart close in; a group is in its
// topic's colour and says how many it holds; a tap on one zooms in without opening a popup. A named point, a point
// picked out (the highlight) and a point in focus never sit inside a group. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-cluster.mjs [chrome path].
import { chromium } from "playwright-core";
import { TOPICS } from "../js/findings.js";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "/tmp";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const CENTRE = [-3.508, 55.8175];

for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 780 }]]) {
  const ctx = await browser.newContext({ viewport, ...(label === "phone" ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\/.*(openfreemap|wikidata|overpass|nominatim)/, (r) => r.abort());
  await page.route(/^https:\/\/.*tobler-api/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  await page.waitForTimeout(800);

  // Forty unnamed points in a 6 km square, and one named point among them.
  await page.evaluate((c) => {
    const ws = window.__ws;
    const list = [];
    for (let i = 0; i < 40; i++) list.push({ id: `T-${i}`, unnamed: true, type: "monument", distance_km: 1 + i * 0.05, geometry: { type: "Point", coordinates: [c[0] - 0.045 + (i % 8) * 0.013, c[1] - 0.025 + Math.floor(i / 8) * 0.012] } });
    list.push({ id: "T-NAMED", name: "Old Mill", distance_km: 1.2, geometry: { type: "Point", coordinates: [c[0] + 0.004, c[1] + 0.003] } });
    ws.host.addFindings(list, { theme: "heritage", dataset: "monuments" });
    ws.map.jumpTo({ center: c, zoom: 10 });
  }, CENTRE);
  await page.waitForTimeout(1200);
  const seen = () => page.evaluate(() => {
    const m = window.__ws.map;
    const q = (l) => m.queryRenderedFeatures({ layers: [l] });
    const groups = q("find-cluster");
    return { zoom: m.getZoom(), groups: groups.length, inGroups: groups.reduce((a, g) => a + g.properties.point_count, 0), oneTopic: groups.every((g) => g.properties.tmin === g.properties.tmax),
      colour: groups[0] ? String(m.getPaintProperty("find-cluster", "circle-color")) : "", numbers: m.getLayer("find-cluster-n") ? q("find-cluster-n").length : -1,
      loose: new Set(q("find-pt-loose").map((f) => f.properties.id)).size, held: q("find-pt").map((f) => f.properties.id) };
  });
  const wide = await seen();
  check(wide.groups > 0 && wide.inGroups >= 30 && (wide.numbers === wide.groups || wide.numbers === -1), `${label}: zoomed out, the forty points gather into ${wide.groups} groups holding ${wide.inGroups}, ${wide.numbers === -1 ? "(no glyphs in the stand-in basemap, so no numbers drawn)" : "each with its number"}`);
  check(wide.oneTopic, `${label}: a group of one topic's points is that topic's (tmin = tmax)`);
  check(wide.held.includes("T-NAMED"), `${label}: the named point stays a dot of its own (${wide.held.join(", ")})`);
  await page.screenshot({ path: `${SHOTS}/cluster-wide-${label}.png` });

  // A tap on a group zooms in and opens no popup.
  const tapAt = await page.evaluate(() => {
    const m = window.__ws.map, r = m.getCanvas().getBoundingClientRect();
    // The group that's in sight and on top: on a phone the sheet covers the lower part of the map.
    const at = (g) => { const p = m.project(g.geometry.coordinates); return { x: r.left + p.x, y: r.top + p.y }; };
    const open = (q) => { const t = document.elementFromPoint(q.x, q.y); return t === m.getCanvas(); };
    const g = m.queryRenderedFeatures({ layers: ["find-cluster"] }).map(at).find(open);
    return g;
  });
  if (label === "phone") await page.touchscreen.tap(tapAt.x, tapAt.y); else await page.mouse.click(tapAt.x, tapAt.y);
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => ({ zoom: window.__ws.map.getZoom(), popup: !!document.querySelector(".maplibregl-popup") }));
  check(after.zoom > wide.zoom + 0.5 && !after.popup, `${label}: a tap on a group zooms in (${wide.zoom.toFixed(1)} → ${after.zoom.toFixed(1)}) and opens no popup`);

  // Close in, every point is its own dot.
  await page.evaluate((c) => window.__ws.map.jumpTo({ center: c, zoom: 14.5 }), CENTRE);
  await page.waitForTimeout(1000);
  const close = await seen();
  check(close.groups === 0, `${label}: close in (zoom 14.5) nothing is grouped (${close.groups} groups)`);

  // Picked out or in focus: out of its group, and back in when it ends.
  await page.evaluate((c) => window.__ws.map.jumpTo({ center: c, zoom: 10 }), CENTRE);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__ws.showHighlight([{ type: "Feature", geometry: { type: "Point", coordinates: [-3.553, 55.7925] }, properties: { id: "T-0" } }]));
  await page.waitForTimeout(800);
  const hl = await seen();
  check(hl.held.includes("T-0"), `${label}: a point picked out on the map leaves its group`);
  await page.evaluate(() => { window.__ws.showHighlight([]); window.__ws.setFocus(["T-5", "T-6"]); });
  await page.waitForTimeout(800);
  const foc = await seen();
  check(foc.held.includes("T-5") && foc.held.includes("T-6") && !foc.held.includes("T-0"), `${label}: points in focus leave their groups, and a point no longer picked out goes back (${foc.held.join(", ")})`);
  await page.evaluate(() => window.__ws.setFocus(null));
  await page.waitForTimeout(800);
  const back = await seen();
  check(!back.held.includes("T-5") && back.inGroups >= wide.inGroups - 2, `${label}: with focus ended they gather again (${back.inGroups} in groups)`);
  check(errors.length === 0, `${label}: no page errors (${errors.join("; ")})`);
  await ctx.close();
}
await browser.close();
console.log(results.join("\n"));
if (results.some((r) => r.startsWith("FAIL"))) process.exit(1);
