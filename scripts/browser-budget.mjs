// Headless browser check of the developable area (25 Nov): a drawn site on land, the chip fills the input, the analyst
// calls run_study with the asset type, the run carries out only the budget's checks within their buffers and asks no
// model, and the card shows the area budget (gross, deductions, net, soft, not checked), the map shows what's left and
// what was taken off, and the report opens with the budget table. Atlas, OpenStreetMap and the model are scripted: no
// network, no cost. Screenshots at desktop and phone sizes.
// Run: python3 -m http.server 8000 (in the repo), then node scripts/browser-budget.mjs [chrome path].
import { openReport, closeReport } from "./report-tab.mjs";
import { chromium } from "playwright-core";
import * as turf from "@turf/turf";
import { goPlan } from "./plan-go.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const C = [-1.08, 53.9]; // south of York
const r6 = (v) => Math.round(v * 1e6) / 1e6;
// About 650 m × 650 m (~42 ha).
const SITE = turf.bboxPolygon([C[0] - 0.005, C[1] - 0.003, C[0] + 0.005, C[1] + 0.003].map(r6));
SITE.geometry.coordinates = SITE.geometry.coordinates.map((ring) => ring.map((p) => p.map(r6)));
const F = (geometry, properties) => ({ type: "Feature", geometry, properties });
const box = (w, s, e, n) => turf.bboxPolygon([w, s, e, n]).geometry;

// An SSSI over the west fifth, Flood Zone 3 along the south, grade 2 farmland everywhere.
function atlas(tool, args) {
  if (tool === "fetch_features" && args.id === "0c53cecc65701f0c") return { returned: 1, features: [F(box(C[0] - 0.02, C[1] - 0.02, C[0] - 0.003, C[1] + 0.02), { NAME: "Ings Meadow SSSI" })] };
  if (tool === "fetch_features" && args.id === "5ffe9c81924b8082") return { returned: 1, features: [F(box(C[0] - 0.02, C[1] - 0.02, C[0] + 0.02, C[1] - 0.0018), { flood_zone: "FZ3" })] };
  if (tool === "fetch_features" && args.id === "5e7c583217c03078") return { returned: 1, features: [F(box(C[0] - 0.02, C[1] - 0.02, C[0] + 0.02, C[1] + 0.02), { ALC_GRADE: "Grade 2", JOB_NUMBER: "1" })] };
  return { matches: 0, results: [], returned: 0, features: [] };
}
// OpenStreetMap: an overhead line north–south, and a barn.
const OSM = { elements: [
  { type: "way", id: 1, tags: { power: "line", voltage: "132000" }, geometry: [{ lon: C[0] + 0.002, lat: C[1] - 0.01 }, { lon: C[0] + 0.002, lat: C[1] + 0.01 }] },
  { type: "way", id: 3, tags: { building: "barn" }, geometry: [[0, 0.001], [0.0008, 0.001], [0.0008, 0.0016], [0, 0.0016], [0, 0.001]].map(([x, y]) => ({ lon: C[0] + x, lat: C[1] + y })) },
] };

const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
const seen = [];
function model(body) {
  const sys = body.prompt ? `prompt:${body.prompt.kind} ${body.prompt.skill?.name || ""}` : ""; // B3: the page names its prompt
  seen.push({ sys: sys.slice(0, 120), tools: (body.tools || []).length });
  const last = body.messages.at(-1);
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) return text("About two thirds of the site is developable for solar. The SSSI on the west side is the biggest deduction; slope wasn't checked.");
  return toolUse(["run_study", { place: "Area 1", study: "developable-area", asset_type: "solar" }]);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); };
