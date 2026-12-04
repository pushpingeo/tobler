// The site as tobler-web serves it (B2, 5 Dec): run against `wrangler dev` (cd web && npm run dev) or the deployed
// address. Not a route-local check: it needs the real headers, so it talks to a real server.
//   node scripts/browser-web.mjs [base, default http://localhost:8787] [chrome path]
// Checks: the workspace loads with no page errors; the report and briefing pages are cross-origin isolated by headers
// (no service-worker reload needed); report.html keeps its query and hash through the redirect to /report; the hosted
// files come through /hosted/ from inside an isolated page; the repo's own files aren't served; and on a tobler-web host
// the page's config points at /hosted/.
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { encodeRun, slimRun } from "../js/share.js";
import { WEB_HOSTS } from "../js/config.js";

const BASE = (process.argv[2] && !process.argv[2].startsWith("/") ? process.argv[2] : "http://localhost:8787").replace(/\/$/, "");
const CHROME = process.argv.find((a, i) => i >= 2 && a.startsWith("/")) || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname;
const results = [];
const check = (ok, what) => { results.push(`${ok ? "PASS" : "FAIL"} ${what}`); console.log(results.at(-1)); };
const onWebHost = WEB_HOSTS.includes(new URL(BASE).hostname);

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

// The workspace.
await page.goto(BASE + "/", { waitUntil: "load" });
await page.waitForSelector("#map canvas, .maplibregl-canvas", { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3000);
const ws = await page.evaluate(async () => ({ isolated: crossOriginIsolated, cfg: (await import("./js/config.js")).CONFIG, canvas: !!document.querySelector(".maplibregl-canvas") }));
check(ws.canvas, "the workspace draws its map");
check(!ws.isolated, "the workspace itself isn't isolated (it doesn't need to be)");
if (onWebHost) {
  check(ws.cfg.osmSnapshotBase === `${BASE}/hosted/osm/`, `the OpenStreetMap copy comes through /hosted/ (${ws.cfg.osmSnapshotBase})`);
  check(ws.cfg.voiceBase.startsWith(`${BASE}/hosted/voice/`), `the voice comes through /hosted/ (${ws.cfg.voiceBase})`);
}
check(errors.length === 0, `the workspace has no page errors (${errors.join(" | ") || "none"})`);

// The report: isolated by headers on the first visit, with no reload.
errors.length = 0;
let loads = 0; page.on("load", () => loads++);
await page.goto(`${BASE}/report.html?u=metric#${code}`);
await page.waitForFunction(() => window.__report?.ready, null, { timeout: 120000 });
const rep = await page.evaluate(() => ({ isolated: crossOriginIsolated, path: location.pathname, search: location.search, hash: location.hash.length, h1: document.querySelector("h1")?.textContent || "" }));
check(rep.isolated, "the report is cross-origin isolated");
check(loads === 1, `the report loaded once, with no isolation reload (${loads})`);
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

await browser.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
