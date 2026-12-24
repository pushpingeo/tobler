// Reading Tobler's copy of OpenStreetMap in a real browser with its cache on (F137, F138; 24 Dec 2026). No Playwright
// routes: Playwright switches the cache off whenever it serves a page itself, and both faults live in the cache or in
// Cloudflare. Over each place it reads one kind four times with the checks' own reader (js/osmsnapshot.js): a small box,
// the same box again, then two larger ones, so a later read starts where an earlier one did and runs past it. It lists
// every answer the door gave, and fails on a read that failed or a whole file sent for a part.
//
//   node scripts/browser-osm-reads.mjs --places=ohio,michigan [--kind=building] [--webkit] [--chrome=/usr/bin/google-chrome]
//     --base=https://beta.asktobler.com   a deployed address: its own page and its own door
//     (no --base)                         serves this repo itself on 127.0.0.1, with /hosted answered by web/worker.js's
//                                         door. Cloudflare's keeping can't run here, so an ask the door wants kept goes to
//                                         the live door at asktobler.com/hosted (which asks Cloudflare just that, and so
//                                         sends the whole of a big cold file); any other ask goes to the bucket.
//     --door=old                          with no --base: /hosted is passed straight to the live door, as released
//     --root=<folder>                     with no --base: serve another checkout (main in a worktree, to compare)
//     --allow-whole                       don't fail on a whole file sent for a part (the old door sends one; the reader must cope)
// A big file is only cold once per Cloudflare location: name places whose files nobody has read lately (the sizes are
// in the release manifests), and don't spend them twice.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright-core";

