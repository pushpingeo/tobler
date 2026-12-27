// Headless browser check of a search area (Cnoc Buidhe, 20 Nov): a place built from clues to stand in for an
// outline nobody found. The map draws it light and dashed and labels it; its card says what it is; a screen of it
// (model and atlas scripted, no network, no cost) leads with the search-area line, says "in the search area" with
// the share covered instead of "on site", caps the confidence of findings covering under 10% of it, and leaves out the onshore "At sea" row. The report
// says the same and draws the outline dashed. Desktop and phone.
// Run: python3 -m http.server 8000 (in the repo), then node scripts/browser-search-area.mjs [chrome path].
import { openReport, closeReport } from "./report-tab.mjs";
import { chromium } from "playwright-core";
import { cite } from "./scripted-refs.mjs";
import * as turf from "@turf/turf";
import { goPlan } from "./plan-go.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const BELLOCHANTUY = [-5.7, 55.5167];
const CENTRE = turf.destination(BELLOCHANTUY, 2.5, 90).geometry.coordinates;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const circle = turf.circle(CENTRE, 2.5, { units: "kilometers", steps: 48 });
const SEARCH = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circle.geometry.coordinates[0].map((c) => c.map(r6))] } };
// A goose roost clipping the circle's eastern edge, and a monument point inside it.
const ROOST = turf.circle(turf.destination(CENTRE, 2.6, 90).geometry.coordinates, 0.8, { units: "kilometers", steps: 24 }).geometry;
const MONUMENT = turf.destination(CENTRE, 1, 300).geometry.coordinates;
// Peat across the western side: about a third of the search area, so its confidence isn't capped (Rob, 22 Nov: 10% or more).
const PEAT = turf.circle(turf.destination(CENTRE, 1, 270).geometry.coordinates, 1.5, { units: "kilometers", steps: 32 }).geometry;

