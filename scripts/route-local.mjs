// Browser checks without a local server: `node --import ./scripts/route-local.mjs scripts/browser-x.mjs`.
// Every context routes http://localhost:8000/* to the repo on disk (used 26 Nov when the server couldn't be started).
import { chromium, webkit } from "playwright-core";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { extname } from "node:path";
import { headersFor } from "./web-headers.mjs";
const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
// TOBLER_DIST=1 serves the built copy (web/dist, from node web/build.mjs) instead of the repo, so the same checks run
// against the bundled pages tobler-web serves (H16, 15 Dec). Fixtures and the skills stand-in still come from the repo.
const SERVED = process.env.TOBLER_DIST ? `${ROOT}/web/dist` : ROOT;
if (process.env.TOBLER_DIST) console.log(`(route-local: serving ${SERVED})`);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".md": "text/markdown", ".geojson": "application/json", ".pbf": "application/x-protobuf", ".parquet": "application/octet-stream", ".fgb": "application/octet-stream", ".csv": "text/csv", ".txt": "text/plain" };
const serve = async (route) => {
  const u = new URL(route.request().url());
  let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
  if (p === "/app") p = "/index.html"; else if (p === "/about") p = "/about.html"; // as tobler-web serves them (2 Jan)
  // tobler-web's own headers (web/_headers): the report and briefing pages are cross-origin isolated, as live (5 Dec).
  try { let body = await readFile((/^\/test\//.test(p) ? ROOT : SERVED) + p);
    // Checks fake the atlas, never the publishers (16 Dec, invariant 15 phase 2): the page reads every kept layer through
    // the faked atlas route, so no check reaches a real publisher. TOBLER_READERS_AS_IS=1 serves the file as it is.
    if (p === "/catalogue/readers.json" && !process.env.TOBLER_READERS_AS_IS) body = Buffer.from(JSON.stringify({ ...JSON.parse(body), default: "atlas" }));
    // Likewise the pins (phase 3): checks read the faked atlas's copies and OSM manifests, never the real storage.
    // TOBLER_PINS_AS_IS=1 serves pins.json as it is.
    if (p === "/catalogue/pins.json" && !process.env.TOBLER_PINS_AS_IS) body = Buffer.from(JSON.stringify({ ...JSON.parse(body), read: "atlas" })); await route.fulfill({ status: 200, body, contentType: TYPES[extname(p)] || "application/octet-stream", headers: headersFor(p) }); }
  catch { await route.fulfill({ status: 404, body: "not found" }); }
};
// tobler-api's /skills (B3): the stand-in manifest, so no check reaches the live Worker for it.
const skills = async (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: await readFile(`${ROOT}/test/fixtures/skills-manifest.json`) });
const SKILLS_URL = /tobler-api[^/]*\/skills$/;
// tobler-api's /logs: answered here, so a check's turns never reach the real session logs (9 Dec: 56 of last week's 96
// "screens" in the digest were browser checks). A check that reads its logs routes them on its page, which wins.
const LOGS_URL = /tobler-api[^/]*\/logs$/;
const logs = (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"ok":true}' });
// VersaTiles (the workspace's basemap since 19 Dec) is refused, as the checks refuse OpenFreeMap on their pages, so a
// check's workspace falls back as it did before: to OpenFreeMap, which the check fakes or refuses. A check that wants
// VersaTiles routes it on its page, which wins (browser-basemap). TOBLER_BASEMAP_AS_IS=1 lets it through.
const VERSATILES = /^https:\/\/tiles\.versatiles\.org\//;
const routes = async (ctx) => { await ctx.route("http://localhost:8000/**", serve); await ctx.route(SKILLS_URL, skills); await ctx.route(LOGS_URL, logs);
  if (!process.env.TOBLER_BASEMAP_AS_IS) await ctx.route(VERSATILES, (r) => r.abort()); };
// Chromium and WebKit (Safari's engine, 8 Dec) both get the local routes.
for (const engine of [chromium, webkit]) {
  const launch = engine.launch.bind(engine);
  engine.launch = async (...a) => {
    const b = await launch(...a);
    const nc = b.newContext.bind(b);
    b.newContext = async (...c) => { const ctx = await nc(...c); await routes(ctx); return ctx; };
    const np = b.newPage.bind(b);
    b.newPage = async (...c) => { const pg = await np(...c); await routes(pg.context()); return pg; };
    return b;
  };
}
