// The first briefing, faster (3 Dec): the workspace fetches the voice model ahead; the report and briefing pages are
// made cross-origin isolated (by tobler-web's headers since 5 Dec; coi-sw.js before) so the voice runs on several threads; the button, the briefing page and the
// tab's title say about how long is left and that nothing is lost by leaving.
//
// This serves the repo itself over HTTP on localhost (not through route-local), with tobler-web's own headers from
// web/_headers (scripts/web-headers.mjs), so the pages are isolated as live, and the voice's stand-in on another port, as scripts/browser-voice.mjs does (build the stand-in as its
// last comment says). Outside https addresses are faked or refused.
// Run: node scripts/browser-voice-speed.mjs [stand-in folder] [chrome path]
import { chromium } from "playwright-core";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { extname } from "node:path";
import { encodeRun, slimRun } from "../js/share.js";
import { headersFor } from "./web-headers.mjs";

const STANDIN = process.argv.find((a, i) => i >= 2 && !a.endsWith("chrome")) || "/tmp/voice-standin";
const CHROME = process.argv.find((a, i) => i >= 2 && a.endsWith("chrome")) || "/usr/bin/google-chrome";
if (!existsSync(`${STANDIN}/manifest.json`)) { console.log(`SKIP: no voice stand-in at ${STANDIN} (see the end of scripts/browser-voice.mjs)`); process.exit(2); }
const ROOT = new URL("..", import.meta.url).pathname;
const OUT = "/tmp/tobler-voice-speed"; mkdirSync(OUT, { recursive: true });
const VOICE = 8123, SITE = 8124, served = [], HANG = { on: false };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".md": "text/markdown" };
const voiceServer = createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname.replace(/^\//, "");
  served.push(path);
  const head = { "access-control-allow-origin": "*", "content-type": path.endsWith(".json") ? "application/json" : "application/octet-stream" };
  if (!existsSync(`${STANDIN}/${path}`)) { res.writeHead(404, head); return res.end(); }
  const body = readFileSync(`${STANDIN}/${path}`);
  res.writeHead(200, { ...head, "content-length": body.length }); res.end(body);
});
// The site, exactly as it ships, except js/config.js points the voice at the stand-in.
const siteServer = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let p = decodeURIComponent(url.pathname); if (p.endsWith("/")) p += "index.html";
  // tobler-web's headers for the address asked for; ?isolate=0 leaves them off (this check's own switch, for part 3).
  const headers = url.searchParams.get("isolate") === "0" ? {} : headersFor(p);
  if (/^\/(report|video|sheet|series)$/.test(p)) p += ".html"; // as asktobler.com serves them, without ".html"
  if (!existsSync(ROOT + p.slice(1))) { res.writeHead(404); return res.end(); }
  let body = readFileSync(ROOT + p.slice(1));
  if (p === "/js/config.js") body = Buffer.from(String(body).replace(/voiceBase: [`"][^`"]*[`"]/, `voiceBase: "http://localhost:${VOICE}/"`).replace("prefetchVoice: true,", `prefetchVoice: true, voiceStartSeconds: ${HANG.on ? 8 : 60},`).replace(/proxyUrl: [^,]*,/, `proxyUrl: "http://localhost:${WORKER}",`));
  // HANG.on: a threaded start that never answers, as Safari's did on Rob's Mac (3 Dec night).
  if (p === "/js/voiceworker.js" && HANG.on) body = Buffer.from(String(body).replace('postMessage({ type: "downloaded" });', 'postMessage({ type: "downloaded" }); if (m.threads > 1) return;'));
  res.writeHead(200, { ...headers, "content-type": TYPES[extname(p)] || "application/octet-stream", "cache-control": "no-store" }); res.end(body);
});
// Tobler's Worker, as a local stand-in that's simply unavailable. Playwright's WebKit doesn't route requests from a
// page a service worker controls, so the real Worker answered them and refused this origin with a 403 (enhancements
// 21, 4 Dec): the check's own environment, not the page. Pointing the page here keeps both browsers off the network.
const WORKER = 8125;
const workerServer = createServer((req, res) => { res.writeHead(req.method === "OPTIONS" ? 204 : 503, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, OPTIONS" }); res.end(); });
await new Promise((ok) => workerServer.listen(WORKER, ok));
await new Promise((ok) => voiceServer.listen(VOICE, ok));
await new Promise((ok) => siteServer.listen(SITE, ok));
const SITEURL = `http://localhost:${SITE}`;

const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }] };
const SLUG = "bloco-6";
const record = JSON.parse(readFileSync(`${ROOT}test/fixtures/runs/${SLUG}.json`, "utf8"));
const code = await encodeRun(slimRun(record));
const reportUrl = (q = "") => `${SITEURL}/report.html?u=metric${q}#${code}`;
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests"] });

