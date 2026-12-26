// Headless browser check of out-of-date runs (22 Nov, "energy is done" item 2). A drawn square near Linlithgow is
// screened (model and atlas scripted, no network, no cost); then the site is edited and the run card says it's out
// of date, with what changed, dimmed flags and a re-run button; moving it back clears that; the analyst's next turn
// is told; the report made now says so; a re-run makes R2 beside R1, which says it was replaced; deleting the site
// says so with no re-run. Desktop and phone.
// Run: python3 -m http.server 8000 (in the repo), then node scripts/browser-outofdate.mjs [chrome path].
import { openReport, closeReport } from "./report-tab.mjs";
import { chromium } from "playwright-core";
import { cite } from "./scripted-refs.mjs";
import * as turf from "@turf/turf";
import { goPlan } from "./plan-go.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const CENTRE = [-3.6, 55.98];
const r7 = (v) => Math.round(v * 1e7) / 1e7;
const sq = turf.bboxPolygon(turf.bbox(turf.buffer(turf.point(CENTRE), 0.5, { units: "kilometers" })));
const SITE = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [sq.geometry.coordinates[0].map((c) => c.map(r7))] } };
const shift = (f, km, bearing) => {
  const t = turf.transformTranslate(f, km, bearing, { units: "kilometers" });
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [t.geometry.coordinates[0].map((c) => c.map(r7))] } };
};
const SCHOOL = turf.destination(CENTRE, 0.9, 45).geometry.coordinates;

