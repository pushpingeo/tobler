// Headless browser check of the tools menu and mode chips (?modes=1, 13 Dec), built on type-ahead. Before that:
// Headless browser check of type-ahead (13 Dec; Settings → "Suggest places as I type", off by default). Off: typing
// asks nothing. On: a short place name brings suggestions above the box and faint rings on the map; arrows move
// through them (the ring in focus is marked); Enter or a tap makes the place in code, looked up in OpenStreetMap by
// its id, with no model call; a sentence brings none. Photon, Nominatim and the model are faked. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-typeahead.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const PHOTON = { type: "FeatureCollection", features: [
  { type: "Feature", geometry: { type: "Point", coordinates: [-3.6015, 55.9787] }, properties: { osm_type: "W", osm_id: 40000001, osm_value: "castle", name: "Linlithgow Palace", city: "Linlithgow", county: "West Lothian", country: "United Kingdom" } },
  { type: "Feature", geometry: { type: "Point", coordinates: [-3.5935, 55.9760] }, properties: { osm_type: "N", osm_id: 77, osm_value: "attraction", name: "Linlithgow Palace Gardens", city: "Linlithgow", country: "United Kingdom" } },
  { type: "Feature", geometry: { type: "Point", coordinates: [-3.6110, 55.9820] }, properties: { osm_type: "W", osm_id: 78, osm_value: "parking", name: "Linlithgow Palace car park", city: "Linlithgow", country: "United Kingdom" } }] };
const LOOKUP = [{ osm_type: "way", osm_id: 40000001, category: "historic", type: "castle", name: "Linlithgow Palace", display_name: "Linlithgow Palace, Linlithgow, West Lothian, Scotland, United Kingdom", lat: "55.9787", lon: "-3.6015", importance: 0.4, address: { country: "United Kingdom" },
  geojson: { type: "Polygon", coordinates: [[[-3.6025, 55.978], [-3.6005, 55.978], [-3.6005, 55.9795], [-3.6025, 55.9795], [-3.6025, 55.978]]] } }];
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [], photon = [];
  let modelCalls = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata)/, (r) => r.abort());
  await page.route(/^https:\/\/.*arcgis\.com/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"type":"FeatureCollection","features":[]}' }));
  await page.route(/^https:\/\/photon\.komoot\.io\//, (r) => { photon.push(decodeURIComponent(r.request().url())); r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(PHOTON) }); });
  await page.route(/^https:\/\/.*nominatim/, async (r) => { const u = r.request().url(); await sleep(200); r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: /lookup/.test(u) ? JSON.stringify(LOOKUP) : /reverse/.test(u) ? "{}" : "[]" }); });
  await page.route(/tobler-api.*\/v1\/messages/, (r) => { modelCalls++; r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: "ok" }], usage: { input_tokens: 1, output_tokens: 1 } }) }); });
  await page.route(/tobler-api.*\/(atlas|logs|epsg)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  // Without the flag: nothing changes.
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  check(!(await page.$("#modeplus")) && await page.isVisible("#drawbtn"), `${label}: without ?modes=1, the box is as it was`);
  await page.goto("http://localhost:8000/?modes=1");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-3.601, 55.979], zoom: 14 }));
  check(await page.isVisible("#modeplus") && !(await page.isVisible("#drawbtn")), `${label}: "+" takes the draw button's place`);
  await page.click("#modeplus");
  const menu = await page.$$eval(".mode-menu .mode-group, .mode-menu .mode-row span", (l) => l.map((x) => x.textContent));
  check(menu[0] === "Screen and study" && menu[1] === "Constraints screen" && menu.includes("Set the site") && menu.includes("Draw it on the map"), `${label}: skills first, then the ways to set the site (${menu.join(" | ")})`);
  await page.screenshot({ path: `/tmp/modes-${label}-menu.png` });
  await page.click("#modeplus");
  // "/fi" filters to Find; Enter sets the chip.
  await page.click("#say");
  await page.keyboard.type("/fi", { delay: 40 });
  const rows = await page.$$eval(".mode-menu .mode-row span", (l) => l.map((x) => x.textContent));
  check(rows[0] === "Find a place by name" && !rows.includes("Constraints screen"), `${label}: "/fi" narrows the menu, Find first (${rows.join(", ")})`);
  await page.keyboard.press("Enter");
  check(await page.isVisible(".mode-chip") && /Find a place/.test(await page.textContent(".mode-chip")) && /Enter picks/.test(await page.getAttribute("#say", "placeholder")), `${label}: the chip shows, the placeholder says what Enter does`);
  await page.keyboard.type("Linlithgow Pal", { delay: 30 });
  await page.waitForSelector(".suggest-chip", { timeout: 5000 }).catch(() => {});
  const sugg = await page.$$eval(".suggest-chip b", (l) => l.map((x) => x.textContent));
  check(sugg.length === (label === "phone" ? 4 : 4) && /Ask Tobler to find/.test(sugg.at(-1)), `${label}: suggestions, then the hand-over row (${sugg.join(" | ")})`);
  check(/limit=(3|5)/.test(photon.at(-1) || "") && (label === "phone" ? /limit=3/ : /limit=5/).test(photon.at(-1)), `${label}: ${label === "phone" ? "three" : "five"} asked for`);
  await page.screenshot({ path: `/tmp/modes-${label}-find.png` });
  if (label === "desktop") await page.keyboard.press("Enter"); else await page.click(".suggest-chip.on");
  await page.waitForFunction(() => window.__ws.host.places().length === 1, null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 15000 });
  check((await page.evaluate(() => window.__ws.host.places().length)) === 1 && modelCalls === 0, `${label}: the first match is on the map, no model call`);
  check(!(await page.isVisible(".mode-chip")), `${label}: the mode ended with the pick`);
  // A skill: the place on the map is offered first; picking it asks for the screen in code (its plan card).
  await page.click("#modeplus");
  await page.click(".mode-row:has-text('Constraints screen')");
  await page.waitForSelector(".suggest-chip", { timeout: 3000 }).catch(() => {});
  const lead = await page.$$eval(".suggest-chip", (l) => l.map((x) => x.textContent));
  check(/Linlithgow Palace/.test(lead[0] || "") && /on the map/.test(lead[0] || ""), `${label}: the screen's chip offers the place on the map first (${lead[0]})`);
  await page.screenshot({ path: `/tmp/modes-${label}-skill.png` });
  if (label === "desktop") await page.keyboard.press("Enter"); else await page.click(".suggest-chip.on");
  await page.waitForSelector(".plan-card", { timeout: 20000 }).catch(() => {});
  check(!!(await page.$(".plan-card")) && modelCalls === 0, `${label}: the screen's plan card came up, no model call (${modelCalls})`);
  // Draw from the menu opens the drawing tools.
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 15000 });
  await page.click("#modeplus");
  await page.click(".mode-row:has-text('Draw it on the map')");
  check(await page.isVisible("#tools"), `${label}: "Draw it on the map" opens the drawing tools`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