// Three runs at each size (1 Dec, cautious net wording): the usual one; OpenStreetMap down, so the net is a ceiling
// with several rows unchecked; and every source down, so no hard deduction was checked and the net isn't worked out.
const SIZES = [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]];
for (const [label, viewport, mode] of [...SIZES.map((x) => [...x, "usual"]), ...SIZES.flatMap(([l, v]) => [[`${l}, OpenStreetMap down`, v, "osm-down"], [`${l}, all sources down`, v, "all-down"]])]) {
  seen.length = 0;
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  // Tobler's OpenStreetMap copy (data.asktobler.com) is refused too, so OpenStreetMap answers only through the faked
  // Overpass below and "OpenStreetMap down" really is down (fault 49: this workspace reaches the copy since 4 Dec).
  await page.route(/^https:\/\/.*(?:openfreemap|nominatim|wikidata|environment\.data\.gov|arcgis|usgs|noaa|data\.asktobler\.com)/, (r) => r.abort());
  let osmQ = "";
  await page.route(/overpass/, (r) => { osmQ = decodeURIComponent(r.request().postData() || ""); if (mode !== "usual") return r.fulfill({ status: 504, body: "gateway timeout" }); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(OSM) }); });
  await page.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await page.route(/tobler-api.*\/atlas/, async (r) => { const b = JSON.parse(r.request().postData()); if (mode === "all-down") return r.fulfill({ status: 503, body: "down" }); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ result: { structuredContent: atlas(b.params.name, b.params.arguments) } }) }); });
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  if (label === "phone") await page.evaluate(() => document.getElementById("panel").classList.remove("collapsed"));
  await page.waitForTimeout(800);
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, origin: { method: "drawn" } }), SITE);
  await page.waitForTimeout(500);
  const chip = await page.evaluate(() => { const b = document.querySelector('.chips .chip[data-skill="developable-area"]'); return b ? { soon: b.classList.contains("soon"), hidden: b.hidden } : null; });
  check(chip && !chip.soon && !chip.hidden, `${label}: the developable area chip is ready (${JSON.stringify(chip)})`);
  await page.locator('.chips .chip[data-skill="developable-area"]').click();
  const typed = await page.inputValue("#say");
  check(/^Run the developable area for Area 1/.test(typed), `${label}: the chip fills the input (${typed})`);
  await page.keyboard.press("Enter");
  // The plan first (1 Dec): what the developable area will do, then its button runs it with no model call.
  const plan = await goPlan(page);
  if (mode === "usual") {
    check(plan?.title === "Ready to run the developable area on Area 1", `${label}: the plan card comes before the run (${plan?.title})`);
    check(/^Area 1, drawn on the map, [\d.]+ ha\.$/.test(plan?.lines.Site || ""), `${label}: the plan says the site, how it was made and its size (${plan?.lines.Site})`);
    check(/^Tobler looks for 13 things on the site that reduce the land you can build on: statutory nature sites, .*existing buildings.*\. Each one found is measured and taken off the site's area\. Then it measures 5 things that make the land that's left harder to build on: .*Set-back distances are those for a solar farm\./.test(plan?.lines["What happens"] || "") && !("Planned" in (plan?.lines || {})), `${label}: the plan says what will happen (${plan?.lines["What happens"]})`);
    check(plan?.buttons[0] === "Run the developable area", `${label}: one button to go (${plan?.buttons.join(", ")})`);
  }
  await page.waitForSelector(".run", { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const card = await page.evaluate(() => {
    const c = document.querySelector(".run");
    if (!c) return null;
    const rows = [...c.querySelectorAll(".brow")].map((li) => [li.className.replace("brow ", ""), li.querySelector(".blabel")?.textContent, li.querySelector(".bha")?.textContent, li.querySelector(".bpct")?.textContent]);
    return {
      title: c.querySelector("h2")?.textContent || "", setup: c.querySelector(".setup")?.textContent || "",
      summary: c.querySelector(".bsummary")?.textContent || "", rows,
      nc: c.querySelector(".gaps")?.textContent || "", ncPara: !!c.querySelector(".bnc"), checksShown: !c.querySelector(".checks").hidden,
      basis: c.querySelector(".basis")?.textContent || "", gapItems: [...c.querySelectorAll(".gaps .gap-group li")].map((li) => li.textContent),
      looked: c.querySelector(".bchecked")?.textContent || "",
      flagsShown: getComputedStyle(c.querySelector(".flags")).display !== "none",
      reachShown: getComputedStyle(c.querySelector(".reach")).display !== "none",

    };
  });
  const slug = label.replace(/[^a-z]+/gi, "-");
  if (mode !== "usual") {
    const net = (card?.rows || []).find((r) => /^net/.test(r[0])) || [];
    const mapParts = await page.evaluate(() => (window.__ws?.map?.getSource("budget")?._data?.features || []).map((f) => `${f.properties.part}:${f.properties.label || ""}`));
    const run = await page.evaluate(() => { const e = [...window.__ws.runs.values()].at(-1); const r = (e?.record || e)?.tobler_run; return r ? { bound: r.budget.net_bound, net_ha: r.budget.net_ha, open: (r.budget.net_open || []).length, rows: r.budget.rows.length } : null; }).catch(() => null);
    const reply = await page.evaluate(() => [...document.querySelectorAll(".msg.analyst")].at(-1)?.textContent || "");
    if (mode === "osm-down") {
      check(run?.bound === "at_most" && run.open > 1 && typeof run.net_ha === "number", `${label}: the record says at_most and keeps net_ha (${JSON.stringify(run)})`);
      check(new RegExp(`^Net developable area for a solar farm: at most [\\d.]+ ha of [\\d.]+ ha gross\\. ${run?.open} of ${run?.rows} deductions weren't checked \\(`).test(card?.summary || ""), `${label}: the summary says at most, and how many weren't checked (${card?.summary?.slice(0, 150)})`);
      check(/^net at_most/.test(net[0] || "") && /^at most [\d.,]+ ha$/.test(net[2] || "") && /^at most \d+%$/.test(net[3] || ""), `${label}: the card's net row reads at most (${net.join(" | ")})`);
      check(mapParts.includes("net:Net developable area (at most)"), `${label}: the map's net shape is labelled at most (${mapParts.join(", ")})`);
    } else {
      check(run?.bound === "unknown" && typeof run.net_ha === "number", `${label}: the record says unknown and keeps net_ha (${JSON.stringify(run)})`);
      check(/^Net developable area for a solar farm: not worked out\. Gross area [\d.]+ ha\. None of the \d+ "can't build" and "keep clear" deductions could be checked\./.test(card?.summary || "") && !/100%/.test(card?.summary || ""), `${label}: the summary says not worked out, gross only (${card?.summary?.slice(0, 150)})`);
      check(/^net unknown/.test(net[0] || "") && net[2] === "not worked out" && !net[3], `${label}: the card's net row reads not worked out, no share (${net.join(" | ")})`);
      check(!mapParts.some((x) => x.startsWith("net:")), `${label}: no net shape on the map (${mapParts.join(", ") || "nothing drawn"})`);
    }
    if (mode === "osm-down") check(card.gapItems.filter((x) => /OpenStreetMap couldn't be read/.test(x)).length <= 2 && card.gapItems.some((x) => /^Open water, existing buildings, .*: Tobler's copy of OpenStreetMap/.test(x)) && /^What still needs checking: 8 not checked/.test(card.nc),
      `${label}: the OpenStreetMap reason is said once for the deductions it covers, and the count is the summary's (${card.nc.slice(0, 60)}; ${card.gapItems.length} lines)`);
    check(!/100%/.test(reply) || mode === "osm-down", `${label}: the reply has no 100% (${reply.slice(0, 80)})`);
    await page.locator(".run .brow.net details").evaluate((d) => { d.open = true; }).catch(() => {});
    await page.waitForTimeout(300);
    await page.locator(".run").screenshot({ path: `/tmp/budget-card-${slug}.png` });
    await page.evaluate(() => { const c = document.querySelector(".run"); c.querySelector(".gaps").open = true; c.querySelector(".basis").open = true; c.querySelector(".gaps").scrollIntoView({ block: "start" }); });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `/tmp/budget-foot-${slug}.png` });
    if (/^desktop/.test(label)) {
      const rp = await openReport(page); // the Report tab (18 Dec): the report's page inside the workspace
      await rp.waitForFunction(() => window.__report?.ready, null, { timeout: 45000 }).catch(() => {});
      const rep = await rp.evaluate(() => ({ error: window.__report?.error || "", decision: document.querySelector(".decision")?.textContent || "", net: [...document.querySelectorAll("table.budget tr.net td")].map((td) => td.textContent), key: [...document.querySelectorAll("figure .key li")].map((li) => li.textContent) }));
      if (mode === "osm-down") check(!rep.error && /^Net developable: at most [\d.,]+ ha of [\d.,]+ ha\. \d+ of \d+ deductions not checked\./.test(rep.decision) && /^at most/.test(rep.net[1] || "") && rep.key.includes("Net developable area (at most)"), `${label}: the report's headline, table and map key read at most (${rep.error || rep.decision.slice(0, 90)} | ${rep.net.slice(0, 3).join(" | ")} | ${rep.key.join(", ")})`);
      else check(!rep.error && /^Net developable: not worked out\. Gross [\d.,]+ ha\./.test(rep.decision) && rep.net[1] === "not worked out" && !rep.key.some((k) => /Net developable/.test(k)), `${label}: the report reads not worked out, with no net in the key (${rep.error || rep.decision.slice(0, 90)} | ${rep.net.slice(0, 3).join(" | ")} | ${rep.key.join(", ")})`);
      await page.screenshot({ path: `/tmp/budget-report-${slug}.png` });
      await closeReport(page);
    }
    check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
    await page.close();
    continue;
  }
  const map = await page.evaluate(() => { const s = window.__ws?.map?.getSource("budget"); const d = s?._data; return d ? (d.features || []).map((f) => f.properties.part + ":" + (f.properties.deduction || "")) : null; });
  check(card && card.title === "Developable area: Area 1", `${label}: the card names the skill (${card?.title})`);
  check(/For a solar farm/.test(card?.setup || ""), `${label}: the asset type is on the card (${card?.setup})`);
  check(/^Net developable area for a solar farm: /.test(card?.summary || ""), `${label}: the summary leads with the net area (${card?.summary?.slice(0, 260)})`);
  const lab = (card?.rows || []).map((r) => r[1]).join(" | ");
  check(/Gross site area/.test(lab) && /Statutory nature sites/.test(lab) && /Overhead power lines \+ 30 m/.test(lab) && /Existing buildings/.test(lab) && /Flood Zone 3/.test(lab) && /Net developable/.test(lab), `${label}: gross, the deductions with buffers, and the net (${lab.slice(0, 200)})`);
  check(/Best and most versatile farmland/.test(lab) && /Of which, usable at a cost/.test(lab), `${label}: soft constraints under the net`);
  // Roads and railways are whole here: Overpass answers for secondary roads too since 22 Dec (H19), where Tobler's copy,
  // refused above, was their only source before and left the row partly checked. That wording is held in test/.
  check(/^What still needs checking: 1 not checked(?!,)/.test(card?.nc || "") && card.gapItems.some((x) => /^Steep ground: Tobler can't read slope/.test(x)) && !card.gapItems.some((x) => /Main roads and railways/.test(x)) && /highway/.test(osmQ) && /secondary/.test(osmQ) && !card.ncPara,
    `${label}: what wasn't checked is in What still needs checking, by deduction, and nowhere else under the table (${card?.nc?.slice(0, 110)})`);
  check(/What's planned/.test(card?.basis || "") && !/Search distances.*Search distances/.test(card?.basis || ""), `${label}: Basis and limits says what's planned`);
  check(card && !card.flagsShown && !card.reachShown, `${label}: no flags list or distance slider on a budget`);
  check(card && !card.checksShown && /^What was checked: 19 things looked for/.test(card.looked) && !/couldn't be read|didn't answer/.test(card.looked), `${label}: one list of what was looked for, the deductions; no checks box, and no reasons repeated in it`);
  check(map && map.includes("net:") && map.some((x) => x.startsWith("taken:nature-sites")), `${label}: the map shows what's left and what was taken off (${(map || []).join(", ")})`);
  check(/way\["building"\]/.test(osmQ) && !/aerodrome/.test(osmQ), `${label}: one Overpass query, with buildings and only the budget's kinds`);
  check(!seen.some((x) => /prompt:(screen|study)/.test(x.sys)), `${label}: no model call inside the run (${seen.length} calls, all the conversation's)`);
  // Open a deduction: its reason and source, and its area picked out on the map.
  await page.locator(".run .brow.minus details").first().evaluate((d) => { d.open = true; });
  await page.waitForTimeout(400);
  const opened = await page.evaluate(() => ({ why: document.querySelector(".run .brow.minus details .why")?.textContent || "", hl: (window.__ws?.map?.getSource("hl")?._data?.features || []).length }));
  check(/very unlikely to be consented|easement|Already built/.test(opened.why) && opened.hl === 1, `${label}: a row opens into its reason and picks out its area (${opened.why.slice(0, 60)}, ${opened.hl})`);
  // Where a buffer comes from (package D): the power line's 30 m is a first cut, said under the row.
  const dist = await page.evaluate(() => [...document.querySelectorAll(".run .brow.minus details")].map((d) => d.querySelector(".bdist")?.textContent || "").filter(Boolean));
  check(dist.some((t) => /^Distance: A first cut for site finding/.test(t)), `${label}: a buffered row says where its distance comes from (${dist.join(" | ").slice(0, 120)})`);
  await page.screenshot({ path: `/tmp/budget-${label}.png`, fullPage: false });
  await page.locator(".run").screenshot({ path: `/tmp/budget-card-${label}.png` });
  if (label === "desktop") {
    const rp = await openReport(page); // the Report tab (18 Dec): the report's page inside the workspace
    await rp.waitForFunction(() => window.__report?.ready, null, { timeout: 45000 }).catch(() => {});
    const rep = await rp.evaluate(() => ({ h1: document.querySelector("h1")?.textContent, error: window.__report?.error || "", body: document.body.textContent, rows: document.querySelectorAll("table.budget tbody tr").length }));
    check(!rep.error && rep.h1 === "Developable areaArea 1", `report opens with the skill's title (${rep.error || rep.h1})`);
    check(/Net developable: /.test(rep.body) && rep.rows >= 6 && /Not checked\s*Steep ground: Tobler can't read slope/.test(rep.body), `the report has the budget table and what wasn't checked (${rep.rows} rows)`);
    await page.screenshot({ path: "/tmp/budget-report.png" });
  }
  check(errors.length === 0, `${label}: no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
