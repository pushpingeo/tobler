// The site as tobler-web serves it (B2, 5 Dec): run against `wrangler dev` (cd web && npm run dev) or the deployed
// address. Not a route-local check: it needs the real headers, so it talks to a real server.
//   node scripts/browser-web.mjs [base, default http://localhost:8787] [chrome path]
// EXPECT_RELEASE ("v1") or EXPECT_COMMIT (a sha) in the environment: the page must carry that release (H6 step 3).
// Checks: the workspace loads with no page errors; the report and briefing pages are cross-origin isolated by headers
// (no service-worker reload needed); report.html keeps its query and hash through the redirect to /report; the hosted
// files come through /hosted/ from inside an isolated page; the repo's own files aren't served; on a tobler-web host
// the page's config points at /hosted/; and stored runs (B5): /runs stores a run's code and gives it back, the report
// and briefing draw from ?run=, a gone link says so, and on a tobler-web host Copy link copies the short link.
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { encodeRun, slimRun } from "../js/share.js";
import { isWebHost, apiFor } from "../js/config.js";
import { runIdOf } from "../js/storedruns.js";

const BASE = (process.argv[2] && !process.argv[2].startsWith("/") ? process.argv[2] : "http://localhost:8787").replace(/\/$/, "");
const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname;
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const onWebHost = isWebHost(new URL(BASE).hostname);

const fixture = JSON.parse(readFileSync(ROOT + "test/fixtures/runs/index.json", "utf8")).find((r) => r.kind === "ntr-screen");
const record = JSON.parse(readFileSync(ROOT + `test/fixtures/runs/${fixture.slug}.json`, "utf8"));
const code = await encodeRun(slimRun(record));

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

// Not served.
for (const p of ["/CLAUDE.md", "/eval/replay/README.md", "/worker/worker.js", "/_headers", "/package.json", "/scripts/stamp.mjs"]) {
  const r = await ctx.request.get(BASE + p);
  check(r.status() === 404, `${p} isn't served (${r.status()})`);
}

// A first, cold load on a live address now and then misses its wait (14 Dec: once the report on asktobler.com, once the
// map on tobler-web-beta; a re-run passed). The first visit to each page gets one more try: a second load that also
// fails is a real failure. Every later wait is as strict as before.
const firstTries = [];
async function firstLoad(what, go, ready) {
  await go();
  if (await ready().then(() => true, () => false)) return;
  firstTries.push(what);
  console.log(`(the first load of ${what} missed its wait; trying once more)`);
  errors.length = 0;
  await go();
  await ready().catch(() => {});
}

// The workspace.
await firstLoad("the workspace", () => page.goto(BASE + "/?app=1", { waitUntil: "load" }),
  () => page.waitForSelector("#map canvas, .maplibregl-canvas", { timeout: 60000 }));
await page.waitForTimeout(3000);
const ws = await page.evaluate(async () => ({ isolated: crossOriginIsolated, cfg: (await import("./js/config.js")).CONFIG, canvas: !!document.querySelector(".maplibregl-canvas"),
  release: document.querySelector('meta[name="tobler-release"]')?.getAttribute("content") || null }));