async function context({ phone = false, hidden = false } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1400, height: 900 } });
  const errors = [], outside = [];
  await ctx.route(/^https:\/\//, (route) => {
    const u = route.request().url();
    if (u === "https://tiles.openfreemap.org/styles/positron") return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(BLANK) });
    outside.push(u); return route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "" });
  });
  // The tab "in the background": what document.hidden says, for the title test.
  if (hidden) await ctx.addInitScript(() => Object.defineProperty(document, "hidden", { get: () => true }));
  // This check times the 3 Dec automatic path (prefetch, voicing behind the report), kept behind CONFIG.voiceByChoice
  // since 4 Dec; scripts/browser-voice.mjs checks the default, by choice.
  await ctx.addInitScript(() => { try { localStorage.setItem("tobler.voice-auto", "1"); } catch { /* opaque origin */ } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); if (/Cross-Origin-Embedder-Policy|ERR_BLOCKED_BY_RESPONSE/i.test(m.text())) errors.push(m.text()); });
  page.on("requestfailed", (r) => { if (/BLOCKED_BY_RESPONSE/.test(r.failure()?.errorText || "")) errors.push(`blocked: ${r.url()}`); });
  return { ctx, page, errors, outside };
}
const modelFetches = () => served.filter((x) => /model_quantized/.test(x)).length;
// Voice the report's briefing from nothing stored (clips cleared, model cached) and time it.
async function voiceReport(page, q = "") {
  await page.goto(reportUrl(q));
  await page.waitForFunction(() => window.__report?.ready, null, { timeout: 120000 });
  const notes = new Set(), titles = new Set();
  const t0 = Date.now();
  for (let i = 0; i < 900; i++) {
    const n = await page.evaluate(() => ({ note: document.querySelector('#views [data-view="briefing"] .voice-note')?.textContent || "", tip: document.querySelector('#views [data-view="briefing"]')?.title, title: document.title, done: window.__report.voice, err: window.__report.voiceError }));
    if (n.note) notes.add(`${n.note} | ${n.tip}`);
    titles.add(n.title);
    if (n.done || n.err) return { ...n, notes: [...notes], titles: [...titles], secs: (Date.now() - t0) / 1000, iso: await page.evaluate(() => ({ coi: crossOriginIsolated })) };
    await page.waitForTimeout(500);
  }
  return { err: "timed out", notes: [...notes], titles: [...titles] };
}
const clearClips = (page) => page.evaluate(() => new Promise((ok) => { const r = indexedDB.deleteDatabase("tobler-voice"); r.onsuccess = r.onerror = r.onblocked = () => ok(); }));