function atlas(tool, args) {
  if (tool === "find_datasets" && /school/i.test(args.text || "")) return { matches: 1, results: [{ id: "sch", title: "Schools", publisher: "Scottish Government", capabilities: ["query"], licence: "Open Government Licence" }] };
  if (tool === "find_datasets") return { matches: 0, results: [] };
  // Since 26 Nov the screen's analyst has no tools: the evidence comes from a check's own layer (NatureScot's SSSIs).
  if (tool === "fetch_features" && args.id === "c6e90f0435ff9097") return { returned: 1, features: [{ type: "Feature", geometry: turf.circle(SCHOOL, 0.2, { units: "kilometers", steps: 16 }).geometry, properties: { NAME: "Linlithgow Loch SSSI" } }] };
  if (tool === "fetch_features" && args.id === "sch") return { returned: 1, features: [{ type: "Feature", geometry: { type: "Point", coordinates: SCHOOL }, properties: { NAME: "Linlithgow Bridge Primary" } }] };
  return { matches: 0, results: [], returned: 0, features: [] };
}
const json = (s) => "```json\n" + JSON.stringify(s) + "\n```";
let screens = 0;
const result = () => "Screened as solar.\n\n" + json({ decision: screens > 1 ? "progress" : "progress with targeted investigation", decision_why: "An SSSI nearby.", flags: [
  { risk: "SSSI close to the site", topic: "biodiversity", severity: "medium", confidence: "high", next_step: "Ecology walkover", why: "Drainage and disturbance.", evidence: [{ name: "Linlithgow Loch SSSI" }] },
], checked: [], data_gaps: [] });
const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
const asked = [];
function model(body) {
  const sys = body.prompt ? `prompt:${body.prompt.kind} ${body.prompt.skill?.name || ""}` : ""; // B3: the page names its prompt
  const n = body.messages.length;
  if (/prompt:screen/.test(sys)) {
    screens++;
    return text(cite(result(), body));
  }
  const first = body.messages[0];
  asked.push(JSON.stringify(body.messages));
  const last = body.messages.at(-1);
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) return text("Screened Area 1.");
  if (/how is it looking/i.test(JSON.stringify(last.content))) return text("R1 is out of date; I can re-run it.");
  void first;
  return toolUse(["screen_site", { place: "Area 1", asset_type: "solar", stage: "concept" }]);
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); };
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  screens = 0; asked.length = 0;
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap/i.test(m.text())) errors.push(m.text()); });
  await page.route(/openfreemap|nominatim|wikidata|overpass/, (r) => r.abort());
  await page.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await page.route(/gis\.ngdc\.noaa\.gov/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ samples: [60, 70, 80].map((v) => ({ value: String(v), resolution: 0.004 })) }) }));
  await page.route(/emodnet-humanactivities/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: [] }) }));
  await page.route(/tobler-api.*\/atlas/, async (r) => { const b = JSON.parse(r.request().postData()); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: atlas(b.params.name, b.params.arguments) } }) }); });
  await page.route(/tobler-api.*\/logs/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  const open = () => (label === "phone" ? page.evaluate(() => document.getElementById("panel").classList.remove("collapsed")) : null);
  await open();
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Area 1", origin: { method: "drawn" } }), SITE);
  await page.fill("#say", "Screen Area 1 for a solar farm");
  await page.click("#ask button[type=submit]");
  await goPlan(page, { timeout: 15000 }); // the plan first (1 Dec), then its button
  await page.waitForSelector(".run .flag", { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 20000 });
  await open();
  const strip = (i = 0) => page.evaluate((i) => {
    const c = document.querySelectorAll(".run")[i];
    const s = c.querySelector(".outdated");
    return { shown: !s.hidden, text: s.querySelector("span").textContent, btn: s.querySelector("button").hidden ? "" : s.querySelector("button").textContent, dim: c.classList.contains("is-outdated"), meta: c.querySelector(".meta").textContent };
  }, i);
  check(!(await strip()).shown, `${label}: a fresh run isn't marked out of date`);
  // The contamination checks apply on land in the UK, so their caveat shows once in the Checks section (24 Nov).
  const cav = await page.evaluate(() => [...document.querySelectorAll(".run .checks p.caveat")].map((p) => p.textContent));
  // Other checks carry their own caveats (SEPA's records since tidy 1a; residential land since 8 Dec): each once.
  const contam = cav.filter((t) => /^An early screen of open records, not a contaminated land report\./.test(t));
  check(contam.length === 1 && new Set(cav).size === cav.length, `${label}: the contamination caveat shows once on the card, and no caveat twice (${cav.length}: ${cav.map((t) => t.slice(0, 30)).join(" | ")})`);
  await page.evaluate(() => { const c = document.querySelector(".run .checks"); if (c) c.open = true; });
  await page.locator(".run .checks").first().screenshot({ path: `/tmp/outofdate-${label}-checks.png` }).catch(() => {});
  // The site header and All sites and projects' On the map view (20 Dec ~11:50: the header opens the dialog).
  const tree = async () => {
    const head = await page.evaluate(() => { const t = document.querySelector("#sitetree"); return { hidden: t.hidden, count: (t.querySelector(".sw-sub")?.textContent || "").split(" · ").at(-1) }; });
    if (head.hidden) return { ...head, sites: [], runs: [] };
    if (await page.evaluate(() => !window.__toblerLibrary.state().open)) await page.locator("#sitetree .sw-trigger").click();
    await page.waitForSelector("#library:not([hidden]) .lib-pick[data-view='on-map']", { timeout: 20000 });
    await page.locator("#library .lib-pick[data-view='on-map']").click();
    await page.waitForTimeout(200);
    const rows = await page.evaluate(() => [...document.querySelectorAll("#library .lib-site.open")].map((li) => ({ name: li.querySelector("strong").textContent, d: { ...li.dataset } })));
    await page.evaluate(() => window.__toblerLibrary.close());
    return { ...head, sites: rows.map((r) => r.name), runs: rows.filter((r) => r.d.run).map((r) => `${r.d.run}|${r.d.state}|${r.d.stale === "true" ? "stale" : ""}|${r.d.shown === "true" ? "shown" : ""}`) };
  };
  // Sites and screens (24 Nov): the run sits under its site, the newest shown.
  let t = await tree();
  check(!t.hidden && t.count === "1 open" && t.sites[0] === "Area 1" && /^R1\|\d+ flags?/.test(t.runs[0] || "") && /\|shown$/.test(t.runs[0]),
    `${label}: the sites-and-screens strip lists the site with its run (${t.count}; ${t.runs.join(" ; ")})`);

  // The analyst (or the card's resize) changes the site: applyGeometry.
  await page.evaluate((f) => window.__ws.host.updatePlace("Area 1", f, "moved 0.6 km east"), shift(SITE, 0.6, 90));
  await page.waitForTimeout(200);
  let s = await strip();
  check(s.shown && /^Out of date: the site's outline has changed from the one this analysis used \(moved 0\.6 km east\)/.test(s.text) && s.dim, `${label}: edited → out of date, with what changed, flags dimmed (${s.text.slice(0, 80)})`);
  check(s.btn === "Re-run on the edited site", `${label}: a re-run button`);
  await page.screenshot({ path: `/tmp/outofdate-${label}-card.png` });
  // Moved back where it was: current again.
  await page.evaluate((f) => window.__ws.host.updatePlace("Area 1", f, "moved back"), SITE);
  await page.waitForTimeout(200);
  s = await strip();
  check(!s.shown && !s.dim, `${label}: undoing the edit clears it`);
  // Edited again; the analyst's next turn hears about it.
  await page.evaluate((f) => window.__ws.host.updatePlace("Area 1", f, "moved 0.6 km east"), shift(SITE, 0.6, 90));
  await page.waitForTimeout(200);
  await page.fill("#say", "how is it looking now?");
  await page.click("#ask button[type=submit]");
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 20000 });
  await open();
  check(/Screening runs:.*R1 of Area 1: .*OUT OF DATE: moved 0\.6 km east/.test(asked.at(-1) || ""), `${label}: the analyst's project summary says R1 is out of date`);
  // The report made now says so.
  // And that a newer Tobler made it than the page it's opened in (H6): the run says v99, the report's page says v4.
  await page.evaluate(() => { window.__ws.runById("R1").record.tobler_run.release = "v99"; });
  await page.addInitScript(() => { if (/report\.html/.test(location.pathname)) document.addEventListener("readystatechange", () => { if (document.readyState === "interactive") document.head.insertAdjacentHTML("beforeend", '<meta name="tobler-release" content="v4">'); }); });
  const rp = await openReport(page); // the Report tab (18 Dec): the report's page inside the workspace
  await rp.waitForFunction(() => window.__report?.ready, null, { timeout: 40000 });
  const note = await rp.evaluate(() => document.querySelector(".outdated-note")?.textContent || "");
  check(/^Out of date: the site's outline has changed from the one this analysis used \(moved 0\.6 km east\)/.test(note), `${label}: the report says it's out of date (${note.slice(0, 60)})`);
  const newer = await rp.evaluate(() => { const n = document.querySelector(".newer-note"), b = n?.getBoundingClientRect(); return { text: n?.textContent || "", seen: !!b && b.width > 100 && b.height > 10, foot: document.querySelector("footer .made")?.textContent || "" }; });
  check(newer.seen && /^Made with Tobler v99, which is newer than this page \(Tobler v4\)/.test(newer.text), `${label}: the report says a newer Tobler made it (${newer.text.slice(0, 70)})`);
  check(/from Constraints screening · R1, /.test(newer.foot), `${label}: the report's foot names the analysis by its kind, then its number (${newer.foot.slice(-60)})`);
  await rp.locator(".newer-note").first().screenshot({ path: `/tmp/outofdate-${label}-newer.png` }).catch(() => {});
  await closeReport(page);

  // Re-run from the card: R2 beside R1, with the same settings.
  await page.click('.run [data-op="rerun"]');
  await page.waitForFunction(() => document.querySelectorAll(".run").length === 2 && !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  await open();
  const after = await page.evaluate(() => {
    const cards = [...document.querySelectorAll(".run")];
    const r2 = window.__ws.runById("R2")?.record.tobler_run;
    return { ids: cards.map((c) => c.dataset.run), reply: [...document.querySelectorAll(".msg.analyst:not(.run)")].map((e) => e.textContent).find((t) => /Compared with R1/.test(t)) || "",
      r2: r2 && { replaces: r2.replaces, stage: r2.site.stage, asset: r2.site.asset_type, same: r2.place_geometry_at_run === JSON.stringify(window.__ws.places.values().next().value.feature.geometry) } };
  });
  check(after.ids.join() === "R1,R2", `${label}: the re-run is a new card, R2, beside R1 (${after.ids.join()})`);
  check(after.r2?.replaces?.run === "R1" && /moved 0\.6 km east/.test(after.r2.replaces.why) && after.r2.stage === "concept" && after.r2.asset === "solar" && after.r2.same, `${label}: R2 replaces R1, same asset and stage, on the edited outline`);
  // The reply is written from the record, as for any run, and says what changed from R1 and why (25 Nov).
  // Both runs are screens from after package E: no decision word, so the change is the site and the flags.
  check(/^Compared with R1: The site changed: /.test(after.reply) && !/Constraints screening of Area 1/.test(after.reply) && !/progress|major issue/i.test(after.reply), `${label}: under the new card the reply says only what changed from R1 (${after.reply.slice(0, 400)})`);
  const line = await page.evaluate(() => document.getElementById("activity")?.textContent || "");
  check(!/Screening/.test(line), `${label}: the activity line is cleared after the re-run (${line.slice(0, 50)})`);
  s = await strip(0);
  check(s.shown && /^Replaced by Constraints screening · R2/.test(s.text) && !s.btn, `${label}: R1 says it was replaced, no button`);
  check(!(await strip(1)).shown, `${label}: R2 is current`);
  await page.screenshot({ path: `/tmp/outofdate-${label}-rerun.png` });
  t = await tree();
  // On the map shows a site's newest analysis only (Rob, 20 Dec); R1 is in the screen list on the tabs.
  check(t.count === "1 open" && t.runs.length === 1 && /^R2\|/.test(t.runs[0]) && !/stale/.test(t.runs[0]),
    `${label}: the site's row carries its newest screen, R2, alone (${t.runs.join(" ; ")})`);
  // Opening the strip and picking R1 puts it on the map and scrolls to its card.
  if (label === "phone") await page.evaluate(() => document.querySelector("#handle").getAttribute("aria-expanded") === "false" && document.querySelector("#handle").click());
  // Show R1 from its card, then Show R2 in All sites and projects' On the map: R2 goes on the map and the dialog closes.
  await page.evaluate(() => window.__ws.runById("R1")?.card?.querySelector("header")?.click());
  await page.locator("#sitetree .sw-trigger").click();
  await page.waitForSelector("#library:not([hidden]) .lib-pick[data-view='on-map']", { timeout: 20000 });
  await page.locator("#library .lib-pick[data-view='on-map']").click();
  // Show R2 is offered only when R2 isn't already the one on the map; either way the dialog ends closed with R2 shown.
  const offered = await page.locator('#library [data-op="lib-show-analysis"]').count();
  if (offered) await page.locator('#library [data-op="lib-show-analysis"]').first().click();
  await page.waitForTimeout(400);
  const libShut = offered ? await page.evaluate(() => !window.__toblerLibrary.state().open) : true;
  await page.evaluate(() => window.__toblerLibrary.close());
  t = await tree();
  check(/^R2\|.*\|shown$/.test(t.runs[0] || "") && libShut,
    `${label}: Show R2 in On the map puts it on the map and closes the dialog (${t.runs.join(" ; ")})`);
  await page.screenshot({ path: `/tmp/outofdate-${label}-tree.png` });
  // Kept in this browser (24 Nov): reload, and the site, both screens and their states come back.
  await page.waitForTimeout(1200);
  await page.reload();
  // Ask first (Rob, 24 Nov): the page opens empty with the offer to resume, and restores on Resume.
  await page.waitForSelector(".resume [data-op='resume']", { timeout: 30000 }).catch(() => {});
  const offer = await page.evaluate(() => ({ text: document.querySelector(".resume p")?.textContent || "", cards: document.querySelectorAll(".run").length, places: window.__ws?.places.size }));
  check(/^Pick up where you left off\? .*1 site, 2 analyses/.test(offer.text) && offer.cards === 0 && offer.places === 0, `${label}: on reload the page asks before restoring (${offer.text}; ${offer.cards} cards)`);
  if (label === "phone") await page.screenshot({ path: `/tmp/outofdate-${label}-resume-offer.png` });
  await page.click(".resume [data-op='resume']");
  await page.waitForFunction(() => window.__ws?.draw && document.querySelectorAll(".run").length === 2, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
  t = await tree();
  const back = await page.evaluate(() => ({ cards: [...document.querySelectorAll(".run")].map((c) => c.dataset.run), note: [...document.querySelectorAll(".msg.note")].map((n) => n.textContent).find((x) => /Picked up/.test(x)) || "",
    place: [...window.__ws.places.values()].map((p) => `${p.name}|${p.status}|${p.edits.length}`)[0] || "" }));
  check(back.cards.join() === "R1,R2" && t.count === "1 open" && t.runs.length === 1 && /^R2\|/.test(t.runs[0] || "") && /^Picked up where you left off: 1 site and 2 analyses/.test(back.note) && /^Area 1\|/.test(back.place),
    `${label}: after a reload the project comes back from this browser (${back.cards.join()}; ${t.runs.join(" ; ")}; ${back.note})`);
  await page.screenshot({ path: `/tmp/outofdate-${label}-restored.png` });
  // Deleted: says so, no re-run.
  await page.evaluate(() => { const p = [...window.__ws.places.values()][0]; p.card.querySelector('[data-op="delete"]').click(); }); // the bin asks first (Rob's card, 20 Dec)
  await page.locator("#ask-confirm[open] [data-op='ask-go']").click();
  await page.waitForTimeout(300);
  s = await strip(1);
  check(s.shown && /deleted after this analysis/.test(s.text) && !s.btn, `${label}: deleting the site marks R2, with no re-run`);
  t = await tree();
  check(t.sites[0] === "Area 1 (removed)" && t.runs.length === 1, `${label}: a deleted site stays listed with its newest screen, marked removed (${t.sites.join()})`);
  // A new project (the library drawer, 19 Dec; was "Start a new project" in the switcher): the old one stays kept and
  // listed, and new sites go into the new one.
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__toblerLibrary.open());
  await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
  await page.locator("#library [data-op='lib-new-project']").click();
  await page.locator("#library .lib-name input").fill("Fresh");
  await page.locator("#library .lib-name [type='submit']").click();
  await page.waitForTimeout(900);
  const side = await page.evaluate(() => [...document.querySelectorAll("#library .lib-pick:not([data-view='on-map']) .name")].map((x) => x.textContent));
  check(side.length === 3 && side[0] === "Fresh" && side.at(-1) === "Archive", `${label}: New project in the library: listed first, the earlier one kept beside it (${side.join(", ")})`);
  await page.evaluate(() => window.__toblerLibrary.close());
  // Reload: the new project is the active one and empty, so nothing is offered; the earlier project is still kept.
  await page.reload();
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const afterNew = await page.evaluate(() => ({ offer: !!document.querySelector(".resume"), cards: document.querySelectorAll(".run").length, places: window.__ws.places.size }));
  const kept = await page.evaluate(async () => (await import("/js/projectstore.js")).allProjects().then((l) => l.map((p) => p.runs.length).sort().join()));
  // The earlier project is kept; the deleted site's two screens went with it (20 Dec: before, they stayed, unreachable).
  check(!afterNew.offer && afterNew.cards === 0 && afterNew.places === 0 && kept === "0,0", `${label}: after a reload the new project opens empty; the earlier one is kept, without the deleted site's screens (${JSON.stringify(afterNew)}; runs ${kept})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await page.close();
}
await browser.close();
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