const arg = (name, d = null) => { const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`)); return a ? (a.includes("=") ? a.slice(a.indexOf("=") + 1) : true) : d; };
const PLACES = { // [lon, lat], well inside one extract
  linlithgow: [-3.6, 55.976], stirling: [-3.94, 56.12], leeds: [-1.55, 53.8], bristol: [-2.59, 51.45], norwich: [1.297, 52.63], inverness: [-4.22, 57.48],
  dublin: [-6.26, 53.35], breda: [4.776, 51.589], delft: [4.357, 52.012],
  ohio: [-82.999, 39.961], michigan: [-84.555, 42.733], wisconsin: [-89.384, 43.074], pennsylvania: [-76.884, 40.264], arizona: [-112.074, 33.448],
  massachusetts: [-71.802, 42.262], virginia: [-77.436, 37.541], washington: [-117.426, 47.659], "north-carolina": [-78.638, 35.78], georgia: [-84.388, 33.749],
  illinois: [-89.65, 39.78], maryland: [-76.61, 39.29], colorado: [-104.99, 39.739], norcal: [-121.49, 38.58], socal: [-117.37, 33.95], texas: [-97.74, 30.27],
  florida: [-81.38, 28.54], "new-york": [-73.76, 42.65],
};
const places = String(arg("places", "linlithgow")).split(","), kind = arg("kind", "building"), safari = !!arg("webkit"), allowWhole = !!arg("allow-whole");
const ROOT = resolve(arg("root", fileURLToPath(new URL("..", import.meta.url))));
const LIVE_DOOR = "https://asktobler.com/hosted/", BUCKET = "https://data.asktobler.com/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".wasm": "application/wasm" };

// The repo on 127.0.0.1, with the door.
const sent = []; // what the door did: { path, range, status, declared, bytes (really sent to the browser), up: [what it asked upstream] }
async function ownServer() {
  const { hosted } = await import(join(ROOT, "web/worker.js"));
  const passOn = async (req) => { // the live door, as released
    const h = {}; for (const k of ["range", "if-none-match", "if-modified-since", "if-range"]) if (req.headers.get(k)) h[k] = req.headers.get(k);
    const r = await fetch(LIVE_DOOR + new URL(req.url).pathname.slice("/hosted/".length), { method: req.method, headers: h }), out = new Headers();
    for (const k of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified", "cache-control"]) if (r.headers.get(k)) out.set(k, r.headers.get(k));
    if (r.headers.get("content-encoding")) out.delete("content-length"); // Node has already unpacked it
    return new Response(r.body, { status: r.status, headers: out });
  };
  const server = createServer(async (q, res) => {
    const url = new URL(q.url, "http://127.0.0.1");
    try {
      if (url.pathname.startsWith("/hosted/")) {
        const row = { path: url.pathname.slice(8), range: q.headers.range || null, up: [], bytes: 0 }; sent.push(row);
        const req = new Request("http://127.0.0.1" + q.url, { method: q.method, headers: q.headers });
        const cloudflare = async (u, init) => {
          const kept = !!init.cf, r = await fetch(kept ? LIVE_DOOR + String(u).slice(BUCKET.length) : u, { method: init.method, headers: init.headers });
          row.up.push(`${kept ? "kept" : "plain"} ${r.status}`); return r;
        };
        const r = arg("door") === "old" ? await passOn(req) : await hosted(req, cloudflare);
        row.status = r.status; row.declared = Number(r.headers.get("content-length")) || null;
        res.writeHead(r.status, Object.fromEntries(r.headers));
        if (!r.body) return res.end();
        const reader = r.body.getReader(); let gone = false;
        res.on("close", () => { gone = true; reader.cancel().catch(() => {}); });
        for (;;) { const { done, value } = await reader.read(); if (done || gone) break; row.bytes += value.length; if (!res.write(value)) await new Promise((ok) => res.once("drain", ok)); }
        return res.end();
      }
      if (url.pathname === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>reads</title>"); }
      const body = await readFile(join(ROOT, decodeURIComponent(url.pathname)));
      res.writeHead(200, { "content-type": TYPES[extname(url.pathname)] || "application/octet-stream", "cache-control": "no-cache" }); res.end(body);
    } catch (e) { if (!res.headersSent) res.writeHead(/ENOENT|EISDIR/.test(String(e)) ? 404 : 502); res.end(String(e.message || e)); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const own = arg("base") ? null : await ownServer(), base = String(arg("base") || own.base).replace(/\/$/, "");
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const ctx = await (safari ? webkit : chromium).launchPersistentContext(mkdtempSync(join(tmpdir(), "tobler-osm-reads-")), {
  ...(safari ? {} : { executablePath: arg("chrome", process.env.CHROME || "/usr/bin/google-chrome"), args: ["--no-sandbox"] }),
  ...(proxy && !own ? { proxy: { server: proxy } } : {}), ignoreHTTPSErrors: !!proxy && !own });
const page = ctx.pages()[0] || await ctx.newPage();
const seen = []; // what the browser was told, cache included
page.on("response", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/hosted/osm/") && u.pathname.endsWith(".fgb"))
  seen.push({ path: u.pathname.slice(8), method: r.request().method(), range: r.request().headers().range || null, status: r.status(), length: Number(r.headers()["content-length"]) || null, cached: r.fromCache?.() ?? null }); });
await page.goto(base + "/");
console.log(`${safari ? "WebKit" : "Chrome"} ${ctx.browser()?.version() || ""}, ${base}${own ? ` (this repo at ${ROOT}; door: ${arg("door") === "old" ? "the live one, passed through" : "web/worker.js"})` : ""}; kind "${kind}"`);

let bad = 0;
for (const name of places) {
  const at = PLACES[name]; if (!at) { console.log(`FAIL no such place: ${name}`); bad++; continue; }
  for (const [i, d] of [0.004, 0.004, 0.012, 0.03].entries()) {
    const s0 = seen.length, o0 = sent.length;
    const r = await page.evaluate(async ({ at, d, kind }) => {
      const { osmSnapshot } = await import("/js/osmsnapshot.js"), { pinnedOsm } = await import("/js/pins.js");
      const pins = pinnedOsm({ pins: await (await fetch("/catalogue/pins.json")).json() });
      const box = [at[0] - d, at[1] - d / 2, at[0] + d, at[1] + d / 2], t = performance.now();
      try { const a = await osmSnapshot({ base: location.origin + "/hosted/osm/", pins, timeoutMs: 240000, maxPerGroup: 1e6 })([kind], () => box);
        return a ? { n: a.elements.length, ms: Math.round(performance.now() - t), release: a.release, retried: a.retried || 0 } : { error: "outside the copy", ms: 0 }; }
      catch (e) { return { error: e.message, ms: Math.round(performance.now() - t) }; }
    }, { at, d, kind });
    await new Promise((ok) => setTimeout(ok, 300));
    const mine = seen.slice(s0).filter((x) => x.method === "GET"), whole = mine.filter((x) => x.range && x.status === 200), door = sent.slice(o0);
    const wholeSent = door.filter((x) => x.range && x.status === 200), most = Math.max(0, ...door.map((x) => x.bytes));
    const files = [...new Set(mine.map((x) => x.path.replace(/^osm\//, "")))].join(", ");
    const ok = !r.error && (allowWhole || (!whole.length && !wholeSent.length));
    if (!ok) bad++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name} read ${i + 1} (${(d * 111).toFixed(1)} km): ${r.error ? `"${r.error}"` : `${r.n} features`} in ${(r.ms / 1000).toFixed(1)} s${r.retried ? `, ${r.retried} group read twice` : ""}; ` +
      `${mine.length} part asks${mine.some((x) => x.cached) ? ` (${mine.filter((x) => x.cached).length} from the cache)` : ""}, ${whole.length} answered with the whole file` +
      (own ? `; door: ${door.length} asks, biggest answer really sent ${most.toLocaleString("en")} bytes${door.some((x) => x.up.length > 1) ? `, asked again without keeping ${door.filter((x) => x.up.length > 1).length} time(s)` : ""}` : "") + `  [${files}]`);
    for (const w of whole) console.log(`     whole file for "${w.range}": ${w.path}, ${w.length?.toLocaleString("en")} bytes said`);
  }
}
await ctx.close(); own?.server.close();
console.log(bad ? `FAIL browser-osm-reads: ${bad} read(s)` : `PASS browser-osm-reads: ${places.length} place(s), 4 reads each`);
process.exit(bad ? 1 : 0);
