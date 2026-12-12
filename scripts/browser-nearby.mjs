// Headless browser check of "what's near here" (Rob's Kelso log, 12 Dec): the map is moved to Kelso in the Borders,
// then "show me all the wind farms around here" draws every wind farm found, not only the 15 listed, and moves the
// view to the search. The analyst names the anchor "Kelso", as it did in the log, with a Kelso in Washington also
// found: the map view decides which. The model, Nominatim and the atlas are scripted, so this checks the page and
// the tools, not the model. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-nearby.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
const KELSO = [
  { osm_type: "node", osm_id: 1, category: "place", type: "town", addresstype: "town", name: "Kelso", display_name: "Kelso, Scottish Borders, Scotland, United Kingdom", lat: "55.5984", lon: "-2.4338", importance: 0.46, boundingbox: ["55.56", "55.64", "-2.50", "-2.37"], address: { country: "United Kingdom" } },
  { osm_type: "node", osm_id: 2, category: "place", type: "city", addresstype: "city", name: "Kelso", display_name: "Kelso, Cowlitz County, Washington, United States", lat: "46.1419", lon: "-122.906", importance: 0.4, boundingbox: ["46.10", "46.18", "-122.95", "-122.86"], address: { country: "United States" } },
];
// 20 wind farms north of Kelso, 2 to 21 km away (each a small box), from one layer.
const FARMS = Array.from({ length: 20 }, (_, i) => {
  const [x, y] = [-2.4338, 55.5984 + 0.02 + i * 0.009];
  return { type: "Feature", properties: { NAME: `Wind farm ${i + 1}`, TYPE: "Onshore Wind" }, geometry: { type: "Polygon", coordinates: [[[x - 0.01, y], [x + 0.01, y], [x + 0.01, y + 0.005], [x - 0.01, y + 0.005], [x - 0.01, y]]] } };
});
const atlasAsked = [];
function atlas(body) {
  const { name, arguments: a } = body.params;
  atlasAsked.push({ name, lon: a.lon, lat: a.lat });
  const near = a.lon != null && Math.abs(a.lon - -2.43) < 1 && Math.abs(a.lat - 55.6) < 1;
  const sc = name === "find_datasets" ? { matches: near ? 1 : 0, results: near ? [{ id: "wf", title: "Onshore Windfarm Proposals", publisher: "NatureScot", publisher_type: "government", geometry: ["polygon"], licence: "Open Government Licence v3.0" }] : [] }
    : name === "fetch_features" ? { returned: near ? FARMS.length : 0, features: near ? FARMS : [] }
    : {};
  return { jsonrpc: "2.0", id: 1, result: { structuredContent: sc } };
}
function model(body) {
  const last = body.messages.at(-1);
  const said = typeof last.content === "string" ? last.content : (last.content.find((b) => b.type === "text")?.text || "");
  if (typeof last.content === "string" || (!last.content.some((b) => b.type === "tool_result") && said)) {
    return /wind farms/.test(said) ? toolUse(["find_features_near", { anchor: "Kelso", feature_type: "wind farm", radius_km: 40 }]) : toolUse(["find_place", { query: "Kelso", country: "GB" }]);
  }
  const res = last.content.find((b) => b.type === "tool_result");
  const raw = typeof res.content === "string" ? res.content : res.content[0].text;
  if (/"searched_for"/.test(raw)) return toolUse(["show_area", { area: raw.match(/"id":\s*"(C\d+)"/)[1] }]);
  if (/"map_moved"/.test(raw)) return text("The map is on Kelso.");
  return text(/all \d+ drawn/.test(raw) ? "They're on the map." : `Something else: ${raw.slice(0, 200)}`);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const view = (page) => page.evaluate(() => { const m = window.__ws.map, b = m.getBounds(); return { w: b.getWest(), e: b.getEast(), s: b.getSouth(), n: b.getNorth() }; });
const send = async (page, words) => {
  await page.fill("#say", words);
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => document.querySelector("#ask.busy"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 60000 });
  await page.waitForTimeout(2500); // the map's own animation
};
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  atlasAsked.length = 0;
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\/.*(openfreemap|overpass|wikidata)/, (r) => r.abort());
  await page.route(/^https:\/\/.*nominatim/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: /reverse/.test(r.request().url()) ? "{}" : JSON.stringify(KELSO) }));
  await page.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await page.route(/tobler-api.*\/atlas/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(atlas(JSON.parse(r.request().postData()))) }));
  await page.route(/tobler-api.*\/(logs|epsg)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  await send(page, "take me to Kelso in the borders");
  const atKelso = await view(page);
  check(atKelso.w < -2.43 && atKelso.e > -2.43 && atKelso.s < 55.6 && atKelso.n > 55.6, `${label}: the map is on Kelso in the Borders`);
  await send(page, "show me all the wind farms around here");
  const drawn = await page.evaluate(() => window.__ws.map.getSource("findings")?._data?.features?.length ?? window.__ws.map.querySourceFeatures?.("findings")?.length ?? -1);
  check(drawn === 20, `${label}: all 20 wind farms drawn, not only the 15 listed (${drawn})`);
  check(atlasAsked.some((a) => a.name === "fetch_features") && atlasAsked.filter((a) => a.lon != null).every((a) => Math.abs(a.lon - -2.43) < 0.1), `${label}: the atlas was asked round the Borders Kelso, never Washington`);
  const v = await view(page);
  check(v.n > 55.95 && v.s < 55.25, `${label}: the view moved out to the 40 km searched (${[v.s, v.n].map((x) => x.toFixed(2))})`);
  const said = await page.evaluate(() => document.getElementById("conv")?.textContent || document.body.textContent);
  check(/They.re on the map/.test(said), `${label}: the tool told the analyst they.re drawn`);
  await page.screenshot({ path: `/tmp/nearby-${label}.png` });
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
