// The contamination desk study's report in both shapes, side by side (V3 and V7, 23 Dec 2026): today's and the new one, from
// the same record, on a desktop and a phone, and as an A4 PDF. Checks what a person would notice first: it draws, nothing
// is wider than the screen, each old map edition has its picture with its years and credit, the switch turns them off, and the
// PDF's sheets hold together. Pictures and PDFs go to /tmp/tobler-desk for Claude to look at before Rob.
// With no --record it uses a made-up site (below) and stand-in tiles, so it needs no network. --live lets the basemap's and
// the library's real tiles through.
// Run: node --import ./scripts/route-local.mjs scripts/browser-desk-report.mjs [--record=<file>] [--live] [chrome path]
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { basename } from "node:path";
import { encodeRun, slimRun } from "../js/share.js";
import { offline } from "../test/epsg-offline.mjs";
import { deskRecord } from "../test/fixtures/desk-record.mjs";
import { NLS_CREDIT } from "../js/oldmaps.js";

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const LIVE = process.argv.includes("--live"), FILE = arg("record");
const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const OUT = "/tmp/tobler-desk"; mkdirSync(OUT, { recursive: true });
// The made-up site's two maps take the lab's own names for them, so its sheets can be matched.
const LAB = { first: "os_six_inch_2nd_labels", later: "nls_2500_national_grid_B_1951_1973" }, named = (r) => JSON.parse(JSON.stringify(r).replace(/"(source|map)":"(first|later)"/g, (_, k, v) => `"${k}":"${LAB[v]}"`));
const record = FILE ? JSON.parse(readFileSync(FILE, "utf8")) : named(await deskRecord()), name = FILE ? basename(FILE, ".json") : "made-up";
const epsg = offline(), code = await encodeRun(slimRun(record)), pid = "p-desk";
const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#ffffff" } }] };
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64");
// The library's index of sheets, made up: three over the site, one of them read for every kind and one not.
const over = record.features.find((f) => f.properties.role === "site").geometry, sheet = (id, SHEET, EDITION, dates, url = true) => ({ type: "Feature", geometry: over, properties: { IMAGE: id, SHEET, EDITION, SERIES: "OS", IN_NLS: "Y", DATES: `Series<br>${dates}`, IMAGEURL: url ? `https://maps.nls.uk/view/${id}` : "" } });
const INDEX = { OS_6inch_all_find: [sheet("1", "Berkshire X.NE", "2", "Revised: 1898<br>Published: 1900"), sheet("2", "Berkshire X", "1", "Surveyed: 1874 to 1875<br>Published: 1883")], Six_Inch_GB_WFS: [sheet("1", "Berkshire X.NE", "2", "Revised: 1898<br>Published: 1900")],
  OS_25inch_all_find: [], OS_National_Grid_all_find_2500: [sheet("3", "SU4997-SU5097 - BB", "BB", "Revised: 1969<br>Published: 1970"), sheet("4", "SU4997-SU5097 - CC", "CC", "Revised: 1988<br>Copyright: 1989 <a>(In copyright)</a>", false)], National_Grid_WFS_2500_B: [sheet("3", "SU4997-SU5097 - BB", "BB", "Revised: 1969<br>Published: 1970")], OS_National_Grid_all_find_1250: [] };
let indexUp = true, indexAsked = 0;
const results = []; const check = (ok, what) => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const editions = record.tobler_run.checks.find((c) => c.id === "ground.gb-land-use")?.maps_read?.length ?? null;

