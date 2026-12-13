// Headless browser check of finding a place (13 Dec): while find_place is out, rings ripple from the middle of the map
// and the activity line's dot sends rings out; each candidate drops onto the map as its source answers and the line
// counts them; when the search is done the ripple stops and the drops settle into the quiet candidate markers, and the
// analyst's pick becomes the site. Nominatim answers first and Wikidata late, so the half-way state can be seen.
// The model is scripted, so this checks the page, not the model. Desktop and phone; screenshots in /tmp.
// Run: node --import ./scripts/route-local.mjs scripts/browser-placesearch.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
const pt = (id, name, lon, lat, type) => ({ osm_type: "node", osm_id: id, category: "historic", type, name, display_name: `${name}, West Lothian, Scotland`, lat: String(lat), lon: String(lon), importance: 0.4, address: { country: "United Kingdom" } });
const NOM = [pt(1, "Linlithgow Palace", -3.6015, 55.9787, "castle"), pt(2, "Linlithgow Palace car park", -3.6030, 55.9795, "parking"), pt(3, "Palace Gate", -3.5995, 55.9775, "gate")];
const asked = [];
function model(body) {
  const last = body.messages.at(-1);
  if (typeof last.content === "string") return toolUse(["find_place", { query: "Linlithgow Palace", also: ["Linlithgow Palace, Scotland", "Linlithgow Palace heritage site"] }]);
  const res = last.content.find((b) => b.type === "tool_result");
  const out = typeof res.content === "string" ? res.content : res.content[0].text;
  const id = out.match(/"id":\s*"(C\d+)"[^}]*"name":\s*"Linlithgow Palace"/)?.[1] || out.match(/"id":\s*"(C\d+)"/)?.[1];
  if (/candidates/.test(out) && id) return toolUse(["make_place", { anchor: id, shape: "point", words: "Find Linlithgow Palace", match: "named_place", reason: "OpenStreetMap castle named Linlithgow Palace" }]);
  return text("Here's Linlithgow Palace, from OpenStreetMap. Is that the place?");
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\/.*(openfreemap|overpass)/, (r) => r.abort());
  await page.route(/^https:\/\/.*arcgis\.com/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"type":"FeatureCollection","features":[]}' }));
  await page.route(/^https:\/\/.*nominatim/, async (r) => {
    const u = decodeURIComponent(r.request().url());
    if (!/reverse/.test(u)) asked.push(u.match(/[?&]q=([^&]*)/)?.[1]?.replace(/\+/g, " "));
    await sleep(400);
    r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: /reverse/.test(u) ? "{}" : JSON.stringify(NOM) });
  });
  // Wikidata answers late (and with nothing), so the half-way state holds for a few seconds.
  await page.route(/^https:\/\/.*wikidata/, async (r) => { await sleep(4000); r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ search: [] }) }).catch(() => {}); });
  await page.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await page.route(/tobler-api.*\/(atlas|logs|epsg)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  // Start near the palace, so the drops are in view.
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-3.601, 55.979], zoom: 15 }));
  asked.length = 0;
  await page.fill("#say", "Find Linlithgow Palace");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => document.getElementById("activity").classList.contains("with-search"), null, { timeout: 8000 }).catch(() => {});
  if (process.env.DEBUG) for (let i = 0; i < 10; i++) { console.log(i, await page.evaluate(() => [document.getElementById("activity").className, document.querySelector("#activity .activity-text").textContent, !!document.querySelector(".search-ripple"), document.querySelectorAll(".msg").length].join(" | "))); await page.waitForTimeout(400); }
  check(!(await page.$(".search-ripple, .search-edge, .search-sweep")), `${label}: nothing moves on the map as a whole while the search is out (13 Dec)`);
  check(await page.evaluate(() => document.getElementById("activity").classList.contains("with-search")), `${label}: the activity line shows the searching rings`);
  await page.waitForFunction(() => document.querySelectorAll(".cand-drop").length >= 3, null, { timeout: 8000 }).catch(() => {});
  const drops = await page.$$eval(".cand-drop", (l) => l.length);
  check(drops === 3, `${label}: the three OpenStreetMap candidates dropped in before Wikidata answered (${drops})`);
  const line = await page.textContent("#activity .activity-text");
  check(/3 found so far/.test(line) && /OpenStreetMap/.test(line), `${label}: the activity line counts them and names the source ("${line}")`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `/tmp/placesearch-${label}-searching.png` });
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(900);
  check((await page.$$eval(".cand-drop", (l) => l.length)) === 0, `${label}: the drops have settled into the quiet markers`);
  check((await page.evaluate(() => window.__ws.host.places().length)) === 1, `${label}: the pick is a place on the map`);
  check(asked.length === 1 && asked[0] === "Linlithgow Palace", `${label}: only the main spelling went to Nominatim (${asked.join(" | ")})`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `/tmp/placesearch-${label}-done.png` });
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
