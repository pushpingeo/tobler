// The outputs on real runs (test/fixtures/runs/, from Rob's own runs; scripts/build-run-fixtures.mjs). Each run is
// stored in this browser as Tobler keeps it, then the report, the map series and the data pack are opened from it,
// desktop and phone. It checks they draw without errors, page 1 prints on one A4 page, nothing is wider than the
// screen, and every map sheet draws. Screenshots and PDFs go to /tmp/tobler-fixtures for Claude to look at before Rob.
// The basemap is blank (a white style, no tiles) and the atlas is unreachable, so this proves layout on real
// geometry, not how the positron basemap looks or what the atlas returns.
// Run: node --import ./scripts/route-local.mjs scripts/browser-fixtures.mjs [only-slug] [chrome path]
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { encodeRun, slimRun } from "../js/share.js";
import { offline } from "../test/epsg-offline.mjs";
import { loadSnapshot } from "../js/epsgsnapshot.js";
const CS_EN_M = (await loadSnapshot()).records["CoordRefSystem/27700"].CoordSys;
import { axisUnitsOf } from "../js/presentation.js";

const ONLY = process.argv[2] && !process.argv[2].startsWith("/") ? process.argv[2] : null;
const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname;
const OUT = "/tmp/tobler-fixtures"; mkdirSync(OUT, { recursive: true });
const runs = JSON.parse(readFileSync(ROOT + "test/fixtures/runs/index.json", "utf8")).filter((r) => !ONLY || r.slug === ONLY);
const epsg = offline();
const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#ffffff" } }] };
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const run of runs) {
  const stored = JSON.parse(readFileSync(ROOT + `test/fixtures/runs/${run.slug}.json`, "utf8"));
  // The fixtures were made on 30 Nov, before runs recorded their grid's units (invariant 11, 3 Dec), and outputs
  // refuse a run without them. So each is given its units as a run made today records them: from the registry's
  // coordinate system for British National Grid (the stand-in's record, "UoM: m."), metres by definition for UTM,
  // as js/presentation.js does. The files on disk stay as they were made (4 Dec).
  const pc = stored.tobler_run.presentation_crs;
  const units = pc?.code === 27700 ? axisUnitsOf(CS_EN_M.Name) : /^32[67]\d\d$/.test(String(pc?.code)) ? "metre" : null;
  const record = units && pc && !pc.axis_units ? { ...stored, tobler_run: { ...stored.tobler_run, presentation_crs: { ...pc, axis_units: units } } } : stored;
  const code = await encodeRun(slimRun(record));
  const pid = `p-fixture-${run.slug}`;
  for (const [label, viewport, touch] of [["desktop", { width: 1400, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
    const tag = `${run.slug} ${label}`;
    const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 3 : 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/^https:\/\//, async (route) => {
      const u = new URL(route.request().url());
      if (u.href === "https://tiles.openfreemap.org/styles/positron") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(BLANK) });
      if (u.href.endsWith("/epsg")) {
        try { return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(await epsg(JSON.parse(route.request().postData()))) }); }
        catch (e) { return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: e.message }) }); }
      }
      return route.abort();
    });
    await page.goto("http://localhost:8000/report.html");
    await page.waitForFunction(() => window.__report && window.__report.ready, null, { timeout: 60000 });
    await page.evaluate((project) => new Promise((res, rej) => { const rq = indexedDB.open("tobler", 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore("projects", { keyPath: "id" });
      rq.onsuccess = () => { const t = rq.result.transaction("projects", "readwrite"); t.objectStore("projects").put(project); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); };
      rq.onerror = () => rej(rq.error); }), { id: pid, name: run.name, places: [], runs: [record] });

    // The report, opened from the run.
    const t0 = Date.now();
    await page.goto(`http://localhost:8000/report.html?u=metric&p=${pid}#${code}`);
    await page.waitForFunction(() => window.__report?.ready, null, { timeout: 300000 });
    // Against the screen's own width: on a phone a page that's too wide zooms out, so innerWidth grows with it.
    const rep = await page.evaluate((vw) => ({ error: window.__report.error || document.querySelector("main .error")?.textContent || null, full: window.__report.full, engine: window.__report.engine,
      maps: document.querySelectorAll(".rmap svg").length, h2: [...document.querySelectorAll("main h2")].map((h) => h.textContent.trim()),
      wide: document.documentElement.scrollWidth > vw + 1 || window.innerWidth > vw + 1,
      overflow: [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > vw + 1 && [...e.children].every((c) => c.getBoundingClientRect().right <= vw + 1)).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${e.className}`) }), viewport.width);
    check(!rep.error && rep.full === true && (rep.maps > 0 || run.kind !== "ntr-screen"), `${tag}: the report draws from the whole run (${rep.error || `${rep.engine}; ${rep.maps} maps; ${((Date.now() - t0) / 1000).toFixed(0)} s`})`);
    check(!rep.wide, `${tag}: the report isn't wider than the screen${rep.wide ? ` (${rep.overflow.join(", ")})` : ""}`);
    await page.screenshot({ path: `${OUT}/${run.slug}-report-${label}.png`, fullPage: true });
    if (label === "desktop") {
      results.push(`     headings: ${rep.h2.join(" | ")}`);
      if (run.kind === "ntr-screen") {
        await page.emulateMedia({ media: "print" });
        await page.setViewportSize({ width: Math.round(182 / 25.4 * 96), height: 1100 });
        // Page 1 (Rob, 4 Dec): the masthead, headline and map must fit one A4 page; the summary follows them and may
        // run over ("if it spills to two pages, we live with it"), so its length is reported, not failed.
        const p1 = await page.evaluate(() => { const e = document.querySelector(".page-one"); if (!e) return null; const top = e.getBoundingClientRect().top, mm = (y) => (y - top) / 96 * 25.4;
          const sum = e.querySelector(".summary"); return { head: mm(e.querySelector("figure").getBoundingClientRect().bottom), all: mm(e.getBoundingClientRect().bottom), summary: !!sum }; });
        await page.emulateMedia({ media: null }); await page.setViewportSize(viewport);
        check(p1 != null && p1.head <= 267, `${tag}: page 1's masthead, headline and map print on one A4 page (${p1 == null ? "no page 1" : `${p1.head.toFixed(0)} mm of 267`})`);
        console.log(`     page 1 with the summary: ${p1 ? `${p1.all.toFixed(0)} mm of 267${p1.all > 267 ? " (the summary runs onto page 2; accepted)" : ""}` : "none"}`);
      }
      await page.pdf({ path: `${OUT}/${run.slug}-report.pdf`, preferCSSPageSize: true, printBackground: true });
      const pdf = readFileSync(`${OUT}/${run.slug}-report.pdf`);
      results.push(`     report PDF: ${(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length} pages, ${Math.round(pdf.length / 1024)} KB`);
      // The data pack, from the whole run.
      await page.click("#data"); await page.waitForSelector("#pack[open]", { timeout: 5000 });
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.click("#pack-go")]);
      const { unzipSync } = await import("fflate");
      const files = Object.keys(unzipSync(new Uint8Array(readFileSync(await dl.path())))).map((n) => n.split("/").pop()).sort();
      const pk = await page.evaluate(() => ({ pack: window.__report.pack, err: window.__report.packError || null }));
      check(!pk.err && pk.pack?.partial === false && files.some((n) => n.endsWith(".gpkg")) && files.includes("run.json"),
        `${tag}: the data pack builds from the whole run (${pk.err || `${files.join(", ")}; ${pk.pack?.copied} copied, ${pk.pack?.notCopied} links only`})`);
      await page.keyboard.press("Escape");
    }

    // The map series, for screening runs.
    if (run.kind === "ntr-screen") {
      const t1 = Date.now();
      await page.goto(`http://localhost:8000/series.html?u=metric&p=${pid}#${code}`);
      await page.waitForFunction(() => window.__series?.ready, null, { timeout: 400000 });
      const ser = await page.evaluate((vw) => ({ error: window.__series.error || null, full: window.__series.full, sheets: window.__series.sheets,
        svgs: document.querySelectorAll("#sheets .page svg").length, wide: document.documentElement.scrollWidth > vw + 1 || window.innerWidth > vw + 1 }), viewport.width);
      check(!ser.error && ser.full === true && ser.svgs === ser.sheets.length && ser.sheets.length >= 2 && ser.sheets.every((s) => s.basemap === "drawn") && !ser.wide,
        `${tag}: the map series draws ${ser.sheets.length} sheets (${ser.error || ser.sheets.map((s) => `${s.topic || s.kind} 1:${s.scale}${s.basemap === "drawn" ? "" : ` [${s.basemap}]`}`).join(", ")}; ${((Date.now() - t1) / 1000).toFixed(0)} s${ser.wide ? "; wider than the screen" : ""})`);
      await page.screenshot({ path: `${OUT}/${run.slug}-series-${label}.png`, fullPage: label === "phone" });
      if (label === "desktop") await page.pdf({ path: `${OUT}/${run.slug}-series.pdf`, preferCSSPageSize: true, printBackground: true });
    }
    check(errors.length === 0, `${tag}: no page errors${errors.length ? ` (${errors.slice(0, 3).join("; ")})` : ""}`);
    await ctx.close();
  }
}
await browser.close();
console.log(`\n${results.filter((r) => r.startsWith("FAIL")).length} failed of ${results.filter((r) => /^(PASS|FAIL)/.test(r)).length}. Screenshots and PDFs in ${OUT}`);
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
