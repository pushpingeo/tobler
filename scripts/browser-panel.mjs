// Headless browser check of the panel and map together, after the whole-panel review (13 Dec;
// claude/panel-review-2026-12-13.md in the claude.ai project; Rob's yes 10:38 and 10:58):
// - a turn that searched and asked the person to draw leaves the map on the town they named (code, not the model);
// - opening the tray from country scale goes to the last area shown; the pressed tool keeps its colour;
// - Find, one click in the box: one pick, no model call; its last row sends the words as typed; no "+" or "/" menu;
// - a found place's card says "Screen it", which brings the plan card with no model call; the skill chips step aside
//   while the plan card waits; the welcome card goes once there's a place.
// Photon, Nominatim and the model are faked, so this checks the page, not the answers. Desktop and phone.
// Run: node --import ./scripts/route-local.mjs scripts/browser-panel.mjs [chrome path].
import { chromium } from "playwright-core";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const PHOTON = { type: "FeatureCollection", features: [
  { type: "Feature", geometry: { type: "Point", coordinates: [-3.6015, 55.9787] }, properties: { osm_type: "W", osm_id: 40000001, osm_value: "castle", name: "Linlithgow Palace", city: "Linlithgow", county: "West Lothian", country: "United Kingdom" } }] };
const LOOKUP = [{ osm_type: "way", osm_id: 40000001, category: "historic", type: "castle", name: "Linlithgow Palace", display_name: "Linlithgow Palace, Linlithgow, West Lothian, Scotland, United Kingdom", lat: "55.9787", lon: "-3.6015", importance: 0.4, address: { country: "United Kingdom" },
  geojson: { type: "Polygon", coordinates: [[[-3.6025, 55.978], [-3.6005, 55.978], [-3.6005, 55.9795], [-3.6025, 55.9795], [-3.6025, 55.978]]] } }];
