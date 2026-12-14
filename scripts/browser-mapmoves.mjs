// Headless browser check that the map goes where it's asked, and says so only when it did (F96, Rob, 14 Dec: on a
// laptop the zoom buttons on cards stopped taking the map to the place, then the map stopped zooming at all, while
// show_area returned map_moved: true and the reply said "The map is on Sydney"). The cause: a point zoom's flyTo was
// given the panel's padding, MapLibre kept it as the map's own and counted it again in every later fit, so a fit needed
// 1,520 px of width and was refused. This replays that session's shape (a point place, its zoom button, then show_area
// to a city-sized area, then a polygon place's zoom button, round several times) and reads the map's view back after
// each move. Then it breaks the map on purpose and checks the reply and the card say it didn't move.
// The model is scripted, so this checks the page and the tools, not the model. Laptop, wide desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-mapmoves.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
// Nominatim's answer: Greater Sydney as a box (south, north, west, east), about 80 km across, as in Rob's log.
const SYDNEY = [{ osm_type: "relation", osm_id: 1, category: "boundary", type: "administrative", name: "Sydney", display_name: "Sydney, New South Wales, Australia", lat: "-33.87", lon: "151.0", importance: 0.8, boundingbox: ["-34.20", "-33.50", "150.55", "151.35"], address: { country: "Australia" } }];
function model(body) {
  const last = body.messages.at(-1);
  if (typeof last.content === "string") return toolUse(["find_place", { query: "Sydney" }]);
  const res = last.content.find((b) => b.type === "tool_result");
  const raw = typeof res.content === "string" ? res.content : res.content[0].text;
  let out = {}; try { out = JSON.parse(raw); } catch { /* fenced text */ }
  const id = raw.match(/"id":\s*"(C\d+)"/)?.[1];
  if (id && !("map_moved" in out)) return toolUse(["show_area", { area: id }]);
  return text("Done.");
}
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const sq = (lng, lat, d) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[lng, lat], [r6(lng + d), lat], [r6(lng + d), r6(lat + d)], [lng, r6(lat + d)], [lng, lat]]] } });
// Where the map looks, in the part not under the panel, and whether a point or box's middle is in it.
const seen = async (page, target, minZoom = null) => {
  await page.waitForFunction(() => !window.__ws.map.isMoving(), null, { timeout: 15000 });
  return page.evaluate(async ({ t, minZoom }) => { const m = await import("./js/ws/map.js"); return m.readView(t, { minZoom }); }, { t: target, minZoom });
};
const send = async (page, words) => {
  await page.fill("#say", words);
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => document.querySelector("#ask.busy"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(500);
};
const zoomButton = async (page, name) => {
  await page.evaluate((n) => { const c = [...document.querySelectorAll(".shape")].find((x) => x.querySelector(".name")?.textContent === n); c.querySelector('[data-op="zoom"]').click(); }, name);
  await page.waitForTimeout(300);
  await page.waitForFunction(() => !window.__ws.map.isMoving(), null, { timeout: 15000 }); // a flight across the world takes seconds
};
const sydneyBox = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[150.55, -34.2], [151.35, -34.2], [151.35, -33.5], [150.55, -33.5], [150.55, -34.2]]] } };
for (const [label, viewport] of [["laptop", { width: 1280, height: 800 }], ["wide desktop", { width: 1920, height: 1080 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [], refused = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (/cannot fit within canvas/i.test(m.text())) refused.push(m.text());
    else if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text());
  });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata|arcgis)/, (r) => r.abort());
  await page.route(/^https:\/\/.*nominatim/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: /reverse/.test(r.request().url()) ? "{}" : JSON.stringify(SYDNEY) }));
  await page.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await page.route(/tobler-api.*\/(atlas|logs|epsg)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  // Two places far apart: a point in the Netherlands (like Korte Molenweg) and a small square near Silverdale, NSW.
  const pt = { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [4.9, 52.37] } };
  const silver = sq(150.58, -33.93, 0.02);
  await page.evaluate(({ pt, silver }) => {
    window.__ws.host.addPlace({ feature: pt, origin: { method: "drawn" }, status: "accepted", name: "NL point" });
    window.__ws.host.addPlace({ feature: silver, origin: { method: "drawn" }, status: "accepted", name: "Silverdale" });
  }, { pt, silver });
  await page.waitForTimeout(4500);
  for (const round of [1, 2, 3]) {
    await zoomButton(page, "NL point");
    const a = await seen(page, pt, 15);
    check(a.reached, `${label}, round ${round}: the point's zoom button reaches it (view ${JSON.stringify(a.view)})`);
    check((await page.evaluate(() => JSON.stringify(window.__ws.map.getPadding()))) === JSON.stringify({ top: 0, bottom: 0, left: 0, right: 0 }), `${label}, round ${round}: no padding left stored on the map`);
    await send(page, "zoom there, to sydney");
    const b = await seen(page, sydneyBox);
    check(b.reached, `${label}, round ${round}: show_area reaches Sydney (view ${JSON.stringify(b.view)})`);
    const said = await page.evaluate(() => document.getElementById("conversation").textContent);
    check(/The map is on Sydney/.test(said) === b.reached, `${label}, round ${round}: the reply's claim matches the view`);
    await zoomButton(page, "Silverdale");
    const c = await seen(page, silver);
    check(c.reached, `${label}, round ${round}: the area's zoom button reaches it (view ${JSON.stringify(c.view)})`);
  }
  check(!refused.length, `${label}: MapLibre never refused a fit${refused.length ? ` (${refused.length} times)` : ""}`);
  await page.screenshot({ path: `/tmp/mapmoves-${label.replace(" ", "-")}.png` });
  // Break the map on purpose: no fit or flight goes anywhere. The reply and the card must say so.
  await page.evaluate(() => { const m = window.__ws.map; m.fitBounds = () => m; m.flyTo = () => m; m.easeTo = () => m; });
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-3.6, 55.97], zoom: 9 }));
  const before = await page.evaluate(() => document.getElementById("conversation").textContent.length);
  await send(page, "zoom to sydney");
  const said = await page.evaluate((n) => document.getElementById("conversation").textContent.slice(n), before);
  check(!/The map is on Sydney/.test(said) && /I asked the map to go to Sydney, but it didn't get there/.test(said), `${label}: a map that didn't move isn't reported as moved ("${said.slice(-120).trim()}")`);
  await zoomButton(page, "Silverdale");
  const act = await page.evaluate(() => document.getElementById("activity").textContent);
  check(/didn't move to Silverdale/.test(act), `${label}: the zoom button says when the map didn't move ("${act.trim()}")`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
