// How long a signed-in page takes to open a realistic account (the shell, step 2's question; design section 3,
// "slim-first"). The page is served as https://beta.asktobler.com from the repo; /auth/me says signed in and
// GET /places?open=1 streams N places, each with one full UK screen (a real record: replay R1, passed as a file), as
// tobler-web's openLines does. Phone viewport, CPU slowed 4× (Lighthouse's mobile setting). The wire time is worked
// out from the gzipped size at Lighthouse's slow 4G (1.6 Mbit/s, 150 ms), because a route's reply skips the browser's
// network throttling. With --slim each run is sent as js/share.js slimRun makes it, to see what slim-first would save.
// Measures: until every place and run is in the page (window.__ws), the longest main-thread task, and the JS heap.
// --slim-first answers as the server does since 18 Dec (the newest place full, the rest slim and marked).
// Run: node scripts/measure-account-open.mjs <record.json> [--places=20] [--slim | --slim-first] [--cpu=4] [chrome path]
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { gzipSync } from "node:zlib";
import { headersFor } from "./web-headers.mjs";
import { slimRun } from "../js/share.js";

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.split("=")[1] : d; };
const N = +opt("places", 20), CPU = +opt("cpu", 4), SLIM = args.includes("--slim"), FIRST = args.includes("--slim-first");
const file = args.find((x) => !x.startsWith("--") && x.endsWith(".json"));
const CHROME = args.find((x) => !x.startsWith("--") && !x.endsWith(".json")) || "/usr/bin/google-chrome";
if (!file) { console.error("Give a run record (a replay run file or a record)."); process.exit(2); }
const raw = JSON.parse(readFileSync(file, "utf8"));
const base = raw.record || raw;
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const BASE = "https://beta.asktobler.com";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".geojson": "application/json", ".txt": "text/plain" };

// The account: N places, each the record's site, with one screen.
const site = base.features.find((f) => f.properties?.role === "site");
const lines = [JSON.stringify({ total: N, shown: N })];
for (let i = 1; i <= N; i++) {
  // Page-made ids are UUIDs (Terra Draw accepts only those; ID_STYLE=desk tries an MCP desk id).
  const id = process.env.ID_STYLE === "desk" ? `m${i}-measure` : `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  const rec = structuredClone(base);
  rec.tobler_run.id = `R${i}`; rec.tobler_run.place_id = id;
  const body = { id, name: `Site ${i}`, alias: `Area ${i}`, kind: "Polygon", feature: { type: "Feature", properties: {}, geometry: site.geometry }, status: "accepted", origin: { method: "drawn" }, edits: [], runs: [`h${i}`] };
  lines.push(JSON.stringify({ place: { id, version: 1, updated_at: new Date().toISOString(), body } }));
  // --slim-first: as tobler-web answers ?open=1&slim=1 (18 Dec): the newest place (the first line) full, the rest slim
  // and marked, so the page holds them without cards.
  const slimHere = SLIM || (FIRST && i > 1);
  lines.push(`{"run":${JSON.stringify({ place: id, hash: `h${i}`, ...(FIRST && i > 1 ? { slim: true } : {}) })},"record":${JSON.stringify(slimHere ? slimRun(rec) : rec)}}`);
}
const OPEN = lines.join("\n") + "\n";
const rawBytes = Buffer.byteLength(OPEN), gz = gzipSync(OPEN).length;
const wireMs = 150 * 2 + (gz * 8) / 1.6e6 * 1000;

async function files(route) {
  const req = route.request(), u = new URL(req.url());
  if (process.env.DEBUG && req.method() === "PUT") { const b = JSON.parse(req.postData() || "{}").body || {}; delete b.feature; console.error("put body:", JSON.stringify(b).slice(0, 400)); }
  if (process.env.DEBUG && !/\.(js|css|json|svg|woff2|png|html|wasm|geojson)$/.test(u.pathname)) console.error("req:", req.method(), u.pathname + u.search);
  if (u.pathname === "/auth/me") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ available: true, signed_in: true, email: "measure@example.com", id: "u_measure" }) });
  if (u.pathname === "/places" && u.searchParams.get("open") === "1") return route.fulfill({ status: 200, contentType: "text/plain", body: OPEN });
  if (u.pathname.startsWith("/places") || u.pathname.startsWith("/auth/") || u.pathname === "/logs") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, version: 2, hash: "h" }) });
  let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
  try { await route.fulfill({ status: 200, body: await readFile(ROOT + p), contentType: TYPES[extname(p)] || "application/octet-stream", headers: headersFor(p) }); }
  catch { await route.fulfill({ status: 404, body: "not found" }); }
}

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--enable-precise-memory-info"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await ctx.route(/openfreemap|nominatim|wikidata|overpass|tobler-api|hosted\/voice/, (r) => r.abort());
await ctx.route(`${BASE}/**`, files);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
await page.addInitScript(() => {
  window.__long = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ start: e.startTime, ms: e.duration }); }).observe({ type: "longtask", buffered: true }); } catch { /* no long tasks */ }
});
// PROFILE=1: a CPU profile of the open, summed by function (self time), the top 25 printed to stderr.
if (process.env.PROFILE) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); }
const t0 = Date.now();
await page.goto(`${BASE}/`);
page.on("pageerror", (e) => console.error("pageerror:", (e.stack || e.message).slice(0, 900)));
page.on("console", (m) => { if (process.env.DEBUG) console.error("console:", m.type(), m.text().slice(0, 200)); });
await page.waitForFunction((n) => window.__ws?.places?.size >= n && window.__ws?.runs?.size >= n, N, { timeout: +(process.env.WAIT_MS || 600000), polling: 200 }).catch(async (e) => { console.error(JSON.stringify(await page.evaluate(() => ({ places: window.__ws?.places?.size, runs: window.__ws?.runs?.size, notes: [...document.querySelectorAll(".msg.note")].map((n) => n.textContent).slice(-4) })))); throw e; });
const loadedMs = Date.now() - t0;
if (process.env.PROFILE) {
  const { profile } = await cdp.send("Profiler.stop");
  const self = new Map(), dt = profile.timeDeltas || [];
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || "(anon)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
  for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.error(`${(us / 1000).toFixed(0).padStart(6)} ms  ${k}`);
}
await page.waitForTimeout(1500);
const m = await page.evaluate(() => ({ long: window.__long, heap: performance.memory?.usedJSHeapSize || 0, places: window.__ws.places.size, runs: window.__ws.runs.size }));
const longest = Math.max(0, ...m.long.map((x) => x.ms));
const blocked = m.long.reduce((a, x) => a + x.ms, 0);
console.log(JSON.stringify({ places: N, runs: m.runs, slim: SLIM ? "all" : FIRST ? "slim-first" : false, cpu: `${CPU}x`, open_raw_mb: +(rawBytes / 1e6).toFixed(1), open_gzip_kb: Math.round(gz / 1e3),
  wire_s_slow4g: +(wireMs / 1000).toFixed(1), page_until_all_in_s: +(loadedMs / 1000).toFixed(1), est_total_s: +((loadedMs + wireMs) / 1000).toFixed(1),
  longest_task_s: +(longest / 1000).toFixed(1), main_thread_blocked_s: +(blocked / 1000).toFixed(1), js_heap_mb: Math.round(m.heap / 1e6) }));
await browser.close();
