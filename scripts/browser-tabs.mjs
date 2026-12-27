// The tabs beside the map (the shell, step 1; 18 Dec; claude/place-model-design-2026-12-17.md, sections 6 and 8). A
// drawn square near Linlithgow is screened (model and atlas scripted, no network, no cost), signed out, desktop and
// phone. The basemap's style loads but its tiles never answer, so the map is still loading tiles throughout.
//   1. Before a screen, no tab strip (a strip of one tab, Map, isn't drawn).
//   2. After it: Map, Report, Briefing and Data; Answers isn't shown (nothing can be pinned yet).
//   3. Test 6: the card's Open report draws the report in the Report tab while the map is still loading tiles; the page
//      inside reads the whole run from the workspace (not the link's slimmed copy), and the map is still loaded under it.
//   4. The Data tab (and its "Layers kept for this site", Remove and Put back, 19 Dec): one row per check, the same rows as the data pack's checks.csv, and every layer read; its Download
//      data saves the pack. U10 (19 Dec): each check's row leads with its topic's swatch (the map key's colour); the
//      rows start in distance order (found nearest first, then none found, then not checked; aria-sort on Result); a
//      heading sorts by click and by keyboard, again to reverse; Save as PDF prints the two tables alone. On a phone
//      the rows are stacked and the headings are sort buttons.
//   5. Briefing plays inside its tab (video.html?embed=1; Rob, 18 Dec ~16:13), reading the whole run from the workspace,
//      without its own brand or views; leaving the tab pauses it. The workspace is cross-origin isolated (web/_headers:
//      credentialless), so the briefing inside it is too, and its voice can use threads. U7 (19 Dec): no bar inside the
//      tab (no Map series, Copy link or Download data). On a phone a tab's page is let go when it's left (H36, 26 Dec).
//   6. Out of date: after the site is edited the Report and Data tabs say so at the top, with the card's words and a
//      re-run; the report inside says so too (for print).
//  5b. Figures (U8, 19 Dec): series.html?embed=1 in its tab, the whole run from the workspace, only Save as PDF in its
//      bar; the Report tab's bar loses Map series and Copy link.
//  5c. Share (U9, mock-up B): its own pill beside the strip (round on a phone); copies the open tab's link and opens the
//      share sheet where there is one; the result said on the button.
//   7. Two screens of one site: a picker; choosing R1 puts R1 on the map and in the tab.
//   8. Map goes back to the map. On a phone the tabs run across the top and the chat drops to its handle while a view is
//      open (U11); "Briefing" in full; the credits' (i) clear of the strip.
//   9. "Open as a page": the report on its own, the whole run found by place in this browser; its Map tab finds this
//      workspace by place over the BroadcastChannel and closes.
//  10. Signed out, nothing in all this goes to /places or the account; no page errors.
//  11. A second site (Rob, 18 Dec ~16:13): drawing it leaves only Map (no "newest screen of any site"), and an open view
//      goes back to the map saying why; choosing the first site's screen card brings its tabs back; Clear leaves Map.
// Screenshots in /tmp/tabs-*.png (or $SHOTS/tabs-*.png).
// Run: node --import ./scripts/route-local.mjs scripts/browser-tabs.mjs [chrome path]
import { chromium } from "playwright-core";
import { cite } from "./scripted-refs.mjs";
import * as turf from "@turf/turf";
import { goPlan } from "./plan-go.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
// Where screenshots go (SHOTS=<folder> keeps them apart from other checks run on the same machine).
const SHOTS = process.env.SHOTS || "/tmp";
const CENTRE = [-3.6, 55.98];
const r7 = (v) => Math.round(v * 1e7) / 1e7;
const sq = turf.bboxPolygon(turf.bbox(turf.buffer(turf.point(CENTRE), 0.5, { units: "kilometers" })));
const SITE = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [sq.geometry.coordinates[0].map((c) => c.map(r7))] } };
const shift = (f, km, bearing) => {
  const t = turf.transformTranslate(f, km, bearing, { units: "kilometers" });
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [t.geometry.coordinates[0].map((c) => c.map(r7))] } };
};
const SSSI = turf.destination(CENTRE, 0.9, 45).geometry.coordinates;
function atlas(tool, args) {
  if (tool === "find_datasets") return { matches: 0, results: [] };
  if (tool === "fetch_features" && args.id === "c6e90f0435ff9097") return { returned: 1, features: [{ type: "Feature", geometry: turf.circle(SSSI, 0.2, { units: "kilometers", steps: 16 }).geometry, properties: { NAME: "Linlithgow Loch SSSI" } }] };
  return { matches: 0, results: [], returned: 0, features: [] };
}
const json = (s) => "```json\n" + JSON.stringify(s) + "\n```";
const result = () => "Screened as solar.\n\n" + json({ decision: "progress", decision_why: "An SSSI nearby.", flags: [
  { risk: "SSSI close to the site", topic: "biodiversity", severity: "medium", confidence: "high", next_step: "Ecology walkover", why: "Drainage and disturbance.", evidence: [{ name: "Linlithgow Loch SSSI" }] },
], checked: [], data_gaps: [] });
const toolUse = (...u) => ({ id: "m", type: "message", role: "assistant", stop_reason: "tool_use", content: u.map(([name, input], i) => ({ type: "tool_use", id: `t${Date.now()}${i}`, name, input })), usage: { input_tokens: 100, output_tokens: 10 } });
const text = (t) => ({ id: "m", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: t }], usage: { input_tokens: 100, output_tokens: 10 } });
function model(body) {
  const sys = body.prompt ? `prompt:${body.prompt.kind} ${body.prompt.skill?.name || ""}` : "";
  if (/prompt:screen/.test(sys)) return text(cite(result(), body));
  const last = body.messages.at(-1);
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) return text("Screened Area 1.");
  return toolUse(["screen_site", { place: "Area 1", asset_type: "solar", stage: "concept" }]);
}
// A basemap style that loads, whose tiles never answer: the map is still loading tiles for as long as the check runs.
const STYLE = { version: 8, sources: { openmaptiles: { type: "vector", tiles: ["https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf"], maxzoom: 14 } },
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f2" } }, { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water", paint: { "fill-color": "#cfe0e6" } }] };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
for (const [label, viewport] of [["desktop", { width: 1280, height: 820 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"], ...(label === "phone" ? { isMobile: true, hasTouch: true } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles|openfreemap|ERR_/i.test(m.text())) errors.push(`${m.text()} @ ${m.location()?.url || ""}:${m.location()?.lineNumber}`); });
  const sent = [];
  ctx.on("request", (r) => sent.push({ url: r.url(), method: r.method() }));
  const hung = [];
  // The workspace's map gets the style whose tiles hang; the report's own maps (inside its frame) get tiles that fail
  // at once, so the report finishes as it does when the basemap can't be reached.
  // The briefing's map (inside its tab) gets the hanging tiles too: MapLibre logs each failed tile as an error.
  const mainFrame = (r) => { try { const f = r.request().frame(); return f === page.mainFrame() || /video\.html/.test(f.url()); } catch { return false; } };
  await ctx.route(/tiles\.openfreemap\.org\/styles\//, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(mainFrame(r) ? STYLE : { ...STYLE, sources: { openmaptiles: { ...STYLE.sources.openmaptiles, tiles: ["https://tiles.openfreemap.org/planet/fail/{z}/{x}/{y}.pbf"] } } }) }));
  await ctx.route(/tiles\.openfreemap\.org\/planet\/test\//, (r) => { hung.push(r); }); // never answered
  await ctx.route(/tiles\.openfreemap\.org\/(planet\/fail|fonts)\//, (r) => r.abort());
  await ctx.route(/nominatim|wikidata|overpass/, (r) => r.abort());
  // The briefing's voice files (Tobler's own, on tobler-web): not fetched here (browser-video and browser-voice cover them).
  await ctx.route(/^https:\/\/[^/]+\/hosted\/voice\//, (r) => r.abort());
  await ctx.route(/tobler-api.*\/v1\/messages/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(model(JSON.parse(r.request().postData()))) }));
  await ctx.route(/tobler-api.*\/(epsg|v1\/epsg)/, (r) => r.abort());
  await ctx.route(/gis\.ngdc\.noaa\.gov/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ samples: [60, 70, 80].map((v) => ({ value: String(v), resolution: 0.004 })) }) }));
  await ctx.route(/emodnet-humanactivities/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: [] }) }));
  await ctx.route(/tobler-api.*\/atlas/, async (r) => { const b = JSON.parse(r.request().postData()); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: atlas(b.params.name, b.params.arguments) } }) }); });
  await page.goto("http://localhost:8000/");
  await page.waitForFunction(() => window.__ws?.draw, null, { timeout: 40000 });
  const tabs = () => page.evaluate(() => window.__toblerTabs.state());
  const notes = () => page.evaluate(() => [...document.querySelectorAll("#conversation .note")].map((n) => n.textContent));
  const raise = () => (label === "phone" ? page.evaluate(() => document.getElementById("panel").classList.remove("collapsed")) : null);

  // 1. Nothing to show yet.
  let t = await tabs();
  check(t.stripHidden && t.visible.join() === "map", `${label}: before a screen there's no tab strip (${t.visible.join()})`);

  await raise();
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Area 1", origin: { method: "drawn" } }), SITE);
  await page.fill("#say", "Screen Area 1 for a solar farm");
  await page.click("#ask button[type=submit]");
  await goPlan(page, { timeout: 15000 });
  await page.waitForSelector(".run .flag", { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 20000 });
  await raise();

  // 2. The tabs a finished screen has.
  const atFirst = await page.evaluate(() => history.length);
  t = await tabs();
  check(!t.stripHidden && t.visible.join() === "map,report,briefing,data,figures" && t.share, `${label}: after a screen: Map, Report, Briefing, Data and Figures, and Share; no Answers (${t.visible.join()})`);
  const box = await page.locator("#tabs").boundingBox();
  check(label === "phone" ? box.y < 20 && box.width > 300 : box.x >= 430 && box.y < 30, `${label}: the tabs sit ${label === "phone" ? "across the top of the screen" : "across the top of the map, right of the panel"} (${Math.round(box.x)}, ${Math.round(box.y)}, ${Math.round(box.width)} wide)`);
  const strip = await page.evaluate(() => {
    const box = (e) => { const r = e?.getBoundingClientRect(); return r && r.width ? { l: r.left, r: r.right, t: r.top, b: r.bottom } : null; };
    const words = [...document.querySelectorAll("#tabs [data-tab]:not([hidden])")].map((b) => [...b.children].find((c) => c.offsetWidth)?.textContent || "");
    const s = box(document.getElementById("tabs")), i = box(document.querySelector(".maplibregl-ctrl-attrib-button"));
    const L = box(document.querySelector("#tabs .tabs-list")), sh = box(document.querySelector("#tabs .share-pill"));
    const shareRight = !!(L && sh && sh.l >= L.r && Math.abs((sh.t + sh.b) / 2 - (L.t + L.b) / 2) < 3);
    const shareRound = !!sh && Math.round(sh.r - sh.l) === Math.round(sh.b - sh.t);
    const k = box(document.getElementById("key"));
    const meet = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    return { words: words.join(","), clash: meet(s, i), keyClash: meet(k, i), i: !!i, shareRight, shareRound };
  });
  check(strip.words === "Map,Report,Briefing,Data,Figures" && strip.shareRight && strip.shareRound === (label === "phone") && !strip.clash && !strip.keyClash, `${label}: the strip says ${strip.words}, with Share as its own pill beside it${label === "phone" ? " (a round button)" : ""}, and the credits' (i) is clear of the strip and the key (i shown ${strip.i})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-1-strip.png` });

  // 3. Test 6: the Report tab draws while the map is still loading tiles.
  const placesBefore = sent.filter((r) => /\/places|\/auth\//.test(r.url)).length;
  const t0 = Date.now();
  await page.locator(".run").last().dispatchEvent("click"); await page.locator('#tabs [data-tab="report"]').click();
  const frameEl = await page.waitForSelector("#tabview .tv-report:not([hidden])", { timeout: 10000 });
  await page.waitForFunction(() => /report\.html\?embed=1/.test(document.querySelector("#tabview .tv-report").getAttribute("src") || ""), null, { timeout: 20000 });
  const frame = await frameEl.contentFrame();
  // Drawn: the report's heading and its findings are on the page (its own maps may still be coming).
  await frame.waitForFunction(() => /embed=1/.test(location.search) && document.querySelector("main h1") && document.querySelector(".findings"), null, { timeout: 30000 }).catch(() => {});
  const drawnMs = Date.now() - t0;
  const mapState = await page.evaluate(() => ({ tilesLoaded: window.__ws.map.areTilesLoaded(), loaded: window.__ws.map.loaded() }));
  await frame.waitForFunction(() => window.__report?.ready, null, { timeout: 45000 }).catch(() => {});
  const rep = await frame.evaluate(() => ({ ready: !!window.__report?.ready, full: window.__report?.full, embedded: window.__report?.embedded, error: window.__report?.error || "",
    h1: document.querySelector("h1")?.textContent || "", views: !!document.querySelector("#views .view"), brand: getComputedStyle(document.querySelector(".bar .brand")).display, search: location.search,
    acts: ["series", "copy", "data", "print"].filter((id) => document.getElementById(id)?.getClientRects().length).join() }));
  check(drawnMs < 30000 && !rep.error && /Area 1/.test(rep.h1) && hung.length > 0 && !mapState.tilesLoaded && rep.ready,
    `${label}: test 6: the Report tab draws while the map is still loading tiles (drawn in ${drawnMs} ms; ${hung.length} of the map's tile requests unanswered; tiles loaded ${mapState.tilesLoaded}; ${rep.error || rep.h1})`);
  check(rep.full === true && rep.embedded && !rep.views && rep.brand === "none" && /^\?embed=1&u=metric&place=[\w-]+$/.test(rep.search),
    `${label}: the page inside reads the whole run from the workspace, without its own Map · Report · Briefing or brand (full ${rep.full}; ${rep.search})`);
  // U4 (Polish, 19 Dec): the report's back matter: one "Data queried" date, no per-layer dates, the licence templates'
  // year filled in, the attribution under its publishers' names.
  const backMatter = await frame.evaluate(() => ({ attrib: window.__report?.attribution || [], facts: [...document.querySelectorAll("dl.facts dt")].map((d) => d.textContent),
    queried: [...document.querySelectorAll(".sources li")].filter((li) => /queried/.test(li.textContent)).length, by: document.querySelectorAll(".attribution dl.attrib-lines dt").length,
    folded: [...document.querySelectorAll("dl.checklines dt")].filter((d) => /^Nothing found \(\d+ checks\)$/.test(d.textContent)).length }));
  const blank = backMatter.attrib.filter((t) => /\[\s*(insert\s+)?year\s*\]|\(\s*year\s*\)/i.test(t));
  check(backMatter.facts.includes("Data queried") && !backMatter.facts.includes("Data as of") && backMatter.queried === 0 && !blank.length && backMatter.attrib.length > 0 && backMatter.by > 0,
    `${label}: the report's back matter: one Data queried line, no date per source, no "[insert year]" (${blank.length} left of ${backMatter.attrib.length} statements; ${backMatter.by} publishers by name; ${backMatter.folded} themes' clean checks folded)`);
  const repBar = await frame.evaluate(() => getComputedStyle(document.querySelector(".bar")).display);
  check(rep.acts === "" && repBar === "none", `${label}: the report's own bar inside the tab is gone: its actions are in the tab's head (Figures is a tab, Share is on the strip) (${rep.acts || "none left"}; bar ${repBar})`);
  // Save as PDF in the head (Rob, 19 Dec ~08:54): presses the report's own print, which waits for its maps; a phone
  // prints from Open as a page instead (printing inside a frame isn't reliable there).
  // The head's actions (Rob, 19 Dec ~09:05): Download data, Save as PDF, then open in new tab, last; on a phone the two
  // buttons as icons with their names as aria-labels, 44 px, and no new-tab link. Save as PDF presses the report's own print.
  const headOf = () => page.evaluate(() => { const h = document.querySelector("#tabview .tv-head"); const acts = [...h.querySelectorAll(".tv-acts > *")];
    return { ops: acts.filter((a) => a.getClientRects().length).map((a) => a.dataset.op || (a.classList.contains("tv-open") ? "open" : "?")).join(","), height: Math.round(h.querySelector(".tv-row").getBoundingClientRect().height),
      words: acts.filter((a) => a.dataset.op && a.getClientRects().length).map((a) => `${a.getAttribute("aria-label")}|${a.querySelector(".tv-words")?.offsetWidth > 2 ? "text" : "icon"}|${Math.round(a.getBoundingClientRect().width)}x${Math.round(a.getBoundingClientRect().height)}`),
      openLabel: h.querySelector(".tv-open")?.getAttribute("aria-label") || "", openTitle: h.querySelector(".tv-open")?.title || "", openTarget: h.querySelector(".tv-open")?.target || "", sr: h.querySelector(".tv-open .sr")?.textContent || "" }; });
  const headRep = await headOf();
  if (label === "desktop") {
    await frame.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click('#tabview [data-op="tab-pdf"]');
    await frame.waitForFunction(() => window.__printed > 0, null, { timeout: 10000 }).catch(() => {});
  }
  const repPrinted = label === "desktop" ? await frame.evaluate(() => window.__printed) : null;
  check(label === "phone" ? headRep.ops === "tab-download,tab-pdf" && headRep.words.every((w) => /\|icon\|(4[4-9]|[5-9]\d)x(4[4-9]|[5-9]\d)$/.test(w))
    : headRep.ops === "tab-download,tab-pdf,open" && headRep.words.every((w) => /\|text\|/.test(w)) && repPrinted === 1 && headRep.openLabel === "Open the report in a new tab" && headRep.openTitle === "Open in new tab" && headRep.openTarget === "_blank" && headRep.sr === "(opens in new tab)",
    `${label}: the Report tab's head: ${headRep.ops}; ${headRep.words.join("; ")}${label === "desktop" ? `; Save as PDF prints the report inside (${repPrinted}); ${headRep.openLabel}` : ""}`);
  const under = await page.evaluate(() => ({ tab: window.__toblerTabs.state().current, map: !!window.__ws.map.getStyle(), open: document.body.classList.contains("tab-open"), sheet: document.getElementById("panel").classList.contains("collapsed") }));
  check(under.tab === "report" && under.map && under.open && (label !== "phone" || under.sheet), `${label}: the map stays loaded under the report${label === "phone" ? ", and the chat drops to its lowest" : ""} (${JSON.stringify(under)})`);
  if (label === "phone") {
    const sh = await page.evaluate(() => { const p = document.getElementById("panel"); const shown = (sel) => !!p.querySelector(sel)?.offsetHeight; return { h: Math.round(p.getBoundingClientRect().height), ask: shown("#ask"), brand: shown(".brand"), handle: shown("#handle") }; });
    check(sh.h < 60 && !sh.ask && !sh.brand && sh.handle, `${label}: with a view open the chat drops to its handle (${JSON.stringify(sh)})`);
    await page.click("#handle");
    const up = await page.evaluate(() => ({ ask: !!document.querySelector("#panel #ask").offsetHeight, collapsed: document.getElementById("panel").classList.contains("collapsed") }));
    check(up.ask && !up.collapsed, `${label}: the handle raises the chat over the view (${JSON.stringify(up)})`);
    await page.evaluate(() => window.__ws && document.getElementById("panel").classList.add("collapsed"));
  }
  // U3 (Polish, 19 Dec): with a view over the map, the map's credits, scale and zoom don't peek out under it.
  const peek = await page.evaluate(() => [".maplibregl-ctrl-attrib", ".maplibregl-ctrl-scale", ".maplibregl-ctrl-zoom-in"].filter((q) => document.querySelector(q)?.offsetParent));
  check(!peek.length, `${label}: the map's credits, scale and zoom are hidden while the Report is open (${peek.join(", ") || "none showing"})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-2-report.png` });

  // 4. The Data tab.
  await page.click('#tabs [data-tab="data"]');
  await page.waitForSelector("#tabview .tv-data:not([hidden]) table", { timeout: 10000 });
  const data = await page.evaluate(() => {
    const e = [...window.__ws.runs.values()].at(-1).record.tobler_run;
    return { rows: document.querySelectorAll("#tabview .dt-checks tbody tr").length, checks: (e.checks || []).length,
      layers: document.querySelectorAll("#tabview .dt-sources tbody tr").length, intro: document.querySelector("#tabview .dt-intro p:not(.dt-print-head)")?.textContent || "",
      head: [...document.querySelectorAll("#tabview .dt-checks th")].map((th) => th.textContent).join("|"),
      complete: [...document.querySelectorAll("#tabview .dt-checks tbody td:nth-child(4)")].map((td) => td.textContent).filter(Boolean).length };
  });
  check(data.rows === data.checks && data.rows > 0 && data.layers > 0 && /^Checks: \d+/.test(data.intro) && /Was the answer everything\?/.test(data.head),
    `${label}: the Data tab lists every check (${data.rows} of ${data.checks}), whether each answer was everything (${data.complete} said), and every layer read (${data.layers}) (${data.intro.slice(0, 80)})`);
  // Layers kept for this site (19 Dec, after the health review): listed above the tables, each with Remove; a removed
  // one stays listed with Put back, and the place no longer offers it to later screens.
  await page.evaluate(() => { const p = [...window.__ws.places.values()].at(-1); p.layers = [{ atlas_id: "kl-1", dataset: "Kept test layer", publisher: "Test publisher", licence: "OGL v3", brought_at: "2026-12-19T10:00:00Z", from_run: "R0" }]; });
  await page.click('#tabs [data-tab="map"]'); await page.click('#tabs [data-tab="data"]');
  await page.waitForSelector("#tabview .dt-kept .kl-op", { timeout: 10000 });
  const kept0 = await page.evaluate(() => ({ head: document.querySelector("#tabview .dt-kept h3")?.textContent, rows: document.querySelectorAll("#tabview .dt-kept li").length, op: document.querySelector("#tabview .dt-kept .kl-op")?.textContent }));
  await page.click('#tabview .dt-kept [data-op="layer-remove"]');
  const kept1 = await page.evaluate(async () => { const { liveLayers } = await import("./js/placelayers.js"); const p = [...window.__ws.places.values()].at(-1);
    return { live: liveLayers(p).length, removed: !!p.layers[0].removed_at, op: document.querySelector("#tabview .dt-kept .kl-op")?.textContent, struck: !!document.querySelector("#tabview .dt-kept li.removed"),
      said: [...document.querySelectorAll("#conversation .msg")].some((m) => /Kept test layer is taken off/.test(m.textContent)) }; });
  await page.click('#tabview .dt-kept [data-op="layer-restore"]');
  const kept2 = await page.evaluate(async () => { const { liveLayers } = await import("./js/placelayers.js"); return liveLayers([...window.__ws.places.values()].at(-1)).length; });
  check(kept0.head === "Layers added to this site" && kept0.rows === 1 && kept0.op === "Remove" && kept1.live === 0 && kept1.removed && kept1.op === "Put back" && kept1.struck && kept1.said && kept2 === 1,
    `${label}: the Data tab lists the site's kept layers with Remove; removed, it stays listed with Put back and later screens leave it out; put back, it's live again (${JSON.stringify({ kept0, kept1, kept2 })})`);
  if (label === "desktop") {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }).catch(() => null), page.click('#tabview [data-op="tab-download"]')]);
    const st = await page.evaluate(() => document.querySelector("#tabview .tv-status")?.textContent || "");
    check(!!dl && /^tobler-R1-.*-data\.zip$/.test(dl.suggestedFilename()) && /\b(\d+) maps, \1 without a basemap\./.test(st), `${label}: the Data tab's Download data saves the run's pack, its maps drawn without a basemap that never loads and said so (${dl?.suggestedFilename() || "no download"}; ${st.slice(0, 160)})`);
  }
  // U10: the swatch, distance order, sorting by heading, Save as PDF.
  const dt = await page.evaluate(async () => {
    const { topicInfo } = await import("./js/findings.js");
    const run = [...window.__ws.runs.values()].at(-1).record.tobler_run;
    const rgb = (c) => { const d = document.createElement("span"); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; };
    const want = new Map(run.checks.map((c) => [c.label, rgb(topicInfo(c.topic)?.colour || "")]));
    const trs = [...document.querySelectorAll("#tabview .dt-checks tbody tr")];
    const sw = trs.map((tr) => tr.querySelector("td:first-child .swatch"));
    const swOk = trs.every((tr, i) => { const s = sw[i]; if (!s) return false; const r = s.getBoundingClientRect(); const name = tr.children[1].textContent.replace(/ \(must\)$/, ""); return Math.round(r.width) === 12 && Math.round(r.height) === 12 && getComputedStyle(s).backgroundColor === want.get(name) && s.getAttribute("aria-hidden") === "true"; });
    const rank = (tr) => (tr.classList.contains("found") ? 0 : tr.classList.contains("nc") ? 2 : 1);
    const ranks = trs.map(rank);
    const sortedByRank = ranks.every((v, i) => i === 0 || ranks[i - 1] <= v);
    const ths = [...document.querySelectorAll("#tabview .dt-checks th")];
    const sortOf = () => ths.map((th) => th.getAttribute("aria-sort") || "").join("|");
    return { swOk, n: sw.filter(Boolean).length, rows: trs.length, sortedByRank, ranks: ranks.join(""), sort: sortOf(), buttons: ths.every((th) => th.querySelector("button.dt-sort")) };
  });
  check(dt.swOk && dt.n === dt.rows, `${label}: each check's row leads with its topic's swatch, the map key's 12 px square in the topic's colour, hidden from screen readers (${dt.n} of ${dt.rows})`);
  check(dt.sortedByRank && dt.sort === "||ascending|||" && dt.buttons, `${label}: the checks start in distance order, found first (${dt.ranks.slice(0, 40)}…), aria-sort on Result, every heading a button (${dt.sort})`);
  const topics = () => page.evaluate(() => ({ t: [...document.querySelectorAll("#tabview .dt-checks tbody td:first-child")].map((td) => td.textContent), s: document.querySelector('#tabview .dt-checks th[data-key="topic"]').getAttribute("aria-sort") }));
  await page.click('#tabview .dt-checks th[data-key="topic"] button');
  const up1 = await topics();
  await page.focus('#tabview .dt-checks th[data-key="topic"] button');
  await page.keyboard.press("Enter");
  const down1 = await topics();
  const asc = (a) => a.every((v, i) => i === 0 || a[i - 1].localeCompare(v) <= 0);
  check(up1.s === "ascending" && asc(up1.t) && down1.s === "descending" && asc([...down1.t].reverse()), `${label}: tapping Topic sorts by it (${up1.s}), and Enter on it again reverses (${down1.s})`);
  await page.click('#tabview .dt-checks th[data-key="result"] button');
  const back1 = await page.evaluate(() => document.querySelector('#tabview .dt-checks th[data-key="result"]').getAttribute("aria-sort"));
  check(back1 === "ascending", `${label}: Result puts the distance order back (${back1})`);
  if (label === "phone") {
    const st = await page.evaluate(() => { const tr = document.querySelector("#tabview .dt-checks tbody tr"); const td = tr.children[2]; return { tr: getComputedStyle(tr).display, td: getComputedStyle(td).display, before: getComputedStyle(td, "::before").content, wide: document.querySelector("#tabview .dt-checks").scrollWidth <= document.querySelector("#tabview .tv-data").clientWidth }; });
    check(st.tr === "block" && st.td === "block" && /Result: /.test(st.before) && st.wide, `${label}: the Data rows are stacked, each cell named, with no sideways scroll (${JSON.stringify(st)})`);
  }
  // Save as PDF: the browser's print, with only the two tables on the page.
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.click('#tabview .tv-head [data-op="tab-pdf"]');
  await page.emulateMedia({ media: "print" });
  const pr = await page.evaluate(() => { const vis = (sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== "none" && !!e.getClientRects().length; };
    return { printed: window.__printed, cls: document.body.classList.contains("print-data"), tables: vis("#tabview .dt-checks") && vis("#tabview .dt-sources"), head: document.querySelector("#tabview .dt-print-head")?.textContent || "", headShown: vis("#tabview .dt-print-head"),
      panel: vis("#panel"), map: vis("#map"), tabs: vis("#tabs"), acts: vis("#tabview .dt-actions"), tvhead: vis("#tabview .tv-head") }; });
  await page.pdf?.({ path: `${SHOTS}/tabs-${label}-data.pdf`, format: "A4" }).catch(() => {});
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => document.body.classList.remove("print-data"));
  check(pr.printed === 1 && pr.cls && pr.tables && pr.headShown && /^Constraints screening · R1 · Area 1 · screened /.test(pr.head) && !pr.panel && !pr.map && !pr.tabs && !pr.acts && !pr.tvhead,
    `${label}: Save as PDF prints the two tables alone, headed with the run and site (${pr.head}; ${JSON.stringify({ panel: pr.panel, map: pr.map, tabs: pr.tabs, buttons: pr.acts })})`);
  const headData = await headOf();
  check(headData.ops === (label === "phone" ? "tab-download,tab-pdf" : "tab-download,tab-pdf,open") && headData.height === headRep.height && (label === "phone" || headData.openLabel === "Open the data in a new tab"),
    `${label}: the Data tab's head is the Report's: ${headData.ops}, ${headData.height} px high as the Report's ${headRep.height}`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-3-data.png` });

  // 5. Briefing: inside its tab, isolated, paused when the tab is left.
  const iso = await page.evaluate(() => crossOriginIsolated);
  await page.click('#tabs [data-tab="briefing"]');
  const bfEl = await page.waitForSelector("#tabview .tv-briefing:not([hidden])", { timeout: 10000 });
  await page.waitForFunction(() => /video\.html\?embed=1/.test(document.querySelector("#tabview .tv-briefing").getAttribute("src") || ""), null, { timeout: 20000 });
  const bf = await bfEl.contentFrame();
  await bf.waitForFunction(() => window.__video?.ready && window.__video.briefing, null, { timeout: 45000 }).catch(() => {});
  const vid = await bf.evaluate(() => ({ error: window.__video?.error || "", full: window.__video?.full, embedded: window.__video?.embedded, iso: crossOriginIsolated,
    brand: getComputedStyle(document.querySelector(".bar .brand")).display, views: getComputedStyle(document.getElementById("views")).display, search: location.search,
    stage: document.getElementById("stage")?.getBoundingClientRect().width || 0,
    bar: getComputedStyle(document.querySelector(".bar")).display, acts: ["series", "copy", "data"].filter((id) => document.getElementById(id)?.getClientRects().length).join() }));
  check(!vid.error && vid.full === true && vid.embedded && vid.brand === "none" && vid.views === "none" && /^\?embed=1&u=metric&place=[\w-]+$/.test(vid.search) && vid.stage > 200 && ctx.pages().length === 1,
    `${label}: Briefing plays inside its tab, from the whole run in the workspace, without its own brand or views, and no new browser tab (${vid.error || vid.search}; stage ${Math.round(vid.stage)} px; ${ctx.pages().length} page)`);
  check(vid.bar === "none" && vid.acts === "", `${label}: U7: the Briefing tab has no bar: no Map series, Copy link or Download data (bar ${vid.bar}; shown: ${vid.acts || "none"})`);
  check(iso && vid.iso, `${label}: the workspace and the briefing inside it are cross-origin isolated, so the voice can use threads (workspace ${iso}, briefing ${vid.iso})`);
  const headBrief = await headOf();
  check(headBrief.ops === (label === "phone" ? "" : "open") && headBrief.height === headRep.height && (label === "phone" || headBrief.openLabel === "Open the briefing in a new tab"),
    `${label}: the Briefing tab's head is the same, with only ${label === "phone" ? "nothing (no new tab on a phone)" : "open in new tab"} on the right (${headBrief.height} px)`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-3b-briefing.png` });
  await bf.evaluate(() => window.__video.play?.());
  await page.waitForTimeout(400);
  await page.click('#tabs [data-tab="data"]');
  await page.waitForTimeout(300);
  if (label === "phone") { // its page is let go (H36, 26 Dec), so nothing of it can go on talking or holding memory; Report's went when it was left
    const gone = await page.evaluate(() => [...document.querySelectorAll("#tabview iframe")].map((f) => f.contentWindow.location.href));
    check(gone.length === 3 && gone.every((h) => h === "about:blank"), `${label}: leaving the Briefing tab lets its page go, and no tab's page is loaded behind the Data tab (${gone.join(", ")})`);
  } else {
    const t1 = await bf.evaluate(() => window.__video.time?.() ?? -1);
    await page.waitForTimeout(800);
    const t2 = await bf.evaluate(() => window.__video.time?.() ?? -1);
    check(t1 >= 0 && t2 === t1, `${label}: leaving the Briefing tab pauses it (at ${t1.toFixed?.(2)} s, then ${t2.toFixed?.(2)} s)`);
  }

  // 5b. Figures (U8): the run's map sheets inside their tab, read from the workspace; only Save as PDF in its bar.
  await page.click('#tabs [data-tab="figures"]');
  const fgEl = await page.waitForSelector("#tabview .tv-figures:not([hidden])", { timeout: 10000 });
  await page.waitForFunction(() => /series\.html\?embed=1/.test(document.querySelector("#tabview .tv-figures").getAttribute("src") || ""), null, { timeout: 20000 });
  const fg = await fgEl.contentFrame();
  await fg.waitForFunction(() => window.__series?.ready, null, { timeout: 60000 }).catch(() => {});
  const fig = await fg.evaluate(() => ({ error: window.__series?.error || "", full: window.__series?.full, sheets: window.__series?.sheets?.length || 0, search: location.search, svg: document.querySelectorAll("#sheets svg").length,
    brand: !!document.querySelector(".bar .brand")?.getClientRects().length, views: !!document.querySelector("#views .view"),
    acts: ["series", "copy", "data", "print"].filter((id) => document.getElementById(id)?.getClientRects().length).join() }));
  const figHead = await page.evaluate(() => ({ open: !!document.querySelector("#tabview .tv-open"), pdf: !!document.querySelector('#tabview [data-op="tab-pdf"]')?.getClientRects().length, others: [...document.querySelectorAll("#tabview iframe")].filter((f) => !f.hidden).length }));
  check(!fig.error && fig.full === true && fig.sheets > 0 && fig.svg === fig.sheets && /^\?embed=1&u=metric&place=[\w-]+$/.test(fig.search) && figHead.others === 1,
    `${label}: Figures shows the run's map sheets inside its tab, from the whole run in the workspace (${fig.error || `${fig.sheets} sheets`}; ${fig.search})`);
  const figBar = await fg.evaluate(() => getComputedStyle(document.querySelector(".bar")).display);
  const headFig = await headOf();
  const figSaid = await page.evaluate(() => { const s = document.querySelector("#tabview .tv-status"); return { text: s?.querySelector(".tv-status-text")?.textContent || "", shown: !!s && !s.hidden, role: s?.querySelector(".tv-status-text")?.getAttribute("role") }; });
  const figOwn = await fg.evaluate(() => getComputedStyle(document.getElementById("status")).display);
  check(!fig.brand && !fig.views && fig.acts === "" && figBar === "none" && headFig.ops === (label === "phone" ? "tab-pdf" : "tab-pdf,open") && headFig.height === headRep.height,
    `${label}: the Figures tab's own bar is gone; its head has ${headFig.ops}, the same height as the others (${headFig.height} px)`);
  check(figSaid.shown && figSaid.role === "status" && /sheets/.test(figSaid.text) && figOwn === "none", `${label}: the figures' progress is said in a status line under the head, not in the page (${figSaid.text.slice(0, 60)})`);
  // The note has a cross at its top right that dismisses it (Rob, 21 Dec); the next message shows again. One evaluate,
  // so a progress line from the figures page can't land between the click and the look.
  const cross = await page.evaluate(() => {
    const s = document.querySelector("#tabview .tv-status"), x = s.querySelector(".tv-status-x"), sb = s.getBoundingClientRect(), xb = x.getBoundingClientRect();
    const at = { right: Math.round(sb.right - xb.right), top: Math.round(xb.top - sb.top), w: Math.round(xb.width), h: Math.round(xb.height), name: x.getAttribute("aria-label"), display: getComputedStyle(s).display };
    x.click();
    const gone = s.hidden && getComputedStyle(s).display === "none" && s.querySelector(".tv-status-text").textContent === "";
    window.__toblerTabs.status("figures", "6 sheets, ready.");
    return { ...at, gone, back: !s.hidden && s.querySelector(".tv-status-text").textContent === "6 sheets, ready." };
  });
  check(cross.display === "flex" && cross.right >= 0 && cross.right <= 12 && cross.top >= 0 && cross.top <= 12 && cross.w === (label === "phone" ? 40 : 28) && cross.h === cross.w && /Dismiss/.test(cross.name) && cross.gone && cross.back,
    `${label}: the status note has a dismiss cross at its top right (${cross.w} px, ${cross.right} px from the right edge, ${cross.top} px down); pressing it hides the note, and the next message shows again (gone ${cross.gone}, back ${cross.back})`);
  if (label === "desktop") {
    await fg.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click('#tabview [data-op="tab-pdf"]');
    await fg.waitForFunction(() => window.__printed > 0, null, { timeout: 5000 }).catch(() => {});
    check(await fg.evaluate(() => window.__printed) === 1, `${label}: the Figures tab's Save as PDF prints the figures inside`);
  }
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-3c-figures.png` });

  // 5c. Share (U9): from the Figures tab, the figures' link (long here: this isn't tobler-web), copied, then the share
  // sheet where there is one (stubbed: headless Chrome has none).
  await page.evaluate(() => { window.__sheet = null; Object.defineProperty(navigator, "share", { configurable: true, value: async (d) => { window.__sheet = d; } }); });
  await page.click("#tabs .share-pill");
  await page.waitForFunction(() => window.__toblerTabs.state().shared, null, { timeout: 10000 }).catch(() => {});
  const sh = await page.evaluate(async () => ({ r: window.__toblerTabs.state().shared, label: document.querySelector("#tabs .share-pill .label").textContent, sheet: window.__sheet,
    clip: await navigator.clipboard.readText().catch((e) => `unread: ${e.message}`), shown: ((l) => { const r = l.getBoundingClientRect(); return r.width > 10 && l.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })(document.querySelector("#tabs .share-pill .label")),
    tick: getComputedStyle(document.querySelector("#tabs .share-pill"), "::before").content, pill: (({ width, height }) => `${Math.round(width)}x${Math.round(height)}`)(document.querySelector("#tabs .share-pill").getBoundingClientRect()), live: document.querySelector("#tabs .share-pill .label").getAttribute("aria-live") }));
  check(sh.r?.how === "copied" && /\/series\.html\?u=metric#/.test(sh.r.link) && !/place=|embed=/.test(sh.r.link) && sh.clip === sh.r.link && sh.label === "Link copied" && sh.live === "polite" && (label === "phone" ? !sh.shown && /✓/.test(sh.tick) && sh.pill === "44x44" : sh.shown),
    `${label}: Share copies the open tab's link (the figures', without the place or embed) and says so on the button${label === "phone" ? " (a tick; the words read out, no bubble over the view)" : ""} (${sh.label}; ${String(sh.r?.link).replace(/#.*/, "#…")})`);
  check(sh.sheet?.url === sh.r?.link && /^Tobler: Area 1 \(Constraints screening · R1\)$/.test(sh.sheet?.title || ""), `${label}: where the browser has a share sheet, Share opens it with the same link (${sh.sheet?.title})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-3d-shared.png` });
  await page.evaluate(() => { delete navigator.share; });

  // 5d. The browser's Back leaves Tobler, as it did before any tab was opened: a tab's page adds nothing to it (27 Dec).
  const steps = await page.evaluate(() => history.length);
  for (const t of ["report", "data", "figures", "data"]) { await page.click(`#tabs [data-tab="${t}"]`); await page.waitForTimeout(1500); }
  check(steps === atFirst && await page.evaluate(() => history.length) === atFirst, `${label}: opening and leaving the tabs adds nothing to the browser's Back (${atFirst} to ${await page.evaluate(() => history.length)})`);
  await page.click('#tabs [data-tab="data"]');

  // 6. Out of date.
  await page.evaluate((f) => window.__ws.host.updatePlace("Area 1", f, "moved 0.6 km east"), shift(SITE, 0.6, 90));
  await page.waitForTimeout(300);
  const od = await page.evaluate(() => ({ text: document.querySelector("#tabview .tv-outdated span")?.textContent || "", btn: document.querySelector('#tabview [data-op="tab-rerun"]')?.textContent || "" }));
  check(/^Out of date: the site's outline has changed from the one this analysis used \(moved 600 m east\)/.test(od.text) && od.btn === "Re-run on the edited site", `${label}: the Data tab says the screen is out of date, with what changed, and offers the re-run (${od.text.slice(0, 70)})`);
  await page.click('#tabs [data-tab="report"]');
  await page.waitForFunction(() => /moved 600 m east/.test(document.querySelector("#tabview .tv-outdated")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
  const f2 = await (await page.$("#tabview .tv-report")).contentFrame();
  await f2.waitForFunction(() => window.__report?.ready && !!document.querySelector(".outdated-note"), null, { timeout: 45000 }).catch(() => {});
  const inner = await f2.evaluate(() => { const n = document.querySelector(".outdated-note"); return { text: n?.textContent || "", shown: n ? getComputedStyle(n).display !== "none" : null }; });
  check(/^Out of date: the site's outline has changed from the one this analysis used \(moved 600 m east\)/.test(inner.text) && inner.shown === false,
    `${label}: the report inside says so too (kept for print, not shown twice on screen) (${inner.text.slice(0, 60)}; shown ${inner.shown})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-4-outdated.png` });

  // 7. Re-run from the tab: R2 beside R1; the picker lists both and picks R1.
  await page.click('#tabview [data-op="tab-rerun"]');
  await page.waitForFunction(() => [...window.__ws.runs.values()].some((e) => e.record.tobler_run.id === "R2") && !document.querySelector("#ask.busy"), null, { timeout: 30000 });
  t = await tabs();
  check(t.current === "map", `${label}: the tab's re-run goes back to the map to show it running (${t.current})`);
  await page.click('#tabs [data-tab="report"]');
  await page.waitForSelector("#tabview .tv-pick", { timeout: 5000 }).catch(() => {});
  const pick = await page.evaluate(() => [...document.querySelectorAll("#tabview .tv-pick option")].map((o) => `${o.textContent.match(/\bR\d+\b/)?.[0]}${o.selected ? "*" : ""}`));
  check(pick.join() === "R1,R2*", `${label}: two screens of the site: a picker, on the newest (${pick.join()})`);
  { const words = await page.evaluate(() => document.querySelector("#tabview .tv-pick option")?.textContent || ""); check(/^Constraints screening · R1 · /.test(words), `${label}: the picker names each analysis by its kind, then its number (${words})`); }
  await page.selectOption("#tabview .tv-pick", { index: 0 });
  await page.waitForFunction(() => window.__toblerTabs.state().shownId === "R1", null, { timeout: 5000 }).catch(() => {});
  const f3 = await (await page.$("#tabview .tv-report")).contentFrame();
  await f3.waitForFunction(() => window.__report?.ready, null, { timeout: 45000 }).catch(() => {});
  const r1 = await page.evaluate(() => ({ shown: window.__ws.map && document.querySelector("#tabview .tv-pick")?.value, onMap: window.__toblerTabs.state().shownId, replaced: document.querySelector("#tabview .tv-outdated")?.textContent || "" }));
  const r1in = await f3.evaluate(() => document.querySelector(".meta")?.textContent || "");
  check(r1.onMap === "R1" && /analysis R1/.test(r1in) && /^Replaced by Constraints screening · R2/.test(r1.replaced), `${label}: choosing R1 puts it on the map and in the tab, which says it was replaced (${r1in.slice(-30)}; ${r1.replaced.slice(0, 40)})`);
  // The conversation follows the picker (Rob, 22 Dec): R1's card, folded when R2 landed, is open and the only one ringed.
  await page.waitForTimeout(700);
  const cards = await page.evaluate(() => { const box = document.getElementById("conversation").getBoundingClientRect(); return [...window.__ws.runs.values()].filter((e) => e.card).map((e) => { const b = e.card.getBoundingClientRect(); return { id: e.record.tobler_run.id, ringed: e.card.classList.contains("shown"), current: e.card.getAttribute("aria-current"), folded: e.card.classList.contains("folded"), seen: b.top < box.bottom && b.bottom > box.top }; }); });
  const c1 = cards.find((c) => c.id === "R1");
  check(c1?.ringed && c1.current === "true" && !c1.folded && (label === "phone" || c1.seen) && cards.filter((c) => c.ringed).length === 1, `${label}: choosing R1 in the tab rings and opens its card in the conversation (${JSON.stringify(cards)})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-5-picker.png` });

  // 8. Back to the map.
  await page.click('#tabs [data-tab="map"]');
  const back = await page.evaluate(() => ({ view: document.getElementById("tabview").hidden, open: document.body.classList.contains("tab-open") }));
  check(back.view && !back.open, `${label}: Map closes the view and shows the map`);

  // 9. Open in new tab (desktop; a phone has none): each tab's own page, by place; the report's Map finds this
  // workspace and closes.
  if (label === "desktop") {
  await page.waitForTimeout(1000); // the browser project is saved 0.7 s after a change
  for (const [tab, path, ready] of [["briefing", "video.html", "__video"], ["data", "data.html", "__data"], ["figures", "series.html", "__series"]]) {
    await page.click(`#tabs [data-tab="${tab}"]`);
    await page.waitForFunction(() => document.querySelector("#tabview .tv-open")?.dataset.ready, null, { timeout: 10000 }).catch(() => {});
    const h = await headOf();
    const [p2] = await Promise.all([ctx.waitForEvent("page", { timeout: 15000 }), page.click("#tabview .tv-open")]);
    await p2.waitForFunction((k) => window[k]?.ready, ready, { timeout: 60000 }).catch(() => {});
    const got = await p2.evaluate((k) => ({ path: location.pathname, search: location.search, full: window[k]?.full, rows: window.__data?.rows ?? null, error: window[k]?.error || "" }), ready);
    if (tab === "data") await p2.screenshot({ path: `${SHOTS}/tabs-${label}-data-page.png`, fullPage: false });
    await p2.close();
    check(got.path.endsWith(`/${path}`) && /^\?u=metric&place=[\w-]+$/.test(got.search) && got.full === true && !got.error && (tab !== "data" || got.rows > 0) && h.openLabel === `Open the ${tab} in a new tab` && h.height === headRep.height,
      `${label}: the ${tab} tab's open-in-new-tab opens ${path} with the whole run, found by place (${got.search}${tab === "data" ? `; ${got.rows} checks` : ""}${got.error ? `; ${got.error}` : ""}); head ${h.ops}, ${h.height} px`);
  }
  await page.click('#tabs [data-tab="report"]');
  const [own] = await Promise.all([ctx.waitForEvent("page", { timeout: 15000 }), page.click("#tabview .tv-open")]);
  await own.waitForFunction(() => window.__report?.ready, null, { timeout: 45000 }).catch(() => {});
  const o = await own.evaluate(() => ({ search: location.search, full: window.__report?.full, views: [...document.querySelectorAll("#views .view")].map((a) => a.dataset.view).join() }));
  check(/^\?u=metric&place=[\w-]+$/.test(o.search) && o.full === true && o.views === "map,report,briefing", `${label}: open in new tab shows the report on its own with the whole run, found by place in this browser (${o.search}; full ${o.full}; ${o.views})`);
  await Promise.all([own.waitForEvent("close", { timeout: 5000 }).catch(() => {}), own.click('#views [data-view="map"]')]);
  check(own.isClosed(), `${label}: its Map tab finds this workspace by place and closes, rather than opening a second one`);
  }

  // 11. A second site leaves only Map; the first site's screen card brings its tabs back; Clear leaves Map.
  await page.click('#tabs [data-tab="report"]');
  await page.waitForSelector("#tabview .tv-report:not([hidden])", { timeout: 5000 });
  await raise();
  await page.evaluate((f) => window.__ws.host.addPlace({ feature: f, name: "Area 2", origin: { method: "drawn" } }), shift(SITE, 20, 180));
  await page.waitForTimeout(400);
  t = await tabs();
  const said = await page.evaluate(() => [...document.querySelectorAll("#conversation .note")].map((n) => n.textContent).filter((x) => /closed:/.test(x)).at(-1) || "");
  check(t.stripHidden && t.visible.join() === "map" && t.current === "map" && /Report closed: Area 2 hasn't been screened yet/.test(said),
    `${label}: drawing a second site leaves only Map, and the open report goes back to the map saying why (${t.visible.join()}; ${said.slice(0, 60)})`);
  const rings = await page.evaluate(() => [...document.querySelectorAll("#conversation .shape.active, #conversation .run.shown")].map((c) => c.querySelector(".name, .site")?.textContent));
  check(rings.join() === "Area 2" && await page.evaluate(() => !document.querySelector('#conversation .run[aria-current="true"]')), `${label}: and only the new site's card is ringed, not the first site's analysis as well (${rings.join()})`);
  const frameSrc = await page.evaluate(() => document.querySelector("#tabview .tv-report")?.contentWindow.location.href || "");
  check(frameSrc === "about:blank", `${label}: the first site's report page is unloaded once it isn't the analysis on show (health review, 19 Dec) (${frameSrc.slice(0, 40)})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-6-second-site.png` });
  await raise();
  await page.evaluate(() => [...document.querySelectorAll('.run [data-op="show"]')].at(-1).click());
  await page.waitForTimeout(400);
  t = await tabs();
  const focus = await page.evaluate(() => [...window.__ws.places?.values?.() || []].length ? document.querySelector(".active h2 .name")?.textContent || "" : document.querySelector(".active h2 .name")?.textContent || "");
  check(!t.stripHidden && t.visible.join() === "map,report,briefing,data,figures" && /^R\d$/.test(t.shownId || "") && focus === "Area 1", `${label}: choosing Area 1's screen card brings its tabs back, and Area 1 into focus (${t.visible.join()}; ${t.shownId}; ${focus})`);
  // Clear with the Report open: the view closes with a note about the site still in focus (22 Dec: the tabs' paint
  // here is the repaint's, no longer a hand call in clearFindings; the words are the same as before).
  await page.click('#tabs [data-tab="report"]');
  await page.waitForSelector("#tabview .tv-report:not([hidden])", { timeout: 5000 });
  await page.evaluate(() => document.getElementById("key-clear")?.click());
  await page.waitForTimeout(300);
  t = await tabs();
  const saidClear = (await notes()).filter((x) => /closed:/.test(x)).at(-1) || "";
  check(t.stripHidden && t.visible.join() === "map" && t.current === "map" && /Report closed: choose an analysis of Area 1 to see its report\./.test(saidClear),
    `${label}: Clear on the key, with the Report open, leaves only Map and says to choose an analysis of the site (${t.visible.join()}; ${saidClear.slice(0, 70)})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-7-back.png` });

  // 12. Two sites each with an R1 (the working set, 19 Dec: every browser project starts at R1). A copy of Area 1's R1,
  // made for Area 2 at another time, is put on the page as Area 2's R1. Both are held; choosing Area 2's card shows Area
  // 2's screen in the tabs, and its Report is Area 2's; Area 1's card still shows Area 1's.
  const two = await page.evaluate(() => {
    const W = window.__ws;
    const a2 = [...W.places.values()].find((p) => p.name === "Area 2");
    const r1 = [...W.runs.values()].find((e) => e.record.tobler_run.id === "R1" && e.record.tobler_run.place_id !== a2.id);
    const copy = structuredClone(r1.record);
    Object.assign(copy.tobler_run, { place_id: a2.id, started_at: "2026-12-19T13:00:00.000Z", replaced_by: undefined, replaces: undefined });
    copy.tobler_run.site.name = "Area 2";
    W.host.screening.restore(copy);
    W.fns.showRun(copy);
    const ones = [...W.runs.values()].filter((e) => e.record.tobler_run.id === "R1");
    return { held: ones.length, places: ones.map((e) => e.record.tobler_run.site.name).sort().join(","), cards: document.querySelectorAll('.run[data-run]').length };
  });
  check(two.held === 2 && two.places === "Area 1,Area 2", `${label}: two R1s, one of each site, are both held on the page (${JSON.stringify(two)})`);
  await raise();
  await page.evaluate(() => [...document.querySelectorAll('.run [data-op="show"]')].at(-1).click());
  await page.waitForTimeout(400);
  const focus2 = await page.evaluate(() => document.querySelector(".active h2 .name")?.textContent || "");
  await page.click('#tabs [data-tab="report"]');
  await page.waitForSelector("#tabview .tv-report:not([hidden])", { timeout: 5000 });
  const rf = page.frames().find((f) => /report\.html/.test(f.url()));
  await rf?.waitForFunction(() => window.__report?.ready, null, { timeout: 30000 }).catch(() => {});
  const rep2 = rf ? await rf.evaluate(() => ({ site: window.__report?.record?.tobler_run?.site?.name || document.querySelector("h1, .site-name")?.textContent || "", id: window.__report?.record?.tobler_run?.id || "" })) : {};
  const head2 = await page.evaluate(() => document.querySelector("#tabview .tv-head")?.textContent || "");
  check(focus2 === "Area 2" && /R1/.test(head2) && /Area 2/.test(head2) && (!rep2.site || /Area 2/.test(rep2.site)),
    `${label}: choosing Area 2's R1 brings Area 2 into focus and the tabs show Area 2's R1, not Area 1's (${focus2}; head ${head2.slice(0, 50)}; report ${JSON.stringify(rep2)})`);
  await page.click('#tabs [data-tab="map"]');
  await raise();
  const early = await page.evaluate(() => document.querySelectorAll(".run.interim").length);
  await page.evaluate(() => { const c = [...document.querySelectorAll(".run:not(.interim)")].find((x) => x.querySelector(".site")?.textContent === "Area 1" && x.dataset.run === "R1"); c?.querySelector('[data-op="show"]').click(); });
  await page.waitForTimeout(400);
  const focus1 = await page.evaluate(() => ({ name: document.querySelector(".active h2 .name")?.textContent || "", focusName: null, shownId: window.__toblerTabs.state().shownId, findings: window.__ws.map.getSource("findings")?._data?.features?.length ?? null }));
  t = await tabs();
  check(focus1.name === "Area 1" && focus1.shownId === "R1" && !t.stripHidden, `${label}: Area 1's R1 card still brings Area 1's own R1 back (${JSON.stringify(focus1)})`);
  check(early === 0, `${label}: every early card was replaced by its finished screen, none left behind (${early})`);

  // 13. Closing a site with a view open (H30's leftover, 22 Dec). The two notes come in the order things happened,
  // and the second is about the page as it is now: "Closed Area 1…", then "Report closed: there's no analysis to show
  // any more." Before, the tabs were painted by hand inside clearFindings, while the site was still on the page, so
  // the first note said to choose an analysis of the site being closed. Area 2 is closed first, so nothing is left.
  const closeSite = async (name) => {
    const n = await page.evaluate(() => window.__ws.places.size);
    await page.evaluate(() => window.__toblerLibrary.open());
    await page.waitForSelector("#library:not([hidden]) .lib-pick", { timeout: 20000 });
    await page.evaluate(() => document.querySelector("#library .lib-pick[data-view='on-map']").click());
    await page.waitForFunction((nm) => { const id = String([...window.__ws.places.values()].find((p) => p.name === nm)?.id); return [...document.querySelectorAll("#library .lib-site")].some((x) => x.dataset.site === id && x.querySelector("[data-op='lib-put-away']")); }, name, { timeout: 10000 });
    await page.evaluate((nm) => { const id = String([...window.__ws.places.values()].find((p) => p.name === nm)?.id); [...document.querySelectorAll("#library .lib-site")].find((x) => x.dataset.site === id).querySelector("[data-op='lib-put-away']").click(); }, name);
    await page.waitForFunction((k) => window.__ws.places.size === k - 1, n, { timeout: 15000 }).catch(() => {});
    await page.evaluate(() => window.__toblerLibrary.close());
    await page.waitForTimeout(400);
  };
  await closeSite("Area 2");
  t = await tabs();
  check(!t.stripHidden && t.shownId === "R1" && (await page.evaluate(() => window.__ws.places.size)) === 1, `${label}: closing the other site leaves Area 1's analysis and its tabs (${t.visible.join()}; ${t.shownId})`);
  await page.click('#tabs [data-tab="report"]');
  await page.waitForSelector("#tabview .tv-report:not([hidden])", { timeout: 5000 });
  const before = (await notes()).length;
  await closeSite("Area 1");
  t = await tabs();
  const after = (await notes()).slice(before);
  const iClosed = after.findIndex((x) => /Closed Area 1\. It's saved in this browser\./.test(x));
  const iReport = after.findIndex((x) => /closed:/.test(x));
  check(t.stripHidden && t.current === "map" && iClosed >= 0 && iReport > iClosed && /Report closed: there's no analysis to show any more\./.test(after[iReport]) && after.filter((x) => /closed:/.test(x)).length === 1,
    `${label}: closing a site with its Report open says "Closed Area 1…" and then "Report closed: there's no analysis to show any more." (${after.map((x) => x.slice(0, 62)).join(" | ") || "no notes"})`);
  await page.screenshot({ path: `${SHOTS}/tabs-${label}-8-closed-site.png` });
  const line = await page.evaluate(() => document.querySelector("#activity .activity-text").textContent);
  check(!/Area \d/.test(line), `${label}: with every site closed, the line above the ask box names none (H34; "${line}")`);

  // 10. Signed out, nothing went to the account.
  const acct = sent.filter((r) => /\/places|\/auth\//.test(r.url)).length - placesBefore;
  check(acct === 0, `${label}: signed out, no request went to /places or /auth while using the tabs (${acct})`);
  check(!errors.length, `${label}: no page errors${errors.length ? `: ${errors.join(" | ").slice(0, 300)}` : ""}`);
  for (const r of hung) r.abort().catch(() => {});
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
