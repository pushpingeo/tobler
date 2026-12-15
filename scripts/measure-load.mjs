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

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const out = [];
for (const name of runs) out.push(await pass(name, PROFILES[name]));
await browser.close();
if (arg("json")) writeFileSync(arg("json"), JSON.stringify({ base: BASE, place: PLACE, at: new Date().toISOString(), passes: out }, null, 2));

async function pass(name, prof) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
  if (prof) {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: prof.latency, downloadThroughput: prof.down, uploadThroughput: prof.up });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu });
  }
  const reqs = new Map();
  let phase = "load";
  const t0 = Date.now();
  cdp.on("Network.requestWillBeSent", (e) => reqs.set(e.requestId, { url: e.request.url, type: e.type, phase, start: Date.now() - t0 }));
  cdp.on("Network.responseReceived", (e) => { const r = reqs.get(e.requestId); if (r) { r.status = e.response.status; r.type = e.type; } });
  cdp.on("Network.loadingFinished", (e) => { const r = reqs.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.end = Date.now() - t0; } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const marks = {};
  await page.goto(BASE + "/", { waitUntil: "load", timeout: 300000 });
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

  const all = [...reqs.values()].filter((r) => r.bytes != null);
  const kind = (r) => /maplibre-gl\.js/.test(r.url) ? "maplibre" : /\/js\/.*\.js/.test(r.url) && r.url.startsWith(BASE) ? "tobler js" : /data\/ref\//.test(r.url) ? "reference json"
    : /\.json/.test(r.url) && r.url.startsWith(BASE) ? "other json (catalogue, skills)" : /openfreemap.*\/fonts\//.test(r.url) ? "basemap label fonts" : /sprite/.test(r.url) ? "basemap icons" : /openfreemap|tiles|\.pbf|glyphs/.test(r.url) ? "basemap tiles and style" : r.url.startsWith(BASE) ? "other own (html, css, fonts, img)" : "other hosts (API, places)";
  const sum = (rs) => ({ requests: rs.length, kb: Math.round(rs.reduce((s, r) => s + r.bytes, 0) / 1024),
    from_ms: Math.min(...rs.map((r) => r.start)), until_ms: Math.max(...rs.map((r) => r.end)) });
  const by = (rs) => Object.fromEntries([...new Set(rs.map(kind))].sort().map((k) => [k, sum(rs.filter((r) => kind(r) === k))]));
  const load = all.filter((r) => r.phase === "load"), place = all.filter((r) => r.phase !== "load");
  const res = { profile: name, marks, load: { ...sum(load), by: by(load), until_ms: loadEnd }, first_place: { ...sum(place), by: by(place) },
    biggest: all.sort((a, b) => b.bytes - a.bytes).slice(0, 12).map((r) => `${Math.round(r.bytes / 1024)} KB ${r.phase}: ${r.url.replace(BASE, "").split("?")[0].slice(0, 90)}`),
    errors };
  console.log(JSON.stringify(res, null, 2));
  return res;
}