// 1. The workspace fetches the model ahead on a desktop, and not again once it's cached.
const desk = await context();
{
  const { page, errors } = desk;
  const before = modelFetches();
  await page.goto(`${SITEURL}/index.html?prefetchAfter=1500`);
  await page.waitForFunction(() => window.__voicePrefetch?.state === "done", null, { timeout: 240000 });
  const r = await page.evaluate(() => window.__voicePrefetch);
  const inCache = await page.evaluate(() => caches.open("tobler-voice").then((c) => c.keys()).then((k) => k.map((x) => x.url.split("/").slice(-2).join("/"))));
  check(r.fetched && modelFetches() === before + 1 && inCache.some((x) => /model_quantized/.test(x)) && inCache.length >= 4, `workspace: the voice model was fetched ahead and kept (${JSON.stringify(r)}; cache: ${inCache.join(", ")})`);
  // Since 18 Dec the workspace is isolated too (COEP credentialless, web/_headers), so the Briefing tab's voice gets threads.
  check(await page.evaluate(() => crossOriginIsolated), "workspace: the workspace is cross-origin isolated (credentialless), so the briefing in its tab can use threads");
  await page.goto(`${SITEURL}/index.html?prefetchAfter=500`);
  await page.waitForFunction(() => window.__voicePrefetch?.state === "done", null, { timeout: 60000 });
  const r2 = await page.evaluate(() => window.__voicePrefetch);
  // What the cache holds on the second visit, and the storage the browser allows (enhancements 20: WebKit refetched).
  const seen2 = await page.evaluate(async () => ({ keys: await caches.open("tobler-voice").then((c) => c.keys()).then((k) => k.length), hit: await caches.open("tobler-voice").then((c) => c.keys()).then(async (k) => { const m = k.find((x) => /model_quantized/.test(x.url)); if (!m) return "no key"; const a = await caches.open("tobler-voice").then((c) => c.match(m)); const b = await caches.open("tobler-voice").then((c) => c.match(m.url)); return `by request ${!!a}, by url ${!!b}${a ? `, ${(await a.blob()).size} bytes` : ""}`; }),
    est: await navigator.storage?.estimate?.().then((e) => `${Math.round(e.usage / 1e6)} of ${Math.round(e.quota / 1e6)} MB`).catch(() => "no estimate") }));
  check(r2.skipped === "already cached" && modelFetches() === before + 1, `workspace: a second visit doesn't fetch it again (${JSON.stringify(r2)}; first visit ${JSON.stringify({ cacheError: r.cacheError, storage: r.storage })}; cache now ${JSON.stringify(seen2)})`);
  check(!errors.length, `workspace: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
}

// 2. The report page: isolated by headers with no reload, several threads, the time left on the button, no model download
//    (it's cached from the workspace), the map still drawn, nothing blocked by the new headers.
let threaded;
{
  const { page, errors } = desk;
  const before = modelFetches();
  let loads = 0; page.on("load", () => loads++);
  threaded = await voiceReport(page);
  const st = threaded.done?.status || {};
  check(threaded.iso?.coi && loads === 1, `report: cross-origin isolated by headers, with no reload (${loads} loads)`);
  check(!(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))), "report: no service worker registered (coi-sw.js retired, 5 Dec)");
  check(!!threaded.done && st.threads > 1, `report: voiced on ${st.threads} threads (${threaded.done?.sentences} sentences in ${Math.round(threaded.secs)} s, ${st.speed?.toFixed(2)}× real time)`);
  check(modelFetches() === before, "report: the model came from the cache the workspace filled");
  const eta = threaded.notes.find((x) => /min\b|under a minute/.test(x));
  check(!!eta && threaded.notes.some((x) => /^voice ready/.test(x)) && threaded.notes.some((x) => /close this tab and it carries on/.test(x)), `report: the button gives the time left and says progress is kept ("${(eta || threaded.notes[1] || "").slice(0, 140)}")`);
  const map = await page.evaluate(() => ({ live: window.__report.maps?.length || 0, drawn: [...document.querySelectorAll("#report figure svg path, #report figure canvas, #report figure img")].length }));
  check(map.drawn > 0, `report: the maps still draw on the isolated page (${map.drawn} map parts, ${map.live} live maps)`);
  check(!errors.length, `report: no page errors and nothing blocked by the headers${errors.length ? ` (${errors[0]})` : ""}`);
  await page.screenshot({ path: `${OUT}/report-isolated.png` });
  // The briefing page, opened from the report: isolated too, plays at once from the stored clips.
  await page.click('#views [data-view="briefing"]');
  await page.waitForURL(/video\.html/);
  await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
  const v = await page.evaluate(() => ({ coi: crossOriginIsolated, text: document.getElementById("voice-state")?.textContent, clips: window.__video.voice.clips(), n: window.__video.voice.sentences() }));
  check(v.coi && v.clips === v.n && /Voice ready/.test(v.text), `video: isolated, and every sentence already voiced ("${v.text}")`);
  check(!errors.length, `video: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  // The address as asktobler.com shows it, without ".html" (Rob's Chrome, 3 Dec night: no threads there).
  await page.goto(`${SITEURL}/video?u=metric#${code}`);
  await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
  check(await page.evaluate(() => crossOriginIsolated), "video without .html: isolated too");
}

// 3. The same briefing on one thread (?isolate=0: served without the headers, as GitHub Pages does), for the comparison; the tab in the background,
//    so its title says how far it has got and then "✓ Briefing ready".
{
  const { ctx, page, errors } = await context({ hidden: true });
  await page.goto(`${SITEURL}/index.html?prefetchAfter=300`);
  await page.waitForFunction(() => window.__voicePrefetch?.state === "done", null, { timeout: 240000 });
  await clearClips(page);
  const one = await voiceReport(page, "&isolate=0");
  const st = one.done?.status || {};
  check(!one.iso?.coi && st.threads === 1, `one thread (?isolate=0): ${one.done?.sentences} sentences in ${Math.round(one.secs)} s, ${st.speed?.toFixed(2)}× real time`);
  const speedup = (one.done?.status.speed || 0) / (threaded.done?.status.speed || 1);
  console.log(`  speed-up from threads on this ${(await page.evaluate(() => navigator.hardwareConcurrency))}-core machine: ${speedup.toFixed(2)}×`);
  check(speedup > 1.2, `threads are faster than one thread here (${speedup.toFixed(2)}×)`);
  check(one.titles.some((x) => /^Voicing \d+% · /.test(x)) && one.titles.some((x) => /^✓ Briefing ready · /.test(x)), `tab title in the background: progress, then ready (${one.titles.filter((x) => /Voicing|✓/.test(x)).slice(-2).join(" / ")})`);
  check(!errors.length, `one thread: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  await ctx.close();
}

// 4. A threaded start that hangs (Safari, 3 Dec night): after the watchdog, it starts again on one thread and voices.
{
  HANG.on = true;
  const { ctx, page, errors } = await context();
  await page.goto(`${SITEURL}/index.html?prefetchAfter=300`);
  await page.waitForFunction(() => window.__voicePrefetch?.state === "done", null, { timeout: 240000 });
  const r = await voiceReport(page);
  const st = r.done?.status || {};
  check(r.iso?.coi && !!r.done && st.threads === 1, `hung threads: the watchdog restarted it on one thread and it voiced (${r.err || `${r.done.sentences} sentences in ${Math.round(r.secs)} s, ${st.threads} thread`})`);
  check(!errors.length, `hung threads: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  HANG.on = false;
  await ctx.close();
}

// 5. A phone doesn't prefetch: nothing heavy before it's asked.
{
  const { ctx, page, errors } = await context({ phone: true });
  const before = modelFetches();
  await page.goto(`${SITEURL}/index.html?prefetchAfter=300`);
  await page.waitForFunction(() => window.__voicePrefetch?.state === "done", null, { timeout: 60000 });
  const r = await page.evaluate(() => window.__voicePrefetch);
  check(r.skipped === "phone" && modelFetches() === before, `phone: no prefetch (${JSON.stringify(r)})`);
  check(!errors.length, `phone: no page errors${errors.length ? ` (${errors[0]})` : ""}`);
  await page.screenshot({ path: `${OUT}/phone-workspace.png` });
  await ctx.close();
}

await desk.ctx.close();
await browser.close();
voiceServer.close(); siteServer.close(); workerServer.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