for (const [label, viewport, touch] of [["desktop", { width: 1280, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), page = await ctx.newPage(), errors = [];
  let tiles = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https:\/\//, async (route) => {
    const u = route.request().url();
    if (u.endsWith("/epsg")) { try { return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(await epsg(JSON.parse(route.request().postData()))) }); } catch (e) { return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: e.message }) }); } }
    if (u.startsWith("https://geoserver.nls.uk/")) { indexAsked++; if (!indexUp) return route.abort();
      if (LIVE) { try { const r = await fetch(u); return route.fulfill({ status: r.status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: Buffer.from(await r.arrayBuffer()) }); } catch { return route.abort(); } }
      const l = new URL(u).searchParams.get("typeNames").slice(4); return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: INDEX[l], numberMatched: INDEX[l].length }) }); }
    const old = /mapseries-tilesets|geo\.nls\.uk\/mapdata2|old-maps\.test/.test(u); if (old) tiles++;
    if (LIVE && /mapseries-tilesets|geo\.nls\.uk|openfreemap/.test(u)) { try { const r = await fetch(u); return route.fulfill({ status: r.status, headers: { "content-type": r.headers.get("content-type") || "", "access-control-allow-origin": "*" }, body: Buffer.from(await r.arrayBuffer()) }); } catch { return route.abort(); } }
    if (u === "https://tiles.openfreemap.org/styles/positron") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(BLANK) });
    if (old) return route.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: TILE });
    return route.abort();
  });
  await page.goto("http://localhost:8000/report.html"); await page.waitForFunction(() => window.__report?.ready, null, { timeout: 60000 });
  await page.evaluate((project) => new Promise((res, rej) => { const rq = indexedDB.open("tobler", 1); rq.onupgradeneeded = () => rq.result.createObjectStore("projects", { keyPath: "id" });
    rq.onsuccess = () => { const t = rq.result.transaction("projects", "readwrite"); t.objectStore("projects").put(project); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); }; rq.onerror = () => rej(rq.error); }), { id: pid, name: "desk", places: [], runs: [record] });
  for (const shape of ["today", "new"]) {
    const tag = `${name} ${label} ${shape}`, before = tiles;
    await page.goto("about:blank"); await page.goto(`http://localhost:8000/report.html?u=metric&p=${pid}${shape === "new" ? "&shape=new" : ""}#${code}`);
    await page.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 });
    const got = await page.evaluate((vw) => ({ state: { ...window.__report, maps: null }, error: document.querySelector("main .error")?.textContent || null, wide: document.documentElement.scrollWidth > vw + 1 || innerWidth > vw + 1,
      over: [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > vw + 1).slice(0, 3).map((e) => `${e.tagName}.${e.className}`), switch: document.querySelector(".shape-switch a")?.textContent,
      old: [...document.querySelectorAll(".oldmap")].map((f) => ({ title: f.querySelector("h3").textContent, cap: f.querySelector("figcaption").textContent, image: !!f.querySelector("svg image") })), text: document.querySelector("main").innerText }), viewport.width);
    check(!got.error && !got.state.error && !errors.length, `${tag}: draws (${got.error || got.state.error || errors[0] || `${got.state.engine}, basemaps ${got.state.basemaps}`})`);
    check(!got.wide, `${tag}: no wider than the screen${got.wide ? ` (${got.over.join(", ")})` : ""}`);
    check((shape === "new" ? /today/ : /new report/).test(got.switch || ""), `${tag}: offers the other shape`);
    if (shape === "new") {
      check(editions == null || got.state.editions.length === editions, `${tag}: every edition read is listed (${got.state.editions.map((e) => `${e.years}${e.picture ? "" : ", no picture"}`).join("; ")})`);
      check(got.old.every((m) => m.image && m.cap.includes(NLS_CREDIT) && /\d{4}/.test(m.title)), `${tag}: each picture has its map, years and credit (${got.old.length})`);
      if (/made-up/.test(name)) check(!/The permit doesn't say anything leaked/.test(got.text), `${tag}: the AI review's doubt is kept in the record, not shown`);
      check(!/undefined|\bnull\b|NaN|\bF-\d\d|\brun R\d|\bflags?\b/.test(got.text.split("Method")[0]), `${tag}: no tool talk or empty values (${got.text.split("Method")[0].match(/.{0,30}(undefined|\bnull\b|NaN|\bF-\d\d|\brun R\d|\bflags?\b).{0,20}/)?.[0] || "clean"})`);
      // Rob's print, 23 Dec: every mapped linkage's number is on a map, and nothing is drawn over a number on an old map.
      // Rob's prints, 23 Dec: every place a linkage names has a letter of its own, on a map and beside its linkage; nothing is drawn over one.
      const marks = await page.evaluate(() => ({ list: [...document.querySelectorAll(".linkages .places .num")].map((x) => x.textContent), rows: [...document.querySelectorAll(".sheet.today + .places .place")].map((x) => x.textContent), plans: window.__report.plans || [],
        covered: [...document.querySelectorAll(".oldmap svg, .closeup svg")].flatMap((g) => { const all = [...g.querySelectorAll("*")], last = all.findLastIndex((e) => e.matches("circle.found")); return all.filter((e, i) => e.matches("rect.badge") && i < last); }).length }));
      const drawn = new Set(marks.plans.flatMap((p) => p.labels).map((t) => t.split("  ")[0])), want = [...new Set(marks.list)];
      check(want.every((n) => drawn.has(n) || marks.rows.some((t) => t.startsWith(n) && /no room/.test(t))) && marks.rows.length === want.length, `${tag}: every place a linkage names is lettered on a map and in its key (${want.join(", ") || "none"})`);
      const back = await page.evaluate(() => ({ dts: [...document.querySelectorAll(".sources .attrib-lines dt")].map((x) => x.textContent), heads: document.querySelectorAll(".sources h3").length, bullets: document.querySelectorAll(".sources li").length }));
      check(back.dts.length > 0 && new Set(back.dts).size === back.dts.length && !back.heads && !back.bullets, `${tag}: sources, licences and attribution are one list, each publisher once (${back.dts.length})`);
      check(marks.covered === 0, `${tag}: no ring is drawn over a number`);
      const sh = await page.evaluate(() => ({ line: document.querySelector(".sheetline")?.textContent, rows: [...document.querySelectorAll(".mapsheets tbody tr")].map((r) => r.innerText.replace(/\s+/g, " ")), under: [...document.querySelectorAll(".oldmap .sheetlinks a")].map((a) => a.href) }));
      if (/made-up/.test(name)) {
        check(sh.line === "The library lists 4 map sheets over this site. 1 was read, for every kind of past use. 1 more may have been: only part of this area was read on its edition. 2 haven't been read. The full list is in the back pages.", `${tag}: says how many sheets there are and how many were read (${sh.line})`);
        check(sh.rows.length === 4 && /in copyright/.test(sh.rows.at(-1)), `${tag}: the back pages list every sheet (${sh.rows.length} rows)`);
        check(sh.under.join() === "https://maps.nls.uk/view/1,https://maps.nls.uk/view/3", `${tag}: each picture links to its own sheet`);
      } else console.log(`     ${sh.line}\n     links: ${sh.under.join(", ")}`);
    } else check(tiles === before, `${tag}: today's report asks for no old maps`);
    await page.screenshot({ path: `${OUT}/${name}-${label}-${shape}.png`, fullPage: true });
    if (label === "desktop") {
      await page.pdf({ path: `${OUT}/${name}-${shape}.pdf`, preferCSSPageSize: true, printBackground: true });
      const pdf = readFileSync(`${OUT}/${name}-${shape}.pdf`); console.log(`     ${tag} PDF: ${(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length} pages, ${Math.round(pdf.length / 1024)} KB`);
    }
  }
  // Safari's print route (safariMargins in js/reportpage.js), forced here: this proves the page's margins, not Safari itself.
  if (label === "desktop") {
    const sp = await ctx.newPage(); await sp.addInitScript(() => { const was = CSS.supports.bind(CSS); CSS.supports = (...a) => (a[1] === "-apple-system-body" ? true : was(...a)); });
    await sp.route(/^https:\/\//, (route) => route.abort());
    await sp.goto(`http://localhost:8000/report.html?u=metric&p=${pid}&shape=new#${code}`); await sp.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 });
    check(await sp.evaluate(() => !!document.getElementById("safari-print")), `${name} ${label}: Safari's page margins are set when the browser is Safari`);
    await sp.pdf({ path: `${OUT}/${name}-safari.pdf`, preferCSSPageSize: true, printBackground: true }); await sp.close();
  }
  // The same report from the link alone, as someone it was shared with sees it: the same marks on the old maps.
  { const count = () => page.evaluate(() => document.querySelectorAll("circle.found").length), open = async (q) => { await page.goto("about:blank"); await page.goto(`http://localhost:8000/report.html?u=metric${q}&shape=new#${code}`); await page.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 }); return count(); };
    const own = await open(`&p=${pid}`), shared = await open("");
    check(own === shared, `${name} ${label}: a shared link rings the same past uses (${shared} of ${own})`); }
  // Off (asktobler.com): the same page asks for no map picture and links to the maps instead.
  // Not in the bundled build, where config.js is already inside the page's bundle and can't be swapped.
  if (process.env.TOBLER_DIST) { console.log(`SKIP ${name} ${label}: switched off (tested unbundled)`); await ctx.close(); continue; }
  // The library's index down: not checked, and the rest of the report stands.
  { indexUp = false; await page.goto("about:blank"); await page.goto(`http://localhost:8000/report.html?u=metric&p=${pid}&shape=new#${code}`); await page.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 }); indexUp = true;
    const d = await page.evaluate(() => ({ line: document.querySelector(".sheetline")?.textContent, rows: document.querySelectorAll(".mapsheets").length, maps: document.querySelectorAll(".oldmap svg image").length, links: document.querySelectorAll(".sheetlinks").length }));
    check(/wasn't checked/.test(d.line) && !d.rows && !d.links && d.maps > 0, `${name} ${label}: the index down reads not checked, the pictures stay (${d.line})`); }
  const mark = tiles, askedBefore = indexAsked;
  await page.route("**/js/config.js*", async (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: readFileSync(new URL("../js/config.js", import.meta.url), "utf8").replace('OLD_MAP_PICTURES = "preview"', 'OLD_MAP_PICTURES = "off"') }));
  await page.goto("about:blank"); await page.goto(`http://localhost:8000/report.html?u=metric&p=${pid}&shape=new#${code}`); await page.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 });
  const off = await page.evaluate(() => ({ figs: document.querySelectorAll(".oldmap").length, links: document.querySelectorAll(".edition a").length }));
  check(off.figs === 0 && tiles === mark && indexAsked === askedBefore, `${name} ${label}: switched off, no picture is drawn and none is asked for (${off.links} links instead)`);
  await ctx.close();
}
await browser.close();
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exitCode = results.every(Boolean) ? 0 : 1;