function atlas(tool, args) {
  if (tool === "find_datasets" && /protection/i.test(args.text || "")) return { matches: 1, results: [{ id: "spa", title: "Special Protection Areas", publisher: "NatureScot", capabilities: ["query"], licence: "Open Government Licence" }] };
  if (tool === "find_datasets" && /monument/i.test(args.text || "")) return { matches: 1, results: [{ id: "sm", title: "Scheduled Monuments", publisher: "Historic Environment Scotland", capabilities: ["query"], licence: "Historic Environment Scotland" }] };
  if (tool === "find_datasets" && /peat/i.test(args.text || "")) return { matches: 1, results: [{ id: "peat", title: "Carbon and peatland map", publisher: "NatureScot", capabilities: ["query"], licence: "Open Government Licence" }] };
  if (tool === "find_datasets") return { matches: 0, results: [] };
  // Since 26 Nov the screen's analyst has no tools: the roost, the monument and the peat come from the checks'
  // own Scottish layers (SPA, scheduled monuments, SSSIs).
  if (tool === "fetch_features" && args.id === "b10cb9d7a2892f7f") return { returned: 1, features: [{ type: "Feature", geometry: ROOST, properties: { NAME: "Kintyre Goose Roosts" } }] };
  if (tool === "fetch_features" && args.id === "a6136b469d7f05be") return { returned: 1, features: [{ type: "Feature", geometry: { type: "Point", coordinates: MONUMENT }, properties: { DES_TITLE: "Killocraw, cup marked stone" } }] };
  if (tool === "fetch_features" && args.id === "c6e90f0435ff9097") return { returned: 1, features: [{ type: "Feature", geometry: PEAT, properties: { NAME: "Class 1 peat" } }] };
  if (tool === "fetch_features" && args.id === "spa") return { returned: 1, features: [{ type: "Feature", geometry: ROOST, properties: { NAME: "Kintyre Goose Roosts" } }] };
  if (tool === "fetch_features" && args.id === "peat") return { returned: 1, features: [{ type: "Feature", geometry: PEAT, properties: { NAME: "Class 1 peat" } }] };
  if (tool === "fetch_features" && args.id === "sm") return { returned: 1, features: [{ type: "Feature", geometry: { type: "Point", coordinates: MONUMENT }, properties: { DES_TITLE: "Killocraw, cup marked stone" } }] };
  // UK pack checks (24 Nov): SEPA's medium-likelihood river flooding over part of the search area, Hutton's farmland
  // classes across it, a National Scenic Area 4 km away. Carbon and Peatland is non-commercial: off by default.
  if (tool === "fetch_features" && args.id === "f267f1d11983d686") return { returned: 1, features: [{ type: "Feature", geometry: PEAT, properties: { BAND_DESC: "Medium" } }] };
  if (tool === "fetch_features" && args.id === "339b7b656d0df917") return { returned: 1, features: [{ type: "Feature", geometry: circle.geometry, properties: { LCCODE: "5.3" } }] };
  if (tool === "fetch_features" && args.id === "cab9ecdbc9a0d348") return { returned: 1, features: [{ type: "Feature", geometry: turf.circle(turf.destination(CENTRE, 7, 0).geometry.coordinates, 1.5, { units: "kilometers", steps: 16 }).geometry, properties: { nsaname: "Knapdale", nsacode: "NSA9" } }] };
  return { matches: 0, results: [], returned: 0, features: [] };
}
const json = (s) => "```json\n" + JSON.stringify(s) + "\n```";
const RESULT = "Screened as onshore wind. A Special Protection Area is on site and a scheduled monument is on the site.\n\n" + json({ decision: "major issue", decision_why: "A protected bird roost on site.", flags: [
  { risk: "Special Protection Area (Kintyre Goose Roosts) on site", theme: "PS6", severity: "high", confidence: "high", next_step: "Ornithology review", why: "Collision and displacement.", evidence: [{ name: "Kintyre Goose Roosts", distance_km: 0, dataset: "Special Protection Areas" }] },
  { risk: "Class 1 peat on site", theme: "PS6", severity: "medium", confidence: "high", next_step: "Peat depth survey", why: "Carbon-rich soil.", evidence: [{ name: "Class 1 peat", distance_km: 0, dataset: "Carbon and peatland map" }] },
  { risk: "Scheduled monument on the site", theme: "PS8", severity: "high", confidence: "high", next_step: "Setting assessment", why: "Consent needed.", evidence: [{ name: "Killocraw, cup marked stone", distance_km: 0, dataset: "Scheduled Monuments" }] },
], checked: [], data_gaps: ["The site's outline wasn't found"] });
const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
const firsts = [];
function model(body) {
  const sys = body.prompt ? `prompt:${body.prompt.kind} ${body.prompt.skill?.name || ""}` : ""; // B3: the page names its prompt
  const n = body.messages.length;
  if (/prompt:screen/.test(sys)) {
    firsts.push(String(body.messages[0].content));
    return text(cite(RESULT, body));
  }
  const last = body.messages.at(-1);
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) return text("Screened the search area for Cnoc Buidhe.");
  return toolUse(["screen_site", { place: "Cnoc Buidhe", asset_type: "wind-onshore" }]);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); };
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/openfreemap|nominatim|wikidata|overpass/, (r) => r.abort());
  await page.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  // Every other elevation service (EEA bathymetry, England's lidar, USGS): a gap, so the run falls through to NOAA as
  // the check expects, and no real request leaves the page (fault 47). Registered first, so the NOAA route wins.
  await page.route(/\/ImageServer\/getSamples/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ samples: [] }) }));
  await page.route(/gis\.ngdc\.noaa\.gov/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ samples: [150, 190, 240].map((v) => ({ value: String(v), resolution: 0.004 })) }) }));
  await page.route(/emodnet-humanactivities/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: [{ properties: { GRAY_INDEX: 0.04 } }] }) }));
  await page.route(/tobler-api.*\/atlas/, async (r) => { const b = JSON.parse(r.request().postData()); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: atlas(b.params.name, b.params.arguments) } }) }); });
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  // The place make_place builds for Cnoc Buidhe: a circle 2.5 km east of Bellochantuy.
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Cnoc Buidhe", origin: { method: "words", words: "Cnoc Buidhe Wind Energy Hub, 2.5 km east of Bellochantuy", confidence: "medium",
    match: "type_near_clues", shape: "circle", offset: true, anchor: { name: "Bellochantuy", source: { title: "Wikidata", publisher: "Wikidata contributors" } },
    steps: ["moved 2.5 km on a bearing of 90° from Bellochantuy", "circle of radius 2.5 km"], at: new Date().toISOString() } }), SEARCH);
  await page.waitForTimeout(400);
  const map = await page.evaluate(() => {
    const m = window.__ws.map;
    const d = m.getSource("aoi")._data?.features?.[0]?.properties || m.getSource("aoi").serialize().data.features?.[0]?.properties;
    return { role: d?.role, label: d?.label, solidFilter: JSON.stringify(m.getFilter("aoi-red")), dashed: !!m.getLayer("aoi-search") && JSON.stringify(m.getPaintProperty("aoi-search", "line-dasharray")) };
  });
  check(map.role === "search_area" && / · search area/.test(map.label || ""), `${label}: the map knows it's a search area and labels it (${map.label})`);
  check(/search_area/.test(map.solidFilter || "") && map.dashed === "[2.5,2]", `${label}: drawn thin and dashed, not as a ranging pole`);
  // The card fills once the place is measured; since the nearest town comes from GeoNames (2 Dec) that's later than
  // the 400 ms above, so wait for it rather than guess (4 Dec: the check failed here, the page was right).
  await page.waitForSelector(".shape .facts dd", { timeout: 15000 });
  const what = await page.evaluate(() => { const c = document.querySelector(".shape .facts"); const dts = [...c.querySelectorAll("dt")].map((e) => e.textContent); return { first: dts[0], text: c.querySelector("dd").textContent }; });
  check(what.first === "What it is" && /^A search area \(built from clues round Bellochantuy\), used because no outline was found/.test(what.text), `${label}: the place card says what it is`);
  await page.fill("#say", "Screen Cnoc Buidhe for environmental constraints, for a wind farm");
  await page.click("#ask button[type=submit]");
  await goPlan(page, { timeout: 15000 }); // the plan first (1 Dec), then its button
  await page.waitForSelector(".run .flag", { timeout: 30000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  const card = await page.evaluate(() => ({
    note: document.querySelector(".run .search-note").hidden ? "" : document.querySelector(".run .search-note").textContent,
    setup: document.querySelector(".run .setup").textContent,
    flags: [...document.querySelectorAll(".run .flag")].map((li) => ({ risk: li.querySelector(".risk").textContent, conf: li.dataset.conf, sev: li.querySelector(".sev")?.textContent || "", cw: li.querySelector(".cw")?.textContent || "", rel: li.dataset.rel || "", badge: li.querySelector(".rel")?.textContent || "", rl: li.querySelector(".rl")?.textContent || "", src: li.querySelector(".srcnote")?.textContent || "", dist: li.querySelector(".dist").textContent, why: li.querySelector(".why").textContent, ev: [...li.querySelectorAll(".body > .feat-list .feat-dist, .count-line")].map((x) => x.textContent).join(" ") })),
    sea: document.querySelector(".run .sea").hidden ? "" : document.querySelector(".run .sea").textContent,
    body: document.querySelector(".run").textContent,
  }));
  // What's planned came from the person's words (package E): the card quotes them, with Change.
  { const af = await page.evaluate(() => { const a = document.querySelector(".run .asset-from"); return { hidden: a.hidden, text: a.textContent }; });
    check(!af.hidden && /^Onshore wind farm, from your words: “a wind farm”\. Change · greenfield/.test(af.text.trim()), `${label}: the card says what was planned came from the person's words (${af.text.trim()})`);
    if (label === "phone") await page.locator(".run").first().screenshot({ path: "/tmp/search-area-phone-asset-from.png" }); }
  check(/^Screened a 19\.\d km² search area \(built from clues round Bellochantuy\), because the site's outline wasn't found/.test(card.note), `${label}: the card leads with the search-area line`);
  { const m = card.body.replace(/none of them is known to be on the site itself/, "").match(/.{0,60}\bon (the )?site\b.{0,30}/i); check(!m, `${label}: nothing on the card says "on site"${m ? `: …${m[0]}…` : ""}`); }
  // The UK pack's checks on a Scottish search area: flood and farmland by share of it, a landscape designation counted,
  // peat left out on licence, and the IRZ not run (England only).
  const ck = await page.evaluate(() => { const c = document.querySelector(".run .checks"); c.open = true;
    return [...c.querySelectorAll("li.check")].map((li) => ({ text: li.textContent, cls: li.className })); });
  await page.locator(".run .checks").screenshot({ path: `/tmp/search-area-${label}-checks.png` }).catch(() => {});
  const line = (re) => ck.find((x) => re.test(x.text))?.text || "";
  check(/^Flood zones \(rivers and sea\)\s*must: in the search area: River, medium likelihood \(1 in 200 years\) \(\d+%\)/.test(line(/^Flood zones/)), `${label}: flood zones by share of the search area (${line(/^Flood zones/)})`);
  check(/^Farmland grade: in the search area: Class 5\.3 \(all of it\)/.test(line(/^Farmland/)), `${label}: farmland class from Hutton's LCA (${line(/^Farmland/)})`);
  check(/^National Landscapes, NSAs and AONBs\s*must: 1 within 45 km .*nearest Knapdale/.test(line(/^National Landscapes/)), `${label}: a National Scenic Area counted, out to 45 km for a wind farm (NatureScot) (${line(/^National Landscapes/)})`);
  check(/^Peat and carbon-rich soils: not checked: non-commercial licence: off unless switched on in Settings$/.test(line(/^Peat/)), `${label}: peat left out on licence by default (${line(/^Peat/)})`);
  check(!ck.some((x) => /Impact Risk/.test(x.text)), `${label}: no IRZ line in Scotland`);
  check(/^National Parks\s*must: none found within 45 km$/.test(line(/^National Parks/)) && /^Battlefields: none found/.test(line(/^Battlefields/)), `${label}: Scotland's layers cover all of Scotland: none found, not "no source" (${line(/^National Parks/)})`);
  await page.evaluate(() => { document.querySelector(".run .checks").open = innerWidth > 720; });
  const spa = card.flags.find((f) => /Goose/.test(f.risk));
  const mon = card.flags.find((f) => /monument/i.test(f.risk));
  const peat = card.flags.find((f) => /peat/i.test(f.risk));
  check(peat && peat.rel === "in_search_area" && peat.badge === "Search area" && /in the search area \(covers \d+% of it/.test(peat.ev) && !/[Cc]onfidence/.test(peat.why), `${label}: peat in the search area: classed in code, no confidence (${peat?.rel}, ${peat?.ev.slice(0, 60)})`);
  check(spa && !spa.sev && !spa.cw && spa.badge === "Search area" && /^Special Protection Areas: in the search area, covering \d+% of it\.$/.test(spa.rl) && /search area that stands in for the site's outline/.test(spa.src), `${label}: the badge is the relevance class, with its line under the flag and a source note in place of confidence (${spa?.badge} / ${spa?.rl} / ${spa?.src.slice(0, 60)})`);
  check(spa && /in the search area/.test(spa.risk) && spa.dist === "in search area" && spa.rel === "in_search_area", `${label}: the roost: worded for a search area (${spa?.rel}, ${spa?.dist})`);
  check(spa && /in the search area \(covers \d+(\.\d)?% of it, on its eastern side\)/.test(spa.ev), `${label}: the roost's evidence says how much it covers and where (${spa?.ev.slice(0, 80)})`);
  check(mon && mon.rel === "in_search_area" && /in the search area \(on its/.test(mon.ev), `${label}: the monument point: inside, with where (${mon?.rel}, ${mon?.ev.slice(0, 70)})`);
  check(card.sea === "", `${label}: no "At sea" line for an onshore site`);
  check(/search area/.test(firsts.at(-1) || ""), `${label}: the analyst was told it's a search area`);
  await page.screenshot({ path: `/tmp/search-${label}-card.png` });
  await page.locator(".run .flags").screenshot({ path: `/tmp/search-${label}-flags.png` }).catch(() => {});
  // The report: the same line, a dashed outline, "in the search area".
  const rp = await openReport(page); // the Report tab (18 Dec): the report's page inside the workspace
  await rp.waitForFunction(() => window.__report?.ready, null, { timeout: 40000 });
  const rep = await rp.evaluate(() => ({
    note: document.querySelector(".search-note")?.textContent || "",
    key: [...document.querySelectorAll(".key li")].map((e) => e.textContent),
    nearest: [...document.querySelectorAll("table.findings td.dist")].map((e) => e.textContent),
    ev: document.querySelector("table.findings .ev li")?.textContent || "",
    atSea: [...document.querySelectorAll(".facts dt")].some((e) => e.textContent === "At sea"),
    rating: document.querySelector("table.findings .rating")?.textContent || "",
    // Step 2d: an engine map draws the outline dashed in its SVG; a live map (the registry not reachable here) in MapLibre.
    dash: window.__report.engine === "engine" ? (document.querySelector(".rmap svg path[stroke-dasharray]") ? "[3,2]" : "solid") : JSON.stringify(window.__report.maps[0].getPaintProperty("site-line", "line-dasharray")),
  }));
  check(/^Screened a 19\.\d km² search area/.test(rep.note), `${label}: report leads with the search-area line`);
  check(rep.key.includes("The search area") && rep.dash === "[3,2]", `${label}: report draws and keys the search area dashed`);
  check(rep.nearest.every((t) => t === "in the search area") && /in the search area \(covers/.test(rep.ev) && /^Search area/.test(rep.rating) && !/[Cc]onfidence|[Ss]everity/.test(rep.rating), `${label}: report rows say "in the search area", with the share, and the class in place of a rating (${rep.rating.slice(0, 60)})`);
  check(!rep.atSea, `${label}: report has no "At sea" row for an onshore site`);
  await page.screenshot({ path: `/tmp/search-${label}-report.png` });
  await closeReport(page);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
