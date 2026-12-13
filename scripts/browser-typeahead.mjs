// Headless browser check of Find a place by name (13 Dec; the magnifier in the box, js/ws/modes.js). The ordinary box
// asks Photon nothing, even with the old setting stored. Find: a chip in the box, then a place name brings suggestions
// above the box and faint rings on the map; arrows move through them (the ring in focus is marked); Enter or a tap
// makes the place in code, looked up in OpenStreetMap by its id, with no model call, and the chip goes. Photon, Nominatim and the model are faked. Desktop and phone.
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
  const errors = [], photon = [], lookups = [];
  let modelCalls = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata)/, (r) => r.abort());
  await page.route(/^https:\/\/.*arcgis\.com/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"type":"FeatureCollection","features":[]}' }));
  await page.route(/^https:\/\/photon\.komoot\.io\//, (r) => { photon.push(decodeURIComponent(r.request().url())); r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(PHOTON) }); });
  await page.route(/^https:\/\/.*nominatim/, async (r) => {
    const u = r.request().url();
    if (/lookup/.test(u)) lookups.push(u);
    await sleep(300);
    r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: /lookup/.test(u) ? JSON.stringify(LOOKUP) : /reverse/.test(u) ? "{}" : "[]" });
  });
  await page.route(/tobler-api.*\/v1\/messages/, (r) => { modelCalls++; r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: "ok" }], usage: { input_tokens: 1, output_tokens: 1 } }) }); });
  await page.route(/tobler-api.*\/(atlas|logs|epsg)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-3.601, 55.979], zoom: 14 }));
  // The ordinary box asks nothing, even with the old setting left in storage.
  await page.evaluate(() => localStorage.setItem("tobler.typeahead", "on"));
  await page.click("#say");
  await page.keyboard.type("Linlithgow Pal", { delay: 30 });
  await page.waitForTimeout(900);
  check(!photon.length && !(await page.$(".suggest-chip")), `${label}: the ordinary box asks Photon nothing`);
  await page.fill("#say", "");
  // Find, from the tray.
  await page.click("#findbtn");
  check(await page.evaluate(() => document.getElementById("findbtn").classList.contains("on") && /place/.test(document.getElementById("say").placeholder) && document.activeElement?.id === "say"), `${label}: one click on Find: the button is on, the box says so and has the focus`);
  await page.keyboard.type("Linlithgow Pal", { delay: 30 });
  await page.waitForSelector(".suggest-chip", { timeout: 5000 }).catch(() => {});
  const chips = await page.$$eval(".suggest-chip", (l) => l.map((b) => b.textContent));
  check(chips.length === 4 && /Linlithgow Palace/.test(chips[0]) && /castle · Linlithgow, West Lothian/.test(chips[0]), `${label}: three suggestions, each saying what and where, and the send row (${chips[0]})`);
  check(photon.length <= 2, `${label}: Photon asked after a pause in typing, not per key (${photon.length})`);
  check(/lat=55\.9\d*&lon=-3\.6/.test(photon.at(-1) || "") || /lon=-3\.6\d*&lat=55\.9/.test(photon.at(-1) || ""), `${label}: biased to the map view`);
  check((await page.$$eval(".suggest-ring", (l) => l.length)) === 3 && /Send “Linlithgow Pal” as a message/.test(chips.at(-1) || ""), `${label}: a ring on the map for each`);
  check((await page.$$eval(".suggest-ring.on", (l) => l.length)) === 1 && (await page.$eval(".suggest-chip.on", (b) => /Palace/.test(b.textContent))), `${label}: the first is in focus, on the list and the map (${await page.$$eval(".suggest-ring.on", (l) => l.length)} ${await page.$$eval(".suggest-chip", (l) => l.map((b) => b.className).join(","))})`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `/tmp/typeahead-${label}.png` });
  if (label === "desktop") await page.keyboard.press("Enter");
  else await page.click(".suggest-chip.on");
  await page.waitForFunction(() => window.__ws.host.places().length === 1, null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 15000 });
  const made = await page.evaluate(() => { const p = window.__ws.host.places()[0]; return p && { type: p.feature.geometry.type, conf: p.origin.confidence, match: p.origin.match }; });
  check(made?.type === "Polygon" && made.match === "named_place", `${label}: ${label === "desktop" ? "Enter" : "a tap"} made the place, with its outline (${JSON.stringify(made)})`);
  check(lookups.length === 1 && /osm_ids=W40000001/.test(lookups[0]), `${label}: looked up in OpenStreetMap by its id (${lookups.length}: ${lookups.map((u) => u.slice(0, 120)).join(" | ")})`);
  check(modelCalls === 0, `${label}: no model call (${modelCalls})`);
  check(/Here's Linlithgow Palace, from OpenStreetMap/.test(await page.textContent("#conversation")), `${label}: the reply says where it came from`);
  check(!(await page.$(".suggest-chip")) && !(await page.$(".suggest-ring")), `${label}: the suggestions are put away`);
  check(await page.evaluate(() => !document.getElementById("findbtn").classList.contains("on")), `${label}: one pick ends Find`);
  // A sentence brings none.
  const before = photon.length;
  await page.click("#say");
  await page.keyboard.type("Screen a 10 km² area between Swaffham and Castle Acre for a solar farm", { delay: 5 });
  await page.waitForTimeout(900);
  check(photon.length === before && !(await page.$(".suggest-chip")), `${label}: after Find, a sentence brings no suggestions`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `/tmp/typeahead-${label}-made.png` });
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
