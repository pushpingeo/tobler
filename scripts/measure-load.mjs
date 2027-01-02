// What a phone downloads, and when, on a cold load of the workspace (H16, 15 Dec). Real server, real network, real
// model: it measures the page as served, not a scripted one. Each pass is a fresh browser profile (no cache).
//   node scripts/measure-load.mjs [base, default https://beta.asktobler.com] [--place="Linlithgow Palace"]
//        [--profile=4g|none|both] [--no-ask] [--json=out.json] [chrome path]
// Profiles: "4g" is Lighthouse's mobile setting (150 ms round trip, 1.6 Mbps down, 750 kbps up, CPU 4x slower);
// "none" is this workspace's own link, unthrottled. The phone is 390x844 at 3x, touch, a mobile user agent.
// Marks: first byte, DOMContentLoaded, load, page ready (window.__ws exists), map drawn (the map's first "idle"),
// and, unless --no-ask, the first answer to a typed place: the analyst finds and makes it (one real conversation
// on that host's API, counted against this machine's limits), then the reply is written. Bytes are what crossed the
// wire (encoded), by kind and by phase, with the biggest files named.
// Requests are counted from Playwright's context events, which include the map's web worker (U16, 19 Dec): MapLibre
// fetches tiles, label fonts (glyphs) and sprites from a worker, which the page's CDP session never saw, so before
// 19 Dec the basemap's tiles were missing from every count. The throttling set on the page's CDP session does reach
// the worker's requests (checked 19 Dec: two zoom-3 tiles, 1.07 MB, took 6.5 s at 1.6 Mbps).
//   --device=phone|desktop (default phone; desktop is 1440x900 at 1x, no touch)
//   --basemap=versatiles opens the page with ?basemap=versatiles (the workspace's switch, U18)
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=").slice(1).join("=") ?? d;
const BASE = (process.argv.slice(2).find((a) => /^https?:/.test(a)) || "https://beta.asktobler.com").replace(/\/$/, "");
const CHROME = process.argv.slice(2).find((a) => a.startsWith("/")) || "/usr/bin/google-chrome";
const PLACE = arg("place", "Linlithgow Palace");
const ASK = !process.argv.includes("--no-ask");
const PROFILES = { "4g": { latency: 150, down: 1.6e6 / 8, up: 750e3 / 8, cpu: 4 }, none: null };
const which = arg("profile", "both");
const runs = which === "both" ? ["none", "4g"] : [which];
const DEVICE = arg("device", "phone");
const BASEMAP = arg("basemap", "");
const PATH = "/?app=1" + (BASEMAP ? `&basemap=${encodeURIComponent(BASEMAP)}` : "");

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const out = [];
for (const name of runs) out.push(await pass(name, PROFILES[name]));
await browser.close();
if (arg("json")) writeFileSync(arg("json"), JSON.stringify({ base: BASE, path: PATH, device: DEVICE, place: PLACE, at: new Date().toISOString(), passes: out }, null, 2));