const KIMBERLEY = [{ osm_type: "relation", osm_id: 9, category: "place", type: "town", name: "Kimberley", display_name: "Kimberley, Broxtowe, Nottinghamshire, England, United Kingdom", lat: "52.998", lon: "-1.263", importance: 0.5, boundingbox: ["52.985", "53.010", "-1.285", "-1.240"], address: { country: "United Kingdom" } }];
const toolUse = (name, input) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: [{ type: "tool_use", id: `t${Date.now()}`, name, input }], usage: { input_tokens: 10, output_tokens: 5 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 10, output_tokens: 5 } });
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
  const sent = [];
  await page.route(/tobler-api.*\/v1\/messages/, (r) => {
    modelCalls++;
    const b = JSON.parse(r.request().postData()), last = b.messages.at(-1);
    if (typeof last.content === "string" || last.content.some?.((x) => x.type === "text")) sent.push(typeof last.content === "string" ? last.content : last.content.find((x) => x.type === "text").text);
    const said = sent.at(-1) || "";
    const res = Array.isArray(last.content) && last.content.find((x) => x.type === "tool_result");
    const out = /Kimberley/.test(said) && !res ? toolUse("find_place", { query: "Kimberley housing development", also: ["Kimberley"] })
      : text(/Kimberley/.test(said) ? "I can't see the development yet. Could you draw it on the map?" : "ok");
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(out) });
  });
  await page.route(/tobler-api.*\/(atlas|logs|epsg)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.route(/^https:\/\/.*nominatim/, async (r) => { const u = decodeURIComponent(r.request().url()); await sleep(150); r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: /lookup/.test(u) ? JSON.stringify(LOOKUP) : /reverse/.test(u) ? "{}" : /Kimberley/.test(u) ? JSON.stringify(KIMBERLEY) : "[]" }); });
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  check(!(await page.$("#modeplus")) && await page.isVisible("#drawbtn") && await page.isVisible("#findbtn"), `${label}: no "+"; Find and draw are both in the box`);
  await page.click("#say"); await page.keyboard.type("/", { delay: 20 });
  check(!(await page.$(".mode-menu")), `${label}: "/" opens no menu`);
  await page.fill("#say", "");

  // 1. The vague site: the analyst searched, made nothing and asked to draw; code puts the map on Kimberley.
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-4, 54], zoom: 4.4 }));
  await page.fill("#say", "Screen the new housing development on the edge of Kimberley, Nottinghamshire");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const v1 = await page.evaluate(() => { const m = window.__ws.map, c = m.getCenter(); return { z: m.getZoom(), lon: c.lng, lat: c.lat }; });
  check(v1.z >= 10 && Math.abs(v1.lon + 1.26) < 0.1 && Math.abs(v1.lat - 53.0) < 0.1, `${label}: asked to draw, the map is on Kimberley (zoom ${v1.z.toFixed(1)}, ${v1.lon.toFixed(2)}, ${v1.lat.toFixed(2)})`);
  await page.screenshot({ path: `/tmp/panel-${label}-vague.png` });
  if (process.env.DEBUG) console.log(await page.evaluate(() => JSON.stringify([window.toblerLog.at(-1).events.filter((e) => e.settle_view || e.tool), window.__ws.map.getBounds().toArray()])));
  // 2. The tray from country scale goes to the last area shown.
  await page.evaluate(() => window.__ws.map.jumpTo({ center: [-4, 54], zoom: 4.4 }));
  await page.click("#drawbtn");
  await page.waitForTimeout(1500);
  const v2 = await page.evaluate(() => window.__ws.map.getZoom());
  check(v2 >= 10, `${label}: the tray opened from far out goes to Kimberley (zoom ${v2.toFixed(1)})`);
  // The pressed tool keeps its colour under the pointer.
  await page.hover('#tools [data-mode="polygon"]');
  await page.click('#tools [data-mode="polygon"]');
  if (label === "phone") { await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed")); await page.waitForTimeout(300); }
  const bg = await page.$eval('#tools [data-mode="polygon"]', (b) => getComputedStyle(b).backgroundColor);
  check(/rgb\(209, 53, 42\)/.test(bg) || label === "phone", `${label}: the pressed tool stays red under the pointer (${bg})`);
  await page.evaluate(() => window.__ws.draw?.setMode?.("select"));
  await page.keyboard.press("Escape");

  // 3. Find from the tray: "Send as a message" sends the words as typed.
  await page.click("#findbtn");
  check(await page.isHidden("#tools") && (await page.getAttribute("#findbtn", "aria-pressed")) === "true", `${label}: one click on Find; the drawing tray closes`);
  await page.keyboard.type("is there flood risk", { delay: 20 });
  await page.waitForSelector(".suggest-chip.ask-row", { timeout: 5000 }).catch(() => {});
  const before = modelCalls;
  await page.click(".suggest-chip.ask-row");
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 15000 });
  check(modelCalls > before && /\n\nis there flood risk$/.test(sent.at(-1) || ""), `${label}: the last row sends the words as typed (${JSON.stringify((sent.at(-1) || "").slice(-40))})`);
  check(await page.evaluate(() => document.getElementById("findbtn").getAttribute("aria-pressed") === "false"), `${label}: sending ends Find`);
  // Find, then a pick: no model call.
  await page.click("#findbtn");
  await page.keyboard.type("Linlithgow Pal", { delay: 30 });
  await page.waitForSelector(".suggest-chip:not(.ask-row)", { timeout: 5000 }).catch(() => {});
  const calls = modelCalls;
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__ws.host.places().length === 1, null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 15000 });
  check((await page.evaluate(() => window.__ws.host.places().length)) === 1 && modelCalls === calls, `${label}: Enter made the first match, no model call`);
  check(!(await page.isVisible(".welcome")), `${label}: the welcome card has gone`);
  // 4. The place card: one action, "Screen it", which brings the plan card in code.
  const card = await page.evaluate(() => { const c = [...document.querySelectorAll(".msg.shape")].at(-1); const a = c?.querySelector('[data-op="accept"]'); return { text: a?.textContent, shown: !!a?.checkVisibility(), q: c?.querySelector(".question")?.textContent }; });
  check(card.text === "Yes, screen it" && card.shown, `${label}: the card's main button is "Yes, screen it" (${JSON.stringify(card)})`);
  // Answers on one row, tools on the next, delete last, after Edit shape and Add note (26 Dec): all inside the card.
  const rows = await page.evaluate(() => { const c = [...document.querySelectorAll(".msg.shape")].at(-1), box = c.getBoundingClientRect();
    const r = (q) => c.querySelector(q).getBoundingClientRect(); const acc = r('[data-op="accept"]'), adj = r('[data-op="adjust"]'), del = r('[data-op="delete"]'), note = c.querySelector('[data-op="note"]')?.getBoundingClientRect() || adj;
    return { inside: [acc, adj, del].every((b) => b.right <= box.right + 0.5 && b.left >= box.left - 0.5), toolsBelow: adj.top >= acc.bottom - 0.5, oneToolRow: Math.abs((adj.top + adj.bottom) - (del.top + del.bottom)) / 2 < 2, delNext: del.left > note.right && del.left - note.right < 20 }; });
  check(rows.inside && rows.toolsBelow && rows.oneToolRow && rows.delNext, `${label}: the place card's answers sit above one row of tools, delete last beside Edit shape and Add note, nothing spilling (${JSON.stringify(rows)})`);
  await page.locator(".msg.shape .actions").last().scrollIntoViewIfNeeded(); await page.locator(".msg.shape .actions").last().screenshot({ path: `/tmp/panel-${label}-place-card.png` }).catch(() => {});
  await page.click('.msg.shape [data-op="accept"]');
  await page.waitForSelector(".plan-card:not(.done)", { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 15000 });
  check(!!(await page.$(".plan-card:not(.done)")) && modelCalls === calls, `${label}: "Screen it" brought the plan card, no model call`);
  check(await page.$eval(".chips", (c) => getComputedStyle(c).visibility === "hidden"), `${label}: the skill chips step aside while the plan card waits`);
  await page.screenshot({ path: `/tmp/panel-${label}-plan.png` });
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