check(ws.canvas, "the workspace draws its map");
// Since 18 Dec the workspace is isolated too (COEP credentialless, web/_headers): the Briefing tab's voice gets threads.
// A release from before that (asktobler.com until the next one) isn't, and must not be: the page matches its headers.
const wsHead = await page.request.fetch(BASE + "/?app=1", { method: "HEAD" }).then((r) => r.headers()["cross-origin-embedder-policy"] || "").catch(() => "");
check(ws.isolated === (wsHead === "credentialless"), `the workspace is isolated exactly when it's served with COEP credentialless (isolated ${ws.isolated}; COEP "${wsHead || "none"}")`);
if (onWebHost) {
  check(ws.cfg.osmSnapshotBase === `${BASE}/hosted/osm/`, `the OpenStreetMap copy comes through /hosted/ (${ws.cfg.osmSnapshotBase})`);
  check(ws.cfg.voiceBase.startsWith(`${BASE}/hosted/voice/`), `the voice comes through /hosted/ (${ws.cfg.voiceBase})`);
}
check(errors.length === 0, `the workspace has no page errors (${errors.join(" | ") || "none"})`);
// Which version it is, and which API it talks to (H6, 14 Dec): the build's tag, and the preview's pages to the preview's API.
check(ws.cfg.proxyUrl === apiFor(new URL(BASE)), `the page talks to its own API (${ws.cfg.proxyUrl})`);
check(/^(v\d+(\.\d+)?|preview \d{4}-\d{2}-\d{2} [0-9a-f]{7}|local)$/.test(ws.release || ""), `the page carries its release (${ws.release})`);
// A deploy says which release it put up (H6 step 3): the old version can still answer for a few seconds after a
// promotion, and a check that only looked at the tag's shape would pass on it.
if (process.env.EXPECT_RELEASE) check(ws.release === process.env.EXPECT_RELEASE, `it's the release just deployed (${process.env.EXPECT_RELEASE})`);
if (process.env.EXPECT_COMMIT) check((ws.release || "").endsWith(` ${process.env.EXPECT_COMMIT.slice(0, 7)}`), `it's the commit just deployed (${process.env.EXPECT_COMMIT.slice(0, 7)})`);

// The report: isolated by headers on the first visit, with no reload.
errors.length = 0;
let loads = 0; page.on("load", () => loads++);
await firstLoad("the report", async () => { loads = 0; await page.goto(`${BASE}/report.html?u=metric#${code}`); },
  () => page.waitForFunction(() => window.__report?.ready, null, { timeout: 90000 }));
const rep = await page.evaluate(() => ({ isolated: crossOriginIsolated, path: location.pathname, search: location.search, hash: location.hash.length, h1: document.querySelector("h1")?.textContent || "" }));
check(rep.isolated, "the report is cross-origin isolated");
check(loads === 1, `the report loaded once, with no isolation reload (${loads})`);
// coi-sw.js was retired 5 Dec and deleted 14 Dec: nothing registers a service worker.
const sws = await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.map((x) => x.active?.scriptURL || "installing")));
check(sws.length === 0, `the report registers no service worker (${sws.join(", ") || "none"})`);
check(rep.path === "/report" && rep.search === "?u=metric" && rep.hash > 100, `report.html keeps its query and the run through the redirect (${rep.path}${rep.search}, hash ${rep.hash} chars)`);
check(rep.h1.length > 0, `the report shows the run (${rep.h1.slice(0, 60)})`);
check(errors.length === 0, `the report has no page errors (${errors.join(" | ") || "none"})`);

// The briefing, and the hosted files from inside an isolated page.
errors.length = 0;
await page.goto(`${BASE}/video?u=metric#${code}`);
await page.waitForFunction(() => window.__video?.ready, null, { timeout: 120000 });
const vid = await page.evaluate(async () => {
  const get = async (u, init) => { try { const r = await fetch(u, init); return { status: r.status, type: r.headers.get("content-type"), range: r.headers.get("content-range"), len: (await r.arrayBuffer()).byteLength }; } catch (e) { return { error: String(e) }; } };
  return { isolated: crossOriginIsolated, error: window.__video.error || null,
    osm: await get("/hosted/osm/uk.json"), voice: await get("/hosted/voice/kokoro-82m-v1.0/manifest.json"),
    range: await get("/hosted/voice/kokoro-82m-v1.0/onnx/model_quantized.onnx", { headers: { range: "bytes=0-1023" } }),
    shut: await get("/hosted/secret/x") };
});
check(vid.isolated, "the briefing is cross-origin isolated");
check(!vid.error, `the briefing is ready (${vid.error || "ok"})`);
check(vid.osm.status === 200 && vid.osm.len > 1000, `the OpenStreetMap manifest comes through /hosted/ in an isolated page (${JSON.stringify(vid.osm)})`);
check(vid.voice.status === 200, `the voice manifest comes through /hosted/ (${JSON.stringify(vid.voice)})`);
check(vid.range.status === 206 && vid.range.len === 1024, `a range request on the voice model gets 1 KB back (${JSON.stringify(vid.range)})`);
check(vid.shut.status === 404, `/hosted/ opens only the two folders (${vid.shut.status})`);
check(errors.length === 0, `the briefing has no page errors (${errors.join(" | ") || "none"})`);