async function pass(name, prof) {
  const ctx = await browser.newContext(DEVICE === "desktop" ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }
    : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
  // Its conversation isn't a person's: keep it out of the session logs, so the digest doesn't count it (F115).
  await ctx.addInitScript(() => { try { localStorage.setItem("tobler.shareSessions", "no"); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
  if (prof) {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: prof.latency, downloadThroughput: prof.down, uploadThroughput: prof.up });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu });
  }
  // Every request the context makes, the map's worker included (see the top). Bytes are the encoded body plus
  // headers, as they crossed the wire.
  const reqs = [], meta = new WeakMap();
  let phase = "load";
  const t0 = Date.now();
  ctx.on("request", (r) => { const m = { url: r.url(), phase, start: Date.now() - t0 }; meta.set(r, m); reqs.push(m); });
  ctx.on("requestfinished", async (r) => {
    const m = meta.get(r); if (!m) return;
    m.end = Date.now() - t0;
    const s = await r.sizes().catch(() => null);
    m.bytes = s ? s.responseBodySize + s.responseHeadersSize : 0;
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const marks = {};
  await page.goto(BASE + PATH, { waitUntil: "load", timeout: 300000 });
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { ttfb: n.responseStart, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd }; });
  Object.assign(marks, { ttfb_ms: Math.round(nav.ttfb), dcl_ms: Math.round(nav.dcl), load_ms: Math.round(nav.load) });
  await page.waitForFunction(() => window.__ws?.map, null, { timeout: 300000 });
  marks.ready_ms = await page.evaluate(() => Math.round(performance.now()));
  // The map's first "idle": style, fonts and the first view's tiles drawn.
  marks.map_ms = await page.evaluate(() => new Promise((ok) => {
    const m = window.__ws.map;
    const done = () => ok(Math.round(performance.now()));
    if (m.loaded() && m.areTilesLoaded()) done(); else m.once("idle", done);
  }));
  await page.waitForTimeout(1500);
  const loadEnd = Date.now() - t0;

  if (ASK) {
    phase = "first place";
    const t1 = await page.evaluate(() => performance.now());
    await page.fill("#say", PLACE);
    await page.press("#say", "Enter");
    await page.waitForFunction(() => document.querySelector("#ask.busy"), null, { timeout: 30000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector("#ask.busy"), null, { timeout: 300000 });
    const t2 = await page.evaluate(() => performance.now());
    marks.answer_ms = Math.round(t2 - t1);
    marks.answer_text = await page.evaluate(() => [...document.querySelectorAll(".msg.analyst")].at(-1)?.innerText.slice(0, 160) || "");
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `/tmp/measure-${name}.png` });
  }
  await ctx.close();

  await new Promise((ok) => setTimeout(ok, 300)); // the last sizes() answers
  const all = reqs.filter((r) => r.bytes != null);
  // The basemap is split four ways (U16): its tiles (vector .pbf/.mvt under a z/x/y path), its label fonts (glyphs),
  // its icons (sprites) and its style (style and tile metadata). Hosts: OpenFreeMap and VersaTiles.
  const BASEMAP_HOST = /tiles\.openfreemap\.org|tiles\.versatiles\.org/;
  const kind = (r) => BASEMAP_HOST.test(r.url) ? (/\/fonts\/|\/glyphs\//.test(r.url) ? "basemap label fonts"
      : /sprite/.test(r.url) ? "basemap icons" : /\/\d+\/\d+\/\d+(\.pbf|\.mvt)?(\?|$)/.test(r.url) ? "basemap tiles" : "basemap style")
    : /maplibre-gl\.js/.test(r.url) ? "maplibre" : /\/js\/.*\.js/.test(r.url) && r.url.startsWith(BASE) ? "tobler js" : /data\/ref\//.test(r.url) ? "reference json"
    : /\.json/.test(r.url) && r.url.startsWith(BASE) ? "other json (catalogue, skills)" : r.url.startsWith(BASE) ? "other own (html, css, fonts, img)" : "other hosts (API, places)";
  const sum = (rs) => ({ requests: rs.length, kb: Math.round(rs.reduce((s, r) => s + r.bytes, 0) / 1024),
    from_ms: Math.min(...rs.map((r) => r.start)), until_ms: Math.max(...rs.map((r) => r.end)) });
  const by = (rs) => Object.fromEntries([...new Set(rs.map(kind))].sort().map((k) => [k, sum(rs.filter((r) => kind(r) === k))]));
  const load = all.filter((r) => r.phase === "load"), place = all.filter((r) => r.phase !== "load");
  const res = { profile: name, device: DEVICE, basemap: BASEMAP || "default", marks, load: { ...sum(load), by: by(load), until_ms: loadEnd }, first_place: { ...sum(place), by: by(place) },
    biggest: all.sort((a, b) => b.bytes - a.bytes).slice(0, 12).map((r) => `${Math.round(r.bytes / 1024)} KB ${r.phase}: ${r.url.replace(BASE, "").split("?")[0].slice(0, 90)}`),
    errors };
  console.log(JSON.stringify(res, null, 2));
  return res;
}
