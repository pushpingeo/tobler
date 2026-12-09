// Headless browser check of show_area (Rob, 2 Dec): a place too vague to be a site ("north London") moves the map
// there and makes nothing, so the person can draw the site or say where in it. With a place already on the map the
// view stays put unless the person's message asks to move it. The model is scripted, so this checks the page and the
// tools, not the model. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-showarea.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
// Nominatim's answer: an area with a box (south, north, west, east) and no outline.
const NORTH = [{ osm_type: "node", osm_id: 1, category: "place", type: "suburb", name: "North London", display_name: "North London, London, England", lat: "51.60", lon: "-0.12", importance: 0.5, boundingbox: ["51.52", "51.69", "-0.30", "0.02"], address: { country: "United Kingdom" } }];
function model(body) {
  const last = body.messages.at(-1);
  if (typeof last.content === "string") return toolUse(["find_place", { query: "North London" }]);
  const res = last.content.find((b) => b.type === "tool_result");
  let out = {}; try { out = JSON.parse(typeof res.content === "string" ? res.content : res.content[0].text); } catch { /* fenced text */ }
  const id = (typeof res.content === "string" ? res.content : res.content[0].text).match(/"id":\s*"(C\d+)"/)?.[1];
  if (id && !("map_moved" in out)) return toolUse(["show_area", { area: id }]);
  return text(/"map_moved":\s*false/.test(JSON.stringify(out)) ? "Your site is still in view. Shall I move the map to north London?" : "The map is on north London. Draw the site there, or tell me a street or postcode and roughly how big it is.");
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const view = (page) => page.evaluate(() => { const m = window.__ws.map, c = m.getCenter(), b = m.getBounds(); return { lng: c.lng, lat: c.lat, zoom: m.getZoom(), w: b.getWest(), e: b.getEast(), s: b.getSouth(), n: b.getNorth() }; });
const send = async (page, words) => {
  await page.fill("#say", words);
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => document.querySelector("#ask.busy"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(2500); // the map's own animation
};
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata)/, (r) => r.abort());
  await page.route(/^https:\/\/.*nominatim/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: /reverse/.test(r.request().url()) ? "{}" : JSON.stringify(NORTH) }));
  await page.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await page.route(/tobler-api.*\/(atlas|logs|epsg)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  const start = await view(page);
  await send(page, "im looking to locate a housing development in north london");
  const v = await view(page);
  check(v.zoom > start.zoom + 2, `${label}: the map zoomed in (${start.zoom.toFixed(1)} to ${v.zoom.toFixed(1)})`);
  check(v.w <= -0.30 && v.e >= 0.02 && v.s <= 51.52 && v.n >= 51.69, `${label}: the whole area is in view (${[v.w, v.s, v.e, v.n].map((x) => x.toFixed(2))})`);
  check(v.e - v.w < 3, `${label}: and not much more than the area (${(v.e - v.w).toFixed(2)}° wide)`);
  check((await page.evaluate(() => window.__ws.host.places().length)) === 0 && !(await page.$(".shape")), `${label}: nothing was placed`);
  const said = await page.evaluate(() => document.getElementById("conv")?.textContent || document.body.textContent);
  check(/The map is on north London/i.test(said), `${label}: the reply says where the map is`);
  await page.screenshot({ path: `/tmp/showarea-${label}.png` });
  // A place on the map, far away: a vague area in the next message doesn't take the person's view.
  await page.evaluate(() => {
    const sq = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.62, 55.97], [-3.60, 55.97], [-3.60, 55.98], [-3.62, 55.98], [-3.62, 55.97]]] } };
    window.__ws.host.addPlace({ feature: sq, origin: { method: "drawn" }, status: "accepted" });
  });
  await page.waitForTimeout(2500);
  const atSite = await view(page);
  await send(page, "what about somewhere in north london instead");
  const still = await view(page);
  check(Math.abs(still.lng - atSite.lng) < 0.01 && Math.abs(still.lat - atSite.lat) < 0.01, `${label}: with a place on the map the view stays (${still.lng.toFixed(2)}, ${still.lat.toFixed(2)})`);
  await send(page, "yes, zoom to north london");
  const gone = await view(page);
  check(gone.w <= -0.30 && gone.e >= 0.02 && gone.s <= 51.52 && gone.n >= 51.69, `${label}: asked, it moves (${gone.lng.toFixed(2)}, ${gone.lat.toFixed(2)})`);
  check((await page.evaluate(() => window.__ws.host.places().length)) === 1, `${label}: the person's place is untouched`);
  // The site is now off screen: a bare follow-up moves the map, as there's no view of a site to take away (9 Dec).
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [10.5, 50.5], zoom: 9 }));
  await send(page, "north london");
  const away = await view(page);
  check(away.w <= -0.30 && away.e >= 0.02 && away.s <= 51.52 && away.n >= 51.69, `${label}: with no place in view, it moves unasked (${away.lng.toFixed(2)}, ${away.lat.toFixed(2)})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