// Stored runs (B5). Against the live address this writes one object to tobler-runs: the fixture's run, always under
// the same id (the code's hash), deleted by the bucket's 90-day rule.
errors.length = 0;
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
await page.goto(`${BASE}/report?u=metric#${code}`);
await page.waitForFunction(() => window.__report?.ready, null, { timeout: 120000 });
const h1 = await page.evaluate(() => document.querySelector("h1")?.textContent || "");
const want = await runIdOf(code);
const st = await page.evaluate(async (c) => {
  const post = async (body) => { const r = await fetch("/runs", { method: "POST", headers: { "content-type": "text/plain" }, body }); return { status: r.status, body: await r.json().catch(() => null) }; };
  return { ok: await post(c), junk: await post("v1.not-a-run"), get: await fetch("/runs").then((r) => r.status) };
}, code);
check(st.ok.status === 200 && st.ok.body?.id === want, `POST /runs stores the run under its hash (${st.ok.status}, ${st.ok.body?.id})`);
check(st.junk.status === 400, `POST /runs refuses what isn't a run (${st.junk.status}: ${st.junk.body?.error})`);
check(st.get === 405, `GET /runs on its own is refused (${st.get})`);
const back = await ctx.request.get(`${BASE}/runs/${want}`);
check(back.status() === 200 && (await back.text()).trim() === code, `GET /runs/<id> gives the same code back (${back.status()})`);

// Copy link on the report's bar.
await page.click("#copy");
await page.waitForFunction(() => window.__report.copied, null, { timeout: 20000 });
const copied = await page.evaluate(async () => ({ ...window.__report.copied, clip: await navigator.clipboard.readText().catch((e) => `unread: ${e.message}`), label: document.querySelector("#copy .label")?.textContent }));
if (onWebHost) {
  check(copied.stored && copied.link === `${BASE}/report?u=metric&run=${want}`, `Copy link stores the run and makes the short link (${copied.link})`);
  check(copied.how === "copied" && copied.clip === copied.link, `the short link is on the clipboard (${copied.how}: ${String(copied.clip).slice(0, 90)})`);
} else {
  check(!copied.stored && copied.why === "elsewhere" && copied.clip === copied.link && copied.link.includes("#v1."), `off tobler-web, Copy link copies the long link as before (${copied.why}, ${copied.link.length} chars)`);
}
check(/Link copied|Copy from the address bar/.test(copied.label || ""), `the button says what happened (${copied.label})`);

// The report and the briefing from ?run=.
await page.goto(`${BASE}/report?u=metric&run=${want}`);
await page.waitForFunction(() => window.__report?.ready || window.__report?.error, null, { timeout: 120000 });
const fromId = await page.evaluate(() => ({ h1: document.querySelector("h1")?.textContent || "", isolated: crossOriginIsolated, err: window.__report.error || null }));
check(!fromId.err && fromId.h1 === h1 && fromId.isolated, `the report draws the same run from ?run= (${fromId.h1.slice(0, 50)}${fromId.err ? `; ${fromId.err}` : ""})`);
const links = await page.evaluate(() => [...document.querySelectorAll("#views a")].map((a) => a.href));
check(links.some((h) => /\/video(\.html)?\?.*run=/.test(h)), `the Briefing tab keeps ?run= (${links.find((h) => /video/.test(h)) || "none"})`);
await page.goto(`${BASE}/video?u=metric&run=${want}`);
await page.waitForFunction(() => window.__video?.ready || window.__video?.error, null, { timeout: 120000 });
const vidId = await page.evaluate(() => window.__video.error || null);
check(!vidId, `the briefing plays from ?run= (${vidId || "ok"})`);
check(errors.length === 0, `no page errors with stored runs (${errors.join(" | ") || "none"})`);
await page.goto(`${BASE}/report?run=${"Z".repeat(22)}`);
await page.waitForTimeout(4000);
const gone = await page.evaluate(() => document.body.innerText);
check(/expired or never existed/.test(gone) && /90 days/.test(gone), `a gone link says so plainly (${(gone.match(/[^\n]*expired[^\n]*/) || [""])[0].slice(0, 100)})`);

await browser.close();
if (firstTries.length) console.log(`(a second try was needed for: ${firstTries.join(", ")})`);
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
